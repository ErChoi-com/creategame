/**
 * part-08 §8.6, the release calendar: when a film just shot comes out. Each date is worth its share of the audience
 * against the season and the films dated with it, less what waiting costs; a studio that cares more than most about
 * reviews (studio goals, design/open-calendar-redesign.md §15.5a) also weighs how well awards voters will remember it.
 */
import { clamp } from '../core/util.ts';
import type { ActionView } from '../core/interfaces.ts';
import { resolveReception } from '../actor/reception.ts';
import { affords } from '../studio/studios.ts';
import { goalScores } from '../studio/goals.ts';
import { audienceRoom, awardsMemory, crowdFactor, crowdOf, releaseMarket, seasonFactor } from '../world/seasons.ts';
import { quarterName } from '../story/words.ts';
import { WorldAction } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { player, pushItem } from './inbox.ts';
import { bookQuarters } from './calendar.ts';
import { receptionBasis } from './production.ts';
import { leanFrom } from './studio_goals.ts';
import { bookingMask, FILM_FLAGS, paidYourself, STAGE, titleOf, type World } from './world.ts';

/** How long a studio looks ahead for a date, in quarters after the earliest the film can be ready. */
const DATE_WINDOW = 4;

/** The films dated to come out, by quarter: their size in all and by genre, and how many of each genre. */
export interface Calendar { readonly size: Map<number, number>; readonly count: Map<number, number> }
export const calKey = (q: number, genre = 63): number => q * 64 + genre;

function addDated(cal: Calendar, q: number, genre: number, size: number, sign: 1 | -1): void {
  for (const k of [calKey(q), calKey(q, genre)]) {
    cal.size.set(k, (cal.size.get(k) ?? 0) + sign * size);
    cal.count.set(k, (cal.count.get(k) ?? 0) + sign);
  }
}

/** Every film shot and waiting for its date, on the calendar. Built once a step, then kept as films are dated. */
export function datedFilms(d: WorldDraft): Calendar {
  const cal: Calendar = { size: new Map(), count: new Map() };
  for (const film of d.field('live')) {
    if (d.films.get('stage', film) === STAGE.post) addDated(cal, d.films.get('release', film), d.films.get('genre', film), d.films.get('budget', film), 1);
  }
  return cal;
}

/**
 * A film's share of the audience in quarter `q` (§8.6): the season, times its share of the screens against the
 * competition dated there. `counted` says whether the film is on the calendar already.
 */
export function windowFor(d: WorldDraft, seed: number, cal: Calendar, film: number, q: number, counted: boolean): number {
  const genre = d.films.get('genre', film);
  const size = d.films.get('budget', film);
  const add = counted ? 0 : size;
  const m = releaseMarket(seed);
  const crowd = crowdOf((cal.size.get(calKey(q)) ?? 0) + add, (cal.size.get(calKey(q, genre)) ?? 0) + add, size, m.crossGenre);
  return seasonFactor(seed, q) * crowdFactor(crowd, audienceRoom(seed, Math.floor(q / 4), d.field('norms')?.crowd), m.crowding);
}

/** The share of its audience the typical film of `films`, all out by now, got (§8.6): each against the others out with it. */
export function typicalWindow(d: WorldDraft, seed: number, films: readonly number[]): number | undefined {
  if (!films.length) return undefined;
  const cal: Calendar = { size: new Map(), count: new Map() };
  for (const film of films) addDated(cal, d.films.get('release', film), d.films.get('genre', film), d.films.get('budget', film), 1);
  return films.reduce((sum, film) => sum + windowFor(d, seed, cal, film, d.films.get('release', film), true), 0) / films.length;
}

/** The quarters a film could come out, earliest first: from when it can be ready, `DATE_WINDOW` on. */
function releaseDates(d: WorldDraft, film: number): number[] {
  const first = Math.max(d.field('q') + 1, d.films.get('release', film));
  return Array.from({ length: DATE_WINDOW }, (_, k) => first + k);
}

/**
 * Each date's worth to whoever dates the film (§8.6): its audience share, less what waiting costs. A studio with
 * money to spare is patient; one short of money for a film this size wants it out (`affords`). A studio that cares
 * more than most about reviews (§15.5a) also wants voters to remember a film it expects critics to like, so it leans
 * late, and to forget one it does not, so it leans early: how far the reviews it expects land from typical, times
 * how much of the film voters keep at that date (world/seasons.ts awardsMemory).
 */
