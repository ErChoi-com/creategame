/**
 * design/companies-plan.md §3 ("Down") and §4.5, studio-economy-plan §3 (user 2026-12-09): a company that owes more
 * than it can repay closes unless its owner pays the gap. One module for the whole rule: the shortfall test, the
 * owner's rescue, the closure, and the two answers a player who owns the company is asked to choose between.
 * The yearly books (yearly.ts) apply it; an NPC owner pays when it has the cash and the library is worth more.
 */
import { studioName } from '../core/names.ts';
import { Purpose, stream } from '../core/rng.ts';
import type { ActionView, Cost } from '../core/interfaces.ts';
import { isOpen, ownerOf } from '../studio/companies.ts';
import { money } from '../story/money.ts';
import { WorldAction, costWords } from './actions.ts';
import { addCash, setCash } from './cash.ts';
import { Company } from './company.ts';
import { bestBuyerForStudio, isPlayerOwned, studioActors, transferStudio } from './company_sale.ts';
import { writeOffDebt } from './debt.ts';
import type { WorldDraft } from './draft.ts';
import { bidFor, transferFranchise } from './franchise_sale.ts';
import { player } from './inbox.ts';
import { killProject } from './market.ts';
import { STAGE, yearOf, type World } from './world.ts';

/**
 * What a company owes past what it can repay (studio-economy-plan §3, companies-plan §4.1): its net debt (borrowed
 * principal plus any overdraft, less cash in hand) against everything its lenders could take — what its library will
 * still earn, its universes and the companies it owns (Company.holdings). `short` above 0 means it cannot repay.
 * Before 2026-12-11 only the library counted, so a studio owning a $95M label was closed over a $7M gap.
 */
export function studioShortfall(d: World | WorldDraft, st: number, seed: number, year: number): { debt: number; worth: number; short: number } {
  const worth = Company.forRow(d, st).holdings(year, seed);
  const debt = Math.max(0, d.studios.get('debt', st)) - d.studios.get('cash', st);
  return { debt, worth, short: debt - worth };
}

/**
 * Insolvency de minimis (borrowing-cycle fix, 2026-12-10, round 3): a shortfall that is
 * dust relative to the studio's own scale is not insolvency. Same family as the miss de
 * minimis (game/debt.ts DEBT_MISS_DE_MINIMIS): no real company is declared insolvent
 * over 0.5% of its capitalization. Round 2 had 30 bankruptcies, ~25 of them newborn
 * blockbusters dying 1–2 years after founding on exactly $7.5M debt with $0 library —
 * 0.5% of a blockbuster's $1,500M starting cash, a residual left after repossession took
 * the rest, not a company in distress. The threshold is 1% of the studio's operating
 * floor (its kind's starting cash), with a $50k floor so a media group (floor 0) still
 * has a threshold. It must not save genuinely distressed studios: a shortfall above 1%
 * of scale still triggers, whatever the kind — a $7.5M gap on an indie ($20M floor,
 * threshold $0.2M) is material and still closes it. Applied only at the yearly
 * insolvency trigger (yearly.ts); studioShortfall itself stays a pure measurement, so a
 * rescue the player was already asked about still prices the full gap.
 */
export const INSOLVENCY_DE_MINIMIS_FRACTION = 0.01;
export const INSOLVENCY_DE_MINIMIS_FLOOR = 0.05;
export function insolvencyDeMinimis(startCash: number): number {
  return Math.max(INSOLVENCY_DE_MINIMIS_FLOOR, INSOLVENCY_DE_MINIMIS_FRACTION * Math.max(0, startCash));
}

/**
 * The one way an owner keeps a company out of bankruptcy (companies-plan §3, "Down"): it pays the gap its library
 * cannot cover into the company's cash. `payer` is the owning company, or -1 for the player paying from their own
 * pocket. Whether the owner is willing is the caller's question (an NPC owner's rule in yearly.ts, the player's answer).
 */
export function rescueStudio(d: WorldDraft, st: number, payer: number, short: number, year: number): void {
  const s = d.studios;
  const pid = player(d).id;
  if (payer >= 0) addCash(d, 'studio', payer, -short);
  else addCash(d, 'person', pid, -short);
  addCash(d, 'studio', st, short);
  // The rescue is a fact about the owner (game/tendencies.ts rescueChance): an NPC owner
  // counts it on its own row (STUDIOS ownerRescues), so the next gap it faces is judged
  // with its rescue history in view. The player chooses each rescue themselves, so
  // theirs is never counted here.
  if (payer >= 0 && !isPlayerOwned(s, payer)) s.set('ownerRescues', payer, s.get('ownerRescues', payer) + 1);
  const r1 = Math.round(short * 10) / 10;
  if (payer >= 0) d.emit('company_rescued', [...new Set([...studioActors(s, st, pid), ...studioActors(s, payer, pid)])], { studio: st, owner: payer, year, paid: r1 });
  // The event's owner is the player's person id, not a studio id.
  else d.emit('company_rescued', [pid], { studio: st, owner: pid, year, paid: r1, playerOwned: 1 });
}

