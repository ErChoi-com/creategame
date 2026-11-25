import { describe, expect, it } from 'vitest';
import { buyoutCost, buyoutRefusalChance, studioProtectiveness } from '../src/genre/franchise.ts';

// Ownership (part-09 §9, v33–v34): the studio's protectiveness, the buyout price and the refusal chance.
// The constants are the Python engine's (studio_protectiveness, franchise_buyout_cost, the refusal roll).
describe('studio protectiveness', () => {
  it('grows with proven installments, capped at eight', () => {
    expect(studioProtectiveness(2, 50)).toBeCloseTo(18, 5); // 9 × 2, audience at the neutral 50
    expect(studioProtectiveness(8, 50)).toBeCloseTo(72, 5);
    expect(studioProtectiveness(20, 50)).toBeCloseTo(72, 5); // the installment term stops at 8
  });

  it('grows with audience love above 50, and never goes negative below it', () => {
    expect(studioProtectiveness(0, 60)).toBeCloseTo(7, 5); // 0.7 × 10
    expect(studioProtectiveness(0, 20)).toBe(0);
  });

  it('never exceeds 100', () => {
    expect(studioProtectiveness(8, 150)).toBe(100);
  });
});

describe('buyout price', () => {
  it('is 2.5 times the trailing gross with no protectiveness premium', () => {
    expect(buyoutCost(10, 0)).toBeCloseTo(25, 5);
  });

  it('adds up to half again at full protectiveness', () => {
    expect(buyoutCost(10, 100)).toBeCloseTo(37.5, 5);
  });

  it('is free when there is no earning record yet', () => {
    expect(buyoutCost(0, 80)).toBe(0);
  });
});

describe('buyout refusal', () => {
  it('scales with protectiveness: 0.007 per point', () => {
    expect(buyoutRefusalChance(50)).toBeCloseTo(0.35, 5);
  });

  it('is capped at 0.70, so a sale is never certain to be refused and never certain to pass', () => {
    expect(buyoutRefusalChance(100)).toBeCloseTo(0.7, 5);
    expect(buyoutRefusalChance(100)).toBeLessThan(1);
  });
});
