/**
 * design/part-08-the-studio.md §8.2 and companies-plan §2–§3: the player can start a company,
 * buy one, run it, and sell it. Ownership is the `playerOwned` flag on the studio row.
 */
import { describe, expect, it } from 'vitest';
import { kindOnly } from './helpers.ts';
import { Game } from '../src/game/game.ts';
import { AcquireCompany, AssignParent } from '../src/game/playeractions.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { worldTurn } from '../src/game/yearly.ts';
import { Rng } from '../src/core/rng.ts';
import { STAGE, yearOf } from '../src/game/world.ts';
import { planAcquisitionBorrow } from '../src/game/debt.ts';
import { worldBooks } from '../src/studio/books.ts';
import { studioTendencies } from '../src/studio/tendencies.ts';
import { Company, MediaGroup, Studio } from '../src/game/company.ts';
import {
  bestBuyerForStudio, buyableStudio, companyBidFor, companyStartCost, descendants, foundCompany,
  isPlayerOwned, ownerReluctance, playerControls, playerStudios, reparentStudio, saleChance, studioValue, transferStudio,
} from '../src/game/company_sale.ts';
import { topOwner } from '../src/studio/companies.ts';
import { PLAYER } from '../src/game/franchise_sale.ts';

// A tiny in-memory world: enough columns to exercise the valuation and the one sale path.
function table(init: Record<number, Record<string, number>> = {}) {
  const rows = new Map<number, Record<string, number>>(Object.entries(init).map(([k, v]) => [Number(k), { ...v }]));
  let count = rows.size ? Math.max(...rows.keys()) + 1 : 0;
  return {
    rows,
    get count() { return count; },
    get(col: string, k: number) { return rows.get(k)?.[col] ?? 0; },
    set(col: string, k: number, v: number) { (rows.get(k) ?? rows.set(k, {}).get(k)!)[col] = v; },
    add() { const id = count; count++; rows.set(id, {}); return id; },
  };
}

function world(opts: { playerCash?: number; studioCash?: number; library?: number; trailing?: number } = {}) {
  const franchises = table({ 0: { studio: 1, parent: 0, installments: 4, audience: 75, indisp: 60, lastYear: 2040, trailing: opts.trailing ?? 20, playerOwned: 0, alive: 1 } });
  const studios = table({
    0: { kind: 3, cash: 500, library: 10, playerOwned: 0, owner: 0 },
    1: { kind: 1, cash: opts.studioCash ?? 900, library: opts.library ?? 20, playerOwned: 0, owner: 0 },
    2: { kind: 0, cash: 5, library: 0, playerOwned: 0, owner: 0 },
  });
  const people = table({ 9: { cash: opts.playerCash ?? 100000 } });
  const events: Array<{ kind: string; data: Record<string, unknown> }> = [];
  const w = {
    franchises, studios, people, events,
    emit(kind: string, _actors: number[], data: Record<string, unknown>) { events.push({ kind, data }); return events.length; },
  };
  return w;
}

/** A seed where studio 0 would do clearly better with studio 1's company than studio 1 does. */
function seedWhereGain(): number {
  for (let seed = 1; seed < 500; seed++) {
    const bt = studioTendencies(seed, kindOnly(3), 0);
    const ht = studioTendencies(seed, kindOnly(1), 1);
    const gain = (bt.distributionLeverage * Math.pow(bt.marketingPush, 0.25)) / (ht.distributionLeverage * Math.pow(ht.marketingPush, 0.25));
    if (gain >= 1.2) return seed;
  }
  throw new Error('no such seed');
}

/** A seed where the given studio's bid for studio 1 is a real offer, over $100M. */
function seedWhereBid(w: ReturnType<typeof world>, buyer: number): number {
  for (let seed = 1; seed < 2000; seed++) {
    if (companyBidFor(w, 1, 2041, buyer, seed) > 100) return seed;
  }
  throw new Error('no such seed');
}

describe('the price-scaled sale chance', () => {
  it('is the owner’s usual reluctance at the reservation price, grows above it, and falls with the square below it', () => {
    const reluctance = 0.35;
    expect(saleChance(100, 100, reluctance)).toBeCloseTo(0.65, 5);
    expect(saleChance(200, 100, reluctance)).toBeCloseTo(1 - 0.35 / 4, 5);
    expect(saleChance(1000, 100, reluctance)).toBeGreaterThan(0.99);
    expect(saleChance(50, 100, reluctance)).toBeCloseTo(0.65 * 0.25, 5);
    expect(saleChance(10, 100, reluctance)).toBeCloseTo(0.65 * 0.01, 5);
    expect(saleChance(10, 100, reluctance)).toBeGreaterThan(0);
    expect(saleChance(0, 100, reluctance)).toBe(0);
    expect(saleChance(-5, 100, reluctance)).toBe(0);
  });
});

describe('what a company is worth', () => {
  it('rises with its cash, its library, and the universes it holds', () => {
    const base = studioValue(world(), 1, 2041);
    expect(base).toBeGreaterThan(900);
    expect(studioValue(world({ studioCash: 1000 }), 1, 2041)).toBeGreaterThan(base);
    expect(studioValue(world({ library: 200 }), 1, 2041)).toBeGreaterThan(base);
    expect(studioValue(world({ trailing: 200 }), 1, 2041)).toBeGreaterThan(base);
    expect(studioValue(world({ studioCash: 0, library: 0, trailing: 0 }), 1, 2041)).toBe(0);
  });

  it('the player bids the full value, and a rival bids nothing unless it would clearly do better', () => {
    const w = world();
    expect(companyBidFor(w, 1, 2041, PLAYER)).toBeCloseTo(studioValue(w, 1, 2041), 5);
    expect(companyBidFor(w, 1, 2041, 2, seedWhereGain())).toBeLessThanOrEqual(5); // studio 2 has only $5 in cash
  });
});

