import { describe, expect, it } from 'vitest';
import {
  greenlightProbability,
  maxBudgetForStar,
  MOMENTUM_DEATH_FLOOR,
  MOMENTUM_DECAY,
  momentumWords,
  packageStrength,
  projectDifficulty,
} from '../src/director/development.ts';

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
});
