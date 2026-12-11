/**
 * Player tendencies (design/part-08 §8.2, world-sim-plan §5.1): what the player actually does, learned from their own history, fed back
 * into the systems that judge them. No parallel stat system — every tendency here is a count
 * of things the player did, and every feedback loop reads a field the engine already tracks
 * (genre affinities g0–g9, standing, the debt history columns, riskShift, ambition) plus
 * these counts. All counts are 0 on an old save (player.ts / save.ts default them), so no
 * history is invented for a player who has not done the thing yet.
 *
 * AUDIT — what already tied back before this module (the tendency profile is the missing piece):
 * - Ambition weights (w0–w5, actor/ambition.ts) drive offer appeal and drift with progress.
 * - Genre affinities (g0–g9, actor/persona.ts) drive casting fit, whether the town pictures
 *   you in a part, and update after every release you count in.
 * - Standing (heat/prestige/affection/notoriety) drives the credit limit and rate, your quote,
 *   gatekeeper scores, the firing grounds and the rewrite centre.
 * - Debt history (borrowedTot/repaidTot/debtDefaults/debtBankrupt) drives the credit limit,
 *   the rate and the term — but only as dollar totals: a borrower who missed payments and
 *   then repaid in full looked exactly like one who never missed. The cumulative late-payment
 *   count below closes that gap.
 * - riskShift (STUDIOS, set only by the owner) drives greenlight difficulty and the firing
 *   temper through effectiveRiskAppetite.
 * - Goodwill with a studio drives director friction and the firing grounds.
 * - A studio's taste drifts toward its owner's taste — but a player-owned studio's owner
 *   column is 0, so it never drifted toward the player's genre affinities at all.
 *
 * What was missing, and what this module adds:
 * - Animation: the slate rolled a flat 10% animation for every studio, and animated
 *   greenlights ran at a flat 0.7×, whatever the player had made. Nothing recorded whether
 *   the player works in animation at all.
 * - Firing: fireChance had no memory of the boss. A player who fires every director faced
 *   the same chance as one who never fires, and paid nothing in trust for it.
 * - Rewrites: the rewrite centre read craft/prestige/standing, never how many rewrites the
 *   boss had already ordered. A rewrite-happy boss got the same draft every time.
 * - Company actions: a sale's chance read only the owner's reluctance. A player who flips
 *   companies constantly paid the same price as one buying their first.
 * - Budgets: the budgets the player picks were never remembered, so nothing learned whether
 *   they work big or small — and their own studio's slate never followed their size.
 * - Interference: owner notes, firings, kills, re-budgets and recasts left no trace on the
 *   boss, only on the film.
 *
 * Every loop below shifts a percentage chance or a centre, never a flat bonus, and luck stays
 * on top: a tendency moves the odds, it never decides the outcome.
 */
import { clamp } from '../core/util.ts';
import { ANIMATION_CHANCE, ANIMATION_DEVELOPMENT_GREENLIGHT_MULT } from '../actor/animation.ts';

/** The player's learned profile: counts of what they did. All 0 on an old save. */
export interface PlayerTendencies {
  /** Animated films the player counted in at release (acted or directed). */
  readonly animTaken: number;
  /** All films the player counted in at release (acted or directed). */
  readonly filmsTaken: number;
  /** Owner fire/replace attempts (each try, success or not). */
  readonly fireAttempts: number;
  /** Owner firings that went through. */
  readonly fires: number;
  /** Rewrites the player ordered as boss (owner notes, HireWriter, commissionDraft). */
  readonly rewrites: number;
  /** Projects the player killed as owner. */
  readonly kills: number;
  /** Owner interventions in total (notes, fires, kills, budgets, releases, recasts). */
  readonly interferes: number;
  /** Scheduled debt payments the player missed, cumulative — a miss that was later repaid
   * still counts, where the debt columns alone would forget it. */
  readonly latePayments: number;
  /** Sum of log10 of the budgets the player picked (pitches, self-financed films, studio films, re-budgets). */
  readonly budgetLogSum: number;
  /** How many budgets the player picked. */
  readonly budgetN: number;
  /** Companies the player bought (directly or through one of their studios). */
  readonly companiesBought: number;
  /** Companies the player sold. */
  readonly companiesSold: number;
}

