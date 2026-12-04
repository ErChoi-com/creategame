/**
 * Tuning diagnostics (open-calendar §11.8): the Standing, money and work distribution of the NPC
 * population, and one UI-like career year by year.
 *   npx vite-node scripts/diag.ts [small|full] [years] [seed]
 */
import { createWorld, FULL, SMALL } from '../src/game/population.ts';
import { step } from '../src/game/loop.ts';
import { skillOf } from '../src/game/market.ts';
import { KINDS } from '../src/actor/ambition.ts';
import { USUAL_BLEND } from '../src/game/production.ts';
import { forecastSequel, seriesBacking } from '../src/game/series.ts';
import { franchiseValue } from '../src/game/franchise_sale.ts';
import { buyoutRefusalChance, sequelChance, studioProtectiveness } from '../src/genre/franchise.ts';
import { calculateMarketingShare } from '../src/actor/reception.ts';
import { studioTendencies } from '../src/studio/tendencies.ts';
import { STUDIO_KINDS } from '../src/studio/studios.ts';
import { FILM_FLAGS, FLAG, ROLE, STAGE, quarterOf, yearOf, type World } from '../src/game/world.ts';
import { BILLING_WEIGHT, standingScore, starPower } from '../src/actor/standing.ts';

const size = process.argv[2] === 'full' ? FULL : SMALL;
const years = Number(process.argv[3] ?? 20);
let w = createWorld(Number(process.argv[4] ?? 3), size);
const peak = new Map<number, number>();
// Director skill and the lead's star power as each film comes out, read the quarter it is released.
const atRelease = new Map<number, { dirSkill: number; star: number }>();
let seen = 0;
// The margin trend as each sequel is planned (§9.5), read from the world the studio saw.
const planned: { film: number; last: number; backing: number; lost: boolean; behind: boolean }[] = [];
let born = w.films.count;

