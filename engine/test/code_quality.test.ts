/**
 * scripts/code_quality.ts: the ratchet. A (file, rule) count may fall or hold, never rise; a zero-tolerance rule
 * never rises even with --allow-increase. Guards the core promise of the check, so a refactor of compare/update
 * cannot quietly let a count through, and each rule still fires on a planted sample.
 * Planted characters are written as escapes so this file stays clean under its own hygiene rules.
 */
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  carried, compare, complexity, designSource, hygieneText, invariantsSource, mixedEol, parseArgs, scopeOf, update, waives,
} from '../scripts/code_quality.ts';

const baseline = { 'src/a.ts': { 'design.function-length': 2, 'names.path': 1 } };
const parse = (code: string, file = 'src/x.ts') => ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
const rules = (findings: { rule: string }[]) => findings.map((f) => f.rule);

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

  it('a narrowed --update leaves entries outside its paths and families alone', () => {
    const both = { 'src/a.ts': { 'design.function-length': 2 }, 'src/b.ts': { 'design.function-length': 2 } };
    expect(update(both, {}, false, [], scopeOf({ only: [], paths: ['src/a.ts'] }))).toEqual({ 'src/b.ts': { 'design.function-length': 2 } });
    expect(update(both, {}, false, [], scopeOf({ only: ['hygiene'], paths: [] }))).toEqual(both);
  });
});

describe('moved code keeps its ceiling', () => {
  it('a new path takes what the same rule freed elsewhere, and no more', () => {
    const was = { 'src/old.ts': { 'design.function-length': 3 } };
    const now = { 'src/old.ts': { 'design.function-length': 1 }, 'src/new.ts': { 'design.function-length': 3 } };
    const { effective, moves } = carried(was, now);
    expect(moves).toEqual([{ file: 'src/new.ts', rule: 'design.function-length', n: 2, from: ['src/old.ts'] }]);
    // two moved, the third is new growth
    expect(compare(effective, now)).toEqual([{ file: 'src/new.ts', rule: 'design.function-length', was: 2, now: 3 }]);
  });

  it('never carries a zero-tolerance rule, nor to a path the baseline already knows', () => {
    expect(carried({ 'src/old.ts': { 'names.path': 1 } }, { 'src/new.ts': { 'names.path': 1 } }).moves).toEqual([]);
    const was = { 'src/a.ts': { 'design.params': 1 }, 'src/b.ts': { 'dead.orphan': 1 } };
    expect(carried(was, { 'src/b.ts': { 'dead.orphan': 1, 'design.params': 1 } }).moves).toEqual([]);
  });
});

describe('waivers', () => {
  it('waive only the named rule, and only with a reason', () => {
    expect(waives('x = Date.now(); // quality: allow invariants.clock (a log stamp, never saved)', 'invariants.clock')).toBe(true);
    expect(waives('x = Date.now(); // quality: allow invariants.clock (a log stamp, never saved)', 'invariants.random')).toBe(false);
    expect(waives('f(); // quality: allow design.complexity, design.params (one table)', 'design.params')).toBe(true);
    expect(waives('x = Date.now(); // quality: allow invariants.clock ()', 'invariants.clock')).toBe(false);
    expect(waives('x = Date.now(); // quality: allow invariants.clock', 'invariants.clock')).toBe(false);
  });
});

describe('zero-tolerance rules fire on a planted sample', () => {
  it('hygiene: a BOM counts once, as hygiene.bom only', () => {
    expect(rules(hygieneText('a.md', '\ufeffhello\n'))).toEqual(['hygiene.bom']);
  });

  it('hygiene: mixed line endings, at the first line that differs', () => {
    expect(mixedEol('a\r\nb\r\nc\n')).toBe(3);
    expect(mixedEol('a\r\nb\r\n')).toBe(0);
    expect(hygieneText('a.ts', 'a\nb\r\nc\n')).toEqual([{ file: 'a.ts', rule: 'hygiene.eol', line: 2, note: 'mixed line endings' }]);
  });

  it('hygiene: zero-width, bidi and mid-file BOM characters', () => {
    for (const c of ['\u200b', '\u200f', '\u202a', '\u202e', '\u2066', '\u2069', '\ufeff']) {
      expect(hygieneText('a.ts', `ok\nx${c}y\n`)).toEqual([{ file: 'a.ts', rule: 'hygiene.invisible', line: 2, note: `U+${c.charCodeAt(0).toString(16).toUpperCase()}` }]);
    }
  });

  it('hygiene: mojibake', () => {
    expect(rules(hygieneText('a.md', 'caf\u00c3\u00a9\n'))).toEqual(['hygiene.mojibake']);
  });

  it('invariants: Math.random, the wall clock and console, in code but not in comments or strings', () => {
    const sf = parse([
      'const a = Math.random();', 'const b = Date.now();', 'const c = new Date();', 'const d = performance.now();',
      'console.log(a);', '// Math.random() in a comment', "const s = 'Date.now()';",
    ].join('\n'));
    expect(invariantsSource(sf).map((f) => [f.rule, f.line])).toEqual([
      ['invariants.random', 1], ['invariants.clock', 2], ['invariants.clock', 3], ['invariants.clock', 4], ['invariants.console', 5],
    ]);
  });
});

describe('design rules', () => {
  it('counts cyclomatic complexity: branches, loops, cases, catch and short-circuits, not nested functions', () => {
    const sf = parse(`function f(a, b) {
      if (a && b) return 1;
      for (const x of a) { while (x) {} }
      switch (b) { case 1: break; case 2: break; default: }
      try { g(a ?? b ? 1 : 2); } catch { }
      const inner = () => { if (a) {} if (b) {} };
    }`);
    const fn = sf.statements[0]!;
    // 1 + if + && + for-of + while + 2 cases + catch + ?? + ?:
    expect(complexity(fn)).toBe(10);
  });

  it('flags complexity over 15 and more than 8 parameters', () => {
    const branches = Array.from({ length: 15 }, (_, i) => `if (a === ${i}) return ${i};`).join('\n');
    const sf = parse(`export function f(a, b, c, d, e, g, h, i, j) {\n${branches}\n}`, 'scripts/x.ts');
    expect(designSource(sf).map((f) => [f.rule, f.note])).toEqual([['design.complexity', 'complexity 16'], ['design.params', '9 parameters']]);
  });

  it('module state: a top-level let, and a container a function mutates, in src/ only', () => {
    const code = [
      'let current = 0;', 'const cache = new Map();', 'const TABLE = [1, 2];', 'const FROZEN = { a: 1 } as const;',
      'cache.set(0, 0);', 'export function f(k) { cache.set(k, k); return TABLE[k]; }',
    ].join('\n');
    expect(designSource(parse(code)).map((f) => [f.line, f.note])).toEqual([[1, 'let current'], [2, 'cache mutated by a function']]);
    expect(designSource(parse(code, 'scripts/x.ts'))).toEqual([]);
  });
});

describe('the command line', () => {
  it('reads --only, paths and flags, and refuses an unknown family or flag', () => {
    const a = parseArgs(['--only', 'hygiene,design', 'src/game', '--report']);
    expect(a.only).toEqual(['hygiene', 'design']);
    expect(a.report).toBe(true);
    expect(a.paths).toEqual(['src/game']);
    expect(() => parseArgs(['--only=nope'])).toThrow(/unknown family/);
    expect(() => parseArgs(['--nope'])).toThrow(/unknown flag/);
  });
});
