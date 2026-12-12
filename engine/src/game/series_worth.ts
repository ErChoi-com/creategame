/**
 * What a series is worth to the studio that holds it (part-09 §9.12, the 2026-12-11 pricing pass): the money its
 * future films are expected to make that studio, each weighed by the chance it is ever made and by how far off it is.
 *
 * One more film is worth its expected profit as its holder would make it (`forecastSequel`: the share of the gross
 * it keeps, less what it costs), plus the merchandise that gross sells (`filmMerch`) and the library it leaves
 * (`libraryWorth`). Whether that film comes, and when, is the holder's own yearly sequel decision (`comebackOdds`;
 * a show's one renewal call), discounted at what money earns in this world. After it the series goes on only if
 * that film did not end it as it came out (`endOdds`: the audience liked it less than a typical film and it fell
 * short of its bar), and each film further on pulls less than the one before (sequelPull), so the run is summed
 * film by film until the chance of getting that far is negligible.
 *
 * The stored `worth` is what a sale, a company's value and a loan's collateral all read. It is worked out again
 * each year before rivals bid (market.ts) and after each release (production.ts). A series whose studio has closed
 * keeps the worth it last had: nobody is deciding its sequels any more.
 */
import { comebackOdds, holdBar, renewalChance, studioProtectiveness } from '../genre/franchise.ts';
import { bothBelow } from '../core/util.ts';
import { DOC_NORMS, type Norms } from '../actor/standing.ts';
import { libraryGain, libraryWorth, worldBooks } from '../studio/books.ts';
import { isOpen } from '../studio/companies.ts';
import { makesFilms, STUDIO_KINDS, studioSizes } from '../studio/studios.ts';
import { askingPrice } from './franchise_sale.ts';
import type { WorldDraft } from './draft.ts';
import { filmMerch } from './merch.ts';
import { familyOf, forecastSequel, isShow, seriesBacking, seriesReads, SEQUEL_LEAD, type Forecast } from './series.ts';
import { yearOf } from './world.ts';
import { goalValue } from '../studio/goals.ts';
import { seriesLean } from './studio_goals.ts';

/**
 * What `studio` (the holder, unless another is asked about) would spend on the series' next film before chance moves
 * it (§9.5): its last film's own budget, moved by the margin trend. A series with no film to go on gets a typical
 * film of the studio's size.
 */
export function sequelBudget(d: WorldDraft, k: number, studio = d.franchises.get('studio', k)): number {
  const last = d.franchises.get('last', k) - 1;
  const info = STUDIO_KINDS[d.studios.get('kind', studio)];
  const [lo, hi] = info ? studioSizes(info, d.studios.get('sizeShift', studio)).budget : [20, 150];
  const before = last >= 0 ? d.films.get('budget', last) - d.films.get('extraPay', last) : Math.exp((Math.log(lo) + Math.log(hi)) / 2);
  return before * seriesBacking(seriesReads(d), k, studio);
}

/** What a film of the series is worth to `studio` the day it comes out: its profit, its merchandise, its library. */
function nextFilmWorth(d: WorldDraft, k: number, studio: number, f: Forecast): number {
  const seed = d.field('seed');
  const last = d.franchises.get('last', k) - 1;
  const animated = last >= 0 && d.films.get('animation', last) === 1;
  const merch = filmMerch(d, seed, { studio, genre: d.franchises.get('genre', k), animated, installment: f.installment }, f.gross, f.audience);
  // Nobody can know its reviews yet: a typical film's stand in for its quality and its critics.
  const critic = (d.field('norms') ?? DOC_NORMS).critic;
  const theatrical = f.cost + f.profit;
  const library = libraryWorth(seed, libraryGain(seed, d.studios.get('kind', studio), theatrical, critic, f.audience, critic, k));
  return Math.max(0, f.profit + merch + library);
}

/**
 * The chance the series' next film ends it (§9.5, production.ts seriesFailed): the audience likes it less than a
 * typical film and it does not earn its bar. How far a film can land from what was expected is how widely this
 * world's films have landed (Norms.spread); until a world has measured that, nothing is known to end it.
 */
export function endOdds(norms: Norms | null, f: Forecast, protectiveness: number): number {
  const spread = norms?.spread;
  if (!spread || !(spread.audience > 0) || !(spread.roi > 0) || !(f.roi > 0)) return 0;
  const typical = norms.audience;
  // The forecast is the mean return; the middle of a spread of log returns sits half a variance below it.
  const middle = Math.log(f.roi) - spread.roi ** 2 / 2;
  return bothBelow((typical - f.audience) / spread.audience, (Math.log(holdBar(protectiveness)) - middle) / spread.roi, spread.link);
}

/** Below this chance of still running, the films further off add nothing worth counting. */
const NEGLIGIBLE = 1e-3;

