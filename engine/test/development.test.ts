import { describe, expect, it } from 'vitest';
import {
  developmentReadyGap,
  greenlightProbability,
  maxBudgetForStar,
  MOMENTUM_DEATH_FLOOR,
  MOMENTUM_DECAY,
  momentumWords,
  packageStrength,
  requiredRestQuarters,
  restFatigue,
} from '../src/director/development.ts';
import { runYears } from '../src/game/loop.ts';
import { createWorld, SMALL } from '../src/game/population.ts';

describe('development and greenlight (§14.2)', () => {
  it('higher star bankability exponentially unlocks larger budgets', () => {
    const b0 = maxBudgetForStar(0);
    const b50 = maxBudgetForStar(50);
    const b100 = maxBudgetForStar(100);
    expect(b0).toBeCloseTo(3.0, 1);
    expect(b50).toBeGreaterThan(b0);
    expect(b100).toBeGreaterThan(b50);
    expect(b100).toBeGreaterThan(150);
  });

  it('package strength reflects director, script, stars, and heat', () => {
    const weak = packageStrength(20, 20, 30, 0, 40);
    const strong = packageStrength(80, 80, 80, 75, 70);
    expect(strong).toBeGreaterThan(weak);
    expect(weak).toBeGreaterThanOrEqual(0);
    expect(strong).toBeLessThanOrEqual(100);
  });

  it('greenlight odds rise with package strength and momentum, fall with difficulty', () => {
    const pLow = greenlightProbability(40, 0.6, 0.5);
    const pHigh = greenlightProbability(80, 0.4, 0.8);
    expect(pHigh).toBeGreaterThan(pLow);
  });

  it('momentum words reflect the progression towards production or death', () => {
    expect(momentumWords(0.85)).toBe("can't-miss");
    expect(momentumWords(0.65)).toBe('real heat');
    expect(momentumWords(0.45)).toBe('building');
    expect(momentumWords(0.25)).toBe('fading');
    expect(momentumWords(0.15)).toBe('dead');
  });

  it('quarterly momentum decay decays by 0.96 and eventually crosses death floor', () => {
    let m = 0.5;
    let quarters = 0;
    while (m >= MOMENTUM_DEATH_FLOOR && quarters < 50) {
      m *= MOMENTUM_DECAY;
      quarters++;
    }
    expect(m).toBeLessThan(MOMENTUM_DEATH_FLOOR);
    expect(quarters).toBeGreaterThan(10);
    expect(quarters).toBeLessThan(30);
  });

  it('a bigger film needs a more finished draft before the ready path greenlights it', () => {
    // The ready gap is budget-scaled: $20M leaves within 4.8 points of its writer ceiling,
    // $150M within 3.5, $600M within 1 — and never zero, so no film waits for a perfect draft.
    expect(developmentReadyGap(20)).toBeCloseTo(4.8, 9);
    expect(developmentReadyGap(150)).toBeCloseTo(3.5, 9);
    expect(developmentReadyGap(600)).toBe(1);
    expect(developmentReadyGap(0)).toBe(5);
    expect(developmentReadyGap(10000)).toBe(1);
  });

  it('rest owed grows with the last film, about 2 quarters after a $2M indie and 4 after $150M', () => {
    expect(requiredRestQuarters(2)).toBe(2);
    expect(requiredRestQuarters(20)).toBe(3);
    expect(requiredRestQuarters(150)).toBe(4);
    expect(requiredRestQuarters(0.5)).toBe(1);
    expect(requiredRestQuarters(100000)).toBe(6);
  });

  it('rushing back costs quality: 2 points a short quarter, capped at 12, never a block', () => {
    expect(restFatigue(20, 3)).toBe(0);
    expect(restFatigue(20, 2)).toBe(2);
    expect(restFatigue(20, 0)).toBe(6);
    expect(restFatigue(150, 0)).toBe(8);
    expect(restFatigue(100000, 0)).toBe(12);
    expect(restFatigue(100000, 5)).toBe(2);
  });

  it('rest fatigue is graded, not a gate: a long rest always clears it', () => {
    for (const budget of [2, 20, 150, 600]) expect(restFatigue(budget, 6)).toBe(0);
    for (const budget of [2, 20, 150, 600]) expect(restFatigue(budget, 0)).toBeGreaterThan(0);
  });

  it('the ready gap and the rest both stay inside their clamps at the extremes', () => {
    expect(developmentReadyGap(-5)).toBe(5);
    expect(requiredRestQuarters(0.01)).toBe(1);
    expect(restFatigue(0.01, 0)).toBe(2);
  });

  // Warmup guard: during warmup the player id is -1 and directorless films also read -1, so a
  // "the player's film" test must be pid >= 0 && dir === pid. Without it, every directorless slate
  // film that greenlights logs a 'pitched' event and books a player directing job that does not
  // exist (2026-12-10: a ten-year warmup logged 987 of them and pushed the event budget over).
  it('a warmup world logs no pitched events: no player exists to pitch', () => {
    const w = runYears(createWorld(77, SMALL), 5);
    expect(w.log.toArray().filter((e) => e.kind === 'pitched')).toHaveLength(0);
  });
});