describe('the one company sale path', () => {
  it('the player can buy with enough cash, and the studio becomes theirs', () => {
    const w = world();
    let res = 'declined';
    for (let s = 0; s < 50 && res !== 'sold'; s++) res = transferStudio(w, 1, PLAYER, 2041, new Rng(s), { playerId: 9, cause: -1 });
    expect(res).toBe('sold');
    expect(isPlayerOwned(w.studios, 1)).toBe(true);
    expect(w.studios.get('owner', 1)).toBe(0);
    expect(w.people.get('cash', 9)).toBeLessThan(100000);
    expect(w.events.some((e) => e.kind === 'company_sold')).toBe(true);
  });

  it('a buyer who cannot afford the price cannot buy', () => {
    const w = world({ playerCash: 0 });
    expect(transferStudio(w, 1, PLAYER, 2041, new Rng(1), { playerId: 9, cause: -1 })).toBe('cannot_afford');
  });

  it('a studio already owned by the player cannot be bought again', () => {
    const w = world();
    w.studios.set('playerOwned', 1, 1);
    expect(transferStudio(w, 1, PLAYER, 2041, new Rng(1), { playerId: 9, cause: -1 })).toBe('own_studio');
  });

  it('a sale that would put a company under itself is blocked', () => {
    const w = world();
    // Studio 2 is owned by studio 1, so studio 1 buying studio 2 would loop the chain.
    w.studios.set('owner', 2, 1 + 1);
    expect(transferStudio(w, 2, 1, 2041, new Rng(1), { playerId: 9, cause: -1 })).toBe('loop');
  });

  it('a rich rival can buy a player-owned studio, and the player is paid', () => {
    const w = world();
    w.studios.set('playerOwned', 1, 1);
    w.studios.set('cash', 0, 1e9);
    const seed = seedWhereGain();
    expect(bestBuyerForStudio(w, 1, 2041, seed)).not.toBeNull();
    let res = 'declined';
    for (let s = 0; s < 80 && res !== 'sold'; s++) res = transferStudio(w, 1, 0, 2041, new Rng(s), { playerId: 9, cause: -1, seed });
    expect(res).toBe('sold');
    expect(isPlayerOwned(w.studios, 1)).toBe(false);
    expect(w.studios.get('owner', 1)).toBe(0 + 1);
    expect(w.people.get('cash', 9)).toBeGreaterThan(100000);
  });

  // Guards the split of gain from value: pricing the company once must pick the same buyer and bid as asking each buyer in turn.
  it('the best buyer is the highest of every rival’s own bid', () => {
    const w = world();
    w.studios.set('cash', 0, 1e9);
    const seed = seedWhereGain();
    const bids = [0, 2].map((b) => ({ buyer: b, bid: companyBidFor(w, 1, 2041, b, seed) })).filter((x) => x.bid > 0);
    const top = bids.reduce((a, b) => (b.bid > a.bid ? b : a));
    // The fixture spends nothing on films, so the regulator has no market to review: the highest bid wins outright.
    expect(bestBuyerForStudio(w, 1, 2041, seed)).toEqual({ ...top, chance: 0, alternative: false });
  });

  it('a media group is a Company too: forRow returns the right subclass by kind', () => {
    const w = world();
    expect(Company.forRow(w, 1)).toBeInstanceOf(Studio);
    expect(Company.forRow(w, 1).makesFilms).toBe(true);
    w.studios.set('kind', 2, 5);
    const group = Company.forRow(w, 2) as MediaGroup;
    expect(group).toBeInstanceOf(MediaGroup);
    expect(group.makesFilms).toBe(false);
    expect(group.filmsPerYear).toBe(0);
    expect(group.libraryShare(7)).toBe(0);
  });

  it('a media group is buyable, and its price is the whole subtree', () => {
    const w = world();
    // Studio 2 is the group, studio 1 sits under it as its subsidiary.
    w.studios.set('kind', 2, 5);
    w.studios.set('cash', 2, 2000);
    w.studios.set('library', 2, 0);
    w.studios.set('owner', 1, 2 + 1);
    const group = Company.forRow(w, 2) as MediaGroup;
    expect(group).toBeInstanceOf(MediaGroup);
    expect(buyableStudio(w, 2)).toBe(true);
    expect(group.consolidatedCash).toBe(2000 + 900);
    expect(group.consolidatedLibrary).toBe(0 + 20);
    // The price is the group's own value plus its subsidiary's, not the group alone.
    expect(studioValue(w, 2, 2041)).toBeCloseTo(2000 + studioValue(w, 1, 2041), 5);
    // Reluctance reads the subtree too: the group's most prized universe is its subsidiary's.
    expect(ownerReluctance(w, 2)).toBe(ownerReluctance(w, 1));
  });

  it('buying a media group buys its whole subtree, and the chain stays intact', () => {
    const w = world();
    w.studios.set('kind', 2, 5);
    w.studios.set('cash', 2, 2000);
    w.studios.set('library', 2, 0);
    w.studios.set('owner', 1, 2 + 1);
    const price = companyBidFor(w, 2, 2041, PLAYER);
    expect(price).toBeGreaterThan(2000);
    let res = 'declined';
    for (let s = 0; s < 50 && res !== 'sold'; s++) res = transferStudio(w, 2, PLAYER, 2041, new Rng(s), { playerId: 9, cause: -1 });
    expect(res).toBe('sold');
    expect(isPlayerOwned(w.studios, 2)).toBe(true);
    expect(isPlayerOwned(w.studios, 1)).toBe(true);
    expect(w.studios.get('owner', 2)).toBe(0);
    expect(w.studios.get('owner', 1)).toBe(2 + 1);
    expect(w.people.get('cash', 9)).toBeCloseTo(100000 - price, 5);
    const sold = w.events.find((e) => e.kind === 'company_sold');
    expect((sold?.data as { subtree?: number }).subtree).toBe(2);
  });

  it('buying a media group is listed for a rich player in a real game', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100000 });
    const groupBuys = g.availableActions().filter((a) => {
      if (!a.id.startsWith('company:buy:')) return false;
      return (g as unknown as { w: { studios: { get(c: string, s: number): number } } }).w.studios.get('kind', Number(a.id.split(':')[2])) === 5;
    });
    expect(groupBuys.length).toBeGreaterThan(0);
    expect(groupBuys.some((a) => a.blocked === null)).toBe(true);
  });
});

