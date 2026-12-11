/**
 * design/companies-plan.md §4.5 — voluntary owner closure (iteration-log 2026-12-10, replacing the rejected divestiture):
 * an NPC owner — a studio or a media group, kind 5 — can close one of its own subsidiaries
 * when that subsidiary is a chronic loser, instead of carrying it forever via covers and
 * rescues or waiting for insolvency. At closure the parent DECIDES:
 *
 *   Assets: keep/transfer them to the parent itself OR to another subsidiary of the same
 *   owner (the closing studio's unreleased films and living series move to the destination,
 *   its library moves with them, and its direct subsidiaries are re-parented there via the
 *   same assign the player uses, reparentStudio's owner/since stamp), OR sell them through
 *   the existing sale paths (subsidiaries via bestBuyerForStudio/transferStudio, series via
 *   the sellSeries shape), OR discard them (library zeroed, series ended, subsidiaries freed).
 *   Debt: assume it entirely onto the parent's books (the amount AND its agreed terms —
 *   pay-by year, rate, missed count, renegotiation flag — move to the parent), OR leave it
 *   to closure resolution (the cleanout behaviour: assets sold to cover, remainder written
 *   off as a default in history).
 *
 * Everything here is a percentage chance, never a binary gate: the trigger grows smoothly
 * with how costly the subsidiary is and with the owner's let-close lean — and only through
 * material debt against the library's value (ownerCloseChance's distress factor), so a
 * debt-free studio is never closed over small misses — the disposition is a smooth weighted
 * draw over tracked state, and the debt decision is a smooth chance.
 * The yearly review runs in yearly.ts, after the year's books, at the same yearly cadence
 * as the insolvency/rescue check. It skips player-owned subsidiaries: the player decides
 * for their own via the CloseCompany action (playeractions.ts), which reuses this same
 * closeSubsidiary path — one disposition code, not a separate copy.
 *
 * Closure semantics follow the bankruptcy cleanout (game/insolvency.ts closeStudio): `closed`
 * is stamped LAST, after every write the closure itself must make, because the store guard
 * (core/store.ts) drops writes to a closed row; a voluntarily closed studio starts no new
 * films, including franchise sequels (market.ts newFilm/newSequel, production.ts
 * startSeries/franchiseAfter); in-flight films still finish, and with a keep disposition
 * they finish under the destination, so their release money lands there instead of going
 * to the lenders offstage. Released films keep the studio that made them: history is not
 * rewritten, only unreleased films move.
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream, type Rng } from '../core/rng.ts';
import { isOpen, ownerOf } from '../studio/companies.ts';
import { makesFilms } from '../studio/studios.ts';
import { addCash, setCash } from './cash.ts';
import { Company } from './company.ts';
import { isPlayerOwned, playerControls, studioActors } from './company_sale.ts';
import { writeOffDebt } from './debt.ts';
import type { WorldDraft } from './draft.ts';
import { collapseUnmade, sellSeries, sellSubsidiaries } from './insolvency.ts';
import { player } from './inbox.ts';
import { rescueLean } from './tendencies.ts';
import { STAGE, yearOf } from './world.ts';

/** What the parent does with a closing subsidiary's assets. */
export type AssetDisposition = 'keep' | 'sell' | 'discard';

/** One closure decision: what happens to the assets, where the kept ones go, and whether the parent takes the debt. */
export interface ClosureDisposition {
  /** keep: move films/series/library/subsidiaries to `destination`; sell: sell subs and series, discard the library; discard: end/free/zero everything. */
  readonly assets: AssetDisposition;
  /** Where kept assets go: the parent, or a sibling subsidiary of the same owner. -1 = the parent. Ignored unless assets is 'keep'. */
  readonly destination: number;
  /** True: the parent takes the whole loan, amount and terms; false: closure resolution (cleanout). */
  readonly assumeDebt: boolean;
}

