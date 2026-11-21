/**
 * design/open-calendar-redesign.md §3.1 ("actions = you asking the world, once"), §11.2 (bottom
 * rungs), §11.3 (the agent), §8.3 (directing open from the start), part-06 §6.2 (favours) and
 * §6.6 (Disappear), part-11 §11.6 (cutting the floor), part-00 §0.4 (refocus once). Each action
 * appears only when it can do something (§2 goal 4, reveal by relevance).
 */
import { clamp } from '../core/util.ts';
import type { ActionView, Cost, GameEvent } from '../core/interfaces.ts';
import type { Rng } from '../core/rng.ts';
import { AMBITIONS, AMBITION_NAMES, normalise, type Ambition, type FilmKind } from '../actor/ambition.ts';
import { standingScore, type Standing } from '../actor/standing.ts';
import { topIndex } from '../actor/persona.ts';
import { chanceWords, pitchChance } from '../director/director.ts';
import { AGENCY_WORDS, agencyKind, signChance } from '../leverage/agents.ts';
import { CUT_FLOOR_AFFECTION_COST } from '../life/money.ts';
import { ensure, slotsOf, workedTogether } from '../rolodex/edges.ts';
import { STUDIO_KINDS } from '../studio/studios.ts';
import { WorldAction, costWords, event, money } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { player, pushItem, pushNews, setPlayer } from './inbox.ts';
import { newFilm } from './market.ts';
import { onBooked } from './beats.ts';
import { filmTitle, personName } from './names.ts';
import { bookingMask, FLAG, ROLE, yearOf, type PEOPLE, type World } from './world.ts';

type Col = keyof typeof PEOPLE;

