/**
 * design/part-09 §9.3 (genre boom and bust) and part-10 §10.6 (the Era, pillar 5): the industry
 * moves on its own. Genre demand mean-reverts with noise and follows hits; every so often the Era turns, one lane
 * collapses and another opens. How fast demand settles, how much it wanders and how hard it follows hits are drawn
 * per world, and each Era lasts and pushes as much as its own draw says, so booms and busts differ in length and
 * size from one world and one era to the next (user 2026-12-04).
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream, type Rng } from '../core/rng.ts';

type Range = readonly [number, number];

/**
 * Per world. `pull`: how much of the way back to an even market demand comes in a year (0.025 lets a boom last
 * about 25 years, 0.07 about 10). `noise`: how much it wanders on its own. `follow`: how hard it follows the year's hits.
 */
export const DEMAND_RANGES = { pull: [0.025, 0.07], noise: [1, 2.2], follow: [3, 5] } as const satisfies Record<string, Range>;

/** Per Era: how many years it lasts, and how far it lifts one genre and sinks another. */
export const ERA_RANGES = { years: [6, 20], push: [8, 22] } as const satisfies Record<string, Range>;

export type DemandRules = Record<keyof typeof DEMAND_RANGES, number>;

/** This world's demand rules. */
export function demandRules(seed: number): DemandRules {
  const out = {} as DemandRules;
  (Object.keys(DEMAND_RANGES) as (keyof typeof DEMAND_RANGES)[]).forEach((k, i) => {
    const [lo, hi] = DEMAND_RANGES[k];
    out[k] = lo + (hi - lo) * stream(seed, Purpose.cycles, i).float();
  });
  return out;
}

/** How many years the next Era lasts. */
export function eraYears(r: Rng): number {
  return r.int(ERA_RANGES.years[0], ERA_RANGES.years[1]);
}

export const ERA_NAMES = ['the streaming boom', 'the franchise age', 'the prestige revival', 'the short-form era', 'the synthetic era', 'the comeback of the mid-budget film'];

export function initialHeat(r: Rng, n: number): number[] {
  return Array.from({ length: n }, () => clamp(r.gauss(50, 10), 20, 80));
}

/**
 * Each genre's year against the year of the others (§9.3). `sums` and `counts` hold the hit scores of
 * the year's films by genre. A genre rises by doing better than the rest, never because the whole
 * market earned well, so demand moves between genres instead of climbing for all of them. A genre with
 * no films neither rises nor falls.
 */
export function relativeHits(sums: readonly number[], counts: readonly number[]): number[] {
  const mine = sums.map((s, g) => ((counts[g] ?? 0) > 0 ? s / (counts[g] as number) : null));
  const seen = mine.filter((x): x is number => x !== null);
  const typical = seen.reduce((a, b) => a + b, 0) / Math.max(1, seen.length);
  return mine.map((x) => (x === null ? 0 : x - typical));
}

/** One year of demand: slow, broad macro-cycles with gentle mean-reversion and low noise. */
export function nextHeat(heat: readonly number[], hits: readonly number[], r: Rng, rules: DemandRules): number[] {
  return heat.map((h, g) => clamp(h + rules.pull * (50 - h) + r.gauss(0, rules.noise) + rules.follow * (hits[g] ?? 0), 10, 90));
}

export interface EraTurn {
  readonly heat: number[];
  readonly rose: number;
  readonly fell: number;
  readonly name: string;
}

export function turnEra(heat: readonly number[], r: Rng, era: number): EraTurn {
  const rose = r.int(0, heat.length - 1);
  let fell = r.int(0, heat.length - 1);
  if (fell === rose) fell = (fell + 3) % heat.length;
  // Gradual era push: creates broad structural tailwinds/headwinds without abrupt cliffs
  const push = r.uniform(ERA_RANGES.push[0], ERA_RANGES.push[1]);
  const next = heat.map((h, g) => (g === rose ? clamp(h + push, 10, 90) : g === fell ? clamp(h - push, 10, 90) : h));
  return { heat: next, rose, fell, name: ERA_NAMES[(era + 1) % ERA_NAMES.length] as string };
}

// orphan-ok: UI presentation helper converting numerical heat to human-readable demand words
export function demandWord(d: number): string {
  return d >= 80 ? 'on fire' : d >= 65 ? 'hot' : d >= 50 ? 'steady' : d >= 35 ? 'cool' : 'cold';
}
