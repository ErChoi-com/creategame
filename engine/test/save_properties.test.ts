/**
 * Property tests on whole games (game/save.ts, game/game.ts; world-sim-plan §6 "same seed, same game"): a save
 * read back saves the same, and the same choices on the same seed build the same world. A case is a small world,
 * about half a second each, so these run on a few seeds rather than the default 200.
 */
import { describe, it } from 'vitest';
import type { Rng } from '../src/core/rng.ts';
import { Game } from '../src/game/game.ts';
import { deterministic, roundTrip } from './properties.ts';

const SEEDS = { seeds: [0, 1, 2, 3, 4, 5], minCases: 6 };
type Start = Parameters<typeof Game.create>[0];

/** A small world's start: any preset background ('custom' needs its points spent), any ambition, 1-2 warm-up years. */
function start(r: Rng): Start {
  const o = Game.options();
  return {
    seed: r.int(1, 2 ** 31 - 1), size: 'small', warmupYears: r.int(1, 2),
    background: r.pick(o.backgrounds.filter((b) => b.key !== 'custom')).key as Start['background'],
    ambition: r.pick(o.ambitions).key,
  };
}

const text = (g: Game) => JSON.stringify(g.save());

describe('whole games', () => {
  it('save -> load -> save gives the same save, at the start and a few quarters in', () => {
    roundTrip((g: Game) => text(g), (s: string) => Game.load(JSON.parse(s)), (r) => {
      const g = Game.create(start(r));
      g.advance(r.int(0, 4));
      return g;
    }, { ...SEEDS, eq: (back, g) => text(back) === text(g) });
  });

  it('the same start builds the same world', () => {
    deterministic((s: Start) => text(Game.create(s)), start, SEEDS);
  });
});
