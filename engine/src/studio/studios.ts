/**
 * design/part-08-the-studio.md §8.2 and world-sim-plan §2.3 — the studios: five kinds (indie house,
 * mid-major, prestige house, blockbuster machine, streamer), each with its own slate size, budgets
 * and mix of film kinds. About 100 studios release about 600 films a year.
 */
import type { FilmKind } from '../actor/ambition.ts';
import type { Gatekeeper } from '../actor/standing.ts';

export interface StudioKind {
  readonly key: string;
  readonly name: string;
  readonly count: number;
  readonly filmsPerYear: number;
  /** Budget range in $M, sampled log-uniformly. */
  readonly budget: readonly [number, number];
  readonly mix: Readonly<Partial<Record<FilmKind, number>>>;
  readonly startCash: number;
}

export const STUDIO_KINDS: readonly StudioKind[] = [
  { key: 'indie', name: 'indie house', count: 40, filmsPerYear: 3, budget: [0.4, 9], mix: { indie: 0.7, prestige: 0.2, tv: 0.1 }, startCash: 20 },
  { key: 'mid', name: 'mid-major', count: 25, filmsPerYear: 7, budget: [8, 70], mix: { studio: 0.55, tv: 0.2, prestige: 0.1, sequel: 0.15 }, startCash: 300 },
  { key: 'prestige', name: 'prestige house', count: 12, filmsPerYear: 4, budget: [4, 45], mix: { prestige: 0.6, indie: 0.2, studio: 0.2 }, startCash: 150 },
  { key: 'blockbuster', name: 'blockbuster machine', count: 8, filmsPerYear: 9, budget: [60, 260], mix: { tentpole: 0.55, sequel: 0.35, studio: 0.1 }, startCash: 1500 },
  { key: 'streamer', name: 'streamer', count: 15, filmsPerYear: 10, budget: [5, 90], mix: { tv: 0.5, studio: 0.3, indie: 0.1, prestige: 0.1 }, startCash: 800 },
];

/** Who is casting a film of each kind (§4.3's gatekeeper table). */
export const KIND_GATEKEEPER: Record<FilmKind, Gatekeeper> = {
  indie: 'indie', studio: 'streamer', tentpole: 'tentpole', sequel: 'franchise', prestige: 'auteur', tv: 'network',
};

export const KIND_WORDS: Record<FilmKind, string> = {
  indie: 'an indie', studio: 'a studio picture', tentpole: 'a tentpole', sequel: 'a sequel', prestige: 'a prestige drama', tv: 'a TV season',
};

/** Cast slots per kind: [leads, supporting, bit]. */
export const KIND_SLOTS: Record<FilmKind, readonly [number, number, number]> = {
  indie: [1, 1, 2], studio: [1, 2, 2], tentpole: [1, 3, 3], sequel: [1, 2, 3], prestige: [1, 2, 2], tv: [1, 2, 2],
};

/** Script quality offset by kind: prestige houses buy better scripts; tentpoles run on spectacle. */
export const KIND_SCRIPT: Record<FilmKind, number> = { indie: 0, studio: -2, tentpole: -4, sequel: -6, prestige: 6, tv: 0 };
