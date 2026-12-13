// Narrative mode: any finished year of the career as a chapter of a novel. The engine writes the facts (a story
// brief: game.storyBrief); the narrator (narrator/) has Claude tell them in one of its voices, with an editor's
// pass that holds the chapter to the brief. Claude runs on the narrator's own small server, where the API key
// lives (narrator/README.md); the page never sees the key. Without that server (the static build), the page
// can still copy the whole prompt, ready to paste into any Claude conversation.
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Game, StoryBrief } from '../engine';
import { endingOf, systemPrompt, userMessage } from '../../../narrator/src/prompt.ts';
import { VOICES, VOICE_KEYS, type VoiceKey } from '../../../narrator/src/voices.ts';
import { EmptyState, ErrorNote, Ledger } from '../components/Data';
import { Button } from '../components/Inputs';

const API = '/api/narrate';
const keyFor = (b: StoryBrief, year: number, voice: string) => `callback-chapter:${b.protagonist.name}:${b.protagonist.born}:${year}:${voice}`;

function stored(b: StoryBrief, year: number, voice?: string): string | null {
  try {
    if (voice) return localStorage.getItem(keyFor(b, year, voice));
    for (const v of VOICE_KEYS) { const t = localStorage.getItem(keyFor(b, year, v)); if (t) return t; }
  } catch { /* storage unavailable */ }
  return null;
}

