/**
 * Narrate a Callback career from the command line.
 *
 *   npm run narrate -- --save my-career.json                  # the last finished year, in the default voice
 *   npm run narrate -- --save my-career.json --all --voice oral  # every year, each chapter following the last
 *   npm run narrate -- --seed 7 --years 10 --year 2033          # auto-play a new career first
 *   npm run narrate -- --save my-career.json --dry-run          # print the prompts and brief; calls nothing
 *
 * Chapters are written to --out (default ./chapters). The API key comes from the environment: run
 * `ant auth login` once, or set ANTHROPIC_API_KEY. Nothing is sent anywhere with --dry-run.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Game, type Ambition, type StoryBrief } from '../../engine/src/game/index.ts';
import { pick } from '../../engine/scripts/player.ts';
import { narrate, type Effort } from './narrate.ts';
import { endingOf, lint, systemPrompt, userMessage, editorSystemPrompt } from './prompt.ts';
import { voiceOf, VOICES, VOICE_KEYS } from './voices.ts';

interface Args {
  save?: string; seed?: number; years: number; ambition: Ambition; name?: string;
  year?: number; all: boolean; voice: string; out: string; dryRun: boolean; edit: boolean; effort: Effort; words?: number;
}

function parse(argv: string[]): Args {
  const a: Args = { years: 8, ambition: 'work', all: false, voice: 'close', out: 'chapters', dryRun: false, edit: true, effort: 'high' };
  for (let k = 0; k < argv.length; k++) {
    const flag = argv[k]!;
    const val = (): string => { const v = argv[++k]; if (v === undefined) throw new Error(`${flag} needs a value`); return v; };
    switch (flag) {
      case '--save': a.save = val(); break;
      case '--seed': a.seed = Number(val()); break;
      case '--years': a.years = Number(val()); break;
      case '--ambition': a.ambition = val() as Ambition; break;
      case '--name': a.name = val(); break;
      case '--year': a.year = Number(val()); break;
      case '--all': a.all = true; break;
      case '--voice': a.voice = val(); break;
      case '--out': a.out = val(); break;
      case '--dry-run': a.dryRun = true; break;
      case '--no-edit': a.edit = false; break;
      case '--effort': a.effort = val() as Effort; break;
      case '--words': a.words = Number(val()); break;
      case '--voices':
        for (const v of VOICE_KEYS) console.log(`${v.padEnd(10)} ${VOICES[v].summary}`);
        process.exit(0);
      // falls through (process.exit does not return)
      case '-h': case '--help':
        console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]!.replace(/^\/\*\*?|^ \* ?/gm, ''));
        process.exit(0);
      // falls through
      default: throw new Error(`unknown flag ${flag} (try --help)`);
    }
  }
  return a;
}

function loadGame(a: Args): Game {
  if (a.save) return Game.load(JSON.parse(readFileSync(a.save, 'utf8')));
  const g = Game.create({ seed: a.seed ?? 1, background: 'drama_school', ambition: a.ambition, name: a.name, size: 'small' });
  for (let q = 0; q < a.years * 4; q++) {
    for (let guard = 0; g.inbox().length && guard < 50; guard++) {
      const it = g.inbox()[0]!;
      g.answer(it.id, pick(it, a.ambition, g.status().cash));
    }
    if (g.isOver()) break;
    g.advance(1);
  }
  return g;
}

/** The years to narrate: one, or every finished year of the career. */
function yearsOf(g: Game, a: Args): StoryBrief[] {
  const last = g.storyBrief();
  if (!a.all) return [a.year === undefined ? last : g.storyBrief(a.year)];
  const first = last.year - last.chapter + 1;
  const out: StoryBrief[] = [];
  for (let y = first; y <= last.year; y++) out.push(g.storyBrief(y));
  return out;
}

async function main(): Promise<void> {
  const a = parse(process.argv.slice(2));
  const voice = voiceOf(a.voice);
  const g = loadGame(a);
  const briefs = yearsOf(g, a);
  if (a.dryRun) {
    const b = briefs[0]!;
    console.log(`# Writer system prompt (${voice.name})\n\n${systemPrompt(voice)}\n\n# Writer message\n\n${userMessage({ brief: b, voice, words: a.words })}`);
    if (a.edit) console.log(`\n# Editor system prompt\n\n${editorSystemPrompt(voice)}`);
    console.error(`\n(dry run: ${briefs.length} chapter(s) would be written, 2 requests each${a.edit ? '' : ' without the editor, 1 each'}; nothing was sent)`);
    return;
  }
  mkdirSync(a.out, { recursive: true });
  let previous: string | null = null;
  const prevFile = (y: number): string => join(a.out, `chapter-${y}.md`);
  if (existsSync(prevFile(briefs[0]!.year - 1))) previous = endingOf(readFileSync(prevFile(briefs[0]!.year - 1), 'utf8'));
  for (const b of briefs) {
    process.stderr.write(`\nChapter ${b.chapter} (${b.year}), ${voice.name}: drafting`);
    let lastPass: 'draft' | 'edit' = 'draft';
    const ch = await narrate({
      brief: b, voice, previousEnding: previous, words: a.words, edit: a.edit, effort: a.effort,
      onText: (_d, p) => { if (p !== lastPass) { lastPass = p; process.stderr.write(', editing'); } else process.stderr.write('.'); },
    });
    writeFileSync(prevFile(b.year), ch.text + '\n');
    for (const p of lint(ch.text, b)) process.stderr.write(`\n  note: ${p}`);
    process.stderr.write(`\n  wrote ${prevFile(b.year)} (${ch.text.split(/\s+/).length} words; tokens in ${ch.usage.input}, cached ${ch.usage.cacheRead}, out ${ch.usage.output})\n`);
    previous = endingOf(ch.text);
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
