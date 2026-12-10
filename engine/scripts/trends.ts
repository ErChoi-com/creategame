/**
 * design/studio-economy-plan.md §5 — many whole games, read as lines over the years. Plays each
 * world with the scripted player (scripts/player.ts), in parallel worker processes, writes
 * trends.csv, then prints the health checks, which kinds of thing wax and wane, and a text line
 * graph of each measure in the middle world, with the 10th and 90th percentile worlds' last decade.
 *   npx vite-node scripts/trends.ts [worlds=6] [workers=6] [small|medium|full] [out=trend-report] [years]
 *   npm run build && npm run trends:prod -- [same arguments]   the same on the built bundle, much faster
 * With `years`, each world keeps running on its own after the life ends, until that many years are recorded: the
 * world must hold together long after any one career (user 2026-12-04: 200-year runs).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AMBITIONS, type Ambition } from '../src/actor/ambition.ts';
import { Game } from '../src/game/index.ts';
import { runYears } from '../src/game/loop.ts';
import { graph, healthChecks, shapeOf,TrendRecorder, type Movement, type Trend } from '../src/game/trends.ts';
import { playCareer } from './player.ts';

type Size = 'small' | 'medium' | 'full';
interface Run extends Trend { readonly seed: number; readonly msPerYear: readonly number[] }

function play(seed: number, size: Size, upTo = 0): Run {
  const ambition = AMBITIONS[seed % AMBITIONS.length] as Ambition;
  const g = Game.create({ seed, background: 'drama_school', ambition, size });
  const rec = new TrendRecorder(g.state);
  const msPerYear: number[] = [];
  let last = performance.now();
  let years = 0;
  playCareer(g, ambition, 'drama_school', seed, new Set(), (x) => {
    rec.observe(x.state);
    const n = rec.recorded;
    if (n > years) { const now = performance.now(); msPerYear.push((now - last) / (n - years)); last = now; years = n; }
  });
  // After the life, the world runs on with nobody to ask: one year at a time, each recorded.
  for (let w = g.state; rec.recorded < upTo;) {
    const before = performance.now();
    w = runYears(w, 1);
    rec.observe(w);
    msPerYear.push(performance.now() - before);
  }
  return { seed, msPerYear, ...rec.result() };
}

function inWorkers(worlds: number, workers: number, size: Size, years: number): Promise<Run[]> {
  const runs: Run[] = [];
  let next = 0;
  const one = (): Promise<void> => new Promise((done) => {
    if (next >= worlds) { done(); return; }
    const seed = 3 + 8 * next++;
    // Built (dist/trends.js): each worker runs the same bundle on node directly; from source, through vite-node.
    const self = fileURLToPath(import.meta.url);
    const child = self.endsWith('.js')
      ? spawn(process.argv[0] as string, [self, 'worker', String(seed), size, String(years)])
      : spawn('npx', ['vite-node', 'scripts/trends.ts', 'worker', String(seed), size, String(years)], { shell: true });
    let buf = '';
    let errors = '';
    child.stdout.on('data', (b) => (buf += b.toString()));
    child.stderr.on('data', (b) => (errors += b.toString()));
    child.on('close', (code) => {
      const text = buf.split('\n').find((l) => l.startsWith('{'));
      if (text) { runs.push(JSON.parse(text) as Run); console.error(`world ${seed} done`); }
      // A world that dies must say so, with its error: a silent drop skews every line.
      else console.error(`world ${seed} FAILED (exit ${code})\n${errors}`);
      one().then(done);
    });
  });
  return Promise.all(Array.from({ length: workers }, one)).then(() => runs.sort((a, b) => a.seed - b.seed));
}

const quantile = (xs: readonly number[], f: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0;
};

interface Line { key: string; years: number[]; mid: number[]; low: number[]; high: number[] }

/** One line per measure across worlds, over the years every world reached. */
function lines(runs: readonly Run[]): Line[] {
  const length = Math.min(...runs.map((r) => r.years.length));
  const first = runs[0] as Run;
  const keys = Object.keys(first.years[0]?.values ?? {});
  const at = (key: string, i: number): number[] => runs.map((r) => (key === 'ms_per_year' ? r.msPerYear[i] : r.years[i]?.values[key]) ?? 0);
  return [...keys, 'ms_per_year'].map((key) => {
    const idx = Array.from({ length }, (_, i) => i);
    return {
      key, years: idx.map((i) => (first.years[i] as { year: number }).year),
      mid: idx.map((i) => quantile(at(key, i), 0.5)), low: idx.map((i) => quantile(at(key, i), 0.1)), high: idx.map((i) => quantile(at(key, i), 0.9)),
    };
  });
}

