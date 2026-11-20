/**
 * design/part-04-the-actor.md §4.7 — the shoot and the Performance roll. Performance is private:
 * the player gets a read of it that sharpens with craft and familiarity, never the number.
 * Ported from callback/engine/actor/performance.py. The noise comes in as arguments (z, two
 * uniforms) so the formula is pure; callers draw them from their own stream.
 */
import { clamp } from '../core/util.ts';

export interface PerformanceInputs {
  readonly craft: number;
  /** Python's Instinct. The TS engine feeds `gift` here. */
  readonly instinct: number;
  /** Python's Presence. The TS engine feeds `gift` here too (DESIGN.md: one innate value). */
  readonly presence: number;
  readonly fit: number;
  readonly prep: number;
  readonly chemistry: number;
  readonly command: number;
  readonly skill: number;
  readonly condition: number;
}

export interface PerformanceNoise {
  /** Standard normal for the roll. */
  readonly z: number;
  /** Uniform for "did something happen in take 14". */
  readonly uTranscend: number;
  /** Uniform for how much it added. */
  readonly uAmount: number;
}

export interface PerformanceResult {
  readonly performance: number;
  readonly transcendent: boolean;
}

export function performanceBase(i: PerformanceInputs): number {
  return 0.28 * i.craft + 0.18 * i.instinct + 0.16 * i.presence + 0.16 * i.fit + 0.12 * i.prep + 0.1 * i.chemistry + 0.06 * (i.command - 50);
}

/** σ = 16 − 0.09·Craft: craft is consistency. */
export function performanceSigma(craft: number): number {
  return Math.max(0.1, 16 - 0.09 * craft);
}

export function resolvePerformance(i: PerformanceInputs, n: PerformanceNoise): PerformanceResult {
  const directionMult = 0.86 + 0.0028 * i.skill;
  const conditionMult = 0.8 + 0.002 * i.condition;
  let p = performanceBase(i) * directionMult * conditionMult + performanceSigma(i.craft) * n.z;
  const transcendent = n.uTranscend < i.instinct / 320;
  if (transcendent) p += 9 + 17 * n.uAmount;
  return { performance: clamp(p, 0, 100), transcendent };
}

/** §4.10's YourNotices: you are reviewed apart from the film. */
export function notices(performance: number, critic: number, billingWeight: number, z: number): number {
  return clamp(0.52 * performance + 0.25 * critic + 0.13 * (50 + 30 * billingWeight) + 7 * z, 0, 100);
}
