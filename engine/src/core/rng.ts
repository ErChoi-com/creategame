/**
 * Counter-based random streams (world-sim-plan §6). Every draw comes from
 * stream(seed, purpose, entity, time, sub): the key is hashed into a xoshiro128** state, and draws
 * advance only that stream. No stream is shared between entities, so who else exists never
 * changes a person's draws, and retrying the same choice reproduces the same result.
 *
 * All arithmetic is 32-bit (Math.imul, >>> 0): no BigInt, fast in every JS engine. Gaussians use
 * Box–Muller. Note: Math.log/Math.cos may differ by one ulp between JS engines, so "same seed, same
 * game" is guaranteed on one engine, not bit-for-bit across browsers.
 */

/** Stream purposes. A new purpose gets a new number; never renumber an existing one. */
export const Purpose = {
  world: 1,
  debut: 2,
  slate: 3,
  casting: 4,
  accept: 5,
  shoot: 6,
  release: 7,
  awards: 8,
  life: 9,
  relations: 10,
  agent: 11,
  player: 12,
  era: 13,
  smallWork: 14,
  names: 15,
  franchise: 16,
  director: 17,
  /** Display-only revenue splits (story/history.ts): domestic share and TV licensing share. */
  split: 18,
  /** Whether a studio's sequel is a spin-off. Its own stream, so sequel draws don't move. */
  spinoff: 19,
  /** Whether the player is considered for a part they did not apply for (§4.4 direct offers). */
  directOffer: 26,
  /** Momentum decay and greenlight checks for projects in development (§14.2). */
  development: 20,
  /** Studio script notes during development and shooting (§15.7). */
  notes: 21,
  /** Shoot style selection and overage calculation (§14.3). */
  shootStyle: 22,
  /** Wage and deal counter-offers for actors and directors (§14.11). */
  negotiate: 23,
  /** Creative input and on-set improvisation choices (§15.7). */
  creative: 24,
  /** Screenwriters: who exists, who writes each film, and each new draft (§7.4). */
  writer: 25,
  /** Each part's type and age, as its breakdown states them (§4.4). */
  breakdown: 27,
  /** How far each release opens from what was expected (part-09 §9.5). */
  opening: 28,
  /** The studio's own screening of a cut, which can be wrong. */
  screening: 29,
  /** Each series' personality, and each of its films' wobble. */
  series: 30,
  /** Refilling a part someone left on a film already cast. */
  recast: 31,
  /** Setbacks on a shoot: weather, stunts, equipment. */
  setback: 32,
  genreTrait: 33,
  season: 34,
  books: 35,
  companies: 36,
  cycles: 37,
  /** Whether a fresh slate original is an adaptation, and how well known its source is. */
  adaptation: 38,
  /** A studio weighing and asking names for parts past a film's usual cast (open-calendar §14.11). */
  addedParts: 39,
  /** How fast a flop finds its following, year by year (part-09 §9.9, game/cult.ts). */
  cult: 40,
} as const;

function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Hash a list of integers into one 32-bit value (murmur3-style combine). */
export function hashKey(...keys: readonly number[]): number {
  let h = 0x9e3779b9;
  for (const k of keys) {
    h = Math.imul(h ^ fmix32((k | 0) >>> 0), 0x01000193) >>> 0;
    h = (h << 13) | (h >>> 19);
  }
  return fmix32(h);
}

export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  private spare: number | null = null;

  constructor(seed: number) {
    // SplitMix32 expands one 32-bit seed into four non-zero state words.
    let s = seed >>> 0;
    const next = (): number => {
      s = (s + 0x9e3779b9) >>> 0;
      return fmix32(s);
    };
    this.a = next();
    this.b = next();
    this.c = next();
    this.d = next() | 1;
  }

  /** The next 32-bit unsigned integer (xoshiro128**). */
  nextU32(): number {
    const r = Math.imul(rotl(Math.imul(this.b, 5), 7), 9) >>> 0;
    const t = this.b << 9;
    this.c ^= this.a;
    this.d ^= this.b;
    this.b ^= this.c;
    this.a ^= this.d;
    this.c ^= t;
    this.d = rotl(this.d, 11);
    return r;
  }

  /** Uniform in [0, 1). */
  float(): number {
    return this.nextU32() / 4294967296;
  }

  chance(p: number): boolean {
    return this.float() < p;
  }

  uniform(lo: number, hi: number): number {
    return lo + (hi - lo) * this.float();
  }

  /** Integer in [lo, hi], inclusive. */
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.float() * (hi - lo + 1));
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('pick from an empty list');
    return items[Math.floor(this.float() * items.length)] as T;
  }

  /** Normal(mean, sd) by Box–Muller, caching the second value. */
  gauss(mean = 0, sd = 1): number {
    if (this.spare !== null) {
      const z = this.spare;
      this.spare = null;
      return mean + sd * z;
    }
    let u = this.float();
    while (u <= 1e-12) u = this.float();
    const v = this.float();
    const r = Math.sqrt(-2 * Math.log(u));
    this.spare = r * Math.sin(2 * Math.PI * v);
    return mean + sd * r * Math.cos(2 * Math.PI * v);
  }

  /** Standard Gumbel(0, 1): argmax of utility + τ·Gumbel samples a softmax (world-sim §4.2). */
  gumbel(): number {
    let u = this.float();
    while (u <= 1e-12) u = this.float();
    return -Math.log(-Math.log(u));
  }

  /** A Dirichlet(alpha, …, alpha) draw of length n, by normalised Gamma(alpha) draws. */
  dirichlet(n: number, alpha: number): number[] {
    const g: number[] = [];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const x = this.gamma(alpha);
      g.push(x);
      sum += x;
    }
    return g.map((x) => x / sum);
  }

  /** Gamma(shape, 1) by Marsaglia–Tsang, with the shape < 1 boost. */
  gamma(shape: number): number {
    if (shape < 1) return this.gamma(shape + 1) * Math.pow(Math.max(this.float(), 1e-12), 1 / shape);
    const d = shape - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x: number;
      let v: number;
      do {
        x = this.gauss();
        v = 1 + c * x;
      } while (v <= 0);
      v = v * v * v;
      const u = this.float();
      if (u < 1 - 0.0331 * x * x * x * x) return d * v;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  }
}

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

/** The one way to get randomness: a fresh stream for this exact key. */
export function stream(seed: number, purpose: number, entity = 0, time = 0, sub = 0): Rng {
  return new Rng(hashKey(seed, purpose, entity, time, sub));
}
