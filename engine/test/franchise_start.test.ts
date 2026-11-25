import { describe, expect, it } from 'vitest';
import { franchiseChance } from '../src/genre/franchise.ts';

// Franchise start: any film can start one, budget never matters, and audience, return and IP ownership
// move the chance smoothly (part-09 §9.5: "the edges are fades, not walls").
describe('franchise start chance', () => {
  it('has no jump at the old audience cutoff (59 to 60)', () => {
    expect(Math.abs(franchiseChance(60, 1.3) - franchiseChance(59, 1.3))).toBeLessThan(0.03);
  });

  it('has no jump at the old return cutoff (1.29 to 1.3)', () => {
    expect(Math.abs(franchiseChance(60, 1.3) - franchiseChance(60, 1.29))).toBeLessThan(0.03);
  });

  it('keeps the old threshold value at audience 60 and return 1.3', () => {
    expect(franchiseChance(60, 1.3)).toBeCloseTo(0.15, 2);
  });

  it('a flop almost never starts a franchise', () => {
    expect(franchiseChance(30, 0.5)).toBeLessThan(0.01);
  });

  it('rises with audience and with return, never falls', () => {
    for (let a = 40; a < 90; a += 5) expect(franchiseChance(a + 5, 1.8)).toBeGreaterThanOrEqual(franchiseChance(a, 1.8));
    for (let r = 0.8; r < 3; r += 0.2) expect(franchiseChance(70, r + 0.2)).toBeGreaterThanOrEqual(franchiseChance(70, r));
  });

  it('never exceeds the 0.6 cap, even for a huge hit', () => {
    expect(franchiseChance(100, 6)).toBeLessThanOrEqual(0.6);
  });

  it('takes only audience and return: no budget and no ownership term', () => {
    expect(franchiseChance.length).toBe(2);
  });
});