/**
 * What the series is worth to `owner` (whoever holds it, unless another studio is asked about), $M: film by film down the line, each worth what it would make
 * (`nextFilmWorth`), times the chance the series gets that far and is made again, at what money that far off is
 * worth today. Each later film is forecast from the one before it as that one is expected to land (`forecastSequel`'s
 * `before`): it opens partly on its own money, keeps only part of how the last was liked, and the audience has had more
 * of the series, so a run pulls less with each film, is less likely to go on, and ends by itself.
 */
export function seriesWorth(d: WorldDraft, k: number, owner = d.franchises.get('studio', k)): number {
  const fr = d.franchises;
  const studio = owner;
  if (studio < 0 || !isOpen(d.studios, studio)) return studio === fr.get('studio', k) ? fr.get('worth', k) : 0;
  const reads = seriesReads(d);
  const norms = d.field('norms');
  const budget = sequelBudget(d, k, studio);
  const rate = worldBooks(d.field('seed')).interest;
  const show = isShow(d, k);
  const lead = SEQUEL_LEAD / 4;
  const idle = yearOf(d.field('q')) - fr.get('lastYear', k);
  const made = fr.get('installments', k);
  // Its owner calls each film by its own goals, as planSequel does (§15.5a).
  const lean = seriesLean(d, d.field('seed'), k, studio);
  let worth = 0;
  // The chance the series is still running at the last film's release, and what money then is worth today.
  let reach = 1;
  let f: Forecast | undefined;
  for (let ahead = 0; reach > NEGLIGIBLE; ahead++) {
    f = forecastSequel(reads, k, studio, budget, [], f);
    const prot = studioProtectiveness(made + ahead, fr.get('audience', k));
    // A network renews a show or cancels it once a season, and a season comes out about once a year (part-05 §5.18).
    // A film series waits for its studio's yearly call: from where it stands for the next film, from a year after
    // the last one's release for each after it.
    // The series' own odds of each call (market.ts planSequel). How far this year's cash stretches to a film also moves
    // the call, but it is the studio's state, not the series': it changes year to year, and it falls by the price the
    // moment a buyer pays, so a worth that read it would make every buyer value the series less than it paid.
    const roi = goalValue(f.roi, lean);
    const comes = show ? renewalChance(f.edge, roi, prot) / (1 + rate)
      : comebackOdds(f.edge, roi, prot, ahead === 0 ? idle : 1, rate, ahead === 0 ? lead : 1 + lead).present;
    worth += reach * comes * nextFilmWorth(d, k, studio, f);
    // Each film made can end the series as it comes out; only one that does not leaves room for the next.
    reach *= comes * (1 - endOdds(norms, f, prot));
  }
  return worth;
}

/** The one write of a series' worth. */
export function priceSeries(d: WorldDraft, k: number): void {
  d.franchises.set('worth', k, seriesWorth(d, k));
}

/**
 * What a universe would be worth to `owner`: each of its living series in its hands (part-09 §9.6, a universe sells
 * whole), as its goals value what the series do (§15.5a): one in the business of series, or of what these series
 * are known for, pays more for them than their money alone.
 */
function universeValue(d: WorldDraft, k: number, owner: number): number {
  const seed = d.field('seed');
  return familyOf(d, k).filter((m) => d.franchises.get('alive', m) !== 0).reduce((sum, m) => sum + goalValue(seriesWorth(d, m, owner), seriesLean(d, seed, m, owner)), 0);
}

/**
 * The rival a universe is worth most to, and what it pays (part-09 §9.12a). Each rival bids what the universe would
 * earn in its own hands, with its own marketing, distribution and tech (`seriesWorth`), as far as its cash goes; a
 * media group makes no films and bids nothing. The keenest pays the asking price, or what the next keenest would
 * pay if that is more, since that is all it takes to outbid them: a buyer never pays away its whole gain, so a sale
 * that is good for it stays good. No sale when nobody can meet the price. A rival that cannot pay the asking price
 * cannot win, so its worth is not worked out.
 */
export function bestBid(d: WorldDraft, k: number): { buyer: number; price: number } | null {
  const holder = d.franchises.get('studio', k);
  const ask = askingPrice(d, k);
  let buyer = -1, top = 0, second = 0;
  for (let s = 0; s < d.studios.size; s++) {
    if (s === holder || !isOpen(d.studios, s) || !makesFilms(d.studios.get('kind', s))) continue;
    const cash = d.studios.get('cash', s);
    if (cash < ask) continue;
    const bid = Math.min(universeValue(d, k, s), cash);
    if (bid <= second) continue;
    if (bid > top) { second = top; top = bid; buyer = s; } else second = bid;
  }
  const price = Math.max(ask, second);
  return buyer >= 0 && price <= top ? { buyer, price } : null;
}
