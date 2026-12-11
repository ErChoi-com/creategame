/**
 * design/part-08-the-studio.md §8.2 and companies-plan §2–§3: a player can own a company itself,
 * not just a franchise it holds. Ownership is held in one place: `playerOwned` on the studio row
 * (the same flag franchises use), with the `owner` column left at 0, because a person is not a
 * studio id and the owner chain in companies.ts must never have to hold one.
 *
 * A company is worth its cash on hand, plus the value of the universes it holds (familyValue, the
 * franchise-sale formula), plus the present value of its library (library / libraryDecay, the
 * studio-economy books). A buyer pays that value, or what it would do better with the company
 * (its distribution leverage and marketing push against the holder's, the same gain shape as a
 * franchise bid, needing a clear 1.1x gain), capped at its own cash.
 *
 * Sales are never a binary gate. `saleChance` is a percentage chance at every price: at the
 * reservation price (the value) it is the owner's usual reluctance, 1 - reluctance; above it the
 * chance grows toward 1 as the square of the overpay; below it the chance falls with the square
 * of the shortfall, so a low bid almost never sells but is never zero. A price of 0 or less never
 * sells. Cash is the only hard gate: a buyer who cannot afford the price cannot buy. When the
 * buyer is the player or one of their studios, reluctance also rises with how many companies
 * they have already bought or sold (game/tendencies.ts flipReluctance): sellers grow wary of
 * a flipper, so a player who flips companies pays for it in the chance.
 *
 * A company the player owns can buy another company too, consolidating it under itself: the
 * target keeps its own cash, library and universes, gains `owner` = buyer + 1, and stays
 * player-owned along with everything already under it, so the whole subtree is ultimately the
 * player's. A subsidiary's payout flows up to its parent studio first, then the parent pays the
 * player; its owner studio rescues it before the player is asked. Selling a studio sells its
 * whole subtree with it. A player-owned studio's parent can also be assigned freely, with no
 * cash and no roll, by re-parenting one under the other (reparentStudio): the assign-parent
 * action. Validation there is by entity id only, walking the owner chain with isAbove/ownerOf.
 *
 * Media groups are companies too (game/company.ts: a MediaGroup is a Company that makes no
 * films and owns a subtree). Buying one buys its whole subtree at the subtree price, and the
 * price is the subtree valuation: the group's own cash, library and universes, plus every
 * studio under it, each priced the same way. Founding one is an empty company: it starts
 * with $150M, no films, no library, and lives on what its subsidiaries pay up; the player
 * assigns studios under it for free as normal.
 */
import type { Rng } from '../core/rng.ts';
import { isAbove, isOpen, ownerOf, topOwner } from '../studio/companies.ts';
import { makesFilms, STUDIO_KINDS } from '../studio/studios.ts';
import { TECH_START } from '../studio/tech.ts';
import { Company, coordinationLoads, saleChance } from './company.ts';
import type { CompanyReads } from './company.ts';
import { PLAYER } from './franchise_sale.ts';
import { marketOf, reviewDeal, reviewIn } from './antitrust.ts';
import { addCash, setCash } from './cash.ts';

export { saleChance };
export type { CompanyReads };

/** Read and write access a company sale needs. */
export interface CompanyWrites extends CompanyReads {
  franchises: CompanyReads['franchises'] & { set(col: string, k: number, v: number): void };
  studios: CompanyReads['studios'] & { set(col: string, s: number, v: number): void; add(): number };
  people: CompanyReads['people'] & { set(col: string, i: number, v: number): void };
  emit(kind: string, actors: number[], data: Record<string, unknown>, causes: number[]): number;
  /** The player's circle (§12.2), when the writer knows it. */
  near?(person: number): boolean;
}

