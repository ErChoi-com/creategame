/**
 * design/open-calendar-redesign.md §3.3 — a booking holds its quarters, and its beats are pending
 * decisions with a default: the deal (only when a live fork exists, part-06 §6.5), the holdout
 * (money against the studio's goodwill, §11.5), prep (only when the role makes it matter, part-04
 * §4.6), and the moments on set (part-05 §5.12; fewer as you gain experience, part-00 Rule 3).
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream, type Rng } from '../core/rng.ts';
import type { ActionView, GameEvent } from '../core/interfaces.ts';
import { KINDS, type FilmKind } from '../actor/ambition.ts';
import { DEFAULT_PREP, MOMENTS, PREP, type Moment } from '../actor/onset.ts';
import { standingScore } from '../actor/standing.ts';
import { HOLDOUT_MIN_INDISPENSABILITY, HOLDOUT_RAISE, holdout } from '../genre/franchise.ts';
import { ensure, nudge } from '../rolodex/edges.ts';
import { WorldAction, event, money } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { player, pushItem, pushNews, setPlayer } from './inbox.ts';
import { filmTitle, personName, studioName } from './names.ts';
import { STAGE, yearOf, type World } from './world.ts';
import type { Booking } from './player.ts';

const title = (d: { base: World } | World, film: number, films: { get(c: 'installment', i: number): number }): string =>
  filmTitle(('base' in d ? d.base : d).seed, film, films.get('installment', film));

function standingOfPlayer(d: WorldDraft): number {
  const p = d.people;
  const i = player(d).id;
  return standingScore({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
}

/** Called when the player books a role (or a film to direct). Adds the booking and any live fork. */
export function onBooked(d: WorldDraft, castRow: number, film: number, directing: boolean): void {
  const f = d.films;
  const q = d.field('q');
  const booking: Booking = {
    film, castRow, title: title(d, film, f), start: f.get('start', film), quarters: f.get('quarters', film), directing, momentsAsked: 0, prepAsked: false,
  };
  setPlayer(d, (p) => ({ bookings: [...p.bookings, booking] }));
  if (directing) return;
  const c = d.cast;
  const billing = c.get('billing', castRow);
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const fr = f.get('franchise', film);
  const pid = player(d).id;
  if (fr >= 0 && d.franchises.get('lead', fr) === pid && d.franchises.get('indisp', fr) >= HOLDOUT_MIN_INDISPENSABILITY) {
    pushItem(d, {
      kind: 'holdout', title: `They need you for ${booking.title}`,
      body: `You are hard to replace now. You could hold out for more money, and spend some of ${studioName(d.base.seed, f.get('studio', film))}'s goodwill doing it.`,
      options: [new SignAsIs(castRow), new HoldOut(castRow)], defaultIndex: 0, deadline: q, film,
    });
    return;
  }
  if (billing === 0 && standingOfPlayer(d) >= 45 && (kind === 'tentpole' || kind === 'studio' || kind === 'sequel')) {
    pushItem(d, {
      kind: 'deal', title: 'The deal',
      body: 'You have the weight to ask for points: a share of the profit, if there is one, for less money up front.',
      options: [new TakeFee(castRow), new TakePoints(castRow)], defaultIndex: 0, deadline: q, film,
    });
  }
}

function prepMatters(d: WorldDraft, film: number, castRow: number): boolean {
  const f = d.films;
  const genre = f.get('genre', film);
  const kind = KINDS[f.get('kind', film)];
  return genre === 7 || genre === 9 || kind === 'prestige' || (d.cast.get('billing', castRow) === 0 && f.get('chaos', film) > 0.55);
}

function momentsPlanned(d: WorldDraft): number {
  const credits = d.people.get('credits', player(d).id);
  return credits < 8 ? 2 : 1;
}

function pickMoment(d: WorldDraft, film: number, r: Rng, already: readonly string[]): Moment {
  const f = d.films;
  const ok = MOMENTS.filter((m) => !already.includes(m.key) && (m.when === 'always'
    || (m.when === 'action' && f.get('genre', film) === 2)
    || (m.when === 'costar' && f.get('castN', film) > 1)
    || (m.when === 'chaos' && f.get('chaos', film) > 0.6)));
  return r.pick(ok.length ? ok : MOMENTS);
}

