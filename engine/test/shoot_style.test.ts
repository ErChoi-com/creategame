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

import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { SelectShootStyle } from '../src/game/beats.ts';
import { Purpose, stream } from '../src/core/rng.ts';

describe('choosing a shoot style again replaces it (§14.3)', () => {
  it('asking for the same style repeatedly never stacks its tilt on the set', () => {
    let w = runYears(createWorld(11, SMALL), 1);
    const film = w.live[0]!;
    expect(film).toBeGreaterThanOrEqual(0);
    const before = w.films.get('chaos', film);
    const r = stream(11, Purpose.player, 1, w.q);
    w = new SelectShootStyle(film, 'heavy_coverage').perform(w, r).state;
    const once = w.films.get('chaos', film);
    for (let k = 0; k < 5; k++) w = new SelectShootStyle(film, 'heavy_coverage').perform(w, r).state;
    expect(w.films.get('chaos', film)).toBeCloseTo(once, 5);
    // Switching to another style and back lands where the one choice did.
    w = new SelectShootStyle(film, 'improvisation').perform(w, r).state;
    w = new SelectShootStyle(film, 'heavy_coverage').perform(w, r).state;
    expect(w.films.get('chaos', film)).toBeCloseTo(once, 5);
    expect(once).toBeCloseTo(Math.max(0.05, before + SHOOT_STYLES.heavy_coverage.chaosTilt), 5);
  });
});
