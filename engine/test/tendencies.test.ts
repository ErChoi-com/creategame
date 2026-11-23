import { describe, expect, it } from 'vitest';
import { calculateStudioFavorability, evaluateDirectorFriction, studioTendencies } from '../src/studio/tendencies.ts';
import { projectDifficulty } from '../src/director/development.ts';
import { calculateMarketingShare, calculateRightsShare } from '../src/actor/reception.ts';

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
    // Blockbusters push marketing and command distribution leverage more than indies
    expect(blockbuster.marketingPush).toBeGreaterThan(indie.marketingPush);
    expect(blockbuster.distributionLeverage).toBeGreaterThan(indie.distributionLeverage);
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
      expect(t.marketingPush).toBeGreaterThanOrEqual(0.65);
      expect(t.marketingPush).toBeLessThanOrEqual(1.45);
      expect(t.distributionLeverage).toBeGreaterThanOrEqual(0.48);
      expect(t.distributionLeverage).toBeLessThanOrEqual(0.72);
      expect(t.genreTaste.length).toBe(10);
      for (const gt of t.genreTaste) {
        expect(gt).toBeGreaterThanOrEqual(0.3);
        expect(gt).toBeLessThanOrEqual(2.0);
      }
    }
  });

  it('marketing and studio take are derived organically from tendencies and run dynamics', () => {
    // 1. Marketing spend scales with marketingPush
    const highMkt = calculateMarketingShare(20, 1.35, 0);
    const lowMkt = calculateMarketingShare(20, 0.80, 0);
    expect(highMkt).toBeGreaterThan(lowMkt);

    // 2. Budget scale creates promotional floors on micro budgets and ceilings on tentpoles
    const indieMktShare = calculateMarketingShare(1.5, 1.0, 0);
    const tentpoleMktShare = calculateMarketingShare(150, 1.0, 0);
    expect(indieMktShare).toBeGreaterThan(tentpoleMktShare);

    // 3. Studio take reflects theatrical run dynamics: front-loaded runs yield higher rental splits
    const frontLoadedSplit = calculateRightsShare(20, 0.62, 1.5, 0); // legs = 1.5
    const leggySplit = calculateRightsShare(20, 0.62, 4.5, 0); // legs = 4.5
    expect(frontLoadedSplit).toBeGreaterThan(leggySplit);

    // 4. Studio leverage commands higher baseline split
    const majorTake = calculateRightsShare(50, 0.68, 2.5, 0);
    const indieTake = calculateRightsShare(50, 0.52, 2.5, 0);
    expect(majorTake).toBeGreaterThan(indieTake);
  });

  it('studio favorability scales marketing spend up or down based on excitement vs dumping', () => {
    // 1. High favorability: favourite genre (1.4), great test screening (75), high trust (+20), stars attached
    const enthusiastic = calculateStudioFavorability({
      genreTaste: 1.4,
      previewQuality: 75,
      starPower: 70,
      starReliance: 1.3,
      directorTrust: 20,
      isDisowned: false,
    });
    expect(enthusiastic).toBeGreaterThan(1.25);

    // 2. Low favorability / dump: disfavoured genre (0.7), poor preview (38), director in doghouse (-20)
    const cold = calculateStudioFavorability({
      genreTaste: 0.7,
      previewQuality: 38,
      starPower: 20,
      starReliance: 1.3,
      directorTrust: -20,
      isDisowned: false,
    });
    expect(cold).toBeLessThan(0.85);

    // 3. Disowned cut gets dumped with minimum contractual marketing
    const disowned = calculateStudioFavorability({
      genreTaste: 1.0,
      previewQuality: 40,
      starPower: 30,
      starReliance: 1.0,
      directorTrust: -25,
      isDisowned: true,
    });
    expect(disowned).toBeLessThanOrEqual(0.60);

    // 4. Marketing spend scales with studio favorability
    const enthusiasticMkt = calculateMarketingShare(20, 1.0, 0, enthusiastic);
    const coldMkt = calculateMarketingShare(20, 1.0, 0, cold);
    expect(enthusiasticMkt).toBeGreaterThan(coldMkt);
  });
});

describe('systemic director friction ("hard softness", §14.8)', () => {
  it('director in jail is completely blocked on tentpole budgets without star or prestige', () => {
    // rawTrust = -30, conservative blockbuster studio (riskAppetite = 0.8), budget = $120M
    const f = evaluateDirectorFriction(-30, 0.8, 120, 20, 40, 0);
    expect(f.inDirectorJail).toBe(true);
    expect(f.allowPitch).toBe(false);
    expect(f.effectiveTrust).toBeLessThan(-25);
    expect(f.difficultyPenalty).toBe(25);
  });

  it('director in jail can still pitch indie/micro features under soft resistance', () => {
    // rawTrust = -30, indie studio (riskAppetite = 1.2), budget = $1.5M
    const f = evaluateDirectorFriction(-30, 1.2, 1.5, 20, 40, 0);
    expect(f.inDirectorJail).toBe(true);
    // Softness allows pitching micro/indie budgets
    expect(f.allowPitch).toBe(true);
    expect(f.effectiveTrust).toBeGreaterThan(-25);
    // Coldness imposes harsh terms
    expect(f.feeMultiplier).toBeLessThan(1.0);
    expect(f.feeMultiplier).toBeGreaterThanOrEqual(0.4);
    expect(f.maxPoints).toBeLessThan(8.0);
    expect(f.finalCutAllowed).toBe(false);
    expect(f.noteMultiplier).toBeGreaterThan(1.0);
  });

  it('star packaging shield forces reluctant studios to the table', () => {
    // rawTrust = -30 on $120M tentpole, but with bankable superstar attached (bankability = 85)
    const fNoStar = evaluateDirectorFriction(-30, 0.8, 120, 20, 40, 0);
    const fWithStar = evaluateDirectorFriction(-30, 0.8, 120, 20, 40, 85);
    expect(fNoStar.allowPitch).toBe(false);
    expect(fWithStar.allowPitch).toBe(true);
    expect(fWithStar.effectiveTrust).toBeGreaterThan(fNoStar.effectiveTrust);
  });

  it('prestige auteur shield softens studio resistance', () => {
    // rawTrust = -30, but high prestige (90) and craft (85) on a mid-budget ($20M)
    const f = evaluateDirectorFriction(-30, 1.0, 20, 90, 85, 0);
    expect(f.allowPitch).toBe(true);
    expect(f.effectiveTrust).toBeGreaterThan(-20);
  });

  it('directors with high trust receive full terms and final cut', () => {
    const f = evaluateDirectorFriction(25, 1.0, 25, 60, 65, 0);
    expect(f.inDirectorJail).toBe(false);
    expect(f.allowPitch).toBe(true);
    expect(f.feeMultiplier).toBe(1.0);
    expect(f.maxPoints).toBe(8.0);
    expect(f.finalCutAllowed).toBe(true);
    expect(f.difficultyPenalty).toBe(0);
    expect(f.noteMultiplier).toBe(1.0);
  });

  it('difficulty penalty scales project difficulty in development', () => {
    const diffNormal = projectDifficulty(30, 50, 1.0, 0);
    const diffPenalized = projectDifficulty(30, 50, 1.0, 25);
    expect(diffPenalized).toBeCloseTo(diffNormal + 0.25, 2);
  });
});