/** Who the player is, and the event that caused this sale, if any. */
export interface CompanySaleContext {
  readonly playerId: number;
  readonly cause: number;
  /** The world seed: studios' tastes and books come from it. */
  readonly seed?: number;
  /** Companies the buyer has already bought or sold (game/tendencies.ts companyFlips):
   * sellers grow wary of a flipper, so reluctance rises. 0 when unknown. */
  readonly flips?: number;
  /** A sale at a collapse (game/insolvency.ts closeStudio): the seller is dead, so the price goes
   * to the lenders offstage — no seller credit, to the owner company or the player alike. The
   * buyer's payment still happens. */
  readonly collapse?: boolean;
  /** For a founding with no player: the NPC company that pays the capital and owns the new one (game/buyouts.ts
   * newStudioFunder), or absent for outside money. */
  readonly funder?: number;
  /** The company would close without this sale (a distressed sale before the lenders close it) and no buyer with
   * less risk of a block would pay (bestBuyerForStudio `alternative`): the regulator lets a failing firm go to its only
   * way out, so the deal is not reviewed (game/antitrust.ts, the failing-firm defence). */
  readonly failing?: boolean;
}

export type CompanySaleResult = 'sold' | 'declined' | 'cannot_afford' | 'own_studio' | 'loop' | 'blocked';

/** Whether this studio is owned by the player (its `owner` column stays 0 either way). */
export function isPlayerOwned(studios: { get(col: string, s: number): number }, s: number): boolean {
  return studios.get('playerOwned', s) === 1;
}

/**
 * Who a studio's event names: the player when they own the studio, else nobody. History only
 * shows events that name the player, so a studio of theirs that borrows, is rescued or goes
 * bust must carry them, the same as a sale they are party to.
 */
export function studioActors(studios: { get(col: string, s: number): number }, s: number, playerId: number): number[] {
  return playerId >= 0 && s >= 0 && isPlayerOwned(studios, s) ? [playerId] : [];
}

/** Every studio the player owns, in id order. */
export function playerStudios(r: CompanyReads): number[] {
  const out: number[] = [];
  for (let s = 0; s < r.studios.count; s++) if (isPlayerOwned(r.studios, s)) out.push(s);
  return out;
}

/** Every studio under `s` in the owner chain, not counting `s` itself, in id order (Company.subsidiaries). */
export function descendants(r: CompanyReads, s: number): number[] {
  return Company.forRow(r, s).subsidiaries.map((c) => c.id);
}

/** Whether the player ultimately controls this studio: its chain tops out at a player-owned studio (Company.playerControlled). */
export function playerControls(r: CompanyReads, s: number): boolean {
  return Company.forRow(r, s).playerControlled;
}

/** Mark a studio and everything under it as player-owned (or not): a sale moves the whole subtree. */
function setSubtreePlayerOwned(d: CompanyWrites, s: number, owned: boolean): void {
  d.studios.set('playerOwned', s, owned ? 1 : 0);
  for (const t of descendants(d, s)) d.studios.set('playerOwned', t, owned ? 1 : 0);
}

/** What the universes a studio holds are worth, living series only (familyValue already filters the dead). */
export function studioFranchiseValue(r: CompanyReads, s: number, year: number): number {
  return Company.forRow(r, s).franchiseValue(year);
}

/** What a studio's library is still worth: this year's library income, over the yearly decay. */
export function studioLibraryValue(r: CompanyReads, s: number, seed = 0): number {
  return Company.forRow(r, s).libraryValue(seed);
}

/**
 * What a company is worth: the subtree valuation (game/company.ts Company.value). A company
 * with no subsidiaries is just its own cash, universes and library present value; a media
 * group is worth its own books plus every studio under it. The buyer inherits the cash, so
 * it is part of the price; a cash-rich studio is never cheap to buy just for its balance.
 * Debt counts against it through the cash it already drained, and the value never goes below 0.
 */
export function studioValue(r: CompanyReads, s: number, year: number, seed = 0): number {
  return Company.forRow(r, s).value(year, seed);
}

/** How hard the owner holds this company: its most prized living universe anywhere in its subtree sets it, 0.15 with none held. */
export function ownerReluctance(r: CompanyReads, s: number): number {
  return Company.forRow(r, s).reluctance();
}

