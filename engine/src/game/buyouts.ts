/**
 * companies-plan §4.3 (healthy buyouts) and §4.6 (new companies): what a company does with money it does not need.
 *
 * A company's spare cash is what it holds beyond its operating reserve (studio-economy-plan §3: `reserveYears` of its
 * own making costs, at least its kind's starting cash; a media group keeps none) and beyond what it owes. Spare cash
 * is capital looking for work, and money is what brings the deals: each year a company with spare cash hears of a few
 * companies for sale, more the more it holds, and bids for one it would run better than its holder does
 * (Company.gain). The bid, the owner's reluctance and the price all go through the one sale path
 * (company_sale.ts transferStudio), so an independent's price leaves the simulated economy to its outside
 * shareholders, and a label bought from another owner pays that owner. A media group with spare cash also pays for
 * the new studios that open into the room closures leave, and owns them, where before outside money did.
 *
 * Before this (2026-12-11), money nobody spent stayed where it landed: six medium worlds took a media group from
 * $1.8B to $43B over 67 years, because a group's cash moved only to cover a subsidiary that ran short.
 */
import { Purpose, stream } from '../core/rng.ts';
import { worldBooks } from '../studio/books.ts';
import { isAbove, isOpen, ownerOf } from '../studio/companies.ts';
import { makesFilms } from '../studio/studios.ts';
import { Company, coordinationLoads, type Coordination } from './company.ts';
import { bestBuyerForStudio, companyStartCost, isPlayerOwned, transferStudio } from './company_sale.ts';
import type { WorldDraft } from './draft.ts';

/** What a company holds beyond its operating reserve and its debt, $M: money it can spend without risking its slate. */
export function spareCash(d: WorldDraft, seed: number, st: number): number {
  const s = d.studios;
  const company = Company.forRow(d, st);
  const reserve = worldBooks(seed).reserveYears * Math.max(s.get('spendLast', st), company.operatingFloor);
  return s.get('cash', st) - reserve - Math.max(0, s.get('debt', st));
}

/** Whether `buyer` may bid for `target` here: both open, neither the player's (the player decides its own deals), not in one chain. */
function canBid(d: WorldDraft, buyer: number, target: number): boolean {
  const s = d.studios;
  return target !== buyer && isOpen(s, target) && !isPlayerOwned(s, target) && !isAbove(s, buyer, target) && !isAbove(s, target, buyer);
}

/**
 * One year of healthy buyouts (companies-plan §4.3). Every open NPC company with spare cash looks at
 * 1 + log2(1 + spare / its kind's starting cash) companies, rounded down: a bank brings a richer buyer more deals,
 * each doubling of its spare cash one more. It bids only where it would run the company clearly better (the 1.1x
 * gain in Company.uncappedBidFor) and only what its spare cash covers; the holder then sells, or not, on its own
 * reluctance (company_sale.ts). Cost per year is the number of companies times a few looks, each one valuation.
 */
export function healthyBuyouts(d: WorldDraft, seed: number, year: number, playerId: number): void {
  const s = d.studios;
  const rows = s.size;
  for (let b = 0; b < rows; b++) {
    if (!isOpen(s, b) || isPlayerOwned(s, b)) continue;
    let spare = spareCash(d, seed, b);
    if (!(spare > 0)) continue;
    const r = stream(seed, Purpose.companies, b, year, 8);
    const looks = 1 + Math.floor(Math.log2(1 + spare / Math.max(1, companyStartCost(s.get('kind', b)))));
    for (let k = 0; k < looks && spare > 0; k++) {
      const t = r.int(0, rows - 1);
      if (!canBid(d, b, t)) continue;
      const target = Company.forRow(d, t);
      const bid = target.uncappedBidFor(b, year, seed);
      if (!(bid > 0) || bid > spare) continue;
      if (transferStudio(d, t, b, year, r, { playerId, cause: -1, seed }) === 'sold') spare = spareCash(d, seed, b);
    }
  }
}

/**
 * One year of break-ups (companies-plan §4.4). Every open NPC owner weighs each company directly under it: what it is
 * worth to the owner (its net worth, plus what the owner's distribution adds, less what running it costs the owner,
 * Company.worthToOwner) against the best outside bid (company_sale.ts bestBuyerForStudio, which counts the buyer's
 * own running cost). It offers the one an outsider values most above its own view, through the one sale path, where
 * the price-scaled chance decides; one offer an owner a year, as the yearly review is one decision. A company nobody
 * outside values more stays: an owner never lets one go for nothing (a release for $0 was rejected, 2026-12-10).
 * Costs a pass over the companies under each owner, each priced once against every buyer.
 */
export function breakUps(d: WorldDraft, seed: number, year: number, playerId: number): void {
  const s = d.studios;
  let loads = coordinationLoads(d);
  for (let owner = 0; owner < s.size; owner++) {
    if (!isOpen(s, owner) || isPlayerOwned(s, owner) || !((loads.companies[owner] ?? 0) > 0)) continue;
    const pick = offerFor(d, seed, year, owner, loads);
    if (!pick) continue;
    const ev = d.emit('company_offered', [], { studio: pick.company, owner, buyer: pick.buyer, margin: Math.round(pick.margin * 10) / 10 });
    const r = stream(seed, Purpose.companies, pick.company, year, 12);
    if (transferStudio(d, pick.company, pick.buyer, year, r, { playerId, cause: ev, seed }) === 'sold') loads = coordinationLoads(d);
  }
}

/** The company `owner` would let go this year: the one directly under it an outside buyer values most above the owner's own view, or null. */
function offerFor(d: WorldDraft, seed: number, year: number, owner: number, loads: Coordination): { company: number; buyer: number; margin: number } | null {
  const s = d.studios;
  let pick: { company: number; buyer: number; margin: number } | null = null;
  for (let c = 0; c < s.size; c++) {
    if (ownerOf(s, c) !== owner || !isOpen(s, c) || isPlayerOwned(s, c)) continue;
    const best = bestBuyerForStudio(d, c, year, seed, true);
    if (!best) continue;
    const company = Company.forRow(d, c);
    const margin = best.bid - company.worthToOwner(company.worth(year, seed), seed, loads);
    if (margin > 0 && (!pick || margin > pick.margin)) pick = { company: c, buyer: best.buyer, margin };
  }
  return pick;
}

/**
 * Who pays for a new studio of `kind` (companies-plan §4.6): the open NPC media group with the most spare cash that covers the start-up capital, or -1 for
 * outside money. A group's money becomes a new label's capital, which it then spends making films.
 */
export function newStudioFunder(d: WorldDraft, seed: number, kind: number): number {
  const s = d.studios;
  const cost = companyStartCost(kind);
  let best = -1;
  let most = cost;
  for (let g = 0; g < s.size; g++) {
    if (!isOpen(s, g) || isPlayerOwned(s, g) || makesFilms(s.get('kind', g))) continue;
    const spare = spareCash(d, seed, g);
    if (spare >= most) { most = spare; best = g; }
  }
  return best;
}
