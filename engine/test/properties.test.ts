/**
 * test/properties.ts: the property templates themselves. Each template passes a true rule and catches a broken one,
 * and every failure names the template, the seed and the case, so a nightly failure can be replayed.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Rng } from '../src/core/rng.ts';
import {
  bounded, checkNothingLost, deterministic, forAll, idempotent, matchesReference, metamorphic, monotonic, neverCrashes,
  nothingLost, orderIndependent, postcondition, PropertyFailure, roundTrip, SKIP, stateful, undoes, type Step,
} from './properties.ts';

const ints = (r: Rng) => Array.from({ length: r.int(0, 12) }, () => r.int(-50, 50));
const few = { seeds: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] };

// These tests pin exact seeds in their messages, so the nightly offset is cleared here and put back after.
const nightly = process.env.PROPERTY_SEED_OFFSET;
beforeEach(() => { delete process.env.PROPERTY_SEED_OFFSET; });
afterAll(() => { if (nightly !== undefined) process.env.PROPERTY_SEED_OFFSET = nightly; });

describe('each template passes a true rule and breaks on a false one', () => {
  it('idempotent', () => {
    const sort = (x: number[]) => [...x].sort((a, b) => a - b);
    expect(idempotent(sort, ints, few)).toBe(10);
    expect(() => idempotent((x: number[]) => [...x, 1], ints, few)).toThrow(/idempotent broken at seed 0/);
  });

  it('roundTrip', () => {
    expect(roundTrip(JSON.stringify, (s: string) => JSON.parse(s) as number[], ints, few)).toBe(10);
    expect(() => roundTrip((x: number[]) => x.join(','), (s) => s.split(',').map(Number), ints, few)).toThrow(/roundTrip broken/);
  });

  it('bounded', () => {
    expect(bounded((x: number) => Math.abs(x), (r) => r.int(-9, 9), { ...few, lo: () => 0, hi: (x) => Math.abs(x) })).toBe(10);
    expect(() => bounded((x: number) => x, (r) => r.int(-9, 9), { lo: () => 0 })).toThrow(/below the lower bound 0/);
  });

  it('monotonic', () => {
    const pair = (r: Rng) => { const a = r.int(-9, 9); return [a, a + r.int(0, 5)] as const; };
    expect(monotonic((x: number) => 2 * x + 1, pair, few)).toBe(10);
    expect(() => monotonic((x: number) => -x, (r) => { const a = r.int(-9, 9); return [a, a + 1] as const; })).toThrow(/f\(a\) = .* > f\(b\)/);
  });

  it('orderIndependent', () => {
    expect(orderIndependent((x: number[]) => x.reduce((a, b) => a + b, 0), ints, few)).toBe(10);
    expect(() => orderIndependent((x: number[]) => x.join(','), (r) => [r.int(0, 9), r.int(10, 19), r.int(20, 29), r.int(30, 39)])).toThrow(/after a shuffle/);
  });

  it('deterministic', () => {
    expect(deterministic((x: number[]) => x.length, ints, few)).toBe(10);
    let calls = 0;
    expect(() => deterministic(() => calls++, ints, few)).toThrow(/0 then 1/);
  });

  it('nothingLost, and checkNothingLost names what went missing', () => {
    expect(nothingLost((x: number[]) => [...x].reverse(), ints, few)).toBe(10);
    expect(() => checkNothingLost([1, 2, 2], [1, 2, 3])).toThrow('lost [3], invented or repeated [2]');
    expect(() => nothingLost((x: number[]) => [...new Set(x)], (r) => [r.int(0, 3), 7, 7])).toThrow(/nothingLost broken/);
  });

  it('postcondition', () => {
    const find = (x: { text: string; piece: string }) => x.text.indexOf(x.piece);
    const gen = (r: Rng) => { const text = String(r.int(1000, 99999)); const at = r.int(0, text.length - 1); return { text, piece: text.slice(at, at + 2) }; };
    expect(postcondition(find, gen, (x, i) => i >= 0 && x.text.slice(i, i + x.piece.length) === x.piece, few)).toBe(10);
    expect(() => postcondition(find, gen, (_x, i) => { expect(i).toBe(-1); })).toThrow(/postcondition broken at seed 0/);
  });

  it('metamorphic', () => {
    const under = (x: { xs: number[]; limit: number }) => x.xs.filter((v) => v < x.limit).length;
    const gen = (r: Rng) => ({ xs: ints(r), limit: r.int(-20, 20) });
    expect(metamorphic(under, gen, { ...few, change: (x) => ({ ...x, limit: x.limit + 5 }), expect: (a, b) => b >= a })).toBe(10);
    expect(() => metamorphic(under, gen, { change: (x) => ({ ...x, limit: x.limit + 5 }), expect: (a, b) => b < a })).toThrow(/before the change/);
  });

  it('undoes', () => {
    const gen = (r: Rng) => [{ items: ints(r) }, r.int(0, 9)] as const;
    const add = (s: { items: number[] }, v: number) => { s.items.push(v); return s.items.length - 1; };
    expect(undoes(add, (s, i) => s.items.splice(i, 1), gen, few)).toBe(10);
    expect(() => undoes(add, (s) => s.items.shift(), (r) => [{ items: ints(r).concat(r.int(0, 9)) }, 99] as const)).toThrow(/left .*, was/);
  });

  it('matchesReference', () => {
    const fast = (x: number[]) => x.reduce((m, v) => (v > m ? v : m), -Infinity);
    expect(matchesReference(fast, (x) => Math.max(...x), ints, few)).toBe(10);
    expect(() => matchesReference((x: number[]) => x[0] ?? -Infinity, (x) => Math.max(...x), (r) => [1, r.int(2, 9)])).toThrow(/the reference gives/);
  });

  it('neverCrashes lets allowed errors through and reports any other', () => {
    const parse = (s: string) => JSON.parse(s) as unknown;
    const junk = (r: Rng) => ['', '{', '[1,', '"x', String(r.int(0, 9))][r.int(0, 4)]!;
    expect(neverCrashes(parse, junk, { ...few, allowed: [SyntaxError] })).toBe(10);
    expect(() => neverCrashes(parse, () => '{')).toThrow(/threw SyntaxError/);
  });
});

describe('forAll', () => {
  it('false fails, undefined passes', () => {
    expect(forAll((r) => r.int(0, 9), () => undefined, few)).toBe(10);
    expect(() => forAll((r) => r.int(0, 9), () => false, few)).toThrow(/forAll broken at seed 0\n {2}case: \d/);
  });

  it('reports the seed of a failure while generating', () => {
    expect(() => forAll((r) => { if (r.int(0, 3) === 0) throw new Error('bad draw'); return 1; }, () => undefined)).toThrow(/while generating: bad draw/);
  });

  it('an unexpected error in a check is reported with its seed, its type and the case', () => {
    expect(() => forAll(() => ({ n: 1 }), () => { throw new TypeError('boom'); }, few)).toThrow(/seed 0: threw TypeError: boom\n {2}case: \{"n":1\}/);
  });

  it('a generator that skips everything is itself a failure', () => {
    expect(() => forAll(() => SKIP, () => undefined, few)).toThrow(/only 0 cases ran, wanted at least 1/);
    expect(forAll((r) => (r.chance(0.5) ? SKIP : 1), () => undefined, { minCases: 50 })).toBeGreaterThanOrEqual(50);
  });

  it('the same seeds give the same cases', () => {
    const seen = (): number[] => { const out: number[] = []; forAll((r) => r.int(0, 1e6), (x) => { out.push(x); }, few); return out; };
    expect(seen()).toEqual(seen());
  });

  it('a case holding a class instance shows it by name, not its whole state', () => {
    class Big { data = new Array(10_000).fill(7); }
    expect(() => forAll(() => ({ id: 3, big: new Big() }), () => false, few)).toThrow(/case: \{"id":3,"big":"<Big>"\}$/);
  });
});

describe('the seed offset', () => {
  it('tries new cases and names the shifted seed it broke at', () => {
    const at = (): number => { let first = -1; forAll((r) => r.int(0, 1e9), (x) => { if (first < 0) first = x; }, { seeds: [0] }); return first; };
    const plain = at();
    process.env.PROPERTY_SEED_OFFSET = '1000';
    expect(at()).not.toBe(plain);
    expect(() => forAll((r) => r.int(0, 9), () => false, { seeds: [5] })).toThrow(/seed 1005/);
  });

  it('a junk offset counts as none', () => {
    process.env.PROPERTY_SEED_OFFSET = 'tonight';
    expect(() => forAll((r) => r.int(0, 9), () => false, { seeds: [5] })).toThrow(/seed 5\b/);
  });
});

describe('stateful', () => {
  // The real thing: a stack that forgets its bottom item when it holds more than 3 (the planted bug).
  class Stack {
    items: number[] = [];
    push(v: number): number { this.items.push(v); if (this.items.length > 3) this.items.shift(); return this.items.length; }
    pop(): number { if (!this.items.length) throw new RangeError('empty'); return this.items.pop()!; }
  }
  const steps = (cap: boolean): Step<Stack, number[]>[] => [
    { name: 'push', args: (r) => [r.int(0, 9)], real: (s, v: number) => s.push(v), model: (m, v: number) => { m.push(v); if (cap && m.length > 3) m.shift(); return m.length; } },
    { name: 'pop', args: () => [], real: (s) => s.pop(), model: (m) => { if (!m.length) throw new RangeError('empty'); return m.pop(); } },
  ];

  it('agrees with the model after every step, refusals included', () => {
    expect(stateful(() => new Stack(), () => [], steps(true), { ...few, agree: (s, m) => deepEqualArrays(s.items, m) })).toBe(10);
  });

  it('names the steps that lead to the bug', () => {
    expect(() => stateful(() => new Stack(), () => [] as number[], steps(false), { length: [10, 20] })).toThrow(/stateful broken at seed \d+, while generating: push returned \d, the model \d; steps: push\[\d\]( -> \w+\[\d?\])*$/);
  });

  it('compares refusals by their type', () => {
    const wrongRefusal: Step<Stack, number[]>[] = [{ name: 'pop', args: () => [], real: (s) => s.pop(), model: () => { throw new TypeError('no'); }, compare: false }];
    expect(() => stateful(() => new Stack(), () => [], wrongRefusal, few)).toThrow(/raised RangeError, the model raised TypeError/);
  });
});

function deepEqualArrays(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

it('PropertyFailure is what every template throws', () => {
  expect(() => bounded((x: number) => x, () => 5, { hi: () => 1, seeds: [0] })).toThrow(PropertyFailure);
});
