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
 * third of its first-run rentals (gross library ranges, 0.08–0.3, paid mid studios twice their making costs a year); a streamer's films live on its service, so its library is most of what they earn.
 * `overhead`: running costs each year, as a share of what the studio spent making the films it released.
 */
export const KIND_BOOK_RANGES: readonly { readonly libraryShare: Range; readonly overhead: Range }[] = [
  { libraryShare: [0.03, 0.06], overhead: [0.04, 0.08] },
  { libraryShare: [0.04, 0.07], overhead: [0.06, 0.1] },
  { libraryShare: [0.04, 0.07], overhead: [0.05, 0.09] },
  { libraryShare: [0.04, 0.07], overhead: [0.08, 0.12] },
  { libraryShare: [0.08, 0.12], overhead: [0.08, 0.12] },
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