/**
 * What a buyer offers for a company (game/company.ts Company.bidFor). The player offers the
 * value. A rival studio offers the value times what it would do better with the company than
 * the holder does, capped at its own cash, and nothing unless that is clearly more. A media
 * group can buy a company: it owns studios, it just makes no films itself.
 */
export function companyBidFor(r: CompanyReads, s: number, year: number, buyer: number, seed = 0): number {
  return Company.forRow(r, s).bidFor(buyer, year, seed);
}

/** What a buyer would offer with unlimited cash (Company.uncappedBidFor): the gain-capped
 * bid before the buyer's cash caps it. A studio borrows the shortfall to this price. */
export function companyBidUncapped(r: CompanyReads, s: number, year: number, buyer: number, seed = 0): number {
  return Company.forRow(r, s).uncappedBidFor(buyer, year, seed);
}

/** The best NPC bid for a company, as its seller ranks them: from a studio that is not the player's and not in its
 * owner chain, each bid weighed by how likely the regulator is to let the deal through (game/antitrust.ts) — a seller
 * prefers a deal that will close. The company is priced once and the market read once; only each buyer's gain and
 * review differ. `outside`: only buyers outside that whole empire (a break-up sells out of the group, not to a sister
 * company under the same top owner). `alternative`: another buyer would pay with less risk of a block, so a failing
 * company cannot claim this buyer is its only way out (the failing-firm defence, companies-plan §4.7). */
export function bestBuyerForStudio(r: CompanyReads, s: number, year: number, seed = 0, outside = false): { buyer: number; bid: number; chance: number; alternative: boolean } | null {
  const company = Company.forRow(r, s);
  const worth = company.worth(year, seed);
  const loads = coordinationLoads(r);
  const market = marketOf(r, loads);
  const top = topOwner(r.studios, s);
  let best: { buyer: number; bid: number; chance: number; alternative: boolean } | null = null;
  let safest = Infinity;
  for (let b = 0; b < r.studios.count; b++) {
    if (b === s || isPlayerOwned(r.studios, b) || !isOpen(r.studios, b)) continue;
    if (isAbove(r.studios, b, s) || isAbove(r.studios, s, b)) continue;
    if (outside && topOwner(r.studios, b) === top) continue;
    const bid = company.bidAt(b, worth, seed, loads);
    if (!(bid > 0)) continue;
    const chance = reviewIn(r, market, seed, b, s).chance;
    safest = Math.min(safest, chance);
    if (!best || bid * (1 - chance) > best.bid * (1 - best.chance)) best = { buyer: b, bid, chance, alternative: false };
  }
  return best && { ...best, alternative: safest < best.chance };
}

/**
 * The one place company ownership changes. The price is the buyer's bid; the buyer must have the
 * cash. Then the price-scaled chance is drawn once: a refusal costs only the attempt. The price
 * goes to the current owner company when there is one; an independent company's price goes to
 * its outside shareholders, out of the simulated economy. The studio's own cash stays with it.
 * Its franchises stay with it too: owning the studio is not owning each series outright.
 * A sale moves the whole subtree: everything under the studio changes hands with it. A buyer
 * that is one of the player's studios pays from its own cash, and the target sits under it as a
 * subsidiary, player-owned like its parent.
 */
