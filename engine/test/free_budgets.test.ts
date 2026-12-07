/** part-07 §7.3: a film's budget is any amount you name. One rule reads it; no list of sizes. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { checkBudget, MIN_FILM_BUDGET, pitchOdds, townOf } from '../src/game/pitching.ts';
import { featureKind } from '../src/game/playeractions.ts';
import { Purpose, stream } from '../src/core/rng.ts';
import { makesFilms, sizeInterest, sizeStretch, STUDIO_KINDS } from '../src/studio/studios.ts';
import { evaluateDirectorFriction } from '../src/studio/tendencies.ts';

const start = (): Game => Game.create({ seed: 5, background: 'drama_school', ambition: 'voice', size: 'small', warmupYears: 2 });

describe('free budgets', () => {
  // Bug: only five fixed sizes could be named, and each was then moved by a random multiplier.
  it('takes any amount, and charges exactly what you name', () => {
    const g = start();
    g.adminSetPlayer({ cash: 500 });
    g.perform('pitch:self_finance', 37.25);
    const film = g.state.player.bookings.find((b) => b.directing)!.film;
    expect(g.state.films.get('budget', film)).toBeCloseTo(37.25, 3);
    expect(g.state.people.get('cash', g.state.player.id)).toBeCloseTo(500 - 37.25, 2);
  });

  it('refuses what is not an amount, and books $0 as the least a film costs', () => {
    for (const bad of [-1, NaN, Infinity, '5' as unknown as number]) expect(() => checkBudget(bad)).toThrow(/budget/i);
    expect(checkBudget(0)).toBe(MIN_FILM_BUDGET);
    expect(checkBudget(100_000)).toBe(100_000);
    const g = start();
    expect(() => g.perform('pitch')).toThrow(/needs a budget/);
    expect(() => g.perform('small:student', 5)).toThrow(/takes no budget/);
  });

  // No hard walls: the odds only slope down as the sum grows, and stay real numbers at both ends.
  it('makes a bigger film harder to finance, with no step and no ceiling', () => {
    const g = start();
    const town = townOf(g.state), me = g.state.player.id;
    const odds = [0, 0.001, 0.5, 2, 12, 30, 120, 260, 400, 5000].map((b) => pitchOdds(town, me, checkBudget(b)));
    for (const [k, x] of odds.entries()) {
      expect(Number.isFinite(x) && x >= 0 && x <= 1).toBe(true);
      if (k) expect(x).toBeLessThanOrEqual(odds[k - 1]! + 1e-12);
    }
    expect(odds.at(-2)!).toBeGreaterThan(0); // $400M is a long shot, not a shut door
  });

  it('has no jump where a studio kind’s usual range starts or ends', () => {
    for (const kind of STUDIO_KINDS.filter((_, k) => makesFilms(k))) for (const edge of kind.budget) {
      for (const rule of [sizeStretch, sizeInterest]) expect(Math.abs(rule(kind, edge * 1.001) - rule(kind, edge * 0.999))).toBeLessThan(0.01);
    }
  });

  // Bug: how much a studio trusted you moved in steps at fixed sizes.
  it('moves a studio’s trust smoothly with the sum', () => {
    const at = (b: number) => evaluateDirectorFriction(-40, 0.5, b, 20, 40);
    for (const edge of [1, 5.5, 26, 90]) expect(JSON.stringify(at(edge * 1.0001))).toBe(JSON.stringify(at(edge * 0.9999)));
  });

  // A pitched feature must not turn into a TV season because the studio also makes TV.
  it('never makes your film a TV season', () => {
    const r = stream(1, Purpose.player, 1, 1, 1);
    for (const [kind, info] of STUDIO_KINDS.entries()) {
      if (!makesFilms(kind)) continue; // a media group makes none (companies-plan §2)
      const features = Object.keys(info.mix).filter((k) => k !== 'tv').map((k) => (k === 'sequel' ? 'studio' : k));
      expect(features.length).toBeGreaterThan(0);
      for (let n = 0; n < 300; n++) expect(features).toContain(featureKind(r, kind));
    }
  });
});
