/**
 * design/part-08-the-studio.md §8.2 and companies-plan §2–§3: companies as real classes
 * (2026-12-07, media-group buying): a base Company with the shared
 * buy, sell, payout, debt, rescue and subtree logic, with Studio and MediaGroup as subclasses.
 * A Studio is a Company that makes films; a MediaGroup is a Company that makes none and owns
 * a subtree of studios that do. The kind numbers are unchanged (indie 0, mid 1, prestige 2,
 * blockbuster 3, streamer 4, media group 5), and the entity tables are still the storage: a
 * Company is a thin view over one studio row, so a game can be saved, loaded and queried
 * exactly as before, and the classes never hold state the tables do not.
 *
 * What moved here, from company_sale.ts: the valuation (cash + universes + library, summed
 * over the whole subtree), the owner's reluctance (the most prized universe anywhere in the
 * subtree), the bid a buyer makes, and the price-scaled sale chance. company_sale.ts keeps
 * the one write path, transferStudio, and re-exports these as the same names its callers
 * already use, so no game rule changes except the one the user asked for: a media group can
 * now be bought, and buying it buys its whole subtree at the subtree price.
 *
 * What did NOT move: the slate (market.ts slate() already dispatches on kind.filmsPerYear,
 * 0 for a group, so a group slates nothing), the yearly books (yearly.ts uses the classes
 * for ownership, depth and the library/overhead lines, but the book formulas stay in
 * studio/books.ts), and founding a group as an empty company (company_sale.ts
 * companyStartCost: a group costs $150M to found, the prestige price, not its $2,000M
 * kind starting cash, which stays the spawn capital of the groups a world is born with).
 */
import { clamp } from '../core/util.ts';
import { coordinationCost, kindBooks, libraryDecayFor, libraryYear, overheadRate, studioOverhead, worldBooks } from '../studio/books.ts';
import { depthOf, isAbove, isOpen, ownerOf, topOwner } from '../studio/companies.ts';
import { makesFilms, STUDIO_KINDS } from '../studio/studios.ts';
import { studioTendencies } from '../studio/tendencies.ts';
import { familyProtectiveness, familyValue, PLAYER } from './franchise_sale.ts';
import { rootOf } from './series.ts';
import { distressSaleShift, flipReluctance } from './tendencies.ts';

/** Read-only table access. A World, a WorldDraft and the tiny test worlds all satisfy it. */
export interface CompanyReads {
  franchises: { get(col: string, k: number): number; count: number };
  studios: { get(col: string, s: number): number; count: number };
  people: { get(col: string, i: number): number; count: number };
}

/** Whether two studio kinds have overlapping budget ranges (the "kind fit" term, as in a franchise bid). */
function budgetOverlap(a: number, b: number): boolean {
  const ra = STUDIO_KINDS[a]?.budget, rb = STUDIO_KINDS[b]?.budget;
  if (!ra || !rb) return false;
  return ra[0] <= rb[1] && rb[0] <= ra[1];
}

/**
 * The chance a sale goes through at this price, as a percentage chance at every price. At the
 * reservation price (value) it is 1 - reluctance, the owner's usual reluctance. Above it the
 * chance grows toward 1 with the square of the overpay; below it it falls with the square of
 * the shortfall. A price of 0 or less never sells; a worthless company still sells for a positive
 * price most of the time.
 */
export function saleChance(price: number, value: number, reluctance: number): number {
  if (price <= 0) return 0;
  if (value <= 0) return 0.9;
  const ratio = price / value;
  if (ratio >= 1) return clamp(1 - reluctance / (ratio * ratio), 0, 1);
  return clamp((1 - reluctance) * ratio * ratio, 0, 1);
}

/**
 * A company: one studio row, plus everything the engine needs to price it, sell it, and run
 * its books. Subclasses exist so the kind dispatch is a class, not a switch: Studio makes
 * films, MediaGroup does not and owns the subtree that does.
 */
/** A company's worth (Company.worth): net of every debt in the subtree, and the earning part of it. */
export interface Worth { readonly net: number; readonly holdings: number }