describe('founding a company', () => {
  it('costs the kind’s starting cash, which becomes the studio’s capital', () => {
    expect(companyStartCost(0)).toBe(20); // indie
    expect(companyStartCost(3)).toBe(1500); // blockbuster
    expect(companyStartCost(5)).toBe(150); // media group: an empty company, the prestige price
    const w = world({ playerCash: 100 });
    const s = foundCompany(w, 0, 2041, { playerId: 9, cause: -1 });
    expect(isPlayerOwned(w.studios, s)).toBe(true);
    expect(w.studios.get('kind', s)).toBe(0);
    expect(w.studios.get('cash', s)).toBe(20);
    expect(w.people.get('cash', 9)).toBe(80);
    expect(w.events.some((e) => e.kind === 'company_founded')).toBe(true);
  });

  it('a media group founds as an empty company: $150M, no films, no library, nothing to run yet', () => {
    const w = world({ playerCash: 200 });
    const s = foundCompany(w, 5, 2041, { playerId: 9, cause: -1 });
    expect(isPlayerOwned(w.studios, s)).toBe(true);
    expect(w.studios.get('kind', s)).toBe(5);
    expect(w.studios.get('cash', s)).toBe(150);
    expect(w.studios.get('library', s)).toBe(0);
    expect(w.people.get('cash', 9)).toBe(50);
    expect(w.events.some((e) => e.kind === 'company_founded')).toBe(true);
    const group = Company.forRow(w, s) as MediaGroup;
    expect(group).toBeInstanceOf(MediaGroup);
    expect(group.filmsPerYear).toBe(0);
    expect(group.consolidatedCash).toBe(150);
    expect(group.consolidatedLibrary).toBe(0);
    expect(group.operatingFloor).toBe(0); // no floor, no ceiling: it keeps no reserve
  });

  it('a media group has no operating floor and no ceiling, whatever it holds', () => {
    const w = world();
    w.studios.set('kind', 2, 5);
    w.studios.set('cash', 2, 5000);
    expect(Company.forRow(w, 2).operatingFloor).toBe(0);
    w.studios.set('cash', 2, 150);
    expect(Company.forRow(w, 2).operatingFloor).toBe(0);
    w.studios.set('cash', 2, 0);
    expect(Company.forRow(w, 2).operatingFloor).toBe(0);
    // A studio’s floor is its kind’s starting cash, whatever it holds.
    expect(Company.forRow(w, 1).operatingFloor).toBe(300);
  });

  it('lists in the player’s studios', () => {
    const w = world({ playerCash: 100 });
    expect(playerStudios(w)).toEqual([]);
    foundCompany(w, 0, 2041, { playerId: 9, cause: -1 });
    expect(playerStudios(w)).toHaveLength(1);
  });
});

