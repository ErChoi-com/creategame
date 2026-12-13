/**
 * design/open-calendar-redesign.md §3.3 — a booking holds its quarters, and its beats are pending
 * decisions with a default: the deal (only when a live fork exists, part-06 §6.5), the holdout
 * (money against the studio's goodwill, §11.5), prep (only when the role makes it matter, part-04
 * §4.6), and the moments on set (part-05 §5.12), which occur when the production's state makes
 * them likely (§12.3): a weak script, a director you don't get on with, a struggling co-star.
 * Every choice is recorded as a fact; the story layer writes the scene.
 */
import { GENRES } from '../actor/persona.ts';
import { genreTrait } from '../genre/traits.ts';
import { worldBooks } from '../studio/books.ts';
import { clamp } from '../core/util.ts';
import { partQuarters, postQuarters } from '../actor/animation.ts';
import { Purpose, stream, type Rng } from '../core/rng.ts';
import type { ActionView } from '../core/interfaces.ts';
import { KINDS, type FilmKind } from '../actor/ambition.ts';
import { DEFAULT_PREP, MOMENTS, PREP, type Moment } from '../actor/onset.ts';
import { standingScore } from '../actor/standing.ts';
import { HOLDOUT_MIN_INDISPENSABILITY, HOLDOUT_RAISE, holdout } from '../genre/franchise.ts';
import { affinity, ensure, nudge, changeOwed } from '../contacts/edges.ts';
import { money } from '../story/money.ts';
import { WorldAction } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { changeScript, noteOnBooking, payOffScreen, player, pushItem, setPlayer, setMomentum } from './inbox.ts';
import { publicistShield } from '../life/team.ts';
import { SHOOT_STYLES, type ShootStyleKey } from '../director/shoot_style.ts';
import { resolveScriptNote, SCRIPT_NOTE_OPTIONS, type ScriptNoteKey } from '../director/notes.ts';
import { hasFinalCut, resolveEdit } from '../director/edit.ts';
import { calculateNegotiationLeverage, evaluateCounterOffer } from '../leverage/deals.ts';
import { evaluateDirectorFriction, JOBS, studioHolds, studioTendencies } from '../studio/tendencies.ts';
import { bookingMask, CAST_FLAGS, FILM_FLAGS, paidYourself, STAGE, yearOf, type World } from './world.ts';
import { quarterName } from '../story/words.ts';
import type { Booking } from './player.ts';
import { addStat } from './stats.ts';
import { leadAsk, setSeriesLead } from './series.ts';
import { bookQuarters, freeQuarters } from './calendar.ts';