/**
 * The one way a company closes (companies-plan §4.5; user 2026-12-09: a studio that owes more than it can repay
 * shuts down unless its owner pays to keep it). Its lenders take the library and write off the rest, a default and
 * a bankruptcy on its record. Its films not yet shooting collapse through the usual path (killProject, then
 * release() frees the cast and refunds any money you put in); films already shooting finish and come out. Its series
 * go to the best bidder through the one sale path, or end. The companies it owned go up for sale first through the
 * one company-sale path, and what finds no buyer goes free. The row stays, so its films keep the studio that made them.
 *
 * Order matters for the freeze (core/store.ts): a closed row takes no more writes, so `closed` is stamped LAST,
 * after every write the closure itself must make — the sale-off, the zeroing, the cut links. The series and
 * subsidiary sales happen while the studio still reads open, so their proceeds land on its cash and are then
 * zeroed to the lenders below; a subsidiary's own sale suppresses the seller credit outright (collapse context),
 * so nothing ever reaches the player from a collapse sale.
 */
export function closeStudio(d: WorldDraft, st: number, year: number, seed: number, debt: number, worth: number): void {
  const s = d.studios;
  // Letting it close is a fact about the owner (game/tendencies.ts rescueChance), counted
  // before the link is cut below: an NPC owner counts it on its own row (STUDIOS
  // ownerLetClose). A player-owned studio's closure is the player's own choice (or their
  // inability to pay), never counted here.
  const closingOwner = ownerOf(s, st);
  const wasPlayerOwned = isPlayerOwned(s, st);
  if (!wasPlayerOwned && closingOwner >= 0) s.set('ownerLetClose', closingOwner, s.get('ownerLetClose', closingOwner) + 1);
  // The event names the player while they still own it: after this, nobody does.
  const actors = studioActors(s, st, player(d).id);
  collapseUnmade(d, st);
  sellSubsidiaries(d, st, year, seed, true);
  for (let t = 0; t < s.size; t++) if (ownerOf(s, t) === st) { s.set('owner', t, 0); s.set('since', t, year); }
  sellSeries(d, st, year, seed);
  // Then the lenders take what is left: the library, and the cash the sales brought in; the rest is written off.
  s.set('owner', st, 0);
  s.set('playerOwned', st, 0);
  s.set('library', st, 0);
  writeOffDebt(d, 'studio', st);
  setCash(d, 'studio', st, 0);
  s.set('closed', st, year);
  d.emit('studio_bankrupt', actors, { studio: st, year, debt: Math.round(debt * 10) / 10, worth: Math.round(worth * 10) / 10 });
}

/** Its companies go up for sale first, one at a time through the one sale path, while they still belong to it:
 * each sale re-stamps that company's owner to the buyer, and its subtree rides with it, so the loop never
 * touches the same company twice. At a collapse the price goes to the lenders offstage (collapse context: no
 * seller credit), and what finds no buyer is left for the free loop in closeStudio. A voluntary owner closure
 * (game/owner_closure.ts) reuses this with collapse=false: the price lands on the closing row, and the debt
 * branch there decides whether it is swept to the parent or zeroed to the lenders. */
export function sellSubsidiaries(d: WorldDraft, st: number, year: number, seed: number, collapse: boolean): void {
  const s = d.studios;
  for (let t = 0; t < s.size; t++) {
    if (ownerOf(s, t) !== st) continue;
    const best = bestBuyerForStudio(d, t, year, seed);
    if (best) transferStudio(d, t, best.buyer, year, stream(seed, Purpose.companies, t, year, 7), { playerId: player(d).id, cause: -1, seed, collapse });
  }
}

/** Its films not yet shooting collapse; films already shooting finish and come out. */
export function collapseUnmade(d: WorldDraft, st: number): void {
  const f = d.films;
  for (const film of d.field('live')) {
    const stage = f.get('stage', film);
    if (f.get('studio', film) === st && (stage === STAGE.development || stage === STAGE.casting || stage === STAGE.booked)) killProject(d, film, 'studio_closed');
  }
}

/** Its series go to the best open bidder through the one sale path; what finds no buyer ends with it. */
export function sellSeries(d: WorldDraft, st: number, year: number, seed: number): void {
  const fr = d.franchises;
  const ctx = { playerId: -1, cause: -1, seed };
  for (let k = 0; k < fr.size; k++) {
    // A series you own stays yours wherever it was made; a universe is sold whole, at its head (§9.6).
    if (fr.get('studio', k) !== st || fr.get('playerOwned', k) || fr.get('parent', k) || !fr.get('alive', k)) continue;
    const best = bestBidder(d, k, st, year, seed);
    if (best >= 0) transferFranchise(d, k, best, year, stream(seed, Purpose.franchise, k + 200000, year), ctx);
  }
  for (let k = 0; k < fr.size; k++) if (fr.get('studio', k) === st && !fr.get('playerOwned', k)) fr.set('alive', k, 0);
}

