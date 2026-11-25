/**
 * design/studio-economy-plan.md §5 — many whole games, read as lines over the years. Plays each
 * world with the scripted player (scripts/player.ts), in parallel worker processes, and writes
 * trends.csv and trends.html (one graph per measure: the middle world, and the 10th to 90th
 * percentile across worlds), then prints the health checks and which kinds of thing wax and wane.
 *   npx vite-node scripts/trends.ts [worlds=6] [workers=6] [small|medium|full] [out=trend-report]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AMBITIONS, type Ambition } from '../src/actor/ambition.ts';
import { Game } from '../src/game/index.ts';
import { healthChecks, shapeOf, TrendRecorder, type Movement, type Trend } from '../src/game/trends.ts';
import { playCareer } from './player.ts';

type Size = 'small' | 'medium' | 'full';
interface Run extends Trend { readonly seed: number; readonly msPerYear: readonly number[] }

function play(seed: number, size: Size): Run {
  const ambition = AMBITIONS[seed % AMBITIONS.length] as Ambition;
  const g = Game.create({ seed, background: 'drama_school', ambition, size });
  const rec = new TrendRecorder(g.state);
  const msPerYear: number[] = [];
  let last = performance.now();
  let years = 0;
  playCareer(g, ambition, 'drama_school', seed, new Set(), (x) => {
    rec.observe(x.state);
    const n = rec.result().years.length;
    if (n > years) { const now = performance.now(); msPerYear.push((now - last) / (n - years)); last = now; years = n; }
  });
  return { seed, msPerYear, ...rec.result() };
}

function inWorkers(worlds: number, workers: number, size: Size): Promise<Run[]> {
  const runs: Run[] = [];
  let next = 0;
  const one = (): Promise<void> => new Promise((done) => {
    if (next >= worlds) { done(); return; }
    const seed = 3 + 8 * next++;
    const child = spawn('npx', ['vite-node', 'scripts/trends.ts', 'worker', String(seed), size], { shell: true });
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

function describeShape(mid: readonly number[]): string {
  const s = shapeOf(mid);
  const way = s.direction > 0.5 ? 'rising' : s.direction < -0.5 ? 'falling' : 'no steady direction';
  return `${nice(s.start)} → ${nice(s.end)} · ${way}${s.burst > 0.35 ? ` · ${Math.round(100 * s.burst)}% of its movement in 5 years` : ''}`;
}

function chart(l: Line): string {
  const W = 420, H = 150, L = 44, R = 8, T = 8, B = 18;
  const lo = Math.min(0, ...l.low);
  const hi = Math.max(...l.high, lo + 1e-9);
  const x = (i: number): number => L + (i / Math.max(1, l.mid.length - 1)) * (W - L - R);
  const y = (v: number): number => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (xs: readonly number[]): string => xs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const band = `${path(l.high)}${l.low.map((_, k) => { const i = l.low.length - 1 - k; return `L${x(i).toFixed(1)} ${y(l.low[i] as number).toFixed(1)}`; }).join('')}Z`;
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${nice(v)}</text>`).join('');
  const data = JSON.stringify({ y: l.years, m: l.mid.map(nice), a: l.low.map(nice), b: l.high.map(nice) });
  return `<figure><figcaption><b>${words(l.key)}</b><span>${describeShape(l.mid)}</span></figcaption>
<svg viewBox="0 0 ${W} ${H}" data-l='${data}' data-left="${L}" data-right="${W - R}">${grid}<path class="band" d="${band}"/><path class="line" d="${path(l.mid)}"/><line class="cursor" y1="${T}" y2="${H - B}"/><text x="${L}" y="${H - 4}">${l.years[0]}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${l.years[l.years.length - 1]}</text></svg><output></output></figure>`;
}

function page(all: readonly Line[], findings: readonly string[], moved: readonly string[], worlds: number, size: Size): string {
  return `<!doctype html><meta charset="utf-8"><title>Whole-game trends</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--surface:#fcfcfb;--ink:#0b0b0b;--muted:#52514e;--grid:#e4e3df;--line:#2a78d6}
@media (prefers-color-scheme:dark){:root{--surface:#1a1a19;--ink:#fff;--muted:#c3c2b7;--grid:#33332f;--line:#3987e5}}
body{background:var(--surface);color:var(--ink);font:14px/1.5 system-ui,sans-serif;margin:24px 16px}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:20px}
figure{margin:0}figcaption b{display:block}figcaption span,output,li,p{color:var(--muted)}output{display:block;min-height:1.5em;font-variant-numeric:tabular-nums}
svg{width:100%;height:auto}svg text{fill:var(--muted);font-size:10px}.grid{stroke:var(--grid)}.line{fill:none;stroke:var(--line);stroke-width:2}.band{fill:var(--line);opacity:.15}.cursor{stroke:var(--muted);visibility:hidden}
</style>
<h1>Whole-game trends</h1><p>${worlds} ${size} worlds, each played from start to finish. The line is the middle world. The shaded band runs from the 10th to the 90th percentile. Numbers are in trends.csv.</p>
<h2>Health checks</h2><ul>${findings.map((f) => `<li>${f}</li>`).join('')}</ul>
<h2>What waxes and wanes</h2><ul>${moved.map((f) => `<li>${f}</li>`).join('')}</ul>
<h2>Lines</h2><main>${all.map(chart).join('\n')}</main>
<script>
for (const s of document.querySelectorAll('svg[data-l]')) {
  const d = JSON.parse(s.dataset.l), c = s.querySelector('.cursor'), o = s.parentElement.querySelector('output');
  const L = +s.dataset.left, R = +s.dataset.right;
  s.addEventListener('pointermove', (e) => {
    const box = s.getBoundingClientRect(), px = (e.clientX - box.left) * s.viewBox.baseVal.width / box.width;
    const i = Math.max(0, Math.min(d.y.length - 1, Math.round((px - L) / (R - L) * (d.y.length - 1))));
    const at = L + i / Math.max(1, d.y.length - 1) * (R - L);
    c.setAttribute('x1', at); c.setAttribute('x2', at); c.style.visibility = 'visible';
    o.textContent = d.y[i] + ': ' + d.m[i] + ' (' + d.a[i] + ' to ' + d.b[i] + ')';
  });
  s.addEventListener('pointerleave', () => { c.style.visibility = 'hidden'; o.textContent = ''; });
}
</script>`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === 'worker') {
    process.stdout.write(`${JSON.stringify(play(Number(args[1]), args[2] as Size))}\n`);
    return;
  }
  const worlds = Number(args[0] ?? 6);
  const workers = Number(args[1] ?? 6);
  const size = (args[2] ?? 'medium') as Size;
  const out = args[3] ?? 'trend-report';
  const runs = await inWorkers(worlds, Math.min(workers, worlds), size);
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
  writeFileSync(join(out, 'trends.html'), page(all, findings, moved, runs.length, size));
  console.log(`\nHealth checks (${runs.length} ${size} worlds)\n${findings.join('\n')}\n\nWhat waxes and wanes\n${moved.join('\n')}\n\nLines\n${all.map((l) => `${words(l.key)}: ${describeShape(l.mid)}`).join('\n')}\n\nWrote ${join(out, 'trends.html')} and trends.csv`);
}

await main();