describe('running a company in a real game', () => {
  it('founding shows in status, and the studio is listed with cash and library', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    expect(g.availableActions().find((a) => a.id === 'company:start:0')?.blocked).toBeNull();
    g.perform('company:start:0');
    const companies = (g.status() as any).companies;
    expect(companies).toHaveLength(1);
    expect(companies[0].kind).toBe('indie house');
    expect(companies[0].cash).toBe(20);
    expect(g.status().cash).toBeCloseTo(80, 5);
    // Listing the sell action must not crash when no studio will pay for it yet.
    expect(() => g.availableActions()).not.toThrow();
    expect(g.availableActions().some((a) => a.id.startsWith('company:sell:'))).toBe(true);
  });

  it('founding is blocked when the player cannot afford it', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    const a = g.availableActions().find((x) => x.id === 'company:start:0');
    expect(a?.blocked).toMatch(/Requires/);
  });

  it('a player-owned studio pays its payout to the player at year end', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    const w0 = (g as any).w;
    const studio = (g.status() as any).companies[0].id as number;
    const pid = w0.player.id as number;
    const before = w0.people.get('cash', pid);
    const d = new WorldDraft(w0);
    d.studios.set('cash', studio, 5000);
    d.studios.set('library', studio, 0);
    worldTurn(d, w0.seed);
    const after = d.seal();
    const yearEvent = after.log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === studio);
    expect(yearEvent?.data.playerPayout).toBeGreaterThan(0);
    expect(after.people.get('cash', pid)).toBeGreaterThan(before);
  });

  // Guards user 2026-12-09: a studio that owed more than it could repay used to start again with nothing, for ever.
  // Now it closes unless its owner pays the gap, and when the owner is you, you are asked.
  const insolventStudio = (playerCash: number) => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    g.adminSetPlayer({ cash: playerCash });
    const w0 = (g as any).w;
    const studio = (g.status() as any).companies[0].id as number;
    const d = new WorldDraft(w0);
    d.studios.set('cash', studio, -100);
    d.studios.set('library', studio, 0);
    worldTurn(d, w0.seed);
    (g as any).w = d.seal();
    return { g, studio, pid: w0.player.id as number };
  };

  it('a studio of yours that cannot repay, when you cannot pay the gap, closes and is no longer yours', () => {
    const { g, studio } = insolventStudio(10);
    const after = (g as any).w;
    expect(after.studios.get('closed', studio)).toBeGreaterThan(0);
    expect(after.studios.get('playerOwned', studio)).toBe(0);
    expect(after.studios.get('cash', studio)).toBe(0);
    expect(g.inbox().some((i) => i.kind === 'studio_rescue')).toBe(false);
    expect(after.log.toArray().some((e: any) => e.kind === 'studio_bankrupt' && e.data.studio === studio)).toBe(true);
  });

  it('a studio of yours that cannot repay asks you; paying the gap keeps it open and yours', () => {
    const { g, studio, pid } = insolventStudio(500);
    const item = g.inbox().find((i) => i.kind === 'studio_rescue');
    expect(item?.defaultOption).toBe(`company:close:${studio}`);
    expect((g as any).w.studios.get('closed', studio)).toBe(0);
    const before = (g as any).w.people.get('cash', pid);
    g.answer(item!.id, `company:rescue:${studio}`);
    const after = (g as any).w;
    expect(after.studios.get('closed', studio)).toBe(0);
    expect(after.studios.get('playerOwned', studio)).toBe(1);
    expect(after.studios.get('cash', studio)).toBeGreaterThanOrEqual(0);
    expect(before - after.people.get('cash', pid)).toBeGreaterThan(0);
    expect(after.log.toArray().some((e: any) => e.kind === 'company_rescued' && e.data.studio === studio)).toBe(true);
  });

  it('letting a studio of yours close closes it: the lenders take it and its series end or sell', () => {
    const { g, studio } = insolventStudio(500);
    const item = g.inbox().find((i) => i.kind === 'studio_rescue');
    g.answer(item!.id, `company:close:${studio}`);
    const after = (g as any).w;
    expect(after.studios.get('closed', studio)).toBeGreaterThan(0);
    expect(after.studios.get('playerOwned', studio)).toBe(0);
    for (let k = 0; k < after.franchises.count; k++) {
      if (after.franchises.get('studio', k) === studio && !after.franchises.get('playerOwned', k)) expect(after.franchises.get('alive', k)).toBe(0);
    }
    // A closed studio makes nothing more: a year on, it has no new film.
    const films = after.films.count;
    g.advance(4);
    const later = (g as any).w;
    for (let f = films; f < later.films.count; f++) expect(later.films.get('studio', f)).not.toBe(studio);
  });

  // Bug (2026-12-11): the studio paid the budget here and again at the release, as every studio film is paid. Now it
  // pays once, at the release, so greenlighting books the film and leaves both purses alone until it comes out.
  it('greenlighting a film at your own studio puts it on the studio’s books, not yours', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    const studio = (g.status() as any).companies[0].id as number;
    const cashBefore = (g.status() as any).cash;
    g.perform(`company:film:${studio}`, 5);
    const companies = (g.status() as any).companies;
    expect(companies[0].cash).toBeCloseTo(20, 5);
    expect((g.status() as any).cash).toBeCloseTo(cashBefore, 5);
    expect(g.projects().length).toBeGreaterThan(0);
  });

  it('bankruptcy loses the company as well as any franchise', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    expect((g.status() as any).companies).toHaveLength(1);
    g.adminSetPlayer({ cash: -100 });
    expect(g.availableActions().some((a) => a.id === 'bankruptcy')).toBe(true);
    g.perform('bankruptcy');
    expect((g.status() as any).companies).toHaveLength(0);
  });
});

