import { describe, expect, it } from 'vitest';
import { buyoutRefusalChance, comebackOdds, renewalChance, studioProtectiveness } from '../src/genre/franchise.ts';

// Ownership (part-09 §9, v33–v34): the studio's protectiveness, the odds a series comes back and the refusal chance.
// The protectiveness and refusal constants are the Python engine's (studio_protectiveness, the refusal roll).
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

// What a series is worth reads these odds (part-09 §9.12, game/series_worth.ts).
describe('the odds a series comes back', () => {
  it('a show’s one renewal call is a film series’ yearly chance taken over every year it could wait', () => {
    expect(renewalChance(1.3, 1.6, 40)).toBeCloseTo(comebackOdds(1.3, 1.6, 40, 1, 0, 0).chance, 9);
  });

  it('fall the longer a series has waited, and for one that pulls less or earns less', () => {
    const fresh = comebackOdds(1.3, 1.6, 40, 1, 0.06, 1.5).chance;
    expect(comebackOdds(1.3, 1.6, 40, 8, 0.06, 1.5).chance).toBeLessThan(fresh);
    expect(comebackOdds(0.9, 1.6, 40, 1, 0.06, 1.5).chance).toBeLessThan(fresh);
    expect(comebackOdds(1.3, 0.8, 40, 1, 0.06, 1.5).chance).toBeLessThan(fresh);
  });

  it('are worth less today the further off the film is and the more money earns meanwhile', () => {
    const odds = comebackOdds(1.3, 1.6, 40, 1, 0.06, 1.5);
    expect(odds.present).toBeLessThan(odds.chance);
    expect(comebackOdds(1.3, 1.6, 40, 1, 0.09, 1.5).present).toBeLessThan(odds.present);
    expect(comebackOdds(1.3, 1.6, 40, 1, 0.06, 2.5).present).toBeLessThan(odds.present);
    expect(comebackOdds(1.3, 1.6, 40, 1, 0, 0).present).toBeCloseTo(comebackOdds(1.3, 1.6, 40, 1, 0, 0).chance, 9);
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