export function transferStudio(d: CompanyWrites, studio: number, buyer: number, year: number, rng: Rng, ctx: CompanySaleContext): CompanySaleResult {
  const isPlayer = buyer === PLAYER;
  const buyerIsPlayerStudio = !isPlayer && isPlayerOwned(d.studios, buyer);
  if (isPlayer && isPlayerOwned(d.studios, studio)) return 'own_studio';
  if (!isPlayer) {
    if (buyer === studio) return 'own_studio';
    if (isAbove(d.studios, buyer, studio) || isAbove(d.studios, studio, buyer)) return 'loop';
  }

  const company = Company.forRow(d, studio);
  const worth = company.worth(year, ctx.seed ?? 0);
  const value = Math.max(0, worth.net);
  const price = company.bidAt(buyer, worth, ctx.seed ?? 0);
  const cause = ctx.cause >= 0 ? [ctx.cause] : [];
  const buyerCash = isPlayer ? d.people.get('cash', ctx.playerId) : d.studios.get('cash', buyer);
  /** The buyer as the log names it: the player's person id, else a studio id. */
  const bidder = isPlayer ? ctx.playerId : buyer;
  const wasPlayerOwned = isPlayerOwned(d.studios, studio);
  // The player is party to the sale when they buy, one of their studios buys, or the studio is theirs:
  // history only shows events that name the player, so all three must carry them.
  const actors = isPlayer || buyerIsPlayerStudio || wasPlayerOwned ? [ctx.playerId] : [];

  const seller = ownerOf(d.studios, studio);
  if (buyerCash < price) return 'cannot_afford';
  // Sellers grow wary of a buyer who flips companies (game/tendencies.ts): when the buyer
  // is the player or one of their studios, reluctance rises with how many companies they
  // have already bought or sold. An outside buyer pays no such premium. And a seller deep
  // in its own defaults holds the next company less hard (game/tendencies.ts
  // distressSaleShift, on the seller's already-tracked debtDefaults).
  const sellerDefaults = seller >= 0 ? d.studios.get('debtDefaults', seller) : 0;
  const chance = company.saleChanceAt(price, value, isPlayer || buyerIsPlayerStudio ? ctx.flips ?? 0 : 0, sellerDefaults);
  if (!rng.chance(chance)) {
    d.emit('company_sale_declined', actors,{ studio, buyer: bidder, price, value, chance, player: isPlayer ? 1 : 0 }, cause);
    return 'declined';
  }
  // The seller said yes; the regulator reviews what the deal does to the market (companies-plan §4.7). A failing
  // firm is waved through: the alternative is that it closes.
  if (!ctx.failing) {
    const review = reviewDeal(d, ctx.seed ?? 0, isPlayer ? PLAYER : buyer, studio);
    if (review.chance > 0 && rng.chance(review.chance)) {
      d.emit('deal_blocked', actors, { studio, buyer: bidder, price, chance: review.chance, hhi: review.hhi, delta: review.delta, player: isPlayer ? 1 : 0 }, cause);
      return 'blocked';
    }
  }

  if (isPlayer) {
    addCash(d, 'person', ctx.playerId, -price);
    if (!ctx.collapse && seller >= 0) addCash(d, 'studio', seller, price);
    d.studios.set('owner', studio, 0);
    setSubtreePlayerOwned(d, studio, true);
  } else {
    addCash(d, 'studio', buyer, -price);
    // The seller is the player when the studio was player-owned: the proceeds go to its
    // immediate owner studio when that owner is one of the player's, else to the player.
    // Otherwise the price goes to the current owner company, or out of the economy when independent.
    // At a collapse none of that fires: the price goes to the lenders offstage (see ctx.collapse).
    if (!ctx.collapse) {
      if (wasPlayerOwned) {
        if (seller >= 0 && isPlayerOwned(d.studios, seller)) addCash(d, 'studio', seller, price);
        else addCash(d, 'person', ctx.playerId, price);
      } else if (seller >= 0) addCash(d, 'studio', seller, price);
    }
    setSubtreePlayerOwned(d, studio, buyerIsPlayerStudio);
    d.studios.set('owner', studio, buyer + 1);
  }
  d.studios.set('since', studio, year);
  d.emit('company_sold', actors,{ studio, buyer: bidder, seller, price, value, player: isPlayer ? 1 : 0, acquired: buyerIsPlayerStudio ? 1 : 0, subtree: company.subtree.length }, cause);
  return 'sold';
}

/** What moving one player-owned studio under another can return. */
export type ReparentResult = 'moved' | 'loop' | 'not_player_owned' | 'own_studio';

/**
 * Move one player-owned studio under another player-owned studio: an internal consolidation,
 * not a market sale, so no cash moves and no chance is rolled. The whole subtree under the
 * target moves with it; its owner chain stays intact.
 */
