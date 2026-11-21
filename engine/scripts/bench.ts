/**
 * world-sim-plan §5.9's budget: a full world year at full scale (about 12,000 people, 100
 * studios, about 600 films a year) in well under a second; 60 years in under a minute.
 *   npx vite-node scripts/bench.ts [years]
 */
import { createWorld, FULL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { FLAG, STAGE, yearOf } from '../src/game/world.ts';

const years = Number(process.argv[2] ?? 60);
let t = performance.now();
let w = createWorld(1, FULL);
const create = performance.now() - t;
const perYear: number[] = [];
for (let y = 0; y < years; y++) {
  t = performance.now();
  w = runYears(w, 1);
  perYear.push(performance.now() - t);
}
let alive = 0;
let actors = 0;
for (let i = 0; i < w.people.count; i++) if (w.people.get('flags', i) & FLAG.alive) { alive++; if (w.people.get('role', i) & 1) actors++; }
let released = 0;
for (let f = 0; f < w.films.count; f++) if (w.films.get('stage', f) === STAGE.released && yearOf(w.films.get('release', f)) === yearOf(w.q) - 1) released++;
const total = perYear.reduce((a, b) => a + b, 0);
const sorted = [...perYear].sort((a, b) => a - b);
console.log(`create: ${(create / 1000).toFixed(2)} s`);
console.log(`${years} years: ${(total / 1000).toFixed(1)} s; per year median ${sorted[Math.floor(sorted.length / 2)]?.toFixed(0)} ms, max ${sorted[sorted.length - 1]?.toFixed(0)} ms`);
console.log(`people ever: ${w.people.count}, alive: ${alive} (actors ${actors}); films ever: ${w.films.count}; released last year: ${released}; heap ${(process.memoryUsage().heapUsed / 1e6).toFixed(0)} MB`);