describe('a player-owned studio buying another company', () => {
  it('buys with its own cash, and the player’s cash is untouched', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    const seed = seedWhereBid(w, 0);
    const price = companyBidFor(w, 1, 2041, 0, seed);
    expect(price).toBeGreaterThan(100);
    expect(price).toBeLessThanOrEqual(500); // capped at the buyer studio’s cash
    let res = 'declined';
    for (let s = 0; s < 300 && res !== 'sold'; s++) res = transferStudio(w, 1, 0, 2041, new Rng(s), { playerId: 9, cause: -1, seed });
    expect(res).toBe('sold');
    expect(isPlayerOwned(w.studios, 1)).toBe(true);
    expect(w.studios.get('owner', 1)).toBe(0 + 1);
    expect(topOwner(w.studios, 1)).toBe(0);
    expect(playerControls(w, 1)).toBe(true);
    expect(playerControls(w, 2)).toBe(false);
    expect(w.studios.get('cash', 0)).toBeCloseTo(500 - price, 5);
    expect(w.people.get('cash', 9)).toBe(100000);
    expect(w.events.some((e) => e.kind === 'company_sold' && (e.data as any).acquired === 1)).toBe(true);
  });

  it('a buyer studio can only bid what it has in cash', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    const seed = seedWhereBid(w, 0);
    w.studios.set('cash', 0, 5);
    // The bid is capped at the buyer’s cash, so a $5M studio can only offer $5M.
    expect(companyBidFor(w, 1, 2041, 0, seed)).toBe(5);
    expect(transferStudio(w, 1, 0, 2041, new Rng(1), { playerId: 9, cause: -1, seed })).toBe('declined');
    expect(w.studios.get('cash', 0)).toBe(5);
    expect(w.people.get('cash', 9)).toBe(100000);
  });

  it('a zero bid from a studio buyer never sells', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    const seed = seedWhereBid(w, 0);
    w.studios.set('cash', 0, 0);
    expect(companyBidFor(w, 1, 2041, 0, seed)).toBe(0);
    for (let s = 0; s < 20; s++) {
      expect(transferStudio(w, 1, 0, 2041, new Rng(s), { playerId: 9, cause: -1, seed })).toBe('declined');
    }
    expect(isPlayerOwned(w.studios, 1)).toBe(false);
  });

  it('a studio buyer buying its own subsidiary, or its owner, is a loop', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    w.studios.set('playerOwned', 1, 1);
    // Studio 2 sits under studio 1, so studio 1 buying it would loop the chain.
    w.studios.set('owner', 2, 1 + 1);
    expect(transferStudio(w, 2, 1, 2041, new Rng(1), { playerId: 9, cause: -1, seed: 1 })).toBe('loop');
    // And studio 2 buying studio 1, its owner, loops the other way.
    expect(transferStudio(w, 1, 2, 2041, new Rng(1), { playerId: 9, cause: -1, seed: 1 })).toBe('loop');
  });

  it('the chance curve still holds for studio buyers: a small bid almost never sells', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    const seed = seedWhereBid(w, 0);
    const value = studioValue(w, 1, 2041, seed);
    expect(value).toBeGreaterThan(500);
    // With $10M in hand the buyer can only bid $10M against a ~$1,000M value.
    w.studios.set('cash', 0, 10);
    expect(companyBidFor(w, 1, 2041, 0, seed)).toBe(10);
    for (let s = 0; s < 100; s++) {
      expect(transferStudio(w, 1, 0, 2041, new Rng(s), { playerId: 9, cause: -1, seed })).toBe('declined');
    }
  });
});

describe('a player-owned studio borrowing to buy another company', () => {
  // A real small game, seed 7: the player founds a blockbuster machine, which is given
  // a big library (so its credit limit and debt-service cover are large) and $500M cash
  // (so the shortfall to any real target must be borrowed). Returns the first target
  // whose acquisition plan allows borrowing. An indie founder is not used: its
  // distribution leverage is too low for any target's gain to reach 1.1.
  function borrowableGame() {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 3 });
    g.adminSetPlayer({ cash: 2000 });
    g.perform('company:start:3');
    const buyer = ((g.status() as any).companies as Array<{ id: number }>)[0]!.id;
    // The live world's tables are read-only; patch through a draft and seal it.
    const d0 = new WorldDraft((g as any).w);
    const year = yearOf(d0.field('q'));
    d0.studios.set('library', buyer, 5000);
    d0.studios.set('cash', buyer, 500);
    const w0 = d0.seal();
    for (let target = 0; target < w0.studios.count; target++) {
      if (target === buyer || isPlayerOwned(w0.studios, target)) continue;
      const plan = planAcquisitionBorrow(w0, buyer, target, year, w0.seed, worldBooks(w0.seed).interest);
      if (plan.allowed && plan.amount > 0) return { g, w0, buyer, target, year, plan };
    }
    throw new Error('no borrowable target in this world');
  }

  /** Apply the acquire on a fresh draft each time, until the sale goes through. */
  function acquireUntil(w0: any, buyer: number, target: number, wantSold: boolean) {
    for (let s = 0; s < 300; s++) {
      const d = new WorldDraft(w0);
      new AcquireCompany(buyer, target).apply(d, new Rng(s));
      const after = d.seal();
      const sold = after.studios.get('owner', target) === buyer + 1;
      if (sold === wantSold) return after;
    }
    throw new Error(wantSold ? 'no seed sold the studio' : 'no seed declined the sale');
  }

  it('the acquire action is unblocked when borrowing covers the shortfall', () => {
    const { w0, buyer, target } = borrowableGame();
    expect(new AcquireCompany(buyer, target).blocked(w0)).toBeNull();
  });

  it('borrowing for a successful buy leaves debt, and the year charges interest on it', () => {
    const { w0, buyer, target, year, plan } = borrowableGame();
    const sold = acquireUntil(w0, buyer, target, true);
    expect(sold.studios.get('debt', buyer)).toBeCloseTo(plan.amount, 3);
    expect(sold.studios.get('cash', buyer)).toBeCloseTo(0, 1);
    expect(sold.studios.get('acqYear', buyer)).toBe(year);
    const d2 = new WorldDraft(sold);
    worldTurn(d2, w0.seed);
    const after2 = d2.seal();
    expect(after2.studios.get('interestPaid', buyer)).toBeGreaterThan(0);
  });

  it('borrowing for a failed buy is repaid at once: no debt, no interest, cash restored', () => {
    const { w0, buyer, target, plan } = borrowableGame();
    const declined = acquireUntil(w0, buyer, target, false);
    // Debt is an f32 column: repaying the nominal borrowed amount can leave rounding
    // dust (a loan that rounds up in f32) of a few tens of dollars on a $3,000M loan.
    // Exact-0 debt held on main; the branch's changed sale chance moved this path onto
    // a loan amount that leaves dust, so the assertion is toBeCloseTo instead.
    expect(declined.studios.get('debt', buyer)).toBeCloseTo(0, 3);
    expect(declined.studios.get('cash', buyer)).toBeCloseTo(500, 3);
    expect(declined.studios.get('interestPaid', buyer)).toBe(0);
    expect(declined.studios.get('repaidTot', buyer)).toBeCloseTo(plan.amount, 3);
  });

  it('a second acquisition borrow in the same year does not borrow again: it bids cash only', () => {
    const { w0, buyer, target, year } = borrowableGame();
    const d = new WorldDraft(w0);
    d.studios.set('acqYear', buyer, year);
    const w1 = d.seal();
    expect(planAcquisitionBorrow(w1, buyer, target, year, w1.seed, worldBooks(w1.seed).interest).allowed).toBe(false);
    // The action is still available: a studio short on cash bids only the cash it has,
    // and no second loan is taken for it.
    expect(new AcquireCompany(buyer, target).blocked(w1)).toBeNull();
    const d2 = new WorldDraft(w1);
    new AcquireCompany(buyer, target).apply(d2, new Rng(0));
    const after = d2.seal();
    expect(after.studios.get('debt', buyer)).toBe(0);
    expect(after.studios.get('borrowedTot', buyer)).toBe(0);
  });

  it('a bought studio that made money its first year raises the buyer’s learned weight', () => {
    const { w0, buyer, target, year } = borrowableGame();
    const sold = acquireUntil(w0, buyer, target, true);
    expect(sold.studios.get('acqLearn', buyer)).toBe(0);
    const d = new WorldDraft(sold);
    const q = d.field('q');
    // Every film the bought studio released this year makes $10M, and one more released
    // film is moved under it this year, so its first year under new ownership is a win.
    for (let f = 0; f < d.films.count; f++) {
      if (d.films.get('stage', f) === STAGE.released && yearOf(d.films.get('release', f)) === year && d.films.get('studio', f) === target) {
        d.films.set('profit', f, 10);
      }
    }
    let moved = false;
    for (let f = 0; f < d.films.count; f++) {
      if (d.films.get('stage', f) === STAGE.released) {
        d.films.set('studio', f, target);
        d.films.set('release', f, q);
        d.films.set('profit', f, 10);
        moved = true;
        break;
      }
    }
    expect(moved).toBe(true);
    worldTurn(d, w0.seed);
    const after = d.seal();
    expect(after.studios.get('acqLearn', buyer)).toBeCloseTo(0.05, 3);
  });
});

