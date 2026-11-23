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
