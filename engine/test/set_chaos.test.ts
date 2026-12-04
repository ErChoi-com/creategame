// part-07 §7.6, part-04 §4.7: a set's chaos and the cast's chemistry come from causes, not a coin flip.
import { describe, expect, it } from 'vitest';
import { GENRES } from '../src/actor/persona.ts';
import { genreTrait, SETBACK_RISK } from '../src/genre/traits.ts';
import { chemistry, setbackChance, setbackSeverity, setChaos, startingChaos } from '../src/director/shoot_style.ts';
import { sizePressure } from '../src/studio/studios.ts';

describe('chaos comes from money and people', () => {
  it('a film at the edge of its studio starts hotter than one at the bottom', () => {
    // Bug: newFilm drew chaos uniformly at random, so a calm indie and a runaway tentpole looked alike.
    const sizes = { budget: [10, 100] as [number, number] };
    expect(sizePressure(sizes, 10)).toBe(0);
    expect(sizePressure(sizes, 100)).toBeCloseTo(1);
    expect(sizePressure(sizes, 1e6)).toBe(2);
    expect(startingChaos(sizePressure(sizes, 200), 0)).toBeGreaterThan(startingChaos(sizePressure(sizes, 15), 0));
  });

  it('a weak hand and old feuds make a set worse; a strong hand calms it', () => {
    expect(setChaos(15, 1, 0.3)).toBeGreaterThan(0);
    expect(setChaos(-15, 0, 0)).toBeLessThan(0);
    expect(setChaos(0, 0, 0)).toBe(0);
  });

  it('strangers read 50 and friends read higher', () => {
    // Bug: chemistry was 50 plus wide noise, whoever was on set.
    expect(chemistry(0, 0)).toBe(50);
    expect(chemistry(60, 0)).toBeGreaterThan(60);
    expect(chemistry(-60, 0)).toBeLessThan(40);
  });
});

describe('setbacks come from the set', () => {
  it('a chaotic set loses more days, on a curve, and a genre adds its own drawn risk', () => {
    expect(setbackChance(0.7, 0)).toBeGreaterThan(setbackChance(0.2, 0));
    expect(setbackChance(0.5, 0) - setbackChance(0.4, 0)).toBeGreaterThan(setbackChance(0.2, 0) - setbackChance(0.1, 0));
    expect(setbackChance(0.3, 0.08)).toBeGreaterThan(setbackChance(0.3, 0));
  });

  it('a genre trait is a range: each world draws its own value inside it, and the same world always reads the same', () => {
    // Bug: action and sci-fi carried one fixed setback number in every world (user, 2026-12-03).
    const action = GENRES.indexOf('action');
    const draws = [1, 2, 3, 4, 5, 6].map((seed) => genreTrait(seed, 'setbackRisk', action));
    for (const x of draws) { expect(x).toBeGreaterThanOrEqual(SETBACK_RISK.action[0]); expect(x).toBeLessThanOrEqual(SETBACK_RISK.action[1]); }
    expect(new Set(draws).size).toBeGreaterThan(1);
    expect(genreTrait(3, 'setbackRisk', action)).toBe(draws[2]);
  });

  it('only a set past 0.5 chaos can lose a whole quarter', () => {
    expect(setbackSeverity(1, 0.5)).toBeLessThanOrEqual(1);
    expect(setbackSeverity(0.95, 0.8)).toBeGreaterThan(1);
  });
});