/** Just enough Markdown for a chapter: the heading, section breaks, numbered sections, bold and italics. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_)/g).map((part, k) =>
    /^\*\*[^*]+\*\*$/.test(part) ? <strong key={k}>{part.slice(2, -2)}</strong>
      : /^(\*[^*]+\*|_[^_]+_)$/.test(part) ? <em key={k}>{part.slice(1, -1)}</em>
        : <Fragment key={k}>{part}</Fragment>);
}

export function Prose({ text }: { text: string }) {
  const blocks = text.trim().split(/\n\s*\n/);
  return (
    <article className="prose" style={{ maxWidth: 680, lineHeight: 1.7, fontSize: 18 }}>
      {blocks.map((b, k) => {
        const t = b.trim();
        if (/^#{1,3} /.test(t)) return <h3 key={k} className="headline" style={{ fontSize: 'clamp(26px, 3.4vw, 38px)', margin: '8px 0 24px' }}>{t.replace(/^#+ /, '')}</h3>;
        if (/^(\* \* \*|\*\*\*|---)$/.test(t)) return <p key={k} className="faint" style={{ textAlign: 'center', margin: '28px 0', letterSpacing: '0.5em' }}>* * *</p>;
        if (/^\d{1,2}\.?$/.test(t)) return <p key={k} className="eyebrow" style={{ margin: '28px 0 8px' }}>{t.replace('.', '')}</p>;
        return <p key={k} style={{ margin: '0 0 1.1em' }}>{t.split('\n').map((line, j) => <Fragment key={j}>{j > 0 && <br />}{inline(line)}</Fragment>)}</p>;
      })}
    </article>
  );
}

export function Story({ game }: { game: Game }) {
  const now = game.status().year;
  const last = useMemo(() => game.storyBrief(), [game, now]);
  const first = last.year - last.chapter + 1;
  const years = Array.from({ length: last.chapter }, (_, k) => first + k);
  const [year, setYear] = useState(last.year);
  const [voice, setVoice] = useState<VoiceKey>('close');
  const [server, setServer] = useState<'checking' | 'yes' | 'no'>('checking');
  const [text, setText] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'draft' | 'edit'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const brief = useMemo(() => game.storyBrief(year), [game, year, now]);

  useEffect(() => {
    let live = true;
    fetch(API, { method: 'GET' }).then((r) => r.ok ? r.json() : null).then((j: { ok?: boolean } | null) => live && setServer(j?.ok ? 'yes' : 'no'), () => live && setServer('no'));
    return () => { live = false; };
  }, []);
  useEffect(() => { setText(stored(brief, year, voice)); setError(null); }, [brief, year, voice]);
  useEffect(() => () => abort.current?.abort(), []);

  if (!brief.beats.length && !brief.films.length) return <EmptyState>Nothing has happened yet to tell. Come back after your first year.</EmptyState>;

  const previous = stored(brief, year - 1, voice) ?? stored(brief, year - 1);
  const prompt = () => `${systemPrompt(VOICES[voice])}\n\n---\n\n${userMessage({ brief, voice: VOICES[voice], previousEnding: previous ? endingOf(previous) : null })}`;
  const copy = async (what: string, s: string) => {
    try { await navigator.clipboard.writeText(s); setCopied(what); setTimeout(() => setCopied(null), 2000); } catch { setError('The browser would not copy. Try again from a secure (https or localhost) page.'); }
  };

  const write = async () => {
    setError(null);
    setText('');
    setPhase('draft');
    abort.current = new AbortController();
    let draft = '';
    let edited = '';
    try {
      const res = await fetch(API, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: abort.current.signal,
        body: JSON.stringify({ brief, voice, previousEnding: previous ? endingOf(previous) : null }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null) as { error?: string } | null)?.error ?? `The narrator answered ${res.status}.`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const m = JSON.parse(line) as { pass?: 'draft' | 'edit'; text?: string; done?: boolean; chapter?: string; error?: string };
          if (m.error) throw new Error(m.error);
          if (m.pass === 'draft' && m.text) { draft += m.text; setText(draft); }
          if (m.pass === 'edit' && m.text) { setPhase('edit'); edited += m.text; }
          if (m.done && m.chapter) {
            setText(m.chapter);
            try { localStorage.setItem(keyFor(brief, year, voice), m.chapter); } catch { /* storage full: keep it on screen */ }
          }
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message);
      setText(stored(brief, year, voice));
    } finally {
      setPhase('idle');
      abort.current = null;
    }
  };

  return (
    <div>
      <div className="spread" style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <label className="row mono faint" style={{ gap: 8 }}>Year
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} disabled={phase !== 'idle'} className="mono"
              style={{ background: 'transparent', color: 'var(--ink)', border: '1px solid var(--line-strong)', padding: '6px 8px', font: 'inherit' }}>
              {years.map((y, k) => <option key={y} value={y}>{y} · chapter {k + 1}{stored(brief, y) ? ' ·  written' : ''}</option>)}
            </select>
          </label>
          <label className="row mono faint" style={{ gap: 8 }}>Voice
            <select value={voice} onChange={(e) => setVoice(e.target.value as VoiceKey)} disabled={phase !== 'idle'} className="mono"
              style={{ background: 'transparent', color: 'var(--ink)', border: '1px solid var(--line-strong)', padding: '6px 8px', font: 'inherit' }}>
              {VOICE_KEYS.map((v) => <option key={v} value={v}>{VOICES[v].name}</option>)}
            </select>
          </label>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {server === 'yes' && phase === 'idle' && <Button variant="primary" onClick={() => void write()}>{text ? 'Write it again' : 'Write this chapter'}</Button>}
          {phase !== 'idle' && <><span className="mono faint">{phase === 'draft' ? 'Writing…' : 'Editing against the record…'}</span><Button variant="ghost" onClick={() => abort.current?.abort()}>Stop</Button></>}
          <Button variant="ghost" onClick={() => void copy('prompt', prompt())}>{copied === 'prompt' ? 'Copied' : 'Copy the prompt'}</Button>
          <Button variant="ghost" onClick={() => void copy('brief', JSON.stringify(brief, null, 1))}>{copied === 'brief' ? 'Copied' : 'Copy the brief'}</Button>
        </div>
      </div>
      <p className="dim" style={{ marginTop: 10 }}>{VOICES[voice].summary}</p>
      {server === 'no' && (
        <p className="faint" style={{ marginTop: 10 }}>
          The narrator isn’t running, so the page can’t write chapters itself. Copy the prompt and paste it into any Claude conversation,
          or start the narrator (see narrator/README.md) and reload.
        </p>
      )}
      <ErrorNote error={error} />
      <div style={{ marginTop: 28 }}>
        {text ? <Prose text={text} /> : (
          <>
            <p className="eyebrow" style={{ marginBottom: 10 }}>What the chapter has to work with</p>
            <Ledger items={brief.beats.map((b) => <span><span className="mono faint">{b.when} · </span>{b.text}</span>)} empty="A quiet year." />
            {brief.arcs.length > 0 && <p className="dim" style={{ marginTop: 14 }}>{brief.arcs.map((a) => a.text).join(' ')}</p>}
          </>
        )}
      </div>
    </div>
  );
}