/**
 * How costly this subsidiary is to its owner, 0 and up, from tracked state only: the debt
 * against what its library will still earn, the losses its films usually show, and its
 * defaults. A healthy subsidiary scores near 0; a studio owing twice its library's worth
 * while losing money on every film scores past 1. No cover counter exists to read — covers
 * are events, not stored state — so the debt the covers were paying for stands in for
 * them: a subsidiary that keeps needing cover keeps owing.
 *
 * This is the RAW cost signal: the defaults and sustained-loss terms in it do NOT by
 * themselves close anything. ownerCloseChance scales the whole chance by the distress
 * factor (debt vs library value), so a debt-free studio's costliness — however many
 * small misses or bad quarters it has — never turns into a closure: minor loans are
 * fixed by paying them, a penalty and a credit cutoff (levers 1, 2 and 4, plus the
 * historyFactor), not by liquidating the company. Liquidation is for genuine distress
 * only: debt large against what the company is worth.
 *
 * The loss term reads usualRoi, not usualResult: usualResult is the blend of |profit|
 * per film (production.ts release: blendUsual(..., Math.abs(profit))), so it can never
 * be negative and the old usualResult < 0 term was always zero — the chronic-losing
 * signal never fired. usualRoi is the same record as a ratio (breakeven 1.0), blended at
 * 0.1 a release, so it leans on about the studio's last twenty films: sustained losing,
 * not one quarter's ROI. Its weight 0.8 is the old loss (0.5) plus roiDrag (0.3) combined,
 * now on the one term that actually moves. Defaults weigh 0.05 each up to 10 counted
 * (max 0.5): the hard record of chronic trouble, so a serial defaulter stands out even
 * when its debt and ROI look middling.
 */
export function subsidiaryCostliness(d: WorldDraft, st: number, seed: number): number {
  const s = d.studios;
  const debt = Math.max(0, s.get('debt', st));
  const library = Company.forRow(d, st).libraryValue(seed);
  const debtBurden = clamp(debt / Math.max(1, library), 0, 2);
  const roi = s.get('usualRoi', st);
  const perf = roi > 0 && roi < 1 ? clamp(1 - roi, 0, 1) : 0;
  const defaults = 0.05 * clamp(s.get('debtDefaults', st), 0, 10);
  return 0.5 * debtBurden + 0.8 * perf + defaults;
}

