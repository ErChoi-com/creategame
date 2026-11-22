import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { clampSpending, forcedSpendCut, playerNet, SPENDING_MIN, spendingBonus, spendYear } from '../src/life/money.ts';

describe('player spending is a fixed amount (§11.6 analog)', () => {
  it('clamps to the minimum and the maximum', () => {
    expect(clampSpending(0)).toBe(SPENDING_MIN);
    expect(clampSpending(0.2)).toBe(0.2);
    expect(clampSpending(5)).toBe(1);
  });

  it('gives the accepted bonus points, and interpolates between them', () => {
    expect(spendingBonus(0.06)).toBe(0);
    expect(spendingBonus(0.15)).toBe(1);
    expect(spendingBonus(0.3)).toBe(2);
    expect(spendingBonus(0.5)).toBe(2);
    expect(spendingBonus(0.105)).toBeCloseTo(0.5, 10);
  });

  it('keeps the same spend year after year, whatever the income', () => {
    let m = { cash: 1, peak: 0.1, floor: 0.2 };
    m = spendYear(m, 0.5, 0.99);
    expect(m.floor).toBe(0.2);
    m = spendYear(m, 3, 0.99); // a windfall year
    expect(m.floor).toBe(0.2);
    expect(m.cash).toBeCloseTo(1 + playerNet(0.5) - 0.2 + playerNet(3) - 0.2, 10);
  });

  it('halves a broke life’s spend, but never below the minimum', () => {
    expect(forcedSpendCut({ cash: -0.1, peak: 1, floor: 0.2 }).floor).toBe(0.1);
    expect(forcedSpendCut({ cash: -0.1, peak: 1, floor: SPENDING_MIN }).floor).toBe(SPENDING_MIN);
    expect(forcedSpendCut({ cash: 0.5, peak: 1, floor: 0.2 }).floor).toBe(0.2);
  });
});

describe('Game.setSpending', () => {
  const start = (background: 'drama_school' | 'child_star') =>
    Game.create({ seed: 21, background, ambition: 'work', size: 'small', warmupYears: 2 });

  it('a new life starts at the minimum spend', () => {
    expect(start('child_star').status().spendingThousands).toBe(60);
  });

  it('sets the amount in thousands of dollars, and clamps it', () => {
    const g = start('child_star');
    g.setSpending(150);
    expect(g.status().spendingThousands).toBe(150);
    g.setSpending(5000);
    expect(g.status().spendingThousands).toBe(1000);
    g.setSpending(10);
    expect(g.status().spendingThousands).toBe(60);
  });

  it('a life in debt can lower its spend, but cannot raise it', () => {
    const g = start('drama_school'); // this background starts $40K in debt
    expect(g.status().cash).toBeLessThan(0);
    expect(() => g.setSpending(150)).toThrow('You owe money');
    expect(() => g.setSpending(60)).not.toThrow();
  });
});
