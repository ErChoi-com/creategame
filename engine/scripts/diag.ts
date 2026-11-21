/**
 * Tuning diagnostics (open-calendar §11.8): the Standing, money and work distribution of the NPC
 * population, and one UI-like career year by year.
 *   npx vite-node scripts/diag.ts [small|full] [years]
 */
import { createWorld, FULL, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { FLAG, ROLE, yearOf } from '../src/game/world.ts';
import { standingScore } from '../src/actor/standing.ts';

const size = process.argv[2] === 'full' ? FULL : SMALL;
const years = Number(process.argv[3] ?? 20);
let w = createWorld(3, size);
const peak = new Map<number, number>();
for (let y = 0; y < years; y++) {
  w = runYears(w, 1);
  for (let i = 0; i < w.people.count; i++) {
    if (!(w.people.get('role', i) & ROLE.actor)) continue;
    const s = standingScore({ heat: w.people.get('heat', i), prestige: w.people.get('prestige', i), affection: w.people.get('affection', i), notoriety: w.people.get('notoriety', i) });
    peak.set(i, Math.max(peak.get(i) ?? 0, s));
  }
}
const debutsAfter = [...peak.entries()].filter(([i]) => w.people.get('cohort', i) > 2026 && w.people.get('credits', i) > 0);
console.log(`NPC actors who debuted in the run and worked: ${debutsAfter.length}; peaked >= 35: ${debutsAfter.filter(([, s]) => s >= 35).length}; >= 45: ${debutsAfter.filter(([, s]) => s >= 45).length}; >= 50: ${debutsAfter.filter(([, s]) => s >= 50).length}`);
const p = w.people;
const st: number[] = [];
const heat: number[] = [];
const cash: number[] = [];
const credits: number[] = [];
for (let i = 0; i < p.count; i++) {
  if (!(p.get('role', i) & ROLE.actor) || (p.get('flags', i) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
  st.push(standingScore({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) }));
  heat.push(p.get('heat', i));
  cash.push(p.get('peakCash', i));
  credits.push(p.get('credits', i) / Math.max(1, yearOf(w.q) - p.get('cohort', i)));
}
const q = (xs: number[], f: number) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * f)]?.toFixed(1);
console.log(`working actors ${st.length}`);
console.log(`standing p50 ${q(st, 0.5)} p90 ${q(st, 0.9)} p99 ${q(st, 0.99)} max ${q(st, 0.9999)}; >=40 ${st.filter((x) => x >= 40).length}, >=60 ${st.filter((x) => x >= 60).length}, >=80 ${st.filter((x) => x >= 80).length}`);
console.log(`heat p50 ${q(heat, 0.5)} p90 ${q(heat, 0.9)} p99 ${q(heat, 0.99)}`);
console.log(`peak cash p50 ${q(cash, 0.5)} p90 ${q(cash, 0.9)} p99 ${q(cash, 0.99)}`);
console.log(`credits per year p50 ${q(credits, 0.5)} p90 ${q(credits, 0.9)}`);
