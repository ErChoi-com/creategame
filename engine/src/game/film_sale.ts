/**
 * part-08 §8.3 and part-10 §10.3, ported from the Python engine's competing bids (actor/studios.py
 * quality_adjusted_bids and quality_adjusted_festival_bids), user 2026-12-09: a film that has finished shooting can
 * be sold. Every other open studio judges it from its own screening, on its own terms (what it would spend selling
 * it, what it keeps of the gross, how much its library keeps earning), and bids what that is worth to it, less what
 * its money would earn waiting for the film to pay. The owner compares the best bid with what the film is worth
 * to itself and keeps it or sells. A studio owing money wants cash sooner, so it values its own film at its loan's
 * rate and sells more readily. When you paid for the film yourself, you are asked.
 *
 * Nothing here is certain: each screening can be off by SCREENING_SPREAD, and nobody sees the film's opening luck
 * until it comes out, so a buyer can overpay for a flop and a seller can let a sleeper go. A series film stays
 * with its series (a series is sold whole, game/franchise_sale.ts), and a TV season is already sold to its network.
 */
import { KINDS } from '../actor/ambition.ts';
import { calculateMarketingShare, calculateRightsShare, expectedOpening, expectedLegs, resolveReception } from '../actor/reception.ts';
import type { ActionView } from '../core/interfaces.ts';
import { studioName } from '../core/names.ts';
import { Purpose, stream } from '../core/rng.ts';
import { clamp } from '../core/util.ts';
import { money } from '../story/money.ts';
import { libraryGain, libraryWorth, worldBooks } from '../studio/books.ts';
import { isOpen, studioTaste } from '../studio/companies.ts';
import { makesFilms, STUDIO_KINDS, studioSizes } from '../studio/studios.ts';
import { calculateStudioFavorability, studioTendencies } from '../studio/tendencies.ts';
import { WorldAction } from './actions.ts';
import { addCash, earn } from './cash.ts';
import { decodeRate } from './debt.ts';
import type { WorldDraft } from './draft.ts';
import { player, pushItem } from './inbox.ts';
import { backEndOf, filmRentals, receptionBasis, SCREENING_SPREAD, type ReceptionBasis } from './production.ts';
import { datedWindow } from './release_dates.ts';
import { goalValue } from '../studio/goals.ts';
import { leanOf } from './studio_goals.ts';
import { techFactor, techRightsBonus } from '../studio/tech.ts';
import { studioTechForRelease } from './tech.ts';
import { FILM_FLAGS, paidYourself, STAGE, titleOf, yearOf, type World } from './world.ts';

/** One studio's offer for a finished film. */
export interface FilmBid { readonly buyer: number; readonly price: number }

/** The film as it came out of the edit, and its luck, which no screening shows. */
export interface Finished { readonly basis: ReceptionBasis; readonly quality: number; readonly audience: number; readonly critic: number }

export function finished(d: WorldDraft, seed: number, film: number): Finished {
  const basis = receptionBasis(d, seed, film, datedWindow(d, seed, film));
  const cut = resolveReception(basis.known, basis.z);
  return { basis, quality: cut.quality, audience: cut.audience, critic: cut.critic };
}

/**
 * What a finished film is worth to studio `st`, read through its own screening (`read`, a draw in quality points):
 * the opening the town would expect at its marketing, the run its read of the audience suggests, its share of that
 * gross less the marketing, merchandise, and what the film would add to its library over the years; and that money
 * as the studio's goals value it (studio/goals.ts goalValue, design/open-calendar-redesign.md §15.5a).
 */
