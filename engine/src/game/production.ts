/**
 * world-sim-plan §5.3–§5.4: production and release. At the wrap every cast member's Performance is
 * rolled (part-04 §4.7, private); two quarters later the film is released and reviewed apart from
 * its cast (§4.10, pillar 1), Standing moves (§4.3), the Persona updates (§4.2), relationships form
 * on set (§4.12), franchises start and grow (§9.5). The release is one fact in the log with every
 * number a reveal, a filmography row or an obituary needs, citing its causes (§12.2).
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream, type Rng } from '../core/rng.ts';
import { KINDS, type FilmKind } from '../actor/ambition.ts';
import { againstType, fitScore } from '../actor/casting.ts';
import { notices, resolvePerformance, type PerformanceInputs } from '../actor/performance.ts';
import { GENRES, legibility, resetTowardMiddle, staleness, updatePersona } from '../actor/persona.ts';
import { calculateMarketingShare, calculateRightsShare, expectedOpening, openingMiss, openingSpread, resolveReception, type ReceptionInputs } from '../actor/reception.ts';
import { BILLING_WEIGHT, DOC_NORMS, FEUD_NOTORIETY, deltaAffection, deltaHeat, deltaHeatNotices, deltaPrestige, drawWithMoreNames, starPower, type Billing } from '../actor/standing.ts';
import { calculateDirectorCraftGain } from '../director/director.ts';
import { calculateOverage, chemistry, SETBACK_STRAIN, setbackChance, setbackSeverity, setChaos, SHOOT_STYLES, type ShootStyleKey } from '../director/shoot_style.ts';
import { franchiseChance, holdBar, indispensabilityGain, strength, studioProtectiveness } from '../genre/franchise.ts';
import { genreTrait } from '../genre/traits.ts';
import { condition } from '../life/mortality.ts';
import { affinity, clashed, ensure, hasClash, nudge, workedTogether, changeOwed } from '../contacts/edges.ts';
import { affords, KIND_GATEKEEPER, KIND_SLOTS } from '../studio/studios.ts';
import { libraryGain, libraryWorth } from '../studio/books.ts';
import { postQuarters, ratingBand, ratingScore } from '../actor/animation.ts';
import { adaptationEffects, sourceOf, sourcePopOf } from '../genre/adaptation.ts';
import { restFatigue } from '../director/development.ts';
import { audienceRoom, crowdFactor, crowdOf, releaseMarket, seasonFactor } from '../world/seasons.ts';
import { quarterName } from '../story/words.ts';
import { calculateStudioFavorability, studioTendencies, umbrellaBlend } from '../studio/tendencies.ts';
import { techFactor, techRightsBonus } from '../studio/tech.ts';
import { filmMerch } from './merch.ts';
import { priceSeries } from './series_worth.ts';
import { isOpen, ownerOf, studioTaste } from '../studio/companies.ts';
import { studioTechForRelease } from './tech.ts';
import type { WorldDraft } from './draft.ts';
import type { ActionView } from '../core/interfaces.ts';
import { WorldAction } from './actions.ts';
import { changeBudget, isPlayer, player, pushItem, setPlayer } from './inbox.ts';
import { withTendencies } from './tendencies.ts';
import { holdersOn, onUnbooked } from './beats.ts';
import { releaseLift } from '../life/team.ts';
import { commandOf, leaveFilm, roleAppeal, skillOf } from './market.ts';
import { calculateBackendBonus } from '../leverage/deals.ts';
import { BILLING, bookingMask, CAST_FLAGS, FILM_FLAGS, paidYourself, quarterOf, STAGE, titleOf, yearOf, type PEOPLE, type World } from './world.ts';
import { addCash, earn } from './cash.ts';
import { addStat, setStat, setStudioMeter } from './stats.ts';
import { bookQuarters, freeQuarters } from './calendar.ts';
import { setLastYear } from './franchise_sale.ts';
import { seriesPull, seriesReads, setSeriesLead, joinFamily, rootOf, teamOf, remember } from './series.ts';

type Col = keyof typeof PEOPLE;
const BW = [BILLING_WEIGHT.lead, BILLING_WEIGHT.supporting, BILLING_WEIGHT.bit];
const r1 = (x: number): number => Math.round(x * 10) / 10;
const r2 = (x: number): number => Math.round(x * 100) / 100;
/** Money in $M to three decimals: $1K resolution, so a $8K fee logs as 0.008, not 0.01. */
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/**
 * What each billing counts for on this film. Screen time is limited: when a billing holds more people
 * than a film of its kind usually has, they share it (open-calendar §14.3).
 */
export function billingShares(kind: FilmKind, billings: readonly number[]): number[] {
  const held = [0, 0, 0];
  for (const b of billings) held[b]!++;
  return BW.map((w, b) => w * Math.min(1, KIND_SLOTS[kind][b]! / Math.max(1, held[b]!)));
}

/**
 * What sells a film (§7.4, open-calendar §14.11): its biggest lead name, and every other name billed on it, usual
 * part or added, strongest first. Each sells as far as it beats the world's typical billed name (`typical`,
 * Norms.star; standing.ts drawWithMoreNames), so a cast of typical names sells on its lead alone, and a known face in a small
 * part sells the same whether the part was always there or added for them.
 */
export function filmDraw(w: { readonly people: DrawReader; readonly films: { get(c: 'cast0' | 'castN', i: number): number }; readonly cast: { get(c: 'person' | 'billing', i: number): number } }, film: number, typical: number | undefined): number {
  const power = (i: number): number => starPower({ heat: w.people.get('heat', i), prestige: w.people.get('prestige', i), affection: w.people.get('affection', i), notoriety: w.people.get('notoriety', i) });
  const from = w.films.get('cast0', film);
  const names: { star: number; weight: number }[] = [];
  let top: { star: number; weight: number } | undefined;
  for (let k = 0; k < w.films.get('castN', film); k++) {
    const i = w.cast.get('person', from + k);
    if (i < 0) continue;
    const billing = w.cast.get('billing', from + k);
    const name = { star: power(i), weight: BW[billing] ?? 0 };
    names.push(name);
    if (billing === 0 && (!top || name.star > top.star)) top = name;
  }
  const draw = top ? top.star : starPower({ heat: 10, prestige: 10, affection: 10, notoriety: 5 });
  return drawWithMoreNames(draw, names.filter((x) => x !== top), typical);
}

type CraftView = { readonly films: { get(c: 'cast0' | 'castN' | 'kind', i: number): number }; readonly cast: { get(c: 'person' | 'billing' | 'perf', i: number): number } };

/**
 * open-calendar §14.11: what added parts can do for a film's acting. The cast average cannot rise above its best
 * performer, so this is the way a big cast wins. Each added performance above this world's typical one takes a share
 * of the acting still missing: how far it beats typical, times its billing weight, times the director's command of
 * the set. The best counts most and each next one half as much. A weak one adds nothing here (it already drags the
 * average). With no typical performance measured yet there is no lift.
 */
export function ensembleCraft(w: CraftView, film: number, craft: number, typical: number | undefined, command: number): number {
  const usual = KIND_SLOTS[KINDS[w.films.get('kind', film)] as FilmKind].reduce((s, x) => s + x, 0);
  const from = w.films.get('cast0', film);
  const added: { star: number; weight: number }[] = [];
  for (let k = usual; k < w.films.get('castN', film); k++) {
    if (w.cast.get('person', from + k) >= 0) added.push({ star: w.cast.get('perf', from + k), weight: BW[w.cast.get('billing', from + k)]! * clamp(command / 100, 0, 1) });
  }
  return drawWithMoreNames(craft, added, typical);
}

type DrawReader = { get(c: 'heat' | 'prestige' | 'affection' | 'notoriety', i: number): number };

/** The billings of the parts someone holds on a film. */
export function filledBillings(w: { readonly films: { get(c: 'cast0' | 'castN', i: number): number }; readonly cast: { get(c: 'person' | 'billing', i: number): number } }, film: number): number[] {
  const out: number[] = [];
  for (let row = w.films.get('cast0', film), end = row + w.films.get('castN', film); row < end; row++) if (w.cast.get('person', row) >= 0) out.push(w.cast.get('billing', row));
  return out;
}

function vec(d: WorldDraft, i: number, prefix: 'g' | 't', n: number): number[] {
  return Array.from({ length: n }, (_, k) => d.people.get(`${prefix}${k}` as Col, i));
}

/** A part as its row states it: the character's type and age, and how its player prepared (0 for not yet). */
/** A part as its row states it: the character's type and age, and how its player prepared (0 for not yet). */
interface PartRead { readonly type: number; readonly charAge: number; readonly prep: number }

