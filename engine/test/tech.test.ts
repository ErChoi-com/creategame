/** Studio tech investment (user 2026-12-10): distribution, production, marketing and merchandising tech — invest or fall behind. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { calculateRightsShare, resolveReception } from '../src/actor/reception.ts';
import { TECH_DECAY, TECH_START, techFactor, techFullCost, techMerchMult, techRightsBonus } from '../src/studio/tech.ts';
import { investTech, playerTechInvestPrice, TECH_TRACKS, techYearStep } from '../src/game/tech.ts';
import { InvestTech } from '../src/game/playeractions.ts';
import { STUDIO_KINDS } from '../src/studio/studios.ts';

const smallGame = (seed: number) => Game.create({ seed, background: 'custom', custom: { age: 22, training: 0, talent: 0, fame: 0, money: 2, connections: 0 }, ambition: 'work', size: 'small', warmupYears: 1 });

/** Set every tech track of a studio in a draft. */
function setTech(d: WorldDraft, studio: number, v: number): void {
  for (const t of TECH_TRACKS) d.studios.set(t, studio, v);
}

describe('tech levels', () => {
  it('effective spend factor follows the budget-scaled curve: near full for a cheap film, far below for a tentpole, 1.0 at full tech', () => {
    // The table in studio/tech.ts techFactor.
    expect(techFactor(0, 5)).toBeCloseTo(0.95, 10);
    expect(techFactor(0, 180)).toBeCloseTo(0.55, 10);
    expect(techFactor(0.5, 180)).toBeCloseTo(0.6625, 10);
    expect(techFactor(0.8, 180)).toBeCloseTo(0.838, 10);
    expect(techFactor(0, 50)).toBeGreaterThan(techFactor(0, 180));
    expect(techFactor(0, 50)).toBeLessThan(techFactor(0, 5));
    for (const b of [1, 5, 50, 180, 400]) {
      expect(techFactor(1, b)).toBe(1);
      expect(techFactor(2, b)).toBe(1);
      expect(techFactor(-1, b)).toBe(techFactor(0, b));
    }
  });

  it('distribution bonus grows with the budget level and caps at +0.10', () => {
    expect(techRightsBonus(0, 180)).toBe(0);
    expect(techRightsBonus(1, 180)).toBeCloseTo(0.10, 10);
    expect(techRightsBonus(1, 10)).toBeCloseTo(0.05, 10);
    expect(techRightsBonus(1, 1)).toBeCloseTo(0.04, 10);
    expect(techRightsBonus(0.5, 180)).toBeCloseTo(0.05, 10);
  });

  it('merch multiplier is 1.0 at zero investment and 1.6 at full', () => {
    expect(techMerchMult(0)).toBe(1);
    expect(techMerchMult(0.5)).toBe(1.3);
    expect(techMerchMult(1)).toBe(1.6);
  });

  it('a full track costs half the kind starting cash', () => {
    expect(techFullCost(20)).toBe(10);
    expect(techFullCost(1500)).toBe(750);
    expect(techFullCost(0)).toBe(0);
  });

  it('new studios open at the state of the art, middling', () => {
    expect(TECH_START).toBe(0.5);
    const w = createWorld(3, SMALL);
    const d = new WorldDraft(w);
    for (let s = 0; s < d.studios.size; s++) {
      for (const t of TECH_TRACKS) expect(d.studios.get(t, s)).toBe(TECH_START);
    }
  });
});

describe('distribution tech at release', () => {
  it('a high-tech studio takes home more than a low-tech twin at the same budget', () => {
    const low = calculateRightsShare(180, 0.62, 2.5, 0, techRightsBonus(0, 180));
    const high = calculateRightsShare(180, 0.62, 2.5, 0, techRightsBonus(1, 180));
    expect(high - low).toBeCloseTo(0.10, 3);
    expect(high).toBeGreaterThan(low);
    // The share stays inside its clamp even with the full bonus.
    expect(high).toBeLessThanOrEqual(0.75);
    expect(calculateRightsShare(180, 0.62, 2.5, 0)).toBe(low);
  });
});

describe('production and marketing tech at release', () => {
  it('a $180M film with $100M marketing at zero tech performs like a $99M film, and full at full tech', () => {
    const z: [number, number, number, number] = [0, 0, 0, 0];
    const base = { script: 60, directorSkill: 60, craft: 60, genre: 'drama', directorPrestige: 50, staleness: 0, starPower: 50, demand: 50 };
    // At zero tech a $180M film performs at 180 × 0.55 = $99M of budget and 55% of its marketing.
    const zero = resolveReception({ ...base, budget: 180, effBudget: 180 * techFactor(0, 180), effMarketingShare: (100 / 180) * techFactor(0, 180) / techFactor(0, 180) }, z, 0.62, 100 / 180);
    const twin = resolveReception({ ...base, budget: 180 * techFactor(0, 180) }, z, 0.62, (100 * techFactor(0, 180)) / (180 * techFactor(0, 180)));
    expect(zero.quality).toBe(twin.quality);
    expect(zero.opening).toBeCloseTo(twin.opening, 10);
    expect(zero.gross).toBeCloseTo(twin.gross, 10);
    expect(zero.marketing).toBeCloseTo(100, 6);
    expect(twin.marketing).toBeCloseTo(100 * techFactor(0, 180), 6);
    const small = resolveReception({ ...base, budget: 99 }, z, 0.62, 55 / 99);
    expect(zero.opening).toBeCloseTo(small.opening, -1);
    expect(zero.gross).toBeCloseTo(small.gross, -1);
    // Same performance, but the zero-tech film paid the full $180M + $100M, so its ROI is far worse.
    expect(zero.roi).toBeLessThan(small.roi);
    // At full tech the same $180M film performs at its actual budget and marketing.
    const full = resolveReception({ ...base, budget: 180, effBudget: 180 * techFactor(1, 180), effMarketingShare: (100 / 180) * techFactor(1, 180) / techFactor(1, 180) }, z, 0.62, 100 / 180);
    expect(full.quality).toBeGreaterThan(zero.quality);
    expect(full.opening).toBeGreaterThan(zero.opening);
    expect(full.gross).toBeGreaterThan(zero.gross);
  });

  it('marketing tech matters when it lags production tech', () => {
    const z: [number, number, number, number] = [0, 0, 0, 0];
    const base = { script: 60, directorSkill: 60, craft: 60, genre: 'drama', directorPrestige: 50, staleness: 0, starPower: 50, demand: 50 };
    const even = resolveReception({ ...base, budget: 180, effBudget: 180, effMarketingShare: (100 / 180) * techFactor(1, 180) / techFactor(1, 180) }, z, 0.62, 100 / 180);
    const lagging = resolveReception({ ...base, budget: 180, effBudget: 180, effMarketingShare: (100 / 180) * techFactor(0, 180) / techFactor(1, 180) }, z, 0.62, 100 / 180);
    expect(lagging.opening).toBeLessThan(even.opening);
    expect(lagging.quality).toBe(even.quality);
  });
});

