/**
 * Property templates: a rule stated once and checked over many generated cases (ported from ErChoi-com/DiscordBot
 * scripts/quality/properties.py; see that repo's docs/CODING_STANDARDS.md, "Tests").
 *
 * A test fills a template in with the real function and a generator `gen(rng) => case`, `rng` the engine's own
 * seeded Rng (src/core/rng.ts), and the template checks the rule on every case instead of the one example its
 * author thought of.
 *
 *   idempotent          f(f(x)) == f(x)             doing it twice is doing it once
 *   roundTrip           decode(encode(x)) == x      nothing lost in storage
 *   bounded             lo(x) <= f(x) <= hi(x)      stays inside its limits
 *   monotonic           a <= b  =>  f(a) <= f(b)    more in is never less out
 *   orderIndependent    f(shuffle(x)) == f(x)       input order does not matter
 *   deterministic       f(x) == f(x)                same input, same answer
 *   nothingLost         f(x) is x rearranged        nothing dropped, nothing invented
 *   postcondition       holds(x, f(x))              every answer passes a check easier than computing it
 *   metamorphic         change x a known way,       for when the right answer is unknown but its direction is not
 *                       f changes a known way
 *   undoes              do then undo on a state     restores it exactly
 *   matchesReference    f(x) == reference(x)        a rewrite against the slow, obvious or old version
 *   neverCrashes        f(x) throws nothing         hostile input is handled, not fatal
 *                       outside `allowed`
 *   stateful            random steps on the real    after every step, the real thing agrees with the model
 *                       thing and a simple model
 *
 * `forAll` is the general form the others are built on. Cases come from `new Rng(seed)` for each seed in `seeds`
 * (default 0..199), so every run checks the same cases, and a failure names the template, the seed and the case:
 * `seeds: [that seed]` replays it. A generator may return SKIP for a case the rule does not cover; `minCases` then
 * fails a property whose generator stopped producing any.
 *
 * PROPERTY_SEED_OFFSET (an integer, default 0) shifts every seed, so the nightly run (.github/workflows/
 * engine-nightly.yml) searches cases no local run has tried while a local run stays the same. A failure names the
 * shifted seed; set the same offset to replay it.
 */
import { Rng } from '../src/core/rng.ts';

export const SKIP: unique symbol = Symbol('SKIP');
export type Gen<T> = (rng: Rng) => T | typeof SKIP;
export interface Opts { seeds?: Iterable<number>; minCases?: number }
type Eq<A, B = A> = (a: A, b: B) => boolean;

const DEFAULT_SEEDS = Array.from({ length: 200 }, (_, i) => i);

/** A template's rule broke; the message names the template, seed and case. */
export class PropertyFailure extends Error {
  override name = 'PropertyFailure';
}

/** The nightly shift of every seed; 0 locally. */
export function seedOffset(): number {
  const n = Number.parseInt(process.env.PROPERTY_SEED_OFFSET ?? '', 10);
  return Number.isFinite(n) ? n : 0;
}

/** A case for a failure message: class instances show as <Name>, so a case holding a whole Game stays readable. */
export function short(value: unknown, limit = 400): string {
  let text: string;
  try {
    text = JSON.stringify(value, (key, v: unknown) => {
      if (typeof v === 'bigint') return `${v}n`;
      if (v === undefined) return 'undefined';
      if (typeof v === 'function') return `<function ${v.name || 'anonymous'}>`;
      if (key !== '' && v !== null && typeof v === 'object' && !Array.isArray(v)) {
        const proto = Object.getPrototypeOf(v);
        if (proto !== Object.prototype && proto !== null) return `<${(v as object).constructor?.name ?? 'object'}>`;
      }
      return v;
    }) ?? String(value);
  } catch {
    text = String(value);
  }
  return text.length <= limit ? text : `${text.slice(0, limit)}... (${text.length} chars)`;
}

