/**
 * design/open-calendar-redesign.md §15.5 (studio tendencies): each studio has its own taste and risk.
 * Derived from hashKey(seed, studio) and the studio kind, so nothing is stored and no seed's world changes.
 * Pure and derived on the fly: passes the layering test (rank 2, importing only core and studio).
 */
import { hashKey } from '../core/rng.ts';
import { clamp } from '../core/util.ts';
import { STUDIO_KINDS, type StudioKind } from './studios.ts';

export interface StudioTendencies {
  /** Multiplier (approx 0.3 to 2.0) on each genre (0..9) */
  readonly genreTaste: readonly number[];
  /** How far above/below difficulty a package must be to greenlight (0.5 to 1.6) */
  readonly riskAppetite: number;
  /** How much named cast bankability counts in package strength (0.4 to 1.8) */
  readonly starReliance: number;
  /** Probability of giving a note during development/shooting (0.05 to 0.6) */
  readonly noteFrequency: number;
  /** How aggressively the studio pushes its notes / penalties for refusal (0.5 to 1.6) */
  readonly noteSeverity: number;
}

/** Uniform pseudo-random float [0, 1) from hashKey. */
function hashFloat(seed: number, studio: number, salt: number): number {
  return (hashKey(seed, studio, salt) >>> 0) / 4294967296;
}

export function studioTendencies(seed: number, studio: number, kindIndex: number): StudioTendencies {
  const kind: StudioKind = STUDIO_KINDS[kindIndex] ?? STUDIO_KINDS[0]!;
  const k = kind.key;

  // Base values tailored by studio kind
  let baseRisk = 1.0;
  let baseStar = 1.0;
  let baseNoteFreq = 0.25;
  let baseNoteSev = 1.0;

  switch (k) {
    case 'indie':
      baseRisk = 1.2;
      baseStar = 0.65;
      baseNoteFreq = 0.15;
      baseNoteSev = 0.8;
      break;
    case 'prestige':
      baseRisk = 1.0;
      baseStar = 1.1;
      baseNoteFreq = 0.25;
      baseNoteSev = 1.1;
      break;
    case 'blockbuster':
      baseRisk = 0.8; // conservative, requires strong package
      baseStar = 1.45;
      baseNoteFreq = 0.40;
      baseNoteSev = 1.3;
      break;
    case 'mid':
      baseRisk = 0.95;
      baseStar = 1.05;
      baseNoteFreq = 0.30;
      baseNoteSev = 1.0;
      break;
    case 'streamer':
      baseRisk = 1.1;
      baseStar = 0.9;
      baseNoteFreq = 0.20;
      baseNoteSev = 0.9;
      break;
  }

  // Draw per-studio deterministic variance
  const uRisk = hashFloat(seed, studio, 101);
  const uStar = hashFloat(seed, studio, 102);
  const uFreq = hashFloat(seed, studio, 103);
  const uSev = hashFloat(seed, studio, 104);

  const riskAppetite = clamp(baseRisk + (uRisk - 0.5) * 0.3, 0.5, 1.6);
  const starReliance = clamp(baseStar + (uStar - 0.5) * 0.3, 0.4, 1.8);
  const noteFrequency = clamp(baseNoteFreq + (uFreq - 0.5) * 0.15, 0.05, 0.6);
  const noteSeverity = clamp(baseNoteSev + (uSev - 0.5) * 0.3, 0.5, 1.6);

  // Genre tastes: 10 genres. Each studio has 1-2 favoured genres and 1 disfavoured.
  const fav1 = Math.floor(hashFloat(seed, studio, 201) * 10);
  let fav2 = Math.floor(hashFloat(seed, studio, 202) * 10);
  if (fav2 === fav1) fav2 = (fav2 + 1) % 10;
  let disfav = Math.floor(hashFloat(seed, studio, 203) * 10);
  if (disfav === fav1 || disfav === fav2) disfav = (disfav + 2) % 10;

  const genreTaste = Array.from({ length: 10 }, (_, g) => {
    let t = 1.0;
    if (g === fav1) t += 0.5 + hashFloat(seed, studio, 300 + g) * 0.3;
    else if (g === fav2) t += 0.3 + hashFloat(seed, studio, 300 + g) * 0.2;
    else if (g === disfav) t -= 0.4 + hashFloat(seed, studio, 300 + g) * 0.2;
    else t += (hashFloat(seed, studio, 300 + g) - 0.5) * 0.2;
    return Math.round(clamp(t, 0.3, 2.0) * 100) / 100;
  });

  return {
    genreTaste,
    riskAppetite: Math.round(riskAppetite * 100) / 100,
    starReliance: Math.round(starReliance * 100) / 100,
    noteFrequency: Math.round(noteFrequency * 100) / 100,
    noteSeverity: Math.round(noteSeverity * 100) / 100,
  };
}
