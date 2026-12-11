/**
 * Genre traits (mogul-features-plan §8, user 2026-12-03): a genre may have a feature of its own, but never a fixed
 * number. Each trait is a range per genre; every world draws its own value inside it, from the world seed, so two
 * worlds differ and one world stays the same. Nothing is stored: the draw is the same every time it is read.
 */
import { Purpose, stream } from '../core/rng.ts';
import type { Genre } from '../actor/persona.ts';
import { GENRES } from '../actor/persona.ts';

export type TraitRange = readonly [number, number];

/**
 * Extra chance a shooting quarter has a setback, on top of the set's chaos (part-07 §7.6): stunts and effects work
 * break more often. A range, not a value.
 */
export const SETBACK_RISK: Readonly<Record<Genre, TraitRange>> = {
  drama: [0, 0.02], comedy: [0, 0.03], action: [0.04, 0.12], horror: [0.01, 0.05], thriller: [0.01, 0.04],
  romance: [0, 0.02], scifi: [0.03, 0.1], period: [0.01, 0.04], family: [0, 0.03], crime: [0.01, 0.04],
  // Added 2026-12-11: effects and creature work (fantasy, superhero), horses and remote locations (western), battle
  // scenes (war), big dance numbers (musical), staged games and injuries (sports).
  fantasy: [0.03, 0.09], western: [0.02, 0.06], musical: [0.01, 0.05], war: [0.04, 0.11], sports: [0.01, 0.05], superhero: [0.05, 0.12],
};

/**
 * How much a genre sells in toys, games and collectibles, from 0 to 1 (mogul-features step 4; studio/books.ts
 * merchShare). A range, not a value.
 */
export const MERCH_APPEAL: Readonly<Record<Genre, TraitRange>> = {
  drama: [0, 0.05], comedy: [0.05, 0.25], action: [0.35, 0.7], horror: [0.1, 0.3], thriller: [0, 0.1],
  romance: [0, 0.08], scifi: [0.45, 0.85], period: [0, 0.08], family: [0.6, 1], crime: [0, 0.1],
  // Added 2026-12-11: superhero and fantasy sell toys and games like science fiction; a musical sells its soundtrack;
  // sports sells jerseys and games a little; westerns and war films sell almost nothing.
  fantasy: [0.4, 0.8], western: [0, 0.06], musical: [0.1, 0.35], war: [0, 0.08], sports: [0.05, 0.25], superhero: [0.55, 0.95],
};

/** Every trait: its own stream number (so draws never share one) and its ranges. A new trait is one line here. */
const TRAITS = {
  setbackRisk: { id: 0, ranges: SETBACK_RISK },
  merchAppeal: { id: 1, ranges: MERCH_APPEAL },
} as const;
export type GenreTraitKey = keyof typeof TRAITS;

/** This world's value of a trait for one genre (by index into GENRES), inside the genre's range. */
export function genreTrait(seed: number, trait: GenreTraitKey, genre: number): number {
  const { id, ranges } = TRAITS[trait];
  const [lo, hi] = ranges[GENRES[genre] ?? 'drama'];
  return lo + (hi - lo) * stream(seed, Purpose.genreTrait, id, genre).float();
}

/** What this world drew, by trait, then genre (values only; the ranges are above): for the debug view and the MCP. */
export function worldGenreTraits(seed: number): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const key of Object.keys(TRAITS) as GenreTraitKey[]) out[key] = Object.fromEntries(GENRES.map((g, idx) => [g, Math.round(genreTrait(seed, key, idx) * 1000) / 1000]));
  return out;
}