describe('assigning a studio’s parent', () => {
  it('assigning a parent costs no cash and needs no roll', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    w.studios.set('playerOwned', 1, 1);
    expect(reparentStudio(w, 0, 1, 2041, { playerId: 9, cause: -1 })).toBe('moved');
    expect(w.studios.get('owner', 1)).toBe(0 + 1);
    expect(isPlayerOwned(w.studios, 1)).toBe(true);
    expect(topOwner(w.studios, 1)).toBe(0);
    expect(descendants(w, 0)).toEqual([1]);
    expect(w.people.get('cash', 9)).toBe(100000);
    expect(w.studios.get('cash', 0)).toBe(500);
    expect(w.events.some((e) => e.kind === 'company_moved')).toBe(true);
  });

  it('moving a studio under its own subsidiary is a loop, and a studio that is not yours cannot be moved', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    w.studios.set('playerOwned', 1, 1);
    reparentStudio(w, 0, 1, 2041, { playerId: 9, cause: -1 });
    expect(reparentStudio(w, 1, 0, 2041, { playerId: 9, cause: -1 })).toBe('loop');
    expect(reparentStudio(w, 0, 2, 2041, { playerId: 9, cause: -1 })).toBe('not_player_owned');
    expect(reparentStudio(w, 0, 0, 2041, { playerId: 9, cause: -1 })).toBe('own_studio');
  });

  it('checks the owner chain by entity id: a three-studio chain blocks every looping assignment', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    w.studios.set('playerOwned', 1, 1);
    w.studios.set('playerOwned', 2, 1);
    expect(reparentStudio(w, 0, 1, 2041, { playerId: 9, cause: -1 })).toBe('moved');
    expect(reparentStudio(w, 1, 2, 2041, { playerId: 9, cause: -1 })).toBe('moved');
    // The chain is 0 -> 1 -> 2, by id: the top is 0, 0 owns 1 and 2 below it, and 2 is controlled.
    expect(topOwner(w.studios, 2)).toBe(0);
    expect(topOwner(w.studios, 1)).toBe(0);
    expect(descendants(w, 0)).toEqual([1, 2]);
    expect(descendants(w, 1)).toEqual([2]);
    expect(descendants(w, 2)).toEqual([]);
    expect(playerControls(w, 2)).toBe(true);
    // Every direction that would loop is blocked by the id chain, not by any name or kind.
    expect(reparentStudio(w, 2, 0, 2041, { playerId: 9, cause: -1 })).toBe('loop'); // top under its descendant
    expect(reparentStudio(w, 2, 1, 2041, { playerId: 9, cause: -1 })).toBe('loop'); // middle under its descendant
    expect(reparentStudio(w, 1, 0, 2041, { playerId: 9, cause: -1 })).toBe('loop'); // top under its child
    expect(reparentStudio(w, 2, 2, 2041, { playerId: 9, cause: -1 })).toBe('own_studio');
    // But going under an ancestor does not loop: 2 moves from under 1 to directly under 0,
    // shortening the chain, and the tree stays a tree.
    expect(reparentStudio(w, 0, 2, 2041, { playerId: 9, cause: -1 })).toBe('moved');
    expect(topOwner(w.studios, 2)).toBe(0);
    expect(descendants(w, 0)).toEqual([1, 2]);
    expect(descendants(w, 1)).toEqual([]);
  });

  it('assignment never checks kind: studios of different kinds assign freely', () => {
    const w = world();
    // Studio 0 is a blockbuster machine, studio 1 a mid-major, studio 2 an indie: all different kinds.
    w.studios.set('playerOwned', 0, 1);
    w.studios.set('playerOwned', 1, 1);
    expect(reparentStudio(w, 0, 1, 2041, { playerId: 9, cause: -1 })).toBe('moved');
    // Swap the kinds around and the same assignment by id still works.
    w.studios.set('kind', 0, 0);
    w.studios.set('kind', 1, 3);
    w.studios.set('playerOwned', 2, 1);
    expect(reparentStudio(w, 1, 2, 2041, { playerId: 9, cause: -1 })).toBe('moved');
    expect(topOwner(w.studios, 2)).toBe(0);
  });
});