/** The open company that bids most for a series, or -1. */
function bestBidder(d: WorldDraft, k: number, seller: number, year: number, seed: number): number {
  let best = -1, bestBid = 0;
  for (let b = 0; b < d.studios.size; b++) {
    if (b === seller || !isOpen(d.studios, b)) continue;
    const bid = bidFor(d, k, year, b, seed);
    if (bid > bestBid) { best = b; bestBid = bid; }
  }
  return best;
}

/**
 * A studio of yours owes more than it can repay (companies-plan §3 "Down", user 2026-12-09): pay the gap its library
 * cannot cover and keep it open. The money comes from the company of yours that owns it, else from your own cash.
 */
export class RescueStudio extends WorldAction {
  readonly key = 'rescue_studio';
  readonly id: string;
  constructor(readonly studio: number) { super(); this.id = `company:rescue:${studio}`; }
  private payer(w: World | WorldDraft): number {
    const up = w.studios.get('owner', this.studio) - 1;
    return up >= 0 && isPlayerOwned(w.studios, up) ? up : -1;
  }
  private gap(w: World): number { return Math.max(0, studioShortfall(w, this.studio, w.seed, yearOf(w.q)).short); }
  override cost(w: World): Cost { return { quarters: 0, money: this.payer(w) < 0 ? this.gap(w) : 0 }; }
  override blocked(w: World): string | null {
    if (!isPlayerOwned(w.studios, this.studio) || !isOpen(w.studios, this.studio)) return 'It is no longer yours.';
    const up = this.payer(w);
    const cash = up >= 0 ? w.studios.get('cash', up) : w.people.get('cash', w.player.id);
    return cash < this.gap(w) ? `Requires ${money(this.gap(w))}${up >= 0 ? ` in ${studioName(w.seed, up)}’s cash` : ' in personal cash'}.` : null;
  }
  describe(w: World): ActionView {
    const name = studioName(w.seed, this.studio);
    const { debt, worth } = studioShortfall(w, this.studio, w.seed, yearOf(w.q));
    const up = this.payer(w);
    return {
      id: this.id, group: 'company', label: `Pay ${money(this.gap(w))} to keep ${name} open`,
      detail: `${name} owes ${money(debt)}, and its films, series and companies are worth about ${money(worth)}. Its lenders will close it unless the gap is paid${up >= 0 ? `, from ${studioName(w.seed, up)}’s cash` : ', from your own pocket'}.`,
      cost: up >= 0 ? 'free' : costWords(this.cost(w)),
    };
  }
  apply(d: WorldDraft): void {
    const year = yearOf(d.field('q'));
    const { short } = studioShortfall(d, this.studio, d.field('seed'), yearOf(d.field('q')));
    if (short > 0) rescueStudio(d, this.studio, this.payer(d), short, year);
  }
}

/** Let a studio of yours that cannot repay close: its lenders take the library, and it is no longer yours. */
export class LetStudioClose extends WorldAction {
  readonly key = 'let_studio_close';
  readonly id: string;
  constructor(readonly studio: number) { super(); this.id = `company:close:${studio}`; }
  describe(w: World): ActionView {
    const name = studioName(w.seed, this.studio);
    return { id: this.id, group: 'company', label: `Let ${name} close`, detail: `Its lenders take the film library and write off the rest. Its unmade films fall through, its series are sold or end, and it is no longer yours. Another studio may buy it first instead, in which case the price comes to you.`, cost: 'free' };
  }
  apply(d: WorldDraft): void {
    const { debt, worth, short } = studioShortfall(d, this.studio, d.field('seed'), yearOf(d.field('q')));
    // Paid off in the meantime (a sale, a hit): there is nothing to close for.
    if (short > 0 && isOpen(d.studios, this.studio)) {
      // Letting it close is the choice not to rescue it — but before the lenders close it,
      // the best buyer gets the same distressed-sale chance an NPC-owned studio gets
      // (yearly.ts): a sale puts the price in your pocket instead of nothing. Only with no
      // buyer, or a refused sale, does it close.
      const year = yearOf(d.field('q'));
      const seed = d.field('seed');
      const best = bestBuyerForStudio(d, this.studio, year, seed);
      if (!best || transferStudio(d, this.studio, best.buyer, year, stream(seed, Purpose.companies, this.studio, year, 6), { playerId: player(d).id, cause: -1, seed, failing: !best.alternative }) !== 'sold') closeStudio(d, this.studio, year, seed, debt, worth);
    }
  }
}
