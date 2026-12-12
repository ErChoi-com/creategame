/**
 * design/open-calendar-redesign.md §15.5a (studio goals), user 2026-12-12: "different studios can have different goals
 * and different ways of getting there". A company is in the business for four things in its own mix: money (what
 * its films return), acclaim (what critics make of them), reach (how many people see them) and series (keeping
 * stories going). Its kind sets the base; its culture moves it (studio/tendencies.ts CULTURE, so heads and owners
 * move it as they move the rest of how it works).
 *
 * One rule turns a film's outcome into what it is to a studio (`goalScores`, `goalLean`, `goalValue`): each goal is
 * read in the world's own spreads, how far the film lands from the typical release, and a studio weighs them by how
 * much more or less than the typical studio of its kind it cares (`mean`, measured each year), on top of what the
 * film earns. The engine already prices what such a studio gets from a review or a series, and its kind's habits
 * (what films it makes, how big) already follow what such studios want; the lean is only the difference.
 * Pure: passes the layering test (rank 2, importing only core, actor and studio).
 */
import type { Norms } from '../actor/standing.ts';
import { STUDIO_KINDS } from './studios.ts';

/** The four goals, in the order every goal vector here keeps. Money comes first: it is what the others lean on. */
export const GOALS = ['money', 'acclaim', 'reach', 'series'] as const;
export type Goal = (typeof GOALS)[number];

/**
 * Each kind's founding mix, before its own culture moves it: an indie house lives on its films paying and being
 * noticed; a prestige house on reviews; a blockbuster machine on the widest audience and the series that bring it
 * back; a streamer on viewers; a mid-major on the money; a media group on its holdings paying, and the rest evenly.
 */
const KIND_GOALS: Readonly<Record<string, readonly [number, number, number, number]>> = {
  indie: [0.35, 0.35, 0.15, 0.15],
  mid: [0.45, 0.15, 0.25, 0.15],
  prestige: [0.25, 0.5, 0.1, 0.15],
  blockbuster: [0.3, 0.05, 0.35, 0.3],
  streamer: [0.25, 0.15, 0.45, 0.15],
  group: [0.4, 0.2, 0.2, 0.2],
};

/**
 * A studio's goal mix, summing to 1: its kind's base, each goal moved by its culture's draw (0 to 1) from half to
 * half again as much, so two houses of a kind can care three times as much as each other about one thing.
 */
export function goalWeights(kindIndex: number, draws: readonly number[]): number[] {
  const base = KIND_GOALS[STUDIO_KINDS[kindIndex]?.key ?? 'mid'] ?? KIND_GOALS.mid!;
  const raw = base.map((b, g) => b * (0.5 + (draws[g] ?? 0.5)));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((x) => x / sum);
}

/** What a released (or forecast) film did, in the units each goal reads. */
export interface Outcome {
  readonly roi: number;
  readonly critic: number;
  readonly gross: number;
  readonly audience: number;
  /** It is a film of a series, or started one. */
  readonly series: boolean;
}

/**
 * How far a film lands from the typical release on each goal, in the world's spreads: money on the log of its return,
 * acclaim on its reviews, reach on the log of its gross, series on whether it carries a series (against how common
 * that is) and, if it does, how much its audience liked it, which is what keeps a series going. A world that has not
 * measured a spread yet reads that goal as typical.
 */
export function goalScores(n: Norms | null | undefined, o: Outcome): number[] {
  const g = n?.goals;
  if (!n || !g) return [0, 0, 0, 0];
  const sp = n.spread;
  const money = o.roi > 0 && (n.roi ?? 0) > 0 ? z(Math.log(o.roi), Math.log(n.roi!), sp?.roi ?? 0) : 0;
  const acclaim = z(o.critic, n.critic, g.critic);
  const reach = o.gross > 0 ? z(Math.log(o.gross), g.gross, g.grossSpread) : 0;
  const loved = o.series ? z(o.audience, n.audience, sp?.audience ?? 0) : 0;
  const series = z(o.series ? 1 : 0, g.series, Math.sqrt(g.series * (1 - g.series))) + loved;
  return [money, acclaim, reach, series];
}

/** How many spreads `x` lands from `mean`; nothing where the world has no spread to read it in. */
function z(x: number, mean: number, spread: number): number {
  return spread > 0 ? (x - mean) / spread : 0;
}

/**
 * How much more a studio makes of a film than the typical studio of its kind would, past its money (the engine's own
 * money rules read that, and each kind's own habits already make what such a studio usually wants): each other goal's
 * score, times how much more than `typical` the studio cares about it. 0 for a typical studio, and in a world that
 * has not measured its typical studios yet.
 */
export function goalLean(weights: readonly number[], typical: readonly number[] | undefined, scores: readonly number[]): number {
  if (!typical) return 0;
  let lean = 0;
  for (let g = 1; g < GOALS.length; g++) lean += ((weights[g] ?? 0) - (typical[g] ?? 0)) * (scores[g] ?? 0);
  return lean;
}

/**
 * What money a film brings is worth to a studio leaning `lean` on it: more when the film does what it is in the
 * business for, less when it works against that. A loss on a film it is glad of hurts it less; on one it is not, more.
 */
export function goalValue(money: number, lean: number): number {
  return money * Math.exp(Math.sign(money) * lean);
}
