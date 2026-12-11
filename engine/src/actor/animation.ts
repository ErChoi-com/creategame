/**
 * Animation as a track, not a genre (design/part-09 §9, §10.5; Python actor/offers.py,
 * actor/reception.py, actor/rating.py — inspiration, not a transplant).
 *
 * Animation is orthogonal to genre: an animated family film is genre "family" with the
 * animation medium on top, and the Persona still updates against the genre, never against
 * "animation" as an affinity. What the medium changes:
 * - Budgets: animated features run $80–180M (part-09 Animation row).
 * - Schedule: a longer production pipeline than the same live-action budget (+1 quarter),
 *   while a voice actor's own gig is short (1 quarter for a film, 2 for a series season).
 * - Opening: driven by brand/franchise demand, not one voice star's draw (Python reception
 *   coefficients: star-power 0.001, demand 0.009, same total weight as live action's
 *   0.005/0.005 — a different mix, not a bigger opening).
 * - Merchandise: the biggest multiplier in the game (part-09: toy-driven family/animation
 *   1.5–3.2x; here 1.6x on the existing merchShare path, with franchise-length pull).
 * - Acting: voice work has no Look gate and no age cliff in the TS engine — because neither
 *   gate exists here at all (actor/casting.ts header: the hard gates were cut). What does
 *   exist is the age-mismatch penalty, scaled to 0.15 for animation (Python
 *   ANIMATION_AGE_MISMATCH_MULT), and it is applied wherever the TS code scores age fit.
 * - Rating: the content rating reads friendlier by the -18 offset (Python rating.py). The TS
 *   engine has no rating-cut negotiation, so the rating is a read only in v1: it is computed
 *   and surfaced, it never gates anything. A cut-for-a-friendlier-band decision is left out.
 * - Series: an animated series is a distinct case from a single animated film (Python v30):
 *   its voice gig scales with the season (2 quarters here; TS tracks no episode count, so
 *   the season is one number, not a per-episode curve), and its production runs longer too.
 * - Frequency: about 10% of fresh slate listings are animation, rolled separately from genre
 *   (Python ANIMATION_CHANCE 0.10).
 */
import { KINDS } from './ambition.ts';
import { quartersFor } from './casting.ts';
import { GENRES, type Genre } from './persona.ts';

/** How often a fresh listing is animation, rolled separately from genre. */
export const ANIMATION_CHANCE = 0.1;
/** Animated-feature budget norm, $M (part-09 Animation row) — a typical range only, never a
 * gate: a player or a studio can make an animated film at any budget they can afford, cheap
 * or expensive, and nothing in the engine blocks, caps, or rejects it for being outside it. */
export const ANIMATION_BUDGET: readonly [number, number] = [80, 180];
/** Merchandise multiplier for animated films: the biggest in the game. */
export const ANIMATION_MERCH_MULT = 1.6;
/** Animated opening coefficients (Python reception.py): star power barely matters, demand does. */
export const ANIMATION_OPENING_STAR_POWER_COEF = 0.001;
export const ANIMATION_OPENING_DEMAND_COEF = 0.009;
/** Live-action opening coefficients, for comparison (reception.ts expectedOpening). */
export const LIVE_OPENING_STAR_POWER_COEF = 0.005;
export const LIVE_OPENING_DEMAND_COEF = 0.005;
/**
 * The phase split — NOT one longer production multiplier. An animated film's phases run
 * in opposite directions from live action:
 * - Shoot / recording is SHORTER: the booth is fast (shootQuarters = the usual budget
 *   curve minus one, floor 1). The actor's own gig is shorter still (voiceQuarters: 1).
 * - Post-production is LONGER: postQuarters 3 against live action's 1 — the animation
 *   pipeline (rendering, compositing) runs long behind the scenes.
 * - Development is LONGER too: an animated project greenlights slower
 *   (DEVELOPMENT_GREENLIGHT_MULT 0.7 on the greenlight chance in stepDevelopment, so it
 *   waits ~1.4x as long in development on average).
 * Total production time is still longer for animation (shoot 1 + post 3 = 4 quarters
 * against live action's 2 + 1 = 3 at a $100M budget), but the shape is the point: short
 * recording, long post, slow development — and the code keeps the three numbers separate.
 */
