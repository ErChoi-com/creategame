/**
 * design/part-09-genres-franchises-and-tie-ins.md §9.4 — adaptations, taken selectively from the
 * legacy Python engine (inspiration, not a transplant). Five source types only; a source's
 * popularity scales both what it brings (a built-in audience) and what it risks (critics
 * judging the fidelity). What was deliberately left out: cross-medium animated/live-action
 * pairs, a fidelity dial and fan backlash, life rights, a marketing discount, haggling, and
 * public-domain / foreign-remake / toy-line sources.
 *
 * Layering: this module is pure tables and arithmetic over an Rng (core only). Reception
 * (actor/reception.ts) must never import it — game/production.ts computes the two numbers
 * and passes them in (see the layering note there).
 */
import type { Rng } from '../core/rng.ts';

/** The five kinds of source a film can be adapted from. */
export const SOURCE_NAMES = ['novel', 'comic', 'true_story', 'video_game', 'stage'] as const;
export type SourceName = (typeof SOURCE_NAMES)[number];

/** How well known a source is. */
export const SOURCE_POPS = ['obscure', 'known', 'beloved'] as const;
export type SourcePop = (typeof SOURCE_POPS)[number];

/** The share of adaptations at each popularity: most sources are barely known, few are beloved. */
export const SOURCE_POP_WEIGHTS: readonly [SourcePop, number][] = [['obscure', 0.45], ['known', 0.40], ['beloved', 0.15]];

/** How strongly a source's popularity scales its effects: a beloved book brings twice the crowd and twice the scrutiny. */
export const SOURCE_POP_SCALE: Readonly<Record<SourcePop, number>> = { obscure: 0.4, known: 1.0, beloved: 2.0 };

/** The share of fresh slate originals that are adaptations (non-franchise, non-TV only). */
export const ADAPTATION_CHANCE = 0.12;

/** What a source brings: a built-in audience, in audience points before its popularity scale. */
export const ADAPTATION_AUDIENCE = 10;
/** What a source risks: critics judging the fidelity, in critic points before its popularity scale. */
export const ADAPTATION_CRITIC = -5;

/** How much of a film's budget the rights cost, as a ceiling paid from personal cash when optioning. */
export const SOURCE_RIGHTS_RATE: Readonly<Record<SourceName, number>> = {
  novel: 0.03, stage: 0.03, true_story: 0.035, comic: 0.07, video_game: 0.07,
};

/** How much heat optioning a source adds to a project in development, as a momentum pull. */
export const SOURCE_PULL: Readonly<Record<SourceName, number>> = {
  novel: 0.9, true_story: 0.9, stage: 0.8, comic: 1.3, video_game: 1.3,
};

/** A source's popularity, drawn on the caller's stream. */
export function drawSourcePop(r: Rng): SourcePop {
  const u = r.float();
  let acc = 0;
  for (const [pop, w] of SOURCE_POP_WEIGHTS) {
    acc += w;
    if (u < acc) return pop;
  }
  return 'beloved';
}

/** The reception effects of an adaptation, scaled by how well known its source is. The source type does not change them: a beloved comic and a beloved novel bring the same crowd and the same scrutiny. */
export function adaptationEffects(_source: SourceName, pop: SourcePop): { audience: number; critic: number } {
  const scale = SOURCE_POP_SCALE[pop];
  return { audience: ADAPTATION_AUDIENCE * scale, critic: ADAPTATION_CRITIC * scale };
}

/** The rights ceiling for optioning a source on a film of this budget, in $M. */
export function rightsCost(source: SourceName, budget: number): number {
  return SOURCE_RIGHTS_RATE[source] * budget;
}

/** The momentum an optioned source adds to a project in development. */
export function optionMomentum(source: SourceName): number {
  return 0.2 * SOURCE_PULL[source];
}

/** The FILMS column values for a source and its popularity (0 = an original screenplay). */
export function sourceCode(source: SourceName): number {
  return SOURCE_NAMES.indexOf(source) + 1;
}

/** The source stored on a film, or null for an original screenplay. */
export function sourceOf(code: number): SourceName | null {
  return code >= 1 && code <= SOURCE_NAMES.length ? SOURCE_NAMES[code - 1]! : null;
}

/** The popularity stored on a film. */
export function sourcePopOf(code: number): SourcePop {
  return SOURCE_POPS[code] ?? 'obscure';
}
