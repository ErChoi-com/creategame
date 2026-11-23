/**
 * design/open-calendar-redesign.md §14.4 and part-07-the-director.md §7.1, §7.7 —
 * The edit, test screenings, reshoots, and final cut resolution.
 *
 * "The edit is a decision you make. You roll it, and you can steer the mean."
 * Craft, efficiency, and a loyal editor shift the mean and narrow the spread.
 * Final cut is earned: prestige > 70, two profitable films in a row, or a large fee cut.
 * A contested cut goes to test screenings, with at most one reshoot (§7.7).
 * Disowning the film (Alan Smithee pseudonym) shields prestige at the cost of backend and studio trust.
 */
import { clamp } from '../core/util.ts';
import type { Rng } from '../core/rng.ts';

export const POST_LUCK_MEAN = 52.0;
export const POST_LUCK_SD = 14.0;

export const STEER_CRAFT_COEF = 0.12;
export const STEER_EFFICIENCY_COEF = 0.06;
export const STEER_CAP = 12.0;

export const FINAL_CUT_PRESTIGE_THRESHOLD = 70.0;
export const FINAL_CUT_CONSECUTIVE_PROFITABLE = 2;

export const TEST_SCREENING_BAD_THRESHOLD = 45.0;
export const TEST_SCREENING_STRONG_THRESHOLD = 65.0;

export const STUDIO_ROLL_BIAS = 4.0;
export const DIRECTOR_ROLL_WEIGHT = 0.45;
export const STUDIO_ROLL_WEIGHT = 0.55;

export interface EditOutcome {
  readonly postLuck: number;
  readonly testScore: number;
  readonly hasFinalCut: boolean;
  readonly wasContested: boolean;
  readonly wasReshot: boolean;
  readonly disowned: boolean;
  readonly audienceReaction: 'hostile' | 'mixed' | 'positive' | 'ecstatic';
}

/**
 * Does the director hold final cut (§14.4, §7.7)?
 * Earned by: director prestige > 70, or >=2 consecutive profitable films, or self-financing, or large fee cut.
 */
export function hasFinalCut(
  directorPrestige: number,
  consecutiveProfitableFilms: number,
  selfFinanced: boolean,
  tookFeeCut = false,
): boolean {
  if (selfFinanced) return true;
  if (tookFeeCut) return true;
  if (directorPrestige > FINAL_CUT_PRESTIGE_THRESHOLD) return true;
  if (consecutiveProfitableFilms >= FINAL_CUT_CONSECUTIVE_PROFITABLE) return true;
  return false;
}

/**
 * The director's own steered post-production roll (§7.7):
 * Driven by craft, efficiency, and editor skill.
 */
export function steeredPostLuck(
  craft: number,
  efficiency: number,
  editorSkill = 50,
  rng: Rng,
): number {
  const editorBonus = 0.08 * (editorSkill - 50);
  const rawShift = STEER_CRAFT_COEF * (craft - 50) + STEER_EFFICIENCY_COEF * (efficiency - 50) + editorBonus;
  const shift = clamp(rawShift, -STEER_CAP, STEER_CAP);
  return rng.gauss(POST_LUCK_MEAN + shift, POST_LUCK_SD);
}

/**
 * Studio's own commercial cut (§7.7):
 * Biased toward audience appeal, flatter spread.
 */
export function studioPostLuck(rng: Rng): number {
  return rng.gauss(POST_LUCK_MEAN + STUDIO_ROLL_BIAS, POST_LUCK_SD);
}

/**
 * Blends director and studio rolls for a contested cut (§7.7).
 */
export function blendedPostLuck(yourRoll: number, studioRoll: number): number {
  return DIRECTOR_ROLL_WEIGHT * yourRoll + STUDIO_ROLL_WEIGHT * studioRoll;
}

/**
 * Evaluates test screening audience reaction.
 */
export function evaluateTestReaction(testScore: number): 'hostile' | 'mixed' | 'positive' | 'ecstatic' {
  if (testScore < TEST_SCREENING_BAD_THRESHOLD) return 'hostile';
  if (testScore < 55.0) return 'mixed';
  if (testScore < TEST_SCREENING_STRONG_THRESHOLD) return 'positive';
  return 'ecstatic';
}

/**
 * Resolves post-production edit and test screening (§14.4, §7.7).
 */
export function resolveEdit(
  craft: number,
  efficiency: number,
  editorSkill: number,
  hasCut: boolean,
  contested: boolean,
  wantsReshoot: boolean,
  rng: Rng,
): EditOutcome {
  const yourRoll = steeredPostLuck(craft, efficiency, editorSkill, rng);

  // If director has earned final cut, their edit stands outright.
  if (hasCut) {
    const reaction = evaluateTestReaction(yourRoll);
    return {
      postLuck: Math.round(yourRoll * 10) / 10,
      testScore: Math.round(yourRoll * 10) / 10,
      hasFinalCut: true,
      wasContested: false,
      wasReshot: false,
      disowned: false,
      audienceReaction: reaction,
    };
  }

  // If uncontested and no final cut, studio's commercial cut stands.
  if (!contested) {
    const sRoll = studioPostLuck(rng);
    const reaction = evaluateTestReaction(sRoll);
    return {
      postLuck: Math.round(sRoll * 10) / 10,
      testScore: Math.round(sRoll * 10) / 10,
      hasFinalCut: false,
      wasContested: false,
      wasReshot: false,
      disowned: false,
      audienceReaction: reaction,
    };
  }

  // Contested cut: goes to test screening
  const initialBlended = blendedPostLuck(yourRoll, studioPostLuck(rng));
  let finalLuck = initialBlended;
  let didReshoot = false;

  // If test screening was poor and parties agree to reshoot (§7.7: at most one reshoot)
  if (initialBlended < TEST_SCREENING_BAD_THRESHOLD && wantsReshoot) {
    const reshotYour = steeredPostLuck(craft, efficiency, editorSkill, rng);
    const reshotStudio = studioPostLuck(rng);
    finalLuck = blendedPostLuck(reshotYour, reshotStudio);
    didReshoot = true;
  }

  const reaction = evaluateTestReaction(finalLuck);
  return {
    postLuck: Math.round(finalLuck * 10) / 10,
    testScore: Math.round(initialBlended * 10) / 10,
    hasFinalCut: false,
    wasContested: true,
    wasReshot: didReshoot,
    disowned: false,
    audienceReaction: reaction,
  };
}