export const ANIMATION_POST_QUARTERS = 3;
export const LIVE_POST_QUARTERS = 1;
export const ANIMATION_DEVELOPMENT_GREENLIGHT_MULT = 0.7;

/** Shoot / recording quarters: the usual budget curve, minus one when animated (floor 1). */
export function shootQuarters(budget: number, isSeries: boolean, isAnimation: boolean): number {
  return Math.max(1, quartersFor(budget, isSeries) - (isAnimation ? 1 : 0));
}

/** Post-production quarters: 3 for animation, 1 for live action. */
export function postQuarters(isAnimation: boolean): number {
  return isAnimation ? ANIMATION_POST_QUARTERS : LIVE_POST_QUARTERS;
}

/** Shoot plus post: the whole production span from cameras (or booth) to release. */
export function totalProductionQuarters(budget: number, isSeries: boolean, isAnimation: boolean): number {
  return shootQuarters(budget, isSeries, isAnimation) + postQuarters(isAnimation);
}
/** A voice actor's own calendar cost: one quarter for a film, two for a series season. */
export const VOICE_QUARTERS_FILM = 1;
export const VOICE_QUARTERS_SERIES = 2;
/** Age-mismatch penalty scale for voice roles: defined where it is applied (casting.ts ageMismatchPenalty). */
export { ANIMATION_AGE_MISMATCH_MULT } from './casting.ts';
/** Content-rating offset for animation (Python ANIMATION_RATING_OFFSET): friendlier bands. */
export const ANIMATION_RATING_OFFSET = -18;

const RATING_BASELINE: Readonly<Record<Genre, number>> = {
  drama: 4, comedy: -4, action: 8, horror: 18, thriller: 6,
  romance: -2, scifi: 2, period: 0, family: -22, crime: 10,
  fantasy: 2, western: 10, musical: -12, war: 16, sports: -6, superhero: 4,
};
export const RATING_BANDS: readonly (readonly [number, string])[] = [
  [-25, 'G'], [0, 'PG'], [25, 'PG-13'], [50, 'R'], [Infinity, 'NC-17'],
] as const;

/**
 * A film's content rating score: its genre baseline, how hard it lands (critic vs typical),
 * and -18 when animated. A read, not a decision: nothing in v1 gates on it.
 */
export function ratingScore(genre: string, critic: number, isAnimation: boolean): number {
  const base = RATING_BASELINE[(GENRES as readonly string[]).includes(genre) ? (genre as Genre) : 'drama'] ?? 0;
  return base + 0.3 * (critic - 50) + (isAnimation ? ANIMATION_RATING_OFFSET : 0);
}

export function ratingBand(score: number): string {
  for (const [bound, label] of RATING_BANDS) if (score < bound) return label;
  return 'NC-17';
}

/**
 * An actor's own calendar cost for a role. A voice gig is 1 quarter for a film and 2 for a
 * series season; anything else is the film's own quarters. (The production's quarters and the
 * actor's quarters are different numbers on purpose: the pipeline runs long, the booth is fast.)
 */
export function voiceQuarters(filmQuarters: number, isSeries: boolean, isAnimation: boolean): number {
  if (!isAnimation) return filmQuarters;
  return isSeries ? VOICE_QUARTERS_SERIES : VOICE_QUARTERS_FILM;
}

/** The quarters a part on this film holds on its actor's calendar (voiceQuarters, read off the film row). */
export function partQuarters(films: { get(c: 'quarters' | 'kind' | 'animation', i: number): number }, film: number): number {
  return voiceQuarters(films.get('quarters', film), KINDS[films.get('kind', film)] === 'tv', films.get('animation', film) === 1);
}
