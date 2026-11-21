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

/** One year of demand: pull toward 50, noise, and a push from this year's hits (−1..1 per genre). */
export function nextHeat(heat: readonly number[], hits: readonly number[], r: Rng): number[] {
  return heat.map((h, g) => clamp(h + 0.2 * (50 - h) + r.gauss(0, 6) + 10 * (hits[g] ?? 0), 5, 95));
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
  const next = heat.map((h, g) => (g === rose ? clamp(h + 30, 5, 95) : g === fell ? clamp(h - 35, 5, 95) : h));
  return { heat: next, rose, fell, name: ERA_NAMES[(era + 1) % ERA_NAMES.length] as string };
}

export function demandWord(d: number): string {
  return d >= 80 ? 'on fire' : d >= 65 ? 'hot' : d >= 50 ? 'steady' : d >= 35 ? 'cool' : 'cold';
}
