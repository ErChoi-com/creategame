/**
 * companies-plan §4.7 — the regulator: a company purchase that concentrates the film business is reviewed, and the
 * more it concentrates it the likelier it is to be blocked. Hollywood's own history is the model (the 1948 Paramount
 * decree split the studios from their theatres), and the measure is the one competition regulators use: the
 * Herfindahl-Hirschman index (HHI) of the market by owner, read before and after the deal. The US 2023 merger
 * guidelines presume a deal harms competition when it leaves the market above 1,800 (0.18 here, shares as fractions)
 * and raises it by more than 100 (0.01). Those two figures are the regulator's, not a balance setting.
 *
 * The market is film spending by top owner (Company `activity`: what each company and everything under it spent
 * making films last year): the player's own companies count as one owner. The chance of a block grows smoothly with
 * how far a deal goes past both marks, scaled by how hard this world's regulators enforce (drawn per world: some eras
 * wave deals through, others fight them). A company that would otherwise close is let go to a buyer whatever it does
 * to the market when no buyer that concentrates it less would pay: the failing-firm defence as the guidelines state it.
 * And a seller weighs each bid by how likely it is to close (company_sale.ts bestBuyerForStudio), so a company leaving
 * one owner goes, other things equal, to the buyer the regulator would wave through.
 *
 * The player is reviewed like everyone else. Cost: one pass up each chain per reviewed deal.
 */
import { stream, Purpose } from '../core/rng.ts';
import { topOwner } from '../studio/companies.ts';
import { coordinationLoads, type CompanyReads, type Coordination } from './company.ts';
import { PLAYER } from './franchise_sale.ts';

/** How hard this world's regulators enforce: the most a deal far past both marks is ever blocked. */
export const ENFORCEMENT_RANGE = [0.3, 0.9] as const;
/** The US 2023 merger guidelines: a market above this HHI is highly concentrated. */
export const CONCENTRATED_HHI = 0.18;
/** The US 2023 merger guidelines: a deal that raises the HHI by more than this in such a market is presumed harmful. */
export const MATERIAL_CHANGE = 0.01;

/** This world's enforcement, drawn once per world. */
export function enforcement(seed: number): number {
  return ENFORCEMENT_RANGE[0] + (ENFORCEMENT_RANGE[1] - ENFORCEMENT_RANGE[0]) * stream(seed, Purpose.companies, 0, 13).float();
}

/** Who owns a company for the market: the player for anything in a chain the player tops, else its top owner. */
function marketOwner(r: CompanyReads, id: number): number {
  const top = topOwner(r.studios, id);
  return r.studios.get('playerOwned', top) === 1 ? PLAYER : top;
}

export interface Review { readonly chance: number; readonly hhi: number; readonly delta: number }

/** The film business by owner, read once: each top owner's share of last year's film spending, and its HHI. */
export interface Market {
  readonly shares: ReadonlyMap<number, number>;
  readonly activity: Float64Array;
  readonly total: number;
  readonly hhi: number;
}

/** The market as the regulator reads it now. One pass over the companies. */
export function marketOf(r: CompanyReads, loads: Coordination = coordinationLoads(r)): Market {
  const spend = new Map<number, number>();
  let total = 0;
  for (let i = 0; i < r.studios.count; i++) {
    if (r.studios.get('closed', i) !== 0 || topOwner(r.studios, i) !== i) continue;
    const a = loads.activity[i] ?? 0;
    if (!(a > 0)) continue;
    const owner = marketOwner(r, i);
    spend.set(owner, (spend.get(owner) ?? 0) + a);
    total += a;
  }
  const shares = new Map<number, number>();
  let hhi = 0;
  if (total > 0) for (const [o, a] of spend) { shares.set(o, a / total); hhi += (a / total) ** 2; }
  return { shares, activity: loads.activity, total, hhi };
}

/**
 * The review of `buyer` (a studio id, or PLAYER) buying `target` in this market: the HHI after the deal, how much the
 * deal raises it, and the chance it is blocked. Nothing to review in a market with no spending yet, inside one
 * owner, or for a company that made no films. Cost: two walks up a chain.
 */
export function reviewIn(r: CompanyReads, market: Market, seed: number, buyer: number, target: number): Review {
  if (!(market.total > 0)) return { chance: 0, hhi: 0, delta: 0 };
  const moved = (market.activity[target] ?? 0) / market.total;
  const from = marketOwner(r, target);
  const to = buyer === PLAYER ? PLAYER : marketOwner(r, buyer);
  if (from === to || !(moved > 0)) return { chance: 0, hhi: market.hhi, delta: 0 };
  const sFrom = market.shares.get(from) ?? 0;
  const sTo = market.shares.get(to) ?? 0;
  const delta = (sTo + moved) ** 2 + (sFrom - moved) ** 2 - sTo ** 2 - sFrom ** 2;
  const hhi = market.hhi + delta;
  return { chance: blockChance(seed, hhi, delta), hhi, delta };
}

/** The review of one deal, reading the market fresh (reviewIn, for a single deal). */
export function reviewDeal(r: CompanyReads, seed: number, buyer: number, target: number, loads?: Coordination): Review {
  return reviewIn(r, marketOf(r, loads), seed, buyer, target);
}

/**
 * The chance a deal is blocked: how far it goes past both marks at once, x = (delta / 0.01) × (hhi / 0.18), on a
 * smooth S (x² / (1 + x²)) up to this world's enforcement. A deal right at both marks is blocked about half the most
 * this world ever blocks; a small deal in an open market almost never; a market leader buying a rival almost always.
 */
export function blockChance(seed: number, hhi: number, delta: number): number {
  if (!(delta > 0) || !(hhi > 0)) return 0;
  const x = (delta / MATERIAL_CHANGE) * (hhi / CONCENTRATED_HHI);
  return enforcement(seed) * (x * x) / (1 + x * x);
}
