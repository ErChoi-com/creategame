/**
 * studio-economy-plan §3 and phase 1 ("real books"), with mogul-features-plan step 4: a studio is a company with
 * money coming in and going out. Older films keep earning (the library), running the place costs money (overhead),
 * and money borrowed costs interest. Merchandise is a line in each film's own profit (`merchShare`).
 *
 * No number here is fixed (plan §8, user 2026-12-03): each is a range, and every world draws its own value inside it
 * from its seed. Ranges that differ by kind of studio are drawn per world and kind.
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream } from '../core/rng.ts';

type Range = readonly [number, number];

/**
 * By kind of studio (the order of STUDIO_KINDS: indie, mid, prestige, blockbuster, streamer, group).
 * `libraryShare`: of a film's first-run rentals, how much its studio keeps from it again in the next year, from TV,
 * home video and licences, after what selling them costs (distribution fees, residuals): over a film's life, about a
 * sixth of its first-run rentals (gross library ranges, 0.04–0.15, paid mid studios about their making costs a year);
 * halved 2026-12-07 (was about a third, 0.08–0.3) because library income dwarfed film profit — one 80-year run had
 * $68,305M library against minus $10,026M film profit, and no studio ever went bankrupt or slowed down. A streamer's
 * films live on its service, so its library is most of what they earn.
 * `overhead`: running costs each year, as a share of what the studio spent making the films it released
 * LAST year (overheadRate / studioOverhead below): a studio that spent a lot still burns this
 * year even if it makes nothing now, because the staff, leases and deals were signed last year.
 * The rate itself is drawn per world and kind, then jittered a little each year (never outside
 * this range). A media group releases nothing of its own, so its rate is 0, and it keeps no
 * operating floor (game/company.ts MediaGroup), so it pays no overhead at all (companies-plan §3).
 */
export const KIND_BOOK_RANGES: readonly { readonly libraryShare: Range; readonly overhead: Range }[] = [
  { libraryShare: [0.015, 0.03], overhead: [0.04, 0.08] },
  { libraryShare: [0.02, 0.035], overhead: [0.06, 0.1] },
  { libraryShare: [0.02, 0.035], overhead: [0.05, 0.09] },
  { libraryShare: [0.02, 0.035], overhead: [0.08, 0.12] },
  { libraryShare: [0.04, 0.06], overhead: [0.08, 0.12] },
  // A media group releases nothing of its own, so it has no library and no making costs to run (companies-plan §3).
  { libraryShare: [0, 0], overhead: [0, 0] },
];

/**
 * For every studio in a world. `libraryDecay`: how much of its library income a studio loses each year as its films
 * age. `interest`: what a year of borrowing costs, on money spent beyond what it has. `merch`: how much merchandise a
 * film earns against its gross at full toy appeal and a long, loved series (`merchShare`). `merchCut`: the share of
 * merchandise money a deal with merchandising points pays.
 */
export const WORLD_BOOK_RANGES = {
  libraryDecay: [0.12, 0.22], interest: [0.04, 0.09], merch: [0.15, 0.35], merchCut: [0.03, 0.08], reserveYears: [1, 2], payout: [0.3, 0.6],
} as const satisfies Record<string, Range>;

/**
 * What a studio pays up to its owners in a year (studio-economy-plan §3): a share (`payout`) of the money it holds
 * beyond a reserve of `reserveYears` of its own making costs. A studio keeps what its next films need and no more,
 * as a parent company takes the rest; one short of its reserve pays nothing. `spend` is what its films cost this
 * year; `floor` is the least a studio of its kind keeps (its starting cash), so a quiet year does not empty it.
 */
export function payout(cash: number, spend: number, floor: number, reserveYears: number, share: number): number {
  return share * Math.max(0, cash - reserveYears * Math.max(spend, floor));
}

const draw = (seed: number, entity: number, range: Range): number => range[0] + (range[1] - range[0]) * stream(seed, Purpose.books, entity).float();

/** This world's books for one kind of studio. */
export function kindBooks(seed: number, kind: number): { libraryShare: number; overhead: number } {
  const r = KIND_BOOK_RANGES[clamp(kind, 0, KIND_BOOK_RANGES.length - 1)]!;
  return { libraryShare: draw(seed, 10 * kind + 1, r.libraryShare), overhead: draw(seed, 10 * kind + 2, r.overhead) };
}

/** How far the yearly overhead rate jitters from its kind's drawn base, in points (±0.04 = ±4 points, the 3–4 point band). */
export const OVERHEAD_JITTER = 0.04;
/** The small base a studio still pays with no spend last year: 0.5% of its kind's starting cash a year. */
export const OVERHEAD_FLOOR_SHARE = 0.005;

