/**
 * design/part-04-the-actor.md §4.10 — Reception, the decoupling: the film and you are reviewed
 * separately; critics and crowds agree less than half the time; box office is one model. Ported
 * from callback/engine/actor/reception.py (the actor path's defaults: no hybrid, no animation, no
 * director spectacle). The four gaussian draws come in as `z`, in Python's draw order.
 */
import { clamp } from '../core/util.ts';
import { ANIMATION_OPENING_DEMAND_COEF, ANIMATION_OPENING_STAR_POWER_COEF, LIVE_OPENING_DEMAND_COEF, LIVE_OPENING_STAR_POWER_COEF } from './animation.ts';

export const GENRE_CRITIC_BIAS: Readonly<Record<string, number>> = { drama: 4, horror: -5, comedy: -4, action: -3 };

export interface ReceptionInputs {
  readonly script: number;
  readonly directorSkill: number;
  /** The cast's contribution to the film (billing-weighted performance). */
  readonly craft: number;
  readonly genre: string;
  readonly budget: number;
  readonly directorPrestige: number;
  readonly staleness: number;
  readonly starPower: number;
  readonly demand: number;
  /** Money spent that puts nothing on screen (parts added beyond the usual cast): a cost only. */
  readonly extraPay?: number;
  /** A series' own audience (part-09 §9.5): the opening its record points to, and how much that counts (0..1). */
  readonly series?: { readonly record: number; readonly weight: number };
  /** How far the real opening lands from the expected one (`openingMiss`). 1 or omitted = as expected. */
  readonly miss?: number;
  /** The release date's share of the audience (part-08 §8.6): the season times the film's share of the screens. 1 or omitted = a typical quarter. */
  readonly window?: number;
  /** Animated (animation.ts): the opening is driven by brand/franchise demand, not one voice star's draw. False or omitted = live action. */
  readonly isAnimation?: boolean;
  /** What the film is adapted from brings (game/production.ts): a built-in audience, in audience points. 0 or omitted = an original screenplay. */
  readonly adaptationAudience?: number;
  /** What the film is adapted from risks (game/production.ts): critics judging the fidelity, in critic points. 0 or omitted = an original screenplay. */
  readonly adaptationCritic?: number;
  /** What rushing back after the last film costs (game/production.ts, director/development.ts restFatigue): quality points lost to too little rest. 0 or omitted = rested. */
  readonly fatigue?: number;
  /** Effective budget after the releasing studio's production tech (game/tech.ts): what
   * of the budget reaches the screen. Omitted = the nominal budget, as before. */
  readonly effBudget?: number;
  /** Effective marketing share after the releasing studio's marketing tech, against the
   * effective budget: what the campaign actually delivers as awareness. Omitted = the
   * nominal share passed to expectedOpening / resolveReception. */
  readonly effMarketingShare?: number;
}

export interface Reception {
  readonly quality: number;
  readonly critic: number;
  readonly audience: number;
  readonly opening: number;
  readonly zeitgeist: number;
  readonly legs: number;
  readonly gross: number;
  readonly roi: number;
  readonly marketing: number;
  readonly rightsShare: number;
}

export function productionValue(budget: number): number {
  return clamp(30 + 20 * Math.log10(budget + 1), 0, 100);
}

export const MARKETING_SHARE = 0.45;
export const RIGHTS_SHARE = 0.62;

/**
 * Organic Rights Share (Studio Take, §4.10, §16.3):
 * Baseline: 0.62 (62%).
 * Varies organically with studio distribution leverage, theatrical run dynamics (opening vs legs),
 * budget scale clout, and negotiated exhibitor deal terms:
 * - Studio Distribution Leverage: Major studios command higher theatrical splits (~0.65-0.68);
 *   indies pay aggregator/distributor fees (~0.50-0.55).
 * - Theatrical Run Dynamics: Front-loaded releases (short legs) yield higher initial rental take;
 *   sleeper hits with long legs leave a larger share of later-run box office with exhibitors.
 * - Budget Scale: Tentpoles command leverage across cinema chains; indies negotiate under friction.
 * - Deal Noise: Variability in negotiated circuit contracts.
 */
