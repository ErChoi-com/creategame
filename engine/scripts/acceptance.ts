/**
 * design/open-calendar-redesign.md §11.8 — how we know it worked. Plays many whole careers with the
 * scripted UI-like player (scripts/player.ts) through the Game facade only, in parallel worker
 * processes, and prints the table against the targets.
 *   npx vite-node scripts/acceptance.ts [careers=240] [workers=8] [size=medium]
 */
import { spawn } from 'node:child_process';
import { AMBITIONS, type Ambition } from '../src/actor/ambition.ts';
import { Game, type BackgroundKey } from '../src/game/index.ts';
import { playCareer, type CareerStats } from './player.ts';

const BACKGROUNDS: BackgroundKey[] = ['drama_school', 'internet_famous', 'stage_veteran', 'industry_family'];

function job(k: number): { seed: number; ambition: Ambition; background: BackgroundKey } {
  return { seed: 1000 + k, ambition: AMBITIONS[k % 6] as Ambition, background: BACKGROUNDS[Math.floor(k / 6) % 4] as BackgroundKey };
}

async function worker(from: number, to: number, size: 'small' | 'medium' | 'full'): Promise<void> {
  for (let k = from; k < to; k++) {
    const j = job(k);
    const g = Game.create({ seed: j.seed, background: j.background, ambition: j.ambition, size });
    process.stdout.write(`${JSON.stringify(playCareer(g, j.ambition, j.background, j.seed))}\n`);
  }
}

function pct(n: number, d: number): string {
  return d ? `${Math.round((100 * n) / d)}%` : '—';
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor(s.length / 2)] as number) : 0;
}

function report(all: CareerStats[]): void {
  const n = all.length;
  const normalPrompts = all.flatMap((c) => c.prompts.filter((_, y) => c.busyYears[y]));
  const p90 = [...normalPrompts].sort((a, b) => a - b)[Math.floor(normalPrompts.length * 0.9)] ?? 0;
  console.log(`\n§11.8 acceptance — ${n} careers, UI-like player\n`);
  console.log('| Measure | Target | Measured |');
  console.log('|---|---|---|');
  console.log(`| First years with nothing to do | 0% | ${pct(all.filter((c) => c.firstYearEmpty).length, n)} |`);
  console.log(`| Careers ending "an unknown" (never above unknown) | under 40% | ${pct(all.filter((c) => c.peakBand === 0).length, n)} |`);
  console.log(`| Careers reaching the top Standing band (a star) | ~10–20% | ${pct(all.filter((c) => c.peakBand >= 4).length, n)} |`);
  for (const a of AMBITIONS) {
    const mine = all.filter((c) => c.ambition === a);
    console.log(`| First milestone reached: ${a} | most | ${pct(mine.filter((c) => c.firstMilestone).length, mine.length)} (avg ${(mine.reduce((s, c) => s + c.milestones, 0) / Math.max(1, mine.length)).toFixed(1)} of 4) |`);
  }
  const strictly = AMBITIONS.map((a) => {
    const mine = all.filter((c) => c.ambition === a).map((c) => c.score[a] ?? 0);
    const others = all.filter((c) => c.ambition !== a).map((c) => c.score[a] ?? 0);
    const m = mine.reduce((s, x) => s + x, 0) / Math.max(1, mine.length);
    const o = others.reduce((s, x) => s + x, 0) / Math.max(1, others.length);
    return `${a} ${m.toFixed(2)} vs ${o.toFixed(2)}${m > o ? '' : ' ✗'}`;
  });
  console.log(`| Each ambition beats the others on its own measure | yes | ${strictly.join('; ')} |`);
  console.log(`| Prompts in a normal year | ≤ 8 | median ${median(normalPrompts)}, 90th percentile ${p90} |`);
  console.log(`| Awards prompt fires | meaningful share | ${pct(all.filter((c) => c.awardsAsked).length, n)} of careers |`);
  console.log(`| Deal fork or holdout fires | meaningful share | ${pct(all.filter((c) => c.forkAsked).length, n)} of careers |`);
  console.log('\nCareer shape (part-14 §14.9):');
  console.log(`  Heat over 80 at some point: ${pct(all.filter((c) => c.peakHeat > 80).length, n)} (target ~18%); median leads ${median(all.map((c) => c.leads))}`);
  console.log(`  median working years ${median(all.map((c) => c.workingYears))}; median credits ${median(all.map((c) => c.credits))}; zero nominations ${pct(all.filter((c) => c.noms === 0).length, n)}; wins per 100 careers ${Math.round((100 * all.reduce((s, c) => s + c.wins, 0)) / n)}; median peak money $${median(all.map((c) => c.peakMoney)).toFixed(1)}M`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === '--worker') {
    await worker(Number(args[1]), Number(args[2]), (args[3] ?? 'medium') as 'small' | 'medium' | 'full');
    return;
  }
  const careers = Number(args[0] ?? 240);
  const workers = Number(args[1] ?? 8);
  const size = args[2] ?? 'medium';
  const per = Math.ceil(careers / workers);
  const t0 = performance.now();
  const results: CareerStats[] = [];
  await Promise.all(Array.from({ length: workers }, (_, w) => new Promise<void>((resolve) => {
    const from = w * per;
    const to = Math.min(careers, from + per);
    if (from >= to) return resolve();
    const child = spawn('npx', ['vite-node', 'scripts/acceptance.ts', '--worker', String(from), String(to), size], { shell: true });
    let buf = '';
    child.stdout.on('data', (b) => {
      buf += b.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const l of lines) if (l.startsWith('{')) results.push(JSON.parse(l) as CareerStats);
    });
    child.on('close', () => resolve());
  })));
  report(results);
  console.log(`\n${results.length} careers in ${((performance.now() - t0) / 1000).toFixed(0)} s (${size} world)`);
}

void main();