/** What the film's way of shooting adds to every performance on it (§7.6). */
function shootPerfBonus(d: WorldDraft, film: number): number {
  const style = (['heavy_coverage', 'long_takes', 'many_takes', 'improvisation', 'lean_and_fast'] as ShootStyleKey[])[d.films.get('shootStyle', film) - 1];
  return (style ? SHOOT_STYLES[style].perfMod : undefined) ?? 0;
}

/**
 * What a performance is made of (§4.10): the person, how they fit the part as written, how they prepared, how they
 * get on with the director and leads (`chemNoise` is that read's luck), and who directs.
 */
function performanceInputs(d: WorldDraft, film: number, i: number, part: PartRead, leads: readonly number[], chemNoise: number): PerformanceInputs {
  const p = d.people;
  const f = d.films;
  const dir = f.get('director', film);
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const age = yearOf(d.field('q')) - p.get('born', i);
  const g = p.get(`g${f.get('genre', film)}` as Col, i);
  const t = p.get(`t${part.type}` as Col, i);
  const fit = fitScore(part.charAge, age, g, t, 0.4, KIND_GATEKEEPER[kind], legibility(vec(d, i, 'g', 10), vec(d, i, 't', 6)), f.get('animation', film) === 1);
  const prep = part.prep > 0 ? part.prep : clamp(40 + 30 * p.get('w0', i) + 0.1 * p.get('craft', i), 0, 100);
  return { craft: p.get('craft', i), instinct: p.get('gift', i), presence: p.get('gift', i), fit, prep, chemistry: chemistryOf(d, i, dir, leads, chemNoise),
    command: dir >= 0 ? commandOf(p, dir) : 45, skill: dir >= 0 ? skillOf(p, dir, d.field('norms')) : 45, condition: condition(p.get('drive', i)) };
}

/** A performance as a studio can read it before the shoot (§4.10, §14.11): its inputs as cast, no luck, no breakthrough. */
export function expectedPerformance(d: WorldDraft, film: number, i: number, part: PartRead, mod = 0): number {
  const res = resolvePerformance(performanceInputs(d, film, i, part, billedLeads(d, film), 0), { z: 0, uTranscend: 1, uAmount: 0 });
  return clamp(res.performance + mod + shootPerfBonus(d, film), 0, 100);
}

/** Shooting starts; at the last shooting quarter, everyone's Performance is rolled. */
export function shoot(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  let cal: Calendar | null = null;
  for (const film of d.field('live')) {
    const stage = f.get('stage', film);
    if (stage === STAGE.dead || stage >= STAGE.post || stage === STAGE.development) continue;
    const start = f.get('start', film);
    const dir = f.get('director', film);
    const leads = billedLeads(d, film);
    if (q === start) {
      f.set('stage', film, STAGE.shooting);
      // Cameras roll: the people now add to how calm the set is (§7.6). Once, on top of the money's start.
      const pairs = setPairs(dir, leads);
      const typical = d.field('norms')?.command;
      const gap = dir >= 0 && typical !== undefined ? typical - commandOf(p, dir) : 0;
      let clashes = 0, cold = 0;
      for (const [a, b] of pairs) { if (hasClash(d.edges, a, b)) clashes++; cold += Math.max(0, -affinity(d.edges, a, b)) / 100; }
      f.set('chaos', film, clamp(f.get('chaos', film) + setChaos(gap, clashes, pairs.length ? cold / pairs.length : 0), 0.05, 0.95));
    }
    if (q >= start && q < start + f.get('quarters', film)) setback(d, seed, film, q);
    if (q !== start + f.get('quarters', film) - 1) continue;
    const c0 = f.get('cast0', film);
    const perfBonus = shootPerfBonus(d, film);
    for (let k = 0; k < f.get('castN', film); k++) {
      const row = c0 + k;
      const i = c.get('person', row);
      if (i < 0) continue;
      const r = stream(seed, Purpose.shoot, row, q);
      const res = resolvePerformance(
        performanceInputs(d, film, i, { type: c.get('type', row), charAge: c.get('charAge', row), prep: c.get('prep', row) }, leads, r.gauss(0, 6)),
        { z: r.gauss(), uTranscend: r.float(), uAmount: r.float() },
      );
      c.set('perf', row, clamp(res.performance + c.get('mod', row) + perfBonus, 0, 100));
      if (res.transcendent) {
        c.set('flags', row, c.get('flags', row) | CAST_FLAGS.transcendent);
        // Pathway 1: Take 14 Transcendent breakthrough for actor
        const deltaGift = clamp(1.0 * ((100 - p.get('gift', i)) / 100), 0.1, 1.0);
        addStat(d, i, 'gift', deltaGift);
      }
      earn(d, i, c.get('fee', row));
      // Craft grows from the work itself (part-00 §0.5: no lessons button).
      setStat(d, i, 'craft', p.get('craft', i) + 0.6 + 0.4 * (BW[c.get('billing', row)] as number));
    }
    // Every shoot can run over: the director's drive and skill against how chaotic the set got (§7.6).
    if (dir >= 0) {
      const rStyle = stream(seed, Purpose.shootStyle, film, q);
      const overagePct = calculateOverage(p.get('drive', dir), f.get('chaos', film), p.get('craft', dir), rStyle.gauss(0, 0.05));
      if (overagePct > 0) {
        // An overrun is on what reaches the screen. The added parts' fees are already agreed.
        changeBudget(d, film, (f.get('budget', film) - f.get('extraPay', film)) * (1 + overagePct * 0.4) + f.get('extraPay', film));
      }
    }
    f.set('stage', film, STAGE.post);
    dateRelease(d, seed, (cal ??= datedFilms(d)), film);
  }
}

// ---- the release calendar (part-08 §8.6) ------------------------------------------------------

/** How long a studio looks ahead for a date, in quarters after the earliest the film can be ready. */
const DATE_WINDOW = 4;

/** The films dated to come out, by quarter: their size in all and by genre, and how many of each genre. */
interface Calendar { readonly size: Map<number, number>; readonly count: Map<number, number> }
const calKey = (q: number, genre = 63): number => q * 64 + genre;

function addDated(cal: Calendar, q: number, genre: number, size: number, sign: 1 | -1): void {
  for (const k of [calKey(q), calKey(q, genre)]) {
    cal.size.set(k, (cal.size.get(k) ?? 0) + sign * size);
    cal.count.set(k, (cal.count.get(k) ?? 0) + sign);
  }
}

