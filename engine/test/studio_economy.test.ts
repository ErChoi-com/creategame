/** design/studio-economy-plan.md and part-08 §8.2: studios decide with money in mind. */
import { describe, expect, it } from 'vitest';
import { budgetReach, slateBudget } from '../src/game/market.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { DIRECTORS_PER_SLATE_FILM, STUDIO_KINDS } from '../src/studio/studios.ts';
import { ROLE, FLAG } from '../src/game/world.ts';

describe('studio economy', () => {
  // Budgets were drawn with no look at demand, so a tentpole's genre drew no better than a micro film's.
  it('puts more money into a genre in demand, inside the studio range', () => {
    const heat = [70, 50, 30];
    for (const u of [0.1, 0.5, 0.9]) {
      const [hot, even, cold] = [0, 1, 2].map((g) => slateBudget([8, 70], heat, g, u)) as [number, number, number];
      expect(hot).toBeGreaterThan(even);
      expect(even).toBeGreaterThan(cold);
      expect(cold).toBeGreaterThanOrEqual(8);
      expect(hot).toBeLessThanOrEqual(70);
    }
    expect(slateBudget([8, 70], heat, 0, 0)).toBeCloseTo(8);
    expect(slateBudget([8, 70], heat, 2, 1)).toBeCloseTo(70);
  });

  it('measures a budget from the Micro tier to the Tentpole tier', () => {
    expect(budgetReach(0.4)).toBe(0);
    expect(budgetReach(4)).toBe(0);
    expect(budgetReach(170)).toBe(1);
    expect(budgetReach(260)).toBe(1);
    expect(budgetReach(30)).toBeGreaterThan(budgetReach(12));
  });

  // With about one director per film a year, studios had to take whoever was free. A world saved that way catches up.
  it('brings a town short of directors up to a choice for each planned film', () => {
    const w = createWorld(5, SMALL);
    const short = { ...w, targets: { ...w.targets, directors: 1 } };
    const after = runYears(short, 3);
    let slate = 0;
    for (let s = 0; s < after.studios.count; s++) slate += STUDIO_KINDS[after.studios.get('kind', s)]?.filmsPerYear ?? 0;
    let directors = 0;
    for (let i = 0; i < after.people.count; i++) if ((after.people.get('role', i) & ROLE.director) && (after.people.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) directors++;
    expect(directors).toBeGreaterThanOrEqual(DIRECTORS_PER_SLATE_FILM * slate * 0.9);
  });
});
