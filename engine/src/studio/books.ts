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
  // Appended last, so the draws above keep their per-world values (worldBooks draws by key order).
  coordination: [0.003, 0.009],
} as const satisfies Record<string, Range>;

/**
 * What an owner pays a year to run the companies directly under it (companies-plan §3, "Running cost"), $M. Each
 * company it owns reports to it and is coordinated with the others: release dates, talent, genres (the slate
 * coordination of market.ts slate()), finance and legal. That work grows with what the companies spend making films,
 * and each one added makes every other one's coordination a little harder, so the cost is the world's
 * `coordination` rate times their spend times log2(1 + how many there are): faster than in a straight line, with no
 * size at which it jumps. The range is set so a group of five pays 0.8–2.3% of what its companies spend, near what
 * a real conglomerate's corporate costs take of its divisions' revenue; a group of 25 pays 1.4–4.2%. No companies, no cost.
 */
export function coordinationCost(seed: number, companies: number, spend: number): number {
  if (!(companies > 0) || !(spend > 0)) return 0;
  return worldBooks(seed).coordination * spend * Math.log2(1 + companies);
}

/**
 * What a studio pays up to its owners in a year (studio-economy-plan §3): a share (`payout`) of the money it holds
 * beyond a reserve of `reserveYears` of its own making costs. A studio keeps what its next films need and no more,
 * as a parent company takes the rest; one short of its reserve pays nothing. `spend` is what its films cost this
 * year; `floor` is the least a studio of its kind keeps (its starting cash), so a quiet year does not empty it.
 */
export function payout(cash: number, spend: number, floor: number, reserveYears: number, share: number): number {
  return share * Math.max(0, cash - reserveYears * Math.max(spend, floor));
}

/**
 * How much of a studio's payout share survives its debt (borrowing-cycle fix lever 4,
 * 2026-12-10): the dividend covenant. A studio must retain enough capital to fund its
 * own slate, and the upward flow respects debt — while indebted, what flows up is debt
 * repayment, not a dividend, so the payout share scales down smoothly as debt rises
 * against the operating reserve (the cash the studio is supposed to keep for its slate):
 * factor = 1 − debt / (2 × reserve), clamped to [0.5, 1]. Debt-free pays its full share;
 * debt equal to the reserve pays half; debt twice the reserve or more still pays half —
 * never zero. The floor is the fix-program round 3 correction (2026-12-10): with the
 * floor at 0, an indebted studio paid nothing up, and round 2 proved that starves the
 * top of the chain — the player/group (the economy's acquirer and rescuer) was starved
 * of upward flow, player cash fell $8,388M → $210.9M, empire cash $12,304.6M → $1,056.0M,
 * the player bought 22 fewer studios, and studios it would have rescued stayed
 * independent, borrowed, and defaulted (defaults 59 → 129). The covenant keeps its
 * shape (deeply indebted studios still pay materially less — half the share, not the
 * full share), but the upward flow never dies: a parent that funds its subsidiary's
 * slate with repayable cover still gets half the payout back, and the player still
 * gets paid from its empire. No binary cliff: a $50M loan against a $450M reserve costs
 * ~6% of the payout, not all of it. The reserve is the right scale — it is the studio's
 * own slate funding, so debt measured against it is debt measured against the studio's
 * operating size. A media group keeps no reserve (operating floor 0, spend 0): with no
 * reserve to measure debt against, any debt at all pays the floor half, same as a studio
 * deep in debt — the flow never dies for a group either. Applied in yearly.ts at the one payout
 * call, so it covers subsidiary→parent, player-owned→player and independent→outside
 * shareholders alike — the same covenant logic for any indebted company. Real-world
 * analogue: debt covenants that bar dividends while a company is indebted or in
 * default; the cash stays in the company that earned it until the debt clears.
 *
 * Example (reserveYears 1.5, spend $300M/yr, floor $200M, world payout share 0.45):
 * reserve = 1.5 × max(300, 200) = $450M; cash $1,000M, surplus $550M. Debt-free:
 * payout 0.45 × 550 = $247.5M. Debt $450M (1× reserve): share halved, $123.75M.
 * Debt $900M (2× reserve): still $123.75M — the floor, half the share, so the upward
 * flow never dies. Debt $100M: factor 0.89, payout ~$220M. Debt service itself (lever 2) is untouched
 * and still draws first, from cash above a quarter of the reserve.
 */
export function payoutDebtFactor(debt: number, reserve: number): number {
  if (!(debt > 0)) return 1;
  if (!(reserve > 0)) return 0.5;
  return clamp(1 - debt / (2 * reserve), 0.5, 1);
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