/** Every film shot and waiting for its date, on the calendar. Built once a step, then kept as films are dated. */
function datedFilms(d: WorldDraft): Calendar {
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
function windowFor(d: WorldDraft, seed: number, cal: Calendar, film: number, q: number, counted: boolean): number {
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
 * money to spare is patient; one short of money for a film this size wants it out (`affords`).
 */
function dateValues(d: WorldDraft, seed: number, cal: Calendar, film: number): { q: number; window: number; value: number }[] {
  const dates = releaseDates(d, film);
  const studio = d.films.get('studio', film);
  const cash = studio >= 0 ? d.studios.get('cash', studio) : d.films.get('budget', film);
  const wait = releaseMarket(seed).patience / affords(cash, d.films.get('budget', film));
  return dates.map((q, k) => {
    const window = windowFor(d, seed, cal, film, q, false);
    return { q, window, value: window * Math.pow(1 - clamp(wait, 0, 0.9), k) };
  });
}

/** Who dates a film: you, on a film you paid for or direct with final cut; otherwise its studio. */
function youDate(d: WorldDraft, film: number): boolean {
  const pid = player(d).id;
  const h = d.films.get('honours', film);
  return pid >= 0 && (paidYourself(h) || (d.films.get('director', film) === pid && (h & FILM_FLAGS.finalCut) !== 0));
}

/** A film just shot gets its date (§8.6): the best date by its studio's weights, and you are asked when it is yours. */
function dateRelease(d: WorldDraft, seed: number, cal: Calendar, film: number): void {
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

/** How much of a part is lost when its actor misses the last `missed` of `total` shooting quarters (mogul-features step 2). */
const MISSED_SHOOT_PERF = 20;

/** Everyone on a cast film not yet shot, by person: the director and every filled part. */
export function bookedFilms(d: WorldDraft): Map<number, number[]> {
  const f = d.films;
  const out = new Map<number, number[]>();
  const add = (i: number, film: number): void => { if (i >= 0) { const l = out.get(i); if (l) { if (!l.includes(film)) l.push(film); } else out.set(i, [film]); } };
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.booked && f.get('stage', film) !== STAGE.shooting) continue;
    add(f.get('director', film), film);
    for (let row = f.get('cast0', film), end = row + f.get('castN', film); row < end; row++) add(d.cast.get('person', row), film);
  }
  return out;
}

/** The row someone plays on a film, or -1 (they direct it, or are not on it). */
function rowOf(d: WorldDraft, film: number, person: number): number {
  for (let row = d.films.get('cast0', film), end = row + d.films.get('castN', film); row < end; row++) if (d.cast.get('person', row) === person) return row;
  return -1;
}

/** What a part is to the person playing it (§5.12): the part by their own weights, plus their tie to its director. */
function partPull(d: WorldDraft, film: number, row: number): number {
  const i = d.cast.get('person', row);
  const dir = d.films.get('director', film);
  return roleAppeal(d, i, film, d.cast.get('billing', row), d.cast.get('fee', row), d.field('q')) + (dir >= 0 && dir !== i ? affinity(d.edges, i, dir) / 100 : 0);
}

/**
 * The other jobs that hold someone's `extra` quarters, as parts they could drop: only cast parts on films not yet
 * shooting. Null when a job in the way cannot be dropped (a film already shooting, or one they direct).
 */
function droppable(d: WorldDraft, onFilm: ReadonlyMap<number, readonly number[]>, film: number, person: number, extra: number): number[] | null {
  const q = d.field('q');
  const out: number[] = [];
  for (const other of onFilm.get(person) ?? []) {
    if (other === film || (bookingMask(q, d.films.get('start', other), d.films.get('quarters', other)) & extra) === 0) continue;
    if (d.films.get('stage', other) !== STAGE.booked || rowOf(d, other, person) < 0) return null;
    out.push(other);
  }
  return out.length > 0 ? out : null;
}

/** Someone leaves a shoot on schedule: their part is finished without them, weaker by the share they miss, and the director remembers. */
function missShoot(d: WorldDraft, film: number, row: number, n: number): void {
  const i = d.cast.get('person', row);
  const dir = d.films.get('director', film);
  d.cast.set('mod', row, d.cast.get('mod', row) - MISSED_SHOOT_PERF * (n / d.films.get('quarters', film)));
  if (dir >= 0 && dir !== i) nudge(d.edges, dir, i, -5, yearOf(d.field('q')));
}

/** Someone stays to finish a shoot: they drop the later parts in the way (each is recast) and take the new quarters. */
function stayOn(d: WorldDraft, person: number, extra: number, others: readonly number[]): void {
  for (const other of others) leaveFilm(d, other, person, 'overrun');
  if (person === player(d).id) onUnbooked(d, (b) => others.includes(b.film) && !b.directing);
  bookQuarters(d, person, extra);
}

/**
 * The one way a shoot gets longer (mogul-features step 2): `n` more quarters at its end, and the release moves with
 * them. Everyone free for the new quarters is booked for them. Someone with a later part in the way chooses by their
 * own weights (§5.12): the part here against the part there, each with their tie to its director. Staying drops the
 * later part, which is recast; leaving on schedule finishes this part without them (`missShoot`). You are asked.
 * Anyone held by a job that cannot be dropped leaves on schedule.
 */
export function extendShoot(d: WorldDraft, film: number, n: number, cause: 'lost_lead' | 'lost_director' | 'setback'): void {
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const old = f.get('quarters', film);
  const extra = bookingMask(q, f.get('start', film) + old, n);
  f.set('quarters', film, old + n);
  f.set('release', film, f.get('release', film) + n);
  const pid = player(d).id;
  const dir = f.get('director', film);
  // Who is free is read once, before anyone is booked: someone who directs and acts here is not busy with themself.
  const freeAt = new Map<number, boolean>();
  const free = (i: number): boolean => i >= 0 && (freeAt.get(i) ?? true);
  for (const i of [dir, ...holdersOn(d, film)]) if (i >= 0) freeAt.set(i, (p.get('booked', i) & extra) === 0);
  if (free(dir)) bookQuarters(d, dir, extra);
  let yours = dir === pid;
  let ask: { row: number; others: number[] } | null = null;
  let onFilm: Map<number, number[]> | null = null;
  for (let row = f.get('cast0', film), end = row + f.get('castN', film); row < end; row++) {
    const i = c.get('person', row);
    if (i < 0) continue;
    if (i === pid) yours = true;
    if (free(i)) { bookQuarters(d, i, extra); continue; }
    onFilm ??= bookedFilms(d);
    const others = droppable(d, onFilm, film, i, extra);
    if (others && i === pid) { ask = { row, others }; continue; }
    if (others && others.every((o) => partPull(d, film, row) > partPull(d, o, rowOf(d, o, i)))) stayOn(d, i, extra, others);
    else missShoot(d, film, row, n);
  }
  // Your calendar grows only if you take the new quarters: free for them now, or by choosing to stay.
  if (free(pid)) lengthenYours(d, film, n);
  const ev = yours || d.near(dir) ? d.emit('shoot_extended', yours ? [pid] : dir >= 0 ? [dir] : [], { film, quarters: n, cause }) : -1;
  if (ask) {
    const options = [new LeaveOnSchedule(film, ask.row, n), new StayToFinish(film, extra, ask.others, n)];
    pushItem(d, { kind: 'overrun', film, about: 'overrun', options, defaultIndex: 0, deadline: q }, ev >= 0 ? [ev] : []);
  }
}

/** Your bookings on a film take `n` more quarters. */
function lengthenYours(d: WorldDraft, film: number, n: number): void {
  setPlayer(d, (x) => ({ bookings: x.bookings.map((b) => (b.film === film ? { ...b, quarters: b.quarters + n } : b)) }));
}

/** Your answer to an overrun (§5.12): go on to your next part on schedule. Your part here is finished without you. */
export class LeaveOnSchedule extends WorldAction {
  readonly key = 'overrun_leave';
  readonly id: string;
  constructor(readonly film: number, readonly row: number, readonly n: number) {
    super();
    this.id = `overrun:${film}:leave`;
  }
  describe(w: World): ActionView {
    const share = Math.round(100 * this.n / w.films.get('quarters', this.film));
    return {
      id: this.id, group: 'career', label: 'Leave on schedule',
      detail: `You go on to your next job. ${titleOf(w, this.film)} finishes your part without you: you miss ${share}% of the shoot, it shows on screen, and the director remembers.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    if (d.cast.get('person', this.row) === player(d).id) missShoot(d, this.film, this.row, this.n);
  }
}

/** Your answer to an overrun (§5.12): stay and finish. The later parts in the way are recast. */
export class StayToFinish extends WorldAction {
  readonly key = 'overrun_stay';
  readonly id: string;
  constructor(readonly film: number, readonly extra: number, readonly others: readonly number[], readonly n: number) {
    super();
    this.id = `overrun:${film}:stay`;
  }
  describe(w: World): ActionView {
    return {
      id: this.id, group: 'career', label: 'Stay and finish',
      detail: `You see ${titleOf(w, this.film)} through. You drop ${this.others.map((o) => titleOf(w, o)).join(' and ')}, and they recast your part.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    const live = this.others.filter((o) => d.films.get('stage', o) === STAGE.booked);
    stayOn(d, player(d).id, this.extra, live);
    lengthenYours(d, this.film, this.n);
  }
}

/**
 * Someone on a film dies or retires (part-11). Before shooting they leave it and the part is recast. Mid-shoot, a lost
 * lead or director stops the film for a quarter while the part is recast, and a new lead reshoots what was done; anyone
 * else is finished around, and a retiree finishes the job. Once shot, the film comes out as it is.
 */
export function loseFromFilm(d: WorldDraft, film: number, person: number, cause: 'died' | 'retired'): void {
  const f = d.films;
  const stage = f.get('stage', film);
  if (stage === STAGE.booked) { leaveFilm(d, film, person, cause); return; }
  if (stage !== STAGE.shooting || cause !== 'died') return;
  const isDirector = f.get('director', film) === person;
  let lead = false;
  for (let row = f.get('cast0', film), end = row + f.get('castN', film); row < end; row++) if (d.cast.get('person', row) === person && d.cast.get('billing', row) === 0) lead = true;
  if (!isDirector && !lead) return;
  // What was shot with the lead is shot again: that share of what reaches the screen is paid twice.
  if (lead) {
    const done = clamp(d.field('q') - f.get('start', film) + 1, 0, f.get('quarters', film)) / f.get('quarters', film);
    const onScreen = f.get('budget', film) - f.get('extraPay', film);
    changeBudget(d, film, f.get('budget', film) + onScreen * done);
  }
  leaveFilm(d, film, person, cause);
  extendShoot(d, film, 1, lead ? 'lost_lead' : 'lost_director');
}


/** Whether you are on a film: you direct it or hold a part on it. */
function yoursToo(d: WorldDraft, film: number): boolean {
  const pid = player(d).id;
  return pid >= 0 && (d.films.get('director', film) === pid || holdersOn(d, film).has(pid));
}

/**
 * A shooting quarter can lose days (§7.6, mogul-features step 2): weather, a stunt, equipment, a location. A small one
 * makes the set more chaotic, which the overrun at wrap turns into money. A bad one costs the shoot a quarter.
 */
function setback(d: WorldDraft, seed: number, film: number, q: number): void {
  const f = d.films;
  const r = stream(seed, Purpose.setback, film, q);
  const chaos = f.get('chaos', film);
  const risk = genreTrait(seed, 'setbackRisk', f.get('genre', film));
  if (!r.chance(setbackChance(chaos, risk))) return;
  const severity = setbackSeverity(r.float(), chaos);
  const kind = r.chance(risk / (risk + 0.03)) ? 'stunt' : r.pick(['weather', 'equipment', 'location'] as const);
  const lost = severity > 1;
  const yours = yoursToo(d, film);
  const dir = f.get('director', film);
  if (yours || d.near(dir)) d.emit('setback', yours ? [player(d).id] : dir >= 0 ? [dir] : [], { film, kind, ...(lost ? { lost } : {}) });
  if (lost) extendShoot(d, film, 1, 'setback');
  else f.set('chaos', film, clamp(chaos + 0.1 * severity, 0.05, 0.95));
  // A hard day frays the people running the set; bad blood that builds this way is what a later setback can bring out.
  for (const [a, b] of setPairs(dir, billedLeads(d, film))) {
    nudge(d.edges, a, b, -SETBACK_STRAIN * severity, yearOf(q));
    nudge(d.edges, b, a, -SETBACK_STRAIN * severity, yearOf(q));
  }
  feudLeaks(d, seed, film, q, severity);
}

/**
 * A falling-out that leaks (interactions-plan §3a). A setback brings out the coldest feud on the set, among the
 * director and the billed leads, as often as the pair runs cold; the trades hear of it as often as the better known
 * of the two is known. Then the two clash, each gets the press, and so does the studio whose set it was.
 */
function feudLeaks(d: WorldDraft, seed: number, film: number, q: number, severity: number): void {
  let pair: [number, number] | null = null;
  let cold = 0;
  for (const [a, b] of setPairs(d.films.get('director', film), billedLeads(d, film))) {
    const c = -(affinity(d.edges, a, b) + affinity(d.edges, b, a)) / 200;
    if (c > cold) { cold = c; pair = [a, b]; }
  }
  if (!pair) return;
  const p = d.people;
  const known = Math.max(p.get('recognition', pair[0]), p.get('recognition', pair[1])) / 100;
  const r = stream(seed, Purpose.setback, film, q, 1);
  if (!r.chance(cold) || !r.chance(known)) return;
  const press = FEUD_NOTORIETY * severity;
  clashed(d.edges, pair[0], pair[1], yearOf(q));
  for (const i of pair) addStat(d, i, 'notoriety', press);
  const studio = d.films.get('studio', film);
  if (studio >= 0) setStudioMeter(d, studio, 'notoriety', d.studios.get('notoriety', studio) + press);
  d.emit('feud', pair, { film, studio, press: Math.round(press * 10) / 10 });
}

/** The billed leads (billing 0 and 1) on a film: with the director, the people whose feelings shape the set (§7.6). */
function billedLeads(d: WorldDraft, film: number): number[] {
  const out: number[] = [];
  for (let row = d.films.get('cast0', film), end = row + d.films.get('castN', film); row < end; row++) {
    const i = d.cast.get('person', row);
    if (i >= 0 && d.cast.get('billing', row) <= 1 && !out.includes(i)) out.push(i);
  }
  return out;
}

function setPairs(dir: number, leads: readonly number[]): [number, number][] {
  const people = dir >= 0 && !leads.includes(dir) ? [dir, ...leads] : [...leads];
  const out: [number, number][] = [];
  for (let a = 0; a < people.length; a++) for (let b = a + 1; b < people.length; b++) out.push([people[a]!, people[b]!]);
  return out;
}

/** One actor's chemistry: how they feel about the director and the billed leads, averaged; strangers read 50 (§7.6). */
function chemistryOf(d: WorldDraft, i: number, dir: number, leads: readonly number[], noise: number): number {
  const others = [dir, ...leads].filter((o, k, all) => o >= 0 && o !== i && all.indexOf(o) === k);
  const mean = others.length ? others.reduce((s, o) => s + affinity(d.edges, i, o), 0) / others.length : 0;
  return chemistry(mean, noise);
}

/** Release: reception, Standing, Persona, credits, relationships, franchises; one fact in the log. */
/** How far a studio's own screening of a cut can be off, in quality points (§9.5): one screening rule for every reader. */
export const SCREENING_SPREAD = 6;

/**
 * What a film brings its distributor (§8.3, mogul-features step 4): its share of the gross, less the marketing, plus
 * merchandise from the genre's toy appeal on a curve of how much people care about the story.
 */
export function filmRentals(d: WorldDraft, seed: number, film: number, rec: { readonly gross: number; readonly audience: number; readonly rightsShare: number; readonly marketing: number }): { merch: number; theatrical: number; rentals: number } {
  const f = d.films;
  const series = f.get('franchise', film) >= 0;
  const merch = filmMerch(d, seed, { studio: f.get('studio', film), genre: f.get('genre', film), animated: f.get('animation', film) === 1, installment: series ? f.get('installment', film) : 1 }, rec.gross, rec.audience);
  const theatrical = rec.rightsShare * rec.gross;
  return { merch, theatrical, rentals: theatrical - rec.marketing + merch };
}

/** What one cast member's points pay out of a film's gross (§7.10, leverage/deals.ts): on the gross, or on its merchandise. */
export function rowBackEnd(d: WorldDraft, row: number, gross: number, spent: number, merch: number): number {
  const c = d.cast;
  const points = c.get('points', row);
  if (points <= 0) return 0;
  if (c.get('flags', row) & CAST_FLAGS.merchPoints) return points * merch;
  return calculateBackendBonus(gross, spent, points, (c.get('flags', row) & CAST_FLAGS.grossPoints) !== 0 ? 'first_dollar_gross' : 'net_points');
}

/** What the director's points pay out of a film's gross. */
export function dirBackEnd(d: WorldDraft, film: number, gross: number, spent: number): number {
  const points = d.films.get('dirPoints', film);
  if (points <= 0) return 0;
  return calculateBackendBonus(gross, spent, points, (d.films.get('honours', film) & FILM_FLAGS.grossPoints) !== 0 ? 'first_dollar_gross' : 'net_points');
}

/** Everything a film's distributor pays its people's points (a disowned film's director gives up theirs). */
export function backEndOf(d: WorldDraft, film: number, gross: number, merch: number): number {
  const f = d.films;
  const spent = f.get('budget', film);
  let sum = (f.get('honours', film) & FILM_FLAGS.disowned) !== 0 ? 0 : dirBackEnd(d, film, gross, spent);
  for (let k = 0; k < f.get('castN', film); k++) if (d.cast.get('person', f.get('cast0', film) + k) >= 0) sum += rowBackEnd(d, f.get('cast0', film) + k, gross, spent, merch);
  return sum;
}

/**
 * A film's acting (§4.10, open-calendar §14.11): its performances weighed by billing, each billing's weight shared
 * by however many hold it, then what the added performances lift. `typical` is this world's typical performance.
 */
export function castCraft(w: CraftView, film: number, typical: number | undefined, command: number): number {
  const kind = KINDS[w.films.get('kind', film)] as FilmKind;
  const share = billingShares(kind, filledBillings(w, film));
  const c0 = w.films.get('cast0', film);
  let wsum = 0;
  let craft = 0;
  for (let k = 0; k < w.films.get('castN', film); k++) {
    if (w.cast.get('person', c0 + k) < 0) continue;
    const bw = share[w.cast.get('billing', c0 + k)] as number;
    wsum += bw;
    craft += bw * w.cast.get('perf', c0 + k);
  }
  return ensembleCraft(w, film, wsum > 0 ? craft / wsum : 45, typical, command);
}

/** What a finished film brings to its opening, before any studio's terms: the same for whoever releases it. */
export interface ReceptionBasis {
  readonly kind: FilmKind; readonly genre: string; readonly spent: number; readonly extraPay: number; readonly budget: number;
  readonly lead: number; readonly dir: number; readonly craft: number; readonly dirSkill: number; readonly draw: number;
  readonly z: [number, number, number, number]; readonly demand: number; readonly isAnimation: boolean; readonly known: ReceptionInputs;
  readonly c0: number; readonly n: number; readonly share: readonly number[];
}

/**
 * The film as shot (§8.3, §9.5): its people, script, size, series and date. `r` is the film's release stream
 * (Purpose.release): its first four draws are the film's luck, so a sale read and the release see the same film.
 */
export function receptionBasis(d: WorldDraft, seed: number, film: number, window: number, r: Rng = stream(seed, Purpose.release, film)): ReceptionBasis {
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const genre = GENRES[f.get('genre', film)] ?? 'drama';
  // `spent` is the money. `budget` is what of it reaches the screen: the film's scale.
  const spent = f.get('budget', film);
  const extraPay = f.get('extraPay', film);
  const budget = spent - extraPay;
  const c0 = f.get('cast0', film);
  const n = f.get('castN', film);
  const share = billingShares(kind, filledBillings(d, film));
  let lead = -1;
  for (let k = 0; k < n && lead < 0; k++) {
    // A visitor to a team-up never becomes the face of the series they visit.
    if (c.get('person', c0 + k) >= 0 && c.get('billing', c0 + k) === 0 && !(c.get('flags', c0 + k) & CAST_FLAGS.crossover)) lead = c.get('person', c0 + k);
  }
  const dir = f.get('director', film);
  const craft = castCraft(d, film, d.field('norms')?.perf, dir >= 0 ? commandOf(p, dir) : 45);
  const dirSkill = dir >= 0 ? skillOf(p, dir, d.field('norms')) : 45;
  const draw = filmDraw(d, film, d.field('norms')?.star);
  const z: [number, number, number, number] = [r.gauss(), r.gauss(), r.gauss(), r.gauss()];
  const demand = d.field('genreHeat')[f.get('genre', film)] ?? 50;
  // Production tech (game/tech.ts): the budget that reaches the screen is the nominal
  // budget times the releasing studio's production factor — the pyramid curve, so a
  // $180M film at zero tech performs like a $120M one while a $5M film at zero tech
  // performs at 0.95. The reception inputs read the effective budget; the cash side
  // (what the studio paid) stays nominal everywhere. The series pull weighs this film's
  // size against the last one's, and only their budgets are kept, so it reads the budget:
  // the last film's opening already shows what its own studio's tech did with it.
  const tech = studioTechForRelease(d, f.get('studio', film));
  const effBudget = budget * techFactor(tech.prod, budget);
  // A sequel opens on what its series has shown as well as on its own budget (§9.5).
  const k0 = f.get('franchise', film);
  const series = k0 < 0 ? undefined : seriesPull(seriesReads(d), k0, {
    installment: f.get('installment', film), release: f.get('release', film) > q ? f.get('release', film) : q, budget, lead,
    spinoff: (f.get('honours', film) & FILM_FLAGS.spinoff) !== 0, film, team: teamOf(d, film),
  });
  const isAnimation = f.get('animation', film) === 1;
  // What the film is adapted from brings, and what rushing back costs: both are numbers computed here, in game,
  // and passed into reception — actor/reception.ts never imports genre/adaptation (layering). The fatigue is
  // owed from the director's last release: too little rest since a film of that size costs quality.
  const source = sourceOf(f.get('source', film));
  const { audience: adaptationAudience, critic: adaptationCritic } = source
    ? adaptationEffects(source, sourcePopOf(f.get('sourcePop', film)))
    : { audience: 0, critic: 0 };
  const lastRelQ = dir >= 0 ? p.get('lastDirRelQ', dir) : 0;
  const fatigue = lastRelQ > 0 ? restFatigue(p.get('lastDirBudget', dir), q - lastRelQ) : 0;
  const known: ReceptionInputs = {
    script: f.get('script', film), directorSkill: dirSkill, craft, genre, budget, effBudget, directorPrestige: dir >= 0 ? p.get('prestige', dir) : 40,
    staleness: lead >= 0 ? staleness(p.get('sameLane', lead)) : 0, starPower: draw, demand, extraPay, series, window, isAnimation,
    adaptationAudience, adaptationCritic, fatigue,
  };
  return { kind, genre, spent, extraPay, budget, lead, dir, craft, dirSkill, draw, z, demand, isAnimation, known, c0, n, share };
}

/** The release date's share of the audience for a film already on the calendar (§8.6). */
export function datedWindow(d: WorldDraft, seed: number, film: number): number {
  return windowFor(d, seed, datedFilms(d), film, d.films.get('release', film), true);
}

export function release(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const year = yearOf(q);
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const pid = player(d).id;
  const keep: number[] = [];
  let cal: Calendar | null = null;
  for (const film of d.field('live')) {
    const stage = f.get('stage', film);
    if (stage === STAGE.dead) {
      // Every film that dies is settled here, once. It died before cameras rolled, so your stake comes back (§7.10).
      const refund = paidYourself(f.get('honours', film)) ? f.get('budget', film) : 0;
      if (refund > 0) addCash(d, 'person', pid, refund);
      const booked = player(d).bookings.some((b) => b.film === film);
      if (booked || refund > 0 || f.get('director', film) === pid) d.emit('collapsed', [pid], { film, ...(refund > 0 ? { refund: r3(refund) } : {}) });
      if (booked) onUnbooked(d, (b) => b.film === film);
      // Nobody stays booked on a film that no longer exists.
      const mask = bookingMask(q, f.get('start', film), f.get('quarters', film));
      for (let k = 0; k < f.get('castN', film); k++) {
        const i = c.get('person', f.get('cast0', film) + k);
        if (i >= 0 && i !== pid) freeQuarters(d, i, mask);
      }
      // The director was booked through the release, not just the shoot: free the whole span.
      const deadDir = f.get('director', film);
      if (deadDir >= 0 && deadDir !== pid) freeQuarters(d, deadDir, bookingMask(q, f.get('start', film), f.get('quarters', film) + postQuarters(f.get('animation', film) === 1)));
      continue;
    }
    if (stage !== STAGE.post || f.get('release', film) > q) { keep.push(film); continue; }
    const r = stream(seed, Purpose.release, film);
    // The date: the season, and the films out with it (§8.6).
    cal ??= datedFilms(d);
    const window = windowFor(d, seed, cal, film, q, true);
    const rivals = (cal.count.get(calKey(q, f.get('genre', film))) ?? 1) - 1;
    const { kind, genre, spent, budget, lead, dir, draw, z, demand, isAnimation, known, c0, n, share } = receptionBasis(d, seed, film, window, r);
    const studio = f.get('studio', film);
    const tend = studio >= 0 ? studioTendencies(seed, d.studios, studio) : null;
    let marketingPush = tend?.marketingPush ?? 1.0;
    let distributionLeverage = tend?.distributionLeverage ?? 0.62;
    // The distribution umbrella: a studio under a media group releases on the group's
    // terms as well as its own — the group's marketing push and distribution leverage
    // blend with the studio's (umbrellaBlend), so a group-owned film opens and earns
    // differently from an independent twin. Same path for NPC and player groups.
    const parent = studio >= 0 ? ownerOf(d.studios, studio) : -1;
    if (parent >= 0 && d.studios.get('kind', parent) === 5 && isOpen(d.studios, parent)) {
      const groupTend = studioTendencies(seed, d.studios, parent);
      marketingPush = umbrellaBlend(marketingPush, groupTend.marketingPush);
      distributionLeverage = umbrellaBlend(distributionLeverage, groupTend.distributionLeverage);
    }

    const rSplit = stream(seed, Purpose.split, film);
    rSplit.gauss();
    rSplit.gauss();
    const rightsNoise = rSplit.gauss(0, 0.025);
    const mktNoise = rSplit.gauss(0, 0.025);
    const countMade = (): void => setPlayer(d, (x) => ({ tendencies: withTendencies(x.tendencies, {
      filmsTaken: x.tendencies.filmsTaken + 1,
      animTaken: x.tendencies.animTaken + (isAnimation ? 1 : 0),
    }) }));
    // Quality and legs do not depend on the shares or the opening's luck. The studio judges the film from its
    // own screening, which can be wrong.
    const cut = resolveReception(known, z);
    const screened = clamp(cut.quality + SCREENING_SPREAD * stream(seed, Purpose.screening, film).gauss(), 0, 100);

    // Calculate studio favorability toward this specific project (§15.5, §16.3):
    // Studios allocate more marketing to films they love and pull back on films they don't believe in.
    const isDisowned = (f.get('honours', film) & FILM_FLAGS.disowned) !== 0;
    const dirTrust = dir >= 0 && isPlayer(d, dir)
      ? (player(d).goodwill[studio] ?? 0)
      : (dir >= 0 ? Math.round((p.get('prestige', dir) - 40) * 0.5) : 0);
    const genreIdx = f.get('genre', film);
    const genreTaste = studio >= 0 ? studioTaste(seed, d.studios, studio, yearOf(q))[genreIdx] ?? 1.0 : 1.0;
    const sPower = draw;
    const favorability = calculateStudioFavorability({
      genreTaste,
      previewQuality: screened,
      starPower: sPower,
      starReliance: tend?.starReliance ?? 1.0,
      directorTrust: dirTrust,
      isDisowned,
    });

    const mktShare = calculateMarketingShare(budget, marketingPush, mktNoise, favorability);
    // Distribution tech (game/tech.ts): the more the studio invested, the more of the
    // gross it takes home, with the gain scaled by budget level — tentpoles gain most.
    const tech = studio >= 0 ? studioTechForRelease(d, studio) : { dist: 0, prod: 0, mkt: 0, merch: 0 };
    const rightsShare = calculateRightsShare(budget, distributionLeverage, cut.legs, rightsNoise, techRightsBonus(tech.dist, budget));
    // Marketing tech (game/tech.ts): the effective marketing share is the nominal share
    // scaled by marketing tech against production tech — when both tracks match, the
    // share is unchanged (a $180M/$100M film at zero tech on both performs like
    // $120M/$70M: same share, smaller reach); when marketing lags production, the
    // campaign lands softer and the opening falls.
    const effKnown: ReceptionInputs = { ...known, effMarketingShare: mktShare * techFactor(tech.mkt, budget) / techFactor(tech.prod, budget) };
    // What the town expects, and what happens: the miss has its own draw (§9.5, "The opening and its forecast").
    const forecast = expectedOpening(effKnown, mktShare);
    const inputs: ReceptionInputs = { ...effKnown, miss: openingMiss(stream(seed, Purpose.opening, film).gauss(), openingSpread(budget)) };
    const rec = resolveReception(inputs, z, rightsShare, mktShare);
    f.set('quality', film, rec.quality);
    f.set('critic', film, rec.critic);
    f.set('audience', film, rec.audience);
    f.set('gross', film, rec.gross);
    f.set('roi', film, rec.roi);
    f.set('opening', film, rec.opening);
    f.set('stage', film, STAGE.released);
    // A film you paid for is yours both ways (§7.10): the distributor takes its marketing back out of
    // the rentals first, the rest is yours, and the most you can lose is what you put in.
    const yours = paidYourself(f.get('honours', film));
    // Merchandise (step 4): the genre's toy appeal in this world, on a curve of how much people care about the story.
    const { merch, theatrical, rentals } = filmRentals(d, seed, film, rec);
    const proceeds = Math.max(0, rentals);
    if (yours) {
      const me = player(d).id;
      // shortcut: money back is untaxed and a loss is not deductible; do taxes per film if that matters.
      addCash(d, 'person', me, Math.min(proceeds, spent));
      earn(d, me, Math.max(0, proceeds - spent));
    }

    // Prestige and Affection are measured from what this world's films score (§4.3).
    const norms = d.field('norms') ?? DOC_NORMS;
    // A director's or writer's notices are the film's own reviews.
    const filmNorms = { ...norms, notices: norms.critic };
    const castOut: number[][] = [];
    const favours: number[] = [];
    // Back-end shares paid out of this film; the studio's money and the profit line are net of them.
    let backendPaid = 0;
    // One film is one credit however many parts you play in it (§7.10): your career moves once, on the biggest part.
    const biggest = new Map<number, number>();
    for (let row = c0; row < c0 + n; row++) {
      const i = c.get('person', row);
      const held = biggest.get(i);
      if (i >= 0 && (held === undefined || c.get('billing', row) < c.get('billing', held))) biggest.set(i, row);
    }
    for (let k = 0; k < n; k++) {
      const row = c0 + k;
      const i = c.get('person', row);
      if (i < 0) continue;
      const b = c.get('billing', row);
      const billing = (BILLING[b] ?? 'bit') as Billing;
      const bw = share[b] as number;
      const nt = notices(c.get('perf', row), rec.critic, bw, r.gauss());
      c.set('notices', row, nt);
      const heat0 = p.get('heat', i);
      const tIdx = c.get('type', row);
      const counts = biggest.get(i) === row;
      if (counts) {
        // §4.3's discovery bonus: a new face is news until you've been seen in real parts, so it
        // counts supporting and lead parts (noticesN), not every bit part.
        const credits = p.get('noticesN', i);
        const gIdx = f.get('genre', film);
        const broke = againstType(vec(d, i, 'g', 10), vec(d, i, 't', 6), gIdx, tIdx);
        // A publicist lifts the release around you (life/team.ts); it is the player's team only.
        const heatGain = deltaHeat(bw, credits, budget, rec.roi, rec.audience, norms) + deltaHeatNotices(bw, credits, budget, nt, norms);
        const lift = i === player(d).id ? releaseLift(player(d).team, heatGain) : 0;
        setStat(d, i, 'heat', heat0 + heatGain + lift);
        addStat(d, i, 'prestige', deltaPrestige(bw, credits, rec.critic, nt, norms));
        addStat(d, i, 'affection', deltaAffection(bw, credits, budget, rec.audience, norms));
        addStat(d, i, 'recognition', 0.42 * Math.max(0, nt - 51) * (b > 0 ? 1 : 0.5));
        const up = updatePersona(vec(d, i, 'g', 10), vec(d, i, 't', 6), p.get('sameLane', i), gIdx, tIdx, billing, rec.audience);
        let gv = up.genre;
        let tv = up.type;
        if (broke && nt >= 60 && b <= 1) {
          // Breaking type and landing it: Prestige, and the profile loosens (§4.2).
          addStat(d, i, 'prestige', 4);
          gv = resetTowardMiddle(gv);
          tv = resetTowardMiddle(tv);
          c.set('flags', row, c.get('flags', row) | CAST_FLAGS.brokeType);
        }
        gv.forEach((v, k2) => p.set(`g${k2}` as Col, i, v));
        tv.forEach((v, k2) => p.set(`t${k2}` as Col, i, v));
        p.set('sameLane', i, Math.min(255, up.sameLane));
        p.set('credits', i, Math.min(65535, p.get('credits', i) + 1));
        p.set('lastCredit', i, year);
        p.set('yBilling', i, Math.max(p.get('yBilling', i), 3 - b));
        p.set('yNotices', i, Math.max(p.get('yNotices', i), nt * (0.6 + 0.4 * bw)));
        if (b <= 1) { p.set('noticesSum', i, p.get('noticesSum', i) + nt); p.set('noticesN', i, p.get('noticesN', i) + 1); }
        let flags = p.get('yFlags', i) | 1;
        if (f.get('franchise', film) >= 0) flags |= 2;
        if (kind === 'prestige' || kind === 'indie') flags |= 8;
        if (b === 0) flags |= 16;
        p.set('yFlags', i, flags);
        // What the player actually works in (game/tendencies.ts): every counted release
        // teaches the slate what they make — animation share, and nothing else.
        if (i === player(d).id) countMade();
      }
      // On your own film the profit is already yours: there is no back end to pay on top (§7.10).
      const points = yours ? 0 : c.get('points', row);
      const backend = yours ? 0 : rowBackEnd(d, row, rec.gross, spent, merch);
      if (backend > 0) earn(d, i, backend);
      backendPaid += backend;
      if (counts) {
        if (dir >= 0 && dir !== i) workedTogether(d.edges, dir, i, 4 + 0.25 * (nt - 55) + 0.1 * (rec.critic - 55), year);
        if (lead >= 0 && lead !== i) workedTogether(d.edges, lead, i, 3 + 0.1 * (rec.audience - 55), year);
        // Making a director look good earns a favour (part-06 §6.2).
        if (dir >= 0 && dir !== i && nt >= 66 && rec.critic >= 55) {
          const owe = ensure(d.edges, dir, i, year);
          changeOwed(d.edges, owe, 1);
          favours.push(i);
        }
        // Pathway 2: Creative Crucible with Master Director (prestige >= 78 and craft >= 78)
        if (dir >= 0 && dir !== i && p.get('prestige', dir) >= 78 && p.get('craft', dir) >= 78) {
          const edgeRow = ensure(d.edges, dir, i, year);
          const hasNoClash = d.edges.get('clash', edgeRow) === 0;
          const affinityVal = d.edges.get('aff', edgeRow);
          if (hasNoClash && affinityVal >= 20 && nt >= 65 && rec.critic >= 65) {
            const crucibleGift = clamp((0.8 + 0.01 * (p.get('craft', dir) - 70)) * ((100 - p.get('gift', i)) / 100), 0.2, 1.2);
            addStat(d, i, 'gift', crucibleGift);
          }
        }
        // Pathway 3: High-Risk Immersion (Method & Extreme Transformation)
        const prepVal = c.get('prep', row);
        if ((prepVal === 85 || prepVal === 75) && c.get('perf', row) >= 70 && rec.critic >= 65) {
          const immersionGift = clamp(1.0 * ((100 - p.get('gift', i)) / 100), 0.2, 1.2);
          addStat(d, i, 'gift', immersionGift);
        }
      }
      // Index 5 is the guaranteed fee; index 8 is the back-end share (net points), logged apart from pay;
      // index 9, only when held, is the points themselves, so a share that paid nothing can say so.
      castOut.push([i, b, tIdx, r1(nt), r1(c.get('perf', row)), r3(c.get('fee', row)), c.get('flags', row), r1(p.get('heat', i) - heat0), r3(backend), ...(points > 0 ? [r3(points)] : [])]);
    }
    if (dir >= 0) {
      // Directing counts too, when the player did not also act in it (the cast loop above
      // already counted that case): a directed film is a film they made.
      if (isPlayer(d, dir) && !biggest.has(dir)) countMade();
      const isDisowned = (f.get('honours', film) & FILM_FLAGS.disowned) !== 0;
      const holdsFinalCut = (f.get('honours', film) & FILM_FLAGS.finalCut) !== 0;
      const commercialCut = (f.get('honours', film) & FILM_FLAGS.commercialCut) !== 0;

      // Director Craft Leveling based on scale, control, and quality
      const craftGain = calculateDirectorCraftGain(budget, holdsFinalCut, isDisowned, commercialCut, rec.critic, p.get('craft', dir));
      addStat(d, dir, 'craft', craftGain);

      // Director Gift Breakthrough on Masterpiece
      if (!isDisowned && holdsFinalCut && rec.critic >= 85) {
        const dirGiftGain = clamp(1.5 * ((100 - p.get('gift', dir)) / 100), 0.2, 1.5);
        addStat(d, dir, 'gift', dirGiftGain);
      }

      const dc = p.get('dirCredits', dir) + 1;
      p.set('dirCredits', dir, Math.min(255, dc));
      if (!isDisowned) {
        p.set('dirCriticSum', dir, p.get('dirCriticSum', dir) + rec.critic);
        addStat(d, dir, 'prestige', 0.8 * deltaPrestige(1, dc, rec.critic, rec.critic, filmNorms));
      }
      addStat(d, dir, 'heat', 0.6 * deltaHeat(1, dc, budget, rec.roi, rec.audience, norms));
      p.set('yFlags', dir, p.get('yFlags', dir) | 4 | 1);
      const dirFee = f.get('dirFee', film);
      const dirBase = dirFee > 0 ? dirFee : 0.03 * budget;
      const dirBackend = !yours && !isDisowned ? dirBackEnd(d, film, rec.gross, spent) : 0;
      if (!yours) earn(d, dir, dirBase + dirBackend);
      backendPaid += dirBackend;
      p.set('lastCredit', dir, year);
      // The next film they direct is owed rest for this one (director/development.ts): when it came out, and how
      // big it was. Set here, at release, so the film just out never counts against itself.
      p.set('lastDirRelQ', dir, q);
      p.set('lastDirBudget', dir, spent);

      // Studio expectation and director jail evaluation (§14.8)
      const studio = f.get('studio', film);
      const kindStr = KINDS[f.get('kind', film)];
      let expectation: 'awards' | 'blockbuster' | 'profitable' = 'profitable';
      if (kindStr === 'prestige') expectation = 'awards';
      else if (budget >= 55) expectation = 'blockbuster';

      let met = false;
      let deltaTrust = 0;
      if (expectation === 'awards') {
        met = rec.critic >= 66;
        deltaTrust = met ? 8 : -8;
      } else if (expectation === 'blockbuster') {
        met = rec.roi >= 1.40 && rec.gross >= spent * 1.6;
        deltaTrust = met ? 10 : -14;
      } else {
        met = rec.roi >= 1.05;
        deltaTrust = met ? 5 : -7;
      }
      // Prestige Shield: Acclaimed films dampen trust loss even if commercially disappointing
      if (deltaTrust < 0 && rec.critic >= 75) {
        deltaTrust = Math.round(deltaTrust * 0.6);
      }
      const inJail = !met && rec.critic < 75 && ((budget >= 60 && rec.roi < 0.50) || (rec.roi < 0.40 && rec.critic < 45));

      // Only a studio that paid for the film has expectations of it.
      if (isPlayer(d, dir) && !yours) {
        setPlayer(d, (pl) => ({
          goodwill: { ...pl.goodwill, [studio]: clamp((pl.goodwill[studio] ?? 0) + deltaTrust, -50, 50) },
        }));
        d.emit('studio_expectation', [dir], { film, expectation, met, deltaTrust, inJail });
      }
    }
    // A film bought finished cost its buyer the price, not the making (game/film_sale.ts).
    const cost = f.get('salePrice', film) > 0 ? f.get('salePrice', film) : spent;
    const profit = (yours ? proceeds : rentals) - cost - backendPaid;
    f.set('profit', film, profit);
    if (!yours) {
      const studio = f.get('studio', film);
      // A studio pays for a film once. Its own film it pays now, at release, as every studio's making is paid; a film it
      // bought finished it paid for at the sale (film_sale.ts sellFilm), so only the rentals less the points come in.
      addCash(d, 'studio', studio, f.get('salePrice', film) > 0 ? profit + cost : profit);
      // The film earns again for years after its run (studio-economy phase 1): its studio's library grows.
      // How much it adds, and how slowly it then decays, depend on the film: an excellent franchise
      // film stays (libraryStaying ~1.8), a mediocre standalone fades (~0.8). The studio's libraryStay
      // is the library-weighted mean of the staying factors of the films that built it.
      const lib = libraryGain(seed, d.studios.get('kind', studio), theatrical, rec.quality, rec.audience, rec.critic, f.get('franchise', film));
      const { add: libAdd, stay } = lib;
      const oldLib = d.studios.get('library', studio);
      const oldStay = d.studios.get('libraryStay', studio);
      d.studios.set('library', studio, oldLib + libAdd);
      d.studios.set('libraryStay', studio, oldLib + libAdd > 0 ? (oldLib * (oldStay > 0 ? oldStay : 1) + libAdd * stay) / (oldLib + libAdd) : stay);
      // A buyer learns from what a film it bought finished earned against its price, library included (film_sale.ts).
      const price = f.get('salePrice', film);
      if (price > 0) blendUsual(d, studio, 'buyRecord', (profit + price + libraryWorth(seed, lib)) / price);
      blendUsual(d, studio, 'usualRoi', rec.roi);
      blendUsual(d, studio, 'usualResult', Math.abs(profit));
      // Its Prestige: what its films' reviews usually are against a typical film, by the same blend (interactions-plan §3a).
      const was = d.studios.get('prestige', studio);
      setStudioMeter(d, studio, 'prestige', was + USUAL_BLEND * (rec.critic - norms.critic - was));
    }
    // The writer's name is on it too (§7.4). A writer who also directed is already counted above.
    const writer = f.get('writer', film);
    if (writer >= 0 && writer !== dir && !biggest.has(writer)) {
      addStat(d, writer, 'prestige', 0.5 * deltaPrestige(1, p.get('credits', writer), rec.critic, rec.critic, filmNorms));
      p.set('credits', writer, Math.min(65535, p.get('credits', writer) + 1));
      p.set('lastCredit', writer, year);
      if (dir >= 0) workedTogether(d.edges, dir, writer, 3 + 0.1 * (rec.critic - 55), year);
    }
    const prevRelease = f.get('franchise', film) >= 0 ? d.franchises.get('ev', f.get('franchise', film)) : -1;
    const mine = player(d).bookings.find((b) => b.film === film);
    const causes = [...(mine?.events ?? []), ...(prevRelease >= 0 ? [prevRelease] : [])];
    const ev = d.emit('released', [...new Set([...(dir >= 0 ? [dir] : []), ...(writer >= 0 ? [writer] : []), ...castOut.map((x) => x[0] as number)])], {
      writer, film, studio: f.get('studio', film), kind: f.get('kind', film), genre: f.get('genre', film), budget: r3(spent), director: dir,
      franchise: f.get('franchise', film), installment: f.get('installment', film),
      quality: r1(rec.quality), critic: r1(rec.critic), audience: r1(rec.audience), gross: r3(rec.gross), roi: r2(rec.roi), rating: ratingBand(ratingScore(genre, rec.critic, isAnimation)).toLowerCase(), ...(isAnimation ? { animated: true } : {}),
      edit: r2(z[0]), demand: r1(demand), cast: castOut, forecast: r3(forecast), window: r2(window), ...(rivals ? { rivals } : {}), opening: r3(rec.opening), marketing: r3(rec.marketing), profit: r3(profit), ...(merch >= 0.0005 ? { merch: r3(merch) } : {}), ...(yours ? { selfFinanced: true } : {}),
    }, causes);
    f.set('ev', film, ev);
    // Festival circuit premiere (§10.3)
    const qRel = f.get('release', film);
    const qInYear = quarterOf(qRel);
    const isFestivalCandidate = (KINDS[f.get('kind', film)] === 'prestige' || budget <= 30) && (qInYear === 0 || qInYear === 1 || qInYear === 2);
    if (isFestivalCandidate && (mine || (dir >= 0 && isPlayer(d, dir)))) {
      const festName = qInYear === 0 ? 'sundance' : qInYear === 1 ? 'cannes' : 'venice';
      const rFest = stream(d.field('seed'), Purpose.awards, film, qRel);
      const festBuzz = Math.round((rec.critic >= 64 ? (rec.critic - 60) * 0.4 + rFest.uniform(1, 3.5) : 0) * 10) / 10;
      const acquired = budget <= 15 ? rec.critic >= 58 && rFest.chance(0.65) : false;
      if (festBuzz > 0 || acquired) {
        if (dir >= 0) addStat(d, dir, 'prestige', 2);
        d.emit('festival_premiere', [...(dir >= 0 ? [dir] : []), ...castOut.map((x) => x[0] as number)], {
          film, festival: festName, acquired, buzz: festBuzz,
        }, [ev]);
      }
    }
    for (const i of favours) if (d.near(i)) d.emit('favour_owed', [dir, i], { film, from: dir, to: i }, [ev]);
    franchiseAfter(d, film, lead, rec.audience, rec.roi, year, r.float(), ev);
    if (mine) setPlayer(d, (x) => ({ bookings: x.bookings.filter((b) => b.film !== film) }));
  }
  d.set('live', keep);
}

/** How much one release moves what a studio's films usually show: its usual leans on about its last twenty. */
export const USUAL_BLEND = 0.1;

function blendUsual(d: WorldDraft, studio: number, column: 'usualRoi' | 'usualResult' | 'buyRecord', value: number): void {
  const usual = d.studios.get(column, studio);
  d.studios.set(column, studio, usual === 0 ? value : usual + USUAL_BLEND * (value - usual));
}

/**
 * A series can fail (part-09 §9.5): its owner ends it when a film of it both lost money past what the owner will bear
 * for this series (`studioProtectiveness`: a long, loved series is given more rope) and was liked less than a typical
 * film. Resting is not failing: an old series stays the owner's to bring back. A series you own is yours to end.
 */
export function seriesFailed(d: WorldDraft, k: number, audience: number, roi: number): boolean {
  const fr = d.franchises;
  if (fr.get('playerOwned', k)) return false;
  const typical = (d.field('norms') ?? DOC_NORMS).audience;
  return audience < typical && roi < holdBar(studioProtectiveness(fr.get('installments', k), audience));
}

/** A film becomes installment 1 of a new series: on its own, or under the head of a universe. A film finishing after its studio closed starts no series for it: the IP dies with the studio unless it is yours, in which case the series is yours. */
function startSeries(d: WorldDraft, film: number, lead: number, audience: number, year: number, ev: number, studio: number, playerOwned: number, head: number): void {
  if (studio >= 0 && !isOpen(d.studios, studio) && !playerOwned) return;
  const f = d.films;
  const fr = d.franchises;
  const id = fr.add();
  fr.set('studio', id, studio);
  fr.set('genre', id, f.get('genre', film));
  fr.set('installments', id, 1);
  setSeriesLead(d, id, lead, 15);
  setLastYear(d, id, year);
  fr.set('audience', id, audience);
  fr.set('alive', id, 1);
  fr.set('playerOwned', id, playerOwned);
  fr.set('first', id, film);
  fr.set('last', id, film + 1);
  fr.set('ev', id, ev);
  if (head >= 0) joinFamily(d, id, head);
  f.set('franchise', film, id);
  f.set('installment', film, 1);
  priceSeries(d, id);
  // A show is a series from its first season, which its release already records; a film turning into one is news.
  if (KINDS[f.get('kind', film)] !== 'tv' || head >= 0) d.emit('franchise_started', [lead], { franchise: id, film, ...(head >= 0 ? { parent: head } : {}) }, [ev]);
}

function franchiseAfter(d: WorldDraft, film: number, lead: number, audience: number, roi: number, year: number, u: number, ev: number): void {
  const f = d.films;
  const fr = d.franchises;
  const p = d.people;
  const k = f.get('franchise', film);
  // A spin-off that works like a hit of its own becomes a series under this one (§9.6), by the odds any film has.
  // That is settled first: such a film is the new series' first, and the old series takes no credit for it.
  if (k >= 0 && (f.get('honours', film) & FILM_FLAGS.spinoff) !== 0 && lead >= 0 && u < franchiseChance(audience, roi)) {
    // It belongs to whoever holds the universe, who may not be who paid for this film.
    const head = rootOf(d, k);
    startSeries(d, film, lead, audience, year, ev, fr.get('studio', head), fr.get('playerOwned', head), head);
  } else if (k >= 0) {
    // A series whose studio has closed is frozen: it was sold or ended at the closure, so a film
    // finishing after it adds nothing to it — no installments, no new worth, no new last. Unless it
    // is yours: you are the living holder, so your sequel still counts.
    const frozen = fr.get('studio', k) >= 0 && !isOpen(d.studios, fr.get('studio', k)) && !fr.get('playerOwned', k);
    if (!frozen) {
    // Films can come out of order: the count never goes backwards.
    fr.set('installments', k, Math.max(fr.get('installments', k), f.get('installment', film)));
    fr.set('audience', k, audience);
    setLastYear(d, k, year);
    fr.set('ev', k, ev);
    // A spin-off follows a supporting character: the series keeps its own lead and cast (§9.5).
    if (!(f.get('honours', film) & FILM_FLAGS.spinoff)) {
      // The film it replaces as the latest goes into the series' memory.
      const before = fr.get('last', k) - 1;
      if (before >= 0 && before !== film) remember(d, k, f.get('audience', before));
      fr.set('prev', k, fr.get('last', k));
      fr.set('last', k, film + 1);
      // A film finished after its series ended does not change who led it: the series closed with that face.
      if (!fr.get('alive', k)) { /* the record stands */ }
      else if (lead >= 0 && fr.get('lead', k) === lead) setSeriesLead(d, k, lead, fr.get('indisp', k) + indispensabilityGain(audience));
      else if (lead >= 0) setSeriesLead(d, k, lead, 12);
    } else {
      // A spin-off that stays inside the series never becomes its latest film, so it goes into the memory at once.
      remember(d, k, audience);
    }
    // What this film showed of the series changes what it is worth to its holder (§9.12).
    priceSeries(d, k);
    const inst = d.emit('franchise_installment', lead >= 0 ? [lead] : [], {
      franchise: k, film, installment: f.get('installment', film), gross: r3(f.get('gross', film)),
    }, [ev]);
    if (seriesFailed(d, k, audience, roi)) {
      fr.set('alive', k, 0);
      const face = fr.get('lead', k);
      if (d.near(face) || face === player(d).id) d.emit('series_ended', face >= 0 ? [face] : [], { franchise: k, film }, [inst]);
    }
    }
  } else {
    // A TV season is ordered as a show: it is its series' first season from the start, and the studio's yearly
    // renewal decides whether it returns (part-05 §5.18). A film becomes a series only when it lands as a hit.
    if (lead < 0 || (KINDS[f.get('kind', film)] !== 'tv' && u >= franchiseChance(audience, roi))) return;
    // The IP belongs to whoever financed the first installment: the player if self-financed, else the studio.
    startSeries(d, film, lead, audience, year, ev, f.get('studio', film), (f.get('honours', film) & FILM_FLAGS.selfFinanced) !== 0 ? 1 : 0, -1);
  }
  const kk = f.get('franchise', film);
  if (kk >= 0 && lead >= 0) {
    const s = strength(fr.get('installments', kk), fr.get('audience', kk));
    if (s > p.get('bestFranchise', lead)) p.set('bestFranchise', lead, s);
  }
}