export function calculateRightsShare(
  budget: number,
  distributionLeverage?: number,
  legs?: number,
  noise?: number,
  /** Extra share from the releasing studio's distribution tech (game/tech.ts
   * techRightsBonus), already scaled by budget level. 0 = no tech, as before. */
  techBonus?: number,
): number;
export function calculateRightsShare(
  genre: string,
  budget: number,
  noise?: number,
): number;
export function calculateRightsShare(
  param1: number | string,
  param2?: number,
  param3 = 0,
  param4 = 0,
  techBonus = 0,
): number {
  let budget: number;
  let leverage: number;
  let legs: number;
  let noise: number;

  if (typeof param1 === 'string') {
    // Backwards compatibility for legacy signature (genre, budget, noise)
    budget = param2 ?? 10;
    leverage = RIGHTS_SHARE;
    legs = 2.5;
    noise = param3;
  } else {
    // Organic signature (budget, distributionLeverage, legs, noise)
    budget = param1;
    leverage = param2 ?? RIGHTS_SHARE;
    legs = param3 > 0 ? param3 : 2.5;
    noise = param4;
  }

  // Budget scale leverage: tentpoles command +2-4% higher splits, micro-budgets give up -2-4%
  const budgetScale = clamp(0.02 * Math.log10(Math.max(budget, 0.5) / 10), -0.04, 0.04);
  // Theatrical run dynamics: front-loaded runs (legs < 2.5) preserve higher early-week studio rental shares,
  // whereas leggy runs (legs > 2.5) shift late-stage gross toward theater exhibitors.
  const runDynamics = clamp(0.04 * (2.5 - legs) / 2.0, -0.05, 0.05);
  const raw = leverage + budgetScale + runDynamics + noise + techBonus;
  return Math.round(clamp(raw, 0.45, 0.75) * 1000) / 1000;
}

/**
 * Organic Marketing Share (P&A, §4.10, §16.3):
 * Baseline: 0.45 (45% of production budget).
 * Varies organically with studio marketing appetite, budget scale economics, and campaign noise:
 * - Studio Marketing Push: Aggressive blockbuster machines spend heavily on global media buys (1.2-1.4x);
 *   indie distributors run lean, focused grassroots campaigns (0.7-0.9x).
 * - Budget Scale Economics: Low-budget films face fixed promotional floors (up to 55-65% of budget);
 *   massive tentpoles plateau in ad reach (scaling down to 35-42% of budget).
 * - Media Buy Noise: Fluctuations in campaign ad rates and slot competition.
 */
export function calculateMarketingShare(
  budget: number,
  marketingPush?: number,
  noise?: number,
  favorability?: number,
): number;
export function calculateMarketingShare(
  genre: string,
  budget: number,
  noise?: number,
): number;
export function calculateMarketingShare(
  param1: number | string,
  param2?: number,
  param3 = 0,
  param4 = 1.0,
): number {
  let budget: number;
  let push: number;
  let noise: number;
  let favorability: number;

  if (typeof param1 === 'string') {
    // Backwards compatibility for legacy signature (genre, budget, noise)
    budget = param2 ?? 10;
    push = 1.0;
    noise = param3;
    favorability = 1.0;
  } else {
    // Organic signature (budget, marketingPush, noise, favorability)
    budget = param1;
    push = param2 ?? 1.0;
    noise = param3;
    favorability = param4 > 0 ? param4 : 1.0;
  }

  // Fixed promotional floor vs tentpole ceiling
  const scaleTilt = clamp(-0.06 * Math.log10(Math.max(budget, 0.5) / 15), -0.08, 0.12);
  const effectivePush = push * favorability;
  const raw = (MARKETING_SHARE * effectivePush) + scaleTilt + noise;
  return Math.round(clamp(raw, 0.18, 0.82) * 1000) / 1000;
}

/**
 * The expected opening, before luck (part-09 §9.5, "The opening and its forecast"). The one home of this
 * number: releases, studio sequel decisions and sale prices all read it.
 */
export function expectedOpening(i: Pick<ReceptionInputs, 'budget' | 'effBudget' | 'effMarketingShare' | 'starPower' | 'demand' | 'series' | 'window' | 'isAnimation'>, marketingShare?: number): number {
  // If marketingShare is explicitly passed, opening reflects promotional awareness:
  // heavily promoted films gain an opening lift (up to +12%), while dumped films open softer.
  // When marketingShare is omitted (parity test vectors), mktFactor is exactly 1.0.
  // The effective share (after the studio's marketing tech, game/tech.ts) is what the
  // campaign actually delivers; the passed share is the nominal one. Likewise the reach
  // runs on the effective budget (after production tech), not the nominal one.
  const share = i.effMarketingShare ?? marketingShare ?? MARKETING_SHARE;
  const mktFactor = marketingShare === undefined && i.effMarketingShare === undefined ? 1.0 : clamp(Math.pow(share / MARKETING_SHARE, 0.25), 0.82, 1.18);
  // Animated: star power barely moves the opening, demand moves it more — same total weight
  // (0.001 + 0.009 = 0.005 + 0.005), a different mix, not a bigger opening.
  const starCoef = i.isAnimation ? ANIMATION_OPENING_STAR_POWER_COEF : LIVE_OPENING_STAR_POWER_COEF;
  const demandCoef = i.isAnimation ? ANIMATION_OPENING_DEMAND_COEF : LIVE_OPENING_DEMAND_COEF;
  const budget = i.effBudget ?? i.budget;
  const reach = budget * (0.92 + starCoef * i.starPower + demandCoef * i.demand) * Math.pow(Math.max(budget, 0.01) / 30, -0.1);
  const s = i.series;
  // A series opens partly on the people it already has: a blend of what the money reaches and what the record shows.
  const base = s && s.weight > 0 && s.record > 0 ? Math.pow(reach, 1 - s.weight) * Math.pow(s.record, s.weight) : reach;
  return base * mktFactor * (i.window ?? 1);
}