function standingOfPlayer(d: WorldDraft): number {
  const p = d.people;
  const i = player(d).id;
  return standingScore({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
}

// ---- the player's calendar (open-calendar redesign; actor-director §14.9) -------------------------
//
// It is stored twice: the `booked` bits (every taken quarter, films or not) and the `bookings` list
// (film jobs). These functions are the only way a film job gets in or out, so the two stay together.

/**
 * The first of these quarters that is already taken, or null. Your own jobs on `sameFilm` do not
 * count: you may act in a film you direct. Jobs that start this quarter (small work, a polish) do
 * not need this; only a job that books later quarters does.
 */
// shortcut: dropping the same film's bits would also hide a non-film booking in those quarters; this
// rule is what stops such an overlap from happening, so give each bit an owner only if that changes.
export function clashAt(now: number, bits: number, bookings: readonly Booking[], start: number, quarters: number, sameFilm = -1): number | null {
  let own = 0;
  for (const b of bookings) if (b.film === sameFilm) own |= bookingMask(now, b.start, b.quarters);
  const hit = bits & ~own & bookingMask(now, start, quarters);
  return hit === 0 ? null : now + 31 - Math.clz32(hit & -hit); // bit k of the mask is quarter now + k
}

/** Why you cannot take a job over these quarters, or null. */
export function playerClash(w: World, start: number, quarters: number, sameFilm = -1): string | null {
  const q = clashAt(w.q, w.people.get('booked', w.player.id), w.player.bookings, start, quarters, sameFilm);
  return q === null ? null : `You’re booked in ${quarterName(q)} ${yearOf(q)}, when this one shoots.`;
}

/** Who holds a part on the film, a pending offer included; `except` leaves one cast row out. */
export function holdersOn(d: WorldDraft, film: number, except = -1): Set<number> {
  const first = d.films.get('cast0', film);
  const out = new Set<number>();
  for (let row = first; row < first + d.films.get('castN', film); row++) if (row !== except) out.add(d.cast.get('person', row));
  return out;
}

/** `alt` if they can step into this cast row: free for the shoot, with no other part on the film. */
export function standIn(d: WorldDraft, castRow: number, alt: number): number {
  if (alt < 0) return -1;
  const c = d.cast;
  const f = d.films;
  const film = c.get('film', castRow);
  if (d.people.get('booked', alt) & bookingMask(d.field('q'), f.get('start', film), f.get('quarters', film))) return -1;
  return holdersOn(d, film, castRow).has(alt) ? -1 : alt;
}

/** The first start from `earliest` with `quarters` free quarters inside the calendar, or -1. */
export function firstFreeStart(now: number, bits: number, bookings: readonly Booking[], earliest: number, quarters: number): number {
  for (let s = earliest; s + quarters - now <= 16; s++) if (clashAt(now, bits, bookings, s, quarters) === null) return s;
  return -1;
}

/** Move a new film of yours to your first free quarters. A start that is already free stays put. */
export function fitToCalendar(d: WorldDraft, film: number): void {
  const f = d.films;
  const pl = player(d);
  const start = f.get('start', film);
  const now = d.field('q');
  const from = (earliest: number): number => firstFreeStart(now, d.people.get('booked', pl.id), pl.bookings, earliest, f.get('quarters', film));
  // Later is preferred; with nothing later, an earlier free start (never this quarter) still fits.
  const later = from(start);
  const free = later >= 0 ? later : from(now + 1);
  if (free < 0 || free === start) return;
  f.set('start', film, free);
  f.set('release', film, free + f.get('quarters', film) + postQuarters(f.get('animation', film) === 1));
}

/** Remove film jobs from your calendar. Quarters another job still holds stay booked. */
export function onUnbooked(d: WorldDraft, gone: (b: Booking) => boolean): void {
  const pl = player(d);
  const now = d.field('q');
  const mask = (list: readonly Booking[]): number => list.reduce((m, b) => m | bookingMask(now, b.start, b.quarters), 0);
  const keep = pl.bookings.filter((b) => !gone(b));
  freeQuarters(d, pl.id, mask(pl.bookings.filter(gone)));
  bookQuarters(d, pl.id, mask(keep));
  setPlayer(d, () => ({ bookings: keep }));
}

/** Decide, once, which jobs the studio keeps on a film you have just taken to direct (§7.5). */
function setStudioSay(d: WorldDraft, film: number): void {
  const f = d.films;
  const pl = player(d);
  const studio = f.get('studio', film);
  const tend = studioTendencies(d.field('seed'), d.studios, studio);
  const budget = f.get('budget', film);
  const prestige = d.people.get('prestige', pl.id);
  const honours = f.get('honours', film);
  let held = studioHolds({
    yours: paidYourself(honours) || (honours & FILM_FLAGS.finalCut) !== 0 || hasFinalCut(prestige, 0, false),
    studioOffer: pl.directing.some((x) => x.film === film),
    standing: standingOfPlayer(d),
    prestige,
    friction: evaluateDirectorFriction(pl.goodwill[studio] ?? 0, tend.riskAppetite, budget, prestige, d.people.get('craft', pl.id)),
    budget,
  });
  // A script you wrote stays yours.
  if (f.get('writer', film) === pl.id) held &= ~JOBS.writer;
  f.set('studioPicks', film, held);
}

/** Called when the player books a role (or a film to direct). Adds the booking and any live fork. */
export function onBooked(d: WorldDraft, castRow: number, film: number, directing: boolean, cause: number): void {
  const f = d.films;
  const q = d.field('q');
  const booking: Booking = {
    // A director holds the whole shoot; a part holds only its own quarters (a voice role, its voice sessions).
    film, castRow, start: f.get('start', film), quarters: directing ? f.get('quarters', film) : partQuarters(f, film), directing, momentsAsked: 0, prepAsked: false, events: [cause],
  };
  setPlayer(d, (p) => ({ bookings: [...p.bookings, booking] }));
  const me = player(d).id;
  bookQuarters(d, me, bookingMask(q, booking.start, booking.quarters));
  if (directing) {
    setStudioSay(d, film);
    return;
  }
  const billing = d.cast.get('billing', castRow);
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const fr = f.get('franchise', film);
  const pid = player(d).id;
  // You cannot hold out against yourself: a film you direct and act in skips the holdout (§14.9).
  // No studio to hold out against when the player owns the IP (no one else holds it).
  if (fr >= 0 && d.films.get('director', film) !== pid && d.franchises.get('lead', fr) === pid && d.franchises.get('indisp', fr) >= HOLDOUT_MIN_INDISPENSABILITY && !d.franchises.get('playerOwned', fr)) {
    pushItem(d, { kind: 'holdout', film, about: 'holdout', options: [new SignAsIs(castRow), new HoldOut(castRow)], defaultIndex: 0, deadline: q }, [cause]);
    return;
  }
  if (!paidYourself(f.get('honours', film)) && billing <= 1 && standingOfPlayer(d) >= 15 && (kind === 'tentpole' || kind === 'studio' || kind === 'sequel' || kind === 'prestige')) {
    pushItem(d, {
      kind: 'deal',
      film,
      about: 'points',
      options: [
        new TakeFee(castRow),
        new TakePoints(castRow),
        ...(sellsToys(d.base.seed, f.get('genre', film), fr) ? [new TakeMerchPoints(castRow)] : []),
        new DemandGrossPoints(castRow),
        new CounterFee(castRow),
        new TradeFeeForCreativeApproval(castRow),
      ],
      defaultIndex: 0,
      deadline: q,
    }, [cause]);
  }
}

function prepMatters(d: WorldDraft, film: number, castRow: number): boolean {
  const f = d.films;
  const genre = f.get('genre', film);
  return genre === 7 || genre === 9 || KINDS[f.get('kind', film)] === 'prestige' || (d.cast.get('billing', castRow) === 0 && f.get('chaos', film) > 0.55);
}

/** How likely each moment is on this set this quarter, from state (§12.3). */
function momentOdds(d: WorldDraft, film: number, row: number, m: Moment): number {
  const f = d.films;
  const p = d.people;
  const me = d.cast.get('person', row);
  const craft = p.get('craft', me);
  const dir = f.get('director', film);
  switch (m.key) {
    case 'scene': return clamp((62 - f.get('script', film)) / 40 + 0.2 * (1 - craft / 100), 0.03, 0.6);
    case 'note': return clamp(0.12 + (20 - (dir >= 0 ? affinity(d.edges, dir, me) : 0)) / 120, 0.03, 0.5);
    case 'discovery': return clamp(0.05 + p.get('gift', me) / 260, 0.05, 0.4);
    case 'costar': {
      const c0 = f.get('cast0', film);
      for (let k = 0; k < f.get('castN', film); k++) {
        const o = d.cast.get('person', c0 + k);
        if (o >= 0 && o !== me && d.cast.get('billing', c0 + k) <= 1 && p.get('craft', o) < 45) return 0.35;
      }
      return 0;
    }
    case 'stunt': return f.get('genre', film) === 2 ? 0.5 : 0;
    case 'pages': return f.get('chaos', film) > 0.5 ? f.get('chaos', film) * 0.5 : 0;
    default: return 0;
  }
}

/** Update the flags of one job on a film. Directing it and acting in it are separate jobs. */
function setJob(d: WorldDraft, film: number, directing: boolean, change: (x: Booking) => Partial<Booking>): void {
  setPlayer(d, (p) => ({ bookings: p.bookings.map((x) => (x.film === film && x.directing === directing ? { ...x, ...change(x) } : x)) }));
}

/** Set your preparation on every part you hold in a film: you prepare for the shoot once. */
function setPrep(d: WorldDraft, film: number, value: number): void {
  const me = player(d).id;
  const c0 = d.films.get('cast0', film);
  for (let row = c0; row < c0 + d.films.get('castN', film); row++) if (d.cast.get('person', row) === me) d.cast.set('prep', row, value);
}

/** The beats system: at a booking's first quarter, prep; during the shoot, whatever happens on set. */
export function beats(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const pid = player(d).id;
  if (pid < 0) return;
  const f = d.films;
  for (const b of player(d).bookings) {
    if (f.get('stage', b.film) === STAGE.dead) continue;
    if (b.directing) {
      if (q === b.start && f.get('shootStyle', b.film) === 0) {
        const styles: ShootStyleKey[] = ['heavy_coverage', 'long_takes', 'many_takes', 'improvisation', 'lean_and_fast'];
        const options = styles.map((s) => new SelectShootStyle(b.film, s));
        pushItem(d, { kind: 'shoot_style', film: b.film, about: 'shoot_style', options, defaultIndex: 4, deadline: q }, b.events);
      }
      // Notes come from whoever pays. A film you paid for has nobody to send them (part-07 §7.10).
      if (!paidYourself(f.get('honours', b.film)) && q >= b.start && q < b.start + b.quarters && b.momentsAsked === 0) {
        const studio = f.get('studio', b.film);
        const tend = studioTendencies(seed, d.studios, studio);
        const rawTrust = player(d).goodwill[studio] ?? 0;
        const frict = evaluateDirectorFriction(
          rawTrust,
          tend.riskAppetite,
          f.get('budget', b.film),
          d.people.get('prestige', pid),
          d.people.get('craft', pid),
        );
        const rNote = stream(seed, Purpose.notes, b.film, q);
        if (rNote.chance(tend.noteFrequency * frict.noteMultiplier * (1 + rNote.gauss(0, 0.05)))) {
          const noteKeys: ScriptNoteKey[] = ['clarity', 'ambiguity', 'whole_film'];
          const options = noteKeys.map((k) => new ChooseScriptNote(b.film, k));
          pushItem(d, { kind: 'script_note', film: b.film, about: 'script_note', options, defaultIndex: 0, deadline: q }, b.events);
          setJob(d, b.film, true, (x) => ({ momentsAsked: x.momentsAsked + 1 }));
        }
      }
      if (f.get('stage', b.film) === STAGE.post && b.momentsAsked <= 1) {
        const holdsFinalCut = (f.get('honours', b.film) & FILM_FLAGS.finalCut) !== 0 || hasFinalCut(d.people.get('prestige', pid), 0, (f.get('honours', b.film) & FILM_FLAGS.selfFinanced) !== 0);
        const options = holdsFinalCut
          ? [new ChooseEditCut(b.film, 'lock_cut'), new ChooseEditCut(b.film, 'test_screen')]
          : [new ChooseEditCut(b.film, 'accept_studio'), new ChooseEditCut(b.film, 'contest_cut'), new ChooseEditCut(b.film, 'disown')];
        pushItem(d, { kind: 'edit_cut', film: b.film, about: 'edit_cut', options, defaultIndex: 0, deadline: q }, b.events);
        setJob(d, b.film, true, (x) => ({ momentsAsked: x.momentsAsked + 2 }));
      }
      continue;
    }
    // Several parts in one film are one shoot: only the biggest part asks (part-07 §7.10).
    const parts = player(d).bookings.filter((x) => x.film === b.film && !x.directing);
    if (b.castRow !== parts.reduce((a, x) => (d.cast.get('billing', x.castRow) < d.cast.get('billing', a.castRow) ? x : a)).castRow) continue;
    const momentsAsked = Math.max(...parts.map((x) => x.momentsAsked));
    const askedKeys = parts.flatMap((x) => x.momentKeys ?? []);
    if (q === b.start && !parts.some((x) => x.prepAsked)) {
      setJob(d, b.film, false, () => ({ prepAsked: true }));
      if (prepMatters(d, b.film, b.castRow)) {
        const options = PREP.map((o) => new ChoosePrep(b.castRow, o.key));
        pushItem(d, { kind: 'prep', film: b.film, about: 'prep', options, defaultIndex: PREP.findIndex((o) => o.key === DEFAULT_PREP), deadline: q }, b.events);
      } else {
        setPrep(d, b.film, PREP.find((o) => o.key === DEFAULT_PREP)?.prep ?? 55);
      }
    }
    if (q < b.start || q >= b.start + b.quarters) continue;
    if (momentsAsked <= 1 && !askedKeys.includes('creative_input')) {
      const hasScriptApproval = (d.cast.get('flags', b.castRow) & CAST_FLAGS.scriptApproval) !== 0;
      const highCraft = d.people.get('craft', pid) >= 60;
      if (hasScriptApproval || highCraft) {
        const rCreative = stream(seed, Purpose.creative, b.film, q);
        if (hasScriptApproval || rCreative.chance(0.35)) {
          const creativeOptions: CreativeApproach[] = ['character_arc', 'elevate_subtext', 'adlib_take'];
          const options = creativeOptions.map((a) => new ChooseCreativeInput(b.castRow, a));
          pushItem(d, { kind: 'moment', film: b.film, about: 'creative_input', options, defaultIndex: 0, deadline: q }, b.events);
          setJob(d, b.film, false, (x) => ({ momentsAsked: x.momentsAsked + 1, momentKeys: [...(x.momentKeys ?? []), 'creative_input'] }));
        }
      }
    }
    const r = stream(seed, Purpose.shoot, b.film, q);
    // Every moment is rolled (the stream stays in step), then the ones this shoot already had are dropped.
    const happened = MOMENTS.filter((m) => r.chance(momentOdds(d, b.film, b.castRow, m))).filter((m) => !askedKeys.includes(m.key)).slice(0, 2);
    for (const m of happened) {
      pushItem(d, { kind: 'moment', film: b.film, about: m.key, options: m.options.map((o) => new PlayMoment(b.castRow, m.key, o.key)), defaultIndex: 0, deadline: q }, b.events);
    }
    if (happened.length) setJob(d, b.film, false, (x) => ({ momentsAsked: x.momentsAsked + happened.length, momentKeys: [...(x.momentKeys ?? []), ...happened.map((m) => m.key)] }));
  }
}

// ---- the beat actions ---------------------------------------------------------------------

export class ChoosePrep extends WorldAction {
  readonly key = 'prep';
  readonly id: string;
  constructor(readonly castRow: number, readonly prep: string) {
    super();
    this.id = `prep:${castRow}:${prep}`;
  }
  describe(): ActionView {
    const o = PREP.find((x) => x.key === this.prep);
    return { id: this.id, group: 'prep', label: o?.label ?? this.prep, detail: o?.detail ?? '', cost: o?.extraQuarter ? 'a quarter after the shoot' : o && o.costar < 0 ? 'goodwill on set' : 'free' };
  }
  override blocked(w: World): string | null {
    if (!PREP.find((x) => x.key === this.prep)?.extraQuarter) return null;
    const film = w.cast.get('film', this.castRow);
    // The recovery quarter is a booking too: it cannot land on another job.
    return playerClash(w, w.films.get('start', film) + w.films.get('quarters', film), 1, film);
  }
  apply(d: WorldDraft): void {
    const o = PREP.find((x) => x.key === this.prep);
    if (!o) return;
    const i = d.cast.get('person', this.castRow);
    const film = d.cast.get('film', this.castRow);
    const f = d.films;
    const period = f.get('genre', film) === 7 || f.get('genre', film) === 9;
    setPrep(d, film, clamp(o.prep + (o.key === 'research' && period ? 15 : 0), 0, 100));
    if (o.transformation) d.cast.set('flags', this.castRow, d.cast.get('flags', this.castRow) | CAST_FLAGS.transformation);
    addStat(d, i, 'craft', o.craft);
    addStat(d, i, 'drive', o.drive);
    if (o.extraQuarter) {
      const off = f.get('start', film) + f.get('quarters', film) - d.field('q');
      if (off >= 0 && off < 16) bookQuarters(d, i, 1 << off);
    }
    if (o.costar) {
      const c0 = f.get('cast0', film);
      const year = yearOf(d.field('q'));
      for (let k = 0; k < f.get('castN', film); k++) {
        const other = d.cast.get('person', c0 + k);
        if (other >= 0 && other !== i) nudge(d.edges, other, i, o.costar, year);
      }
      const dir = f.get('director', film);
      if (dir >= 0) nudge(d.edges, dir, i, o.costar / 3, year);
    }
    noteOnBooking(d, film, d.emit('prep', [i], { film, choice: o.key }));
  }
}

export class PlayMoment extends WorldAction {
  readonly key = 'moment';
  readonly id: string;
  constructor(readonly castRow: number, readonly moment: string, readonly option: string) {
    super();
    this.id = `moment:${castRow}:${moment}:${option}`;
  }
  private def() {
    return MOMENTS.find((m) => m.key === this.moment)?.options.find((o) => o.key === this.option);
  }
  describe(): ActionView {
    const o = this.def();
    return { id: this.id, group: 'moment', label: o?.label ?? this.option, detail: o?.detail ?? '', cost: o && o.drive < 0 ? 'takes something out of you' : o && o.risk >= 6 ? 'a gamble' : 'free' };
  }
  apply(d: WorldDraft, r: Rng): void {
    const o = this.def();
    if (!o) return;
    const c = d.cast;
    const p = d.people;
    const i = c.get('person', this.castRow);
    const film = c.get('film', this.castRow);
    const year = yearOf(d.field('q'));
    let landed = true;
    if (o.craftCheck !== null) landed = p.get('craft', i) + r.gauss(0, 15) >= o.craftCheck;
    const swing = o.perf + o.risk * r.gauss();
    const delta = landed ? swing : -Math.abs(o.perf) - 2;
    c.set('mod', this.castRow, c.get('mod', this.castRow) + delta);
    if (o.script) changeScript(d, film, landed ? o.script : -o.script);
    const dir = d.films.get('director', film);
    if (dir >= 0 && o.director) nudge(d.edges, dir, i, landed ? o.director : -Math.abs(o.director), year);
    let costar = -1;
    if (o.costar) {
      const c0 = d.films.get('cast0', film);
      for (let k = 0; k < d.films.get('castN', film); k++) {
        const other = c.get('person', c0 + k);
        if (other >= 0 && other !== i && c.get('billing', c0 + k) <= 1) {
          costar = other;
          nudge(d.edges, other, i, o.costar, year);
          nudge(d.edges, i, other, o.costar / 2, year);
          if (o.costar >= 10) { const owe = ensure(d.edges, other, i, year); changeOwed(d.edges, owe, 1); }
          break;
        }
      }
    }
    addStat(d, i, 'drive', o.drive);
    // A publicist softens bad press (life/team.ts); only the rise in notoriety is softened.
    const press = o.notoriety > 0 ? o.notoriety * (1 - publicistShield(player(d).team)) : o.notoriety;
    addStat(d, i, 'notoriety', press);
    const actors = [i, ...(dir >= 0 ? [dir] : []), ...(costar >= 0 ? [costar] : [])];
    noteOnBooking(d, film, d.emit('moment', actors, { film, moment: this.moment, choice: this.option, landed, delta: Math.round(delta * 10) / 10, gamble: o.risk >= 5, director: dir, costar }));
  }
}

export class TakeFee extends WorldAction {
  readonly key = 'deal_fee';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `fee:${castRow}`; }
  describe(w: World): ActionView {
    return { id: this.id, group: 'deal', label: 'Take the money', detail: `The full fee, ${money(w.cast.get('fee', this.castRow))}, whatever the film does.`, cost: 'free' };
  }
  apply(d: WorldDraft): void {
    const film = d.cast.get('film', this.castRow);
    noteOnBooking(d, film, d.emit('deal', [player(d).id], { film, choice: 'fee', fee: d.cast.get('fee', this.castRow) }));
  }
}

export class TakePoints extends WorldAction {
  readonly key = 'deal_points';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `points:${castRow}`; }
  describe(w: World): ActionView {
    const fee = w.cast.get('fee', this.castRow);
    return {
      id: this.id,
      group: 'deal',
      label: 'Take net profit points',
      detail: `Half the fee (${money(fee / 2)}) and 6% Net Profit Points. Pays out if the film clears 2.2x budget (break-even).`,
      cost: 'a gamble',
    };
  }
  apply(d: WorldDraft): void {
    d.cast.set('fee', this.castRow, d.cast.get('fee', this.castRow) / 2);
    d.cast.set('points', this.castRow, 0.06);
    d.cast.set('flags', this.castRow, d.cast.get('flags', this.castRow) & ~CAST_FLAGS.grossPoints);
    const film = d.cast.get('film', this.castRow);
    noteOnBooking(d, film, d.emit('deal', [player(d).id], { film, choice: 'net_points', fee: d.cast.get('fee', this.castRow), points: 6.0, pointsKind: 'net_points' }));
  }
}