/**
 * The yearly chance an owner closes this subsidiary: a base 0.5% a year for a healthy one —
 * essentially never — rising 30 points per unit of costliness, shifted by the owner's lean
 * (a rescuer closes less readily, an owner that has only ever let studios close more so),
 * capped at 60%: a chronic loser becomes likely over years, never certain in any one year.
 *
 * The whole rate scales DOWN with the library's present value (libraryScale =
 * 250 / (250 + library)): a library is the reason to keep a studio, not to close it, so
 * a studio with a multi-billion library almost never closes for being "costly" while a
 * thin-library chronic loser still faces the full rate. At $0 library the scale is 1;
 * at $100M it is 0.71; at $2,000M it is 0.11. The floor is 0.05% a year (was 0.2%): with
 * the scale, a huge-library healthy studio's chance is ~0.05%/yr, about 2% over forty
 * years, while a true chronic loser with a small library sits far above the floor, so
 * the floor never has to carry it.
 *
 * CORRECTION 2026-12-10 (round-1 sim: 12 voluntary closures, 11 by Albatross, ALL debt
 * $0, libraries up to $7,189.5M — every one a misfire): the whole chance is now ALSO
 * scaled by a smooth distress factor, debt against library value —
 * distress = clamp(debt / library, 0, 1) — 0 when debt-free, 1 when debt is at least the
 * library's present value, linear between. The round-1 fault was the defaults term
 * (up to 0.5 of costliness): small misses accumulated into closure risk even for a
 * debt-free, library-rich studio — at $2,000M library that was still ~1.7%/yr, ~50%
 * over forty years. Real lenders do NOT liquidate a whole company over minor loans:
 * liquidation / restructuring / sale is for GENUINE distress only — debt large relative
 * to the company's value, insolvency, no cash and no library to cover it. For a minor
 * loan the realistic response is the borrower pays it from cash, or the lender takes
 * the small collateral slice and charges a penalty, and cuts off further credit — which
 * is what levers 1, 2 and 4 plus the existing credit cutoff (historyFactor) already do.
 * So the defaults and sustained-loss terms now count ONLY through material debt: a
 * debt-free studio sits at the 0.05%/yr floor no matter how many small misses or bad
 * quarters it has, and a studio owing half its library's value faces half the old rate.
 * No binary gate: the factor is continuous in debt, a true chronic loser with debt at
 * 2× its library still faces the full rate (distress 1), and the 60% cap means no
 * single year is ever certain. The lean term is inside the scaling too, so a
 * let-close owner's disposition cannot close a debt-free studio either.
 *
 * Worked examples (neutral lean):
 * - Healthy $2,000M-library studio, debt $0, 10 defaults, usualRoi 0.6 (perf 0.4):
 *   costliness = 0 + 0.8×0.4 + 0.5 = 0.82, distress = 0, chance = floor 0.0005
 *   (0.05%/yr, ~2% over forty years). Round 1 gave this studio ~1.7%/yr.
 * - Chronic loser, $100M library, $200M debt, usualRoi 0.6, 12 defaults:
 *   costliness = 0.5×2 + 0.8×0.4 + 0.5 = 1.82, distress = 1, libraryScale 0.71,
 *   chance ≈ 0.71 × (0.005 + 0.30×1.82) ≈ 39%/yr, ~92% within five years —
 *   unchanged from round 1: the true loser still closes.
 * - Same loser, $100M debt against a $200M library: distress 0.5, costliness 1.07,
 *   libraryScale 0.56, chance ≈ 0.5 × 0.56 × (0.005 + 0.30×1.07) ≈ 9%/yr — the
 *   smooth middle: material but not yet fatal debt, a real chance over years.
 */
export function ownerCloseChance(costliness: number, rescues: number, letClose: number, libraryValue: number, debt: number): number {
  const libraryScale = 250 / (250 + Math.max(0, libraryValue));
  const distress = clamp(Math.max(0, debt) / Math.max(1, libraryValue), 0, 1);
  return clamp(distress * (libraryScale * (0.005 + 0.30 * costliness) - 0.08 * rescueLean(rescues, letClose)), 0.0005, 0.6);
}

/**
 * The chance the parent assumes the closing subsidiary's debt outright: a rescuer-leaning
 * owner with the cash to cover it usually does; one that cannot cover it, or that has only
 * ever let studios close, usually leaves it to closure resolution. 5% to 95%: never
 * certain either way.
 */
export function assumeDebtChance(parentCash: number, debt: number, library: number, rescues: number, letClose: number): number {
  const cover = parentCash / (parentCash + Math.max(0, debt) + 1);
  const debtShare = Math.max(0, debt) / (Math.max(0, debt) + Math.max(0, library) + 1);
  return clamp(0.5 + 0.25 * rescueLean(rescues, letClose) + 0.25 * cover - 0.25 * debtShare, 0.05, 0.95);
}

/** A weighted draw over [name, weight] pairs, by the rng's own float: the same shape as market.ts pickWeighted, local so this module does not import the slate. */
function weightedDraw(r: Rng, items: readonly [string, number][]): string {
  const total = items.reduce((sum, [, w]) => sum + Math.max(0, w), 0);
  if (!(total > 0)) return items[0]![0];
  let u = r.float() * total;
  for (const [name, w] of items) {
    u -= Math.max(0, w);
    if (u <= 0) return name;
  }
  return items[items.length - 1]![0];
}

/**
 * What the parent does with the assets: a weighted draw, never a hard rule. Keeping grows
 * with the library's share of what the subsidiary is (library against debt): a library
 * worth keeping is kept. Selling grows as the library thins against the debt: something
 * is still worth selling. Discarding grows with the debt's share: when the subsidiary is
 * mostly debt, the parent takes the clean break. The owner's lean nudges it — a rescuer
 * keeps more, a closer discards more — by the same ±0.08 shape as the trigger.
 */