export function worthTo(d: WorldDraft, seed: number, film: number, st: number, x: Finished, read: number): number {
  const kind = d.studios.get('kind', st);
  const tend = studioTendencies(seed, d.studios, st);
  const { basis } = x;
  const quality = clamp(x.quality + read, 0, 100);
  // The screening shows how audiences and critics will take it, with the same error as the quality.
  const audience = clamp(x.audience + read, 0, 100);
  const critic = clamp(x.critic + read, 0, 100);
  const genreTaste = studioTaste(seed, d.studios, st, yearOf(d.field('q')))[d.films.get('genre', film)] ?? 1;
  const favorability = calculateStudioFavorability({
    genreTaste, previewQuality: quality, starPower: basis.draw, starReliance: tend.starReliance, directorTrust: 0,
    isDisowned: (d.films.get('honours', film) & FILM_FLAGS.disowned) !== 0,
  });
  const mktShare = calculateMarketingShare(basis.budget, tend.marketingPush, 0, favorability);
  const legs = expectedLegs(audience, audience + 0.5 * (basis.demand - 50));
  // The buyer releases it, so the rights share and the opening's awareness read the
  // buyer's tech (game/tech.ts); the film's quality is already baked in the basis,
  // which reads the studio that shot it. The effective marketing share is the nominal
  // share scaled by the buyer's marketing tech against its production tech.
  const tech = studioTechForRelease(d, st);
  const rightsShare = calculateRightsShare(basis.budget, tend.distributionLeverage, legs, 0, techRightsBonus(tech.dist, basis.budget));
  const gross = expectedOpening({ ...basis.known, effMarketingShare: mktShare * techFactor(tech.mkt, basis.budget) / techFactor(tech.prod, basis.budget) }, mktShare) * legs;
  const { theatrical, rentals } = filmRentals(d, seed, film, { gross, audience, rightsShare, marketing: mktShare * basis.budget });
  // The buyer pays the people's points too.
  const backEnd = backEndOf(d, film, gross, filmRentals(d, seed, film, { gross, audience, rightsShare, marketing: 0 }).merch);
  const lib = libraryGain(seed, kind, theatrical, quality, audience, critic, d.films.get('franchise', film));
  // What that money is to this studio, by its goals (§15.5a): a house in the business of reviews, of reach or of series
  // makes more of a film that brings them, and less of one that does not.
  const lean = leanOf(d, seed, st, { roi: 0, critic, gross, audience, series: d.films.get('franchise', film) >= 0 });
  return goalValue(rentals - backEnd + libraryWorth(seed, lib), lean);
}

/** What a year of waiting costs an owner: its own loan's rate while it owes, else what money earns in this world. */
function costOfMoney(d: WorldDraft, seed: number, st: number): number {
  const rate = st >= 0 && d.studios.get('debt', st) > 0 ? decodeRate(d.studios.get('debtRate', st)) : 0;
  return Math.max(rate, worldBooks(seed).interest);
}

/**
 * Who would buy a film this size (Python actor/studios.py _can_credibly_bid): a studio whose own films run from half
 * its smallest to half again its largest. Buying a finished film is a smaller bet than making one, so the band is
 * wider than its own slate, and it moves as the studio's sizes do (§8.2).
 */
function credibleBuyer(d: WorldDraft, st: number, spent: number): boolean {
  const kind = STUDIO_KINDS[d.studios.get('kind', st)];
  if (!kind) return false;
  const [lo, hi] = studioSizes(kind, d.studios.get('sizeShift', st)).budget;
  return spent >= 0.5 * lo && spent <= 1.5 * hi;
}

/** Every open studio's offer for a film, best first: none from a studio that cannot pay it or would lose on it. */
export function bidsFor(d: WorldDraft, seed: number, film: number, seller: number, x: Finished = finished(d, seed, film)): FilmBid[] {
  const s = d.studios;
  const out: FilmBid[] = [];
  const interest = worldBooks(seed).interest;
  const spent = d.films.get('budget', film);
  const pool: number[] = [];
  for (let b = 0; b < s.size; b++) if (b !== seller && isOpen(s, b) && makesFilms(s.get('kind', b)) && credibleBuyer(d, b, spent)) pool.push(b);
  // A bidder knows its screening can be off and that the highest read in a room of rivals tends to be too high:
  // by about √(2 ln n) screening errors with n bidders. It bids on what it saw less that, so a crowded room
  // makes each bid more careful, and a lone buyer bids on its plain read.
  const caution = pool.length > 1 ? Math.sqrt(2 * Math.log(pool.length)) : 0;
  for (const b of pool) {
    const read = SCREENING_SPREAD * (stream(seed, Purpose.screening, film, b + 1).gauss() - caution);
    // A studio scales what it reads by how its past buys came out: one burned by overpaying bids less (0 = none yet).
    const record = s.get('buyRecord', b);
    // It buys only what beats its own slate: its money must earn what its own films usually return, and at least
    // what money earns waiting.
    const usual = s.get('usualRoi', b);
    const price = worthTo(d, seed, film, b, x, read) * (record === 0 ? 1 : Math.max(0, record)) / Math.max(1 + interest, usual);
    if (price > 0 && s.get('cash', b) >= price) out.push({ buyer: b, price });
  }
  return out.sort((a, b) => b.price - a.price);
}

