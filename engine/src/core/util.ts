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

/** Round to `digits` decimals, for plain-data output. */
export function round(x: number, digits = 0): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

/** The standard normal distribution function Φ (Abramowitz & Stegun 7.1.26, good to about 1e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/**
 * The chance two standard normal draws with correlation `rho` both fall below their marks, P(X < a and Y < b): the
 * first draw integrated over (Simpson's rule), the second read given it.
 */
export function bothBelow(a: number, b: number, rho: number): number {
  const r = clamp(rho, -0.999, 0.999);
  const s = Math.sqrt(1 - r * r);
  const lo = -8, hi = clamp(a, lo, 8), n = 64, h = (hi - lo) / n;
  if (!(h > 0)) return 0;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const x = lo + i * h;
    const w = i === 0 || i === n ? 1 : i % 2 ? 4 : 2;
    sum += w * Math.exp(-x * x / 2) * normalCdf((b - r * x) / s);
  }
  return clamp(sum * h / 3 / Math.sqrt(2 * Math.PI), 0, 1);
}