function dateValues(d: WorldDraft, seed: number, cal: Calendar, film: number): { q: number; window: number; value: number }[] {
  const dates = releaseDates(d, film);
  const studio = d.films.get('studio', film);
  const cash = studio >= 0 ? d.studios.get('cash', studio) : d.films.get('budget', film);
  const wait = releaseMarket(seed).patience / affords(cash, d.films.get('budget', film));
  const acclaim = studio >= 0 ? expectedAcclaim(d, seed, studio, film) : 0;
  return dates.map((q, k) => {
    const window = windowFor(d, seed, cal, film, q, false);
    const voters = acclaim === 0 ? 1 : Math.exp(acclaim * awardsMemory(releaseMarket(seed).forgetting, q));
    return { q, window, value: window * Math.pow(1 - clamp(wait, 0, 0.9), k) * voters };
  });
}

/** How much more than the typical studio `studio` makes of the reviews it expects for `film` (studio/goals.ts goalLean). */
function expectedAcclaim(d: WorldDraft, seed: number, studio: number, film: number): number {
  const norms = d.field('norms');
  const critic = resolveReception(receptionBasis(d, seed, film, 1).known, [0, 0, 0, 0]).critic;
  const za = goalScores(norms, { roi: 0, critic, gross: 0, audience: 0, series: false })[1] ?? 0;
  return leanFrom(d, seed, studio, [0, za, 0, 0]);
}

/** Who dates a film: you, on a film you paid for or direct with final cut; otherwise its studio. */
function youDate(d: WorldDraft, film: number): boolean {
  const pid = player(d).id;
  const h = d.films.get('honours', film);
  return pid >= 0 && (paidYourself(h) || (d.films.get('director', film) === pid && (h & FILM_FLAGS.finalCut) !== 0));
}

/** A film just shot gets its date (§8.6): the best date by its studio's weights, and you are asked when it is yours. */
export function dateRelease(d: WorldDraft, seed: number, cal: Calendar, film: number): void {
  const options = dateValues(d, seed, cal, film);
  const best = options.reduce((a, b) => (b.value > a.value ? b : a));
  const oldRelease = d.films.get('release', film);
  setRelease(d, cal, film, best.q);
  // A later date holds the NPC director for the extra quarters: they were booked through the release, and the
  // release just moved. Your own dates are governed by your Booking records, not by this.
  const dir = d.films.get('director', film);
  if (best.q > oldRelease && dir >= 0 && dir !== player(d).id) {
    bookQuarters(d, dir, bookingMask(d.field('q'), oldRelease, best.q - oldRelease));
  }
  if (!youDate(d, film)) return;
  const actions = [best, ...options.filter((o) => o !== best)].map((o) => new DateRelease(film, o.q, Math.round(100 * o.window) / 100, o === best));
  pushItem(d, { kind: 'release_date', film, about: 'release_date', options: actions, defaultIndex: 0, deadline: d.field('q') });
}

function setRelease(d: WorldDraft, cal: Calendar | null, film: number, q: number): void {
  const genre = d.films.get('genre', film);
  const size = d.films.get('budget', film);
  if (cal && d.films.get('stage', film) === STAGE.post && cal.count.get(calKey(d.films.get('release', film), genre))) addDated(cal, d.films.get('release', film), genre, size, -1);
  d.films.set('release', film, q);
  if (cal) addDated(cal, q, genre, size, 1);
}

/** Your answer to the date question (§8.6): one quarter, with what the season and the competition there mean for the opening. */
export class DateRelease extends WorldAction {
  readonly key = 'release_date';
  readonly id: string;
  constructor(readonly film: number, readonly q: number, readonly window: number, readonly advised: boolean) {
    super();
    this.id = `date:${film}:${q}`;
  }
  describe(w: World): ActionView {
    const pct = Math.round(100 * (this.window - 1));
    const read = pct >= 5 ? `a good quarter for it: about ${pct}% more people than usual for a film like this` : pct <= -5 ? `a hard quarter for it: about ${-pct}% fewer people than usual for a film like this` : 'an ordinary quarter for a film like this';
    return {
      id: this.id, group: 'directing', label: `Open it in ${quarterName(this.q)}${this.advised ? ' (the studio’s pick)' : ''}`,
      detail: `${titleOf(w, this.film)} in ${quarterName(this.q)}: ${read}, counting the season and what else is out.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    if (d.films.get('stage', this.film) === STAGE.post && this.q > d.field('q')) setRelease(d, null, this.film, this.q);
  }
}

/** The release date's share of the audience for a film already on the calendar (§8.6). */
export function datedWindow(d: WorldDraft, seed: number, film: number): number {
  return windowFor(d, seed, datedFilms(d), film, d.films.get('release', film), true);
}
