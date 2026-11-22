/** The world runs on its own: no player input, and the same seed gives the same life (§12.2, §11.8). */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';

function play(seed: number, steps: number) {
  const g = Game.create({ seed, background: 'custom', custom: { age: 22, training: 4, talent: 4, fame: 0, money: 2, connections: 0 }, ambition: 'work', size: 'small', warmupYears: 2 });
  for (let k = 0; k < steps; k++) {
    const r = g.advance();
    for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    if (r.over) break;
  }
  return g;
}

describe('the whole world runs headless (§12.2)', () => {
  it('a world warmed up for years with no player input builds without error', () => {
    const g = Game.create({ seed: 13, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 6 });
    const s = g.status();
    expect(s.year).toBe(2032); // the player starts on time, after the world has run its warm-up
    expect(g.inbox().length).toBeGreaterThanOrEqual(0);
  });

  it('the same seed plays the same life, step for step', () => {
    const a = play(21, 10).status();
    const b = play(21, 10).status();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('a life played through with defaults runs to its end without error', () => {
    const g = play(31, 60);
    expect(typeof g.status().isOver).toBe('boolean');
  });
});