/**
 * Whether a studio expects to sell toys from a film (mogul-features step 4): a series, in a genre whose toy appeal in
 * this world is above the middle of all genres'. Only then is merchandising on the table, so the deal does not grow
 * everywhere.
 */
function sellsToys(seed: number, genre: number, franchise: number): boolean {
  if (franchise < 0) return false;
  const all = GENRES.map((_, g) => genreTrait(seed, 'merchAppeal', g)).sort((a, b) => a - b);
  return genreTrait(seed, 'merchAppeal', genre) > (all[Math.floor(all.length / 2)] ?? 0);
}

/** Half the fee for a share of the film's merchandise money (mogul-features step 4): the Franchise build's long bet. */
export class TakeMerchPoints extends WorldAction {
  readonly key = 'deal_merch';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `merch_points:${castRow}`; }
  describe(w: World): ActionView {
    const fee = w.cast.get('fee', this.castRow);
    const cut = Math.round(1000 * worldBooks(w.seed).merchCut) / 10;
    return {
      id: this.id,
      group: 'deal',
      label: 'Take merchandising points',
      detail: `Half the fee (${money(fee / 2)}) and ${cut}% of what the toys, games and lunchboxes earn. Small on a flop; large on a series people love.`,
      cost: 'a gamble',
    };
  }
  apply(d: WorldDraft): void {
    const cut = worldBooks(d.base.seed).merchCut;
    d.cast.set('fee', this.castRow, d.cast.get('fee', this.castRow) / 2);
    d.cast.set('points', this.castRow, cut);
    d.cast.set('flags', this.castRow, (d.cast.get('flags', this.castRow) & ~CAST_FLAGS.grossPoints) | CAST_FLAGS.merchPoints);
    const film = d.cast.get('film', this.castRow);
    noteOnBooking(d, film, d.emit('deal', [player(d).id], { film, choice: 'merch_points', fee: d.cast.get('fee', this.castRow), points: Math.round(1000 * cut) / 10, pointsKind: 'merch_points' }));
  }
}