/** The beats system: at a booking's first quarter, prep; during the shoot, the moments. */
export function beats(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const pid = player(d).id;
  if (pid < 0) return;
  const f = d.films;
  for (const b of player(d).bookings) {
    if (b.directing || f.get('stage', b.film) === STAGE.dead) continue;
    if (q === b.start && !b.prepAsked) {
      setPlayer(d, (p) => ({ bookings: p.bookings.map((x) => (x.film === b.film ? { ...x, prepAsked: true } : x)) }));
      if (prepMatters(d, b.film, b.castRow)) {
        const options = PREP.map((o) => new ChoosePrep(b.castRow, o.key));
        pushItem(d, {
          kind: 'prep', title: `Prep for ${b.title}`, body: 'This one rewards preparation. How do you get ready?',
          options, defaultIndex: PREP.findIndex((o) => o.key === DEFAULT_PREP), deadline: q, film: b.film,
        });
      } else {
        d.cast.set('prep', b.castRow, PREP.find((o) => o.key === DEFAULT_PREP)?.prep ?? 55);
      }
    }
    const planned = momentsPlanned(d);
    const shootQ = q - b.start;
    if (shootQ >= 0 && shootQ < b.quarters && b.momentsAsked < planned) {
      // Spread the moments over the shoot; a one-quarter shoot gets them all at once.
      const due = b.quarters === 1 ? planned : Math.min(planned, Math.ceil(((shootQ + 1) * planned) / b.quarters));
      const r = stream(seed, Purpose.shoot, b.film, q);
      const asked: string[] = [];
      for (let k = b.momentsAsked; k < due; k++) {
        const m = pickMoment(d, b.film, r, asked);
        asked.push(m.key);
        pushItem(d, {
          kind: 'moment', title: m.title, body: `${b.title}. ${m.body}`,
          options: m.options.map((o) => new PlayMoment(b.castRow, m.key, o.key)), defaultIndex: 0, deadline: q, film: b.film,
        });
      }
      if (due > b.momentsAsked) setPlayer(d, (p) => ({ bookings: p.bookings.map((x) => (x.film === b.film ? { ...x, momentsAsked: due } : x)) }));
    }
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
  apply(d: WorldDraft): GameEvent[] {
    const o = PREP.find((x) => x.key === this.prep);
    if (!o) return [];
    const p = d.people;
    const i = d.cast.get('person', this.castRow);
    const film = d.cast.get('film', this.castRow);
    const period = d.films.get('genre', film) === 7 || d.films.get('genre', film) === 9;
    d.cast.set('prep', this.castRow, clamp(o.prep + (o.key === 'research' && period ? 15 : 0), 0, 100));
    if (o.transformation) d.cast.set('flags', this.castRow, d.cast.get('flags', this.castRow) | 1);
    p.set('craft', i, clamp(p.get('craft', i) + o.craft, 0, 100));
    p.set('drive', i, clamp(p.get('drive', i) + o.drive, 0, 100));
    const f = d.films;
    if (o.extraQuarter) {
      const off = f.get('start', film) + f.get('quarters', film) - d.field('q');
      if (off >= 0 && off < 16) p.set('booked', i, p.get('booked', i) | (1 << off));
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
    return [];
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
  apply(d: WorldDraft, r: Rng): GameEvent[] {
    const o = this.def();
    if (!o) return [];
    const c = d.cast;
    const p = d.people;
    const i = c.get('person', this.castRow);
    const film = c.get('film', this.castRow);
    const year = yearOf(d.field('q'));
    let landed = true;
    if (o.craftCheck !== null) landed = p.get('craft', i) + r.gauss(0, 15) >= o.craftCheck;
    const swing = o.perf + o.risk * r.gauss();
    c.set('mod', this.castRow, c.get('mod', this.castRow) + (landed ? swing : -Math.abs(o.perf) - 2));
    if (o.script) d.films.set('script', film, clamp(d.films.get('script', film) + (landed ? o.script : -o.script), 0, 100));
    const dir = d.films.get('director', film);
    if (dir >= 0 && o.director) nudge(d.edges, dir, i, landed ? o.director : -Math.abs(o.director), year);
    if (o.costar) {
      const c0 = d.films.get('cast0', film);
      for (let k = 0; k < d.films.get('castN', film); k++) {
        const other = c.get('person', c0 + k);
        if (other >= 0 && other !== i && c.get('billing', c0 + k) <= 1) {
          nudge(d.edges, other, i, o.costar, year);
          nudge(d.edges, i, other, o.costar / 2, year);
          if (o.costar >= 10) { const owe = ensure(d.edges, other, i, year); d.edges.set('owed', owe, Math.min(3, d.edges.get('owed', owe) + 1)); }
          break;
        }
      }
    }
    p.set('drive', i, clamp(p.get('drive', i) + o.drive, 0, 100));
    p.set('notoriety', i, clamp(p.get('notoriety', i) + o.notoriety, 0, 100));
    const text = o.craftCheck !== null ? (landed ? 'It worked. They went with you.' : 'It didn’t land. They noticed.') : o.risk >= 5 ? (swing > o.perf ? 'Something happened on that take.' : 'You’re not sure it worked.') : 'Done.';
    return [event('moment', i, text)];
  }
}

export class TakeFee extends WorldAction {
  readonly key = 'deal_fee';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `fee:${castRow}`; }
  describe(w: World): ActionView {
    return { id: this.id, group: 'deal', label: 'Take the money', detail: `The full fee, ${money(w.cast.get('fee', this.castRow))}, whatever the film does.`, cost: 'free' };
  }
  apply(): GameEvent[] { return []; }
}

export class TakePoints extends WorldAction {
  readonly key = 'deal_points';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `points:${castRow}`; }
  describe(w: World): ActionView {
    const fee = w.cast.get('fee', this.castRow);
    return { id: this.id, group: 'deal', label: 'Take points', detail: `Half the fee (${money(fee / 2)}) and 6% of the profit. A hit pays far more. A flop pays half.`, cost: 'a gamble' };
  }
  apply(d: WorldDraft): GameEvent[] {
    d.cast.set('fee', this.castRow, d.cast.get('fee', this.castRow) / 2);
    d.cast.set('points', this.castRow, 0.06);
    return [];
  }
}

export class SignAsIs extends WorldAction {
  readonly key = 'sign';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `sign:${castRow}`; }
  describe(w: World): ActionView {
    return { id: this.id, group: 'deal', label: 'Sign on their terms', detail: `${money(w.cast.get('fee', this.castRow))}. They’ll remember you were easy to work with.`, cost: 'free' };
  }
  apply(d: WorldDraft): GameEvent[] {
    const studio = d.films.get('studio', d.cast.get('film', this.castRow));
    setPlayer(d, (p) => ({ goodwill: { ...p.goodwill, [studio]: clamp((p.goodwill[studio] ?? 0) + 4, -50, 50) } }));
    return [];
  }
}