/** Structural equality over plain data: primitives (NaN equals NaN), arrays, typed arrays, plain objects, Map, Set. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Map && b instanceof Map) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && deepEqual(v, b.get(k)));
  if (a instanceof Set && b instanceof Set) return a.size === b.size && [...a].every((v) => b.has(v));
  if (ArrayBuffer.isView(a)) return deepEqual(Array.from(a as unknown as ArrayLike<number>), Array.from(b as unknown as ArrayLike<number>));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function expectThat(ok: boolean, detail: () => string): void {
  if (!ok) throw new Error(detail());
}

/**
 * Run `check(case)` on every generated case; returns how many ran. `check` fails by throwing or by returning false;
 * any other return is a pass. A throw while generating is reported against its seed too.
 */
export function forAll<T>(cases: Gen<T>, check: (x: T) => unknown, opts: Opts & { template?: string } = {}): number {
  const template = opts.template ?? 'forAll';
  const offset = seedOffset();
  let ran = 0;
  for (const base of opts.seeds ?? DEFAULT_SEEDS) {
    const seed = base + offset;
    let x: T | typeof SKIP;
    try {
      x = cases(new Rng(seed));
    } catch (e) {
      if (e instanceof PropertyFailure) throw e;
      throw new PropertyFailure(`${template} broken at seed ${seed}, while generating: ${describe(e)}`, { cause: e });
    }
    if (x === SKIP) continue;
    ran++;
    let verdict: unknown;
    try {
      verdict = check(x);
    } catch (e) {
      if (e instanceof PropertyFailure) throw e;
      throw new PropertyFailure(`${template} broken at seed ${seed}: ${describe(e)}\n  case: ${short(x)}`, { cause: e });
    }
    if (verdict === false) throw new PropertyFailure(`${template} broken at seed ${seed}\n  case: ${short(x)}`);
  }
  const min = opts.minCases ?? 1;
  if (ran < min) throw new PropertyFailure(`${template}: only ${ran} cases ran, wanted at least ${min}; the generator is skipping almost everything`);
  return ran;
}

/** An assertion's own message; anything else thrown is named by its type, so the report says it was unexpected. */
function describe(e: unknown): string {
  if (!(e instanceof Error)) return `threw ${short(e)}`;
  return e.constructor === Error || e.name === 'AssertionError' ? e.message : `threw ${e.name}: ${e.message}`;
}

/** f(f(x)) == f(x). */
export function idempotent<T>(f: (x: T) => T, cases: Gen<T>, opts: Opts & { eq?: Eq<T> } = {}): number {
  const eq = opts.eq ?? deepEqual;
  return forAll(cases, (x) => {
    const once = f(x), twice = f(once);
    expectThat(eq(twice, once), () => `f(f(x)) = ${short(twice)} but f(x) = ${short(once)}`);
  }, { ...opts, template: 'idempotent' });
}

/** decode(encode(x)) == x; `eq(back, x)`. */
export function roundTrip<T, E>(encode: (x: T) => E, decode: (e: E) => T, cases: Gen<T>, opts: Opts & { eq?: Eq<T> } = {}): number {
  const eq = opts.eq ?? deepEqual;
  return forAll(cases, (x) => {
    const back = decode(encode(x));
    expectThat(eq(back, x), () => `came back as ${short(back)}`);
  }, { ...opts, template: 'roundTrip' });
}

/** lo(x) <= f(x) <= hi(x); either bound may be left out. NaN is never inside a bound. */
export function bounded<T>(f: (x: T) => number, cases: Gen<T>, opts: Opts & { lo?: (x: T) => number; hi?: (x: T) => number }): number {
  return forAll(cases, (x) => {
    const got = f(x);
    if (opts.lo) { const low = opts.lo(x); expectThat(low <= got, () => `${got} is below the lower bound ${low}`); }
    if (opts.hi) { const high = opts.hi(x); expectThat(got <= high, () => `${got} is above the upper bound ${high}`); }
  }, { ...opts, template: 'bounded' });
}

/** For each generated [a, b] with a <= b: f(a) <= f(b). */
export function monotonic<T>(f: (x: T) => number, pairs: Gen<readonly [T, T]>, opts: Opts = {}): number {
  return forAll(pairs, ([a, b]) => {
    const fa = f(a), fb = f(b);
    expectThat(fa <= fb, () => `f(a) = ${fa} > f(b) = ${fb} for a <= b`);
  }, { ...opts, template: 'monotonic' });
}

