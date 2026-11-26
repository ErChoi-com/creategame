/**
 * design/open-calendar-redesign.md §11.8 — how we know it worked. Plays many whole careers with the
 * scripted UI-like player (scripts/player.ts) through the Game facade only, in parallel worker
 * processes, and prints the table against the targets.
 *   npx vite-node scripts/acceptance.ts [careers=240] [workers=8] [size=medium]
 */
import { spawn } from 'node:child_process';
import { AMBITIONS, type Ambition } from '../src/actor/ambition.ts';
import { Game, type BackgroundKey } from '../src/game/index.ts';
import { AGE_BANDS, playCareer, type CareerStats } from './player.ts';

const BACKGROUNDS: BackgroundKey[] = ['drama_school', 'internet_famous', 'stage_veteran', 'industry_family'];

/** Seeds are 1000 + offset + k. A second offset checks a result is not fitted to one seed set. */
function job(k: number, offset = 0, only?: Ambition): { seed: number; ambition: Ambition; background: BackgroundKey } {
  return { seed: 1000 + offset + k, ambition: only ?? (AMBITIONS[k % 6] as Ambition), background: BACKGROUNDS[Math.floor(k / 6) % 4] as BackgroundKey };
}

/**
 * Parses `off=a,b` (behaviours switched off) and `on=c` (experiments switched on, stored as `+c`);
 * see scripts/player.ts. `only=voice` plays every career with that ambition.
 */
function offSet(args: readonly string[]): Set<string> {
  const list = (key: string): string[] => (args.find((a) => a.startsWith(key)) ?? '').slice(key.length).split(',').filter(Boolean);
  return new Set([...list('off='), ...list('on=').map((x) => `+${x}`), ...list('only=').map((x) => `only:${x}`)]);
}

/** The switches as arguments again, for the worker processes. */
function switchArgs(off: ReadonlySet<string>): string[] {
  const pick = (key: string, test: (x: string) => boolean, strip: number): string[] => {
    const found = [...off].filter(test).map((x) => x.slice(strip));
    return found.length ? [`${key}=${found.join(',')}`] : [];
  };
  return [...pick('off', (x) => !x.startsWith('+') && !x.startsWith('only:'), 0), ...pick('on', (x) => x.startsWith('+'), 1), ...pick('only', (x) => x.startsWith('only:'), 5)];
}

