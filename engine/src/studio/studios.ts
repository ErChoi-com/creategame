/**
 * design/part-08-the-studio.md §8.2 and world-sim-plan §2.3 — the studios: five kinds (indie house,
 * mid-major, prestige house, blockbuster machine, streamer), each with its own slate size, budgets
 * and mix of film kinds. About 100 studios release about 600 films a year. A sixth kind, the media group, makes
 * none and owns studios (companies-plan.md).
 */
import type { FilmKind } from '../actor/ambition.ts';
import type { Gatekeeper } from '../actor/standing.ts';

export interface StudioKind {
  readonly key: string;
  readonly name: string;
  /** How many a world of normal size starts with: each world draws its own number in this range (companies-plan §2). */
  readonly count: readonly [number, number];
  readonly filmsPerYear: number;
  /** The sizes in $M a new studio of this kind makes. Each studio's own sizes move from here with its results (`studioSizes`). */
  readonly budget: readonly [number, number];
  readonly mix: Readonly<Partial<Record<FilmKind, number>>>;
  readonly startCash: number;
}

export const STUDIO_KINDS: readonly StudioKind[] = [
  { key: 'indie', name: 'indie house', count: [32, 48], filmsPerYear: 3, budget: [0.4, 9], mix: { indie: 0.7, prestige: 0.2, tv: 0.1 }, startCash: 20 },
  { key: 'mid', name: 'mid-major', count: [20, 30], filmsPerYear: 7, budget: [8, 70], mix: { studio: 0.55, tv: 0.2, prestige: 0.1, sequel: 0.15 }, startCash: 300 },
  { key: 'prestige', name: 'prestige house', count: [9, 15], filmsPerYear: 4, budget: [4, 45], mix: { prestige: 0.6, indie: 0.2, studio: 0.2 }, startCash: 150 },
  { key: 'blockbuster', name: 'blockbuster machine', count: [6, 10], filmsPerYear: 9, budget: [60, 260], mix: { tentpole: 0.55, sequel: 0.35, studio: 0.1 }, startCash: 1500 },
  { key: 'streamer', name: 'streamer', count: [12, 18], filmsPerYear: 10, budget: [5, 90], mix: { tv: 0.5, studio: 0.3, indie: 0.1, prestige: 0.1 }, startCash: 800 },
  // A media group makes no films and owns companies that do (companies-plan §2). It lives on what they pay up.
  { key: 'group', name: 'media group', count: [3, 7], filmsPerYear: 0, budget: [0, 0], mix: {}, startCash: 2000 },
];

/** Whether a company of this kind makes films itself; a media group only owns those that do. */
export function makesFilms(kind: number): boolean {
  return (STUDIO_KINDS[kind]?.filmsPerYear ?? 0) > 0;
}

/** What a studio makes today: its kind's starting sizes, grown or shrunk by how far it has moved (a log, 0 = none). */
export function studioSizes(kind: StudioKind, shift: number): Sizes {
  const by = Math.exp(shift);
  return { budget: [kind.budget[0] * by, kind.budget[1] * by] };
}

export type Sizes = Pick<StudioKind, 'budget'>;

/**
 * How far a studio can stretch to a film of this size ($M), 0 to 1 (part-07 §7.3): any size up to the top of
 * what it makes, then less and less. Twice its biggest is a quarter as likely. The squared fall is a design choice.
 */
export function sizeStretch(sizes: Sizes, budget: number): number {
  return Math.min(1, sizes.budget[1] / budget) ** 2;
}

/**
 * Budget pressure (part-04 §4.7, part-07 §7.6): where a film sits in what its studio makes, on a log scale. 0 at the
 * bottom of its range, 1 at the top, more past it (capped at 2). A film at the edge of what a studio can do runs hotter.
 */
export function sizePressure(sizes: Sizes, budget: number): number {
  const [lo, hi] = sizes.budget;
  if (!(hi > lo) || !(budget > 0)) return 0;
  return Math.min(2, Math.max(0, Math.log(budget / lo) / Math.log(hi / lo)));
}

/** How much of a studio's own business a film this small is, 0 to 1: it can pay for less than it usually makes, and rarely bothers. */
export function sizeInterest(sizes: Sizes, budget: number): number {
  return Math.min(1, budget / sizes.budget[0]) ** 2;
}

/** What a studio's cash lets it say yes to: a film it is short for is a harder yes, and never an impossible one (§9.5). */
export function affords(cash: number, cost: number): number {
  return Math.min(1, Math.max(0.15, cash / cost));
}

/** Living directors the town keeps for each film the studios plan a year, so a studio has a choice (world-sim-plan §2). */
export const DIRECTORS_PER_SLATE_FILM = 2;

/** Who is casting a film of each kind (§4.3's gatekeeper table). */
export const KIND_GATEKEEPER: Record<FilmKind, Gatekeeper> = {
  indie: 'indie', studio: 'streamer', tentpole: 'tentpole', sequel: 'franchise', prestige: 'auteur', tv: 'network',
};

/** Cast slots per kind: [leads, supporting, bit]. */
export const KIND_SLOTS: Record<FilmKind, readonly [number, number, number]> = {
  indie: [1, 1, 2], studio: [1, 2, 2], tentpole: [1, 3, 3], sequel: [1, 2, 3], prestige: [1, 2, 2], tv: [1, 2, 2],
};

/** Script quality offset by kind: prestige houses buy better scripts; tentpoles run on spectacle. */
export const KIND_SCRIPT: Record<FilmKind, number> = { indie: 0, studio: -2, tentpole: -4, sequel: -6, prestige: 6, tv: 0 };