/** f(shuffled x) == f(x) for a list x; the shuffle is seeded by the list's length. */
export function orderIndependent<T, R>(f: (x: T[]) => R, cases: Gen<T[]>, opts: Opts & { eq?: Eq<R> } = {}): number {
  const eq = opts.eq ?? deepEqual;
  return forAll(cases, (x) => {
    const shuffled = [...x], r = new Rng(x.length);
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = r.int(0, i);
      [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }
    const a = f([...x]), b = f(shuffled);
    expectThat(eq(a, b), () => `${short(a)} != ${short(b)} after a shuffle`);
  }, { ...opts, template: 'orderIndependent' });
}

/** f(x) == f(x) across two calls. */
export function deterministic<T, R>(f: (x: T) => R, cases: Gen<T>, opts: Opts & { eq?: Eq<R> } = {}): number {
  const eq = opts.eq ?? deepEqual;
  return forAll(cases, (x) => {
    const a = f(x), b = f(x);
    expectThat(eq(a, b), () => `${short(a)} then ${short(b)}`);
  }, { ...opts, template: 'deterministic' });
}

/** Throw unless `got` is `want` rearranged: each item as often, items compared as Map keys (primitives by value, objects by identity). */
export function checkNothingLost(got: Iterable<unknown>, want: Iterable<unknown>): void {
  const count = new Map<unknown, number>();
  for (const w of want) count.set(w, (count.get(w) ?? 0) + 1);
  const extra: unknown[] = [];
  for (const g of got) {
    const n = count.get(g) ?? 0;
    if (n > 0) count.set(g, n - 1); else extra.push(g);
  }
  const lost = [...count].flatMap(([k, n]) => Array<unknown>(n).fill(k));
  if (lost.length || extra.length) throw new Error(`lost ${short(lost.slice(0, 10))}, invented or repeated ${short(extra.slice(0, 10))}`);
}

/** f(x) holds exactly the items of expected(x) (default x), each as often. */
export function nothingLost<T>(f: (x: T) => Iterable<unknown>, cases: Gen<T>, opts: Opts & { expected?: (x: T) => Iterable<unknown> } = {}): number {
  const expected = opts.expected ?? ((x: T) => x as Iterable<unknown>);
  return forAll(cases, (x) => checkNothingLost(f(x), expected(x)), { ...opts, template: 'nothingLost' });
}

/** holds(x, f(x)): fails by returning false or by throwing its own message. */
export function postcondition<T, R>(f: (x: T) => R, cases: Gen<T>, holds: (x: T, out: R) => unknown, opts: Opts = {}): number {
  return forAll(cases, (x) => {
    const out = f(x);
    let verdict: unknown;
    try {
      verdict = holds(x, out);
    } catch (e) {
      throw new Error(`f(x) = ${short(out)}: ${describe(e)}`);
    }
    expectThat(verdict !== false, () => `f(x) = ${short(out)} fails the postcondition`);
  }, { ...opts, template: 'postcondition' });
}

/** expect(f(x), f(change(x))): adding a filter never adds results, raising a price never lowers a chance. */
export function metamorphic<T, R>(f: (x: T) => R, cases: Gen<T>, opts: Opts & { change: (x: T) => T; expect: (before: R, after: R) => boolean }): number {
  return forAll(cases, (x) => {
    const before = f(x), after = f(opts.change(x));
    expectThat(opts.expect(before, after), () => `before the change ${short(before)}, after ${short(after)}`);
  }, { ...opts, template: 'metamorphic' });
}

/** For each generated [state, arg]: undo(state, do(state, arg)) leaves state as it was; undo gets do's receipt. */
export function undoes<S, A, R>(doIt: (s: S, a: A) => R, undo: (s: S, receipt: R) => unknown, cases: Gen<readonly [S, A]>, opts: Opts & { snapshot?: (s: S) => unknown } = {}): number {
  const snap = opts.snapshot ?? ((s: S) => structuredClone(s));
  return forAll(cases, ([state, arg]) => {
    const before = snap(state);
    undo(state, doIt(state, arg));
    const after = snap(state);
    expectThat(deepEqual(after, before), () => `left ${short(after)}, was ${short(before)}`);
  }, { ...opts, template: 'undoes' });
}

