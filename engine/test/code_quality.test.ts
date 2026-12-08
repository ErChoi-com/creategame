/**
 * scripts/code_quality.ts: the ratchet. A (file, rule) count may fall or hold, never rise; a zero-tolerance rule
 * never rises even with --allow-increase. Guards the core promise of the check, so a refactor of compare/update
 * cannot quietly let a count through.
 */
import { describe, expect, it } from 'vitest';
import { compare, update } from '../scripts/code_quality.ts';

const baseline = { 'src/a.ts': { 'design.function-length': 2, 'names.path': 1 } };

describe('the quality ratchet', () => {
  it('flags a raised count, and a finding in a file the baseline has never seen', () => {
    expect(compare(baseline, { 'src/a.ts': { 'design.function-length': 3 } })).toEqual([{ file: 'src/a.ts', rule: 'design.function-length', was: 2, now: 3 }]);
    expect(compare(baseline, { 'src/new.ts': { 'dead.orphan': 1 } })).toHaveLength(1);
  });

  it('passes an equal or lower count', () => {
    expect(compare(baseline, { 'src/a.ts': { 'design.function-length': 2, 'names.path': 1 } })).toEqual([]);
    expect(compare(baseline, { 'src/a.ts': { 'design.function-length': 1 } })).toEqual([]);
  });

  it('--update lowers ceilings, raises only with --allow-increase, and never raises a zero-tolerance rule', () => {
    expect(update(baseline, { 'src/a.ts': { 'design.function-length': 1 } }, false)).toEqual({ 'src/a.ts': { 'design.function-length': 1 } });
    const rising = { 'src/a.ts': { 'design.function-length': 5, 'names.path': 3 } };
    expect(update(baseline, rising, false)).toEqual(baseline);
    expect(update(baseline, rising, true)).toEqual({ 'src/a.ts': { 'design.function-length': 5, 'names.path': 1 } });
  });

  it('keeps the entries of a family that could not run', () => {
    expect(update(baseline, {}, false, ['names'])).toEqual({ 'src/a.ts': { 'names.path': 1 } });
  });
});