export const NO_TENDENCIES: PlayerTendencies = {
  animTaken: 0, filmsTaken: 0, fireAttempts: 0, fires: 0, rewrites: 0, kills: 0,
  interferes: 0, latePayments: 0, budgetLogSum: 0, budgetN: 0, companiesBought: 0, companiesSold: 0,
};

/** Share of the player's counted films that were animation, 0 with no history (neutral). */
export function animationShare(t: PlayerTendencies): number {
  return t.filmsTaken > 0 ? clamp(t.animTaken / t.filmsTaken, 0, 1) : 0;
}

/** Share of the player's firing attempts that went through, 0 with no history (neutral). */
export function fireRate(t: PlayerTendencies): number {
  return t.fireAttempts > 0 ? clamp(t.fires / t.fireAttempts, 0, 1) : 0;
}

/** The player's usual budget, $M, on a log scale — null with no history (neutral). */
export function meanBudgetLog(t: PlayerTendencies): number | null {
  return t.budgetN > 0 ? t.budgetLogSum / t.budgetN : null;
}

/** −1 (small films) to +1 (big films) around a $20M centre, 0 with no history. */
export function budgetLean(t: PlayerTendencies): number {
  const m = meanBudgetLog(t);
  return m === null ? 0 : clamp(m - Math.log10(20), -1, 1);
}

/** Companies bought plus companies sold: how much the player flips companies. */
export function companyFlips(t: PlayerTendencies): number {
  return t.companiesBought + t.companiesSold;
}

/** Merge a partial update into a tendencies profile (the call sites setPlayer with this). */
export function withTendencies(t: PlayerTendencies, patch: Partial<PlayerTendencies>): PlayerTendencies {
  return { ...t, ...patch };
}

/** Add counts to a tendencies profile: every field is a running count or sum, so a new fact only ever adds. */
export function addTendencies(t: PlayerTendencies, add: Partial<PlayerTendencies>): PlayerTendencies {
  const out: Record<string, number> = { ...t };
  for (const [k, v] of Object.entries(add)) out[k] = (out[k] ?? 0) + (v ?? 0);
  return out as unknown as PlayerTendencies;
}

// ---- the feedback loops: each takes a tendency and returns a shift, never a verdict ------

/**
 * Credit: each late payment multiplies the history factor by 0.95 (capped at 20 counted) and
 * adds 0.02 to the rate multiplier (capped at 10 counted). A borrower who always pays on
 * time pays the clean rate the debt system already gives; one who misses and repays anyway
 * now pays for the misses too. Applied in game/debt.ts, which owns the formulas.
 */
export function latePaymentHistoryFactor(latePayments: number): number {
  return Math.pow(0.95, clamp(latePayments, 0, 20));
}
export function latePaymentRateAdd(latePayments: number): number {
  return 0.02 * clamp(latePayments, 0, 10);
}

/**
 * Animation offers: a player-owned studio's slate rolls animation at the flat 10% plus
 * 0.35 per point of the player's animation share above the flat rate — an animation-heavy
 * player sees ~45% animated listings at their own studio, a live-action player ~6.5%.
 * Other studios keep the flat roll: their slates are not the player's taste.
 */
export function animationChanceFor(share: number, isPlayerStudio: boolean): number {
  if (!isPlayerStudio) return ANIMATION_CHANCE;
  return clamp(ANIMATION_CHANCE + 0.35 * (share - ANIMATION_CHANCE), 0.02, 0.45);
}

/**
 * Animated greenlights: the 0.7× development drag lifts toward 1× with the player's
 * animation share — a player who lives in animation greenlights animated films almost as
 * fast as live action, a newcomer waits the full drag. Only when the player directs.
 */
export function animationGreenlightMult(share: number): number {
  return clamp(ANIMATION_DEVELOPMENT_GREENLIGHT_MULT + (1 - ANIMATION_DEVELOPMENT_GREENLIGHT_MULT) * share, ANIMATION_DEVELOPMENT_GREENLIGHT_MULT, 1);
}

/**
 * Slate genre taste for a player-owned studio: each genre's weight is multiplied by
 * 0.5 + affinity/50, so a genre the player lives in (affinity 100) weighs twice, one they
 * never touch (affinity 0) weighs half. The studio's own derived taste stays the base;
 * the player's affinities tilt it, they do not replace it.
 */