/**
 * What every company coordinates (companies-plan §3, "Running cost"), read in one pass up each chain: `companies` is
 * how many open companies sit directly under it, `spend` what those spend making films a year with everything under
 * them, and `activity` what a company's own films and everything under it cost a year (the spend its owner would
 * coordinate). A caller pricing many deals reads it once.
 */
export interface Coordination { readonly companies: Float64Array; readonly spend: Float64Array; readonly activity: Float64Array }

export function coordinationLoads(r: CompanyReads): Coordination {
  const n = r.studios.count;
  const companies = new Float64Array(n);
  const spend = new Float64Array(n);
  const activity = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    if (!isOpen(r.studios, t)) continue;
    const own = Math.max(0, r.studios.get('spendLast', t));
    activity[t] = (activity[t] as number) + own;
    for (let up = ownerOf(r.studios, t); up >= 0; up = ownerOf(r.studios, up)) activity[up] = (activity[up] as number) + own;
  }
  for (let t = 0; t < n; t++) {
    const up = ownerOf(r.studios, t);
    if (up < 0 || !isOpen(r.studios, t)) continue;
    companies[up] = (companies[up] as number) + 1;
    spend[up] = (spend[up] as number) + (activity[t] as number);
  }
  return { companies, spend, activity };
}

/** What owning `target` too would add to `owner`'s running cost a year (§3): the coordination with one more company. */
export function addedRunningCost(seed: number, loads: Coordination, owner: number, target: number): number {
  const n = loads.companies[owner] ?? 0;
  const spend = loads.spend[owner] ?? 0;
  return coordinationCost(seed, n + 1, spend + (loads.activity[target] ?? 0)) - coordinationCost(seed, n, spend);
}

/** What letting `child` go would save its owner a year (§3): the coordination with one company fewer. */
export function savedRunningCost(seed: number, loads: Coordination, owner: number, child: number): number {
  const n = loads.companies[owner] ?? 0;
  const spend = loads.spend[owner] ?? 0;
  return coordinationCost(seed, n, spend) - coordinationCost(seed, n - 1, spend - (loads.activity[child] ?? 0));
}

/**
 * A running cost for as long as the company is owned, as a sum today: the yearly cost over the world's cost of money
 * (its `interest`), as any lasting yearly cost is priced. A deal weighs this against the worth it brings.
 */
export function runningCostWorth(seed: number, yearly: number): number {
  return yearly / worldBooks(seed).interest;
}

export class Company {
  constructor(protected readonly r: CompanyReads, readonly id: number) {}

  /** The right subclass for a studio row: a film-making kind is a Studio, kind 5 is a MediaGroup. */
  static forRow(r: CompanyReads, id: number): Company {
    return makesFilms(r.studios.get('kind', id)) ? new Studio(r, id) : new MediaGroup(r, id);
  }

  get kind(): number { return this.r.studios.get('kind', this.id); }
  get kindName(): string { return STUDIO_KINDS[this.kind]?.name ?? 'studio'; }
  /** A film-making kind slates films; a media group only owns studios that do. */
  get makesFilms(): boolean { return makesFilms(this.kind); }
  get filmsPerYear(): number { return STUDIO_KINDS[this.kind]?.filmsPerYear ?? 0; }
  /** The kind's starting cash: what the studio keeps as its operating floor. */
  get startCash(): number { return STUDIO_KINDS[this.kind]?.startCash ?? 0; }

  /**
   * The least cash this company keeps before paying out or servicing debt: its kind's
   * starting cash. A studio keeps that reserve; a media group keeps none at all (see
   * MediaGroup.operatingFloor): no floor, no ceiling, no reserve based on kind starting
   * cash, it pays out of what it actually holds.
   */
  get operatingFloor(): number { return this.startCash; }

  get cash(): number { return this.r.studios.get('cash', this.id); }
  get library(): number { return this.r.studios.get('library', this.id); }
  get debt(): number { return this.r.studios.get('debt', this.id); }
  get libraryStay(): number { return this.r.studios.get('libraryStay', this.id); }
  /** The company that owns this one, or -1. */
  get owner(): number { return ownerOf(this.r.studios, this.id); }
  get playerOwned(): boolean { return this.r.studios.get('playerOwned', this.id) === 1; }
  /** How many owners stand above this company. */
  get depth(): number { return depthOf(this.r.studios, this.id); }
  /** The top of this company's chain of owners: itself when independent. */
  get top(): Company { return Company.forRow(this.r, topOwner(this.r.studios, this.id)); }
  /** Whether the player ultimately controls this company: its chain tops out at a player-owned studio. */
  get playerControlled(): boolean { return this.top.playerOwned; }

