import { describe, expect, it } from 'vitest';
import { askingPrice, familyValue, franchiseValue, PLAYER, transferFranchise } from '../src/game/franchise_sale.ts';
import { Rng } from '../src/core/rng.ts';

// A tiny in-memory world: enough columns to exercise the formula and the one sale path.
function table(init: Record<number, Record<string, number>> = {}) {
  const rows = new Map<number, Record<string, number>>(Object.entries(init).map(([k, v]) => [Number(k), { ...v }]));
  return {
    rows,
    get count() { return Math.max(-1, ...rows.keys()) + 1; },
    get(col: string, k: number) { return rows.get(k)?.[col] ?? 0; },
    set(col: string, k: number, v: number) { (rows.get(k) ?? rows.set(k, {}).get(k)!)[col] = v; },
  };
}

function world(opts: { cash?: number; playerCash?: number; worth?: number; audience?: number; installments?: number; holder?: number } = {}) {
  const franchises = table({ 0: { studio: opts.holder ?? 1, installments: opts.installments ?? 4, audience: opts.audience ?? 75, indisp: 60, lastYear: 2040, worth: opts.worth ?? 20, playerOwned: 0, alive: 1 } });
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
  it('is the worth its holder expects from it (game/series_worth.ts), never below 0', () => {
    expect(franchiseValue(world({ worth: 30 }), 0)).toBe(30);
    expect(franchiseValue(world({ worth: -5 }), 0)).toBe(0);
  });

  it('the holder asks more for a series it holds harder, at most half as much again', () => {
    const young = world({ installments: 1, audience: 50 });
    const prized = world({ installments: 8, audience: 95 });
    expect(askingPrice(young, 0)).toBeCloseTo(familyValue(young, 0) * (1 + 0.5 * 0.09), 5);
    expect(askingPrice(prized, 0)).toBeGreaterThan(askingPrice(young, 0));
    expect(askingPrice(prized, 0)).toBeLessThanOrEqual(familyValue(prized, 0) * 1.5 + 1e-9);
  });
});

describe('the one sale path', () => {
  it('a bid below the reservation price is declined and nothing moves', () => {
    const w = world();
    // An offer under the asking price, from a rival with the cash.
    const res = transferFranchise(w, 0, 0, new Rng(1), { playerId: 9, cause: -1 }, askingPrice(w, 0) * 0.9);
    expect(res).toBe('declined');
    expect(w.franchises.get('studio', 0)).toBe(1);
  });

  it('the player can buy with enough cash, and the franchise becomes theirs', () => {
    const w = world({ playerCash: 100000 });
    // Force a sale past the refusal roll by trying until one passes (fixed seeds, deterministic).
    let res = 'refused';
    for (let s = 0; s < 50 && res !== 'sold'; s++) res = transferFranchise(w, 0, PLAYER, new Rng(s), { playerId: 9, cause: -1 });
    expect(res).toBe('sold');
    expect(w.franchises.get('playerOwned', 0)).toBe(1);
    expect(w.people.get("cash", 9)).toBeLessThan(100000);
  });

  it('a rival purchase moves the franchise to the buyer and pays the seller', () => {
    const w = world({ playerCash: 0, installments: 1, audience: 55 });
    w.studios.set('cash', 0, 1e9); // a rich rival meeting the asking price
    let res = 'refused';
    for (let s = 0; s < 80 && res !== 'sold'; s++) res = transferFranchise(w, 0, 0, new Rng(s), { playerId: 9, cause: -1 });
    expect(w.studios.get('cash', 0)).toBeCloseTo(1e9 - askingPrice(w, 0), 3);
    expect(res).toBe('sold');
    expect(w.franchises.get('studio', 0)).toBe(0);
    expect(w.franchises.get('playerOwned', 0)).toBe(0);
    expect(w.studios.get('cash', 1)).toBeGreaterThan(900); // the seller was paid
  });

  it('a buyer who cannot afford the price cannot buy', () => {
    const w = world({ playerCash: 0 });
    expect(transferFranchise(w, 0, PLAYER, new Rng(1), { playerId: 9, cause: -1 })).toBe('cannot_afford');
  });

  it('a studio cannot buy from itself', () => {
    const w = world({ holder: 1 });
    expect(transferFranchise(w, 0, 1, new Rng(1), { playerId: 9, cause: -1 })).toBe('own_studio');
  });

  it('a very protective franchise is still buyable: the player pays the asking price and the owner sells at it', () => {
    const w = world({ playerCash: 1e9, installments: 8, audience: 90 });
    let res = 'refused';
    for (let s = 0; s < 80 && res !== 'sold'; s++) res = transferFranchise(w, 0, PLAYER, new Rng(s), { playerId: 9, cause: -1 });
    expect(res).toBe('sold');
  });
});
