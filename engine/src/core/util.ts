/**
 * Small numeric helpers shared by every layer.
 * Ported from callback/engine/core/util.py (design/part-04 §4.4's ⁺ notation and logistic odds).
 */

/** Constrain x to [lo, hi]. Every meter and score in the design has a hard floor and ceiling. */
export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

/** The logistic 1 / (1 + e^-x), clamped at the extremes the way the Python reference is. */
export function sigmoid(x: number): number {
  if (x < -60) return 0;
  if (x > 60) return 1;
  return 1 / (1 + Math.exp(-x));
}

/** The ⁺ notation used throughout the design (for example Utility's overpriced-actor term). */
export function positivePart(x: number): number {
  return Math.max(0, x);
}

/** Linear interpolation from a to b by t in [0, 1]. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Round to `digits` decimals, for plain-data output. */
export function round(x: number, digits = 0): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}
