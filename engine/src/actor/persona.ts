/**
 * design/part-04-the-actor.md §4.2 — the Persona (the typecasting engine): what the industry
 * thinks you are. Two affinity vectors plus a derived Legibility. Ported from
 * callback/engine/actor/persona.py; the vectors are shorter (16 genres, 6 types, DESIGN.md; six added 2026-12-11) but
 * every function works on any vector length, so the parity test runs Python's own lengths.
 */
import { clamp } from '../core/util.ts';
import { BILLING_WEIGHT, type Billing } from './standing.ts';

export const GENRES = ['drama', 'comedy', 'action', 'horror', 'thriller', 'romance', 'scifi', 'period', 'family', 'crime',
  'fantasy', 'western', 'musical', 'war', 'sports', 'superhero'] as const;
export type Genre = (typeof GENRES)[number];
export const TYPES = ['hero', 'romantic', 'villain', 'everyman', 'character', 'authority'] as const;
export type RoleType = (typeof TYPES)[number];

export const GENRE_WORDS: Record<Genre, string> = {
  drama: 'drama', comedy: 'comedy', action: 'action', horror: 'horror', thriller: 'thriller',
  romance: 'romance', scifi: 'science fiction', period: 'period piece', family: 'family film', crime: 'crime',
  fantasy: 'fantasy', western: 'western', musical: 'musical', war: 'war film', sports: 'sports film', superhero: 'superhero film',
};
export const TYPE_WORDS: Record<RoleType, string> = {
  hero: 'the hero', romantic: 'the love interest', villain: 'the villain', everyman: 'the everyman',
  character: 'a character actor', authority: 'an authority figure',
};

const AFFINITY_GAIN = 6;
const AFFINITY_BLEED = 0.8;
export const LEGIBILITY_LOW_MAX = 35;
export const LEGIBILITY_MID_MAX = 70;

export function receptionFactor(audience: number): number {
  return clamp(0.4 + audience / 100, 0.4, 1.6);
}

/** 100 × (max − mean) / max of one vector. */
export function concentration(v: readonly number[]): number {
  let peak = -Infinity;
  let sum = 0;
  for (const x of v) {
    if (x > peak) peak = x;
    sum += x;
  }
  if (peak <= 0) return 0;
  return (100 * (peak - sum / v.length)) / peak;
}

/** How sharply defined you are: the two vectors' concentrations, averaged. */
export function legibility(genre: readonly number[], type: readonly number[]): number {
  return (concentration(genre) + concentration(type)) / 2;
}

export function legibilityBand(l: number): 'low' | 'mid' | 'high' {
  return l <= LEGIBILITY_LOW_MAX ? 'low' : l <= LEGIBILITY_MID_MAX ? 'mid' : 'high';
}

/** Critics' penalty for repetition: 0 for two in a row, then 2 per credit, capped at 12. */
export function staleness(sameLane: number): number {
  return clamp(2 * (sameLane - 2), 0, 12);
}

export interface PersonaUpdate {
  readonly genre: number[];
  readonly type: number[];
  readonly sameLane: number;
}

/** §4.2's post-project update: the project's genre and type gain, every other slot bleeds. */
export function updatePersona(
  genre: readonly number[], type: readonly number[], sameLane: number,
  genreIndex: number, typeIndex: number, billing: Billing, audience: number,
): PersonaUpdate {
  const bw = BILLING_WEIGHT[billing];
  const gain = AFFINITY_GAIN * bw * receptionFactor(audience);
  const bleed = AFFINITY_BLEED * bw;
  return {
    genre: genre.map((v, i) => clamp(i === genreIndex ? v + gain : v - bleed, 0, 100)),
    type: type.map((v, i) => clamp(i === typeIndex ? v + gain : v - bleed, 0, 100)),
    sameLane: bw >= 0.55 ? sameLane + 1 : 0,
  };
}

/** The breaking-type payoff: the whole profile loosens toward its own mean. */
export function resetTowardMiddle(v: readonly number[], pull = 0.5): number[] {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return v.map((x) => x + pull * (mean - x));
}

export function topIndex(v: readonly number[]): number {
  let best = 0;
  for (let i = 1; i < v.length; i++) if ((v[i] as number) > (v[best] as number)) best = i;
  return best;
}