const nice = (x: number): string => (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));
const words = (key: string): string => key.replace(/_/g, ' ');

function describeShape(l: Line): string {
  const s = shapeOf(l.mid);
  const way = s.direction > 0.5 ? 'rising' : s.direction < -0.5 ? 'falling' : 'no steady direction';
  const worlds = `last decade across worlds ${nice(shapeOf(l.low).end)} to ${nice(shapeOf(l.high).end)}`;
  return `${nice(s.start)} → ${nice(s.end)} (${worlds}) · ${way}${s.burst > 0.35 ? ` · ${Math.round(100 * s.burst)}% of its movement in 5 years` : ''}`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === 'worker') {
    process.stdout.write(`${JSON.stringify(play(Number(args[1]), args[2] as Size, Number(args[3] ?? 0)))}\n`);
    return;
  }
  const worlds = Number(args[0] ?? 6);
  const workers = Number(args[1] ?? 6);
  const size = (args[2] ?? 'medium') as Size;
  const out = args[3] ?? 'trend-report';
  const years = Number(args[4] ?? 0);
  const runs = await inWorkers(worlds, Math.min(workers, worlds), size, years);
  if (!runs.length) throw new Error('No world finished.');
  const all = lines(runs);
  const mid = (key: string): number[] => all.find((l) => l.key === key)?.mid ?? [];

  const findings: string[] = [];
  const checks = healthChecks(mid);
  const speed = shapeOf(mid('ms_per_year'));
  checks.push({ check: 'flat cost: a late year is no slower than 1.5 early years', ok: speed.end <= 1.5 * speed.start, detail: `${nice(speed.start)} ms to ${nice(speed.end)} ms` });
  for (const c of checks) {
    // The middle world can pass while single worlds fail, so say how many did.
    const failing = c.check.startsWith('flat cost') ? null : runs.filter((r) => healthChecks((k) => r.years.map((y) => y.values[k] ?? 0)).some((x) => x.check === c.check && !x.ok)).length;
    findings.push(`${c.ok ? 'PASS' : 'FAIL'} · ${c.check}: ${c.detail}${failing === null ? '' : ` · fails in ${failing} of ${runs.length} worlds`}`);
  }

  const kinds = [...new Set(runs.flatMap((r) => Object.keys(r.movement)))];
  const moved = kinds.map((k) => {
    const sum = (f: (m: Movement) => number): number => runs.reduce((s, r) => s + (r.movement[k] ? f(r.movement[k] as Movement) : 0), 0);
    const n = Math.max(1, sum((m) => m.watched));
    const pct = (x: number): string => `${Math.round((100 * x) / n)}%`;
    return `${k}: ${sum((m) => m.watched)} watched · rose ${pct(sum((m) => m.rose))} · fell ${pct(sum((m) => m.fell))} · both ${pct(sum((m) => m.both))}`;
  });

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'trends.csv'), [`seed,year,${all.map((l) => l.key).join(',')}`, ...runs.flatMap((r) => r.years.map((y, i) => `${r.seed},${y.year},${all.map((l) => (l.key === 'ms_per_year' ? r.msPerYear[i] : y.values[l.key]) ?? '').join(',')}`))].join('\n'));
  const drawn = all.map((l) => `${words(l.key)}: ${describeShape(l)}\n  ${graph(l.mid)}`);
  console.log(`\nHealth checks (${runs.length} ${size} worlds)\n${findings.join('\n')}\n\nWhat waxes and wanes\n${moved.join('\n')}\n\nLines\n${drawn.join('\n')}\n\nWrote ${join(out, 'trends.csv')}`);
}

await main();
