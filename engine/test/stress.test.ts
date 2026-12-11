/** A small fixed-seed walk through whole careers: the rules must hold after every step (see scripts/stress.ts). */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';

function walk(seed: number, steps: number): void {
  const g = Game.create({ seed, background: 'custom', custom: { age: 22, training: 3, talent: 3, fame: 2, money: 1, connections: 1 }, ambition: 'work', size: 'small', warmupYears: 1 });
  let k = seed;
  const pick = (n: number) => {
    k = (k * 1103515245 + 12345) & 0x7fffffff;
    return k % n;
  };
  for (let n = 0; n < steps && !g.isOver(); n++) {
    const r = pick(10);
    if (r < 4) {
      const open = g.availableActions().filter((a) => !a.blocked);
      // A film of your own needs a size (bug: the walk once called these with no budget and threw).
      const a = open[pick(open.length)];
      const budget = a?.budget ? 0.5 + pick(40) : undefined;
      // Optioning a source needs one named, like a budget.
      const source = a?.source ? 'novel' : undefined;
      // The size can make it unaffordable: the walk takes only what the game would let you do.
      if (a && !g.preview(a.id, budget, source).blocked) g.perform(a.id, budget, source);
    } else if (r < 8) {
      for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    } else {
      g.advance();
      for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    }
    const s = g.status();
    expect(Number.isFinite(s.cash)).toBe(true);
    for (const v of Object.values(s.meters)) expect(v >= 0 && v <= 100).toBe(true);
    expect(s.spendingThousands >= 60 && s.spendingThousands <= 1000).toBe(true);
    expect(s.agent !== null).toBe(s.team.some((l) => l.startsWith('Agent:')));
  }
}

describe('random walks keep the rules (stress, fixed seeds)', () => {
  for (const seed of [11, 23, 37]) {
    it(`seed ${seed}: 30 steps, no broken rule`, () => walk(seed, 30));
  }
});