export function chooseAssetDisposition(d: WorldDraft, st: number, owner: number, seed: number, r: Rng): AssetDisposition {
  const s = d.studios;
  const library = Company.forRow(d, st).libraryValue(seed);
  const debt = Math.max(0, s.get('debt', st));
  const libShare = library / (library + debt + 5);
  const debtShare = debt / (debt + library + 1);
  const lean = rescueLean(s.get('ownerRescues', owner), s.get('ownerLetClose', owner));
  const keep = 0.4 + libShare + 0.08 * lean;
  const sell = 0.3 + 0.6 * (1 - libShare);
  const discard = 0.1 + 0.8 * debtShare - 0.08 * lean;
  return weightedDraw(r, [['keep', keep], ['sell', sell], ['discard', discard]]) as AssetDisposition;
}

/**
 * Where kept assets go: the parent, or one of its other open subsidiaries — a weighted draw
 * over the parent and every open sibling, each weighted by 1 plus its cash in $100M units,
 * so the destination is usually the best-resourced holder under the same owner, but a
 * smaller sibling still sometimes takes the library. The closing studio itself is never a
 * candidate.
 */
export function chooseKeepDestination(d: WorldDraft, st: number, owner: number, r: Rng): number {
  const s = d.studios;
  const candidates: [number, number][] = [[owner, 1 + Math.max(0, s.get('cash', owner)) / 100]];
  for (let t = 0; t < s.size; t++) {
    if (t === st || t === owner || ownerOf(s, t) !== owner || !isOpen(s, t)) continue;
    candidates.push([t, 1 + Math.max(0, s.get('cash', t)) / 100]);
  }
  return Number(weightedDraw(r, candidates.map(([id, w]) => [String(id), w] as [string, number])));
}

/** The full disposition for one closure: the asset draw, the destination when keeping, and the debt draw. */
export function chooseDisposition(d: WorldDraft, st: number, owner: number, seed: number, r: Rng): ClosureDisposition {
  const assets = chooseAssetDisposition(d, st, owner, seed, r);
  const destination = assets === 'keep' ? chooseKeepDestination(d, st, owner, r) : -1;
  const s = d.studios;
  const assumeDebt = r.chance(assumeDebtChance(
    Math.max(0, s.get('cash', owner)), Math.max(0, s.get('debt', st)),
    Company.forRow(d, st).libraryValue(seed),
    s.get('ownerRescues', owner), s.get('ownerLetClose', owner),
  ));
  return { assets, destination, assumeDebt };
}

/**
 * Move a loan from the closing subsidiary onto its parent's books. When the parent holds no
 * conflicting loan, the parent takes the amount AND the loan's agreed terms — pay-by year,
 * rate, missed count, renegotiation flag. When the parent already has a loan, the amounts
 * add and the parent keeps its EXISTING terms: the two loans were agreed separately, and
 * re-pricing the parent's old money on the subsidiary's terms (or the reverse) would rewrite
 * an agreement neither side made; the combined balance is then serviced at the parent's rate
 * to the parent's pay-by year. History columns (borrowedTot/repaidTot) do not move: they are
 * the closed row's record, and the parent's own credit history is judged on its own record.
 */
function assumeLoan(d: WorldDraft, st: number, owner: number): number {
  const s = d.studios;
  const amount = Math.max(0, s.get('debt', st));
  if (!(amount > 0)) return 0;
  const parentDebt = Math.max(0, s.get('debt', owner));
  if (parentDebt <= 0) {
    s.set('debt', owner, amount);
    s.set('debtDue', owner, s.get('debtDue', st));
    s.set('debtRate', owner, s.get('debtRate', st));
    s.set('debtMissed', owner, s.get('debtMissed', st));
    s.set('debtReneg', owner, s.get('debtReneg', st));
  } else {
    s.set('debt', owner, parentDebt + amount);
  }
  return amount;
}

