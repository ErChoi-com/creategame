/**
 * design/part-11-the-life.md §11.6 — money and the going-broke ratchet: the lifestyle floor is
 * stickier than the career. Ported from callback/engine/life/money.py, constants unchanged.
 */

export interface Money {
  readonly cash: number;
  readonly peak: number;
  readonly floor: number;
}

const TEAM_TAKE = 0.2; // agent 10% + manager 5% + lawyer 5%
const PUBLICIST = 0.07; // $M a year
const BUSINESS_MANAGER = 0.03;
export const TAX_RATE = 0.45;
const FLOOR_RATIO = 0.32;
const FLOOR_DECAY = 0.8;
const WINDFALL_WEIGHT = 0.15;
const EMBEZZLEMENT_CHANCE = 0.01;
const EMBEZZLEMENT_LOSS = 0.3;
/** Cutting the floor costs Affection with your own entourage (§11.6). */
export const CUT_FLOOR_AFFECTION_COST = 8;

export function netIncome(gross: number, taxRate = TAX_RATE): number {
  const afterTeam = gross * (1 - TEAM_TAKE) - PUBLICIST;
  return Math.max(0, afterTeam * (1 - BUSINESS_MANAGER) * (1 - taxRate));
}

/** One year of money. `u` is the embezzlement draw (uniform). */
export function moneyYear(m: Money, gross: number, windfall: number, u: number): Money {
  const income = netIncome(gross + windfall);
  const lifestyleIncome = gross + WINDFALL_WEIGHT * windfall;
  const peak = Math.max(lifestyleIncome, m.peak * FLOOR_DECAY);
  const target = FLOOR_RATIO * peak;
  const floor = Math.max(0, target > m.floor ? target : m.floor * FLOOR_DECAY);
  let cash = m.cash + income - floor;
  if (u < EMBEZZLEMENT_CHANCE) cash *= 1 - EMBEZZLEMENT_LOSS;
  return { cash, peak, floor };
}

/**
 * Broke at the year's end: creditors make the cut you didn't (§11.6's "the correct move that almost
 * nobody makes in time", made for you). Not in the Python reference, which let debt run forever.
 */
export function forcedCut(m: Money): Money {
  return m.cash >= 0 ? m : { ...m, floor: m.floor * 0.5, peak: m.peak * 0.5 };
}

export function cutFloor(m: Money, newFloor: number): Money {
  return { ...m, floor: Math.min(m.floor, Math.max(0, newFloor)) };
}
