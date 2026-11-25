/**
 * design/open-calendar-redesign.md §3.1 ("actions = you asking the world, once"), §11.2 (bottom
 * rungs), §11.3 (the agent), §8.3 (directing open from the start), part-06 §6.2 (favours) and
 * §6.6 (Disappear), part-11 §11.6 (cutting the floor), part-00 §0.4 (refocus once). Each action
 * appears only when it can do something (§2 goal 4) and records what happened as facts (§12.2).
 */
import { clamp } from '../core/util.ts';
import type { ActionView, Cost } from '../core/interfaces.ts';
import type { Rng } from '../core/rng.ts';
import { AMBITIONS, AMBITION_NAMES, normalise, type Ambition, type FilmKind } from '../actor/ambition.ts';
import { quote, standingScore, type Standing } from '../actor/standing.ts';
import { topIndex } from '../actor/persona.ts';
import { chanceWords, pitchChance } from '../director/director.ts';
import { AGENCY_WORDS, agencyKind, agentCut, signUtility, type AgencyKind } from '../leverage/agents.ts';
import { canFileBankruptcy, SPENDING_MIN } from '../life/money.ts';
import { acceptChance, type Job, type Terms } from '../life/team.ts';
import { ensure, slotsOf, workedTogether } from '../contacts/edges.ts';
import { STUDIO_KINDS } from '../studio/studios.ts';
import { buyoutCost, buyoutRefusalChance, sequelChance, studioProtectiveness } from '../genre/franchise.ts';
import { evaluateDirectorFriction, studioTendencies, type DirectorFriction } from '../studio/tendencies.ts';
import { personName } from '../core/names.ts';
import { money } from '../story/money.ts';
import { quarterName } from '../story/words.ts';
import { WorldAction, costWords } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { changeLiving, player, pushItem, setPlayer } from './inbox.ts';
import { Autofill, commissionDraft, living, newFilm, newSequel, studioSays, willingWriters, writerFee, WRITER_REACH } from './market.ts';
import { firstFreeStart, fitToCalendar, onBooked } from './beats.ts';
import { bookingMask, FILM_FLAGS, FLAG, ROLE, STAGE, yearOf, type PEOPLE, type World, titleOf } from './world.ts';

type Col = keyof typeof PEOPLE;
type Reader = { get(c: Col, i: number): number };