/** The open film-making company directly under `parent`, other than `except`, with the most cash; -1 if none. */
function filmMakerUnder(d: WorldDraft, parent: number, except: number): number {
  const s = d.studios;
  let best = -1;
  for (let t = 0; t < s.size; t++) {
    if (t === except || ownerOf(s, t) !== parent || !isOpen(s, t) || !makesFilms(s.get('kind', t))) continue;
    if (best < 0 || s.get('cash', t) > s.get('cash', best)) best = t;
  }
  return best;
}

/**
 * The one voluntary closure, shared by the NPC yearly review and the player's CloseCompany
 * action: the same disposition code, not a separate copy. `owner` is the closing studio's
 * owner (-1 when the player owns it directly: then there is no parent to keep assets or
 * assume debt, so a keep falls back to sell and the debt goes to closure resolution).
 *
 * Order matters for the freeze (core/store.ts): everything the closure must write happens
 * while the studio still reads open, and `closed` is stamped LAST. The sale proceeds of a
 * sell disposition land on the closing row first: when the parent assumes the debt they are
 * swept to the parent with the rest of the row's cash (the parent takes the debt, so it
 * takes the cash that covers part of it); when it does not assume, they stay and are zeroed
 * to the lenders with the row, the cleanout behaviour. A keep moves the library with the
 * films and series, so the destination earns what the closing studio's library would have.
 */
