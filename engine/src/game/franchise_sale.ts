/**
 * Franchise sales (part-09 §9.12–§9.12a, the 2026-11 ownership pass and the 2026-12-11 pricing pass).
 *
 * `transferFranchise` is the only code that changes who owns a franchise: the player and rival studios
 * alike buy through it. A series is worth the profit its future films are expected to make whoever holds it
 * (game/series_worth.ts); the holder asks that and a premium for how hard it holds it (`askingPrice`). The
 * player pays the asking price; among rivals the one it is worth most to wins and pays what it takes to outbid
 * the next (series_worth.ts bestBid).
 *
 * Ownership is held in two places: `studio` (the studio holding the IP; a rival purchase changes it)
 * and `playerOwned` (1 when the player holds it; a player purchase sets it).
 */
import { clamp } from '../core/util.ts';
import type { Rng } from '../core/rng.ts';
import { buyoutRefusalChance, studioProtectiveness } from '../genre/franchise.ts';
import { addCash } from './cash.ts';
import { familyOf, rootOf } from './series.ts';

/** The buyer id for the player. Studios use their own ids (0 and up). */
export const PLAYER = -1;

/** Read-only table access. A World and a WorldDraft both satisfy it. */
export interface SaleReads {
  franchises: { get(col: string, k: number): number };
  studios: { get(col: string, s: number): number };
  people: { get(col: string, i: number): number };
}

/** Read and write access a sale needs. */
export interface SaleWrites extends SaleReads {
  franchises: SaleReads['franchises'] & { set(col: string, k: number, v: number): void };
  studios: SaleReads['studios'] & { set(col: string, s: number, v: number): void };
  people: SaleReads['people'] & { set(col: string, i: number, v: number): void };
  emit(kind: string, actors: number[], data: Record<string, unknown>, causes: number[]): number;
  /** The player's circle (§12.2), when the writer knows it. */
  near?(person: number): boolean;
}

/** Who the player is, and the event that caused this sale, if any. */
export interface SaleContext {
  readonly playerId: number;
  readonly cause: number;
}

export type SaleResult = 'sold' | 'declined' | 'refused' | 'cannot_afford' | 'own_studio';

/** The series of a universe that still carry any value: a dead one adds nothing to a sale. */
function living(r: SaleReads, k: number): number[] {
  return familyOf(r, k).filter((m) => r.franchises.get('alive', m) !== 0);
}

/** What a series is worth with every series under it: a universe changes hands as one (part-09 §9.6). */
export function familyValue(r: SaleReads, k: number): number {
  return living(r, k).reduce((sum, m) => sum + franchiseValue(r, m), 0);
}

/** How hard the owner holds a universe: as hard as its most prized living series. */
export function familyProtectiveness(r: SaleReads, k: number): number {
  return Math.max(0, ...living(r, k).map((m) => studioProtectiveness(r.franchises.get('installments', m), r.franchises.get('audience', m))));
}

/** What the franchise is worth to whoever holds it: the profit its future films are expected to make them (game/series_worth.ts). */
export function franchiseValue(r: SaleReads, k: number): number {
  return Math.max(0, r.franchises.get('worth', k));
}

/**
 * What the holder asks for a universe (part-09 §9.12, v34): its worth to them, and more the harder they hold it. A
 * proven, loved series is a studio's identity as well as its income, so its owner wants up to half as much again.
 */
export function askingPrice(r: SaleReads, k: number): number {
  return familyValue(r, k) * (1 + 0.5 * clamp(familyProtectiveness(r, k), 0, 100) / 100);
}

/** The one write of the year a series last had a release. */
export function setLastYear(d: { readonly franchises: { set(col: 'lastYear', k: number, year: number): void } }, k: number, year: number): void {
  d.franchises.set('lastYear', k, year);
}

/**
 * The one place ownership changes. The offer (by default the asking price: what the player pays) must meet
 * the owner's asking price and the buyer must have the cash. Then the refusal roll is drawn once: a refusal costs
 * only the attempt.
 */
export function transferFranchise(d: SaleWrites, series: number, buyer: number, r: Rng, ctx: SaleContext, offer?: number): SaleResult {
  // A bid for any series of a universe is a bid for the whole of it, made at its head (§9.6).
  const k = rootOf(d, series);
  const seller = d.franchises.get('studio', k);
  const isPlayer = buyer === PLAYER; // only the sentinel means the player; a studio id can equal a person id
  if (!isPlayer && buyer === seller) return 'own_studio';

  const ask = askingPrice(d, k);
  const protectiveness = familyProtectiveness(d, k);
  const price = offer ?? ask;
  const cause = ctx.cause >= 0 ? [ctx.cause] : [];
  const buyerCash = isPlayer ? d.people.get('cash', ctx.playerId) : d.studios.get('cash', buyer);
  /** The buyer as the log names it: the player's person id, else a studio id. */
  const bidder = isPlayer ? ctx.playerId : buyer;

  if (buyerCash < price) return 'cannot_afford';
  if (price < ask) { // the owner will not sell below what it asks
    // A bid turned down between two studios changes nothing: it is news only near you, like any off-screen turn (§12.2).
    if (isPlayer || !d.near || d.near(d.franchises.get('lead', k))) d.emit('buyout_declined', isPlayer ? [ctx.playerId] : [], { franchise: k, buyer: bidder, price }, cause);
    return 'declined';
  }
  if (r.chance(buyoutRefusalChance(protectiveness))) {
    d.emit('buyout_refused', isPlayer ? [ctx.playerId] : [], { franchise: k, buyer: bidder, price }, cause);
    return 'refused';
  }

  if (isPlayer) {
    addCash(d, 'person', ctx.playerId, -price);
    for (const m of familyOf(d, k)) d.franchises.set('playerOwned', m, 1);
  } else {
    addCash(d, 'studio', buyer, -price);
    addCash(d, 'studio', seller, price);
    for (const m of familyOf(d, k)) {
      d.franchises.set('studio', m, buyer);
      d.franchises.set('playerOwned', m, 0);
    }
  }
  d.emit('franchise_sold', isPlayer ? [ctx.playerId] : [], { franchise: k, buyer: bidder, seller, price }, cause);
  return 'sold';
}