function standing(p: { get(c: Col, i: number): number }, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

function freeNow(w: World, quarters = 1): boolean {
  const mask = (1 << quarters) - 1;
  return (w.people.get('booked', w.player.id) & mask) === 0;
}

function book(d: WorldDraft, quarters: number): void {
  const i = player(d).id;
  d.people.set('booked', i, d.people.get('booked', i) | ((1 << quarters) - 1));
}

/** Meet someone: a new edge with a random working person of the given role. */
function meet(d: WorldDraft, r: Rng, role: number, warmth: number, young: boolean): number {
  const p = d.people;
  const year = yearOf(d.field('q'));
  for (let k = 0; k < 40; k++) {
    const i = r.int(0, p.size - 1);
    if (!(p.get('role', i) & role) || (p.get('flags', i) & (FLAG.alive | FLAG.retired)) !== FLAG.alive || i === player(d).id) continue;
    if (young && year - p.get('cohort', i) > 6) continue;
    workedTogether(d.edges, player(d).id, i, warmth, year);
    return i;
  }
  return -1;
}

// ---- small work (§11.2) ---------------------------------------------------------------------

interface SmallWorkDef {
  readonly label: string;
  readonly detail: string;
  readonly quarters: number;
  readonly pay: number;
  readonly recognition: number;
  readonly craft: number;
  readonly prestige: number;
  readonly affection: number;
  readonly meet: number;
  readonly young: boolean;
}

export const SMALL_WORK: Record<string, SmallWorkDef> = {
  background: { label: 'Background work', detail: 'A day on a real set, in the back of the shot. You meet people.', quarters: 1, pay: 0.004, recognition: 2, craft: 0.5, prestige: 0, affection: 0, meet: ROLE.actor, young: false },
  commercial: { label: 'A commercial', detail: 'Good money for a day. Nobody serious will see it, or will admit to it.', quarters: 1, pay: 0.03, recognition: 1.5, craft: 0, prestige: -0.5, affection: 1, meet: ROLE.director, young: false },
  theatre: { label: 'A theatre run', detail: 'Two quarters on stage. It pays almost nothing and it makes you better.', quarters: 2, pay: 0.012, recognition: 2.5, craft: 3, prestige: 1.5, affection: 0, meet: ROLE.director, young: false },
  student: { label: 'A student film', detail: 'Unpaid. The director might be somebody one day.', quarters: 1, pay: 0, recognition: 3, craft: 1, prestige: 0.5, affection: 0, meet: ROLE.director, young: true },
};

export class SmallWork extends WorldAction {
  readonly key = 'small_work';
  readonly id: string;
  constructor(readonly kind: keyof typeof SMALL_WORK) { super(); this.id = `small:${kind}`; }
  private def(): SmallWorkDef { return SMALL_WORK[this.kind] as SmallWorkDef; }
  override cost(): Cost { return { quarters: this.def().quarters, money: -this.def().pay }; }
  override blocked(w: World): string | null { return freeNow(w, this.def().quarters) ? null : 'You’re booked.'; }
  describe(): ActionView {
    const s = this.def();
    return { id: this.id, group: 'small work', label: s.label, detail: s.detail, cost: costWords(this.cost()) };
  }
  apply(d: WorldDraft, r: Rng): GameEvent[] {
    const s = this.def();
    const i = player(d).id;
    const p = d.people;
    book(d, s.quarters);
    p.set('yIncome', i, p.get('yIncome', i) + s.pay);
    p.set('recognition', i, clamp(p.get('recognition', i) + s.recognition, 0, 100));
    p.set('craft', i, clamp(p.get('craft', i) + s.craft, 0, 100));
    p.set('prestige', i, clamp(p.get('prestige', i) + s.prestige, 0, 100));
    p.set('affection', i, clamp(p.get('affection', i) + s.affection, 0, 100));
    const who = meet(d, r, s.meet, 8 + r.uniform(0, 8), s.young);
    const text = `${s.label}, done.${who >= 0 ? ` You got to know ${personName(d.base.seed, who)}.` : ''}`;
    pushNews(d, { kind: 'work', text });
    return [event('small_work', i, text)];
  }
}

export class MakeShort extends WorldAction {
  readonly key = 'short';
  readonly id = 'short';
  override cost(): Cost { return { quarters: 1, money: 0.02 }; }
  override blocked(w: World): string | null {
    if (!freeNow(w)) return 'You’re booked.';
    return w.people.get('cash', w.player.id) < 0.02 ? 'You can’t afford it.' : null;
  }
  describe(): ActionView {
    return { id: this.id, group: 'small work', label: 'Make your own short', detail: 'Write it, shoot it, star in it. If it’s good, it might play a festival.', cost: costWords(this.cost()) };
  }
  apply(d: WorldDraft, r: Rng): GameEvent[] {
    const i = player(d).id;
    const p = d.people;
    book(d, 1);
    p.set('cash', i, p.get('cash', i) - 0.02);
    const quality = (p.get('craft', i) + p.get('gift', i)) / 2 + r.gauss(0, 15);
    const festival = quality >= 62;
    p.set('recognition', i, clamp(p.get('recognition', i) + (festival ? 9 : 2), 0, 100));
    if (festival) {
      p.set('prestige', i, clamp(p.get('prestige', i) + 3, 0, 100));
      p.set('honours', i, p.get('honours', i) + 1);
      p.set('yHonours', i, p.get('yHonours', i) + 1);
      meet(d, r, ROLE.director | ROLE.agent, 15, false);
    }
    const text = festival ? 'Your short played a festival. People asked who you were.' : 'You made a short. It’s fine. Your friends liked it.';
    pushNews(d, { kind: 'work', text });
    return [event('short', i, text)];
  }
}

// ---- agents (§11.3) ---------------------------------------------------------------------------

export class SeekAgent extends WorldAction {
  readonly key = 'seek_agent';
  readonly id = 'seek_agent';
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null { return freeNow(w) ? null : 'You’re booked.'; }
  describe(w: World): ActionView {
    const p = w.people;
    const visible = 0.6 * p.get('recognition', w.player.id) + p.get('heat', w.player.id);
    return { id: this.id, group: 'agent', label: 'Find an agent', detail: `A quarter of meetings. Agents want to see work first: ${chanceWords(signChance('boutique', visible))}.`, cost: costWords(this.cost()) };
  }
  apply(d: WorldDraft, r: Rng): GameEvent[] {
    const p = d.people;
    const i = player(d).id;
    book(d, 1);
    const visible = 0.6 * p.get('recognition', i) + p.get('heat', i);
    const options: WorldAction[] = [];
    for (let k = 0; k < 60 && options.length < 2; k++) {
      const a = r.int(0, p.size - 1);
      if (!(p.get('role', a) & ROLE.agent) || (p.get('flags', a) & FLAG.alive) === 0) continue;
      const kind = agencyKind(standingScore(standing(p, a)));
      if (options.some((o) => o instanceof SignAgent && agencyKind(standingScore(standing(p, o.agent))) === kind)) continue;
      if (r.chance(signChance(kind, visible) + 0.15)) options.push(new SignAgent(a));
    }
    if (!options.length) {
      pushNews(d, { kind: 'agent', text: 'A quarter of meetings. Everyone was polite. Nobody signed you. Do some work people can see.' });
      return [];
    }
    options.push(new NoAgent());
    pushItem(d, { kind: 'agent', title: 'An agent will take you on', body: 'It costs a cut of everything you earn.', options, defaultIndex: options.length - 1, deadline: d.field('q') });
    return [];
  }
}

export class SignAgent extends WorldAction {
  readonly key = 'sign_agent';
  readonly id: string;
  constructor(readonly agent: number) { super(); this.id = `agent:${agent}`; }
  describe(w: World): ActionView {
    const kind = agencyKind(standingScore(standing(w.people, this.agent)));
    return { id: this.id, group: 'agent', label: `Sign with ${personName(w.seed, this.agent)}`, detail: `${AGENCY_WORDS[kind]}.`, cost: kind === 'big' ? '15% of everything' : '10% of everything' };
  }
  apply(d: WorldDraft): GameEvent[] {
    const i = player(d).id;
    d.people.set('agent', i, this.agent);
    ensure(d.edges, i, this.agent, yearOf(d.field('q')));
    pushNews(d, { kind: 'agent', text: `You signed with ${personName(d.base.seed, this.agent)}.` });
    return [];
  }
}

export class NoAgent extends WorldAction {
  readonly key = 'no_agent';
  readonly id = 'no_agent';
  describe(): ActionView { return { id: this.id, group: 'agent', label: 'Not yet', detail: 'Keep your whole fee, and find your own way into rooms.', cost: 'free' }; }
  apply(): GameEvent[] { return []; }
}

export class DropAgent extends WorldAction {
  readonly key = 'drop_agent';
  readonly id = 'drop_agent';
  describe(w: World): ActionView {
    return { id: this.id, group: 'agent', label: `Leave ${personName(w.seed, w.people.get('agent', w.player.id))}`, detail: 'Keep their cut. Lose their reach.', cost: 'free' };
  }
  apply(d: WorldDraft): GameEvent[] {
    d.people.set('agent', player(d).id, -1);
    return [];
  }
}

// ---- awards (§4.11) -----------------------------------------------------------------------------

export class Campaign extends WorldAction {
  readonly key = 'campaign';
  readonly id: string;
  constructor(readonly row: number, readonly spend: number, readonly fraud: boolean) { super(); this.id = `campaign:${row}:${spend}:${fraud ? 1 : 0}`; }
  override cost(): Cost { return { quarters: 0, money: this.spend }; }
  override blocked(w: World): string | null { return this.spend > 0 && w.people.get('cash', w.player.id) < this.spend ? 'You can’t afford it.' : null; }
  describe(): ActionView {
    if (this.fraud) return { id: this.id, group: 'awards', label: 'Campaign it as supporting', detail: 'A weaker field, so better odds. If the press calls it out, it becomes the story.', cost: money(this.spend) };
    if (this.spend === 0) return { id: this.id, group: 'awards', label: 'Let the work speak', detail: 'No campaign. Some voters respect that. Most don’t notice.', cost: 'free' };
    return { id: this.id, group: 'awards', label: this.spend >= 1 ? 'Campaign hard' : 'Campaign quietly', detail: this.spend >= 1 ? 'Lunches, screenings, a publicist. It moves votes.' : 'A few screenings and the right dinners.', cost: money(this.spend) };
  }
  apply(d: WorldDraft, r: Rng): GameEvent[] {
    setPlayer(d, () => ({ campaign: { row: this.row, spend: this.spend, fraud: this.fraud } }));
    if (this.fraud && r.chance(0.35)) {
      const i = player(d).id;
      d.people.set('notoriety', i, clamp(d.people.get('notoriety', i) + 6, 0, 100));
      pushNews(d, { kind: 'awards', text: 'The trades called out your category play. It’s a story now.' });
    }
    return [];
  }
}

// ---- directing (§8.3: open from the start, a long shot for a newcomer) ---------------------------

export class PitchFilm extends WorldAction {
  readonly key = 'pitch';
  readonly id: string;
  constructor(readonly scale: 'small' | 'studio') { super(); this.id = `pitch:${scale}`; }
  private budget(): number { return this.scale === 'small' ? 2 : 25; }
  private chance(p: { get(c: Col, i: number): number }, e: Parameters<typeof slotsOf>[0], i: number): number {
    const n = p.get('dirCredits', i);
    let rel = 0;
    for (const row of slotsOf(e, i)) rel += Math.max(0, e.get('aff', row)) * 0.05;
    return pitchChance(standingScore(standing(p, i)), n, n ? p.get('dirCriticSum', i) / n : 0, Math.min(rel, 20), this.budget());
  }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null { return freeNow(w) ? null : 'You’re booked.'; }
  describe(w: World): ActionView {
    return {
      id: this.id, group: 'directing', label: this.scale === 'small' ? 'Pitch a small film to direct' : 'Pitch a studio film to direct',
      detail: `A quarter of meetings for a ${this.scale === 'small' ? '$2M' : '$25M'} film of your own. Financing is ${chanceWords(this.chance(w.people, w.edges, w.player.id))}.`, cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): GameEvent[] {
    const chance = this.chance(d.people, d.edges, player(d).id);
    const d2 = d;
    book(d2, 1);
    if (!r.chance(chance)) {
      pushNews(d2, { kind: 'work', text: 'You pitched it all quarter. Nobody bit.' });
      return [];
    }
    const p = d2.people;
    const i = player(d2).id;
    const kindKey = this.scale === 'small' ? 'indie' : 'mid';
    const studios: number[] = [];
    for (let s = 0; s < d2.studios.size; s++) if (STUDIO_KINDS[d2.studios.get('kind', s)]?.key === kindKey) studios.push(s);
    const studio = studios.length ? r.pick(studios) : 0;
    const genre = topIndex(Array.from({ length: 10 }, (_, k) => p.get(`g${k}` as Col, i)));
    const kind: FilmKind = this.scale === 'small' ? 'indie' : 'studio';
    const film = newFilm(d2, r, studio, kind, genre, this.budget() * r.uniform(0.7, 1.4));
    d2.films.set('director', film, i);
    p.set('role', i, p.get('role', i) | ROLE.director);
    p.set('booked', i, p.get('booked', i) | bookingMask(d2.field('q'), d2.films.get('start', film), d2.films.get('quarters', film)));
    onBooked(d2, -1, film, true);
    pushNews(d2, { kind: 'work', text: `Someone said yes. You’re directing ${filmTitle(d2.base.seed, film, 0)}.` });
    return [];
  }
}

// ---- favours (part-06 §6.2) ---------------------------------------------------------------------

export class CallInFavour extends WorldAction {
  readonly key = 'favour';
  readonly id: string;
  constructor(readonly from: number) { super(); this.id = `favour:${from}`; }
  describe(w: World): ActionView {
    return { id: this.id, group: 'people', label: `Call in a favour from ${personName(w.seed, this.from)}`, detail: 'They owe you. Ask them to put you in their next film.', cost: 'the favour' };
  }
  apply(d: WorldDraft, r: Rng): GameEvent[] {
    const i = player(d).id;
    const row = ensure(d.edges, this.from, i, yearOf(d.field('q')));
    d.edges.set('owed', row, d.edges.get('owed', row) - 1);
    const p = d.people;
    const studios = d.studios.size;
    const film = newFilm(d, r, r.int(0, Math.max(0, studios - 1)), r.chance(0.5) ? 'indie' : 'prestige', topIndex(Array.from({ length: 10 }, (_, k) => p.get(`g${k}` as Col, this.from))), Math.exp(r.uniform(Math.log(1), Math.log(15))));
    d.films.set('director', film, this.from);
    p.set('booked', this.from, p.get('booked', this.from) | bookingMask(d.field('q'), d.films.get('start', film), d.films.get('quarters', film)));
    d.films.set('reserved', film, i);
    pushNews(d, { kind: 'work', text: `${personName(d.base.seed, this.from)} said yes. There’s a part for you in their next film.` });
    return [];
  }
}

// ---- the rest ---------------------------------------------------------------------------------------

export class Disappear extends WorldAction {
  readonly key = 'disappear';
  readonly id = 'disappear';
  override cost(): Cost { return { quarters: 4, money: 0 }; }
  override blocked(w: World): string | null { return freeNow(w, 4) ? null : 'You’re booked.'; }
  describe(): ActionView {
    return { id: this.id, group: 'career', label: 'Disappear for a year', detail: 'No work, no press. Scarcity: your Heat holds, and when you come back it’s news.', cost: costWords(this.cost()) };
  }
  apply(d: WorldDraft): GameEvent[] {
    book(d, 4);
    setPlayer(d, () => ({ awayYear: yearOf(d.field('q')) }));
    pushNews(d, { kind: 'work', text: 'You go quiet. People notice, eventually.' });
    return [];
  }
}

export class HangItUp extends WorldAction {
  readonly key = 'retire';
  readonly id = 'retire';
  describe(): ActionView { return { id: this.id, group: 'career', label: 'Hang it up', detail: 'Retire. The career ends here; the obituary is written.', cost: 'everything' }; }
  apply(d: WorldDraft): GameEvent[] {
    const i = player(d).id;
    d.people.set('flags', i, d.people.get('flags', i) | FLAG.retired);
    setPlayer(d, () => ({ endedAt: d.field('q'), endReason: 'retired' }));
    return [];
  }
}

export class CutFloor extends WorldAction {
  readonly key = 'cut_floor';
  readonly id = 'cut_floor';
  describe(w: World): ActionView {
    return { id: this.id, group: 'money', label: 'Cut the way you live', detail: `Halve your yearly spending (${money(w.people.get('floor', w.player.id))} now). Your own people won’t like it.`, cost: 'some affection' };
  }
  apply(d: WorldDraft): GameEvent[] {
    const i = player(d).id;
    const p = d.people;
    p.set('floor', i, p.get('floor', i) / 2);
    p.set('peak', i, p.get('peak', i) / 2);
    p.set('affection', i, clamp(p.get('affection', i) - CUT_FLOOR_AFFECTION_COST, 0, 100));
    pushNews(d, { kind: 'money', text: 'You sold the second house. The staff are gone. You sleep better.' });
    return [];
  }
}

export class Refocus extends WorldAction {
  readonly key = 'refocus';
  readonly id: string;
  constructor(readonly ambition: Ambition) { super(); this.id = `refocus:${ambition}`; }
  describe(): ActionView {
    return { id: this.id, group: 'ambition', label: `Chase ${AMBITION_NAMES[this.ambition]} instead`, detail: 'You can change what you want once. The obituary will note when.', cost: 'once in a life' };
  }
  apply(d: WorldDraft): GameEvent[] {
    const i = player(d).id;
    const p = d.people;
    const w = AMBITIONS.map((_, k) => p.get(`w${k}` as Col, i) * 0.4);
    w[AMBITIONS.indexOf(this.ambition)] = (w[AMBITIONS.indexOf(this.ambition)] as number) + 0.6;
    normalise(w).forEach((x, k) => p.set(`w${k}` as Col, i, x));
    setPlayer(d, (x) => ({ ambition: this.ambition, refocusedAt: d.field('q'), milestones: x.milestones }));
    pushNews(d, { kind: 'drive', text: `You want something different now: ${AMBITION_NAMES[this.ambition]}.` });
    return [];
  }
}

/** Every action open to the player right now, by relevance (§2 goal 4). */
export function playerActions(w: World): WorldAction[] {
  const pl = w.player;
  if (pl.id < 0 || pl.endedAt !== null) return [];
  const p = w.people;
  const i = pl.id;
  const age = yearOf(w.q) - p.get('born', i);
  const out: WorldAction[] = [];
  for (const k of Object.keys(SMALL_WORK)) out.push(new SmallWork(k));
  out.push(new MakeShort());
  if (p.get('agent', i) < 0) out.push(new SeekAgent());
  else out.push(new DropAgent());
  out.push(new PitchFilm('small'));
  if (p.get('dirCredits', i) >= 1 || standingScore(standing(p, i)) >= 45) out.push(new PitchFilm('studio'));
  for (const row of slotsOf(w.edges, i)) {
    const other = w.edges.get('other', row);
    const back = slotOfOwed(w, other, i);
    if (back > 0 && (p.get('role', other) & ROLE.director) && (p.get('flags', other) & (FLAG.alive | FLAG.retired)) === FLAG.alive) out.push(new CallInFavour(other));
  }
  if (p.get('heat', i) >= 55) out.push(new Disappear());
  if (p.get('floor', i) > 0.15 && p.get('floor', i) > 0.5 * Math.max(0.01, p.get('peak', i) * 0.32 + p.get('cash', i) * 0.1)) out.push(new CutFloor());
  if (pl.refocusedAt === null && age >= 25) for (const a of AMBITIONS) if (a !== pl.ambition) out.push(new Refocus(a));
  if (age >= 55) out.push(new HangItUp());
  return out;
}

function slotOfOwed(w: World, from: number, to: number): number {
  const base = from * 24;
  for (let k = 0; k < 24; k++) if (w.edges.get('other', base + k) === to) return w.edges.get('owed', base + k);
  return 0;
}

/** The stance in a free quarter (§3.1): side work takes a small job; lying low rests you. */
export function stanceQuarter(d: WorldDraft, r: Rng): void {
  const pl = player(d);
  if (pl.id < 0 || pl.endedAt !== null) return;
  if ((d.people.get('booked', pl.id) & 1) !== 0) return;
  if (pl.stance === 'side') {
    const kind = r.pick(['commercial', 'theatre', 'background', 'commercial']);
    const def = SMALL_WORK[kind] as SmallWorkDef;
    const p = d.people;
    const i = pl.id;
    p.set('yIncome', i, p.get('yIncome', i) + def.pay);
    p.set('recognition', i, clamp(p.get('recognition', i) + def.recognition * 0.6, 0, 100));
    p.set('craft', i, clamp(p.get('craft', i) + def.craft * 0.5, 0, 100));
    p.set('yQuarters', i, p.get('yQuarters', i) + 1);
    if (r.chance(0.3)) meet(d, r, def.meet, 6, false);
  } else if (pl.stance === 'low') {
    const p = d.people;
    p.set('strain', pl.id, clamp(p.get('strain', pl.id) - 8, 0, 100));
    p.set('health', pl.id, clamp(p.get('health', pl.id) + 1, 0, 100));
    setPlayer(d, (x) => ({ lowQuarters: x.lowQuarters + 1 }));
  }
}