async function worker(from: number, to: number, size: 'small' | 'medium' | 'full', offset: number, off: Set<string>): Promise<void> {
  for (let k = from; k < to; k++) {
    const j = job(k, offset, [...off].find((x) => x.startsWith('only:'))?.slice(5) as Ambition | undefined);
    // A career that throws must say so: a silent drop skews every measure.
    try {
      const g = Game.create({ seed: j.seed, background: j.background, ambition: j.ambition, size });
      process.stdout.write(`${JSON.stringify(playCareer(g, j.ambition, j.background, j.seed, off))}\n`);
    } catch (e) {
      console.error(`career ${k} (${j.ambition}, seed ${j.seed}) failed:`, (e as Error).stack ?? e);
    }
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
  const normalPrompts = all.flatMap((c) => c.prompts.filter((_: number, y: number) => c.busyYears[y]));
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
  console.log('\nAwards by ambition (1+ nomination; 3+ nominations; won at least once; nominations and wins per 100 careers):');
  for (const a of AMBITIONS) {
    const mine = all.filter((c) => c.ambition === a);
    const per100 = (f: (c: CareerStats) => number): number => Math.round((100 * mine.reduce((s, c) => s + f(c), 0)) / Math.max(1, mine.length));
    console.log(`  ${a}: ${pct(mine.filter((c) => c.noms > 0).length, mine.length)}; ${pct(mine.filter((c) => c.noms >= 3).length, mine.length)}; ${pct(mine.filter((c) => c.wins > 0).length, mine.length)}; ${per100((c) => c.noms)} and ${per100((c) => c.wins)} (${mine.length} careers)`);
  }
  // How often a career goes wrong, by ambition. Reported, not judged: the rate may differ between worlds.
  console.log('\nSetbacks before 60, by ambition (fell from "a star" to "in demand" or lower; a dry spell of 3 or more years; median longest dry spell, years):');
  for (const a of AMBITIONS) {
    const mine = all.filter((c) => c.ambition === a);
    console.log(`  ${a}: ${pct(mine.filter((c) => c.fellFromStar).length, mine.length)}; ${pct(mine.filter((c) => c.drySpell >= 3).length, mine.length)}; ${median(mine.map((c) => c.drySpell))}`);
  }
  // Where the work comes from: does it ever stop arriving, or does the scripted player fill every gap?
  const sum = (f: (c: CareerStats) => number): number => all.reduce((s, c) => s + f(c), 0);
  const quarters = sum((c) => c.quartersTo60);
  const offers = sum((c) => c.offersBy.applied + c.offersBy.direct + c.offersBy.seen);
  console.log(`\nOffers before 60: offers per year ${((4 * offers) / quarters).toFixed(1)} (applied ${pct(sum((c) => c.offersBy.applied), offers)}, direct ${pct(sum((c) => c.offersBy.direct), offers)}, seen ${pct(sum((c) => c.offersBy.seen), offers)}); parts taken per year ${((4 * sum((c) => c.partsTaken)) / quarters).toFixed(2)}; bit parts among parts taken, once a star ${pct(sum((c) => c.starBitParts), sum((c) => c.partsTaken))}`);
  // §4.4 says offers fall hard with age past the mid-40s, and that some quarters bring none.
  console.log('  by age, stars apart from everyone else (quarters played; share with no offer; offers per year):');
  AGE_BANDS.forEach(([from, to], k) => {
    const cell = (j: number): string => {
      const total = (m: 0 | 1 | 2): number => sum((c) => c.byAge[k * 2 + j]?.[m] ?? 0);
      return total(0) ? `${total(0)}; ${pct(total(0) - total(1), total(0))}; ${((4 * total(2)) / total(0)).toFixed(1)}` : 'none';
    };
    console.log(`    ${from} to ${to - 1}: not a star: ${cell(0)} | star: ${cell(1)}`);
  });
  console.log('\nCareer shape (part-14 §14.9):');
  console.log(`  Heat over 80 at some point: ${pct(all.filter((c) => c.peakHeat > 80).length, n)} (target ~18%); median leads ${median(all.map((c) => c.leads))}`);
  console.log(`  median working years ${median(all.map((c) => c.workingYears))}; median credits ${median(all.map((c) => c.credits))}; zero nominations ${pct(all.filter((c) => c.noms === 0).length, n)}; wins per 100 careers ${Math.round((100 * all.reduce((s, c) => s + c.wins, 0)) / n)}; median peak money $${median(all.map((c) => c.peakMoney)).toFixed(1)}M`);
  const mean = (xs: number[]): string => (xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length)).toFixed(1);
  const big = all.flatMap((c) => c.partNotices);
  const bit = all.flatMap((c) => c.bitNotices);
  // Heat's own-work term (§4.3) is centred on 50: a mean above it adds Heat on average.
  console.log(`  your mean notices: ${mean(big)} over ${big.length} lead and supporting parts; ${mean(bit)} over ${bit.length} bit parts`);
  // Whether hiring writers pays too well: compare this line with a run made with off=writer.
  const own = all.filter((c) => c.ambition === 'voice').flatMap((c) => c.directed);
  const sequels = all.reduce((s, c) => s + c.sequels[0], 0);
  console.log(`  sequels that kept their lead: ${pct(all.reduce((s, c) => s + c.sequels[1], 0), sequels)} of ${sequels}`);
  console.log(`  voice careers, films you directed: ${own.length}; mean script ${mean(own.map((x) => x[0]))}; mean critic ${mean(own.map((x) => x[1]))}; median return on cost ${median(own.map((x) => x[2])).toFixed(2)}; with added parts that signed ${pct(own.filter((x) => x[3] > 0).length, own.length)}`);
  console.log(`    mean quality ${mean(own.map((x) => x[4]))}; median gross $${median(own.map((x) => x[5])).toFixed(1)}M; mean profit $${mean(own.map((x) => x[6]))}M; median off-screen cost $${median(own.map((x) => x[3])).toFixed(2)}M`);
  // A film no added name signed for is the same film in every run, so it only waters a comparison down.
  const crowded = own.filter((x) => x[3] > 0);
  console.log(`    only films with added parts (${crowded.length}): script ${mean(crowded.map((x) => x[0]))}; quality ${mean(crowded.map((x) => x[4]))}; critic ${mean(crowded.map((x) => x[1]))}; median gross $${median(crowded.map((x) => x[5])).toFixed(1)}M; mean profit $${mean(crowded.map((x) => x[6]))}M; median return ${median(crowded.map((x) => x[2])).toFixed(2)}`);
  console.log(`    rewrites for added parts: ${sum((c) => c.rewrites[0])}; given to another rewriter ${sum((c) => c.rewrites[1])}`);
  // One entry per voice career, `seed:mean critic:total gross:total profit`, so two runs on the same seeds can be paired.
  const pairs = all.filter((c) => c.ambition === 'voice' && c.directed.length).map((c) => {
    const sum = (k: 1 | 5 | 6): number => c.directed.reduce((s, x) => s + x[k], 0);
    return `${c.seed}:${(sum(1) / c.directed.length).toFixed(1)}:${sum(5).toFixed(1)}:${sum(6).toFixed(1)}`;
  });
  console.log(`  pairs ${pairs.join(' ')}`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === '--worker') {
    await worker(Number(args[1]), Number(args[2]), (args[3] ?? 'medium') as 'small' | 'medium' | 'full', Number(args[4] ?? 0), offSet(args));
    return;
  }
  const careers = Number(args[0] ?? 240);
  const workers = Number(args[1] ?? 8);
  const size = args[2] ?? 'medium';
  const offset = Number(args[3] ?? 0);
  const off = offSet(args);
  if (off.size) console.log(`switches: ${switchArgs(off).join(' ')}`);
  const per = Math.ceil(careers / workers);
  const t0 = performance.now();
  const results: CareerStats[] = [];
  await Promise.all(Array.from({ length: workers }, (_, w) => new Promise<void>((resolve) => {
    const from = w * per;
    const to = Math.min(careers, from + per);
    if (from >= to) return resolve();
    const child = spawn('npx', ['vite-node', 'scripts/acceptance.ts', '--worker', String(from), String(to), size, String(offset), ...switchArgs(off)], { shell: true });
    let buf = '';
    child.stdout.on('data', (b) => {
      buf += b.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const l of lines) if (l.startsWith('{')) results.push(JSON.parse(l) as CareerStats);
    });
    // A worker's errors must reach the terminal, not vanish with the child process.
    child.stderr.on('data', (b) => console.error(b.toString().trimEnd()));
    child.on('close', () => resolve());
  })));
  report(results);
  console.log(`\n${results.length} careers in ${((performance.now() - t0) / 1000).toFixed(0)} s (${size} world)`);
}

void main();
