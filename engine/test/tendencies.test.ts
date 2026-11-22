import { describe, expect, it } from 'vitest';
import { studioTendencies } from '../src/studio/tendencies.ts';

describe('studio tendencies (§15.5)', () => {
  it('the same seed and studio gives identical tendencies', () => {
    const a = studioTendencies(42, 5, 0);
    const b = studioTendencies(42, 5, 0);
    expect(a).toEqual(b);
    expect(a.genreTaste).toEqual(b.genreTaste);
  });

  it('different studios produce different tendencies', () => {
    const a = studioTendencies(42, 1, 0);
    const b = studioTendencies(42, 2, 0);
    expect(a.riskAppetite !== b.riskAppetite || a.starReliance !== b.starReliance).toBe(true);
    expect(a.genreTaste).not.toEqual(b.genreTaste);
  });

  it('different studio kinds have expected baseline variance', () => {
    const indie = studioTendencies(100, 0, 0); // indie
    const blockbuster = studioTendencies(100, 10, 3); // blockbuster
    // Blockbusters lean more on stars than indies
    expect(blockbuster.starReliance).toBeGreaterThan(indie.starReliance);
    // Indies have higher risk appetite than blockbusters
    expect(indie.riskAppetite).toBeGreaterThan(blockbuster.riskAppetite);
  });

  it('tendencies stay within valid numerical ranges', () => {
    for (let st = 0; st < 20; st++) {
      const t = studioTendencies(999, st, st % 5);
      expect(t.riskAppetite).toBeGreaterThanOrEqual(0.5);
      expect(t.riskAppetite).toBeLessThanOrEqual(1.6);
      expect(t.starReliance).toBeGreaterThanOrEqual(0.4);
      expect(t.starReliance).toBeLessThanOrEqual(1.8);
      expect(t.noteFrequency).toBeGreaterThanOrEqual(0.05);
      expect(t.noteFrequency).toBeLessThanOrEqual(0.6);
      expect(t.noteSeverity).toBeGreaterThanOrEqual(0.5);
      expect(t.noteSeverity).toBeLessThanOrEqual(1.6);
      expect(t.genreTaste.length).toBe(10);
      for (const gt of t.genreTaste) {
        expect(gt).toBeGreaterThanOrEqual(0.3);
        expect(gt).toBeLessThanOrEqual(2.0);
      }
    }
  });
});
