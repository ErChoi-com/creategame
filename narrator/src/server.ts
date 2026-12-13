/**
 * The narrator over HTTP, for the web client's Narrative mode. web/vite.config.ts mounts this on the dev and
 * preview servers at POST /api/narrate, so the API key stays on the machine running the server (read from the
 * environment by the SDK) and never reaches the page or the static build.
 *
 * Request: JSON { brief, voice, previousEnding?, edit?, effort?, words? }.
 * Response: newline-delimited JSON, one object per line as the chapter streams:
 *   { "pass": "draft" | "edit", "text": "..." }   a piece of text
 *   { "done": true, "chapter": "...", "usage": {...} }
 *   { "error": "..." }
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BRIEF_FORMAT, type StoryBrief } from '../../engine/src/game/index.ts';
import { narrate, NarrationError, type Effort } from './narrate.ts';
import { lint } from './prompt.ts';
import { voiceOf } from './voices.ts';

const MAX_BODY = 1 << 20;
const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

interface Body {
  brief?: StoryBrief; voice?: string; previousEnding?: string | null; edit?: boolean; effort?: Effort; words?: number;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('request too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export async function handleNarrate(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'GET') {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, keyInEnv: Boolean(process.env.ANTHROPIC_API_KEY) }));
    return;
  }
  if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
  let body: Body;
  try {
    body = JSON.parse(await readBody(req)) as Body;
  } catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: e instanceof Error ? e.message : 'bad request' }));
    return;
  }
  const brief = body.brief;
  if (!brief || brief.format !== BRIEF_FORMAT) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'expected a story brief from game.storyBrief()' }));
    return;
  }
  let voice;
  try { voice = voiceOf(body.voice ?? 'close'); } catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: (e as Error).message }));
    return;
  }
  const effort = body.effort && EFFORTS.includes(body.effort) ? body.effort : 'high';
  res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  const send = (o: unknown): void => { res.write(JSON.stringify(o) + '\n'); };
  const abort = new AbortController();
  res.on('close', () => { if (!res.writableEnded) abort.abort(); });
  try {
    const ch = await narrate({
      brief, voice, previousEnding: body.previousEnding ?? null, edit: body.edit !== false, effort,
      words: typeof body.words === 'number' ? Math.max(400, Math.min(4000, body.words)) : undefined,
      onText: (text, pass) => send({ pass, text }), signal: abort.signal,
    });
    send({ done: true, chapter: ch.text, notes: lint(ch.text, brief), usage: ch.usage });
  } catch (e) {
    if (abort.signal.aborted) return;
    const msg = e instanceof NarrationError ? e.message
      : e instanceof Error && /auth|api key|apiKey|401/i.test(e.message)
        ? 'The narrator has no API credentials. Run `ant auth login`, or set ANTHROPIC_API_KEY, then restart the narrator (npm run serve).'
        : e instanceof Error ? e.message : String(e);
    send({ error: msg });
  } finally {
    res.end();
  }
}