/** f(x) == reference(x). */
export function matchesReference<T, R>(f: (x: T) => R, reference: (x: T) => R, cases: Gen<T>, opts: Opts & { eq?: Eq<R> } = {}): number {
  const eq = opts.eq ?? deepEqual;
  return forAll(cases, (x) => {
    const got = f(x), want = reference(x);
    expectThat(eq(got, want), () => `got ${short(got)}, the reference gives ${short(want)}`);
  }, { ...opts, template: 'matchesReference' });
}

/** f(x) returns, or throws only an instance of one of `allowed`: the fuzz template. */
export function neverCrashes<T>(f: (x: T) => unknown, cases: Gen<T>, opts: Opts & { allowed?: readonly (abstract new (...a: never[]) => unknown)[] } = {}): number {
  const allowed = opts.allowed ?? [];
  return forAll(cases, (x) => {
    try {
      f(x);
    } catch (e) {
      if (allowed.some((k) => e instanceof k)) return;
      throw new Error(`threw ${e instanceof Error ? `${e.name}: ${e.message}` : short(e)}`);
    }
  }, { ...opts, template: 'neverCrashes' });
}

/**
 * One kind of step for `stateful`: the same call made on the real thing and on the model. A step that throws has
 * `raised <ErrorName>` as its result, so a model states a refusal by throwing the same type.
 */
export interface Step<Real, Model> {
  name: string;
  args: (rng: Rng) => unknown[];
  real: (sys: Real, ...args: never[]) => unknown;
  model: (state: Model, ...args: never[]) => unknown;
  /** Compare the two results (default true); false still requires both to refuse together. */
  compare?: boolean;
}

class Raised {
  constructor(readonly kind: string) {}
  toString(): string { return `raised ${this.kind}`; }
}

function outcome(call: (...a: never[]) => unknown, ...args: unknown[]): unknown {
  try {
    return (call as (...a: unknown[]) => unknown)(...args);
  } catch (e) {
    return new Raised(e instanceof Error ? e.name : typeof e);
  }
}

const shown = (v: unknown) => (v instanceof Raised ? String(v) : short(v));

/**
 * Random sequences of steps on the real thing and on a simple model, compared after every step. The failure lists
 * the steps that led there, so the history is the reproduction.
 */
export function stateful<Real, Model>(makeReal: () => Real, makeModel: () => Model, steps: readonly Step<Real, Model>[],
  opts: Opts & { length?: readonly [number, number]; agree?: (real: Real, model: Model) => unknown } = {}): number {
  const [lo, hi] = opts.length ?? [1, 30];
  const history = (rng: Rng): number => {
    const real = makeReal(), model = makeModel();
    const done: string[] = [];
    for (let n = rng.int(lo, hi); n > 0; n--) {
      const step = rng.pick(steps), args = step.args(rng);
      done.push(`${step.name}${short(args, 80)}`);
      const got = outcome(step.real, real, ...args), want = outcome(step.model, model, ...args);
      const refusedApart = (got instanceof Raised || want instanceof Raised) && !deepEqual(got, want);
      if (refusedApart || (step.compare !== false && !deepEqual(got, want))) {
        throw new Error(`${step.name} returned ${shown(got)}, the model ${shown(want)}; steps: ${done.join(' -> ')}`);
      }
      if (opts.agree) {
        let verdict: unknown;
        try { verdict = opts.agree(real, model); } catch (e) { throw new Error(`${describe(e)}; steps: ${done.join(' -> ')}`); }
        if (verdict === false) throw new Error(`real and model disagree; steps: ${done.join(' -> ')}`);
      }
    }
    return done.length;
  };
  return forAll(history, () => undefined, { ...opts, template: 'stateful' });
}