export class DemandGrossPoints extends WorldAction {
  readonly key = 'deal_gross_points';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `gross_points:${castRow}`; }
  describe(w: World): ActionView {
    const fee = w.cast.get('fee', this.castRow);
    const cutFee = Math.round(fee * 0.65 * 1000) / 1000;
    return {
      id: this.id,
      group: 'deal',
      label: 'Demand first-dollar gross (revenue points)',
      detail: `Trade 35% salary (${money(cutFee)}) for 2%–5% of gross box office receipts from ticket one, bypassing studio overhead.`,
      cost: 'star leverage',
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const film = d.cast.get('film', this.castRow);
    const studio = d.films.get('studio', film);
    const pid = player(d).id;
    const initialFee = d.cast.get('fee', this.castRow);
    const budget = d.films.get('budget', film);
    const standing = standingOfPlayer(d);
    const agent = d.people.get('agent', pid);
    const reach = agent >= 0 ? d.people.get('heat', agent) : 0;
    const tend = studioTendencies(d.field('seed'), d.studios, studio);
    const lev = calculateNegotiationLeverage(standing, reach, tend.riskAppetite, 1.0, r.gauss(0, 0.08));
    const result = evaluateCounterOffer('demand_gross_points', initialFee, lev, budget, false, r);

    d.cast.set('fee', this.castRow, result.revisedTerms.fee);
    d.cast.set('points', this.castRow, result.revisedTerms.points);
    if (result.revisedTerms.pointsKind === 'first_dollar_gross') {
      d.cast.set('flags', this.castRow, d.cast.get('flags', this.castRow) | CAST_FLAGS.grossPoints);
    } else {
      d.cast.set('flags', this.castRow, d.cast.get('flags', this.castRow) & ~CAST_FLAGS.grossPoints);
    }
    if (result.goodwillDelta !== 0) {
      setPlayer(d, (p) => ({
        goodwill: { ...p.goodwill, [studio]: clamp((p.goodwill[studio] ?? 0) + result.goodwillDelta, -50, 50) },
      }));
    }
    noteOnBooking(d, film, d.emit('deal', [pid], {
      film,
      choice: result.revisedTerms.pointsKind === 'first_dollar_gross' ? 'gross_points' : 'net_points',
      fee: result.revisedTerms.fee,
      points: result.revisedTerms.points,
      pointsKind: result.revisedTerms.pointsKind,
      outcome: result.outcome,
    }));
  }
}

