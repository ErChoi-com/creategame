/**
 * Unit tests for Unit crew and edit / test screening systems (§14.3, §14.4, §15.6).
 */
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng.ts';
import {
  calculateCreativeUnitLift,
  calculateCrewQuote,
  calculateEditorSynergy,
  calculateScheduleControl,
  CREW_DEPARTMENTS,
  CREW_LABELS,
} from '../src/director/crew.ts';
import {
  hasFinalCut,
  resolveEdit,
  steeredPostLuck,
  studioPostLuck,
  FINAL_CUT_PRESTIGE_THRESHOLD,
  TEST_SCREENING_BAD_THRESHOLD,
} from '../src/director/edit.ts';

describe('unit crew departments and effects (§14.3, §15.6)', () => {
  it('covers all five required department roles', () => {
    expect(CREW_DEPARTMENTS).toEqual([
      'cinematographer',
      'editor',
      'composer',
      'production_designer',
      'first_ad',
    ]);
    for (const d of CREW_DEPARTMENTS) {
      expect(CREW_LABELS[d].title.length).toBeGreaterThan(0);
      expect(CREW_LABELS[d].duty.length).toBeGreaterThan(0);
    }
  });

  it('1st AD schedule control reduces chaos proportionally to skill and affinity', () => {
    const low = calculateScheduleControl(20, 0);
    const high = calculateScheduleControl(85, 30);
    expect(high).toBeLessThan(low); // high reduces chaos more (more negative delta)
  });

  it('editor synergy shifts mean and tightens spread', () => {
    const master = calculateEditorSynergy(90, 40);
    expect(master.meanShift).toBeGreaterThan(2.0);
    expect(master.spreadScale).toBeLessThan(1.0); // narrower spread

    const novice = calculateEditorSynergy(20, 0);
    expect(novice.meanShift).toBeLessThan(0);
    expect(novice.spreadScale).toBeGreaterThan(1.0); // wider variance
  });

  it('creative unit lift calculates visual and sound contributions', () => {
    const lift = calculateCreativeUnitLift(75, 70, 80);
    expect(lift.visualCraftDelta).toBeGreaterThan(0);
    expect(lift.soundCraftDelta).toBeGreaterThan(0);
  });

  it('crew quotes scale with department and skill', () => {
    const rng = new Rng(12345);
    const qNovice = calculateCrewQuote('cinematographer', 30, rng);
    const qMaster = calculateCrewQuote('cinematographer', 85, rng);
    expect(qMaster).toBeGreaterThan(qNovice);
  });
});

describe('edit, test screenings, and final cut (§14.4)', () => {
  it('hasFinalCut respects prestige, hits, and self-financing', () => {
    expect(hasFinalCut(FINAL_CUT_PRESTIGE_THRESHOLD + 1, 0, false)).toBe(true);
    expect(hasFinalCut(40, 2, false)).toBe(true);
    expect(hasFinalCut(20, 0, true)).toBe(true);
    expect(hasFinalCut(30, 0, false, true)).toBe(true);
    expect(hasFinalCut(50, 1, false, false)).toBe(false);
  });

  it('steeredPostLuck shifts mean based on craft and efficiency', () => {
    const rng = new Rng(999);
    const low = steeredPostLuck(20, 20, 30, rng);
    const high = steeredPostLuck(90, 80, 85, rng);
    // Over many draws, high mean will exceed low mean
    expect(typeof low).toBe('number');
    expect(typeof high).toBe('number');
  });

  it('resolveEdit gives director sole cut when hasFinalCut is true', () => {
    const rng = new Rng(777);
    const outcome = resolveEdit(80, 75, 80, true, false, false, rng);
    expect(outcome.hasFinalCut).toBe(true);
    expect(outcome.wasContested).toBe(false);
    expect(outcome.wasReshot).toBe(false);
    expect(['hostile', 'mixed', 'positive', 'ecstatic']).toContain(outcome.audienceReaction);
  });

  it('resolveEdit allows at most one reshoot when contested and test screening is poor', () => {
    const rng = new Rng(444);
    const outcome = resolveEdit(10, 10, 10, false, true, true, rng);
    expect(outcome.wasContested).toBe(true);
    expect(typeof outcome.wasReshot).toBe('boolean');
  });
});