export class HoldOut extends WorldAction {
  readonly key = 'holdout';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `holdout:${castRow}`; }
  describe(): ActionView {
    return { id: this.id, group: 'deal', label: 'Hold out for more', detail: `Ask for ${HOLDOUT_RAISE}× the fee. They might pay. They might recast you.`, cost: 'their goodwill' };
  }
  apply(d: WorldDraft, r: Rng): GameEvent[] {
    const c = d.cast;
    const film = c.get('film', this.castRow);
    const studio = d.films.get('studio', film);
    const fr = d.films.get('franchise', film);
    const pid = player(d).id;
    const goodwill = player(d).goodwill[studio] ?? 0;
    const result = holdout(d.franchises.get('indisp', fr), goodwill, r.float());
    setPlayer(d, (p) => ({ goodwill: { ...p.goodwill, [studio]: clamp(goodwill - (result === 'paid' ? 8 : 14), -50, 50) } }));
    const t = title(d, film, d.films);
    if (result === 'paid') {
      c.set('fee', this.castRow, c.get('fee', this.castRow) * HOLDOUT_RAISE);
      pushNews(d, { kind: 'work', text: `They paid. Your fee on ${t} went up.` });
    } else if (result === 'recast') {
      const alt = c.get('alt', this.castRow);
      const f = d.films;
      const mask = bookingMaskFor(d, { start: f.get('start', film), quarters: f.get('quarters', film) });
      setPlayer(d, (p) => ({ bookings: p.bookings.filter((b) => b.castRow !== this.castRow) }));
      d.people.set('booked', pid, d.people.get('booked', pid) & ~mask);
      c.set('person', this.castRow, alt);
      if (alt >= 0) d.people.set('booked', alt, d.people.get('booked', alt) | mask);
      d.franchises.set('lead', fr, alt);
      d.franchises.set('indisp', fr, 10);
      pushNews(d, { kind: 'work', text: `They called your bluff and recast you. ${alt >= 0 ? personName(d.base.seed, alt) : 'Someone else'} is in ${t} now.` });
    } else {
      pushNews(d, { kind: 'work', text: `They didn’t budge. You’re still in ${t}, at the original terms.` });
    }
    return [];
  }
}

function bookingMaskFor(d: WorldDraft, b: { start: number; quarters: number }): number {
  const q = d.field('q');
  let m = 0;
  for (let k = 0; k < b.quarters; k++) {
    const off = b.start + k - q;
    if (off >= 0 && off < 16) m |= 1 << off;
  }
  return m;
}
