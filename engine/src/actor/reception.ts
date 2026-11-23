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
 * Varies with genre, scale, and distribution deal noise:
 * - High-demand domestic genres (horror, comedy, action) yield higher studio take (0.63 - 0.68).
 * - Foreign-heavy genres (period, scifi, foreign drama) yield lower rental take (0.54 - 0.59).
 * - Budget scale: Major studio tentpoles command higher theatrical splits; indies pay aggregator fees.
 */
export function calculateRightsShare(genre: string, budget: number, noise = 0): number {
  const genreTilt: Record<string, number> = {
    horror: 0.04,
    action: 0.03,
    comedy: 0.02,
    thriller: 0.02,
    scifi: -0.02,
    period: -0.03,
    drama: -0.01,
  };
  const gTilt = genreTilt[genre] ?? 0;
  const budgetScale = clamp(0.02 * Math.log10(Math.max(budget, 0.5) / 10), -0.04, 0.04);
  const raw = RIGHTS_SHARE + gTilt + budgetScale + noise;
  return Math.round(clamp(raw, 0.50, 0.72) * 1000) / 1000;
}

/**
 * Organic Marketing Share (P&A, §4.10, §16.3):
 * Baseline: 0.45 (45% of production budget).
 * Varies with budget scale and campaign intensity:
 * - Low-budget films have fixed promotional floor costs (up to 0.55 - 0.65).
 * - Massive tentpoles scale down as a percentage (0.35 - 0.42).
 * - Prestige awards campaigns add screener/guild push costs (+0.04).
 */
export function calculateMarketingShare(genre: string, budget: number, noise = 0): number {
  const genreTilt: Record<string, number> = {
    drama: 0.04,
    horror: -0.05,
    action: 0.03,
    comedy: -0.02,
  };
  const gTilt = genreTilt[genre] ?? 0;
  const scaleTilt = clamp(-0.06 * Math.log10(Math.max(budget, 0.5) / 15), -0.08, 0.12);
  const raw = MARKETING_SHARE + gTilt + scaleTilt + noise;
  return Math.round(clamp(raw, 0.30, 0.65) * 1000) / 1000;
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
  const opening = i.budget * (0.92 + 0.005 * i.starPower + 0.005 * i.demand) * Math.pow(Math.max(i.budget, 0.01) / 30, -0.1);
  const zeitgeist = audience + 0.5 * (i.demand - 50) + 12 * z[3];
  const legs = clamp(1.7 + 0.048 * (audience - 50) + 0.032 * Math.pow(Math.max(0, zeitgeist - 70), 1.5), 1.15, 8);
  const gross = opening * legs;
  const cost = i.budget + marketing;
  const rShare = rightsShare ?? RIGHTS_SHARE;
  const roi = cost > 0 ? (rShare * gross) / cost : 0;
  return { quality, critic, audience, opening, zeitgeist, legs, gross, roi, marketing, rightsShare: rShare };
}