export class CounterFee extends WorldAction {
  readonly key = 'deal_counter';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `counter:${castRow}`; }
  describe(w: World): ActionView {
    const fee = w.cast.get('fee', this.castRow);
    const ask = Math.round(fee * 1.35 * 1000) / 1000;
    return {
      id: this.id,
      group: 'deal',
      label: 'Counter for higher fee',
      detail: `Push for ${money(ask)} (+35%). Your leverage determines whether the studio accepts, compromises, or balks.`,
      cost: 'leverage',
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const film = d.cast.get('film', this.castRow);
    const studio = d.films.get('studio', film);
    const pid = player(d).id;
    const initialFee = d.cast.get('fee', this.castRow);
    const budget = d.films.get('budget', film);
    const standing = standingOfPlayer(d);
    const agent = d.people.get('agent', pid);
    const reach = agent >= 0 ? d.people.get('heat', agent) : 0;
    const tend = studioTendencies(d.field('seed'), d.studios, studio);
    const lev = calculateNegotiationLeverage(standing, reach, tend.riskAppetite, 1.0, r.gauss(0, 0.08));
    const result = evaluateCounterOffer('push_fee', initialFee, lev, budget, false, r);

    d.cast.set('fee', this.castRow, result.revisedTerms.fee);
    if (result.goodwillDelta !== 0) {
      setPlayer(d, (p) => ({
        goodwill: { ...p.goodwill, [studio]: clamp((p.goodwill[studio] ?? 0) + result.goodwillDelta, -50, 50) },
      }));
    }
    noteOnBooking(d, film, d.emit('deal', [pid], { film, choice: 'counter_fee', fee: result.revisedTerms.fee, outcome: result.outcome }));
  }
}

