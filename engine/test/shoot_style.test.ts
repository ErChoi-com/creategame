import { describe, expect, it } from 'vitest';
import {
  calculateOverage,
  hasEarnedFinalCut,
  resolveEditCut,
  SHOOT_STYLES,
} from '../src/director/shoot_style.ts';

describe('shoot style, overage, and final cut (§14.3, §14.4)', () => {
  it('five shoot styles provide meaningful trade-offs', () => {
    expect(Object.keys(SHOOT_STYLES).length).toBe(5);
    // Lean and fast has negative overage tilt (budget disciplined)
    expect(SHOOT_STYLES.lean_and_fast.overageTilt).toBeLessThan(0);
    // Many takes has high ceiling but high overage and exhausts goodwill
    expect(SHOOT_STYLES.many_takes.perfMod).toBeGreaterThan(0);
    expect(SHOOT_STYLES.many_takes.overageTilt).toBeGreaterThan(0.2);
    expect(SHOOT_STYLES.many_takes.goodwillDelta).toBeLessThan(0);
  });

  it('overage rises with ambition and chaos, drops with efficiency', () => {
    const safe = calculateOverage(20, 0.2, 80);
    const risky = calculateOverage(90, 0.8, 20);
    expect(risky).toBeGreaterThan(safe);
    expect(safe).toBeLessThan(0.25);
    expect(risky).toBeGreaterThan(0.25);
  });

  it('final cut is earned by high standing, consecutive hits, or self-financing', () => {
    expect(hasEarnedFinalCut(40, 0, false)).toBe(false);
    expect(hasEarnedFinalCut(75, 0, false)).toBe(true);
    expect(hasEarnedFinalCut(45, 2, false)).toBe(true);
    expect(hasEarnedFinalCut(30, 0, true)).toBe(true);
  });

  it('edit cut resolution differentiates between final cut and studio cut', () => {
    const dirCut = resolveEditCut(60, 80, true, 1.0);
    expect(dirCut.finalQuality).toBeGreaterThan(60);
    expect(dirCut.directorCredit).toBe('director');

    const disowned = resolveEditCut(60, 40, false, 1.0, true);
    expect(disowned.directorCredit).toBe('Alan Smithee');
    expect(disowned.studioGoodwillDelta).toBeLessThan(0);
    expect(disowned.notorietyGain).toBeGreaterThan(0);
  });
});
