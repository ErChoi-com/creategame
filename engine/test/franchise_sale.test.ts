import { describe, expect, it } from 'vitest';
import { bidFor, franchiseValue, PLAYER, transferFranchise } from '../src/game/franchise_sale.ts';
import { Rng } from '../src/core/rng.ts';
import { studioFit } from '../src/game/series.ts';

/** A world seed where studio 0 does at least (or less than) `over` times as well as studio 1 with genre 0. */
function seedWhere(test: (gain: number) => boolean): number {
  // Two independent studios of kind 3, as in the tiny world below.
  const kinds = { get: (col: string) => (col === 'kind' ? 3 : 0) };
  for (let seed = 1; seed < 500; seed++) if (test(studioFit(seed, kinds, 0, 0, 2030) / studioFit(seed, kinds, 1, 0, 2030))) return seed;
  throw new Error('no such seed');
}

// A tiny in-memory world: enough columns to exercise the formula and the one sale path.
function table(init: Record<number, Record<string, number>> = {}) {
  const rows = new Map<number, Record<string, number>>(Object.entries(init).map(([k, v]) => [Number(k), { ...v }]));
  return {
    rows,
    get(col: string, k: number) { return rows.get(k)?.[col] ?? 0; },
    set(col: string, k: number, v: number) { (rows.get(k) ?? rows.set(k, {}).get(k)!)[col] = v; },
  };
}

function world(opts: { cash?: number; playerCash?: number; trailing?: number; audience?: number; indisp?: number; installments?: number; lastYear?: number; holder?: number } = {}) {
  const franchises = table({ 0: { studio: opts.holder ?? 1, installments: opts.installments ?? 4, audience: opts.audience ?? 75, indisp: opts.indisp ?? 60, lastYear: opts.lastYear ?? 2040, trailing: opts.trailing ?? 20, playerOwned: 0, alive: 1 } });
  const studios = table({ 0: { kind: 3, cash: 500 }, 1: { kind: 3, cash: 900 }, 2: { kind: 0, cash: 5 } });
  const people = table({ 9: { cash: opts.playerCash ?? 1000 } });
  const events: Array<{ kind: string; data: Record<string, unknown> }> = [];
  const w = {
    franchises, studios, people, events,
    emit(kind: string, _actors: number[], data: Record<string, unknown>) { events.push({ kind, data }); return events.length; },
  };
  return w;
}

describe('franchise value (V)', () => {
  it('rises with trailing gross, audience, and the lead’s hold', () => {
    const low = franchiseValue(world({ trailing: 10 }), 0, 2041);
    const high = franchiseValue(world({ trailing: 30 }), 0, 2041);
    expect(high).toBeGreaterThan(low);
    expect(franchiseValue(world({ audience: 90 }), 0, 2041)).toBeGreaterThan(franchiseValue(world({ audience: 40 }), 0, 2041));
    expect(franchiseValue(world({ indisp: 90 }), 0, 2041)).toBeGreaterThan(franchiseValue(world({ indisp: 10 }), 0, 2041));
  });

  it('loses value gradually while idle, and never more than half', () => {
    const fresh = franchiseValue(world({ lastYear: 2040 }), 0, 2040);
    const idle5 = franchiseValue(world({ lastYear: 2040 }), 0, 2045);
    const idle50 = franchiseValue(world({ lastYear: 2040 }), 0, 2090);
    expect(idle5).toBeLessThan(fresh);
    expect(idle50).toBeCloseTo(fresh * 0.5, 5);
  });
});

describe('bids', () => {
  it('the player bids the full value', () => {
    const w = world();
    expect(bidFor(w, 0, 2041, PLAYER)).toBeCloseTo(franchiseValue(w, 0, 2041), 5);
  });

  it('a rival studio bids no more than its own cash', () => {
    const w = world();
    expect(bidFor(w, 0, 2041, 2)).toBeLessThanOrEqual(5); // studio 2 has only 5 in cash
  });

  it('the current holder never bids against itself', () => {
    const w = world({ holder: 1 });
    expect(bidFor(w, 0, 2041, 1)).toBeCloseTo(franchiseValue(w, 0, 2041), 5);
  });
});

describe('the one sale path', () => {
  it('a bid below the reservation price is declined and nothing moves', () => {
    const w = world({ trailing: 0.1 });
    // A world where studio 2 would not run the series clearly better, so it bids nothing (tastes are drawn per
    // world and genre; with sixteen genres, 2026-12-11, seed 0 no longer reads that way).
    let seed = 0;
    while (studioFit(seed, w.studios, 2, 0, 2041) / studioFit(seed, w.studios, 1, 0, 2041) >= 1.1) seed++;
    const res = transferFranchise(w, 0, 2, 2041, new Rng(1), { playerId: 9, cause: -1, seed });
    expect(res).toBe('declined');
    expect(w.franchises.get('studio', 0)).toBe(1);
  });

  it('the player can buy with enough cash, and the franchise becomes theirs', () => {
    const w = world({ playerCash: 100000 });
    // Force a sale past the refusal roll by trying until one passes (fixed seeds, deterministic).
    let res = 'refused';
    for (let s = 0; s < 50 && res !== 'sold'; s++) res = transferFranchise(w, 0, PLAYER, 2041, new Rng(s), { playerId: 9, cause: -1 });
    expect(res).toBe('sold');
    expect(w.franchises.get('playerOwned', 0)).toBe(1);
    expect(w.people.get("cash", 9)).toBeLessThan(100000);
  });

  it('a rival purchase moves the franchise to the buyer and pays the seller', () => {
    const w = world({ playerCash: 0, installments: 1, audience: 55 });
    w.studios.set('cash', 0, 1e9); // a rich rival who would do clearly better with it than the holder
    const seed = seedWhere((gain) => gain >= 1.2);
    let res = 'refused';
    for (let s = 0; s < 80 && res !== 'sold'; s++) res = transferFranchise(w, 0, 0, 2041, new Rng(s), { playerId: 9, cause: -1, seed });
    expect(res).toBe('sold');
    expect(w.franchises.get('studio', 0)).toBe(0);
    expect(w.franchises.get('playerOwned', 0)).toBe(0);
    expect(w.studios.get('cash', 1)).toBeGreaterThan(900); // the seller was paid
  });

  // Bug: any same-sized rival outbid the holder, so thousands of series sold straight back again.
  it('a rival that would do no better bids nothing', () => {
    const w = world();
    expect(bidFor(w, 0, 2041, 0, seedWhere((gain) => gain < 1))).toBe(0);
  });

  it('a buyer who cannot afford the price cannot buy', () => {
    const w = world({ playerCash: 0 });
    expect(transferFranchise(w, 0, PLAYER, 2041, new Rng(1), { playerId: 9, cause: -1 })).toBe('cannot_afford');
  });

  it('a studio cannot buy from itself', () => {
    const w = world({ holder: 1 });
    expect(transferFranchise(w, 0, 1, 2041, new Rng(1), { playerId: 9, cause: -1 })).toBe('own_studio');
  });

  it('a very protective franchise is still buyable: the player pays its value and the owner sells at value', () => {
    const w = world({ playerCash: 1e9, installments: 8, audience: 90 });
    let res = 'refused';
    for (let s = 0; s < 80 && res !== 'sold'; s++) res = transferFranchise(w, 0, PLAYER, 2041, new Rng(s), { playerId: 9, cause: -1 });
    expect(res).toBe('sold');
  });
});
