/**
 * design/part-09 §9.5 (the sequel-value curve) and part-06 §6.4–§6.5 (Indispensability and the
 * holdout): a hit can start a franchise; the lead's hold on it grows with each installment; a lead
 * who is hard to replace can hold out — money against the studio's goodwill (§11.5).
 */
import { clamp } from '../core/util.ts';

/** A fade from 0 to 1 around `mid`, `width` wide: a slope, never a wall (part-09 §9.5, "the edges are fades"). */
function fade(x: number, mid: number, width: number): number {
  return 1 / (1 + Math.exp(-(x - mid) / width));
}

/**
 * Chance that a film becomes installment 1 of a franchise. Any film can, whatever its budget, and
 * who owns the IP does not change the odds: ownership decides who may make the sequel, not whether
 * a franchise starts. Audience and return fade in smoothly. At audience 60 and return 1.3 the
 * chance is 0.15, the old threshold value, with no jump.
 */
export function franchiseChance(audience: number, roi: number): number {
  return clamp(0.6 * fade(audience, 60, 8) * fade(roi, 1.3, 0.25), 0, 0.6);
}

/** The share of studio sequels that go out under their own name (part-09 §9.5, spin-off). */
export const SPINOFF_SHARE = 0.2;

/**
 * How hard the studio holds onto a property it owns (part-09 §9, v33; the Python engine's
 * studio_protectiveness). It grows with proven installments and with audience love, capped at 100.
 */
export function studioProtectiveness(installments: number, audience: number): number {
  return clamp(9.0 * Math.min(installments, 8) + 0.7 * Math.max(0, audience - 50), 0, 100);
}

/** The price to buy a studio-owned franchise (part-09 §9, v34): recent gross × multiple × a protectiveness premium. */
export function buyoutCost(trailingGross: number, protectiveness: number): number {
  return 2.5 * Math.max(0, trailingGross) * (1 + 0.5 * (clamp(protectiveness, 0, 100) / 100));
}

/** The chance the studio refuses a sale at all (v33). Capped well short of certain. */
export function buyoutRefusalChance(protectiveness: number): number {
  return clamp(0.007 * clamp(protectiveness, 0, 100), 0, 0.7);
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