// Sale prices (part-09 §9.12a): each sale as it was priced, beside a PROPOSED price from expected future profit.
// The proposal is a reading only: it is worked out each winter on the world as it stands, and changes nothing.
interface Sale { year: number; tv: boolean; price: number; trailing: number; budget: number; own: number; theirs: number; bidders: number; buyer: number }
const sold: Sale[] = [];
const proposed: Sale[] = [];
const examples: string[] = [];
// The proposal's own record of who holds what, so a series it has moved is not counted as sold again every winter.
const movedTo = new Map<number, number>();
let onMarket = 0;
// What each studio has paid or been paid in the replay, on top of the cash it really has: a buyer cannot spend the same money twice.
const ledger = new Map<number, number>();
const cashIn = (v: World, s: number) => v.studios.get('cash', s) + (ledger.get(s) ?? 0);
// Proposed sales expected to survive the refusal roll today's sales have already passed.
let survive = 0;
const screenOf = (v: World, film: number) => v.films.get('budget', film) - v.films.get('extraPay', film);
/** Expected profit of the series' future films in this studio's hands. `later` is how many films the world's series run to, per film made. */
function worth(v: World, k: number, s: number, later: number): number {
  const fr = v.franchises;
  const last = fr.get('last', k) - 1;
  if (last < 0) return 0;
  const budget = Math.max(0.5, screenOf(v, last) * seriesBacking(v, k, s));
  const f = forecastSequel(v, k, s, budget);
  const mkt = calculateMarketingShare(budget, studioTendencies(v.seed, s, v.studios.get('kind', s)).marketingPush);
  const profit = Math.max(0, (f.roi - 1) * budget * (1 + mkt));
  const prot = studioProtectiveness(fr.get('installments', k), fr.get('audience', k));
  const idle = Math.max(1, yearOf(v.q) - fr.get('lastYear', k));
  let never = 1;
  for (let y = idle; y < idle + 20; y++) never *= 1 - sequelChance(f.edge, f.roi, y, prot);
  return profit * (1 - never) * later;
}
const laterFilms = (v: World) => {
  let films = 0;
  for (let k = 0; k < v.franchises.count; k++) films += v.franchises.get('installments', k);
  return films / Math.max(1, v.franchises.count); // 1 / (1 - share of series films that got another)
};
function readSale(v: World, k: number, price: number, buyer: number, bidders: number): Sale {
  const last = v.franchises.get('last', k) - 1;
  const later = laterFilms(v);
  return {
    year: yearOf(v.q), tv: last >= 0 && KINDS[v.films.get('kind', last)] === 'tv', price, bidders,
    buyer, trailing: v.franchises.get('trailing', k), budget: last >= 0 ? screenOf(v, last) : 0,
    own: worth(v, k, v.franchises.get('studio', k), later), theirs: worth(v, k, buyer, later),
  };
}
function propose(v: World): void {
  const fr = v.franchises;
  const later = laterFilms(v);
  for (let k = 0; k < fr.count; k++) {
    if (!fr.get('alive', k) || fr.get('playerOwned', k)) continue;
    const holder = movedTo.get(k) ?? fr.get('studio', k);
    onMarket++;
    const floor = worth(v, k, holder, later);
    let best = -1, top = 0, bidders = 0;
    for (let s = 0; s < v.studios.count; s++) {
      if (s === holder) continue;
      const bid = Math.min(worth(v, k, s, later), cashIn(v, s));
      if (bid <= floor * 1.1) continue; // today's SALE_MARGIN, kept
      bidders++;
      if (bid > top) { best = s; top = bid; }
    }
    if (best < 0) continue;
    // `own` is read for the real holder, so put the proposal's holder in its place.
    proposed.push({ ...readSale(v, k, floor + (top - floor) * bidders / (bidders + 1), best, bidders), own: floor });
    movedTo.set(k, best);
    const price = proposed.at(-1)!.price;
    ledger.set(best, (ledger.get(best) ?? 0) - price);
    ledger.set(holder, (ledger.get(holder) ?? 0) + price);
    survive += 1 - buyoutRefusalChance(studioProtectiveness(fr.get('installments', k), fr.get('audience', k)));
  }
}
for (let y = 0; y < years; y++) {
  const end = w.q + 4;
  while (w.q < end) {
    const before = w;
    if (quarterOf(before.q) === 0 && !before.cursor) propose(before);
    w = step(w).world;
    for (; born < w.films.count; born++) {
      const k = w.films.get('franchise', born);
      if (k < 0 || k >= before.franchises.count || w.films.get('honours', born) & FILM_FLAGS.spinoff) continue;
      const last = before.franchises.get('last', k) - 1;
      if (last < 0) continue;
      let behind = false;
      for (const f of before.live) if (before.films.get('franchise', f) === k && before.films.get('stage', f) !== STAGE.released && before.films.get('stage', f) !== STAGE.dead) behind = true;
      planned.push({ film: born, last, backing: seriesBacking(before, k, w.films.get('studio', born)), lost: before.films.get('profit', last) < 0, behind });
    }
    for (const e of w.log.since(seen)) {
      seen = e.id + 1;
      if (e.kind === 'franchise_sold' && e.t === before.q) {
        const s = e.data as Record<string, any>;
        sold.push(readSale(before, s.franchise, s.price, s.buyer, 0));
        if (examples.length < 3 && KINDS[before.films.get('kind', before.franchises.get('last', s.franchise) - 1)] === 'tv') {
          const x = sold.at(-1)!;
          examples.push(`TV example: price ${x.price.toFixed(1)} trailing ${x.trailing.toFixed(1)} budget ${x.budget.toFixed(1)} value today ${franchiseValue(before, s.franchise, yearOf(before.q)).toFixed(1)} proposed worth seller ${x.own.toFixed(1)} buyer ${x.theirs.toFixed(1)}`);
        }
      }
      if (e.kind !== 'released') continue;
      const d = e.data as Record<string, any>;
      const pp = w.people;
      const dir = d.director as number;
      const lead = (d.cast as number[][]).find((c) => c[1] === 0)?.[0] ?? -1;
      atRelease.set(d.film, {
        dirSkill: dir >= 0 ? skillOf(pp, dir, w.norms) : 45,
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
    if (p.get('role', i) & ROLE.director) dirs.push({ skill: skillOf(p, i, w.norms), idle: yearOf(w.q) - p.get('lastCredit', i) > 2 });
  }
  const sorted = dirs.map((x) => x.skill).sort((a, b) => b - a);
  const filmsPerYear = [...atRelease.keys()].length / years;
  console.log(`\nactors alive ${stars.length}; star power >= 36: ${stars.filter((x) => x >= 36).length}, >= 46: ${stars.filter((x) => x >= 46).length}, >= 67: ${stars.filter((x) => x >= 67).length}`);
  console.log(`directors alive ${sorted.length}; releases a year ${filmsPerYear.toFixed(0)}; skill median ${q(sorted, 0.5)}, mean of the best ${filmsPerYear.toFixed(0)}: ${(sorted.slice(0, Math.round(filmsPerYear)).reduce((s, x) => s + x, 0) / Math.max(1, Math.min(sorted.length, Math.round(filmsPerYear)))).toFixed(1)}; >= 58: ${sorted.filter((x) => x >= 58).length}; no release in 2 years: ${dirs.filter((x) => x.idle).length}`);
}

// Franchise shapes (part-09 §9.5): compare before and after a series change. Shapes, not targets.
{
  const f = w.films;
  const fr = w.franchises;
  interface R { b: number; gm: number; roi: number; sequel: boolean; selfPaid: boolean }
  const rs: R[] = [];
  const sales = new Map<number, { q: number; from: number; to: number }[]>();
  for (const e of w.log.since(0)) {
    const d = e.data as Record<string, any>;
    if (e.kind === 'released') {
      const b = f.get('budget', d.film);
      rs.push({ b, gm: f.get('gross', d.film) / b, roi: f.get('roi', d.film), sequel: f.get('franchise', d.film) >= 0 && f.get('installment', d.film) > 1, selfPaid: !!d.selfFinanced });
    }
    if (e.kind === 'franchise_sold') {
      const list = sales.get(d.franchise) ?? [];
      list.push({ q: e.t, from: d.seller, to: d.buyer });
      sales.set(d.franchise, list);
    }
  }
  const at = (xs: number[], p2: number) => ([...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p2)] ?? 0).toFixed(2);
  console.log('\nsequels against originals, by budget (gross/budget p5/p50/p95; share with roi < 0.6)');
  for (const [name, lo, hi] of [['under 19', 0, 19], ['19-100', 19, 100], ['100+', 100, 1e9]] as const) {
    for (const sequel of [false, true]) {
      const x = rs.filter((r) => !r.selfPaid && r.b >= lo && r.b < hi && r.sequel === sequel);
      const gm = x.map((r) => r.gm);
      console.log(`${name.padEnd(9)} ${sequel ? 'sequel  ' : 'original'} n ${x.length} ${at(gm, 0.05)}/${at(gm, 0.5)}/${at(gm, 0.95)} min ${at(gm, 0)} bad ${(100 * x.filter((r) => r.roi < 0.6).length / Math.max(1, x.length)).toFixed(1)}%`);
    }
  }
  const year = yearOf(w.q);
  let alive = 0, idle = 0, long = 0;
  const inst: number[] = [];
  for (let k = 0; k < fr.count; k++) {
    inst.push(fr.get('installments', k));
    if (fr.get('installments', k) >= 4) long++;
    if (!fr.get('alive', k)) continue;
    alive++;
    if (year - fr.get('lastYear', k) > 6) idle++;
  }
  const all = [...sales.values()];
  const total = all.reduce((s, l) => s + l.length, 0);
  const back = all.reduce((s, l) => s + l.filter((x, i) => i > 0 && x.to === l[i - 1]!.from && x.q - l[i - 1]!.q <= 8).length, 0);
  console.log(`series ${fr.count} alive ${alive} idle>6y ${idle} with 4+ films ${long} films p50/p95/max ${at(inst, 0.5)}/${at(inst, 0.95)}/${at(inst, 1)}`);
  console.log(`series sales ${total}, sold straight back within 2y ${back}`);
  // Shared universes (§9.6): how many grew, and what a team-up returns beside the same heads' other sequels.
  const subs = Array.from({ length: fr.count }, (_, k) => k).filter((k) => fr.get('parent', k));
  const heads = new Set(subs.map((k) => fr.get('parent', k) - 1));
  const together: number[] = [], alone: number[] = [];
  for (const e of w.log.since(0)) {
    const d = e.data as Record<string, any>;
    if (e.kind !== 'released' || !heads.has(d.franchise) || d.installment <= 1) continue;
    const honours = f.get('honours', d.film);
    if (!(honours & FILM_FLAGS.spinoff)) (honours & FILM_FLAGS.teamup ? together : alone).push(f.get('roi', d.film));
  }
  console.log(`universes ${heads.size} sub-series ${subs.length} (one film so far ${subs.filter((k) => fr.get('installments', k) === 1).length}); heads' sequels: team-ups ${together.length} roi p50 ${at(together, 0.5)} losing ${together.filter((x) => x < 1).length}, others ${alone.length} roi p50 ${at(alone, 0.5)} losing ${alone.filter((x) => x < 1).length}`);
  const cash = Array.from({ length: w.studios.count }, (_, s) => w.studios.get('cash', s));
  const rois = rs.filter((r) => !r.selfPaid).map((r) => r.roi);
  console.log(`studio cash p10/p50/p90 ${at(cash, 0.1)}/${at(cash, 0.5)}/${at(cash, 0.9)} broke ${cash.filter((c) => c < 0).length} of ${cash.length}`);
  console.log(`all studio films roi p5/p50/p95 ${at(rois, 0.05)}/${at(rois, 0.5)}/${at(rois, 0.95)} releases ${rois.length}`);
}

// The margin trend (part-09 §9.5): what follows a main film whose margin rose or fell against the series film before it.
// A big result is a profit or loss above what the studio's films usually show (the engine's own blend). Pairs without a next film show how often one came.
{
  const f = w.films;
  const chains = new Map<number, { budget: number; screen: number; roi: number; big: boolean }[]>();
  const usual = new Map<number, number>();
  for (const e of w.log.since(0)) {
    if (e.kind !== 'released') continue;
    const d = e.data as Record<string, any>;
    const u = usual.get(d.studio) ?? 0;
    const size = Math.abs(d.profit);
    const big = u > 0 && size > u;
    if (!d.selfFinanced) usual.set(d.studio, u === 0 ? size : u + USUAL_BLEND * (size - u));
    if (d.franchise < 0 && f.get('franchise', d.film) < 0) continue;
    if (f.get('honours', d.film) & FILM_FLAGS.spinoff) continue;
    const k = f.get('franchise', d.film);
    const list = chains.get(k) ?? [];
    list.push({ budget: f.get('budget', d.film), screen: f.get('budget', d.film) - f.get('extraPay', d.film), roi: f.get('roi', d.film), big });
    chains.set(k, list);
  }
  const mid = (xs: number[]) => ([...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] ?? 0).toFixed(2);
  const share = (n: number, of: number) => `${(100 * n / Math.max(1, of)).toFixed(0)}%`;
  const screen = (i: number) => f.get('budget', i) - f.get('extraPay', i);
  const backed = planned.filter((x) => x.backing > 1.001);
  console.log(`\nsequels planned ${planned.length}, with an earlier one still unreleased ${planned.filter((x) => x.behind).length}; backed up ${backed.length}, of them after a loss ${backed.filter((x) => x.lost).length}`);
  for (const [name, lo, hi] of [['cut (under 0.9)', 0, 0.9], ['about flat', 0.9, 1.1], ['raise (over 1.1)', 1.1, 99]] as const) {
    const x = planned.filter((p2) => p2.backing >= lo && p2.backing < hi);
    console.log(`${name.padEnd(16)} n ${x.length} screen budget next/last p50 ${mid(x.map((p2) => screen(p2.film) / screen(p2.last)))}`);
  }
  const drift = [...chains.values()].filter((l) => l.length >= 6).map((l) => l.at(-1)!.screen / l[0]!.screen).sort((a, b) => a - b);
  console.log(`series with 6+ main films ${drift.length}: last/first screen budget p50 ${mid(drift)} p95 ${(drift[Math.floor((drift.length - 1) * 0.95)] ?? 0).toFixed(2)}`);
  console.log('\nmargin trend: what followed (budget and roi are next / last; "up" = next roi beat the last)');
  for (const rise of [true, false]) {
    for (const big of [false, true]) {
      let pairs = 0;
      const budget: number[] = [];
      const roi: number[] = [];
      for (const list of chains.values()) {
        for (let n = 1; n < list.length; n++) {
          const last = list[n]!;
          if ((last.roi > list[n - 1]!.roi) !== rise || last.big !== big) continue;
          pairs++;
          const next = list[n + 1];
          if (!next) continue;
          budget.push(next.screen / last.screen);
          roi.push(next.roi / last.roi);
        }
      }
      console.log(`${rise ? 'rise' : 'fall'} ${big ? 'big  ' : 'small'} n ${pairs} next made ${share(budget.length, pairs)} budget x${mid(budget)} roi x${mid(roi)} up ${share(roi.filter((x) => x > 1).length, roi.length)}`);
    }
  }
}

// Franchise sale prices: today's rule against the proposed one.
{
  const pct = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return [0.1, 0.5, 0.9].map((f2) => (s[Math.floor((s.length - 1) * f2)] ?? 0).toFixed(2)).join('/'); };
  for (const [name, list] of [['today', sold], ['proposed (replayed beside the run, before the refusal roll)', proposed]] as const) {
    const years = [...new Set(list.map((x) => x.year))].sort((a, b) => a - b);
    const per = years.map((y) => list.filter((x) => x.year === y).length);
    console.log(`
franchise sales, ${name}: ${list.length}; by winter ${per.join(' ')}`);
    const bought = new Map<number, number>();
    for (const x of list) bought.set(x.buyer, (bought.get(x.buyer) ?? 0) + 1);
    const most = [...bought.values()].sort((a, b) => b - a);
    console.log(`different buyers ${most.length} of ${w.studios.count} studios; top buyer's share ${(100 * (most[0] ?? 0) / Math.max(1, list.length)).toFixed(0)}%, top three ${(100 * most.slice(0, 3).reduce((s, n) => s + n, 0) / Math.max(1, list.length)).toFixed(0)}%`);
    for (const [kind, x] of [['all', list], ['tv', list.filter((s) => s.tv)], ['film', list.filter((s) => !s.tv)]] as const) {
      console.log(`${kind.padEnd(4)} n ${x.length} price p10/50/90 ${pct(x.map((s) => s.price))} | price/trailing ${pct(x.filter((s) => s.trailing > 0).map((s) => s.price / s.trailing))} | price/last budget ${pct(x.filter((s) => s.budget > 0).map((s) => s.price / s.budget))} | buyer expects no profit ${x.filter((s) => s.theirs <= 0).length} | pays over its expected profit ${x.filter((s) => s.price > s.theirs + 1e-6).length}`);
    }
  }
  console.log(`series films per series (the "later films" figure): ${laterFilms(w).toFixed(2)}`);
  console.log(`proposed sales expected after the refusal roll: ${survive.toFixed(0)} of ${proposed.length}`);
  console.log(`proposed: ${movedTo.size} different series sold; sales per studio-owned series per winter: ${(proposed.length / Math.max(1, onMarket)).toFixed(3)}; today: ${(sold.length / Math.max(1, onMarket)).toFixed(3)}`);
  for (const line of examples) console.log(line);
}
