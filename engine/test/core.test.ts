import { describe, expect, it } from 'vitest';
import { clamp, positivePart, sigmoid } from '../src/core/util.ts';
import { StandingModel } from '../src/core/meters.ts';
import { Rng, stream } from '../src/core/rng.ts';
import { Table } from '../src/core/store.ts';
import { SystemPipeline, type System } from '../src/core/interfaces.ts';
import { vectors, close } from './helpers.ts';

describe('core/util parity with callback/engine/core/util.py', () => {
  for (const c of vectors<{ fn: string; args: number[]; out: number }>('util')) {
    it(`${c.fn}(${c.args.map((a) => a.toFixed(2)).join(', ')})`, () => {
      const f = { clamp, sigmoid, positive_part: positivePart }[c.fn] as (...a: number[]) => number;
      close(f(...c.args), c.out);
    });
  }
});

describe('core/meters parity with callback/engine/core/meters.py', () => {
  type Op = { op: 'add'; name: string; delta: number } | { op: 'decay'; factors: Record<string, number> };
  const cases = vectors<{ start: Record<string, number>; ops: Op[]; weights: Record<string, number>; out: Record<string, number>; score: number }>('meters');
  it.each(cases.map((c, i) => [i, c] as const))('sequence %i', (_i, c) => {
    let m = StandingModel.of(c.start);
    const original = m;
    for (const op of c.ops) m = op.op === 'add' ? m.add(op.name, op.delta) : m.decay(op.factors);
    for (const [k, v] of Object.entries(c.out)) close(m.get(k), v);
    close(m.weightedScore(c.weights), c.score);
    expect(original.toRecord()).toEqual(StandingModel.of(c.start).toRecord()); // updates never mutate
  });
});

describe('core/rng', () => {
  it('same key, same stream; different keys, different streams', () => {
    const a = stream(7, 1, 42, 3, 0);
    const b = stream(7, 1, 42, 3, 0);
    const c = stream(7, 1, 43, 3, 0);
    const xs = Array.from({ length: 5 }, () => a.nextU32());
    expect(Array.from({ length: 5 }, () => b.nextU32())).toEqual(xs);
    expect(Array.from({ length: 5 }, () => c.nextU32())).not.toEqual(xs);
  });

  it('floats are uniform and gaussians are standard', () => {
    const r = new Rng(123);
    let s = 0;
    let s2 = 0;
    let lo = 0;
    const n = 50000;
    for (let i = 0; i < n; i++) {
      const u = r.float();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      if (u < 0.25) lo++;
      const g = r.gauss();
      s += g;
      s2 += g * g;
    }
    expect(lo / n).toBeCloseTo(0.25, 1);
    expect(s / n).toBeCloseTo(0, 1);
    expect(Math.sqrt(s2 / n)).toBeCloseTo(1, 1);
  });

  it('dirichlet draws sum to one', () => {
    const r = new Rng(9);
    for (let i = 0; i < 200; i++) {
      const w = r.dirichlet(6, 0.6);
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
    }
  });

  it('int stays in range and hits both ends', () => {
    const r = new Rng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(r.int(2, 6));
    expect([...seen].sort()).toEqual([2, 3, 4, 5, 6]);
  });
});

describe('core/store', () => {
  const schema = { a: 'f32', b: 'u8' } as const;
  it('drafts copy on write and leave the base table unchanged', () => {
    let d = Table.empty(schema, 2).draft();
    const r0 = d.add();
    d.set('a', r0, 1.5);
    const t1 = d.seal();
    d = t1.draft();
    d.set('a', r0, 9);
    const r1 = d.add();
    const r2 = d.add(); // grows past capacity 2
    d.set('b', r2, 7);
    const t2 = d.seal();
    expect(t1.get('a', r0)).toBe(1.5);
    expect(t1.count).toBe(1);
    expect(t2.get('a', r0)).toBe(9);
    expect([r1, r2, t2.count, t2.get('b', r2)]).toEqual([1, 2, 3, 7]);
  });
});

describe('core/SystemPipeline', () => {
  const sys = (key: string, phase: number): System<number[]> => ({
    key, phase, cadence: 'quarterly',
    tick: (s) => ({ state: [...s, phase], events: [{ v: 1, id: phase, t: 0, kind: 'tick', actors: [], data: { key }, causes: [] }] }),
  });
  it('runs in phase order and stops when input is needed, then resumes', () => {
    const p = new SystemPipeline([sys('c', 3), sys('a', 1), sys('b', 2)], 'quarterly');
    const first = p.run([], 0, (s) => s.includes(2) && !s.includes(99));
    expect(first.state).toEqual([1, 2]);
    expect(first.stoppedAt).toBe(2);
    const rest = p.run([...first.state, 99], 0, () => false, first.stoppedAt ?? 0);
    expect(rest.state).toEqual([1, 2, 99, 3]);
    expect(rest.stoppedAt).toBeNull();
  });
});
