/**
 * design/part-09 §9.3 (genre boom and bust) and part-10 §10.6 (the Era, pillar 5): the industry
 * moves on its own. Genre demand mean-reverts with noise and follows hits; every 10–15 years the
 * Era turns, one lane collapses and another opens.
 */
import { clamp } from '../core/util.ts';
import type { Rng } from '../core/rng.ts';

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
export function nextHeat(heat: readonly number[], hits: readonly number[], r: Rng): number[] {
  return heat.map((h, g) => clamp(h + 0.04 * (50 - h) + r.gauss(0, 1.5) + 4.0 * (hits[g] ?? 0), 10, 90));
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
  const next = heat.map((h, g) => (g === rose ? clamp(h + 15, 10, 90) : g === fell ? clamp(h - 15, 10, 90) : h));
  return { heat: next, rose, fell, name: ERA_NAMES[(era + 1) % ERA_NAMES.length] as string };
}

// orphan-ok: UI presentation helper converting numerical heat to human-readable demand words
export function demandWord(d: number): string {
  return d >= 80 ? 'on fire' : d >= 65 ? 'hot' : d >= 50 ? 'steady' : d >= 35 ? 'cool' : 'cold';
}
