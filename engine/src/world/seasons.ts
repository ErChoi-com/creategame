/**
 * design/part-08 §8.6 (the release calendar) and mogul-features-plan step 3: when a film comes out matters. More
 * people go to the movies in some quarters than others, and films out in the same quarter share the screens.
 *
 * Nothing in the simulation produces a season, so it is a fact about each world (plan §8, user 2026-12-03): every
 * number here is a range, and each world draws its own value inside it from its seed. The season drifts slowly: a
 * fresh draw at the end of each span, blended year by year from one to the next. Spans differ in length (`SPAN_YEARS`),
 * each drawn on its own, so one boom in moviegoing lasts six years and the next bust seventeen (user 2026-12-04).
 * The draws are the same every time they are read.
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream } from '../core/rng.ts';

type Range = readonly [number, number];

/**
 * The yearly curve of moviegoing: two waves. `summer` is the size of the one-a-year wave and `summerAt` where it
 * peaks (in quarters from the start of the year: 2 = the start of Q3); `holiday` is the size of the twice-a-year
 * wave, peaking at `holidayAt` and two quarters later (early summer and the year-end holidays). Over the four
 * quarters of a year the curve averages exactly 1, so seasons move money between quarters and never add any.
 * `audience` is how many people go to the movies at all, against other decades: moviegoing has its booms and busts.
 */
export const SEASON_RANGES = { summer: [0.04, 0.14], summerAt: [1.6, 2.4], holiday: [0.02, 0.08], holidayAt: [0.9, 1.3], audience: [0.8, 1.2] } as const satisfies Record<string, Range>;

/**
 * How films out together compete (§8.6): `crowding`, how much a crowded quarter cuts each opening against a typical
 * one (near 1: a quarter has only so many screens, so a crowd takes close to its full share of them; at 0.2–0.5 films
 * sorted so hard into the busy seasons that Q1 kept under a tenth of releases); `crossGenre`, how much a film of another genre counts against yours next to one of your own (counter-
 * programming falls out of it, with no table of genre pairs); `patience`, what a studio with money to spare gives up
 * per quarter it waits for a better date (a studio short of money waits less, by `affords`); `forgetting`, how much of
 * a performance's awards buzz voters lose for each quarter between its release and the year's end (part-10).
 */
export const MARKET_RANGES = { crowding: [0.7, 1.1], crossGenre: [0.3, 0.6], patience: [0.02, 0.06], forgetting: [0.02, 0.06] } as const satisfies Record<string, Range>;

/** How much of its buzz a film released in quarter `q` keeps by awards time (part-10): voters forget. */
export function awardsMemory(forgetting: number, q: number): number {
  return Math.pow(1 - forgetting, 3 - (q % 4));
}

const SEASON_KEYS = Object.keys(SEASON_RANGES) as (keyof typeof SEASON_RANGES)[];
const MARKET_KEYS = Object.keys(MARKET_RANGES) as (keyof typeof MARKET_RANGES)[];

function draw(seed: number, entity: number, time: number, range: Range): number {
  return range[0] + (range[1] - range[0]) * stream(seed, Purpose.season, entity, time).float();
}

/** How long one span of the season lasts, in years, before it has blended fully into the next draw. */
export const SPAN_YEARS: Range = [4, 18];

// Where each span starts, per part of the season: one world's worth, grown as the years are read. Each length is
// drawn once, so finding a year's span is a search, and a late year costs no more than an early one.
let spansFor = Number.NaN;
const spanStarts = new Map<number, number[]>();

/** The span year `y` falls in, for part `idx` of the season, and how far through it the year is (0 to 1). */
function spanAt(seed: number, idx: number, y: number): { span: number; t: number } {
  if (seed !== spansFor) { spanStarts.clear(); spansFor = seed; }
  let starts = spanStarts.get(idx);
  if (!starts) spanStarts.set(idx, (starts = [0]));
  while ((starts[starts.length - 1] as number) <= y) starts.push((starts[starts.length - 1] as number) + spanLength(seed, idx, starts.length - 1, SPAN_YEARS));
  let lo = 0, hi = starts.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((starts[mid] as number) <= y) lo = mid; else hi = mid - 1;
  }
  const a = starts[lo] as number, b = starts[lo + 1] as number;
  return { span: lo, t: (y - a) / (b - a) };
}

function spanLength(seed: number, entity: number, time: number, range: Range): number {
  return range[0] + (range[1] - range[0]) * stream(seed, Purpose.season, entity, time, 1).float();
}

/** The season's shape in year `y` (years from the start): this span's draw blended toward the next one's. */
export function seasonShape(seed: number, y: number): Record<keyof typeof SEASON_RANGES, number> {
  const out = {} as Record<keyof typeof SEASON_RANGES, number>;
  SEASON_KEYS.forEach((k, idx) => {
    const { span, t } = spanAt(seed, idx, Math.max(0, y));
    const a = draw(seed, idx, span, SEASON_RANGES[k]);
    const b = draw(seed, idx, span + 1, SEASON_RANGES[k]);
    out[k] = a + t * (b - a);
  });
  return out;
}

/**
 * How many films the audience can take in, in year `y` (§8.6): the competition the world met in its first year
 * (`first`, norms.crowd), grown or shrunk as moviegoing booms and busts. It never follows the films themselves: an
 * industry that makes more films than people watch splits the same audience, so each one earns less (user
 * 2026-12-04: nothing reigns; a crowd measured from the films grew with them, so more films never cost anyone).
 */
export function audienceRoom(seed: number, y: number, first: number | undefined): number | undefined {
  return first === undefined ? undefined : (first * seasonShape(seed, y).audience) / seasonShape(seed, 0).audience;
}

/** How many people go to the movies in quarter `q` (quarters from the start) against the year's average of 1. */
export function seasonFactor(seed: number, q: number): number {
  const s = seasonShape(seed, Math.floor(q / 4));
  const at = q % 4;
  return 1 + s.summer * Math.cos((2 * Math.PI * (at - s.summerAt)) / 4) + s.holiday * Math.cos(Math.PI * (at - s.holidayAt));
}

/** This world's release market (`MARKET_RANGES`), drawn once. */
export function releaseMarket(seed: number): Record<keyof typeof MARKET_RANGES, number> {
  const out = {} as Record<keyof typeof MARKET_RANGES, number>;
  MARKET_KEYS.forEach((k, idx) => { out[k] = draw(seed, 100 + idx, 0, MARKET_RANGES[k]); });
  return out;
}

/** The competition a film of `genre` and `size` meets from the films out with it: its own genre in full, others by `crossGenre`. */
export function crowdOf(total: number, sameGenre: number, size: number, crossGenre: number): number {
  return Math.max(0, sameGenre - size) + crossGenre * Math.max(0, total - sameGenre);
}

/**
 * A film's share of the screens against a typical quarter (§8.6): 1 when it meets the world's typical competition,
 * more in an empty quarter, less in a crowded one. `typical` is measured from the world's own releases (norms.crowd);
 * a world that has not measured it yet treats every quarter as typical.
 */
export function crowdFactor(crowd: number, typical: number | undefined, crowding: number): number {
  if (!typical || typical <= 0) return 1;
  return (1 + crowding) / (1 + crowding * clamp(crowd / typical, 0, 10));
}