function standing(p: Reader, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

function freeNow(w: World, quarters = 1): boolean {
  return (w.people.get('booked', w.player.id) & ((1 << quarters) - 1)) === 0;
}

/** The most quarters quartersFor gives a film. */
const LONGEST_SHOOT = 3;

/** `booked` is a u16: one bit for each of the next sixteen quarters. */
const BOOKED_BITS = 16;

/** The refusal for a booked calendar: it names the first quarter the whole job would fit. */
function bookedWhy(w: World, quarters = 1): string {
  const mask = w.people.get('booked', w.player.id);
  const need = (1 << quarters) - 1;
  let k = 1;
  while (k < BOOKED_BITS && ((mask >> k) & need) !== 0) k++;
  const q = w.q + k;
  return `You’re booked. Free ${quarters > 1 ? `for ${quarters} quarters ` : ''}from ${quarterName(q)} ${yearOf(q)}.`;
}

/** Why you cannot start a film of your own: this quarter is taken, or no later stretch could hold its shoot. */
function noRoomForFilm(w: World): string | null {
  if (!freeNow(w)) return bookedWhy(w);
  return firstFreeStart(w.q, w.people.get('booked', w.player.id), w.player.bookings, w.q + 1, LONGEST_SHOOT) < 0 ? 'Your calendar has no room for another shoot.' : null;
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

/** A commercial is an endorsement: it pays by how famous and liked you are (§11.6's escape valve). */
function smallPay(p: Reader, i: number, kind: string): number {
  const s = SMALL_WORK[kind] as SmallWorkDef;
  return kind === 'commercial' ? s.pay + 0.004 * (p.get('heat', i) + p.get('affection', i)) : s.pay;
}

function doSmallWork(d: WorldDraft, r: Rng, kind: string, scale: number, auto: boolean): void {
  const s = SMALL_WORK[kind] as SmallWorkDef;
  const i = player(d).id;
  const p = d.people;
  const pay = smallPay(p, i, kind);
  p.set('yIncome', i, p.get('yIncome', i) + pay);
  p.set('recognition', i, clamp(p.get('recognition', i) + s.recognition * scale, 0, 100));
  p.set('craft', i, clamp(p.get('craft', i) + s.craft * scale, 0, 100));
  p.set('prestige', i, clamp(p.get('prestige', i) + s.prestige * scale, 0, 100));
  p.set('affection', i, clamp(p.get('affection', i) + s.affection * scale, 0, 100));
  const met = !auto || r.chance(0.3) ? meet(d, r, s.meet, 8 + r.uniform(0, 8), s.young) : -1;
  d.emit('small_work', [i, ...(met >= 0 ? [met] : [])], { kind, met, pay: Math.round(pay * 1000) / 1000, auto, quarters: auto ? 1 : s.quarters });
}

export class SmallWork extends WorldAction {
  readonly key = 'small_work';
  readonly id: string;
  constructor(readonly kind: keyof typeof SMALL_WORK) { super(); this.id = `small:${kind}`; }
  private def(): SmallWorkDef { return SMALL_WORK[this.kind] as SmallWorkDef; }
  override cost(w: World): Cost { return { quarters: this.def().quarters, money: -smallPay(w.people, w.player.id, this.kind) }; }
  override blocked(w: World): string | null { return freeNow(w, this.def().quarters) ? null : bookedWhy(w, this.def().quarters); }
  describe(w: World): ActionView {
    const s = this.def();
    return { id: this.id, group: 'small work', label: s.label, detail: s.detail, cost: costWords(this.cost(w)) };
  }
  apply(d: WorldDraft, r: Rng): void {
    book(d, this.def().quarters);
    doSmallWork(d, r, this.kind, 1, false);
  }
}

export class MakeShort extends WorldAction {
  readonly key = 'short';
  readonly id = 'short';
  override cost(): Cost { return { quarters: 1, money: 0.02 }; }
  override blocked(w: World): string | null {
    if (!freeNow(w)) return bookedWhy(w);
    return w.people.get('cash', w.player.id) + 1e-6 < 0.02 ? 'You can’t afford it.' : null;
  }
  describe(): ActionView {
    return { id: this.id, group: 'small work', label: 'Make your own short', detail: 'Write it, shoot it, star in it. If it’s good, it might play a festival.', cost: costWords(this.cost()) };
  }
  apply(d: WorldDraft, r: Rng): void {
    const i = player(d).id;
    const p = d.people;
    book(d, 1);
    p.set('cash', i, p.get('cash', i) - 0.02);
    const quality = (p.get('craft', i) + p.get('gift', i)) / 2 + r.gauss(0, 15);
    const festival = quality >= 62;
    p.set('recognition', i, clamp(p.get('recognition', i) + (festival ? 9 : 2), 0, 100));
    let met = -1;
    if (festival) {
      p.set('prestige', i, clamp(p.get('prestige', i) + 3, 0, 100));
      p.set('honours', i, p.get('honours', i) + 1);
      p.set('yHonours', i, p.get('yHonours', i) + 1);
      met = meet(d, r, ROLE.director | ROLE.agent, 15, false);
    }
    d.emit('short', [i, ...(met >= 0 ? [met] : [])], { festival, quality: Math.round(quality), met });
  }
}

// ---- agents (§11.3, §12.3) ----------------------------------------------------------------------

function agentWeights(p: Reader, a: number): number[] {
  return [p.get('w0', a), p.get('w1', a), p.get('w2', a), p.get('w3', a), p.get('w4', a), p.get('w5', a)];
}

function playerAsClient(p: Reader, i: number, year: number) {
  const years = Math.max(1, year - p.get('cohort', i) + 1);
  return { craft: p.get('craft', i), gift: p.get('gift', i), heat: p.get('heat', i), prestige: p.get('prestige', i), recognition: p.get('recognition', i), quote: quote(standing(p, i), 50), creditsPerYear: p.get('credits', i) / years };
}

export class SeekAgent extends WorldAction {
  readonly key = 'seek_agent';
  readonly id = 'seek_agent';
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null { return freeNow(w) ? null : bookedWhy(w); }
  describe(w: World): ActionView {
    const p = w.people;
    const i = w.player.id;
    const visible = p.get('recognition', i) + p.get('heat', i);
    return { id: this.id, group: 'agent', label: 'Find an agent', detail: `A quarter of meetings. Agents sign people they think will earn: ${chanceWords(clamp(visible / 40, 0.05, 0.9))}.`, cost: costWords(this.cost()) };
  }
  apply(d: WorldDraft, r: Rng): void {
    const p = d.people;
    const i = player(d).id;
    const year = yearOf(d.field('q'));
    book(d, 1);
    // You meet a handful of agents; each decides by their own utility.
    const yes: number[] = [];
    for (let k = 0; k < 80 && yes.length < 2; k++) {
      const a = r.int(0, p.size - 1);
      if (!(p.get('role', a) & ROLE.agent) || (p.get('flags', a) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
      const kind = agencyKind(standingScore(standing(p, a)));
      if (yes.some((x) => agencyKind(standingScore(standing(p, x))) === kind)) continue;
      if (signUtility(agentWeights(p, a), playerAsClient(p, i, year), p.get('clients', a), kind) + 0.2 * r.gumbel() > 0) yes.push(a);
    }
    const ev = d.emit('agent_search', [i, ...yes], { found: yes });
    if (!yes.length) return;
    const options: WorldAction[] = [
      ...yes.flatMap((a) => [new SignAgent(a), new SignAgent(a, feeAgentTerms(agencyKind(standingScore(standing(p, a)))))]),
      new NoAgent(yes[0] as number),
    ];
    pushItem(d, { kind: 'agent', film: -1, about: yes.join(','), options, defaultIndex: options.length - 1, deadline: d.field('q') }, [ev]);
  }
}

/** An agency's standard terms: its cut of everything you earn (§11.3). */
export function standardAgentTerms(kind: AgencyKind): Terms {
  return { kind: 'percent', rate: agentCut(kind) };
}

/** The same agency for a set yearly fee instead, in $M: a big agency asks more. */
export function feeAgentTerms(kind: AgencyKind): Terms {
  return { kind: 'fixed', perYear: kind === 'big' ? 0.12 : 0.04 };
}

/** What a job costs, in words, for an action label. */
export function payWords(t: Terms): string {
  return t.kind === 'percent' ? `${Math.round(t.rate * 100)}% of everything` : `${money(t.perYear)} a year`;
}

/** One line of news for a hire: it signed, it refused, or it left. The player's team is in the log. */
function hireOutcome(d: WorldDraft, job: Job, person: number, outcome: 'signed' | 'refused' | 'left'): void {
  d.emit('hire', [player(d).id, ...(person >= 0 ? [person] : [])], { job, person, outcome });
}

export class SignAgent extends WorldAction {
  readonly key = 'sign_agent';
  readonly id: string;
  /** The offer. Missing means the agency's standard percentage, as in older saves. */
  constructor(readonly agent: number, readonly terms?: Terms) {
    super();
    this.id = terms?.kind === 'fixed' ? `agent:${agent}:fixed` : `agent:${agent}`;
  }
  private offer(p: Reader): Terms {
    return this.terms ?? standardAgentTerms(agencyKind(standingScore(standing(p, this.agent))));
  }
  describe(w: World): ActionView {
    const kind = agencyKind(standingScore(standing(w.people, this.agent)));
    const terms = this.offer(w.people);
    const name = personName(w.seed, this.agent);
    const counter = this.terms?.kind === 'fixed';
    return { id: this.id, group: 'agent', label: counter ? `Offer ${name} a set fee instead` : `Sign with ${name}`, detail: `${counter ? 'Your counter-offer, in place of their cut. They can say no. ' : ''}${AGENCY_WORDS[kind]}. They have ${w.people.get('clients', this.agent)} other clients.`, cost: payWords(terms) };
  }
  apply(d: WorldDraft, r: Rng): void {
    const i = player(d).id;
    const p = d.people;
    const terms = this.offer(p);
    const quality = standingScore(standing(p, this.agent));
    // The roll is always drawn, so the stream stays in step.
    const roll = r.float();
    // Their standard terms are their own offer (they came to you, or said yes in the meetings).
    // Only your counter, a set fee, can be refused.
    if (this.terms?.kind === 'fixed' && roll >= acceptChance(quality, standingScore(standing(p, i)), terms)) {
      hireOutcome(d, 'agent', this.agent, 'refused');
      return;
    }
    p.set('agent', i, this.agent);
    p.set('clients', this.agent, p.get('clients', this.agent) + 1);
    ensure(d.edges, i, this.agent, yearOf(d.field('q')));
    setPlayer(d, (x) => ({ team: { ...x.team, agent: { person: this.agent, terms, quality } } }));
    d.emit('agent_signed', [i, this.agent], { agent: this.agent, client: i });
  }
}

export class NoAgent extends WorldAction {
  readonly key = 'no_agent';
  readonly id: string;
  constructor(readonly agent: number) { super(); this.id = `no_agent:${agent}`; }
  describe(): ActionView { return { id: this.id, group: 'agent', label: 'Not yet', detail: 'Keep your whole fee, and find your own way into rooms.', cost: 'free' }; }
  apply(d: WorldDraft): void {
    d.emit('agent_declined', [player(d).id, this.agent], { agent: this.agent });
  }
}

export class DropAgent extends WorldAction {
  readonly key = 'drop_agent';
  readonly id = 'drop_agent';
  describe(w: World): ActionView {
    return { id: this.id, group: 'agent', label: `Leave ${personName(w.seed, w.people.get('agent', w.player.id))}`, detail: 'Keep their cut. Lose their reach.', cost: 'free' };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const a = d.people.get('agent', i);
    d.people.set('agent', i, -1);
    setPlayer(d, (x) => ({ team: { ...x.team, agent: null } }));
    d.emit('agent_left', [i, a], { agent: a });
  }
}

/** A publicist's pay tiers. A higher fee finds a better publicist (§13.1). */
export const PUBLICIST_TIERS: readonly Terms[] = [
  { kind: 'percent', rate: 0.05 },
  { kind: 'fixed', perYear: 0.06 },
  { kind: 'fixed', perYear: 0.15 },
];

/** Random living agents and producers, best standing first: the pool a publicist is found in. */
function candidates(d: WorldDraft, r: Rng, n: number): { person: number; quality: number }[] {
  const p = d.people;
  const out: { person: number; quality: number }[] = [];
  for (let k = 0; k < 600 && out.length < n; k++) {
    const c = r.int(0, p.size - 1);
    if (c === player(d).id || (p.get('flags', c) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    if (!(p.get('role', c) & (ROLE.agent | ROLE.producer))) continue;
    out.push({ person: c, quality: standingScore(standing(p, c)) });
  }
  return out.sort((a, b) => b.quality - a.quality);
}

export class HirePublicist extends WorldAction {
  readonly key = 'hire_publicist';
  readonly id: string;
  constructor(readonly terms: Terms) {
    super();
    this.id = `publicist:${terms.kind}:${terms.kind === 'percent' ? terms.rate : terms.perYear}`;
  }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    if (w.player.team.publicist) return 'You already have a publicist.';
    // Debt has no penalty in the money model, so a set fee you cannot cover is not allowed (as with raising spend).
    if (this.terms.kind === 'fixed' && w.people.get('cash', w.player.id) < 0) return 'You owe money. You can’t take on a set fee.';
    return null;
  }
  describe(): ActionView {
    return { id: this.id, group: 'team', label: 'Hire a publicist', detail: 'A publicist softens bad press and lifts a release.', cost: payWords(this.terms) };
  }
  apply(d: WorldDraft, r: Rng): void {
    const i = player(d).id;
    const playerScore = standingScore(standing(d.people, i));
    // Walk the pool from the best down; the first who says yes is hired.
    const hired = candidates(d, r, 12).find((c) => r.float() < acceptChance(c.quality, playerScore, this.terms));
    if (!hired) { hireOutcome(d, 'publicist', -1, 'refused'); return; }
    setPlayer(d, (x) => ({ team: { ...x.team, publicist: { person: hired.person, terms: this.terms, quality: hired.quality } } }));
    hireOutcome(d, 'publicist', hired.person, 'signed');
  }
}

export class FirePublicist extends WorldAction {
  readonly key = 'fire_publicist';
  readonly id = 'fire_publicist';
  describe(): ActionView {
    return { id: this.id, group: 'team', label: 'Let your publicist go', detail: 'Keep the money. Lose the press.', cost: 'free' };
  }
  apply(d: WorldDraft): void {
    const person = player(d).team.publicist?.person ?? -1;
    setPlayer(d, (x) => ({ team: { ...x.team, publicist: null } }));
    hireOutcome(d, 'publicist', person, 'left');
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
  apply(d: WorldDraft, r: Rng): void {
    const i = player(d).id;
    setPlayer(d, () => ({ campaign: { row: this.row, spend: this.spend, fraud: this.fraud } }));
    // A category play is caught more often the more the press already watches you (§4.11).
    const caught = this.fraud && r.chance(clamp(0.25 + d.people.get('notoriety', i) / 200, 0, 0.8));
    if (caught) d.people.set('notoriety', i, clamp(d.people.get('notoriety', i) + 6, 0, 100));
    d.emit('campaign', [i], { film: d.cast.get('film', this.row), spend: this.spend, fraud: this.fraud, caught });
  }
}

// ---- directing (§8.3: open from the start, a long shot for a newcomer) ---------------------------

/**
 * The budget is the player's call, from a micro-budget film to a tentpole, and every scale is
 * always on the list (part-00: requirements are resources, never permissions). Bigger films are
 * harder to finance: the odds come from pitchChance, stated in words before you spend the quarter.
 */
export const PITCH_SCALES = {
  micro: { label: 'a micro-budget film', budget: 0.5, kind: 'indie', studios: ['indie'] },
  indie: { label: 'an indie film', budget: 2, kind: 'indie', studios: ['indie', 'prestige'] },
  prestige: { label: 'a prestige picture', budget: 12, kind: 'prestige', studios: ['prestige', 'mid'] },
  studio: { label: 'a studio film', budget: 30, kind: 'studio', studios: ['mid', 'streamer'] },
  tentpole: { label: 'a tentpole', budget: 120, kind: 'tentpole', studios: ['blockbuster'] },
} as const satisfies Record<string, { label: string; budget: number; kind: FilmKind; studios: readonly string[] }>;
export type PitchScale = keyof typeof PITCH_SCALES;

export class PitchFilm extends WorldAction {
  readonly key = 'pitch';
  readonly id: string;
  constructor(readonly scale: PitchScale) { super(); this.id = `pitch:${scale}`; }
  private budget(): number { return PITCH_SCALES[this.scale].budget; }
  private chance(p: Reader, e: Parameters<typeof slotsOf>[0], i: number): number {
    const n = p.get('dirCredits', i);
    let rel = 0;
    for (const row of slotsOf(e, i)) {
      rel += Math.max(0, e.get('aff', row)) * 0.05;
      if (e.get('owed', row) > 0) rel += 2.5 * e.get('owed', row);
    }
    return pitchChance(standingScore(standing(p, i)), n, n ? p.get('dirCriticSum', i) / n : 0, Math.min(rel, 25), this.budget());
  }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null { return noRoomForFilm(w); }
  describe(w: World): ActionView {
    const s = PITCH_SCALES[this.scale];
    return {
      id: this.id, group: 'directing', label: `Pitch ${s.label} to direct`,
      detail: `A quarter of meetings for about ${money(s.budget)}. Financing is ${chanceWords(this.chance(w.people, w.edges, w.player.id))}.`, cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const p = d.people;
    const i = player(d).id;
    const want: readonly string[] = PITCH_SCALES[this.scale].studios;
    const eligible: { studio: number; frict: DirectorFriction }[] = [];
    const seed = d.field('seed');
    for (let s = 0; s < d.studios.size; s++) {
      if (want.includes(STUDIO_KINDS[d.studios.get('kind', s)]?.key ?? '')) {
        const trust = player(d).goodwill[s] ?? 0;
        const kindIdx = d.studios.get('kind', s);
        const tend = studioTendencies(seed, s, kindIdx);
        const frict = evaluateDirectorFriction(
          trust,
          tend.riskAppetite,
          this.budget(),
          p.get('prestige', i),
          p.get('craft', i),
        );
        if (frict.allowPitch) eligible.push({ studio: s, frict });
      }
    }
    if (eligible.length === 0) {
      d.emit('pitched', [i], { scale: this.scale, success: false, film: -1, reason: 'director_jail' });
      return;
    }
    const chance = this.chance(p, d.edges, i);
    book(d, 1);
    if (!r.chance(chance)) {
      d.emit('pitched', [i], { scale: this.scale, success: false, film: -1, odds: chanceWords(chance) });
      return;
    }
    const chosen = r.pick(eligible);
    const studio = chosen.studio;
    const frict = chosen.frict;
    const genre = topIndex(Array.from({ length: 10 }, (_, k) => p.get(`g${k}` as Col, i)));
    const kind: FilmKind = PITCH_SCALES[this.scale].kind;
    const actualBudget = this.budget() * r.uniform(0.7, 1.4);
    const film = newFilm(d, r, studio, kind, genre, actualBudget);
    d.films.set('director', film, i);
    const baseFee = actualBudget * r.uniform(0.04, 0.06);
    const dirFee = Math.round(baseFee * frict.feeMultiplier * 1000) / 1000;
    const basePoints = r.uniform(4.0, 8.0);
    const dirPoints = Math.round(Math.min(basePoints, frict.maxPoints) * 10) / 10;
    d.films.set('dirFee', film, dirFee);
    d.films.set('dirPoints', film, dirPoints);
    if (frict.finalCutAllowed && p.get('prestige', i) > 70) {
      d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.finalCut);
    }
    p.set('role', i, p.get('role', i) | ROLE.director);
    fitToCalendar(d, film);
    const ev = d.emit('pitched', [i], { scale: this.scale, success: true, film, studio, start: d.films.get('start', film), quarters: d.films.get('quarters', film) });
    onBooked(d, -1, film, true, ev);
  }
}

export class SelfFinanceFilm extends WorldAction {
  readonly key = 'self_finance';
  readonly id = 'pitch:self_finance';
  override cost(): Cost { return { quarters: 1, money: 0.5 }; }
  override blocked(w: World): string | null {
    const room = noRoomForFilm(w);
    if (room) return room;
    if (w.people.get('cash', w.player.id) < 0.5) return 'Requires $500K in personal cash.';
    return null;
  }
  describe(w: World): ActionView {
    const cash = w.people.get('cash', w.player.id);
    return {
      id: this.id, group: 'directing', label: 'Self-finance a micro-budget feature ($500K)',
      detail: `Put $500K of your own money into your film (the final budget lands near that). Complete artistic control and a guaranteed greenlight. What it earns after marketing is yours; what it doesn’t earn back, you lose. Cash: ${money(cash)}.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const p = d.people;
    const i = player(d).id;
    book(d, 1);
    const genre = topIndex(Array.from({ length: 10 }, (_, k) => p.get(`g${k}` as Col, i)));
    const studios: number[] = [];
    for (let s = 0; s < d.studios.size; s++) if (STUDIO_KINDS[d.studios.get('kind', s)]?.key === 'indie') studios.push(s);
    const studio = studios.length ? r.pick(studios) : 0;
    // You are charged what the film costs, and never more than the price on the button.
    const actualBudget = 0.5 * r.uniform(0.9, 1.0);
    p.set('cash', i, p.get('cash', i) - actualBudget);
    const film = newFilm(d, r, studio, 'indie', genre, actualBudget, -1, 0, false);
    d.films.set('director', film, i);
    d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.selfFinanced | FILM_FLAGS.finalCut);
    p.set('role', i, p.get('role', i) | ROLE.director);
    fitToCalendar(d, film);
    const ev = d.emit('pitched', [i], { scale: 'micro', success: true, film, studio, selfFinanced: true, start: d.films.get('start', film), quarters: d.films.get('quarters', film) });
    onBooked(d, -1, film, true, ev);
  }
}

/** A sequel to a franchise the player owns, self-financed. Only the owner can make it; the studio cannot. */
export class SelfFinanceSequel extends WorldAction {
  readonly key = 'sequel_self_finance';
  readonly id: string;
  constructor(readonly franchise: number, readonly spinoff = false) { super(); this.id = `${spinoff ? 'spinoff' : 'sequel'}:self_finance:${franchise}`; }
  /** Budget scales with installments the way a studio sequel does (market.ts), off the $0.5M self-finance base. */
  private budget(w: World): number { return 0.5 * (1 + 0.08 * w.franchises.get('installments', this.franchise)); }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null {
    const fr = w.franchises, k = this.franchise;
    if (!fr.get('alive', k) || !fr.get('playerOwned', k)) return 'Not yours to make.';
    const year = yearOf(w.q);
    if (sequelChance(fr.get('audience', k), year - fr.get('lastYear', k), fr.get('installments', k)) === 0) return 'Too soon for a sequel.';
    const room = noRoomForFilm(w);
    if (room) return room;
    const cash = w.people.get('cash', w.player.id);
    if (cash < this.budget(w)) return `Requires ${money(this.budget(w))} in personal cash.`;
    return null;
  }
  describe(w: World): ActionView {
    return {
      id: this.id, group: 'directing', label: this.spinoff ? 'Make a spin-off yourself' : 'Make the next sequel yourself',
      detail: `You own this franchise, so you can make the next installment without a studio.${this.spinoff ? ' It goes out under its own name.' : ''} Self-financed: ${money(this.budget(w))}, and you keep the control.`,
      cost: costWords({ quarters: 1, money: this.budget(w) }),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const p = d.people, fr = d.franchises, k = this.franchise, i = player(d).id;
    const budget = 0.5 * (1 + 0.08 * fr.get('installments', k));
    book(d, 1);
    p.set('cash', i, p.get('cash', i) - budget);
    const film = newSequel(d, r, k, budget, this.spinoff, false);
    d.films.set('director', film, i);
    d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.selfFinanced | FILM_FLAGS.finalCut);
    p.set('role', i, p.get('role', i) | ROLE.director);
    fitToCalendar(d, film);
    fr.set('lastYear', k, yearOf(d.field('q')));
    const ev = d.emit('pitched', [i], { scale: 'sequel', success: true, film, studio: fr.get('studio', k), selfFinanced: true, start: d.films.get('start', film), quarters: d.films.get('quarters', film) });
    onBooked(d, -1, film, true, ev);
  }
}

/**
 * Buy a studio-owned franchise (part-09 §9, v33–v34). One way; the studio may refuse, which costs
 * only the attempt. Only a live franchise the studio still holds can be bought.
 */
export class BuyFranchise extends WorldAction {
  readonly key = 'buy_franchise';
  readonly id: string;
  constructor(readonly franchise: number) { super(); this.id = `franchise:buyout:${franchise}`; }
  private price(w: World): number {
    const fr = w.franchises, k = this.franchise;
    return buyoutCost(fr.get('trailing', k), studioProtectiveness(fr.get('installments', k), fr.get('audience', k)));
  }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    const fr = w.franchises, k = this.franchise;
    if (!fr.get('alive', k)) return 'The franchise is dead.';
    if (fr.get('playerOwned', k)) return 'Already yours.';
    if (w.people.get('cash', w.player.id) < this.price(w)) return `Requires ${money(this.price(w))} in personal cash.`;
    return null;
  }
  describe(w: World): ActionView {
    const fr = w.franchises, k = this.franchise;
    const prot = studioProtectiveness(fr.get('installments', k), fr.get('audience', k));
    return {
      id: this.id, group: 'directing', label: 'Buy the franchise from the studio',
      detail: `Buy the rights outright. Price ${money(this.price(w))}. The studio may refuse (about ${Math.round(buyoutRefusalChance(prot) * 100)}% chance); a refusal costs only the attempt. One-way: once bought, it stays yours.`,
      cost: costWords({ quarters: 0, money: this.price(w) }),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const fr = d.franchises, k = this.franchise, i = player(d).id;
    const prot = studioProtectiveness(fr.get('installments', k), fr.get('audience', k));
    const price = buyoutCost(fr.get('trailing', k), prot);
    if (r.chance(buyoutRefusalChance(prot))) {
      d.emit('buyout_refused', [i], { franchise: k, price });
      return;
    }
    d.people.set('cash', i, d.people.get('cash', i) - price);
    fr.set('playerOwned', k, 1);
    d.emit('franchise_bought', [i], { franchise: k, price });
  }
}

export class DevelopProject extends WorldAction {
  readonly key = 'develop_project';
  readonly id: string;
  constructor(readonly scale: PitchScale) { super(); this.id = `develop:project:${scale}`; }
  private budget(): number { return PITCH_SCALES[this.scale].budget; }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null { return freeNow(w) ? null : bookedWhy(w); }
  describe(): ActionView {
    const s = PITCH_SCALES[this.scale];
    return {
      id: this.id, group: 'directing', label: `Develop ${s.label} into development slate`,
      detail: `Spend a quarter writing and optioning an original script (${money(s.budget)}). Enters your development slate to polish and package for greenlight.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const p = d.people;
    const i = player(d).id;
    const craft = p.get('craft', i);
    const want: readonly string[] = PITCH_SCALES[this.scale].studios;
    const eligible: { studio: number; frict: DirectorFriction }[] = [];
    const seed = d.field('seed');
    for (let s = 0; s < d.studios.size; s++) {
      if (want.includes(STUDIO_KINDS[d.studios.get('kind', s)]?.key ?? '')) {
        const trust = player(d).goodwill[s] ?? 0;
        const kindIdx = d.studios.get('kind', s);
        const tend = studioTendencies(seed, s, kindIdx);
        const frict = evaluateDirectorFriction(
          trust,
          tend.riskAppetite,
          this.budget(),
          p.get('prestige', i),
          craft,
        );
        if (frict.allowPitch) eligible.push({ studio: s, frict });
      }
    }
    if (eligible.length === 0) {
      d.emit('pitched', [i], { scale: this.scale, success: false, film: -1, reason: 'director_jail' });
      return;
    }
    book(d, 1);
    const chosen = r.pick(eligible);
    const studio = chosen.studio;
    const frict = chosen.frict;
    const genre = topIndex(Array.from({ length: 10 }, (_, k) => p.get(`g${k}` as Col, i)));
    const kind: FilmKind = PITCH_SCALES[this.scale].kind;
    const actualBudget = this.budget() * r.uniform(0.8, 1.2);
    const film = newFilm(d, r, studio, kind, genre, actualBudget, -1, 0, false);
    d.films.set('stage', film, STAGE.development);
    d.films.set('director', film, i);
    d.films.set('writer', film, i);
    p.set('role', i, p.get('role', i) | ROLE.writer);
    d.films.set('script', film, clamp(55 + 0.3 * craft + r.gauss(0, 8), 20, 95));
    const momentumBase = 0.70 + 0.15 * (craft / 100);
    const momentumDrag = frict.effectiveTrust < 0 ? (-frict.effectiveTrust / 100) : 0;
    d.films.set('momentum', film, clamp(momentumBase - momentumDrag + r.gauss(0, 0.04), 0.35, 0.95));
    const baseFee = actualBudget * r.uniform(0.04, 0.06);
    const dirFee = Math.round(baseFee * frict.feeMultiplier * 1000) / 1000;
    const basePoints = r.uniform(5.0, 9.0);
    const dirPoints = Math.round(Math.min(basePoints, frict.maxPoints) * 10) / 10;
    d.films.set('dirFee', film, dirFee);
    d.films.set('dirPoints', film, dirPoints);
    p.set('role', i, p.get('role', i) | ROLE.director);
    d.emit('pitched', [i], { scale: this.scale, success: true, film, studio, stage: 'development' });
  }
}

export class PolishScript extends WorldAction {
  readonly key = 'polish_script';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `develop:polish:${film}`; }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null {
    if (!freeNow(w)) return bookedWhy(w);
    const f = w.films;
    if (f.get('stage', this.film) !== STAGE.development || f.get('director', this.film) !== w.player.id) {
      return 'Project is no longer in development.';
    }
    return null;
  }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    const script = Math.round(w.films.get('script', this.film));
    return {
      id: this.id, group: 'directing', label: `Polish screenplay: ${title}`,
      detail: `Spend a quarter rewriting ${title} (draft: ${script}/100). Boosts script quality and project momentum.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const p = d.people;
    const i = player(d).id;
    book(d, 1);
    const craft = p.get('craft', i);
    const gain = clamp(10 + 0.1 * (craft - 50) + r.gauss(0, 3), 4, 20);
    const f = d.films;
    f.set('script', this.film, clamp(f.get('script', this.film) + gain, 10, 98));
    f.set('momentum', this.film, clamp(f.get('momentum', this.film) + 0.12, 0.1, 0.98));
    d.emit('script_note', [i], { film: this.film, choice: 'polish', scriptDelta: Math.round(gain), goodwillDelta: 0 });
  }
}



/**
 * Bring your own writer to your film, or write it yourself (§7.4). The new draft can come out better
 * or worse. A script takes one new draft a year (part-07: one development action per project per year).
 * In development it is the Rewrite row (+0.20 momentum), with your own pen or an outside voice.
 * Their fee goes on the budget: you pay it when the film is your money.
 * shortcut: Polish and Attach do not count against that yearly limit yet.
 */
export class HireWriter extends WorldAction {
  readonly key = 'hire_writer';
  readonly id: string;
  constructor(readonly film: number, readonly person: number) { super(); this.id = `writer:${film}:${person}`; }
  /** Your own rewrite of a film still in development takes your quarter. During casting it is pre-production. */
  private takesQuarter(w: { readonly player: { readonly id: number }; readonly films: { get(c: 'stage', i: number): number } }): boolean {
    return this.person === w.player.id && w.films.get('stage', this.film) === STAGE.development;
  }
  override cost(w?: World): Cost { return { quarters: w && this.takesQuarter(w) ? 1 : 0, money: 0 }; }
  override blocked(w: World): string | null {
    const f = w.films;
    const stage = f.get('stage', this.film);
    if (f.get('director', this.film) !== w.player.id || (stage !== STAGE.development && stage !== STAGE.casting)) return 'You can only change the writer of your own film before it shoots.';
    if (!(this.person >= 0 && this.person < w.people.count)) return 'No such person.';
    const self = this.person === w.player.id;
    const held = studioSays(w, this.film, 'writer');
    if (held) return held;
    if (!self && !(w.people.get('role', this.person) & ROLE.writer)) return 'They do not write.';
    if (!living(w.people, this.person)) return 'They are not working.';
    if (f.get('writer', this.film) === this.person) return 'They already wrote this draft.';
    if (!self && w.people.get('prestige', this.person) > w.people.get('prestige', w.player.id) + WRITER_REACH) return 'They would not take your call yet.';
    const last = f.get('draftQ', this.film);
    if (last > 0 && w.q + 1 - last < 4) return 'This script already had a new draft this year.';
    if (!self && (w.people.get('booked', this.person) & 1)) return 'They are writing something else this quarter.';
    // Only your own writing takes your time.
    return this.takesQuarter(w) && !freeNow(w) ? bookedWhy(w) : null;
  }
  describe(w: World): ActionView {
    const self = this.person === w.player.id;
    const title = titleOf(w, this.film);
    const fee = self ? 0 : writerFee(w.people.get('craft', this.person), w.films.get('budget', this.film));
    return {
      id: this.id, group: 'directing', label: self ? `Write ${title} yourself` : `Hire ${personName(w.seed, this.person)} to write ${title}`,
      detail: `${this.takesQuarter(w) ? 'Your draft takes your quarter.' : self ? 'You write a new draft as part of getting the film ready.' : 'They hand in a new draft.'} It replaces the current one, better or worse.${self ? '' : ` Their fee (${money(fee)}) goes on the budget; you pay it if the film is your money.`}`,
      cost: self ? costWords(this.cost(w)) : 'their fee, on the budget',
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    if (this.person === player(d).id && d.films.get('stage', this.film) === STAGE.development) book(d, 1);
    commissionDraft(d, r, this.film, this.person);
  }
}

/** The best writers who would say yes to you, for the action list; you can name anyone else. */
export function writersFor(w: World, film: number, count = 3): number[] {
  const p = w.people;
  return willingWriters(w, p.count, w.player.id, film).sort((a, b) => p.get('craft', b) - p.get('craft', a)).slice(0, count);
}

export class AttachStar extends WorldAction {
  readonly key = 'attach_star';
  readonly id: string;
  constructor(readonly film: number, readonly person: number) {
    super();
    this.id = `develop:attach:${film}:${person}`;
  }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    const f = w.films;
    if (f.get('stage', this.film) !== STAGE.development || f.get('director', this.film) !== w.player.id) {
      return 'Project is no longer in development.';
    }
    if (f.get('reserved', this.film) === this.person) return 'Already attached.';
    return null;
  }
  describe(w: World): ActionView {
    const star = personName(w.seed, this.person);
    const title = titleOf(w, this.film);
    return {
      id: this.id, group: 'directing', label: `Attach ${star} to ${title}`,
      detail: `Attach ${star} to the project package, significantly accelerating greenlight odds.`,
      cost: 'relationship capital',
    };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const f = d.films;
    f.set('reserved', this.film, this.person);
    f.set('momentum', this.film, clamp(f.get('momentum', this.film) + 0.20, 0.2, 1.0));
    const row = ensure(d.edges, this.person, i, yearOf(d.field('q')));
    if (d.edges.get('owed', row) > 0) {
      d.edges.set('owed', row, d.edges.get('owed', row) - 1);
    }
    d.emit('favour_called', [i, this.person], { from: this.person, film: this.film });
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
  apply(d: WorldDraft, r: Rng): void {
    const i = player(d).id;
    const row = ensure(d.edges, this.from, i, yearOf(d.field('q')));
    d.edges.set('owed', row, d.edges.get('owed', row) - 1);
    const p = d.people;
    const film = newFilm(d, r, r.int(0, Math.max(0, d.studios.size - 1)), r.chance(0.5) ? 'indie' : 'prestige', topIndex(Array.from({ length: 10 }, (_, k) => p.get(`g${k}` as Col, this.from))), Math.exp(r.uniform(Math.log(1), Math.log(15))));
    d.films.set('director', film, this.from);
    p.set('booked', this.from, p.get('booked', this.from) | bookingMask(d.field('q'), d.films.get('start', film), d.films.get('quarters', film)));
    d.films.set('reserved', film, i);
    d.emit('favour_called', [i, this.from], { from: this.from, film });
  }
}

// ---- the rest ---------------------------------------------------------------------------------------

export class Disappear extends WorldAction {
  readonly key = 'disappear';
  readonly id = 'disappear';
  override cost(): Cost { return { quarters: 4, money: 0 }; }
  override blocked(w: World): string | null { return freeNow(w, 4) ? null : bookedWhy(w, 4); }
  describe(): ActionView {
    return { id: this.id, group: 'career', label: 'Disappear for a year', detail: 'No work, no press. Scarcity: your Heat holds, and when you come back it’s news.', cost: costWords(this.cost()) };
  }
  apply(d: WorldDraft): void {
    book(d, 4);
    setPlayer(d, () => ({ awayYear: yearOf(d.field('q')) }));
    d.emit('disappeared', [player(d).id], {});
  }
}

export class HangItUp extends WorldAction {
  readonly key = 'retire';
  readonly id = 'retire';
  describe(): ActionView { return { id: this.id, group: 'career', label: 'Hang it up', detail: 'Retire. The career ends here; the obituary is written.', cost: 'everything' }; }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    d.people.set('flags', i, d.people.get('flags', i) | FLAG.retired);
    setPlayer(d, () => ({ endedAt: d.field('q'), endReason: 'retired' }));
    d.emit('retired', [i], { age: yearOf(d.field('q')) - d.people.get('born', i), chose: true });
  }
}

/** The way out of debt (part-11 §11.6): the debt goes, and so do the things worth taking. */
export class FileBankruptcy extends WorldAction {
  readonly key = 'bankruptcy';
  readonly id = 'bankruptcy';
  override blocked(w: World): string | null { return canFileBankruptcy(w.people.get('cash', w.player.id), w.people.get('floor', w.player.id)) ? null : 'You don’t owe enough for a court to take it.'; }
  describe(w: World): ActionView {
    return { id: this.id, group: 'money', label: 'File for bankruptcy', detail: `Wipe what you owe (${money(Math.max(0, -w.people.get('cash', w.player.id)))}). You drop to the least you can live on, lose any franchise you own, and the town hears about it.`, cost: 'your name; affection too, if you have to cut how you live' };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const p = d.people, fr = d.franchises;
    const debt = Math.max(0, -p.get('cash', i));
    let lost = 0;
    for (let k = 0; k < fr.size; k++) if (fr.get('playerOwned', k)) { fr.set('playerOwned', k, 0); lost++; }
    p.set('cash', i, 0);
    changeLiving(d, SPENDING_MIN);
    p.set('notoriety', i, clamp(p.get('notoriety', i) + BANKRUPTCY_NOTORIETY, 0, 100));
    d.emit('bankruptcy', [i], { debt: Math.round(debt * 1000) / 1000, franchisesLost: lost });
  }
}

const BANKRUPTCY_NOTORIETY = 10;

export class CutFloor extends WorldAction {
  readonly key = 'cut_floor';
  readonly id = 'cut_floor';
  describe(w: World): ActionView {
    return { id: this.id, group: 'money', label: 'Cut the way you live', detail: `Halve your yearly spending (${money(w.people.get('floor', w.player.id))} now). Your own people won’t like it.`, cost: 'some affection' };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const p = d.people;
    changeLiving(d, Math.max(SPENDING_MIN, p.get('floor', i) / 2));
    d.emit('cut_floor', [i], { floor: Math.round(p.get('floor', i) * 1000) / 1000 });
  }
}

export class Refocus extends WorldAction {
  readonly key = 'refocus';
  readonly id: string;
  constructor(readonly ambition: Ambition) { super(); this.id = `refocus:${ambition}`; }
  describe(): ActionView {
    return { id: this.id, group: 'ambition', label: `Chase ${AMBITION_NAMES[this.ambition]} instead`, detail: 'You can change what you want once. The obituary will note when.', cost: 'once in a life' };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const p = d.people;
    const w = AMBITIONS.map((_, k) => p.get(`w${k}` as Col, i) * 0.4);
    w[AMBITIONS.indexOf(this.ambition)] = (w[AMBITIONS.indexOf(this.ambition)] as number) + 0.6;
    normalise(w).forEach((x, k) => p.set(`w${k}` as Col, i, x));
    setPlayer(d, () => ({ ambition: this.ambition, refocusedAt: d.field('q') }));
    d.emit('refocused', [i], { ambition: this.ambition });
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
  if (pl.team.publicist) out.push(new FirePublicist());
  else for (const terms of PUBLICIST_TIERS) out.push(new HirePublicist(terms));
  for (const scale of Object.keys(PITCH_SCALES) as PitchScale[]) {
    out.push(new PitchFilm(scale));
    out.push(new DevelopProject(scale));
  }
  out.push(new SelfFinanceFilm());
  // Owners make the sequel themselves. A studio-owned franchise can be bought only by a director who has
  // directed one of its installments (part-09 §9, v33: "a director who's crossed into directing their own installments").
  const directed = new Set<number>();
  for (let f = 0; f < w.films.count; f++) {
    const fr = w.films.get('franchise', f);
    if (fr >= 0 && w.films.get('director', f) === i) directed.add(fr);
  }
  for (let k = 0; k < w.franchises.count; k++) {
    if (!w.franchises.get('alive', k)) continue;
    if (w.franchises.get('playerOwned', k)) out.push(new SelfFinanceSequel(k), new SelfFinanceSequel(k, true));
    else if (directed.has(k)) out.push(new BuyFranchise(k));
  }
  for (const film of w.live) {
    const stage = w.films.get('stage', film);
    if (w.films.get('director', film) !== i || (stage !== STAGE.development && stage !== STAGE.casting)) continue;
    for (const job of ['all', 'writer', 'lead', 'supporting', 'bit'] as const) {
      const fill = new Autofill(film, job);
      if (!fill.blocked(w)) out.push(fill);
    }
    // Your writer, or you: the best few who would say yes are listed; hireWriter names anyone.
    for (const writer of [i, ...writersFor(w, film)]) if (w.films.get('writer', film) !== writer) out.push(new HireWriter(film, writer));
    if (stage === STAGE.development) {
      out.push(new PolishScript(film));
      for (const row of slotsOf(w.edges, i)) {
        const other = w.edges.get('other', row);
        if (owedBy(w, other, i) > 0 && (p.get('flags', other) & (FLAG.alive | FLAG.retired)) === FLAG.alive) {
          out.push(new AttachStar(film, other));
        }
      }
    }
  }
  for (const row of slotsOf(w.edges, i)) {
    const other = w.edges.get('other', row);
    if (owedBy(w, other, i) > 0 && (p.get('role', other) & ROLE.director) && (p.get('flags', other) & (FLAG.alive | FLAG.retired)) === FLAG.alive) out.push(new CallInFavour(other));
  }
  if (p.get('heat', i) >= 55) out.push(new Disappear());
  if (canFileBankruptcy(p.get('cash', i), p.get('floor', i))) out.push(new FileBankruptcy());
  if (p.get('floor', i) > 0.15 && p.get('cash', i) < 3 * p.get('floor', i)) out.push(new CutFloor());
  if (pl.refocusedAt === null && age >= 25) for (const a of AMBITIONS) if (a !== pl.ambition) out.push(new Refocus(a));
  if (age >= 55) out.push(new HangItUp());
  return out;
}

function owedBy(w: World, from: number, to: number): number {
  const base = from * 24;
  for (let k = 0; k < 24; k++) if (w.edges.get('other', base + k) === to) return w.edges.get('owed', base + k);
  return 0;
}

/** The stance in a free quarter (§3.1): side work takes a small job; lying low restores drive. */
export function stanceQuarter(d: WorldDraft, r: Rng): void {
  const pl = player(d);
  if (pl.id < 0 || pl.endedAt !== null) return;
  if ((d.people.get('booked', pl.id) & 1) !== 0) return;
  if (pl.stance === 'side') {
    doSmallWork(d, r, r.pick(['commercial', 'theatre', 'background', 'commercial']), 0.6, true);
  } else if (pl.stance === 'low') {
    // Lying low restores the wanting (drive), which feeds the performance roll (§4.7 Condition).
    d.people.set('drive', pl.id, clamp(d.people.get('drive', pl.id) + 5, 0, 100));
  }
}
