/**
 * design/part-04-the-actor.md §4.4 — casting: Fit, Utility and the offer odds, and §4.8's
 * quarters per project. Ported from callback/engine/actor/offers.py where the idea is kept
 * (age mismatch, typecasting penalty, Utility's weights, the logistic offer probability); the
 * hard gates (Voice, Physicality, Look) are cut (DESIGN.md).
 */
import { clamp, positivePart, sigmoid } from '../core/util.ts';
import { gatekeeperScore, GATEKEEPERS, type Gatekeeper, type Standing } from './standing.ts';

/** Age-mismatch penalty scale for voice roles (part-09 §9 animation; Python ANIMATION_AGE_MISMATCH_MULT). */
export const ANIMATION_AGE_MISMATCH_MULT = 0.15;

/** Playing far from your age costs; playing younger costs 1.6× more (§4.4). A voice role
 * costs ANIMATION_AGE_MISMATCH_MULT of that: nobody sees the actor, so
 * the age on the page barely matters. There is no Look gate and no age cliff in TS at all
 * (casting.ts header: the hard gates were cut) — the scaled penalty is the whole effect. */
export function ageMismatchPenalty(charAge: number, age: number, isAnimation = false): number {
  const d = Math.abs(charAge - age);
  if (d <= 4) return 0;
  let p = 2.2 * Math.pow(d - 4, 1.35);
  if (charAge < age) p *= 1.6;
  if (isAnimation) p *= ANIMATION_AGE_MISMATCH_MULT;
  return Math.min(p, 70);
}

/** How much of a stretch a role is against your Persona: 0.45 × the affinity gap, per vector. */
export function typecastingPenalty(genreAffinity: number, typeAffinity: number, strictness: number): number {
  return 0.45 * (100 - genreAffinity) * strictness + 0.45 * (100 - typeAffinity) * strictness;
}

/** A sharply defined actor reads as a sure thing to studios and as stale to auteurs. */
export function gatekeeperLegibilityMultiplier(g: Gatekeeper, legibility: number): number {
  const w = GATEKEEPERS[g];
  const base = 1 + 0.9 * (w.prestige - w.heat);
  return 1 + (base - 1) * clamp(legibility, 0, 100) / 100;
}

export function fitScore(charAge: number, age: number, genreAffinity: number, typeAffinity: number, strictness: number, g: Gatekeeper, legibility: number, isAnimation = false): number {
  return clamp(100 - ageMismatchPenalty(charAge, age, isAnimation) - typecastingPenalty(genreAffinity, typeAffinity, strictness) * gatekeeperLegibilityMultiplier(g, legibility), 0, 100);
}

export const BREAKING_TYPE_THRESHOLD = 40;

/**
 * Against type (§4.2): the part is this far from what the town sees in you, measured from your own lane
 * (your strongest genre and type), not from a perfect fit. Someone with no type yet breaks none
 * (playtest 2026-12-04: nearly every offer read "against type", and each paid the break-type prize).
 */
export function againstType(genre: readonly number[], type: readonly number[], genreIndex: number, typeIndex: number): boolean {
  const lane = typecastingPenalty(Math.max(...genre), Math.max(...type), 0.6);
  return typecastingPenalty(genre[genreIndex] ?? 0, type[typeIndex] ?? 0, 0.6) - lane >= BREAKING_TYPE_THRESHOLD;
}

export interface UtilityInputs {
  readonly standing: Standing;
  readonly gatekeeper: Gatekeeper;
  readonly fit: number;
  readonly craft: number;
  readonly gift: number;
  /** Σ 0.30·affinity − 0.55·grudge over people attached to the production. */
  readonly relationship: number;
  readonly quote: number;
  readonly feeCeiling: number;
}

/** §4.4: Fit's share of Utility, and how steeply offer odds follow Utility. */
const FIT_WEIGHT = 0.35;
const OFFER_SLOPE = 0.11;

/**
 * §4.4 / §4.9: what a part's age leaves of your chance at it, 1 at your own age. It is the age mismatch penalty as the
 * offer odds feel it, through Fit. Never 0: the penalty is capped, so a far part is a long shot, not shut.
 */
export function ageOdds(charAge: number, age: number, isAnimation = false): number {
  return Math.exp(-OFFER_SLOPE * FIT_WEIGHT * ageMismatchPenalty(charAge, age, isAnimation));
}

/** §4.4 Utility: how much a production wants you. */
export function utility(u: UtilityInputs): number {
  const overage = Math.min(u.quote / Math.max(u.feeCeiling, 1e-6) - 1, 1);
  return 0.4 * gatekeeperScore(u.standing, u.gatekeeper) + FIT_WEIGHT * u.fit + 0.15 * (0.6 * u.craft + 0.4 * u.gift) + u.relationship - 12 * positivePart(overage);
}

export function offerProbability(utilityValue: number, difficulty: number): number {
  return sigmoid(OFFER_SLOPE * (utilityValue - difficulty));
}

/** §4.4: Utility − difficulty > 14 is a straight offer, no audition. */
export const DIRECT_OFFER_MARGIN = 14;

/** §4.8: an indie shoot is one quarter, a studio feature two — never three, however big the film (time package, 2026-12-07: shoots are capped at 2 quarters). */
export function quartersFor(budget: number, isSeries: boolean): number {
  if (isSeries) return 2;
  return Math.round(clamp(0.426 + 1.441 * Math.log10(Math.max(budget, 0.01) + 1), 1, 2));
}

/** The fee band by billing, as a share of the film's budget (offers.BILLING_FEE_SHARE). */
export const FEE_SHARE = { lead: [0.01, 0.3], supporting: [0.003, 0.09], bit: [0.0006, 0.02] } as const;

/** Scale: what any credited part pays at minimum, by billing ($M), rising with the film's size. */
export const SCALE_PAY = { lead: 0.06, supporting: 0.025, bit: 0.008 } as const;

export function fee(billing: keyof typeof FEE_SHARE, budget: number, leverage: number, z: number): number {
  const [lo, hi] = FEE_SHARE[billing];
  return Math.max(SCALE_PAY[billing] * (1 + budget / 40), budget * (lo + (hi - lo) * clamp(leverage + 0.18 * z, 0, 1)));
}
