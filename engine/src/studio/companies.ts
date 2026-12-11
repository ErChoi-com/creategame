/**
 * design/companies-plan.md §2–§3 (part-08 §8.2): every studio row is a company, and a company can own others. A media
 * group is a company that makes no films. The `owner` column holds the link (owner id + 1, 0 = independent); `since`
 * is the year the owner took it. Following owners upward reaches the top parent. Money and taste move along the link.
 *
 * No number here is fixed: each is a range, and every world or owner draws its own value from its seed.
 */
import { Purpose, stream } from '../core/rng.ts';
import { studioTendencies, type CultureCol } from './tendencies.ts';

type Range = readonly [number, number];

/**
 * `ownedShare`: of the film studios in a new world, the share a media group already owns. `heldYears`: how long
 * before the game began a group bought one of them. `take`: the share of what an owned company pays out that its
 * owner takes, per owner (some milk their studios, some leave money in). `drift`: per owner, the years over which an
 * owned studio's taste comes most of the way to its owner's (some groups meddle, some leave their studios alone).
 * `payoutTilt`: per company, how far its payout habit sits from the world's norm (payoutShare).
 */
export const COMPANY_RANGES = {
  ownedShare: [0.2, 0.5], heldYears: [0, 30], take: [0.5, 1], drift: [5, 25], payoutTilt: [0.5, 1.5],
} as const satisfies Record<string, Range>;

export interface OwnerReads {
  get(name: 'owner' | 'since' | 'kind' | CultureCol, row: number): number;
}

/** Whether a company is still in business (§4.5): a closed one makes, buys, bids, borrows and pays nothing. */
export function isOpen(t: { get(name: 'closed', row: number): number }, id: number): boolean {
  return t.get('closed', id) === 0;
}

/** The company that owns this one, or -1. */
export function ownerOf(t: OwnerReads, id: number): number {
  return t.get('owner', id) - 1;
}

/** The top of this company's chain of owners: itself when independent. */
export function topOwner(t: OwnerReads, id: number): number {
  for (let up = ownerOf(t, id); up >= 0; up = ownerOf(t, id)) id = up;
  return id;
}

/** How many owners stand above this company. */
export function depthOf(t: OwnerReads, id: number): number {
  let n = 0;
  for (let up = ownerOf(t, id); up >= 0; up = ownerOf(t, up)) n++;
  return n;
}

/** Whether `a` stands anywhere above `b` in b's chain. A company never buys one above it, so no loop can form. */
export function isAbove(t: OwnerReads, a: number, b: number): boolean {
  for (let up = ownerOf(t, b); up >= 0; up = ownerOf(t, up)) if (up === a) return true;
  return false;
}

const draw = (seed: number, entity: number, salt: number, range: Range): number => range[0] + (range[1] - range[0]) * stream(seed, Purpose.companies, entity, salt).float();

/** The share of an owned company's payout this owner takes up (§3, "Up"). */
export function ownerTake(seed: number, owner: number): number {
  return draw(seed, owner, 1, COMPANY_RANGES.take);
}

/**
 * The share of what a company holds beyond its reserve that it pays out this year (§3, "Up"). Each company has its
 * own habit, a tilt drawn per company around the world's norm (studio/books.ts worldBooks payout, 0.3–0.6: an era of
 * generous or of thrifty boards), and it moves with how its films earn: a company whose films return more than money
 * costs (`hurdle`, 1 + the world's interest rate) keeps more to make more of them, one whose films lose money hands
 * more back, on the unit tanh slope the greenlight reads a record with. No record yet (`usualRoi` 0), its habit alone.
 */
export function payoutShare(seed: number, company: number, norm: number, usualRoi: number, hurdle: number): number {
  const habit = norm * draw(seed, company, 3, COMPANY_RANGES.payoutTilt);
  return usualRoi === 0 ? habit : habit * (1 - 0.5 * Math.tanh(usualRoi - hurdle));
}

/**
 * How much of its share of a parent's cash a studio's slate can call on (§3, internal financing, read by game/market.ts slate): a
 * parent puts money where it earns. A studio whose films return more than the money costs (the hurdle, 1 + the world's
 * interest rate) gets most of its share, one whose films lose money little of it, on the same unit tanh slope the
 * greenlight reads a studio's own record with; a studio with no release yet gets half, on trust. Before 2026-12-11
 * the whole share backed every studio, so a rich group's studios ran at the capacity ceiling while their films
 * returned 0.89 of their cost (seed 3, year 30).
 */
export function parentBacking(share: number, usualRoi: number, hurdle: number): number {
  const trust = usualRoi === 0 ? 0.5 : 0.5 + 0.5 * Math.tanh(usualRoi - hurdle);
  return share * trust;
}

/** The years this owner takes to bring its studios' taste most of the way to its own (§3, "Taste"). */
export function driftYears(seed: number, owner: number): number {
  return draw(seed, owner, 2, COMPANY_RANGES.drift);
}

/**
 * A company's taste for each genre this year: its own, moved toward its owner's (itself moved toward its owner's)
 * by how long it has been owned. The longer a group holds a studio, the more it makes what the group likes.
 */
export function studioTaste(seed: number, t: OwnerReads, id: number, year: number): readonly number[] {
  const own = studioTendencies(seed, t, id).genreTaste;
  const up = ownerOf(t, id);
  if (up < 0) return own;
  const pull = 1 - Math.exp(-Math.max(0, year - t.get('since', id)) / driftYears(seed, up));
  const theirs = studioTaste(seed, t, up, year);
  return own.map((x, g) => x + pull * ((theirs[g] ?? 1) - x));
}