  /** Every studio under this one in the owner chain, not counting itself, in id order. */
  get subsidiaries(): Company[] {
    const out: Company[] = [];
    for (let t = 0; t < this.r.studios.count; t++) {
      if (t !== this.id && isAbove(this.r.studios, this.id, t)) out.push(Company.forRow(this.r, t));
    }
    return out;
  }

  /** This company and everything under it: a sale, a payout and a rescue all move the whole subtree. */
  get subtree(): Company[] { return [this, ...this.subsidiaries]; }

  /** The universe heads this row holds: a series it holds is a universe head when it spun off from nothing. */
  get heads(): number[] {
    const out: number[] = [];
    for (let k = 0; k < this.r.franchises.count; k++) {
      if (rootOf(this.r, k) !== k) continue;
      if (this.r.franchises.get('studio', k) === this.id) out.push(k);
    }
    return out;
  }

  /** The universe heads anywhere in the subtree: what the whole chain holds. One pass over the franchises, not one per member. */
  get subtreeHeads(): number[] {
    const ids = new Set(this.subtree.map((c) => c.id));
    const out: number[] = [];
    for (let k = 0; k < this.r.franchises.count; k++) {
      if (rootOf(this.r, k) === k && ids.has(this.r.franchises.get('studio', k))) out.push(k);
    }
    return out;
  }

  /** What the universes this row holds are worth, living series only (familyValue already filters the dead). */
  franchiseValue(year: number): number {
    return this.heads.reduce((sum, k) => sum + familyValue(this.r, k, year), 0);
  }

  /** What this row's library is still worth: this year's library income, over the yearly decay.
   * The decay is the studio's effective one (libraryDecayFor): a library of excellent franchise
   * films is worth more than one of mediocre standalones. */
  libraryValue(seed = 0): number {
    const decay = libraryDecayFor(worldBooks(seed).libraryDecay, this.libraryStay);
    if (!(decay > 0)) return 0;
    return Math.max(0, this.library) / decay;
  }

  /**
   * What this one company is worth on its own (companies-plan §4.1): the cash it holds, plus its universes, plus its
   * library's present value, less what it owes. The buyer inherits the cash and the debt, so both are in the price: a
   * cash-rich studio is never cheap to buy just for its balance, and borrowed cash adds nothing. Never below 0.
   */
  singleValue(year: number, seed = 0): number {
    return Math.max(0, this.netWith(this.franchiseValue(year), seed));
  }

  /** This row's own worth given its universe value, less its debt: below 0 when it owes more than it holds. */
  private netWith(franchiseValue: number, seed: number): number {
    return this.cash + franchiseValue + this.libraryValue(seed) - Math.max(0, this.debt);
  }

  /** Each row's universe value across the subtree, read in one pass over the franchises. */
  private universesByRow(year: number): Map<number, number> {
    const byRow = new Map<number, number>();
    for (const k of this.subtreeHeads) {
      const s = this.r.franchises.get('studio', k);
      byRow.set(s, (byRow.get(s) ?? 0) + familyValue(this.r, k, year));
    }
    return byRow;
  }

  /** What the companies under this one are worth, each net of its own debt; one that owes more than it holds counts 0. */
  private subsidiariesWorth(byRow: ReadonlyMap<number, number>, seed: number): number {
    return this.subsidiaries.reduce((sum, c) => sum + Math.max(0, c.netWith(byRow.get(c.id) ?? 0, seed)), 0);
  }

  /**
   * What the company is worth as a whole (companies-plan §4.1, the one number buyers, sellers and lenders read), in
   * one pass: `net` is its own worth plus every company under it, below 0 when it owes more than all of that;
   * `holdings` is the part that earns (library, universes, the companies it owns), what a better owner could make
   * more of and what its lenders could take.
   */
  worth(year: number, seed = 0): Worth {
    const byRow = this.universesByRow(year);
    const subs = this.subsidiariesWorth(byRow, seed);
    const own = byRow.get(this.id) ?? 0;
    return { net: this.netWith(own, seed) + subs, holdings: own + this.libraryValue(seed) + subs };
  }

