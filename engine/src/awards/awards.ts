/**
 * design/part-04-the-actor.md §4.11 — awards as a campaign. BuzzScore reads Notices, not
 * Performance: awards reward being seen to be good. Ported from callback/engine/awards/awards.py.
 */
import { clamp } from '../core/util.ts';

export function buzzScore(notices: number, critic: number, campaign: number, prestige: number, narrative: number, category: number, z: number): number {
  return clamp(0.34 * notices + 0.2 * critic + 0.14 * campaign + 0.12 * prestige + 0.1 * narrative + 0.1 * category + 9 * z, 0, 100);
}

export interface NarrativeContext {
  readonly priorNominations: number;
  readonly priorWins: number;
  readonly transformation: boolean;
  readonly heatYearsBelow25: number;
  readonly age: number;
  readonly announcedRetirement: boolean;
  readonly firstNomination: boolean;
  readonly posthumous: boolean;
  readonly tentpolesLast3Years: number;
  readonly creditsThisSeason: number;
}

const NARRATIVES = {
  posthumous: 20, due: 14, transformation: 12, comeback: 11, finalBow: 10, newcomer: 8, tooCommercial: -10, overexposed: -7,
} as const;

/** The campaign fiction: the single largest-magnitude applicable narrative. */
export function narrativeBonus(c: NarrativeContext): number {
  const a: number[] = [];
  if (c.posthumous) a.push(NARRATIVES.posthumous);
  if (c.priorNominations >= 3 && c.priorWins === 0) a.push(NARRATIVES.due);
  if (c.transformation) a.push(NARRATIVES.transformation);
  if (c.heatYearsBelow25 >= 4) a.push(NARRATIVES.comeback);
  if (c.age >= 70 || c.announcedRetirement) a.push(NARRATIVES.finalBow);
  if (c.firstNomination && c.age < 28) a.push(NARRATIVES.newcomer);
  if (c.tentpolesLast3Years >= 2) a.push(NARRATIVES.tooCommercial);
  if (c.creditsThisSeason >= 4) a.push(NARRATIVES.overexposed);
  if (a.length === 0) return 0;
  return a.reduce((best, x) => (Math.abs(x) > Math.abs(best) ? x : best));
}

/** Category fraud: a lead campaigned as supporting faces a weaker field. */
export const CATEGORY_FRAUD_ADVANTAGE = 18;
