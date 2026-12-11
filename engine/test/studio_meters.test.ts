/** interactions-plan §3a: studios carry Prestige and Notoriety, and a falling-out on a set can leak. */
import { beforeAll, describe, expect, it } from 'vitest';
import { roleFeatures, type RoleFacts } from '../src/actor/ambition.ts';
import { hasClash } from '../src/contacts/edges.ts';
import { runYears } from '../src/game/loop.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import type { World } from '../src/game/world.ts';

const part: RoleFacts = { scriptRead: 60, directorSkill: 55, directorPrestige: 40, fee: 1, quote: 1, budget: 30, franchise: false, series: false, billing: 1 };

describe('studio standing', () => {
  it('a respected house draws prize-seekers, a troubled one costs those who want steady work', () => {
    const plain = roleFeatures(part);
    const respected = roleFeatures({ ...part, studioPrestige: 8 });
    const troubled = roleFeatures({ ...part, studioNotoriety: 30 });
    expect(respected[1]).toBeGreaterThan(plain[1]);
    expect(troubled[0]).toBeLessThan(plain[0]);
    expect(troubled[3]).toBeLessThan(plain[3]);
    // Nothing else moves: money and fame read a part the same at any house.
    expect(respected[2]).toBe(plain[2]);
    expect(troubled[4]).toBe(plain[4]);
  });
});

describe('a falling-out that leaks', () => {
  let w: World;
  // Fifty years, not thirty: since the 2026-12-10 adaptations + time package, films spend quarters in
  // development before they shoot, so a 30-year small world holds no feud at all (the clean base held 2);
  // the mechanism is intact — feuds occur (1 at 40 years, 4 at 50) — but the rare on-set event needs a
  // longer window to show up. The reputation test below reads the same world.
  beforeAll(() => { w = runYears(createWorld(9, SMALL), 50); }, 300_000);

  // A clash fades like any memory (contacts/edges.ts keepScore), so only recent feuds must still show.
  it('happens in a world left to run, and each one is a clash', () => {
    const feuds = w.log.toArray().filter((e) => e.kind === 'feud');
    expect(feuds.length).toBeGreaterThan(0);
    for (const e of feuds.filter((x) => w.q - x.t <= 8)) {
      const [a, b] = e.actors as [number, number];
      expect(hasClash(w.edges, a, b)).toBe(true);
      expect(Number(e.data.press)).toBeGreaterThan(0);
    }
  });

  it('gives studios a reputation from their films, some above and some below a typical film', () => {
    let above = 0, below = 0;
    for (let s = 0; s < w.studios.count; s++) {
      if (w.studios.get('prestige', s) > 1) above++;
      if (w.studios.get('prestige', s) < -1) below++;
    }
    expect(above).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
  });
});
