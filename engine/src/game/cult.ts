/**
 * The cult film, run once a year (design part-09 §9.9, .planning/09-CULT-FILMS-PLAN.md; the numbers are in
 * world/cult.ts). Every released film that flopped with its audience and had something in it gains a following
 * as the years pass, faster when the world around it pulls it back up. When the following passes the line the
 * film is reappraised: the people who made it gain Prestige (the living ones, retired or not), the town hears of
 * them again, its owner's library earns more, and for some years the film pays its people again.
 *
 * Reappraisal never rewrites the film's own numbers (critic, audience, gross): it changes what the film is worth
 * now, not what it was.
 */
import { Purpose, stream } from '../core/rng.ts';
import { isOpen } from '../studio/companies.ts';
import {
  CULT_THRESHOLD, LIBRARY_REVIVAL, REAPPRAISAL_SHARE, REAPPRAISED_BASE, RESIDUAL_RATE, RESIDUAL_YEARS,
  cultGrowth, cultLines, cultPromise, type CultScale, encodeFollowing, followingOf, isReappraised, reappraisalPrestige, yearsSinceReappraisal,
} from '../world/cult.ts';
import { addCash, earn } from './cash.ts';
import type { WorldDraft } from './draft.ts';
import { addStat } from './stats.ts';
import { CAST_FLAGS, FILM_FLAGS, FLAG, STAGE, paidYourself, yearOf } from './world.ts';

const BILLING_SHARE = [REAPPRAISAL_SHARE.lead, REAPPRAISAL_SHARE.supporting, REAPPRAISAL_SHARE.bit] as const;

interface Attached { readonly person: number; readonly share: number; readonly fee: number }

/** Everyone the film's credits name, with the share of a reappraisal each gets and what each was paid for it. */
function attachedTo(d: WorldDraft, film: number): Attached[] {
  const f = d.films;
  const c = d.cast;
  const out = new Map<number, Attached>();
  const add = (person: number, share: number, fee: number): void => {
    if (person < 0) return;
    const was = out.get(person);
    out.set(person, { person, share: Math.max(share, was?.share ?? 0), fee: (was?.fee ?? 0) + fee });
  };
  add(f.get('director', film), REAPPRAISAL_SHARE.director, f.get('dirFee', film));
  add(f.get('writer', film), REAPPRAISAL_SHARE.writer, 0);
  const first = f.get('cast0', film);
  for (let k = 0; k < f.get('castN', film); k++) {
    const row = first + k;
    if (c.get('film', row) !== film) continue;
    add(c.get('person', row), BILLING_SHARE[c.get('billing', row)] ?? REAPPRAISAL_SHARE.bit, Math.max(0, c.get('fee', row)));
  }
  return [...out.values()];
}

function hadTranscendentPart(d: WorldDraft, film: number): boolean {
  const first = d.films.get('cast0', film);
  for (let k = 0; k < d.films.get('castN', film); k++) {
    const row = first + k;
    if (d.cast.get('film', row) === film && (d.cast.get('flags', row) & CAST_FLAGS.transcendent) !== 0) return true;
  }
  return false;
}

const alive = (d: WorldDraft, person: number): boolean => (d.people.get('flags', person) & FLAG.alive) !== 0;

/** How much the film has in it to be found (world/cult.ts cultPromise), from what it scored and how it was made. */
export function promiseOf(d: WorldDraft, film: number, scale: CultScale | null = scaleOf(d)): number {
  const f = d.films;
  const audience = f.get('audience', film);
  const line = cultLines(scale);
  if (audience >= line.audience + 0.25 * line.audienceStep) return 0;
  const recut = (f.get('honours', film) & (FILM_FLAGS.commercialCut | FILM_FLAGS.disowned)) !== 0;
  return cultPromise(audience, f.get('critic', film), recut, hadTranscendentPart(d, film), scale);
}

/** The world's own scale of scores, once it has measured one (actor/standing.ts Norms). */
export function scaleOf(d: WorldDraft): CultScale | null {
  const n = d.field('norms');
  if (!n?.spread || !n.goals) return null;
  return { audience: n.audience, audienceSpread: n.spread.audience, critic: n.critic, criticSpread: n.goals.critic };
}