  /** The company's worth as a price: its net worth, never below 0. Buying a media group buys its subsidiaries too. */
  value(year: number, seed = 0): number {
    return Math.max(0, this.worth(year, seed).net);
  }

  /** What its lenders could take beyond the cash in hand: a closure sells exactly these (insolvency.ts closeStudio). */
  holdings(year: number, seed = 0): number {
    return this.worth(year, seed).holdings;
  }

  /** How hard the owner holds this company: its most prized living universe anywhere in the subtree sets it, 0.15 with none held. */
  reluctance(): number {
    const protect = Math.max(0, ...this.subtreeHeads.map((k) => familyProtectiveness(this.r, k)));
    return clamp(0.15 + 0.004 * protect, 0.15, 0.65);
  }

  /**
   * What a buyer offers for this company. The player offers the value. A rival studio offers what the company is
   * worth to it: its net worth, plus what it would make more of the earning part (holdings) by running it better
   * than the holder does (its distribution leverage and marketing push against the holder's, and whether it makes
   * films of this size), capped at its own cash, and nothing unless it would run it clearly better. Cash is cash to
   * anyone, so only the holdings are scaled: a company that owes more than it holds can still be worth buying to a
   * better owner (companies-plan §4.2), and a cash pile is never worth more than itself. A media group buying, or
   * being bought, is not a film-size question: the group buys the company, its subsidiaries keep making the films.
   */
  bidFor(buyer: number, year: number, seed = 0): number {
    return this.bidAt(buyer, this.worth(year, seed), seed);
  }

  /** bidFor at a worth (and coordination loads) already worked out, so a caller asking many buyers prices the company once. */
  bidAt(buyer: number, worth: Worth, seed = 0, loads?: Coordination): number {
    if (buyer === PLAYER || buyer === this.id) return Math.max(0, worth.net);
    return Math.max(0, Math.min(this.uncappedBidAt(buyer, worth, seed, loads), this.r.studios.get('cash', buyer)));
  }

  /**
   * What a buyer would offer with unlimited cash: bidFor before the buyer's cash caps it, and nothing unless the gain
   * is clearly more (at least 1.1x). This is what a studio borrows against when it buys on credit (game/debt.ts
   * acquisition borrowing): it borrows the shortfall to this price, not to whatever its cash happens to cap the bid at.
   */
  uncappedBidFor(buyer: number, year: number, seed = 0): number {
    return this.uncappedBidAt(buyer, this.worth(year, seed), seed);
  }

  /**
   * uncappedBidFor at a worth already worked out. Less what running the company would cost the buyer for as long as
   * it owns it (§3 running cost, §4.3): one more company to coordinate is worth less to a buyer that already runs many.
   */
  private uncappedBidAt(buyer: number, worth: Worth, seed: number, loads?: Coordination): number {
    if (buyer === PLAYER || buyer === this.id) return Math.max(0, worth.net);
    const gain = this.gain(buyer, seed);
    if (gain < 1.1) return 0;
    const added = addedRunningCost(seed, loads ?? coordinationLoads(this.r), buyer, this.id);
    return Math.max(0, worth.net + worth.holdings * (gain - 1) - runningCostWorth(seed, added));
  }

  /**
   * What this company is worth to the owner it has now (§4.4): its net worth, plus what the owner's distribution adds
   * to its holdings (the same gain a buyer would count), less what running it costs the owner. Below what an outside
   * buyer would pay, it is worth more to someone else.
   */
  worthToOwner(worth: Worth, seed: number, loads: Coordination): number {
    const owner = this.owner;
    if (owner < 0) return worth.net;
    return worth.net + worth.holdings * (this.gain(owner, seed) - 1) - runningCostWorth(seed, savedRunningCost(seed, loads, owner, this.id));
  }

  /** What this company pays a year to run the companies directly under it (§3). */
  runningCost(seed: number, loads: Coordination = coordinationLoads(this.r)): number {
    return coordinationCost(seed, loads.companies[this.id] ?? 0, loads.spend[this.id] ?? 0);
  }

