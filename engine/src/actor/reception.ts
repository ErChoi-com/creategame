/**
 * design/part-04-the-actor.md §4.10 — Reception, the decoupling: the film and you are reviewed
 * separately; critics and crowds agree less than half the time; box office is one model. Ported
 * from callback/engine/actor/reception.py (the actor path's defaults: no hybrid, no animation, no
 * director spectacle). The four gaussian draws come in as `z`, in Python's draw order.
 */
import { clamp } from '../core/util.ts';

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
  const raw = leverage + budgetScale + runDynamics + noise;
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

/** z = [postLuck, critic, audience, zeitgeist], each standard normal. */
export function resolveReception(
  i: ReceptionInputs,
  z: readonly [number, number, number, number],
  rightsShare?: number,
  marketingShare?: number,
): Reception {
  const postLuck = 52 + 14 * z[0];
  const quality = clamp(0.31 * i.script + 0.22 * i.directorSkill + 0.29 * i.craft + 0.08 * productionValue(i.budget) + 0.1 * postLuck, 0, 100);
  const critic = clamp(quality + (GENRE_CRITIC_BIAS[i.genre] ?? 0) + 0.1 * (i.directorPrestige - 50) - i.staleness + 4.6 * z[1], 0, 100);
  const audience = clamp(0.62 * quality + 0.17 * i.demand + 0.11 * i.starPower + 0.06 * (100 - quality) + 4.5 * z[2], 0, 100);
  const mShare = marketingShare ?? MARKETING_SHARE;
  const marketing = mShare * i.budget;
  // If marketingShare is explicitly passed, opening reflects promotional awareness:
  // heavily promoted films gain an opening lift (up to +12%), while dumped films open softer.
  // When marketingShare is omitted (parity test vectors), mktFactor is exactly 1.0.
  const mktFactor = marketingShare !== undefined ? clamp(Math.pow(mShare / MARKETING_SHARE, 0.25), 0.82, 1.18) : 1.0;
  const opening = i.budget * (0.92 + 0.005 * i.starPower + 0.005 * i.demand) * Math.pow(Math.max(i.budget, 0.01) / 30, -0.1) * mktFactor;
  const zeitgeist = audience + 0.5 * (i.demand - 50) + 12 * z[3];
  const legs = clamp(1.7 + 0.048 * (audience - 50) + 0.032 * Math.pow(Math.max(0, zeitgeist - 70), 1.5), 1.15, 8);
  const gross = opening * legs;
  const cost = i.budget + (i.extraPay ?? 0) + marketing;
  const rShare = rightsShare ?? RIGHTS_SHARE;
  const roi = cost > 0 ? (rShare * gross) / cost : 0;
  return { quality, critic, audience, opening, zeitgeist, legs, gross, roi, marketing, rightsShare: rShare };
}