describe('decay and investment', () => {
  it('tech decays without investment and rises with it', () => {
    const w = createWorld(3, SMALL);
    const d = new WorldDraft(w);
    const s = d.studios;
    // A studio with no spare cash: decays only.
    setTech(d, 0, 0.8);
    s.set('cash', 0, 0);
    expect(techYearStep(d, 0, 10, 3)).toBe(0);
    // f32 storage: the stored level is 0.768 to float precision, not to double.
    for (const t of TECH_TRACKS) expect(s.get(t, 0)).toBeCloseTo(0.8 * TECH_DECAY, 6);
    // A studio with spare cash: decays, then reinvests.
    setTech(d, 1, 0.2);
    s.set('cash', 1, 5000);
    const spent = techYearStep(d, 1, 10, 3);
    expect(spent).toBeGreaterThan(0);
    for (const t of TECH_TRACKS) expect(s.get(t, 1)).toBeGreaterThan(0.2 * TECH_DECAY);
    expect(s.get('cash', 1)).toBeCloseTo(5000 - spent, 6);
  });

  it('investTech spreads evenly, caps at full, and never spends past the need', () => {
    const w = createWorld(3, SMALL);
    const d = new WorldDraft(w);
    const s = d.studios;
    const kind = s.get('kind', 0);
    const scale = techFullCost(STUDIO_KINDS[kind]!.startCash);
    setTech(d, 0, 0.5);
    // Half a track's full cost spread over four tracks: +0.125 on each.
    const spent = investTech(d, 0, scale / 2);
    expect(spent).toBeCloseTo(scale / 2, 6);
    for (const t of TECH_TRACKS) expect(s.get(t, 0)).toBeCloseTo(0.625, 6);
    // More than the total need: only the need is spent, and every track is full.
    const spentAll = investTech(d, 0, 1e9);
    expect(spentAll).toBeCloseTo(4 * (1 - 0.625) * scale, 6);
    for (const t of TECH_TRACKS) expect(s.get(t, 0)).toBe(1);
    expect(investTech(d, 0, 100)).toBe(0);
  });
});

describe('player InvestTech action', () => {
  it('is offered for a studio the player owns, spends its cash, and raises all four tracks', () => {
    const g = smallGame(7);
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    const companies = (g.status() as any).companies as { id: number }[];
    const founded = Math.max(...companies.map((c) => c.id));
    const act = g.availableActions().find((a) => a.id === `company:invest-tech:${founded}`);
    expect(act).toBeDefined();
    expect(act!.blocked).toBeFalsy();
    const d = new WorldDraft((g as any).w);
    const cashBefore = d.studios.get('cash', founded);
    const price = playerTechInvestPrice(STUDIO_KINDS[0]!.startCash);
    new InvestTech(founded).apply(d);
    expect(d.studios.get('cash', founded)).toBeCloseTo(cashBefore - price, 6);
    for (const t of TECH_TRACKS) expect(d.studios.get(t, founded)).toBeGreaterThan(TECH_START);
  });

  it('is blocked for a studio the player does not own, and for one that cannot afford it', () => {
    const g = smallGame(7);
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    const companies = (g.status() as any).companies as { id: number }[];
    const founded = Math.max(...companies.map((c) => c.id));
    expect(new InvestTech(0).blocked((g as any).w)).toMatch(/Not your studio/);
    // Two invests drain the founded indie's $20M cash to $0, below the $10M price.
    g.perform(`company:invest-tech:${founded}`);
    g.perform(`company:invest-tech:${founded}`);
    const act = g.availableActions().find((a) => a.id === `company:invest-tech:${founded}`);
    expect(act).toBeDefined();
    expect(act!.blocked).toMatch(/only has/);
    // And applying it directly when broke changes nothing.
    const d = new WorldDraft((g as any).w);
    const before = TECH_TRACKS.map((t) => d.studios.get(t, founded));
    new InvestTech(founded).apply(d);
    expect(TECH_TRACKS.map((t) => d.studios.get(t, founded))).toEqual(before);
    expect(d.studios.get('cash', founded)).toBe(0);
  });
});
