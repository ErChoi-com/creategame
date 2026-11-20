/**
 * Meter and StandingModel: the career-agnostic shape behind design/part-04 §4.3's Standing.
 * part-03 §3.3's one-spine rule as code: a director or a studio is a second instantiation of the
 * same model, not a second implementation. Ported from callback/engine/core/meters.py, but
 * immutable: every update returns a new value (the Python version mutates in place).
 */
import { clamp } from './util.ts';

export interface Meter {
  readonly name: string;
  readonly value: number;
  readonly lo: number;
  readonly hi: number;
}

export function meter(name: string, value: number, lo = 0, hi = 100): Meter {
  return { name, value, lo, hi };
}

export function clampedValue(m: Meter): number {
  return clamp(m.value, m.lo, m.hi);
}

export function setMeter(m: Meter, value: number): Meter {
  return { ...m, value: clamp(value, m.lo, m.hi) };
}

export function addMeter(m: Meter, delta: number): Meter {
  return setMeter(m, m.value + delta);
}

/** Proportional decay, value × factor: the shape every meter in the design uses. */
export function decayMeter(m: Meter, factor: number): Meter {
  return setMeter(m, m.value * factor);
}

/** A named set of meters plus the weighted-score reduction gatekeepers read (§4.3's table). */
export class StandingModel {
  private constructor(private readonly meters: ReadonlyMap<string, Meter>) {}

  static of(values: Readonly<Record<string, number>>): StandingModel {
    return new StandingModel(new Map(Object.entries(values).map(([k, v]) => [k, meter(k, v)])));
  }

  /** The clamped value of one meter. */
  get(name: string): number {
    const m = this.meters.get(name);
    if (!m) throw new Error(`unknown meter: ${name}`);
    return clampedValue(m);
  }

  names(): readonly string[] {
    return [...this.meters.keys()];
  }

  add(name: string, delta: number): StandingModel {
    return this.with(name, (m) => addMeter(m, delta));
  }

  /** One decay step: each named meter is multiplied by its retention factor. */
  decay(factors: Readonly<Record<string, number>>): StandingModel {
    let out: StandingModel = this;
    for (const [name, f] of Object.entries(factors)) out = out.with(name, (m) => decayMeter(m, f));
    return out;
  }

  /** Σ weight[m] × meter[m]. */
  weightedScore(weights: Readonly<Record<string, number>>): number {
    let s = 0;
    for (const [name, w] of Object.entries(weights)) s += w * this.get(name);
    return s;
  }

  toRecord(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const name of this.meters.keys()) out[name] = this.get(name);
    return out;
  }

  private with(name: string, f: (m: Meter) => Meter): StandingModel {
    const m = this.meters.get(name);
    if (!m) throw new Error(`unknown meter: ${name}`);
    const next = new Map(this.meters);
    next.set(name, f(m));
    return new StandingModel(next);
  }
}