export class TradeFeeForCreativeApproval extends WorldAction {
  readonly key = 'deal_creative';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `creative_clause:${castRow}`; }
  describe(w: World): ActionView {
    const fee = w.cast.get('fee', this.castRow);
    const cutFee = Math.round(fee * 0.75 * 1000) / 1000;
    return {
      id: this.id,
      group: 'deal',
      label: 'Trade fee for script approval',
      detail: `Accept ${money(cutFee)} (-25%) in exchange for contractual script approval and on-set creative authority.`,
      cost: 'a pay cut',
    };
  }
  apply(d: WorldDraft): void {
    const film = d.cast.get('film', this.castRow);
    const studio = d.films.get('studio', film);
    const initialFee = d.cast.get('fee', this.castRow);
    const newFee = Math.round(initialFee * 0.75 * 1000) / 1000;
    d.cast.set('fee', this.castRow, newFee);
    d.cast.set('flags', this.castRow, d.cast.get('flags', this.castRow) | CAST_FLAGS.scriptApproval); // §15.8
    setPlayer(d, (p) => ({
      goodwill: { ...p.goodwill, [studio]: clamp((p.goodwill[studio] ?? 0) + 3, -50, 50) },
    }));
    noteOnBooking(d, film, d.emit('deal', [player(d).id], { film, choice: 'script_approval', fee: newFee }));
  }
}

export type CreativeApproach = 'character_arc' | 'elevate_subtext' | 'adlib_take';

