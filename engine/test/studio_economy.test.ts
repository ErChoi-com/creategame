/** design/studio-economy-plan.md and part-08 §8.2: studios decide with money in mind. */
import { describe, expect, it } from 'vitest';
import { budgetReach, slateBudget } from '../src/game/market.ts';
import { relativeHits } from '../src/world/genres.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { DIRECTORS_PER_SLATE_FILM, STUDIO_KINDS } from '../src/studio/studios.ts';
import { ROLE, FLAG } from '../src/game/world.ts';

describe('studio economy', () => {
  // Budgets were drawn with no look at demand, so a tentpole's genre drew no better than a micro film's.
  it('puts more money into a genre in demand, inside the studio range', () => {
    const heat = [70, 50, 30];
    const weights = [3, 2, 1];
    for (const u of [0.05, 0.25, 0.45]) {
      const [hot, even, cold] = [0, 1, 2].map((g) => slateBudget([8, 70], weights, heat, g, u)) as [number, number, number];
      expect(hot).toBeGreaterThan(even);
      expect(even).toBeGreaterThan(cold);
      expect(cold).toBeGreaterThanOrEqual(8);
      expect(hot).toBeLessThanOrEqual(70);
    }
    expect(slateBudget([8, 70], weights, heat, 2, 0)).toBeCloseTo(8);
  });

  // The first version tilted around the plain mean demand while studios mostly pick hot genres, so every budget
  // crept up: median budgets rose about 40%. Demand may move money between genres, never add any.
  it('spends no more over many films, however lopsided demand and taste are', () => {
    const heat = [95, 40, 38, 38, 5];
    const weights = [8, 0.5, 2, 1, 0.1];
    const total = weights.reduce((a, b) => a + b, 0);
    const draws = 4000;
    for (const place of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const line = 8 * (70 / 8) ** place;
      let under = 0;
      weights.forEach((w, g) => {
        let n = 0;
        for (let k = 0; k < draws; k++) if (slateBudget([8, 70], weights, heat, g, (k + 0.5) / draws) <= line) n++;
        under += (w / total) * (n / draws);
      });
      expect(under).toBeCloseTo(place, 2);
    }
  });

  // Bug: a genre's year was scored against a fixed break-even, and the market earns a little over it, so
  // demand for every genre climbed year after year (about 53 to 62), which lifted every film's run again.
  it('moves demand between genres, not up for all of them', () => {
    // Every genre did equally well: none moves, however well that was.
    expect(relativeHits([2.4, 1.2, 0.6], [8, 4, 2])).toEqual([0, 0, 0]);
    const hits = relativeHits([4, 1, -2, 0], [5, 5, 5, 0]);
    expect(hits[0]).toBeGreaterThan(hits[1] as number);
    expect(hits[1]).toBeGreaterThan(hits[2] as number);
    expect((hits[0] as number) + (hits[1] as number) + (hits[2] as number)).toBeCloseTo(0);
    expect(hits[3]).toBe(0);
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