export function reparentStudio(d: CompanyWrites, buyer: number, target: number, year: number, ctx: CompanySaleContext): ReparentResult {
  if (!isPlayerOwned(d.studios, buyer) || !isPlayerOwned(d.studios, target)) return 'not_player_owned';
  if (buyer === target) return 'own_studio';
  // Only one direction loops: the new parent sitting under the target, so the target would
  // become both its ancestor and its descendant. A new parent that is already an ancestor of
  // the target is safe: the target just moves up the chain, shortening it, and the tree stays
  // a tree. (A sale blocks both directions because buying a studio you already own, even
  // indirectly, is meaningless; re-parenting up the chain is a real move, so it is allowed.)
  if (isAbove(d.studios, target, buyer)) return 'loop';
  d.studios.set('owner', target, buyer + 1);
  d.studios.set('since', target, year);
  d.emit('company_moved', [ctx.playerId],{ studio: target, buyer, year }, ctx.cause >= 0 ? [ctx.cause] : []);
  return 'moved';
}

/** A prestige house's starting cash: what founding an empty media group costs (companyStartCost). */
const PRESTIGE_START_CASH = STUDIO_KINDS.find((k) => k.key === 'prestige')?.startCash ?? 0;

/**
 * What it costs to found a company of this kind: its kind's starting cash, which becomes its
 * capital, except a media group. A group's kind starting cash is the capital a world is born
 * with its groups holding, but an empty holding company needs no production capital: it makes
 * no films, holds no library, and earns only what its subsidiaries pay up. So founding one
 * costs the prestige price: incorporation plus an operating reserve, the same as starting a
 * prestige house, and the group starts with that as its capital.
 */
export function companyStartCost(kind: number): number {
  const k = STUDIO_KINDS[kind];
  if (!k) return 0;
  return makesFilms(kind) ? k.startCash : PRESTIGE_START_CASH;
}

/**
 * Found a new company. The founder pays the founding cost, and the company starts with that
 * cash as its capital: the money moves from the founder to the company, it is not spent twice.
 * A media group founds as an empty company: no films, no library, films per year 0, and it
 * lives on what the studios assigned under it pay up (a media group has no operating
 * floor: it pays out of what it actually holds, with no reserve and no overhead).
 */
export function foundCompany(d: CompanyWrites, kind: number, year: number, ctx: CompanySaleContext): number {
  const cost = companyStartCost(kind);
  // With no player (ctx.playerId < 0) the founders are outside investors (companies-plan §4.6): the same capital,
  // from outside the simulated economy, and the company is independent; or an NPC company (ctx.funder) pays it and
  // owns the new one.
  const mine = ctx.playerId >= 0;
  const funder = !mine && ctx.funder !== undefined && ctx.funder >= 0 ? ctx.funder : -1;
  const s = d.studios.add();
  d.studios.set('kind', s, kind);
  d.studios.set('owner', s, funder + 1);
  d.studios.set('since', s, year);
  d.studios.set('founded', s, year);
  d.studios.set('playerOwned', s, mine ? 1 : 0);
  d.studios.set('library', s, 0);
  // Tech (game/tech.ts): a founded studio opens at the current state of the art, like
  // the studios a world is born with.
  for (const track of ['techDist', 'techProd', 'techMkt', 'techMerch'] as const) d.studios.set(track, s, TECH_START);
  setCash(d, 'studio', s, cost);
  if (mine) addCash(d, 'person', ctx.playerId, -cost);
  if (funder >= 0) addCash(d, 'studio', funder, -cost);
  d.emit('company_founded', mine ? [ctx.playerId] : [], { studio: s, kind, cost, ...(funder >= 0 ? { owner: funder } : {}) }, ctx.cause >= 0 ? [ctx.cause] : []);
  return s;
}

/** A company the player can buy: any company, including a media group. Buying a group buys its
 * whole subtree at the subtree price (Company.value), so there is no film-making gate here. */
export function buyableStudio(r: CompanyReads, s: number): boolean {
  return s >= 0 && s < r.studios.count && isOpen(r.studios, s);
}