export class ChooseCreativeInput extends WorldAction {
  readonly key = 'creative_input';
  readonly id: string;
  constructor(readonly castRow: number, readonly approach: CreativeApproach) {
    super();
    this.id = `creative:${castRow}:${approach}`;
  }
  describe(): ActionView {
    switch (this.approach) {
      case 'character_arc':
        return {
          id: this.id,
          group: 'creative',
          label: 'Reshape character arc',
          detail: 'Adjust emotional beats to fit your range (+notices, +performance fit, slight script compromise).',
          cost: 'script unity',
        };
      case 'elevate_subtext':
        return {
          id: this.id,
          group: 'creative',
          label: 'Elevate thematic subtext',
          detail: 'Inject moral ambiguity and nuanced undertones (+critic praise, slightly less populist).',
          cost: 'commercial appeal',
        };
      case 'adlib_take':
        return {
          id: this.id,
          group: 'creative',
          label: 'Go unscripted (ad-lib)',
          detail: 'Break script during a pivotal scene. High craft can deliver a transcendent take; failure causes friction.',
          cost: 'a gamble',
        };
    }
  }
  apply(d: WorldDraft, r: Rng): void {
    const c = d.cast;
    const p = d.people;
    const pid = player(d).id;
    const film = c.get('film', this.castRow);
    const dir = d.films.get('director', film);
    const year = yearOf(d.field('q'));

    let landed = true;
    let delta = 0;

    switch (this.approach) {
      case 'character_arc': {
        delta = Math.round((4.0 + r.uniform(0, 3.5)) * 10) / 10;
        c.set('mod', this.castRow, c.get('mod', this.castRow) + delta);
        changeScript(d, film, -2);
        break;
      }
      case 'elevate_subtext': {
        delta = Math.round((3.0 + r.uniform(0, 3.0)) * 10) / 10;
        changeScript(d, film, delta);
        break;
      }
      case 'adlib_take': {
        const craft = p.get('craft', pid);
        const gift = p.get('gift', pid);
        landed = (craft + gift) / 2 + r.gauss(0, 12) >= 60;
        if (landed) {
          c.set('flags', this.castRow, c.get('flags', this.castRow) | CAST_FLAGS.transcendent); // §12.3
          delta = Math.round((7.0 + r.uniform(0, 4.0)) * 10) / 10;
          c.set('mod', this.castRow, c.get('mod', this.castRow) + delta);
          addStat(d, pid, 'heat', 4);
          if (dir >= 0) nudge(d.edges, dir, pid, 6, year);
        } else {
          delta = -3.5;
          c.set('mod', this.castRow, c.get('mod', this.castRow) + delta);
          if (dir >= 0) nudge(d.edges, dir, pid, -4, year);
        }
        break;
      }
    }
    addStat(d, pid, 'drive', 2);
    const actors = [pid, ...(dir >= 0 ? [dir] : [])];
    noteOnBooking(d, film, d.emit('creative_input', actors, { film, approach: this.approach, landed, delta }));
  }
}

export class SignAsIs extends WorldAction {
  readonly key = 'sign';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `sign:${castRow}`; }
  describe(w: World): ActionView {
    return { id: this.id, group: 'deal', label: 'Sign on their terms', detail: `${money(w.cast.get('fee', this.castRow))}. They’ll remember you were easy to work with.`, cost: 'free' };
  }
  apply(d: WorldDraft): void {
    const film = d.cast.get('film', this.castRow);
    const studio = d.films.get('studio', film);
    setPlayer(d, (p) => ({ goodwill: { ...p.goodwill, [studio]: clamp((p.goodwill[studio] ?? 0) + 4, -50, 50) } }));
    noteOnBooking(d, film, d.emit('holdout', [player(d).id], { film, held: false, result: 'signed' }));
  }
}

export class HoldOut extends WorldAction {
  readonly key = 'holdout';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `holdout:${castRow}`; }
  describe(): ActionView {
    return { id: this.id, group: 'deal', label: 'Hold out for more', detail: `Ask for ${HOLDOUT_RAISE}× the fee. They might pay. They might recast you.`, cost: 'their goodwill' };
  }
  apply(d: WorldDraft, r: Rng): void {
    const c = d.cast;
    const f = d.films;
    const film = c.get('film', this.castRow);
    const studio = f.get('studio', film);
    const fr = f.get('franchise', film);
    const pid = player(d).id;
    const goodwill = player(d).goodwill[studio] ?? 0;
    const result = holdout(d.franchises.get('indisp', fr), goodwill, r.float());
    setPlayer(d, (p) => ({ goodwill: { ...p.goodwill, [studio]: clamp(goodwill - (result === 'paid' ? 8 : 14), -50, 50) } }));
    let took = -1;
    if (result === 'paid') {
      // A negotiation on top of your ask. The extra is a cost to the film, so it comes out of its margin (§9.5).
      const more = c.get('fee', this.castRow) * (HOLDOUT_RAISE - 1);
      c.set('fee', this.castRow, c.get('fee', this.castRow) + more);
      payOffScreen(d, film, more);
    } else if (result === 'recast') {
      took = standIn(d, this.castRow, c.get('alt', this.castRow));
      // The ask leaves with you: whoever replaces you gets the usual fee.
      const ask = leadAsk(d, this.castRow, pid, pid);
      if (ask !== 1) {
        const less = c.get('fee', this.castRow) * (1 / ask - 1);
        c.set('fee', this.castRow, c.get('fee', this.castRow) + less);
        payOffScreen(d, film, less);
      }
      const mask = maskFor(d, f.get('start', film), f.get('quarters', film));
      onUnbooked(d, (b) => b.castRow === this.castRow);
      c.set('person', this.castRow, took);
      if (took >= 0) bookQuarters(d, took, mask);
      setSeriesLead(d, fr, took, 10);
    }
    const ev = d.emit('holdout', [pid, ...(took >= 0 ? [took] : [])], { film, held: true, result, fee: c.get('fee', this.castRow), tookIt: took });
    if (result !== 'recast') noteOnBooking(d, film, ev);
  }
}

function maskFor(d: WorldDraft, start: number, quarters: number): number {
  const q = d.field('q');
  let m = 0;
  for (let k = 0; k < quarters; k++) {
    const off = start + k - q;
    if (off >= 0 && off < 16) m |= 1 << off;
  }
  return m;
}

