/**
 * design/part-09 §9.5 (the sequel-value curve) and part-06 §6.4–§6.5 (Indispensability and the
 * holdout): a hit can start a franchise; the lead's hold on it grows with each installment; a lead
 * who is hard to replace can hold out — money against the studio's goodwill (§11.5).
 */
import { clamp } from '../core/util.ts';

/** A hit studio picture or tentpole may become installment 1 of a franchise. */
export function franchiseChance(audience: number, roi: number, bigFilm: boolean): number {
  if (!bigFilm || audience < 60 || roi < 1.3) return 0;
  return clamp(0.15 + 0.01 * (audience - 60) + 0.1 * (roi - 1.3), 0, 0.6);
}

/** Each year a live franchise may greenlight its next installment. */
export function sequelChance(lastAudience: number, yearsSince: number, installments: number): number {
  if (yearsSince < 1 || yearsSince > 6) return 0;
  return clamp(0.35 + 0.012 * (lastAudience - 60) - 0.04 * Math.max(0, installments - 4), 0.05, 0.8);
}

/** The lead's hold grows with every installment the audience liked. */
export function indispensabilityGain(audience: number): number {
  return clamp(8 + 0.5 * (audience - 55), 0, 22);
}

/** Franchise strength (DESIGN.md): installments × the last audience score / 100. */
export function strength(installments: number, audience: number): number {
  return (installments * audience) / 100;
}

export type HoldoutResult = 'paid' | 'recast' | 'firm';

/** Resolve a holdout from the lead's Indispensability and the studio's goodwill (−50..50); u is uniform. */
export function holdout(indisp: number, goodwill: number, u: number): HoldoutResult {
  const paid = clamp(0.2 + 0.006 * indisp + 0.004 * goodwill, 0.05, 0.85);
  const recast = clamp(0.4 - 0.005 * indisp - 0.003 * goodwill, 0.05, 0.6);
  return u < paid ? 'paid' : u < paid + recast ? 'recast' : 'firm';
}

export const HOLDOUT_MIN_INDISPENSABILITY = 30;
export const HOLDOUT_RAISE = 1.6;