describe('selling a subsidiary pays its parent studio, and the subtree goes with a sale', () => {
  it('the proceeds go to the immediate owner studio, not the player, and the subtree leaves the empire', () => {
    const w = world();
    w.studios.set('playerOwned', 0, 1);
    w.studios.set('cash', 0, 1000);
    w.studios.set('playerOwned', 1, 1);
    w.studios.set('owner', 1, 0 + 1);
    // Studio 2 sits under studio 1, so it leaves with it.
    w.studios.set('playerOwned', 2, 1);
    w.studios.set('owner', 2, 1 + 1);
    const buyer = w.studios.add();
    w.studios.set('kind', buyer, 3);
    w.studios.set('cash', buyer, 1e9);
    const seed = seedWhereBid(w, buyer);
    const price = companyBidFor(w, 1, 2041, buyer, seed);
    expect(price).toBeGreaterThan(100);
    let res = 'declined';
    for (let s = 0; s < 80 && res !== 'sold'; s++) res = transferStudio(w, 1, buyer, 2041, new Rng(s), { playerId: 9, cause: -1, seed });
    expect(res).toBe('sold');
    expect(w.studios.get('cash', 0)).toBeCloseTo(1000 + price, 5);
    expect(w.people.get('cash', 9)).toBe(100000);
    expect(isPlayerOwned(w.studios, 1)).toBe(false);
    expect(w.studios.get('owner', 1)).toBe(buyer + 1);
    expect(isPlayerOwned(w.studios, 2)).toBe(false);
    expect(w.studios.get('owner', 2)).toBe(1 + 1);
  });
});

