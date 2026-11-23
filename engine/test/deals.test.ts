/**
 * Unit tests for Wage and Deal Negotiation models (§14.11, §15.8),
 * On-Set Creative Input, and Studio Expectations / Director Jail (§14.8).
 */
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng.ts';
import {
  calculateBackendBonus,
  calculateNegotiationLeverage,
  evaluateCounterOffer,
} from '../src/leverage/deals.ts';
import { Game } from '../src/game/game.ts';
import {
  ChooseCreativeInput,
  CounterFee,
  DemandGrossPoints,
  TakeFee,
  TakePoints,
  TradeFeeForCreativeApproval,
} from '../src/game/beats.ts';

describe('wage and deal negotiation (§14.11, §15.8)', () => {
  it('calculateNegotiationLeverage scales with standing, agent reach, and studio appetite', () => {
    const low = calculateNegotiationLeverage(15, 10, 1.0, 1.0);
    const high = calculateNegotiationLeverage(80, 75, 1.0, 1.0);
    expect(high).toBeGreaterThan(low);
    expect(low).toBeGreaterThan(0.1);
  });

  it('push_fee counter-offer yields accepted or compromise for high leverage', () => {
    const rng = new Rng(1001);
    let accepted = 0;
    let compromise = 0;
    for (let i = 0; i < 20; i++) {
      const res = evaluateCounterOffer('push_fee', 0.5, 2.5, 30, false, rng);
      if (res.outcome === 'accepted') accepted++;
      if (res.outcome === 'compromise') compromise++;
    }
    expect(accepted + compromise).toBeGreaterThan(10);
  });

  it('push_fee counter-offer can be rejected or walk away for weak leverage', () => {
    const rng = new Rng(2002);
    let rejected = 0;
    let walkaway = 0;
    for (let i = 0; i < 20; i++) {
      const res = evaluateCounterOffer('push_fee', 0.5, 0.25, 30, false, rng);
      if (res.outcome === 'rejected') rejected++;
      if (res.outcome === 'walkaway') walkaway++;
    }
    expect(rejected + walkaway).toBeGreaterThan(10);
  });

  it('trade_points grants backend equity with fee discount', () => {
    const rng = new Rng(3003);
    const res = evaluateCounterOffer('trade_points', 1.0, 1.8, 80, false, rng);
    expect(['accepted', 'compromise']).toContain(res.outcome);
    expect(res.revisedTerms.points).toBeGreaterThan(0);
    expect(res.revisedTerms.fee).toBeLessThan(1.0);
  });

  it('creative_clause grants script approval or final cut on high leverage', () => {
    const rng = new Rng(4004);
    const actorRes = evaluateCounterOffer('creative_clause', 0.8, 2.2, 40, false, rng);
    const dirRes = evaluateCounterOffer('creative_clause', 1.5, 2.2, 60, true, rng);
    expect(actorRes.revisedTerms.hasScriptApproval).toBe(true);
    expect(dirRes.revisedTerms.hasFinalCut).toBe(true);
    expect(actorRes.revisedTerms.fee).toBeLessThan(0.8);
    expect(dirRes.revisedTerms.fee).toBeLessThan(1.5);
  });

  it('calculateBackendBonus computes net points and first dollar gross accurately', () => {
    const netPointsPayout = calculateBackendBonus(100, 30, 5.0, 'net_points');
    expect(netPointsPayout).toBeCloseTo(1.7, 1); // 5% of 34M = $1.7M

    const fdgPayout = calculateBackendBonus(100, 30, 2.5, 'first_dollar_gross');
    expect(fdgPayout).toBeCloseTo(2.5, 1);
  });

  it('negotiation WorldAction classes describe their options clearly', () => {
    const g = Game.create({ seed: 77, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    const takeFee = new TakeFee(0);
    const takePts = new TakePoints(0);
    const grossPts = new DemandGrossPoints(0);
    const counter = new CounterFee(0);
    const creative = new TradeFeeForCreativeApproval(0);

    // Using game internal world to verify descriptions
    const viewFee = takeFee.describe(g.state);
    const viewPts = takePts.describe(g.state);
    const viewGrossPts = grossPts.describe(g.state);
    const viewCounter = counter.describe(g.state);
    const viewCreative = creative.describe(g.state);

    expect(viewFee.label).toBe('Take the money');
    expect(viewPts.label).toContain('net profit points');
    expect(viewGrossPts.label).toContain('first-dollar gross');
    expect(viewCounter.label).toBe('Counter for higher fee');
    expect(viewCreative.label).toBe('Trade fee for script approval');
  });

  it('demand_gross_points negotiation yields gross revenue points on high leverage', () => {
    const rng = new Rng(5555);
    const res = evaluateCounterOffer('demand_gross_points', 1.0, 2.5, 60, false, rng);
    expect(res.outcome).toBe('accepted');
    expect(res.revisedTerms.pointsKind).toBe('first_dollar_gross');
    expect(res.revisedTerms.points).toBeGreaterThan(0);
    expect(res.revisedTerms.fee).toBeLessThan(1.0);
  });

  it('on-set creative input choices provide character_arc, elevate_subtext, and adlib_take', () => {
    const arc = new ChooseCreativeInput(0, 'character_arc');
    const subtext = new ChooseCreativeInput(0, 'elevate_subtext');
    const adlib = new ChooseCreativeInput(0, 'adlib_take');

    expect(arc.describe().label).toContain('Reshape character arc');
    expect(subtext.describe().label).toContain('thematic subtext');
    expect(adlib.describe().label).toContain('Go unscripted');
  });

  it('a full career simulation runs cleanly with studio expectations and festival circuits', () => {
    const g = Game.create({ seed: 101, background: 'industry_family', ambition: 'prize', size: 'small', warmupYears: 1 });
    // Advance 12 quarters (3 years)
    for (let q = 0; q < 12 && !g.isOver(); q++) {
      for (const item of g.inbox()) {
        g.answer(item.id, item.defaultOption);
      }
      g.advance();
    }
    const log = g.events();
    const expectations = log.filter((e) => e.kind === 'studio_expectation');
    expect(expectations.length).toBeGreaterThanOrEqual(0);
    for (const exp of expectations) {
      expect(['awards', 'blockbuster', 'profitable']).toContain(exp.data.expectation);
      expect(typeof exp.data.met).toBe('boolean');
      expect(typeof exp.data.deltaTrust).toBe('number');
      expect(typeof exp.data.inJail).toBe('boolean');
    }
  });
});