/** The one way a finished film changes hands: the buyer pays, the seller has its money back, and the buyer releases it. */
export function sellFilm(d: WorldDraft, film: number, buyer: number, price: number, worth: number): void {
  const f = d.films;
  const pid = player(d).id;
  const spent = f.get('budget', film);
  const mine = paidYourself(f.get('honours', film));
  const seller = mine ? -1 : f.get('studio', film);
  addCash(d, 'studio', buyer, -price);
  if (mine) {
    // Your stake back first, untaxed, as at a release (production.ts); the rest is income. A sale below cost is your loss.
    addCash(d, 'person', pid, Math.min(price, spent));
    earn(d, pid, Math.max(0, price - spent));
    f.set('honours', film, f.get('honours', film) & ~FILM_FLAGS.selfFinanced);
  } else addCash(d, 'studio', seller, price - spent);
  f.set('soldBy', film, mine ? -1 : seller + 1);
  f.set('salePrice', film, price);
  f.set('studio', film, buyer);
  d.emit('film_sold', mine ? [pid] : [], { film, seller, buyer, price: Math.round(price * 1000) / 1000, worth: Math.round(worth * 1000) / 1000 });
}

/** A film offered for sale: not a series film, not a TV season, finished this quarter, with an open owner. */
function forSale(d: WorldDraft, film: number): boolean {
  const f = d.films;
  if (f.get('stage', film) !== STAGE.post || f.get('start', film) + f.get('quarters', film) - 1 !== d.field('q')) return false;
  if (f.get('franchise', film) >= 0 || KINDS[f.get('kind', film)] === 'tv') return false;
  const st = f.get('studio', film);
  return paidYourself(f.get('honours', film)) || (st >= 0 && isOpen(d.studios, st));
}

/** The quarterly market for finished films (loop.ts, between the shoot and the release). */
export function filmMarket(d: WorldDraft, seed: number): void {
  for (const film of d.field('live')) {
    if (!forSale(d, film)) continue;
    const mine = paidYourself(d.films.get('honours', film));
    const st = mine ? -1 : d.films.get('studio', film);
    const x = finished(d, seed, film);
    const bids = bidsFor(d, seed, film, st, x);
    if (!bids.length) continue;
    // The owner's own read: the distributor's terms when you paid for it, else its own.
    const holder = d.films.get('studio', film);
    const own = holder >= 0 ? worthTo(d, seed, film, holder, x, SCREENING_SPREAD * stream(seed, Purpose.screening, film).gauss()) / (1 + costOfMoney(d, seed, st)) : 0;
    if (mine) {
      const options = [new KeepFilm(film, own), ...bids.slice(0, 3).map((b) => new SellFilm(film, b.buyer, b.price, own))];
      pushItem(d, { kind: 'film_bids', film, about: 'film_bids', options, defaultIndex: 0, deadline: d.field('q') });
      continue;
    }
    const best = bids[0] as FilmBid;
    if (best.price > own) sellFilm(d, film, best.buyer, best.price, own);
  }
}

/** Sell your finished film to one studio's bid. */
export class SellFilm extends WorldAction {
  readonly key = 'sell_film';
  readonly id: string;
  constructor(readonly film: number, readonly buyer: number, readonly price: number, readonly worth: number) { super(); this.id = `film:sell:${film}:${buyer}`; }
  override blocked(w: World): string | null {
    if (w.films.get('stage', this.film) !== STAGE.post || !paidYourself(w.films.get('honours', this.film))) return 'It is no longer yours to sell.';
    if (!isOpen(w.studios, this.buyer) || w.studios.get('cash', this.buyer) < this.price) return `${studioName(w.seed, this.buyer)} can no longer pay it.`;
    return null;
  }
  describe(w: World): ActionView {
    const name = studioName(w.seed, this.buyer);
    const spent = w.films.get('budget', this.film);
    const gain = this.price - spent;
    return {
      id: this.id, group: 'directing', label: `Sell it to ${name} for ${money(this.price)}`,
      detail: `${name} pays ${money(this.price)} now and releases ${titleOf(w, this.film)} itself: ${gain >= 0 ? `${money(gain)} more than you put in` : `${money(-gain)} less than you put in`}, whatever it does.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    if (d.films.get('stage', this.film) === STAGE.post && paidYourself(d.films.get('honours', this.film)) && isOpen(d.studios, this.buyer) && d.studios.get('cash', this.buyer) >= this.price) {
      sellFilm(d, this.film, this.buyer, this.price, this.worth);
    }
  }
}

/** Keep your finished film and release it as planned: what it earns, and what it loses, stay yours. */
export class KeepFilm extends WorldAction {
  readonly key = 'keep_film';
  readonly id: string;
  constructor(readonly film: number, readonly worth: number) { super(); this.id = `film:keep:${film}`; }
  describe(w: World): ActionView {
    return {
      id: this.id, group: 'directing', label: 'Keep it and release it yourself',
      detail: `Your distributor reckons ${titleOf(w, this.film)} will bring you back about ${money(Math.max(0, this.worth))}, but nobody knows how it will open.`,
      cost: 'free',
    };
  }
  apply(): void {}
}
