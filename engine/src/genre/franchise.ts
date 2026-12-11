/**
 * design/part-09 §9.5 (the sequel-value curve) and part-06 §6.4–§6.5 (Indispensability and the
 * holdout): a hit can start a franchise; the lead's hold on it grows with each installment; a lead
 * who is hard to replace can hold out — money against the studio's goodwill (§11.5).
 */
import { clamp, sigmoid } from '../core/util.ts';
import type { Rng } from '../core/rng.ts';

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

/**
 * Chance a sequel the studio is making goes to a supporting character instead (part-09 §9.5, "The spin-off is the
 * supporting actor's lottery ticket"): how well they were reviewed in the last film, and how its audience took it.
 * The two centres are the doc's. `characterMemorability` has no stat in the engine, so it is left out.
 */
export function spinoffChance(notices: number, audience: number): number {
  return sigmoid(0.09 * (notices - 70) + 0.06 * (audience - 60));
}

/** Shared universes (§9.6). All three are design choices: the research found no study that measures them. */
/** How much of a rushed release's penalty a film feels when the last release was another series of its universe. */
export const FAMILY_RUSH = 0.5;
/** How much another series of the universe moves an opening: its latest film's audience against typical, and its wear (§9.5). */
export const FAMILY_TRUST = 0.3;
/** How much a series' audience still carries of an older film's reception after each newer one (§9.5). Theory. */
export const MEMORY_KEEP = 0.8;
/** In a team-up, each further series brings this share of what the one before it brought: their fans overlap. */
export const FAMILY_OVERLAP = 0.5;

/**
 * How hard the studio holds onto a property it owns (part-09 §9, v33; the Python engine's
 * studio_protectiveness). It grows with proven installments and with audience love, capped at 100.
 */
export function studioProtectiveness(installments: number, audience: number): number {
  return clamp(9.0 * Math.min(installments, 8) + 0.7 * Math.max(0, audience - 50), 0, 100);
}

/** The chance the studio refuses a sale at all (v33). Capped well short of certain. */
export function buyoutRefusalChance(protectiveness: number): number {
  return clamp(0.007 * clamp(protectiveness, 0, 100), 0, 0.7);
}

/** One series' own personality (part-09 §9.5). Ranges ported from callback/engine/genre/franchise.py. */
export interface SeriesTraits {
  /** How big the pull of an early sequel is. */
  readonly vigor: number;
  /** Above 1 the glow fades fast; below 1 it lasts. */
  readonly decay: number;
  /** The years between films that suit it, and how fussy it is about them. */
  readonly idealGap: number;
  readonly gapTolerance: number;
  /** How hard rushing hurts. */
  readonly rushBite: number;
  /** How long people remember it while no film comes. */
  readonly stayingPower: number;
}

export function drawTraits(r: Rng): SeriesTraits {
  return {
    vigor: r.uniform(0.75, 1.3), decay: r.uniform(0.8, 1.3), idealGap: r.uniform(1.2, 3.4),
    gapTolerance: r.uniform(0.6, 1.6), rushBite: r.uniform(0.6, 1.6), stayingPower: r.uniform(0.7, 1.5),
  };
}

/** The centre line of the sequel pull, in percent, for sequel 1, 2, 3... (§9.5 table). Past the end it is about zero. */
const SEQUEL_PULL = [32, 30, 20, 12, 6, 2];

/** The pull of film number `installment` (2 = the first sequel), in percent. `wobble` is this film's own −1..1. */
export function sequelPull(installment: number, t: SeriesTraits, wobble = 0): number {
  const n = installment - 1;
  if (n < 1) return 0;
  const base = SEQUEL_PULL[n - 1];
  // Past the written curve a film can still land a little above or below nothing.
  if (base === undefined) return (-0.25 + 2.75 * wobble) * t.vigor;
  return ((base * t.vigor) / Math.pow(t.decay, 0.3 * (n - 1))) * (1 + 0.3 * wobble);
}

/** Rushing costs; a wait around this series' own ideal builds anticipation. In percent, −8 to +5 at typical traits. */
export function spacingPull(yearsSince: number, t: SeriesTraits, wobble = 0): number {
  const off = clamp((yearsSince - t.idealGap) / Math.max(t.gapTolerance, 0.1), -1, 1);
  return Math.abs(off) * (off < 0 ? -8 * t.rushBite : 5) * (1 + 0.25 * wobble);
}

/** How much the series' record still counts after this many years with no film: a fade, never a wall. */
export function recordWeight(yearsSince: number, t: SeriesTraits): number {
  return 0.6 * (1 - fade(yearsSince, 7 * t.stayingPower, 2));
}

/**
 * Chance a studio greenlights the next film this year (§9.5, "The studio's decision"). `edge` is the
 * forecast opening against an original of the same budget; `roi` the forecast return. A protective
 * studio accepts a thinner return. Studios see an old series as risky: the longer since its last film,
 * the less often they say yes, half as often at six years (where the old rule shut it) and never zero.
 * A recent one pulling and paying 15% over par gets about 0.35, the old rule's centre.
 */
/**
 * How far the studio backs a series after its last film: above 1 more money, below 1 less (§9.5).
 * `trend`: that film's margin over the one before it. `size`: its profit or loss over what the studio's films
 * usually show. A result that is small for the studio barely counts; a huge one counts up to the square root of the trend.
 */
export function trendBacking(trend: number, size: number): number {
  return clamp(trend, 0.25, 4) ** ((0.5 * size) / (1 + size));
}

/**
 * The return a studio needs from a series' film to call it worth going on with (§9.5): its money back, a little less
 * for a series it holds dear. Below it the next film gets harder to back (`sequelChance`), and a film below it that
 * the audience also liked less than usual ends the series (production.ts seriesFailed).
 */
export function holdBar(protectiveness: number): number {
  return 1 - protectiveness / 1000;
}

export function sequelChance(edge: number, roi: number, yearsSince: number, protectiveness: number): number {
  if (yearsSince < 1) return 0;
  const risk = 1 / (1 + ((yearsSince - 1) / 5) ** 2);
  return 0.55 * risk * fade(edge, 1, 0.08) * fade(roi, holdBar(protectiveness), 0.15);
}

/**
 * The chance a show is renewed (part-05 §5.18). A network decides once, when the season ends: renew now or
 * cancel. A film series gets the same studio's yearly chance again each year it waits, so the one decision is
 * that rule taken over every year a film series could still come back: the same odds, met at once.
 */
export function renewalChance(edge: number, roi: number, protectiveness: number): number {
  return comebackOdds(edge, roi, protectiveness, 1, 0, 0).chance;
}

/**
 * Whether a film series that has waited `from` years gets another film at all, and what that is worth today
 * (part-09 §9.12): the studio's yearly sequel chance (`sequelChance`) taken over every year it could still come
 * back. `present` weighs each year's chance by what money that far off is worth now, at `rate` a year, where the
 * first of those chances comes out `lead` years from now: a sequel that may come in eight years is worth less
 * than one due next year, and one that may never come less again.
 */
export function comebackOdds(edge: number, roi: number, protectiveness: number, from: number, rate: number, lead: number): { chance: number; present: number } {
  let never = 1;
  let present = 0;
  const start = Math.max(1, from);
  for (let y = start; ; y++) {
    const yes = sequelChance(edge, roi, y, protectiveness);
    present += never * yes / (1 + rate) ** (y - start + lead);
    never *= 1 - yes;
    if (yes < 1e-4) return { chance: 1 - never, present };
  }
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