/** The yearly step: the followings grow, the ones past the line are reappraised, the reappraised ones pay. */
export function cultYear(d: WorldDraft, seed: number): void {
  const f = d.films;
  const year = yearOf(d.field('q'));
  const heat = d.field('genreHeat');
  const meanHeat = heat.length ? heat.reduce((s, h) => s + h, 0) / heat.length : 50;
  const normCritic = d.field('norms')?.critic ?? 55;
  const scale = scaleOf(d);
  for (let film = 0; film < f.count; film++) {
    if (f.get('stage', film) !== STAGE.released) continue;
    const code = f.get('cult', film);
    if (isReappraised(code)) {
      payResiduals(d, film, yearsSinceReappraisal(code));
      f.set('cult', film, Math.min(254, code + 1));
      continue;
    }
    const promise = promiseOf(d, film, scale);
    if (promise <= 0) continue;
    const yearsOut = year - yearOf(f.get('release', film));
    const people = attachedTo(d, film);
    let bestPrestige = 0;
    for (const a of people) if (a.share >= REAPPRAISAL_SHARE.lead && alive(d, a.person)) bestPrestige = Math.max(bestPrestige, d.people.get('prestige', a.person));
    const studio = f.get('studio', film);
    const r = stream(seed, Purpose.cult, film, year);
    const grown = followingOf(code) + cultGrowth(promise, yearsOut, {
      genreHeat: heat[f.get('genre', film)] ?? meanHeat,
      meanHeat,
      studioOpen: studio >= 0 && studio < d.studios.count && isOpen(d.studios, studio),
      bestPrestige,
      luck: r.uniform(0, 1),
    });
    if (grown <= CULT_THRESHOLD) {
      f.set('cult', film, encodeFollowing(grown));
      continue;
    }
    reappraise(d, film, people, year, yearsOut, normCritic);
  }
}

function reappraise(d: WorldDraft, film: number, people: readonly Attached[], year: number, yearsOut: number, normCritic: number): void {
  const f = d.films;
  f.set('cult', film, REAPPRAISED_BASE);
  const prestige = reappraisalPrestige(f.get('critic', film), normCritic);
  const living = people.filter((a) => alive(d, a.person));
  for (const a of living) {
    addStat(d, a.person, 'prestige', prestige * a.share);
    // The town talks about them again: a little Heat, more for the face of it.
    addStat(d, a.person, 'heat', 4 * a.share);
    addStat(d, a.person, 'affection', 2 * a.share);
  }
  const studio = f.get('studio', film);
  const gross = Math.max(0, f.get('gross', film));
  if (!paidYourself(f.get('honours', film)) && studio >= 0 && studio < d.studios.count && isOpen(d.studios, studio)) {
    d.studios.set('library', studio, d.studios.get('library', studio) + gross * LIBRARY_REVIVAL);
  }
  d.emit('reappraised', people.map((a) => a.person), {
    film, studio, genre: f.get('genre', film), released: year - yearsOut, years: yearsOut,
    critic: Math.round(f.get('critic', film) * 10) / 10, audience: Math.round(f.get('audience', film) * 10) / 10,
    prestige: Math.round(prestige * 10) / 10,
  }, f.get('ev', film) >= 0 ? [f.get('ev', film)] : []);
}

/**
 * The cheques (§9.9). Whoever owns the film pays its living people a share of their first fee for some years; a
 * film you paid for yourself pays you, its owner, a share of what it earns again. A closed studio pays nobody.
 */
function payResiduals(d: WorldDraft, film: number, years: number): void {
  if (years < 0 || years >= RESIDUAL_YEARS) return;
  const f = d.films;
  const people = attachedTo(d, film).filter((a) => alive(d, a.person) && a.fee > 0);
  if (paidYourself(f.get('honours', film))) {
    const owner = d.field('player').id;
    if (owner >= 0 && alive(d, owner)) earn(d, owner, (Math.max(0, f.get('gross', film)) * LIBRARY_REVIVAL) / RESIDUAL_YEARS);
    return;
  }
  const studio = f.get('studio', film);
  if (studio < 0 || studio >= d.studios.count || !isOpen(d.studios, studio)) return;
  for (const a of people) {
    const cheque = a.fee * RESIDUAL_RATE;
    addCash(d, 'studio', studio, -cheque);
    earn(d, a.person, cheque);
  }
}
