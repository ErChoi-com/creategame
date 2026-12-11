/**
 * Accounting checks (studio-economy-plan §5, user 2026-12-09): money that moves between two holders in the world
 * is neither made nor lost. The world's cash is every person's plus every company's; a transfer between them must
 * leave the sum where it was, and money from outside (investors, outside shareholders) must change it by exactly
 * the amount that came in or went out.
 */
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { rescueStudio } from '../src/game/insolvency.ts';
import { foundCompany, transferStudio } from '../src/game/company_sale.ts';
import { yearOf, type World } from '../src/game/world.ts';
import { makesFilms, STUDIO_KINDS } from '../src/studio/studios.ts';
import { isAbove } from '../src/studio/companies.ts';
import { Game } from '../src/game/game.ts';

type CashTable = { get(col: 'cash', i: number): number } & ({ count: number } | { size: number });
const rows = (t: CashTable): number => ('count' in t ? t.count : t.size);
const worldCash = (w: { people: CashTable; studios: CashTable }): number => {
  let sum = 0;
  for (let i = 0; i < rows(w.people); i++) sum += w.people.get('cash', i);
  for (let s = 0; s < rows(w.studios); s++) sum += w.studios.get('cash', s);
  return sum;
};

describe('money audit: transfers inside the world balance', () => {
  const w = runYears(createWorld(3, SMALL), 1);
  const year = yearOf(w.q);
  const studios = Array.from({ length: w.studios.count }, (_, i) => i);
  const filmStudios = studios.filter((s) => makesFilms(w.studios.get('kind', s)));
  const groups = studios.filter((s) => !makesFilms(w.studios.get('kind', s)));

  it('an owner paying to keep its company open moves the money, and the world total stays put', () => {
    const d = new WorldDraft(w);
    const before = worldCash(d);
    rescueStudio(d, filmStudios[0]!, groups[0]!, 25, year);
    expect(worldCash(d.seal())).toBeCloseTo(before, 3);
  });

  it('a company bought by a group: the buyer pays its owner, or outside shareholders when it was independent', () => {
    for (let seed = 0; seed < 40; seed++) {
      const d = new WorldDraft(w);
      // A studio outside the group's own chain: after a year of buyouts (game/buyouts.ts) the group may already own some.
      const target = filmStudios.find((st) => !isAbove(w.studios, groups[0]!, st) && w.studios.get('closed', st) === 0)!;
      const independent = d.studios.get('owner', target) === 0;
      d.studios.set('cash', groups[0]!, 1e6);
      const before = worldCash(d);
      const buyerBefore = d.studios.get('cash', groups[0]!);
      if (transferStudio(d, target, groups[0]!, year, new Rng(seed), { playerId: -1, cause: -1, seed: w.seed }) !== 'sold') continue;
      const price = buyerBefore - d.studios.get('cash', groups[0]!);
      expect(price).toBeGreaterThan(0);
      expect(worldCash(d.seal())).toBeCloseTo(independent ? before - price : before, 3);
      return;
    }
    throw new Error('no sale went through in 40 tries');
  });

  it('a company founded by the player moves their money into it; one founded by investors brings new money in', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    const w0 = (g as any).w as World;
    const indie = STUDIO_KINDS.findIndex((k) => k.key === 'indie');
    const mine = new WorldDraft(w0);
    const before = worldCash(mine);
    foundCompany(mine as any, indie, year, { playerId: w0.player.id, cause: -1 });
    expect(worldCash(mine.seal())).toBeCloseTo(before, 3);
    const outside = new WorldDraft(w0);
    foundCompany(outside as any, indie, year, { playerId: -1, cause: -1 });
    expect(worldCash(outside.seal())).toBeCloseTo(before + STUDIO_KINDS[indie]!.startCash, 3);
  });
});
