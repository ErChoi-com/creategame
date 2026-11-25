/**
 * Tuning diagnostics (open-calendar §11.8): the Standing, money and work distribution of the NPC
 * population, and one UI-like career year by year.
 *   npx vite-node scripts/diag.ts [small|full] [years] [seed]
 */
import { createWorld, FULL, SMALL } from '../src/game/population.ts';
import { step } from '../src/game/loop.ts';
import { directorSkill } from '../src/director/director.ts';
import { STUDIO_KINDS } from '../src/studio/studios.ts';
import { FLAG, ROLE, yearOf } from '../src/game/world.ts';
import { BILLING_WEIGHT, standingScore, starPower } from '../src/actor/standing.ts';

const size = process.argv[2] === 'full' ? FULL : SMALL;
const years = Number(process.argv[3] ?? 20);
let w = createWorld(Number(process.argv[4] ?? 3), size);
const peak = new Map<number, number>();
// Director skill and the lead's star power as each film comes out, read the quarter it is released.
const atRelease = new Map<number, { dirSkill: number; star: number }>();
let seen = 0;
for (let y = 0; y < years; y++) {
  const end = w.q + 4;
  while (w.q < end) {
    w = step(w).world;
    for (const e of w.log.since(seen)) {
      seen = e.id + 1;
      if (e.kind !== 'released') continue;
      const d = e.data as Record<string, any>;
      const pp = w.people;
      const dir = d.director as number;
      const lead = (d.cast as number[][]).find((c) => c[1] === 0)?.[0] ?? -1;
      atRelease.set(d.film, {
        dirSkill: dir >= 0 ? directorSkill(pp.get('craft', dir), pp.get('gift', dir), pp.get('prestige', dir)) : 45,
        star: starPower(lead >= 0 ? { heat: pp.get('heat', lead), prestige: pp.get('prestige', lead), affection: pp.get('affection', lead), notoriety: pp.get('notoriety', lead) } : { heat: 10, prestige: 10, affection: 10, notoriety: 5 }),
      });
    }
  }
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

// Studio economics (design/studio-economy-plan.md): every studio-paid release, by budget tier and by studio kind.
{
  const f = w.films;
  interface Row { b: number; roi: number; profit: number; mk: number; rs: number; script: number; craft: number; quality: number; audience: number; demand: number; gm: number; studio: number; dirSkill: number; star: number }
  const rows: Row[] = [];
  for (const e of w.log.since(0)) {
    if (e.kind !== 'released') continue;
    const d = e.data as Record<string, any>;
    if (d.selfFinanced) continue;
    const b = f.get('budget', d.film);
    const gross = f.get('gross', d.film);
    const roi = f.get('roi', d.film);
    const cast = d.cast as number[][];
    const weights = [BILLING_WEIGHT.lead, BILLING_WEIGHT.supporting, BILLING_WEIGHT.bit];
    let sum = 0;
    let craft = 0;
    for (const c of cast) { const bw = weights[c[1] as number] as number; sum += bw; craft += bw * (c[4] as number); }
    rows.push({ b, roi, profit: d.profit, mk: d.marketing / b, rs: (roi * (b + d.marketing)) / gross, script: f.get('script', d.film), craft: sum > 0 ? craft / sum : 45, quality: d.quality, audience: d.audience, demand: d.demand, gm: gross / b, studio: f.get('studio', d.film), dirSkill: atRelease.get(d.film)?.dirSkill ?? 45, star: atRelease.get(d.film)?.star ?? 0 });
  }
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;
  const ms = (xs: number[]) => `${mean(xs).toFixed(1)}/${sd(xs).toFixed(1)}`;
  const share = (xs: Row[], f2: (r: Row) => boolean) => `${((100 * xs.filter(f2).length) / Math.max(1, xs.length)).toFixed(1)}%`;
  console.log('\nstudio releases by tier (mean/sd)');
  for (const [name, lo, hi] of [['micro', 0, 7], ['low', 7, 19], ['mid', 19, 42], ['upper', 42, 100], ['tentpole', 100, 1e9]] as const) {
    const r = rows.filter((x) => x.b >= lo && x.b < hi);
    console.log(`${name.padEnd(9)} n ${r.length} medROI ${med(r.map((x) => x.roi)).toFixed(2)} profitable ${share(r, (x) => x.profit > 0)} roi>2 ${share(r, (x) => x.roi > 2)} profit/budget ${(mean(r.map((x) => x.profit)) / mean(r.map((x) => x.b))).toFixed(3)} gross/budget med ${med(r.map((x) => x.gm)).toFixed(2)} | script ${ms(r.map((x) => x.script))} craft ${ms(r.map((x) => x.craft))} quality ${ms(r.map((x) => x.quality))} audience ${ms(r.map((x) => x.audience))} demand ${ms(r.map((x) => x.demand))} director ${ms(r.map((x) => x.dirSkill))} star ${ms(r.map((x) => x.star))} mkt ${mean(r.map((x) => x.mk)).toFixed(2)} rights ${mean(r.map((x) => x.rs)).toFixed(2)}`);
  }
  console.log('\nstudios by kind ($M)');
  STUDIO_KINDS.forEach((kind, k) => {
    const ids = Array.from({ length: w.studios.count }, (_, s) => s).filter((s) => w.studios.get('kind', s) === k);
    const r = rows.filter((x) => w.studios.get('kind', x.studio) === k);
    const total = r.reduce((s, x) => s + x.profit, 0);
    console.log(`${kind.key.padEnd(11)} studios ${ids.length} films ${r.length} budget ${mean(r.map((x) => x.b)).toFixed(1)} profit/film ${mean(r.map((x) => x.profit)).toFixed(2)} profit/budget ${(mean(r.map((x) => x.profit)) / mean(r.map((x) => x.b))).toFixed(3)} losing ${share(r, (x) => x.profit <= 0)} profit/studio-year ${(total / Math.max(1, ids.length) / years).toFixed(1)}`);
  });
}

// Supply against use: is the talent missing from the town, or do studios pass over it?
{
  const alive = (i: number) => (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive;
  const stars: number[] = [];
  const dirs: { skill: number; idle: boolean }[] = [];
  for (let i = 0; i < p.count; i++) {
    if (!alive(i)) continue;
    if (p.get('role', i) & ROLE.actor) stars.push(starPower({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) }));
    if (p.get('role', i) & ROLE.director) dirs.push({ skill: directorSkill(p.get('craft', i), p.get('gift', i), p.get('prestige', i)), idle: yearOf(w.q) - p.get('lastCredit', i) > 2 });
  }
  const sorted = dirs.map((x) => x.skill).sort((a, b) => b - a);
  const filmsPerYear = [...atRelease.keys()].length / years;
  console.log(`\nactors alive ${stars.length}; star power >= 36: ${stars.filter((x) => x >= 36).length}, >= 46: ${stars.filter((x) => x >= 46).length}, >= 67: ${stars.filter((x) => x >= 67).length}`);
  console.log(`directors alive ${sorted.length}; releases a year ${filmsPerYear.toFixed(0)}; skill median ${q(sorted, 0.5)}, mean of the best ${filmsPerYear.toFixed(0)}: ${(sorted.slice(0, Math.round(filmsPerYear)).reduce((s, x) => s + x, 0) / Math.max(1, Math.min(sorted.length, Math.round(filmsPerYear)))).toFixed(1)}; >= 58: ${sorted.filter((x) => x >= 58).length}; no release in 2 years: ${dirs.filter((x) => x.idle).length}`);
}
