/**
 * scripts/mutate.ts: which mutants a source offers. Operators, literals and returns in code are mutated; strings,
 * comments, types and imports never are, and only the chosen lines are.
 */
import { describe, expect, it } from 'vitest';
import { applyMutant, mutants, parseLines } from '../scripts/mutate.ts';

const SOURCE = [
  "import { x } from './x.ts';",
  'type Pair = Record<string, number>; // a < b && c',
  'export function f(a: number, b: Pair): number | undefined {',
  "  if (a >= 2 && !b.ok) return a + 1; // 'x' <= y",
  "  const s = 'a > b || true';",
  '  return true ? a : undefined;',
  '}',
].join('\n');

describe('mutants', () => {
  it('finds each kind of edit in code, and none in strings, comments, types or imports', () => {
    const found = mutants(SOURCE, null).map((m) => `${m.line}:${m.old}->${m.new}`);
    expect(found).toEqual(['4:>=->>', '4:2->3', '4:&&->||', '4:!->', '4:a + 1->undefined', '4:+->-', '4:1->2', '6:true ? a : undefined->undefined', '6:true->false']);
  });

  it('keeps to the chosen lines, and an applied mutant changes only its own text', () => {
    const only = mutants(SOURCE, new Set([6]));
    expect(only.every((m) => m.line === 6)).toBe(true);
    expect(applyMutant(SOURCE, only[1]!).split('\n')[5]).toBe('  return false ? a : undefined;');
  });

  it('parses a line list, and refuses a bad one', () => {
    expect([...parseLines('3-5, 9')]).toEqual([3, 4, 5, 9]);
    expect(() => parseLines('3..5')).toThrow(/bad --lines/);
  });
});
