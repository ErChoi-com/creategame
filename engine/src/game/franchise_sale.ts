/**
 * Franchise sales (part-09 §9, v33–v34, and the 2026-11 ownership pass).
 *
 * `transferFranchise` is the only code that changes who owns a franchise. Every buyer, the player
 * and rival studios alike, bids through `bidFor`, and every sale goes through `transferFranchise`.
 *
 * Ownership is held in two places: `studio` (the studio holding the IP; a rival purchase changes it)
 * and `playerOwned` (1 when the player holds it; a player purchase sets it).
 */
import { clamp } from '../core/util.ts';
import type { Rng } from '../core/rng.ts';
import { buyoutCost, buyoutRefusalChance, studioProtectiveness } from '../genre/franchise.ts';
import { makesFilms, STUDIO_KINDS } from '../studio/studios.ts';
import { addCash } from './cash.ts';
import { familyOf, rootOf, studioFit } from './series.ts';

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
  /** The world seed: studios' tastes come from it. */
  readonly seed?: number;
}

export type SaleResult = 'sold' | 'declined' | 'refused' | 'cannot_afford' | 'own_studio';

/** The series of a universe that still carry any value: a dead one adds nothing to a sale. */
function living(r: SaleReads, k: number): number[] {
  return familyOf(r, k).filter((m) => r.franchises.get('alive', m) !== 0);
}

/** What a series is worth with every series under it: a universe changes hands as one (part-09 §9.6). */
export function familyValue(r: SaleReads, k: number, year: number): number {
  return living(r, k).reduce((sum, m) => sum + franchiseValue(r, m, year), 0);
}

/** How hard the owner holds a universe: as hard as its most prized living series. */
export function familyProtectiveness(r: SaleReads, k: number): number {
  return Math.max(0, ...living(r, k).map((m) => studioProtectiveness(r.franchises.get('installments', m), r.franchises.get('audience', m))));
}

/** What the franchise is worth to whoever holds it (the V of the formula). */
export function franchiseValue(r: SaleReads, k: number, year: number): number {
  const installments = r.franchises.get('installments', k);
  const audience = r.franchises.get('audience', k);
  const indisp = r.franchises.get('indisp', k);
  const idleYears = Math.max(0, year - r.franchises.get('lastYear', k));
  const protectiveness = studioProtectiveness(installments, audience);
  const audienceFactor = 0.8 + 0.2 * clamp(audience, 0, 100) / 100;
  const leadFactor = 0.9 + 0.2 * clamp(indisp, 0, 100) / 100;
  const dormancyFactor = 1 - Math.min(0.5, 0.05 * idleYears);
  return buyoutCost(r.franchises.get('trailing', k), protectiveness) * audienceFactor * leadFactor * dormancyFactor;
}

/** A rival pays over a series' value only when it would do clearly better with it than the holder does. */
const SALE_MARGIN = 1.1;

/** Whether two studio kinds have overlapping budget ranges (the "kind fit" term). */
function budgetOverlap(a: number, b: number): boolean {
  const ra = STUDIO_KINDS[a]?.budget, rb = STUDIO_KINDS[b]?.budget;
  if (!ra || !rb) return false;
  return ra[0] <= rb[1] && rb[0] <= ra[1];
}

/**
 * What a buyer offers (part-09 §9.5, "Sales"). The player offers V. A rival studio offers V × what it
 * would make of the series against what the holder makes of it, capped at its own cash, and nothing
 * unless that is clearly more. Fit is fixed per studio and genre, so a series sold to a better home has
 * no reason to go back. The current holder never bids against itself.
 */
export function bidFor(r: SaleReads, k: number, year: number, buyer: number, seed = 0): number {
  if (buyer === PLAYER) return familyValue(r, k, year);
  const holder = r.franchises.get('studio', k);
  if (buyer === holder) return familyValue(r, k, year);
  // A media group makes no films, so it has no use for a series (companies-plan §2).
  if (!makesFilms(r.studios.get('kind', buyer))) return 0;
  const genre = r.franchises.get('genre', k);
  const theirs = studioFit(seed, r.studios, buyer, genre, year);
  const ours = studioFit(seed, r.studios, holder, genre, year);
  // A studio that does not make films of this size does less with it.
  const reach = budgetOverlap(r.studios.get('kind', buyer), r.studios.get('kind', holder)) ? 1 : 0.6;
  const gain = (theirs * reach) / ours;
  if (gain < SALE_MARGIN) return 0;
  return Math.max(0, Math.min(familyValue(r, k, year) * gain, r.studios.get('cash', buyer)));
}

/** The one write of the year a series last had a release. */
export function setLastYear(d: { readonly franchises: { set(col: 'lastYear', k: number, year: number): void } }, k: number, year: number): void {
  d.franchises.set('lastYear', k, year);
}

/**
 * The one place ownership changes. The bid must meet the owner's reservation price and the buyer
 * must have the cash. Then the refusal roll is drawn once: a refusal costs only the attempt.
 */
export function transferFranchise(d: SaleWrites, series: number, buyer: number, year: number, r: Rng, ctx: SaleContext): SaleResult {
  // A bid for any series of a universe is a bid for the whole of it, made at its head (§9.6).
  const k = rootOf(d, series);
  const seller = d.franchises.get('studio', k);
  const isPlayer = buyer === PLAYER; // only the sentinel means the player; a studio id can equal a person id
  if (!isPlayer && buyer === seller) return 'own_studio';

  const value = familyValue(d, k, year);
  const protectiveness = familyProtectiveness(d, k);
  const price = bidFor(d, k, year, buyer, ctx.seed);
  const cause = ctx.cause >= 0 ? [ctx.cause] : [];
  const buyerCash = isPlayer ? d.people.get('cash', ctx.playerId) : d.studios.get('cash', buyer);
  /** The buyer as the log names it: the player's person id, else a studio id. */
  const bidder = isPlayer ? ctx.playerId : buyer;

  if (buyerCash < price) return 'cannot_afford';
  if (price < value) { // the owner will not sell below its own value (V already carries the protectiveness premium)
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