/**
 * One studio's overhead rate this year: its kind's base rate (kindBooks, drawn per world),
 * with a small randomized +/- jitter for this studio and year — up to 4 points either way,
 * the 3–4 point band — clamped inside the kind's range, so the rate moves a little year to
 * year but stays realistic: an 8% base lands between 4% and 12% that year, never outside
 * the kind's range, and never swings wild. Deterministic from (seed, kind, studio, year), on its
 * own stream, so no other draw moves it.
 */
export function overheadRate(seed: number, kind: number, studio: number, year: number): number {
  const r = KIND_BOOK_RANGES[clamp(kind, 0, KIND_BOOK_RANGES.length - 1)]!;
  const base = kindBooks(seed, kind).overhead;
  const jitter = (stream(seed, Purpose.books, studio, year).float() * 2 - 1) * OVERHEAD_JITTER;
  return clamp(base + jitter, r.overhead[0], r.overhead[1]);
}

/**
 * One studio's overhead this year, $M: the jittered rate times what it spent making films
 * last year — a studio that spent a lot still burns this year even if it makes nothing now,
 * because the staff, leases and deals were signed last year — with a floor of 0.5% of its
 * operating floor (`startCash`: Company.operatingFloor, its kind's starting cash), so a studio
 * that spent nothing last year still pays a small base. A media group has a 0 rate and a 0
 * operating floor, so it pays nothing. One formula, no new tables: last year's spend is the
 * studio's own `spendLast` column and the rate is the kind's drawn overhead range.
 */
export function studioOverhead(seed: number, kind: number, studio: number, year: number, spendLast: number, startCash: number): number {
  return Math.max(overheadRate(seed, kind, studio, year) * Math.max(0, spendLast), OVERHEAD_FLOOR_SHARE * Math.max(0, startCash));
}

/** This world's books for every studio. */
export function worldBooks(seed: number): Record<keyof typeof WORLD_BOOK_RANGES, number> {
  const out = {} as Record<keyof typeof WORLD_BOOK_RANGES, number>;
  (Object.keys(WORLD_BOOK_RANGES) as (keyof typeof WORLD_BOOK_RANGES)[]).forEach((k, idx) => { out[k] = draw(seed, 1000 + idx, WORLD_BOOK_RANGES[k]); });
  return out;
}

/**
 * Merchandise against gross (mogul-features step 4): the genre's toy appeal (a range per genre, drawn per world:
 * genre/traits.ts) times a curve of how much people care about the story. `pull` is the film's audience score in
 * hundreds times its installments (1 for a one-off): little for a one-off, rising steeply for a series people keep
 * coming back to, and levelling off.
 */
export function merchShare(scale: number, appeal: number, pull: number): number {
  const s = Math.max(0, pull);
  return scale * appeal * (s * s) / (1 + s * s);
}

/** One year of a studio's library: what it pays this year, and what is left of it for next year. */
export function libraryYear(library: number, decay: number): { income: number; next: number } {
  return { income: library, next: library * (1 - decay) };
}

/**
 * A film's staying power in the library (2026-12-07, library nerf tie-back): how much of a film's
 * first-run rentals its studio keeps as library, and how slowly that library then decays, both
 * depend on whether the film was excellent and whether it had a franchise behind it. Fast and
 * Furious keeps earning for years; Days of Thunder fades fast. Score is the mean of quality,
 * audience and critic (0–100 each); a typical film (score ~55) stays at about 1.0, an excellent
 * one (score ~85) at about 1.4, a mediocre one (score ~35) at about 0.8, and a franchise film
 * gets x1.25 on top. So an excellent franchise film stays at ~1.8, a mediocre standalone at ~0.8.
 * The same factor scales the library the film adds (production.ts) and slows its decay
 * (libraryDecayFor below), so its lifetime library value is about 4x a mediocre standalone's.
 */
export function libraryStaying(quality: number, audience: number, critic: number, franchise: number): number {
  const score = clamp((quality + audience + critic) / 300, 0, 1);
  const base = 0.4 + 1.2 * score;
  return base * (franchise >= 0 ? 1.25 : 1);
}

/**
 * A studio's effective yearly library decay from its library's weighted staying power (`stay`,
 * the library-weighted mean of libraryStaying over the films that built it, stored per studio
 * in world.ts `libraryStay`; 0 or missing means unset, i.e. an old save, and reads as 1.0).
 * Stay 1.0 decays at the world's base rate; stay 1.8 (excellent franchise) decays at 0.6x the
 * base, stay 0.8 (mediocre standalone) at 1.1x. Clamped to 5–35% a year so no library is
 * immortal or worthless in a single year.
 */
export function libraryDecayFor(baseDecay: number, stay: number): number {
  if (!(stay > 0)) return baseDecay;
  return clamp(baseDecay * (1.5 - 0.5 * stay), 0.05, 0.35);
}
