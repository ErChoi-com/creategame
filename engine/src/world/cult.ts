/**
 * The cult film (design part-09 §9.9, .planning/09-CULT-FILMS-PLAN.md): a film that flopped with its audience but
 * had something in it finds that audience later. The numbers only; game/cult.ts runs them once a year.
 *
 * §9.9 gives the shape: a film whose audience score was under 45 at release, with critics above 62 or something
 * else strange and strong about it, builds a cult following over the next ten to twenty-five years, and is
 * reappraised once that following passes 70. The world decides how fast, not the player: a film whose genre is
 * hot again, whose studio still puts it in front of people, and whose director or stars became famous later is
 * found sooner (plan 09 §2). None of these is a wall: each is a slope, so two identical flops in one career can
 * end up in different places because the world they aged in was different.
 *
 * Reappraisal never changes what a film scored. It changes what the film is worth, never what it was (plan 09,
 * "Where it must NOT reach").
 */
import { clamp } from '../core/util.ts';

/**
 * §9.9's lines, on its own scale: an audience score under 45 is a flop, critics over 62 liked it. A world measures
 * its own scores (actor/standing.ts Norms), so the lines are read as how far each sits from the typical film in
 * typical steps: 45 is about one step under the usual audience score, 62 about two thirds of a step over the usual
 * critics' score. Before a world has measured anything the doc's own numbers stand.
 */
export const CULT_AUDIENCE_LINE = 45;
export const CULT_CRITIC_LINE = 62;
export const AUDIENCE_STEPS_UNDER = 1;
export const CRITIC_STEPS_OVER = 0.7;
/** The following at which the town calls it a classic (§9.9: "cult_score > 70"). */
export const CULT_THRESHOLD = 70;
/** Years before anyone looks back, and the years over which it can still be found (§9.9: ten to twenty-five years on). */
export const CULT_FIRST_YEAR = 3;
export const CULT_FULL_UNTIL = 25;
export const CULT_FADE_YEARS = 12;
/** How many years a reappraised film pays its people again (§9.9: "the actor keeps getting cheques"). */
export const RESIDUAL_YEARS = 12;

/** What a typical film scores in this world, and how far films usually land from it (actor/standing.ts Norms). */
export interface CultScale {
  readonly audience: number;
  readonly audienceSpread: number;
  readonly critic: number;
  readonly criticSpread: number;
}

/** The lines a world draws for §9.9, from its own scale; the doc's numbers when it has none yet. */
export function cultLines(scale: CultScale | null): { readonly audience: number; readonly critic: number; readonly audienceStep: number; readonly criticStep: number } {
  if (!scale || scale.audienceSpread <= 0 || scale.criticSpread <= 0) return { audience: CULT_AUDIENCE_LINE, critic: CULT_CRITIC_LINE, audienceStep: 10, criticStep: 10 };
  return {
    audience: scale.audience - AUDIENCE_STEPS_UNDER * scale.audienceSpread,
    critic: scale.critic + CRITIC_STEPS_OVER * scale.criticSpread,
    audienceStep: scale.audienceSpread,
    criticStep: scale.criticSpread,
  };
}

/**
 * How much a film has in it to be found, 0 when nothing (part-09 §9.9). Two things must be true at once: the
 * audience stayed away, and something about the film was strong. How far under the audience line it landed sets
 * how much was missed; critics near or over their line, a cut the studio took away from its director, or a
 * performance that went past the film are each a reason someone goes back to it. Slopes, not walls: a film just
 * over a line keeps a little of its chance.
 */
export function cultPromise(audience: number, critic: number, recut: boolean, transcendent: boolean, scale: CultScale | null): number {
  const line = cultLines(scale);
  const missed = Math.min(1, (line.audience + 0.25 * line.audienceStep - audience) / line.audienceStep);
  if (missed <= 0) return 0;
  const strong = Math.max(0, Math.min(1.2, (critic - (line.critic - 0.6 * line.criticStep)) / (1.4 * line.criticStep))) + (recut ? 0.5 : 0) + (transcendent ? 0.4 : 0);
  return missed * Math.min(1.5, strong);
}

/** How far into its afterlife a film is: nobody looks back for the first years, and after enough years nobody new does. */
export function cultWindow(yearsOut: number): number {
  if (yearsOut < CULT_FIRST_YEAR) return 0;
  if (yearsOut <= CULT_FULL_UNTIL) return 1;
  return Math.max(0, 1 - (yearsOut - CULT_FULL_UNTIL) / CULT_FADE_YEARS);
}

/** What the world around the film is doing this year (plan 09 §2). */
export interface CultWorld {
  /** Its genre's heat now, and the mean heat over all genres: a genre that is booming again pulls its old flops back up. */
  readonly genreHeat: number;
  readonly meanHeat: number;
  /** Its studio is still open, so somebody is putting it back in circulation. */
  readonly studioOpen: boolean;
  /** The best Prestige now among the people who made it (director and billed cast, living): the nobody who became important. */
  readonly bestPrestige: number;
  /** A draw in [0, 1): word of mouth is uneven. */
  readonly luck: number;
}

/** Following added this year, in points out of 100 (§9.9). About 5 a year for a film with everything going for it. */
export function cultGrowth(promise: number, yearsOut: number, w: CultWorld): number {
  const window = cultWindow(yearsOut);
  if (promise <= 0 || window <= 0) return 0;
  const genre = clamp(w.meanHeat > 0 ? w.genreHeat / w.meanHeat : 1, 0.6, 1.7);
  const home = w.studioOpen ? 1.1 : 0.85;
  const fame = 1 + 0.5 * clamp((w.bestPrestige - 40) / 40, 0, 1);
  const mouth = 0.5 + w.luck;
  return 5.2 * promise * window * genre * home * fame * mouth;
}

/** The share of a reappraisal's Prestige that reaches each job on the film: the face of it most, a bit part least. */
export const REAPPRAISAL_SHARE = { director: 1, writer: 0.6, lead: 0.9, supporting: 0.5, bit: 0.2 } as const;

/**
 * Prestige the reappraisal hands the people whose film it is, before the job's share (§9.9: "everyone attached
 * gains Prestige, retroactively"). A film critics loved more than typical carries more; never less than half.
 */
export function reappraisalPrestige(critic: number, normCritic: number): number {
  return 7 * clamp(1 + (critic - normCritic) / 30, 0.5, 1.6);
}

/** What a reappraised film pays each of its people a year, as a share of what they were first paid for it (§9.9). */
export const RESIDUAL_RATE = 0.04;
/** What a reappraised film adds to its owner's library income, as a share of its first gross (studio-economy phase 1's library). */
export const LIBRARY_REVIVAL = 0.12;

/**
 * The film's cult state in one byte (the save is near its size cap, §16.5): 0 to 200 is the following in half
 * points (0 to 100); 201 and up means reappraised, counting the years since (to 254).
 */
export const REAPPRAISED_BASE = 201;
export function followingOf(code: number): number {
  return code >= REAPPRAISED_BASE ? 100 : code / 2;
}
export function encodeFollowing(points: number): number {
  return Math.round(clamp(points, 0, 100) * 2);
}
export function isReappraised(code: number): boolean {
  return code >= REAPPRAISED_BASE;
}
export function yearsSinceReappraisal(code: number): number {
  return code >= REAPPRAISED_BASE ? code - REAPPRAISED_BASE : -1;
}
