/**
 * companies-plan §4.3 and §4.6 (game/buyouts.ts): money a company does not need goes looking for work.
 * Bug guarded: groups banked every payout for ever ($1.8B to $43B a group in 67 years) because nothing spent spare cash.
 */
import { describe, expect, it } from 'vitest';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { healthyBuyouts, newStudioFunder, spareCash } from '../src/game/buyouts.ts';
import { companyStartCost, foundCompany } from '../src/game/company_sale.ts';
import { ownerOf } from '../src/studio/companies.ts';
import { makesFilms, STUDIO_KINDS } from '../src/studio/studios.ts';
import { yearOf } from '../src/game/world.ts';

const w = runYears(createWorld(3, SMALL), 1);
const year = yearOf(w.q);
const groups = Array.from({ length: w.studios.count }, (_, i) => i).filter((s) => !makesFilms(w.studios.get('kind', s)) && w.studios.get('closed', s) === 0);

describe('spare cash goes to work', () => {
  it('a group with a war chest buys companies it would run better, and pays for them', () => {
    let bought = 0;
    for (const g of groups) {
      const d = new WorldDraft(w);
      d.studios.set('cash', g, 1e6);
      const owned = (): number => Array.from({ length: d.studios.size }, (_, i) => i).filter((s) => ownerOf(d.studios, s) === g).length;
      const before = owned();
      healthyBuyouts(d, w.seed, year, -1);
      if (owned() > before) {
        bought++;
        expect(d.studios.get('cash', g)).toBeLessThan(1e6);
      }
    }
    expect(bought).toBeGreaterThan(0);
  });

  it('a company with nothing spare buys nothing', () => {
    const d = new WorldDraft(w);
    for (let s = 0; s < d.studios.size; s++) d.studios.set('cash', s, 0);
    const owners = Array.from({ length: d.studios.size }, (_, i) => ownerOf(d.studios, i));
    healthyBuyouts(d, w.seed, year, -1);
    expect(Array.from({ length: d.studios.size }, (_, i) => ownerOf(d.studios, i))).toEqual(owners);
  });

  it('a new studio is paid for by the richest group that can, and owned by it; with none, by outside money', () => {
    const d = new WorldDraft(w);
    const g = groups[0]!;
    d.studios.set('cash', g, 1e5);
    const funder = newStudioFunder(d, w.seed, 1);
    expect(funder).toBe(g);
    const cash = d.studios.get('cash', g);
    const s = foundCompany(d, 1, year, { playerId: -1, cause: -1, seed: w.seed, funder });
    expect(ownerOf(d.studios, s)).toBe(g);
    expect(d.studios.get('cash', g)).toBeCloseTo(cash - companyStartCost(1), 3);
    for (const x of groups) d.studios.set('cash', x, 0);
    expect(newStudioFunder(d, w.seed, 1)).toBe(-1);
    expect(spareCash(d, w.seed, g)).toBeLessThanOrEqual(0);
  });
});

// Guards the dead end found 2026-12-11: new money read only a kind's own open studios' profit, so a kind that had
// closed every studio earned nothing and never came back (blockbuster studios gone for good in 4 of 6 trend worlds).
// Now it reads what that kind's films made, whoever made them.
describe('a kind of studio that has closed every one can come back (yearly.ts, companies-plan §4.6)', () => {
  it('blockbuster studios reopen when the films they make earn money elsewhere', () => {
    const BB = STUDIO_KINDS.findIndex((k) => k.key === 'blockbuster');
    let reopened = 0;
    for (const seed of [3, 5, 8]) {
      const start = new WorldDraft(runYears(createWorld(seed, SMALL), 1));
      for (let i = 0; i < start.studios.size; i++) if (start.studios.get('kind', i) === BB) start.studios.set('closed', i, 1);
      const w = runYears(start.seal(), 4);
      for (let i = 0; i < w.studios.count; i++) if (w.studios.get('kind', i) === BB && w.studios.get('closed', i) === 0) reopened++;
    }
    expect(reopened).toBeGreaterThan(0);
  });
});