/** How long a film runs: its opening times this is its gross. */
export function legsFor(audience: number, zeitgeist: number): number {
  return clamp(1.7 + 0.048 * (audience - 50) + 0.032 * Math.pow(Math.max(0, zeitgeist - 70), 1.5), 1.15, 8);
}

/** How far the talk around a film swings its run from what its audience and its genre's demand point to (§4.10). */
const ZEITGEIST_SPREAD = 12;
/** Five-point Gauss–Hermite nodes and weights for one standard normal draw. */
const HERMITE: readonly (readonly [number, number])[] = [[0, 8 / 15], [1.3556261799742657, 0.2220759220056126], [-1.3556261799742657, 0.2220759220056126], [2.8569700138728056, 0.011257411327720667], [-2.8569700138728056, 0.011257411327720667]];

/**
 * The run a film can expect before anyone knows how it will be talked about: `legsFor` over the talk's swing around
 * `zeitgeist`. A breakout runs far longer than a dud runs short, so this sits above the run at the middle of the swing.
 */
export function expectedLegs(audience: number, zeitgeist: number): number {
  return HERMITE.reduce((sum, [z, weight]) => sum + weight * legsFor(audience, zeitgeist + ZEITGEIST_SPREAD * z), 0);
}

/**
 * How unsure an opening is (a log-scale spread). A wide release is easier to call, and none is certain.
 * A series gets no extra certainty: in the research its smaller misses are mostly its size.
 */
export function openingSpread(budget: number): number {
  return clamp(0.34 - 0.05 * clamp(Math.log10(Math.max(budget, 0.1) / 10), 0, 1.5), 0.15, 0.36);
}

/** The real opening against the expected one, from one standard normal. It averages exactly 1. */
export function openingMiss(z: number, spread: number): number {
  return Math.exp(spread * z - (spread * spread) / 2);
}

/** z = [postLuck, critic, audience, zeitgeist], each standard normal. */
export function resolveReception(
  i: ReceptionInputs,
  z: readonly [number, number, number, number],
  rightsShare?: number,
  marketingShare?: number,
): Reception {
  const postLuck = 52 + 14 * z[0];
  // Quality reads the effective budget (after the studio's production tech): what
  // actually reached the screen. The cash side below stays nominal — the studio paid
  // the full budget and the full marketing, and the profit accounts for that.
  const perfBudget = i.effBudget ?? i.budget;
  const quality = clamp(0.31 * i.script + 0.22 * i.directorSkill + 0.29 * i.craft + 0.08 * productionValue(perfBudget) + 0.1 * postLuck - (i.fatigue ?? 0), 0, 100);
  const critic = clamp(quality + (GENRE_CRITIC_BIAS[i.genre] ?? 0) + 0.1 * (i.directorPrestige - 50) - i.staleness + (i.adaptationCritic ?? 0) + 4.6 * z[1], 0, 100);
  const audience = clamp(0.62 * quality + 0.17 * i.demand + 0.11 * i.starPower + 0.06 * (100 - quality) + (i.adaptationAudience ?? 0) + 4.5 * z[2], 0, 100);
  const mShare = marketingShare ?? MARKETING_SHARE;
  const marketing = mShare * i.budget;
  const opening = expectedOpening(i, marketingShare) * (i.miss ?? 1);
  const zeitgeist = audience + 0.5 * (i.demand - 50) + ZEITGEIST_SPREAD * z[3];
  const legs = legsFor(audience, zeitgeist);
  const gross = opening * legs;
  const cost = i.budget + (i.extraPay ?? 0) + marketing;
  const rShare = rightsShare ?? RIGHTS_SHARE;
  const roi = cost > 0 ? (rShare * gross) / cost : 0;
  return { quality, critic, audience, opening, zeitgeist, legs, gross, roi, marketing, rightsShare: rShare };
}