  /**
   * What a rival would do better with this company than its holder does: its distribution
   * leverage and marketing push against the holder's, times 0.6 when it makes films of
   * another size. It does not depend on the company's value.
   */
  gain(buyer: number, seed = 0): number {
    const buyerKind = this.r.studios.get('kind', buyer);
    const bt = studioTendencies(seed, buyer, buyerKind);
    const ht = studioTendencies(seed, this.id, this.kind);
    const fit = !makesFilms(buyerKind) || !makesFilms(this.kind) || budgetOverlap(buyerKind, this.kind);
    return (bt.distributionLeverage * Math.pow(bt.marketingPush, 0.25)) / (ht.distributionLeverage * Math.pow(ht.marketingPush, 0.25))
      * (fit ? 1 : 0.6);
  }

  /** The price-scaled chance this company sells at this price and value, with the flipper premium when the buyer is the player or one of their studios, and the seller's own distress: a seller deep in its own defaults holds the next company less hard (game/tendencies.ts distressSaleShift, the same 0.02-per-count shape as flipReluctance). `sellerDefaults` is the selling owner's own debtDefaults, 0 when unknown. saleChance already clamps its output to [0, 1], so no clamp is needed here: a seller at the full 0.20 shift sells with certainty at full price, which is the shift's smooth endpoint. */
  saleChanceAt(price: number, value: number, flips = 0, sellerDefaults = 0): number {
    return saleChance(price, value, this.reluctance() + flipReluctance(flips) - distressSaleShift(sellerDefaults));
  }

  /** This kind's library share this world: of a film's first-run rentals, how much its studio keeps as library. A group has none of its own. */
  libraryShare(seed: number): number {
    return kindBooks(seed, this.kind).libraryShare;
  }

  /** One year of this company's library: what it pays this year, and what is left of it for next year. */
  libraryYear(seed: number): { income: number; next: number } {
    return libraryYear(this.library, libraryDecayFor(worldBooks(seed).libraryDecay, this.libraryStay));
  }

  /** This kind's overhead rate this year, jittered within its range. A group spends nothing on films, so the rate meets no spend (see overhead). */
  overheadRate(seed: number, year: number): number {
    return overheadRate(seed, this.kind, this.id, year);
  }

  /** This company's overhead this year: the jittered rate on what it spent making films last year, floored at 0.5% of its operating floor. A media group has no floor, so it pays no overhead at all: it spends nothing and holds no reserve. */
  overhead(seed: number, year: number, spendLast: number): number {
    return studioOverhead(seed, this.kind, this.id, year, spendLast, this.operatingFloor);
  }
}

/**
 * A Studio is a Company that makes films: it has a slate, a library of its own films, and
 * the film economics (library share, overhead on what it spent) that come with making them.
 */
export class Studio extends Company {
  override get makesFilms(): boolean { return true; }
}

/**
 * A MediaGroup is a Company that makes no films and owns a subtree of studios that do. It
 * has no library of its own and no slate of its own to steer — its strategy is its
 * subsidiaries' (OwnerSetStrategy fans out to them): it lives on what its subsidiaries pay
 * up, and its worth is its consolidated books, its own cash plus every studio under it.
 */
export class MediaGroup extends Company {
  override get makesFilms(): boolean { return false; }
  override get filmsPerYear(): number { return 0; }
  /**
   * A media group has no operating floor and no ceiling: 0. It keeps no reserve before
   * paying out, servicing debt, or paying overhead, whatever it holds. Payout, overhead
   * and the debt service reserve all run off its actual cash, not a floor derived from
   * its kind's $2,000M starting cash, so a founded empty group pays the player out of
   * the $150M it starts with instead of hoarding behind a reserve it never had, and a
   * big bought group pays out of everything it holds instead of stopping at a cap.
   */
  override get operatingFloor(): number { return 0; }
  /** The cash the whole chain holds: the group's own cash plus every subsidiary's. */
  get consolidatedCash(): number {
    return this.subtree.reduce((sum, c) => sum + c.cash, 0);
  }
  /** The library the whole chain holds: the group's own (none) plus every subsidiary's. */
  get consolidatedLibrary(): number {
    return this.subtree.reduce((sum, c) => sum + c.library, 0);
  }
}