describe('subsidiaries in a real game', () => {
  it('assigning a parent shows in status, and costs the player nothing', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    g.perform('company:start:0');
    const companies = (g.status() as any).companies as Array<{ id: number; name: string; owner: string | null; ownerId: number | null }>;
    expect(companies).toHaveLength(2);
    expect(companies[0]!.owner).toBeNull();
    // Status lists companies in entity-id order: the first founded is the lower id.
    expect(companies[0]!.id).toBeLessThan(companies[1]!.id);
    const [a, b] = companies;
    g.perform(`company:assign-parent:${b!.id}:${a!.id}`);
    const after = (g.status() as any).companies as Array<{ id: number; name: string; owner: string | null; ownerId: number | null }>;
    expect(after.find((c) => c.id === b!.id)?.owner).toBe(a!.name);
    expect(after.find((c) => c.id === b!.id)?.ownerId).toBe(a!.id);
    expect((g.status() as any).cash).toBeCloseTo(60, 5);
  });

  it('the action list blocks assigning a parent under its own descendant, by id', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    g.perform('company:start:0');
    const companies = (g.status() as any).companies as Array<{ id: number }>;
    const [a, b] = companies;
    g.perform(`company:assign-parent:${b!.id}:${a!.id}`);
    // A is now the parent of B, so assigning A under B would loop the chain by id.
    const looped = g.availableActions().find((x) => x.id === `company:assign-parent:${a!.id}:${b!.id}`);
    expect(looped?.blocked).toMatch(/under itself/);
    // And the reverse is already done, so it is blocked as already assigned.
    const done = g.availableActions().find((x) => x.id === `company:assign-parent:${b!.id}:${a!.id}`);
    expect(done?.blocked).toMatch(/Already under/);
    // Assigning a studio under itself is blocked by id, not by name: the listing never offers
    // a studio as its own parent, and the action itself refuses the id pair directly.
    const self = g.availableActions().find((x) => x.id === `company:assign-parent:${a!.id}:${a!.id}`);
    expect(self).toBeUndefined();
    expect(new AssignParent(a!.id, a!.id).blocked((g as any).w)).toMatch(/own parent/);
  });

  it('a subsidiary pays its parent at year end, and the player gets the parent payout, not the subsidiary’s', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    g.perform('company:start:0');
    const companies = (g.status() as any).companies as Array<{ id: number }>;
    const [a, b] = companies;
    g.perform(`company:assign-parent:${b!.id}:${a!.id}`);
    const w0 = (g as any).w;
    const pid = w0.player.id as number;
    const before = w0.people.get('cash', pid);
    const d = new WorldDraft(w0);
    d.studios.set('cash', b!.id, 5000);
    d.studios.set('library', b!.id, 0);
    worldTurn(d, w0.seed);
    const after = d.seal();
    const subYear = after.log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === b!.id);
    const parentYear = after.log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === a!.id);
    expect((subYear?.data.paidUp as number) ?? 0).toBeGreaterThan(0);
    expect((subYear?.data.playerPayout as number) ?? 0).toBe(0);
    expect((parentYear?.data.playerPayout as number) ?? 0).toBeGreaterThan(0);
    expect((parentYear?.data.received as number) ?? 0).toBeCloseTo((subYear?.data.paidUp as number) ?? 0, 0);
    expect(after.studios.get('cash', a!.id)).toBeGreaterThan(20);
    expect(after.people.get('cash', pid)).toBeGreaterThan(before);
  });

  it('a subsidiary pays up through a media group, and the player gets the group payout', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    g.perform('company:start:0');
    const companies = (g.status() as any).companies as Array<{ id: number }>;
    const [a, b] = companies;
    g.perform(`company:assign-parent:${b!.id}:${a!.id}`);
    const w0 = (g as any).w;
    const pid = w0.player.id as number;
    const before = w0.people.get('cash', pid);
    // Turn the parent into a media group for the test: same row, no films per year.
    // Its subsidiary still makes films, so the chain is group -> studio, as a bought group would be.
    const d = new WorldDraft(w0);
    d.studios.set('kind', a!.id, 5);
    d.studios.set('cash', b!.id, 20000);
    d.studios.set('library', b!.id, 0);
    worldTurn(d, w0.seed);
    const after = d.seal();
    const subYear = after.log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === b!.id);
    const groupYear = after.log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === a!.id);
    expect((subYear?.data.paidUp as number) ?? 0).toBeGreaterThan(0);
    expect((subYear?.data.playerPayout as number) ?? 0).toBe(0);
    expect((groupYear?.data.playerPayout as number) ?? 0).toBeGreaterThan(0);
    expect((groupYear?.data.received as number) ?? 0).toBeCloseTo((subYear?.data.paidUp as number) ?? 0, 0);
    expect(after.people.get('cash', pid)).toBeGreaterThan(before);
  });

  it('founding a media group in a real game: empty, assignable, and it passes a subsidiary’s payout up', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 400 });
    const start = g.availableActions().find((a) => a.id === 'company:start:5');
    expect(start?.blocked).toBeNull();
    g.perform('company:start:5');
    g.perform('company:start:0');
    const companies = (g.status() as any).companies as Array<{ id: number; kind: string; cash: number }>;
    const group = companies.find((c) => c.kind === 'media group')!;
    const indie = companies.find((c) => c.kind === 'indie house')!;
    expect(group.cash).toBe(150);
    g.perform(`company:assign-parent:${indie.id}:${group.id}`);
    const w0 = (g as any).w;
    const pid = w0.player.id as number;
    const before = w0.people.get('cash', pid);
    const d = new WorldDraft(w0);
    d.studios.set('cash', indie.id, 20000);
    d.studios.set('library', indie.id, 0);
    worldTurn(d, w0.seed);
    const after = d.seal();
    const subYear = after.log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === indie.id);
    const groupYear = after.log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === group.id);
    expect((subYear?.data.paidUp as number) ?? 0).toBeGreaterThan(0);
    expect((subYear?.data.playerPayout as number) ?? 0).toBe(0);
    expect((groupYear?.data.playerPayout as number) ?? 0).toBeGreaterThan(0);
    expect(after.people.get('cash', pid)).toBeGreaterThan(before);
  });

  it('an empty founded group pays out in its first year on its own: no overhead, no reserve, no bankruptcy', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 200 });
    g.perform('company:start:5');
    const w0 = (g as any).w;
    const group = (g.status() as any).companies[0].id as number;
    const pid = w0.player.id as number;
    const before = w0.people.get('cash', pid);
    const d = new WorldDraft(w0);
    worldTurn(d, w0.seed);
    const after = d.seal();
    // No operating floor: no overhead at all, and the payout is a share (30-60%) of
    // the $150M it holds, so it keeps $60M to $105M and the player gets the rest.
    expect(after.studios.get('cash', group)).toBeGreaterThan(60);
    expect(after.studios.get('cash', group)).toBeLessThan(105);
    expect(after.studios.get('kind', group)).toBe(5);
    expect(isPlayerOwned(after.studios, group)).toBe(true);
    expect(after.log.toArray().some((e) => e.kind === 'studio_bankrupt' && e.data.studio === group)).toBe(false);
    const groupYear = after.log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === group);
    expect((groupYear?.data.playerPayout as number) ?? 0).toBeGreaterThan(0);
    expect(after.people.get('cash', pid)).toBeGreaterThan(before);
  });

  it('acquire actions are listed for your studios, and a studio that cannot afford one is blocked', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    const mine = (g.status() as any).companies[0].id as number;
    const acquires = g.availableActions().filter((x) => x.id.startsWith(`company:acquire:${mine}:`));
    expect(acquires.length).toBeGreaterThan(0);
    // A fresh indie holds $20M and every real studio is worth far more than that, so any
    // blocked attempt is blocked for cash or for the buyer doing no better with the target.
    const blocked = acquires.filter((x) => x.blocked !== null);
    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked.every((x) => (x.blocked ?? '').includes('studio cash') || (x.blocked ?? '').includes('would not do better'))).toBe(true);
  });
});
