/**
 * design/open-calendar-redesign.md §14.2 and part-07-the-director.md §7.4, §7.14 —
 * development hell, package strength, and greenlight odds.
 *
 * Each project carries momentum and a package: the attached star's bankability, the card's hook,
 * script, and director standing.
 * P(greenlight) = 0.16 · sigmoid(0.10·(Package − Difficulty)) · momentum.
 * Momentum decays ×0.96 a quarter; the project dies below 0.22.
 */
import { clamp, sigmoid } from '../core/util.ts';

/** Momentum quarterly decay factor (§14.2). */
export const MOMENTUM_DECAY = 0.96;

/** Momentum threshold below which a project in development dies (§14.2). */
export const MOMENTUM_DEATH_FLOOR = 0.22;

/**
 * Maximum budget in $M a star's bankability can unlock (§14.2, part-07 §7.5):
 * maxBudget = 3 · exp(0.041 · Bankability).
 */
// orphan-ok: Design formula (§14.2) for maximum budget unlocked by star bankability
export function maxBudgetForStar(bankability: number): number {
  return 3 * Math.exp(0.041 * clamp(bankability, 0, 100));
}

/**
 * Project difficulty (0.15 to 0.90): derived from log budget and genre heat,
 * scaled by studio risk appetite.
 */
export function projectDifficulty(
  budget: number,
  genreHeat: number,
  studioRiskAppetite = 1.0,
  difficultyPenalty = 0,
): number {
  const logBudget = Math.log10(Math.max(budget, 0.1));
  const heatTilt = (genreHeat - 50) / 50;
  const rawDiff = clamp(0.40 * logBudget - 0.08 * heatTilt, 0.15, 0.90);
  const base = clamp(rawDiff / Math.max(studioRiskAppetite, 0.1), 0.1, 1.2);
  return clamp(base + difficultyPenalty / 100, 0.1, 1.5);
}

/**
 * Package strength (0 to 100 scale): director, script, attached star, and genre demand.
 */
export function packageStrength(
  directorStanding: number,
  directorCraft: number,
  scriptScore: number,
  starBankability = 0,
  genreHeat = 50,
  starReliance = 1.0,
): number {
  const dirTerm = 0.5 * directorStanding + 0.5 * directorCraft;
  const scriptTerm = clamp(scriptScore, 0, 100);
  const starTerm = clamp(starBankability * starReliance, 0, 120);
  const heatTerm = clamp(genreHeat, 0, 100);
  return clamp(0.35 * dirTerm + 0.30 * scriptTerm + 0.25 * starTerm + 0.10 * heatTerm, 0, 100);
}

/**
 * Chance a project is greenlit this quarter (§14.2):
 * P(greenlight) = 0.16 · sigmoid(0.10·(Package − Difficulty·100)) · momentum.
 */
export function greenlightProbability(pkgStrength: number, difficulty: number, momentum: number): number {
  const diffScore = difficulty * 100;
  const sig = sigmoid(0.10 * (pkgStrength - diffScore));
  return clamp(0.16 * sig * clamp(momentum, 0, 1), 0.005, 0.95);
}

/** The plain words for momentum (§14.2). */
export function momentumWords(m: number): string {
  if (m >= 0.8) return "can't-miss";
  if (m >= 0.6) return 'real heat';
  if (m >= 0.4) return 'building';
  if (m >= MOMENTUM_DEATH_FLOOR) return 'fading';
  return 'dead';
}

/**
 * How finished a draft must be before a non-player studio film leaves development on the
 * strength of the script alone (time package, 2026-12-07): the gap, in script points, between
 * the draft and its writer ceiling. A bigger film needs a more finished draft — $20M leaves
 * within 4.8 points, $150M within 3.5, $600M within 1 — but the gap never closes to zero, so
 * no film is held for a perfect draft. The greenlight roll stays as a fast path, and the
 * player's own films use the roll only.
 */
export function developmentReadyGap(budget: number): number {
  return clamp(5 - budget / 100, 1, 5);
}

/**
 * The rest a director is owed after a film of this budget, in quarters (time package,
 * 2026-12-07): about 2 after a $2M indie, 3 after $20M, 4 after $150M. Time, not a cap,
 * limits directors — a shorter rest is allowed, it just costs quality (restFatigue).
 */
export function requiredRestQuarters(budget: number): number {
  return clamp(Math.round(1.5 + Math.log10(Math.max(budget, 0.1))), 1, 6);
}

/**
 * What rushing back costs a film's quality (time package, 2026-12-07): 2 points for each
 * quarter short of the rest the last film earned, capped at 12. A graded cost, never a
 * hard block — a director can always start, they just pay for it on screen.
 */
export function restFatigue(budget: number, quartersSinceLastRelease: number): number {
  const short = Math.max(0, requiredRestQuarters(budget) - quartersSinceLastRelease);
  return Math.min(12, 2 * short);
}
