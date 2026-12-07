/**
 * design/part-11-the-life.md §11.6 — money and the going-broke ratchet: the lifestyle floor is
 * stickier than the career. Ported from callback/engine/life/money.py. The NPC path below keeps
 * those constants. The player's costs come only from the team they hired (life/team.ts, §13.1).
 */
import { NO_TEAM, teamCosts, type TeamState } from './team.ts';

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

// orphan-ok: parity reference vectors (test/parity.test.ts)
export function netIncome(gross: number, taxRate = TAX_RATE): number {
  const afterTeam = gross * (1 - TEAM_TAKE) - PUBLICIST;
  return Math.max(0, afterTeam * (1 - BUSINESS_MANAGER) * (1 - taxRate));
}

/**
 * The ratchet (§11.6): the lifestyle floor follows the peak, and falls slowly when income stops.
 * `stolen` is the Python reference's random theft, kept for its vectors only: the game has no business
 * manager to steal, and nothing happens without someone to cause it (playtest 2026-12-04: banks fell
 * by 30% with no one named).
 */
function settle(m: Money, income: number, lifestyleIncome: number, stolen = false): Money {
  const peak = Math.max(lifestyleIncome, m.peak * FLOOR_DECAY);
  const target = FLOOR_RATIO * peak;
  const floor = Math.max(0, target > m.floor ? target : m.floor * FLOOR_DECAY);
  let cash = m.cash + income - floor;
  if (stolen) cash *= 1 - EMBEZZLEMENT_LOSS;
  return { cash, peak, floor };
}

// orphan-ok: parity reference vectors (test/parity.test.ts)
export function moneyYear(m: Money, gross: number, windfall: number, u: number): Money {
  return settle(m, netIncome(gross + windfall), gross + WINDFALL_WEIGHT * windfall, u < EMBEZZLEMENT_CHANCE);
}

/**
 * An NPC's year. Only what they really pay is taken: their own agent's cut (applied by the caller,
 * since it depends on who signed them), then tax. No hidden team fees (§13.1).
 */
export function npcMoneyYear(m: Money, grossAfterAgent: number, windfall: number): Money {
  const income = Math.max(0, grossAfterAgent + windfall) * (1 - TAX_RATE);
  return settle(m, income, grossAfterAgent + WINDFALL_WEIGHT * windfall);
}

/**
 * Broke at the year's end: creditors make the cut you didn't (§11.6's "the correct move that almost
 * nobody makes in time", made for you). Not in the Python reference, which let debt run forever.
 */
export function forcedCut(m: Money): Money {
  return m.cash >= 0 ? m : { ...m, floor: m.floor * 0.5, peak: m.peak * 0.5 };
}

/** Debt you could not clear by living on nothing for a year: what bankruptcy is for (§11.6). */
export function canFileBankruptcy(cash: number, floor: number): boolean {
  return -cash > floor;
}

/**
 * Player-set spending (analog, $M a year). It is a fixed amount the player chooses, not a share of
 * income: a windfall does not raise it. $60K is the least a life costs and there is no most. The
 * bonus to heat, prestige and notoriety passes through +1 at $150K and +2 at $300K, then levels
 * off toward +3: more money always does something, and soon does very little.
 */
export const SPENDING_MIN = 0.06;
/** The most the tail past the last point can ever add: each doubling there adds half what the one before did. */
const SPENDING_BONUS_TAIL = 1;
const SPENDING_BONUS_POINTS: readonly (readonly [number, number])[] = [
  [SPENDING_MIN, 0],
  [0.15, 1],
  [0.3, 2],
];

export function clampSpending(amount: number): number {
  return Math.max(SPENDING_MIN, amount);
}

/** §11.6: cutting the way you live costs Affection by how deep you cut. Halving costs the full amount once. */
export function cutAffectionCost(from: number, to: number): number {
  return to < from - 1e-6 ? CUT_FLOOR_AFFECTION_COST * Math.log2(from / to) : 0;
}

/** Bonus per year to each of heat, prestige and notoriety: linear between the points, levelling off past them. */
export function spendingBonus(spend: number): number {
  const pts = SPENDING_BONUS_POINTS;
  const last = pts[pts.length - 1] as readonly [number, number];
  if (spend <= (pts[0] as readonly [number, number])[0]) return 0;
  if (spend >= last[0]) return last[1] + SPENDING_BONUS_TAIL * (1 - last[0] / spend);
  for (let k = 1; k < pts.length; k++) {
    const [x1, y1] = pts[k] as readonly [number, number];
    const [x0, y0] = pts[k - 1] as readonly [number, number];
    if (spend <= x1) return y0 + ((spend - x0) / (x1 - x0)) * (y1 - y0);
  }
  return last[1];
}

/**
 * What the player keeps from a year's gross: less the team's costs, then tax on what is left. A
 * set fee is paid even in a year with no income, so the result can go negative.
 */
export function playerNet(gross: number, team: TeamState = NO_TEAM, taxRate = TAX_RATE): number {
  const after = gross - teamCosts(team, gross);
  return after - taxRate * Math.max(0, after);
}

/**
 * One year of player money with a fixed spending amount: the floor never moves on its own. Only what
 * you could pay leaves (playtest 2026-12-04: $1B a year on a $5K bank ran up debt). The amount you
 * set is what you would like to live on; nobody sells you a life you cannot pay for. Only the least a
 * life costs, and a team's set fees, can put you in debt.
 */
export function spendYear(m: Money, gross: number, team: TeamState = NO_TEAM): Money {
  const cash = m.cash + playerNet(gross, team) - spendingPaid(m, gross, team);
  return { cash, peak: Math.max(gross, m.peak * FLOOR_DECAY), floor: m.floor };
}

/** What of the amount you set you could really pay for this year. The bonus is bought with this. */
export function spendingPaid(m: Money, gross: number, team: TeamState = NO_TEAM): number {
  return Math.min(m.floor, Math.max(SPENDING_MIN, m.cash + playerNet(gross, team)));
}

/** Broke at year's end with a fixed spend: creditors force the same half-cut, never below the minimum. */
export function forcedSpendCut(m: Money): Money {
  return m.cash >= 0 ? m : { ...m, floor: Math.max(SPENDING_MIN, m.floor * 0.5), peak: m.peak * 0.5 };
}