export class SelectShootStyle extends WorldAction {
  readonly key = 'shoot_style';
  readonly id: string;
  constructor(readonly film: number, readonly style: ShootStyleKey) {
    super();
    this.id = `style:${film}:${style}`;
  }
  describe(): ActionView {
    const s = SHOOT_STYLES[this.style];
    return {
      id: this.id,
      group: 'directing',
      label: s?.label ?? this.style,
      detail: s?.detail ?? '',
      cost: s && s.overageTilt > 0 ? 'budget overage risk' : 'free',
    };
  }
  apply(d: WorldDraft): void {
    const f = d.films;
    const s = SHOOT_STYLES[this.style];
    if (!s) return;
    const keys = ['heavy_coverage', 'long_takes', 'many_takes', 'improvisation', 'lean_and_fast'] as const;
    const styleIdx = keys.indexOf(this.style) + 1;
    // A film has one way of shooting. Choosing again replaces the earlier choice: its tilt on the
    // set's chaos comes off before the new one goes on, so asking for the same style twice (or
    // switching back and forth) never stacks its effect.
    const prev = keys[f.get('shootStyle', this.film) - 1];
    const base = f.get('chaos', this.film) - (prev ? SHOOT_STYLES[prev].chaosTilt : 0);
    f.set('shootStyle', this.film, styleIdx);
    f.set('chaos', this.film, clamp(base + s.chaosTilt, 0.05, 0.95));
    d.emit('shoot_style', [player(d).id], { film: this.film, style: this.style });
  }
}

export class ChooseScriptNote extends WorldAction {
  readonly key = 'script_note';
  readonly id: string;
  constructor(readonly film: number, readonly choice: ScriptNoteKey) {
    super();
    this.id = `note:${film}:${choice}`;
  }
  describe(): ActionView {
    const opt = SCRIPT_NOTE_OPTIONS[this.choice];
    return {
      id: this.id,
      group: 'notes',
      label: opt?.label ?? this.choice,
      detail: opt?.detail ?? '',
      cost: opt && opt.goodwillDelta < 0 ? 'studio goodwill' : 'free',
    };
  }
  apply(d: WorldDraft): void {
    const f = d.films;
    const pid = player(d).id;
    const res = resolveScriptNote(this.choice, f.get('momentum', this.film));
    const moved = changeScript(d, this.film, res.option.scriptDelta);
    setMomentum(d, this.film, res.newMomentum);
    if (res.prestigeDelta !== 0 && pid >= 0) {
      addStat(d, pid, 'prestige', res.prestigeDelta);
    }
    const studio = f.get('studio', this.film);
    if (studio >= 0 && res.goodwillDelta !== 0) {
      setPlayer(d, (pl) => ({ goodwill: { ...pl.goodwill, [studio]: clamp((pl.goodwill[studio] ?? 0) + res.goodwillDelta, -50, 50) } }));
    }
    d.emit('script_note', [pid], {
      film: this.film,
      choice: this.choice,
      goodwillDelta: res.goodwillDelta,
      scriptDelta: Math.round(moved * 10) / 10,
    });
  }
}

export type EditCutChoice = 'lock_cut' | 'test_screen' | 'accept_studio' | 'contest_cut' | 'disown';

export class ChooseEditCut extends WorldAction {
  readonly key = 'edit_cut';
  readonly id: string;
  constructor(readonly film: number, readonly choice: EditCutChoice) {
    super();
    this.id = `edit:${film}:${choice}`;
  }
  describe(): ActionView {
    switch (this.choice) {
      case 'lock_cut':
        return { id: this.id, group: 'edit', label: "Lock Director's Cut", detail: "Final cut is yours. Your vision goes straight to theaters.", cost: 'free' };
      case 'test_screen':
        return { id: this.id, group: 'edit', label: "Test Screen the Film", detail: "Preview for a test audience to check emotional resonance.", cost: 'free' };
      case 'accept_studio':
        return { id: this.id, group: 'edit', label: "Accept Studio's Commercial Cut", detail: "Yield to the studio's editorial team. Protects goodwill.", cost: 'creative integrity' };
      case 'contest_cut':
        return { id: this.id, group: 'edit', label: "Fight for Your Cut", detail: "Demand a test screening. Strains studio relations, but defends your vision.", cost: 'studio goodwill' };
      case 'disown':
        return { id: this.id, group: 'edit', label: "Disown the Film (Alan Smithee)", detail: "Take your name off the credits. Shields prestige, forfeiting fee and studio trust.", cost: 'fee and studio trust' };
    }
  }
  apply(d: WorldDraft, r: Rng): void {
    const f = d.films;
    const p = d.people;
    const pid = player(d).id;
    const studio = f.get('studio', this.film);
    const hasCut = this.choice === 'lock_cut' || this.choice === 'test_screen';
    const contested = this.choice === 'contest_cut';
    const disowned = this.choice === 'disown';

    let testScore = 52.0;
    if (disowned) {
      f.set('honours', this.film, f.get('honours', this.film) | FILM_FLAGS.disowned);
      if (studio >= 0) {
        setPlayer(d, (pl) => ({ goodwill: { ...pl.goodwill, [studio]: clamp((pl.goodwill[studio] ?? 0) - 15, -50, 50) } }));
      }
    } else {
      if (this.choice === 'accept_studio') {
        f.set('honours', this.film, f.get('honours', this.film) | FILM_FLAGS.commercialCut);
      } else if (hasCut) {
        f.set('honours', this.film, f.get('honours', this.film) | FILM_FLAGS.finalCut);
      }
      const outcome = resolveEdit(p.get('craft', pid), p.get('craft', pid), 50, hasCut, contested, true, r);
      testScore = outcome.testScore;
      if (contested && studio >= 0) {
        setPlayer(d, (pl) => ({ goodwill: { ...pl.goodwill, [studio]: clamp((pl.goodwill[studio] ?? 0) - 5, -50, 50) } }));
      }
    }

    d.emit('edit_cut', [pid], {
      film: this.film,
      choice: this.choice,
      testScore,
      disowned,
    });
  }
}