export function closeSubsidiary(d: WorldDraft, st: number, owner: number, year: number, seed: number, disp: ClosureDisposition): boolean {
  const s = d.studios;
  if (!isOpen(s, st)) return false;
  const pid = player(d).id;
  // Letting it close is a fact about the owner, counted before the link is cut below — an
  // NPC owner counts it on its own row, exactly as an insolvency closure does. A
  // player-owned studio's closure is the player's own choice, never counted here.
  const closingOwner = ownerOf(s, st);
  const wasPlayerOwned = isPlayerOwned(s, st);
  if (!wasPlayerOwned && closingOwner >= 0) s.set('ownerLetClose', closingOwner, s.get('ownerLetClose', closingOwner) + 1);
  const actors = [...new Set([...studioActors(s, st, pid), ...(owner >= 0 ? studioActors(s, owner, pid) : [])])];
  const debt = Math.max(0, s.get('debt', st));
  const library = Company.forRow(d, st).libraryValue(seed);
  let assets = disp.assets;
  let destination = disp.destination;
  if (assets === 'keep' && destination < 0) destination = owner;
  // A media group makes no films (companies-plan §2), so what it keeps goes to the studio under it that can finish and
  // release them: its open film-making company with the most cash. With none, there is nowhere to keep them.
  if (assets === 'keep' && destination >= 0 && !makesFilms(s.get('kind', destination))) destination = filmMakerUnder(d, destination, st);
  if (assets === 'keep' && (destination < 0 || destination === st || !isOpen(s, destination))) {
    // No live destination to keep anything at: sell what can be sold, discard the rest.
    assets = 'sell';
    destination = -1;
  }

  if (assets === 'keep') {
    // Unreleased films move to the destination and finish under it; released films keep
    // the studio that made them. Living series move whole, heads and members alike; a
    // series the player owns stays theirs wherever it was made. The library moves with
    // them, and the closing studio's direct subsidiaries are re-parented to the
    // destination with the same owner/since stamp the assign path writes.
    const f = d.films;
    for (let film = 0; film < f.size; film++) {
      if (f.get('studio', film) === st && f.get('stage', film) !== STAGE.released) f.set('studio', film, destination);
    }
    const fr = d.franchises;
    for (let k = 0; k < fr.size; k++) {
      if (fr.get('studio', k) === st && fr.get('alive', k) && !fr.get('playerOwned', k)) fr.set('studio', k, destination);
    }
    const lib = s.get('library', st);
    if (lib !== 0) s.set('library', destination, s.get('library', destination) + lib);
    for (let t = 0; t < s.size; t++) {
      if (ownerOf(s, t) === st) { s.set('owner', t, destination + 1); s.set('since', t, year); }
    }
  } else if (assets === 'sell') {
    // Subsidiaries and series go through the existing sale paths; what finds no buyer
    // is freed or ended by those paths' own fallbacks. The library has no standalone
    // sale path, so it is discarded with the row below, as in a cleanout.
    sellSubsidiaries(d, st, year, seed, false);
    sellSeries(d, st, year, seed);
  } else {
    // Discard: the subsidiaries go free, the series end, the library is zeroed below.
    for (let t = 0; t < s.size; t++) if (ownerOf(s, t) === st) { s.set('owner', t, 0); s.set('since', t, year); }
    const fr = d.franchises;
    for (let k = 0; k < fr.size; k++) if (fr.get('studio', k) === st && !fr.get('playerOwned', k)) fr.set('alive', k, 0);
  }
  // Films not yet shooting that are still on the closing studio collapse, as in a
  // cleanout; kept films already moved, so this is a no-op for a keep.
  collapseUnmade(d, st);

  // The debt: assumed onto the parent, amount and terms, with the row's cash swept to the
  // parent alongside it — or left to closure resolution, the lenders taking what is left
  // and the rest written off as a default in history.
  let assumed = 0;
  const parent = owner >= 0 && isOpen(s, owner) ? owner : -1;
  if (disp.assumeDebt && parent >= 0) {
    assumed = assumeLoan(d, st, parent);
    const cash = s.get('cash', st);
    if (cash !== 0) {
      addCash(d, 'studio', parent, cash);
      setCash(d, 'studio', st, 0);
    }
  }
  s.set('owner', st, 0);
  s.set('playerOwned', st, 0);
  s.set('library', st, 0);
  if (assumed > 0) {
    // The loan moved, so the closed row must carry none of it — and no write-off is
    // recorded: the debt was assumed, not defaulted on.
    s.set('debt', st, 0);
    s.set('debtDue', st, 0);
    s.set('debtRate', st, 0);
    s.set('debtMissed', st, 0);
    s.set('debtReneg', st, 0);
  } else {
    writeOffDebt(d, 'studio', st);
    setCash(d, 'studio', st, 0);
  }
  s.set('closed', st, year);
  const r1 = (x: number): number => Math.round(x * 10) / 10;
  d.emit('owner_closed', actors, {
    studio: st, owner, year, disposition: assets,
    destination: assets === 'keep' ? destination : -1,
    debtAssumed: r1(assumed), debt: r1(debt), library: r1(library),
  });
  return true;
}

/**
 * The yearly owner review: every NPC-owned subsidiary of an NPC owner is judged once a
 * year, on its costliness and its owner's lean. Player-owned subsidiaries are never
 * touched here — the player decides for their own via CloseCompany — and neither is a
 * subsidiary anywhere under player control. A studio that closes this year is skipped
 * for the rest of the review, and a parent that just took on a debt is judged on its new
 * books when its next subsidiary comes up.
 */
export function ownerReview(d: WorldDraft, seed: number): void {
  const year = yearOf(d.field('q'));
  const s = d.studios;
  for (let st = 0; st < s.size; st++) {
    if (!isOpen(s, st)) continue;
    const owner = ownerOf(s, st);
    if (owner < 0 || !isOpen(s, owner)) continue;
    if (isPlayerOwned(s, st) || isPlayerOwned(s, owner) || playerControls(d, st)) continue;
    const cost = subsidiaryCostliness(d, st, seed);
    const chance = ownerCloseChance(cost, s.get('ownerRescues', owner), s.get('ownerLetClose', owner), Company.forRow(d, st).libraryValue(seed), Math.max(0, s.get('debt', st)));
    const r = stream(seed, Purpose.companies, st, year, 11);
    if (!r.chance(chance)) continue;
    closeSubsidiary(d, st, owner, year, seed, chooseDisposition(d, st, owner, seed, r));
  }
}