export function slateGenreTilt(affinity: number): number {
  return clamp(0.5 + clamp(affinity, 0, 100) / 50, 0.5, 2);
}

/**
 * Slate budgets for a player-owned studio: the drawn log-place is pulled 30% toward the
 * place of the player's usual budget inside the studio's range, so a big-budget director's
 * studio slates bigger films and a small-film director's slates smaller ones. Demand still
 * moves money between genres; the tendency only centres the sizes.
 */
export function slateBudgetCentre(place: number, meanLog: number | null, lo: number, hi: number): number {
  if (meanLog === null || !(hi > lo)) return place;
  const target = clamp((meanLog - Math.log10(Math.max(lo, 0.01))) / (Math.log10(Math.max(hi, 0.01)) - Math.log10(Math.max(lo, 0.01))), 0, 1);
  return clamp(0.7 * place + 0.3 * target, 0, 1);
}

/**
 * Firing: a boss who fires constantly meets resistance — the chance a firing goes through
 * falls by up to 0.12 at a 100% fire rate — and a failed firing sours the production
 * harder, up to an extra −0.05 momentum on top of the usual −0.05, by how many directors
 * they have already sacked. The quarterly studio firing is untouched: that is the studio
 * firing, not the player.
 */
export function fireResistance(rate: number): number {
  return 0.12 * clamp(rate, 0, 1);
}
export function failedFiringExtraMomentum(fires: number): number {
  return 0.005 * clamp(fires, 0, 10);
}

/**
 * Rewrites: each rewrite the boss has already ordered drags the next draft's centre down
 * by 0.4 points, capped at 10 counted (−4): a script worked over too many times comes
 * back flatter, however good the writer. Luck on top, as ever — a bad draft can still land.
 */
export function rewriteDrag(rewrites: number): number {
  return 0.4 * clamp(rewrites, 0, 10);
}

/**
 * Company sales: sellers grow wary of a flipper — reluctance rises 0.02 per company the
 * player has bought or sold, capped at 10 counted (+0.20). At the reservation price that
 * is a real fall in the chance; overpaying still buys, as ever.
 */
export function flipReluctance(flips: number): number {
  return 0.02 * clamp(flips, 0, 10);
}

/**
 * Rescue (companies-plan §3 "Down"): −1 (always let close) to +1 (always rescued) from
 * an owner's own STUDIOS counters (ownerRescues / ownerLetClose), 0 with no history
 * (neutral). The lean, and the chance below, are the same shape as the loops above:
 * counts of things done, fed back as a shift to a percentage chance, never a verdict.
 */
export function rescueLean(rescues: number, letClose: number): number {
  const n = rescues + letClose;
  // (rescues − letClose) / n is already in [−1, 1] for counts ≥ 0, so no clamp is needed.
  return n > 0 ? (rescues - letClose) / n : 0;
}

/**
 * The chance an owner that CAN pay an insolvency gap (cash and library both cover it —
 * affordability stays a hard gate, as companies-plan §3) actually pays it. Base 0.85:
 * an owner with no history usually pays a gap it can afford, as the old deterministic
 * rule did. The lean shifts it by up to ±0.10 — a rescuer pays about 95% of the time,
 * an owner that has only ever let studios close about 75% — and luck stays on top:
 * neither ever always pays nor always lets close. Applied in yearly.ts.
 */
export function rescueChance(rescues: number, letClose: number): number {
  // 0.85 ± 0.10 × a lean in [−1, 1] is already in [0.75, 0.95], so no clamp is needed:
  // neither a lifelong rescuer nor a lifelong closer ever always pays or always lets close.
  return 0.85 + 0.10 * rescueLean(rescues, letClose);
}

/**
 * Distressed sale: a seller deep in its own defaults holds a company less hard —
 * reluctance falls 0.02 per default on the seller's own record (STUDIOS debtDefaults,
 * a counter the engine already tracks), capped at 10 counted (−0.20). The same
 * 0.02-per-count shape as flipReluctance, in the other direction: a seller that has
 * defaulted ten times is that much readier to let a subsidiary go. Applied in
 * Company.saleChanceAt.
 */
export function distressSaleShift(defaults: number): number {
  return 0.02 * clamp(defaults, 0, 10);
}
