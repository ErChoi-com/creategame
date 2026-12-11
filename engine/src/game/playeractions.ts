/**
 * design/open-calendar-redesign.md §3.1 ("actions = you asking the world, once"), §11.2 (bottom
 * rungs), §11.3 (the agent), §8.3 (directing open from the start), part-06 §6.2 (favours) and
 * §6.6 (Disappear), part-11 §11.6 (cutting the floor), part-00 §0.4 (refocus once). Each action
 * appears only when it can do something (§2 goal 4) and records what happened as facts (§12.2).
 */
import { clamp } from '../core/util.ts';
import type { ActionView, Cost } from '../core/interfaces.ts';
import type { Rng } from '../core/rng.ts';
import { AMBITIONS, AMBITION_NAMES, normalise, type Ambition } from '../actor/ambition.ts';
import { quote, standingScore, type Standing, BANKRUPTCY_NOTORIETY } from '../actor/standing.ts';
import { GENRES, topIndex } from '../actor/persona.ts';
import { chanceWords } from '../director/director.ts';
import { AGENCY_WORDS, agencyKind, agentCut, signUtility, type AgencyKind } from '../leverage/agents.ts';
import { canFileBankruptcy, SPENDING_MIN } from '../life/money.ts';
import { acceptChance, type Job, type Terms } from '../life/team.ts';
import { ensure, nudge, slotsOf, workedTogether, changeOwed } from '../contacts/edges.ts';
import { makesFilms, sizeInterest, sizeStretch, STUDIO_KINDS, studioSizes } from '../studio/studios.ts';
import { isAbove, isOpen, ownerOf } from '../studio/companies.ts';
import { backersFor, pitchOdds, townOf, type Backer, type Town } from './pitching.ts';
import { buyoutRefusalChance } from '../genre/franchise.ts';
import { bidFor, familyProtectiveness, PLAYER, transferFranchise, setLastYear } from './franchise_sale.ts';
import { bestBuyerForStudio, buyableStudio, companyBidUncapped, companyStartCost, foundCompany, isPlayerOwned, reparentStudio, studioActors, transferStudio } from './company_sale.ts';
import { Company } from './company.ts';
import { reviewDeal } from './antitrust.ts';
import { studioShortfall } from './insolvency.ts';
import { closeSubsidiary, type AssetDisposition } from './owner_closure.ts';
import { investTech, playerTechInvestPrice } from './tech.ts';
import { rootOf, familyOf, universeAlive, crossoverMembers, seriesWear } from './series.ts';
import { personName, studioName } from '../core/names.ts';
import { money } from '../story/money.ts';
import { quarterName, withArticle } from '../story/words.ts';
import type { FilmKind } from '../actor/ambition.ts';
import { WorldAction, costWords } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { changeLiving, changeScript, player, pushItem, setBudget, setPlayer, setScript, setMomentum } from './inbox.ts';
import { Autofill, commissionDraft, filmNeedsRecast, fireChance, fireDirector, fireFactorsFor, killProject, living, newFilm, newSequel, orderRewrite, originalKind, pickWeighted, presentOffers, replaceDirector, studioRecast, studioSays, willingWriters, writerFee, WRITER_REACH, type SequelKind } from './market.ts';
import { firstFreeStart, fitToCalendar, onBooked } from './beats.ts';
import { bookingMask, FILM_FLAGS, FLAG, paidYourself, ROLE, STAGE, yearOf, type PEOPLE, type World, titleOf } from './world.ts';
import { addCash, setCash, earn } from './cash.ts';
import { borrow, creditLimit, negotiateLoan, personProfile, planAcquisitionBorrow, repay, scheduledPayment, studioProfile, writeOffDebt } from './debt.ts';
import { addTendencies, companyFlips, failedFiringExtraMomentum, fireRate, type PlayerTendencies } from './tendencies.ts';
import { worldBooks } from '../studio/books.ts';
import { drawSourcePop, optionMomentum, rightsCost, SOURCE_NAMES, SOURCE_POPS, sourceCode, type SourceName } from '../genre/adaptation.ts';
import { addStat } from './stats.ts';
import { bookQuarters } from './calendar.ts';
import { addRole, livingWith, setAgent } from './identity.ts';

type Col = keyof typeof PEOPLE;
type Reader = { get(c: Col, i: number): number };

function standing(p: Reader, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

function freeNow(w: World, quarters = 1): boolean {
  return (w.people.get('booked', w.player.id) & ((1 << quarters) - 1)) === 0;
}

/** Count what the player just did into their tendencies (game/tendencies.ts). */
function tally(d: WorldDraft, add: Partial<PlayerTendencies>): void {
  setPlayer(d, (x) => ({ tendencies: addTendencies(x.tendencies, add) }));
}

/** Record one owner intervention (game/tendencies.ts): every owner action counts, and `add` counts what it was. */
function recordInterference(d: WorldDraft, add: Partial<PlayerTendencies> = {}): void {
  tally(d, { interferes: 1, ...add });
}

/** Record a budget the player picked (game/tendencies.ts): their own studio's slate learns their size. */
function recordBudgetChoice(d: WorldDraft, budget: number): void {
  if (budget > 0) tally(d, { budgetLogSum: Math.log10(budget), budgetN: 1 });
}

/** The most quarters quartersFor gives a film: 2 since the time package capped shoots. */
const LONGEST_SHOOT = 2;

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
  bookQuarters(d, i, (1 << quarters) - 1);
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
  earn(d, i, pay);
  addStat(d, i, 'recognition', s.recognition * scale);
  addStat(d, i, 'craft', s.craft * scale);
  addStat(d, i, 'prestige', s.prestige * scale);
  addStat(d, i, 'affection', s.affection * scale);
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
    addCash(d, 'person', i, -0.02);
    const quality = (p.get('craft', i) + p.get('gift', i)) / 2 + r.gauss(0, 15);
    const festival = quality >= 62;
    addStat(d, i, 'recognition', (festival ? 9 : 2));
    let met = -1;
    if (festival) {
      addStat(d, i, 'prestige', 3);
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
    const agents: number[] = [];
    for (let a = 0; a < p.size; a++) {
      if ((p.get('role', a) & ROLE.agent) && (p.get('flags', a) & (FLAG.alive | FLAG.retired)) === FLAG.alive) {
        agents.push(a);
      }
    }
    const yes: number[] = [];
    if (agents.length > 0) {
      for (let k = 0; k < 80 && yes.length < 2; k++) {
        const a = agents[r.int(0, agents.length - 1)]!;
        const kind = agencyKind(standingScore(standing(p, a)));
        if (yes.some((x) => agencyKind(standingScore(standing(p, x))) === kind)) continue;
        if (signUtility(agentWeights(p, a), playerAsClient(p, i, year), p.get('clients', a), kind) + 0.2 * r.gumbel() > 0) yes.push(a);
      }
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
    setAgent(d, i, this.agent);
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
    setAgent(d, i, -1);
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
    if (caught) addStat(d, i, 'notoriety', 6);
    d.emit('campaign', [i], { film: d.cast.get('film', this.row), spend: this.spend, fraud: this.fraud, caught });
  }
}

// ---- directing (§8.3: open from the start, a long shot for a newcomer) ---------------------------

/** The kind of a film you set out to make: from what its studio makes, but never a TV season. */
export function featureKind(r: Rng, studioKind: number): FilmKind {
  const { tv, ...features } = STUDIO_KINDS[studioKind]!.mix;
  return originalKind(r, features);
}

/** An action that makes a film of a size you name, in $M. Listed without one; `Game.perform` takes the amount. */
export abstract class BudgetAction extends WorldAction {
  abstract readonly budget: number | null;
}

/** The town as a draft has it now. */
function townNow(d: WorldDraft): Town {
  return { seed: d.field('seed'), studios: d.studios, studioCount: d.studios.size, people: d.people, edges: d.edges, goodwill: player(d).goodwill };
}

/** The studio that takes the film on, by how likely each one is to. */
function chooseBacker(r: Rng, backers: readonly Backer[]): Backer {
  return backers[Number(pickWeighted(r, backers.map((b, n) => [String(n), b.weight])))]!;
}

function favouriteGenre(p: Reader, i: number): number {
  return topIndex(Array.from(GENRES, (_, k) => p.get(`g${k}` as Col, i)));
}

/** The fee and points a backer offers its director, colder when it trusts you less (§14.8). */
function directorTerms(d: WorldDraft, r: Rng, film: number, budget: number, friction: Backer['friction'], points: readonly [number, number]): void {
  d.films.set('dirFee', film, Math.round(budget * r.uniform(0.04, 0.06) * friction.feeMultiplier * 1000) / 1000);
  d.films.set('dirPoints', film, Math.round(Math.min(r.uniform(points[0], points[1]), friction.maxPoints) * 10) / 10);
}

/**
 * The budget is the player's call, any amount, with no list of sizes (part-00: requirements are resources, never
 * permissions). Who could back it and how likely they are comes from `pitching.ts`, said in words before you spend the quarter.
 */
export class PitchFilm extends BudgetAction {
  readonly key = 'pitch';
  readonly id: string;
  /** `animated`: the medium, not a budget gate — any budget is allowed, cheap or expensive. */
  constructor(readonly budget: number | null, readonly animated = false) { super(); this.id = animated ? 'pitch:animated' : 'pitch'; }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null { return noRoomForFilm(w); }
  describe(w: World): ActionView {
    return {
      id: this.id, group: 'directing', label: 'Pitch a film to direct, at any budget',
      detail: this.budget === null
        ? `A quarter of meetings${this.animated ? ' for an animated film' : ''}. Name any budget: the more you ask for, the harder it is to finance.`
        : `A quarter of meetings for ${this.animated ? 'an animated ' : ''}${money(this.budget)} film. Financing is ${chanceWords(pitchOdds(townOf(w), w.player.id, this.budget))}.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const budget = this.budget!;
    const i = player(d).id;
    const town = townNow(d);
    const backers = backersFor(town, i, budget);
    if (backers.length === 0) {
      d.emit('pitched', [i], { scale: 'pitch', budget, success: false, film: -1, reason: 'director_jail' });
      return;
    }
    const chance = pitchOdds(town, i, budget, backers);
    book(d, 1);
    if (!r.chance(chance)) {
      d.emit('pitched', [i], { scale: 'pitch', budget, success: false, film: -1, odds: chanceWords(chance) });
      return;
    }
    const backer = chooseBacker(r, backers);
    const studio = backer.studio;
    const film = newFilm(d, r, studio, featureKind(r, backer.kind), favouriteGenre(d.people, i), budget, -1, 0, true, this.animated);
    recordBudgetChoice(d, budget);
    d.films.set('director', film, i);
    directorTerms(d, r, film, budget, backer.friction, [4, 8]);
    if (backer.friction.finalCutAllowed && d.people.get('prestige', i) > 70) {
      d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.finalCut);
    }
    addRole(d, i, ROLE.director);
    fitToCalendar(d, film);
    const ev = d.emit('pitched', [i], { scale: 'pitch', budget, success: true, film, studio, start: d.films.get('start', film), quarters: d.films.get('quarters', film) });
    onBooked(d, -1, film, true, ev);
  }
}

export class SelfFinanceFilm extends BudgetAction {
  readonly key = 'self_finance';
  readonly id: string;
  constructor(readonly budget: number | null, readonly animated = false) { super(); this.id = animated ? 'pitch:self_finance:animated' : 'pitch:self_finance'; }
  override cost(): Cost { return { quarters: 1, money: this.budget ?? 0 }; }
  override blocked(w: World): string | null {
    return noRoomForFilm(w) ?? shortOfCash(w, this.budget) ?? (hasOpenStudio(w) ? null : 'No studio is open to put it out.');
  }
  describe(w: World): ActionView {
    const cash = w.people.get('cash', w.player.id);
    return {
      id: this.id, group: 'directing', label: this.budget === null ? 'Pay for your own film, at any budget' : `Pay for your own ${money(this.budget)} film`,
      detail: `Put your own money into your film: you name the amount, and it is what you pay to start. Complete artistic control and a guaranteed greenlight. What it earns after marketing is yours; what it doesn’t earn back, you lose. Cash: ${money(cash)}.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const budget = this.budget!;
    const i = player(d).id;
    // No outlet at all (every studio closed): outletFor falls through to studio 0, which
    // is closed, so newFilm would return -1 — refuse before charging or booking, so no
    // phantom film -1 is ever directed, calendared or booked.
    const studio = outletFor(d, r, budget);
    if (!isOpen(d.studios, studio)) {
      d.emit('pitched', [i], { scale: 'self_finance', budget, success: false, film: -1, reason: 'no_outlet' });
      return;
    }
    book(d, 1);
    // Nobody has to be talked into paying: someone only has to put it out, and the ones who handle films this size do.
    addCash(d, 'person', i, -budget);
    const film = newFilm(d, r, studio, featureKind(r, d.studios.get('kind', studio)), favouriteGenre(d.people, i), budget, -1, 0, false, this.animated);
    recordBudgetChoice(d, budget);
    d.films.set('director', film, i);
    d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.selfFinanced | FILM_FLAGS.finalCut);
    addRole(d, i, ROLE.director);
    fitToCalendar(d, film);
    const ev = d.emit('pitched', [i], { scale: 'self_finance', budget, success: true, film, studio, selfFinanced: true, start: d.films.get('start', film), quarters: d.films.get('quarters', film) });
    onBooked(d, -1, film, true, ev);
  }
}

/** Why you cannot put up this much, or null. */
function shortOfCash(w: World, budget: number | null): string | null {
  return budget !== null && w.people.get('cash', w.player.id) < budget ? `Requires ${money(budget)} in personal cash.` : null;
}

/** A sequel to a franchise the player owns, self-financed. Only the owner can make it; the studio cannot. */
export class SelfFinanceSequel extends BudgetAction {
  readonly key = 'sequel_self_finance';
  readonly id: string;
  constructor(readonly franchise: number, readonly kind: SequelKind = 'main', readonly budget: number | null = null) { super(); this.id = `${kind === 'main' ? 'sequel' : kind}:self_finance:${franchise}`; }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null {
    const fr = w.franchises, k = this.franchise;
    if (!fr.get('alive', k) || !fr.get('playerOwned', k)) return 'Not yours to make.';
    if (this.kind === 'teamup' && !crossoverMembers(w, k).length) return 'No other series has a lead to bring in.';
    const room = noRoomForFilm(w);
    if (room) return room;
    return shortOfCash(w, this.budget);
  }
  describe(w: World): ActionView {
    // Said in whole points, so a faded trace of an old weak film is not worth a warning.
    const tired = seriesWear(w, this.franchise, w.q + 6) <= -1 ? ' Its audience is tiring after weaker films, so it will likely open lower; films they like win them back over time.' : '';
    return {
      id: this.id, group: 'directing', label: this.kind === 'spinoff' ? 'Make a spin-off yourself' : this.kind === 'teamup' ? 'Bring your series together in one film' : 'Make the next sequel yourself',
      detail: `You own this franchise, so you can make the next installment without a studio.${this.kind === 'spinoff' ? ' It goes out under its own name.' : this.kind === 'teamup' ? ' The leads of your other series are asked in: more people come, and each one is another fee and another thing to go wrong.' : ''} Self-financed: ${this.budget === null ? 'you name the budget and pay it' : money(this.budget)}, and you keep the control.${tired}`,
      cost: costWords({ quarters: 1, money: this.budget ?? 0 }),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const fr = d.franchises, k = this.franchise, i = player(d).id;
    const budget = this.budget!;
    book(d, 1);
    addCash(d, 'person', i, -budget);
    const film = newSequel(d, r, k, budget, this.kind, false);
    // Unreachable via blocked() — a series you own makes its sequel with no studio behind
    // it when its studio has closed (newSequel studio -1) — but a -1 here must never be
    // directed, calendared or booked: refund the budget and stop.
    if (film < 0) { addCash(d, 'person', i, budget); return; }
    recordBudgetChoice(d, budget);
    d.films.set('director', film, i);
    d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.selfFinanced | FILM_FLAGS.finalCut);
    addRole(d, i, ROLE.director);
    fitToCalendar(d, film);
    setLastYear(d, k, yearOf(d.field('q')));
    const ev = d.emit('pitched', [i], { scale: 'sequel', budget, success: true, film, studio: fr.get('studio', k), selfFinanced: true, start: d.films.get('start', film), quarters: d.films.get('quarters', film) });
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
    return bidFor(w, this.franchise, yearOf(w.q), PLAYER);
  }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    if (!universeAlive(w, this.franchise)) return 'The franchise is dead.';
    if (w.franchises.get('playerOwned', this.franchise)) return 'Already yours.';
    if (w.people.get('cash', w.player.id) < this.price(w)) return `Requires ${money(this.price(w))} in personal cash.`;
    return null;
  }
  describe(w: World): ActionView {
    const k = this.franchise;
    const prot = familyProtectiveness(w, k);
    const subs = familyOf(w, k).length - 1;
    return {
      id: this.id, group: 'directing', label: subs ? 'Buy the whole universe from the studio' : 'Buy the franchise from the studio',
      detail: `Buy the rights outright${subs ? `, with the ${subs} series that spun off from it` : ''}. Price ${money(this.price(w))}. The studio may refuse (about ${Math.round(buyoutRefusalChance(prot) * 100)}% chance); a refusal costs only the attempt. One-way: once bought, it stays yours.`,
      cost: costWords({ quarters: 0, money: this.price(w) }),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    // The one ownership path: every sale, the player's included, goes through transferFranchise.
    transferFranchise(d, this.franchise, PLAYER, yearOf(d.field('q')), r, { playerId: player(d).id, cause: -1 });
  }
}

// ---- companies (§8.2: start one, buy one, run it, sell it) -------------------------------------

/** Found a new company of any kind, including a media group: an empty company with no films and no library, which lives on what its subsidiaries pay up. The founding cost is both the price and its capital. */
export class StartCompany extends WorldAction {
  readonly key = 'start_company';
  readonly id: string;
  constructor(readonly kind: number) { super(); this.id = `company:start:${kind}`; }
  private foundingCost(): number { return companyStartCost(this.kind); }
  override cost(): Cost { return { quarters: 0, money: this.foundingCost() }; }
  override blocked(w: World): string | null {
    if (this.kind < 0 || this.kind >= STUDIO_KINDS.length) return 'No such kind of company.';
    if (w.people.get('cash', w.player.id) < this.foundingCost()) return `Requires ${money(this.foundingCost())} in personal cash.`;
    return null;
  }
  describe(w: World): ActionView {
    const kind = STUDIO_KINDS[this.kind]!;
    const groupNote = !makesFilms(this.kind)
      ? ' It makes no films and holds no library: assign studios under it and it lives on what they pay up.'
      : ' Its slate, its library and its payout are yours.';
    return {
      id: this.id, group: 'company', label: `Found ${withArticle(kind.name)}`,
      detail: `Start your own ${kind.name}. You put up ${money(this.foundingCost())} as its capital and it starts with that cash.${groupNote} Cash: ${money(w.people.get('cash', w.player.id))}.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft): void {
    foundCompany(d, this.kind, yearOf(d.field('q')), { playerId: player(d).id, cause: -1 });
  }
}

/** Buy any company outright, at the price-scaled chance in company_sale.ts. No directing requirement, no binary gate, and no film-making gate: a media group buys the same way, with its whole subtree. */
export class BuyStudio extends WorldAction {
  readonly key = 'buy_company';
  readonly id: string;
  constructor(readonly studio: number) { super(); this.id = `company:buy:${studio}`; }
  /** The company priced once (game/company.ts): the player offers its value, at the flipper-adjusted chance. */
  private quote(w: World): { company: Company; price: number; chance: number } {
    const company = Company.forRow(w, this.studio);
    const price = company.bidAt(PLAYER, company.worth(yearOf(w.q), w.seed), w.seed);
    return { company, price, chance: company.saleChanceAt(price, price, companyFlips(w.player.tendencies)) };
  }
  override cost(w: World): Cost { return { quarters: 0, money: this.quote(w).price }; }
  override blocked(w: World): string | null {
    // A player-owned studio's whole chain is player-owned (company_sale.ts moves subtrees whole),
    // so a studio that is not yours can be neither above nor below one of yours.
    if (isPlayerOwned(w.studios, this.studio)) return 'Already yours.';
    const { price } = this.quote(w);
    if (w.people.get('cash', w.player.id) < price) return `Requires ${money(price)} in personal cash.`;
    return null;
  }
  describe(w: World): ActionView {
    const name = studioName(w.seed, this.studio);
    const { company, price, chance } = this.quote(w);
    return {
      id: this.id, group: 'company', label: `Buy ${name}`,
      detail: `Buy the ${company.kindName} outright${subsWords(company)}, cash, library and universes included, for ${money(price)}. The sale goes through about ${Math.round(chance * 100)}% of the time at this price; a higher offer would do better. A refusal costs only the attempt.${regulatorWords(w, PLAYER, this.studio)}`,
      cost: costWords({ quarters: 0, money: price }),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    // The one ownership path: every company sale, the player's included, goes through transferStudio.
    const res = transferStudio(d, this.studio, PLAYER, yearOf(d.field('q')), r, { playerId: player(d).id, cause: -1, seed: d.field('seed'), flips: companyFlips(player(d).tendencies) });
    if (res === 'sold') tally(d, { companiesBought: 1 });
  }
}

/**
 * What the regulator would make of this deal (game/antitrust.ts), as a line for the action's detail: nothing when the
 * deal barely moves the market, else the chance it is blocked after the seller agrees and how concentrated it leaves
 * the business. Said by the lawyers who would file it.
 */
function regulatorWords(w: World, buyer: number, studio: number): string {
  const review = reviewDeal(w, w.seed, buyer, studio);
  if (review.chance < 0.05) return '';
  return ` The lawyers warn the regulator may block it (about ${Math.round(review.chance * 100)}%): it would leave the film business with a concentration index of ${Math.round(review.hhi * 10000)}, ${Math.round(review.delta * 10000)} points higher.`;
}

/** ", with the N companies under it" for a company that has subsidiaries. */
function subsWords(company: Company): string {
  const subs = company.subsidiaries.length;
  return subs ? `, with the ${subs} ${subs === 1 ? 'company' : 'companies'} under it` : '';
}

/** Sell a studio you own to the best NPC buyer, at the same price-scaled chance. The proceeds are yours. */
export class SellCompany extends WorldAction {
  readonly key = 'sell_company';
  readonly id: string;
  constructor(readonly studio: number) { super(); this.id = `company:sell:${studio}`; }
  private best(w: World): { buyer: number; bid: number } | null {
    return bestBuyerForStudio(w, this.studio, yearOf(w.q), w.seed);
  }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    if (!isPlayerOwned(w.studios, this.studio)) return 'Not yours to sell.';
    if (!this.best(w)) return 'No studio will pay for it right now.';
    return null;
  }
  describe(w: World): ActionView {
    const best = this.best(w);
    const name = studioName(w.seed, this.studio);
    // describe runs for blocked actions too, so a studio nobody will pay for still needs a line.
    if (!best) return { id: this.id, group: 'company', label: `Sell ${name}`, detail: `No studio will pay for ${name} right now.`, cost: 'free' };
    const company = Company.forRow(w, this.studio);
    const chance = company.saleChanceAt(best.bid, company.value(yearOf(w.q), w.seed));
    return {
      id: this.id, group: 'company', label: `Sell ${name}`,
      detail: `Sell ${name} to ${studioName(w.seed, best.buyer)} for ${money(best.bid)}. The sale goes through about ${Math.round(chance * 100)}% of the time at this price; a refusal costs only the attempt, and it stays yours.${regulatorWords(w, best.buyer, this.studio)}`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const best = bestBuyerForStudio(d, this.studio, yearOf(d.field('q')), d.field('seed'));
    if (!best) return;
    const res = transferStudio(d, this.studio, best.buyer, yearOf(d.field('q')), r, { playerId: player(d).id, cause: -1, seed: d.field('seed') });
    if (res === 'sold') tally(d, { companiesSold: 1 });
  }
}

/**
 * Close a studio you own, at any time — the player's half of the NPC loss-cutting in
 * yearly.ts: an insolvent NPC studio is now offered for distressed sale before it closes,
 * so the player can likewise cut a studio of theirs on purpose, through the same
 * closeSubsidiary the NPC yearly review uses (game/owner_closure.ts), with the same
 * consequences and the same choices. Unlike LetStudioClose (insolvency.ts), which only
 * answers an insolvency ask, this needs no shortfall: a solvent but losing studio can be
 * cut on purpose. The disposition defaults to keeping the assets at the studio's owner
 * and letting that owner assume the debt; a studio you own directly has no parent to keep
 * anything or assume anything, so a keep there falls back to selling what can be sold
 * and leaving the debt to closure resolution — the old closeStudio behaviour. It counts
 * as a let-close on the owner's row only when the studio had an NPC owner, which a studio
 * of yours never does.
 */
export class CloseCompany extends WorldAction {
  readonly key = 'close_company';
  readonly id: string;
  constructor(
    readonly studio: number,
    readonly disposition: AssetDisposition = 'keep',
    readonly destination: number = -1,
    readonly assumeDebt: boolean = true,
  ) { super(); this.id = `company:close-now:${studio}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    if (!isPlayerOwned(w.studios, this.studio)) return 'Not yours to close.';
    if (!isOpen(w.studios, this.studio)) return 'It is already closed.';
    return null;
  }
  describe(w: World): ActionView {
    const name = studioName(w.seed, this.studio);
    const { debt, worth } = studioShortfall(w, this.studio, w.seed, yearOf(w.q));
    const owner = ownerOf(w.studios, this.studio);
    return {
      id: this.id, group: 'company', label: `Close ${name}`,
      detail: `Close ${name} on purpose: its unmade films fall through, its series and companies under it are ${this.disposition === 'keep' && owner >= 0 ? `kept by ${studioName(w.seed, owner)}` : this.disposition === 'keep' ? 'sold or ended' : this.disposition === 'sell' ? 'sold or ended' : 'ended or freed'}, its library (worth about ${money(worth)} against ${money(debt)} owed) ${this.disposition === 'keep' && owner >= 0 ? 'moves with them' : 'is discarded'}${this.assumeDebt && owner >= 0 ? `, and ${studioName(w.seed, owner)} takes on its debt` : ', and its debt is left to closure resolution'}. A costly studio you would rather cut than sell.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    if (!isPlayerOwned(d.studios, this.studio) || !isOpen(d.studios, this.studio)) return;
    const owner = ownerOf(d.studios, this.studio);
    closeSubsidiary(d, this.studio, owner, yearOf(d.field('q')), d.field('seed'), {
      assets: this.disposition,
      destination: this.destination,
      assumeDebt: owner >= 0 && this.assumeDebt,
    });
  }
}

/**
 * Invest in a studio's tech (game/tech.ts): the same spend an NPC studio's yearly
 * books make, on the same terms — half the kind's starting cash, split across
 * distribution, production, marketing and merchandising (lowest track first), about
 * +0.25 on each track when all four have room. A studio that never invests decays
 * a little every year the world moves on, so this is maintenance as much as
 * improvement: better rights share, films that perform at their full budget and
 * marketing, stronger merch. The cash comes from the studio, not from you.
 */
export class InvestTech extends WorldAction {
  readonly key = 'invest_tech';
  readonly id: string;
  constructor(readonly studio: number) { super(); this.id = `company:invest-tech:${studio}`; }
  private price(studios: { get(c: 'kind', i: number): number }): number {
    return playerTechInvestPrice(STUDIO_KINDS[studios.get('kind', this.studio)]?.startCash ?? 0);
  }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    if (!isPlayerOwned(w.studios, this.studio)) return 'Not your studio.';
    if (!isOpen(w.studios, this.studio)) return 'It is already closed.';
    const price = this.price(w.studios);
    if (w.studios.get('cash', this.studio) < price) return `Your studio only has ${money(w.studios.get('cash', this.studio))}.`;
    return null;
  }
  describe(w: World): ActionView {
    const name = studioName(w.seed, this.studio);
    const t = w.studios;
    const tech = (c: 'techDist' | 'techProd' | 'techMkt' | 'techMerch'): string => `${Math.round(t.get(c, this.studio) * 100)}%`;
    return {
      id: this.id, group: 'company', label: `Invest in tech at ${name}`,
      detail: `Spend ${money(this.price(w.studios))} from ${name}'s cash on distribution, production, marketing and merchandising tech (about +0.25 on each track that has room): a bigger share of the gross, films that perform at their full budget and marketing, stronger merch. Tech decays every year, so a studio that stops investing falls behind. Current levels — distribution ${tech('techDist')}, production ${tech('techProd')}, marketing ${tech('techMkt')}, merchandising ${tech('techMerch')}. Studio cash: ${money(w.studios.get('cash', this.studio))}.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft): void {
    if (!isPlayerOwned(d.studios, this.studio) || !isOpen(d.studios, this.studio)) return;
    const price = this.price(d.studios);
    if (d.studios.get('cash', this.studio) < price) return;
    addCash(d, 'studio', this.studio, -price);
    investTech(d, this.studio, price);
  }
}

/** Have one of your studios buy another studio outright, with the buyer's own cash, at the price-scaled chance in company_sale.ts. A studio short on cash may borrow the shortfall to its uncapped bid under the shared debt rules (game/debt.ts planAcquisitionBorrow): gain at least 1.1, utilisation under 50%, debt service covered by library plus film profit, at most one acquisition borrow a studio per year, and a score against the studio's goal that learns from past buys. A failed sale repays the borrowed cash at once, the same quarter, with no interest for the idle period. */
export class AcquireCompany extends WorldAction {
  readonly key = 'acquire_company';
  readonly id: string;
  constructor(readonly buyer: number, readonly studio: number) { super(); this.id = `company:acquire:${buyer}:${studio}`; }
  /**
   * The uncapped bid, not the cash-capped one: this is the price the buyer offers,
   * borrowing the shortfall when it must. The cash-capped bid always equals the cash
   * in hand, so comparing cash to it could never find a shortfall to borrow for.
   * At sale time the capped bid is recomputed after the borrow, when cash covers
   * this price, so the sale itself still pays this price.
   */
  private price(w: World): number {
    return companyBidUncapped(w, this.studio, yearOf(w.q), this.buyer, w.seed);
  }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    if (!isPlayerOwned(w.studios, this.buyer)) return 'Not your studio.';
    if (isPlayerOwned(w.studios, this.studio)) return 'Already yours.';
    if (this.buyer === this.studio || isAbove(w.studios, this.buyer, this.studio) || isAbove(w.studios, this.studio, this.buyer)) return 'Buying it would put your own studio under itself.';
    if (this.price(w) <= 0) return `${studioName(w.seed, this.buyer)} would not do better with ${studioName(w.seed, this.studio)}.`;
    // Cash never blocks: a studio short on cash bids only the cash it has (the capped
    // bid in company_sale.ts), and borrowing the shortfall is decided in apply(), not
    // here. Blocking on cash would have killed every lowball cash bid, which is how
    // studios bought before borrowing existed.
    return null;
  }
  describe(w: World): ActionView {
    const buyerName = studioName(w.seed, this.buyer);
    const name = studioName(w.seed, this.studio);
    const company = Company.forRow(w, this.studio);
    const price = this.price(w);
    const chance = company.saleChanceAt(price, company.value(yearOf(w.q), w.seed), companyFlips(w.player.tendencies));
    const short = price - w.studios.get('cash', this.buyer);
    return {
      id: this.id, group: 'company', label: `Have ${buyerName} buy ${name}`,
      detail: `${buyerName} buys the ${company.kindName} outright${subsWords(company)}, cash, library and universes included, for ${money(price)}. It pays from its own cash, borrowing the shortfall on the shared debt terms when the acquisition plan allows it (gain at least 1.1, utilisation under 50%, debt service covered, scored against its goal); otherwise it bids only the cash it has. The sale goes through about ${Math.round(chance * 100)}% of the time at the full price, less on a cash-only bid; a refusal costs only the attempt, and ${name} would sit under ${buyerName}. Buyer cash: ${money(w.studios.get('cash', this.buyer))}.${short > 0 ? ` Short ${money(short)}.` : ''}${regulatorWords(w, this.buyer, this.studio)}`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const year = yearOf(d.field('q'));
    const seed = d.field('seed');
    const price = companyBidUncapped(d, this.studio, year, this.buyer, seed);
    // Borrow only the shortfall to the uncapped bid, only when the plan allows it, and
    // only for this sale: if the sale does not go through, the borrowed cash is repaid
    // at once, in the same quarter, so no interest is ever charged on money that sat idle.
    let borrowed = 0;
    if (d.studios.get('cash', this.buyer) < price) {
      const plan = planAcquisitionBorrow(d, this.buyer, this.studio, year, seed, worldBooks(seed).interest);
      if (plan.allowed && plan.amount > 0) {
        const prof = studioProfile(d, this.buyer, year, seed);
        const loan = negotiateLoan(prof, plan.amount, worldBooks(seed).interest, year);
        borrow(d, 'studio', this.buyer, plan.amount, { year, years: loan.years, rate: loan.rate });
        borrowed = plan.amount;
        d.studios.set('acqYear', this.buyer, year);
        // The same event a studio borrowing for its slate logs (market.ts), so the log names the borrower.
        d.emit('studio_borrowed', studioActors(d.studios, this.buyer, player(d).id), { studio: this.buyer, year, amount: Math.round(borrowed * 1000) / 1000, debt: Math.round(d.studios.get('debt', this.buyer) * 1000) / 1000, due: loan.due });
      }
    }
    const res = transferStudio(d, this.studio, this.buyer, year, r, { playerId: player(d).id, cause: -1, seed, flips: companyFlips(player(d).tendencies) });
    if (res === 'sold') tally(d, { companiesBought: 1 });
    else if (borrowed > 0) {
      const paid = repay(d, 'studio', this.buyer, borrowed);
      d.emit('repaid', studioActors(d.studios, this.buyer, player(d).id), { studio: this.buyer, amount: Math.round(paid * 1000) / 1000, debt: Math.round(d.studios.get('debt', this.buyer) * 1000) / 1000 });
    }
  }
}

/**
 * Assign a studio's parent: put one of your studios under another of your studios. This is the
 * first-class consolidation move, free and with no roll. Validation is by entity id only: the
 * child id against the parent id, and the owner chain walked by id with isAbove/ownerOf. No name,
 * kind, or other field is ever checked. A studio cannot go under itself, or under its descendant
 * (which would loop the chain); going under an ancestor just moves it up the chain, so that is
 * allowed.
 */
export class AssignParent extends WorldAction {
  readonly key = 'assign_parent';
  readonly id: string;
  constructor(readonly studio: number, readonly parent: number) { super(); this.id = `company:assign-parent:${studio}:${parent}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    if (!isPlayerOwned(w.studios, this.studio) || !isPlayerOwned(w.studios, this.parent)) return 'Both must be companies you own.';
    if (this.studio === this.parent) return 'A studio cannot be its own parent.';
    if (isAbove(w.studios, this.studio, this.parent)) return 'Assigning it there would put your own studio under itself.';
    if (w.studios.get('owner', this.studio) === this.parent + 1) return `Already under ${studioName(w.seed, this.parent)}.`;
    return null;
  }
  describe(w: World): ActionView {
    const parentName = studioName(w.seed, this.parent);
    const name = studioName(w.seed, this.studio);
    return {
      id: this.id, group: 'company', label: `Assign ${name}’s parent to ${parentName}`,
      detail: `${name} becomes a subsidiary of ${parentName}: no cash moves, no sale to win. Its payout flows up to ${parentName}, its taste drifts toward ${parentName}, and selling ${parentName} sells it too. Use it to consolidate, to re-parent a studio under a different parent, or to build whatever chain you want, as long as it does not loop.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    reparentStudio(d, this.parent, this.studio, yearOf(d.field('q')), { playerId: player(d).id, cause: -1 });
  }
}

/** Greenlight a film under your own studio: the studio pays the budget, you direct it. */
export class StudioFilm extends BudgetAction {
  readonly key = 'company_film';
  readonly id: string;
  constructor(readonly studio: number, readonly budget: number | null = null, readonly animated = false) { super(); this.id = animated ? `company:film:${studio}:animated` : `company:film:${studio}`; }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null {
    if (!isPlayerOwned(w.studios, this.studio)) return 'Not your studio.';
    if (!makesFilms(w.studios.get('kind', this.studio))) return 'A media group makes no films; greenlight at one of its studios.';
    const room = noRoomForFilm(w);
    if (room) return room;
    if (this.budget !== null && w.studios.get('cash', this.studio) < this.budget) return `Your studio only has ${money(w.studios.get('cash', this.studio))}.`;
    return null;
  }
  describe(w: World): ActionView {
    const name = studioName(w.seed, this.studio);
    return {
      id: this.id, group: 'company', label: this.budget === null ? `Greenlight a film at ${name}` : `Greenlight a ${money(this.budget)} film at ${name}`,
      detail: this.budget === null
        ? `A film under your own studio, at any budget you name: the studio pays it, you direct it, and its profit is the studio's. Studio cash: ${money(w.studios.get('cash', this.studio))}.`
        : `A film under your own studio: the studio pays ${money(this.budget)}, you direct it, and its profit is the studio's. Studio cash: ${money(w.studios.get('cash', this.studio))}.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const budget = this.budget!;
    const i = player(d).id;
    const studio = this.studio;
    // Unreachable via blocked() — closeStudio clears playerOwned, so a closed studio is
    // never yours to greenlight at — but a -1 from newFilm must never be directed,
    // calendared or booked: stop before charging the studio or booking the quarter.
    if (!isOpen(d.studios, studio)) return;
    book(d, 1);
    // The studio pays the making when the film comes out (production.ts release), as every studio film is paid.
    const film = newFilm(d, r, studio, featureKind(r, d.studios.get('kind', studio)), favouriteGenre(d.people, i), budget, -1, 0, true, this.animated);
    recordBudgetChoice(d, budget);
    d.films.set('director', film, i);
    d.films.set('dirFee', film, Math.round(budget * 0.05 * 1000) / 1000);
    d.films.set('dirPoints', film, 5);
    if (d.people.get('prestige', i) > 70) d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.finalCut);
    addRole(d, i, ROLE.director);
    fitToCalendar(d, film);
    const ev = d.emit('pitched', [i], { scale: 'company_film', budget, success: true, film, studio, start: d.films.get('start', film), quarters: d.films.get('quarters', film) });
    onBooked(d, -1, film, true, ev);
  }
}

// ---- owner interference (company-level defaults, with the player as boss) ----------------------

/**
 * Owner interference: what the boss of a studio you own can do to a film they are not
 * directing themselves. Every one of these goes through the exact code path an NPC studio
 * uses — orderRewrite for a script note (the same function the quarterly loop calls when a
 * studio gives a note, and HireWriter calls for your own films), fireDirector /
 * replaceDirector for sacking a director (the same replacement the quarterly loop makes,
 * on the same fireChance / fireFactorsFor grounds), killProject for shelving one (the same
 * death the loop gives a project whose momentum dies), studioRecast for refilling a cast
 * (the same refill the quarterly casting pass runs), setBudget for its money — so the
 * consequences, chance rolls, trust changes and history events match whichever side acts.
 * The one stored trust channel is the player's own goodwill: an NPC director's trust is
 * derived from their prestige, not stored, so interference with them lands on the film
 * (script, momentum, budget, stage, director) and on the log, not on a trust number.
 * A film you direct yourself takes director actions (HireWriter, PolishScript), not these.
 */
function ownedFilm(w: World, film: number): string | null {
  if (!isPlayerOwned(w.studios, w.films.get('studio', film))) return 'Not your studio.';
  return null;
}

/**
 * The boss tries to sack a film's director, at the studio's own fireChance read with the
 * boss's firing rate (game/tendencies.ts). On success the director's affinity toward the boss
 * falls, more the higher that rate, and the named `candidate` takes over (or the studio picks
 * one, fireDirector, when none is named). On failure the row sours the production: −0.05
 * momentum, plus up to another −0.05 by how many directors the boss has already sacked.
 */
function bossFires(d: WorldDraft, r: Rng, film: number, candidate = -1): void {
  const f = d.films;
  const t = player(d).tendencies;
  const chance = fireChance(fireFactorsFor(d, film, fireRate(t)));
  const ok = r.chance(chance);
  recordInterference(d, { fireAttempts: 1, fires: ok ? 1 : 0 });
  const dir = f.get('director', film);
  if (ok) {
    if (dir >= 0) nudge(d.edges, dir, player(d).id, -(5 + 5 * fireRate(t)), yearOf(d.field('q')));
    if (candidate >= 0) replaceDirector(d, film, candidate);
    else fireDirector(d, film, r);
    return;
  }
  setMomentum(d, film, clamp(f.get('momentum', film) - 0.05 - failedFiringExtraMomentum(t.fires), 0.1, 0.98));
  d.emit('director_fire_failed', [player(d).id, dir], { film, studio: f.get('studio', film), chance: Math.round(chance * 100) / 100, ...(candidate >= 0 ? { candidate } : {}) });
}

/** Why the boss cannot sack this film's director now; null when they can. */
function fireBlocked(w: World, film: number): string | null {
  const owned = ownedFilm(w, film);
  if (owned) return owned;
  if (w.films.get('stage', film) !== STAGE.development) return 'Only a project still in development can change director.';
  const dir = w.films.get('director', film);
  if (dir < 0) return 'It has no director.';
  if (dir === w.player.id) return 'You direct this one — you cannot sack yourself as boss.';
  return null;
}

/** Give a film at your own studio a script note: order a rewrite, as its boss. */
export class OwnerScriptNote extends WorldAction {
  readonly key = 'owner_note';
  readonly id: string;
  constructor(readonly film: number, readonly writer: number) { super(); this.id = `owner:note:${film}:${writer}`; }
  override cost(w?: World): Cost { return { quarters: w && writesOwnDraft(w, this.film, this.writer) ? 1 : 0, money: 0 }; }
  override blocked(w: World): string | null {
    const owned = ownedFilm(w, this.film);
    if (owned) return owned;
    const stage = w.films.get('stage', this.film);
    if (stage !== STAGE.development && stage !== STAGE.casting) return 'The film is past the point of script notes.';
    if (w.films.get('director', this.film) === w.player.id) return 'You direct this one — rewrite it yourself, not as its boss.';
    return writerBlocked(w, this.film, this.writer);
  }
  describe(w: World): ActionView {
    const self = this.writer === w.player.id;
    const title = titleOf(w, this.film);
    const fee = self ? 0 : writerFee(w.people.get('craft', this.writer), w.films.get('budget', this.film));
    return {
      id: this.id, group: 'company', label: self ? `Give ${title} a script note: write the new draft yourself` : `Give ${title} a script note: ${personName(w.seed, this.writer)} rewrites it`,
      detail: `As boss you order the rewrite, grounded in you — your craft, prestige and standing — and in who writes it: a better writer usually does better, but a draft can still come back worse, and momentum moves on its own reading. ${!self ? `Their fee (${money(fee)}) goes on the budget.` : writesOwnDraft(w, this.film, this.writer) ? 'Your draft takes your quarter.' : 'You write it as part of getting the film ready.'}`,
      cost: self ? costWords(this.cost(w)) : 'their fee, on the budget',
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    if (writesOwnDraft(d, this.film, this.writer)) book(d, 1);
    recordInterference(d);
    orderRewrite(d, r, this.film, this.writer, player(d).id);
  }
}

/** Fire the director off a project in development at your own studio, as its boss. */
export class OwnerFireDirector extends WorldAction {
  readonly key = 'owner_fire';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `owner:fire:${film}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null { return fireBlocked(w, this.film); }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    const dir = w.films.get('director', this.film);
    return {
      id: this.id, group: 'company', label: `Fire ${personName(w.seed, dir)} from ${title}`,
      detail: 'As boss you sack the director — the same percentage chance the studio would take on its own, from trust, momentum, script, package strength, budget and standing. If it fails, the row sours the production.',
      cost: 'a bruised production if it fails',
    };
  }
  apply(d: WorldDraft, r: Rng): void { bossFires(d, r, this.film); }
}

/** Replace the director of a project in development at your own studio with someone you name. */
export class OwnerReplaceDirector extends WorldAction {
  readonly key = 'owner_replace';
  readonly id: string;
  constructor(readonly film: number, readonly person: number) { super(); this.id = `owner:replace:${film}:${person}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    const held = fireBlocked(w, this.film);
    if (held) return held;
    const dir = w.films.get('director', this.film);
    if (!(this.person >= 0 && this.person < w.people.count)) return 'No such person.';
    if (this.person === w.player.id) return 'Direct it yourself through a studio film instead.';
    if (this.person === dir) return 'They already direct it.';
    if (!(w.people.get('role', this.person) & ROLE.director)) return 'They do not direct.';
    if (!living(w.people, this.person)) return 'They are not working.';
    return null;
  }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    const dir = w.films.get('director', this.film);
    return {
      id: this.id, group: 'company', label: `Replace ${personName(w.seed, dir)} on ${title} with ${personName(w.seed, this.person)}`,
      detail: 'As boss you sack the director and name the replacement — the same percentage chance the studio would take on its own. If it fails, the row sours the production and the director stays.',
      cost: 'a bruised production if it fails',
    };
  }
  apply(d: WorldDraft, r: Rng): void { bossFires(d, r, this.film, this.person); }
}

/** Kill a project in development or casting at your own studio: shelve it for good. */
export class OwnerKillProject extends WorldAction {
  readonly key = 'owner_kill';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `owner:kill:${film}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    const owned = ownedFilm(w, this.film);
    if (owned) return owned;
    const stage = w.films.get('stage', this.film);
    if (stage !== STAGE.development && stage !== STAGE.casting) return 'Only a project still in development or casting can be killed.';
    return null;
  }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    return {
      id: this.id, group: 'company', label: `Kill ${title}`,
      detail: 'As boss you shelve the project: it dies, its cast and director are freed when it settles, and the death is in its history. Money already spent stays spent.',
      cost: 'the project',
    };
  }
  apply(d: WorldDraft): void {
    recordInterference(d, { kills: 1 });
    killProject(d, this.film, 'owner', player(d).id);
  }
}

/** Change the budget of a project in development or casting at your own studio. */
export class OwnerSetBudget extends BudgetAction {
  readonly key = 'owner_budget';
  readonly id: string;
  constructor(readonly film: number, readonly budget: number | null = null) { super(); this.id = `owner:budget:${film}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    const owned = ownedFilm(w, this.film);
    if (owned) return owned;
    const stage = w.films.get('stage', this.film);
    if (stage !== STAGE.development && stage !== STAGE.casting) return 'The budget is set once the film is cast.';
    if (this.budget === null || this.budget <= 0) return 'Name a budget.';
    if (this.budget === w.films.get('budget', this.film)) return 'That is already its budget.';
    const rise = this.budget - w.films.get('budget', this.film);
    if (rise > 0) {
      const purse = paidYourself(w.films.get('honours', this.film)) ? w.people.get('cash', w.player.id) : w.studios.get('cash', w.films.get('studio', this.film));
      const whose = paidYourself(w.films.get('honours', this.film)) ? 'You only have' : `Your studio only has`;
      if (purse < rise) return `${whose} ${money(purse)} to cover the rise.`;
    }
    return null;
  }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    const old = w.films.get('budget', this.film);
    const purse = paidYourself(w.films.get('honours', this.film)) ? 'you pay the rise' : 'the studio pays the rise';
    const back = paidYourself(w.films.get('honours', this.film)) ? 'the saving comes back to you' : 'the saving goes back to the studio';
    return {
      id: this.id, group: 'company', label: `Set ${title}'s budget to ${this.budget === null ? '…' : money(this.budget)}`,
      detail: `As boss you move the budget from ${money(old)}${this.budget === null ? '' : this.budget > old ? ` to ${money(this.budget)} — ${purse}` : ` to ${money(this.budget)} — ${back}`}. A re-budget shakes the package a little.`,
      cost: 'a little momentum',
    };
  }
  apply(d: WorldDraft): void {
    const f = d.films;
    const studio = f.get('studio', this.film);
    const old = f.get('budget', this.film);
    // A film you financed yourself you paid for up front, so the rise comes out of your pocket now and a cut comes
    // back now. A studio film is paid at its release (production.ts), at whatever its budget is then.
    if (paidYourself(f.get('honours', this.film))) addCash(d, 'person', player(d).id, old - this.budget!);
    setBudget(d, this.film, this.budget!);
    setMomentum(d, this.film, clamp(f.get('momentum', this.film) - 0.03, 0.1, 0.98));
    recordBudgetChoice(d, this.budget!);
    recordInterference(d);
    d.emit('budget_changed', [player(d).id], { film: this.film, studio, oldBudget: Math.round(old * 1000) / 1000, budget: this.budget });
  }
}

/** Move the release date of a film shooting or in post at your own studio, a quarter at a time. */
export class OwnerShiftRelease extends WorldAction {
  readonly key = 'owner_release';
  readonly id: string;
  constructor(readonly film: number, readonly delta: number) { super(); this.id = `owner:release:${film}:${delta}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    const owned = ownedFilm(w, this.film);
    if (owned) return owned;
    const stage = w.films.get('stage', this.film);
    if (stage !== STAGE.shooting && stage !== STAGE.post) return 'Only a film shooting or in post has a release date to move.';
    if (w.films.get('release', this.film) + this.delta <= w.q) return 'That would put its release in the past.';
    return null;
  }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    return {
      id: this.id, group: 'company', label: this.delta > 0 ? `Delay ${title} by a quarter` : `Bring ${title} forward by a quarter`,
      detail: `As boss you move its release ${this.delta > 0 ? 'later' : 'earlier'} by one quarter. It still releases only once it is in post.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    const f = d.films;
    f.set('release', this.film, f.get('release', this.film) + this.delta);
    recordInterference(d);
    d.emit('release_shifted', [player(d).id], { film: this.film, studio: f.get('studio', this.film), release: f.get('release', this.film), delta: this.delta });
  }
}

/** Recast a cast film at your own studio now, instead of waiting for the quarterly casting pass. */
export class OwnerRecast extends WorldAction {
  readonly key = 'owner_recast';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `owner:recast:${film}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    const owned = ownedFilm(w, this.film);
    if (owned) return owned;
    const stage = w.films.get('stage', this.film);
    if (stage !== STAGE.booked && stage !== STAGE.shooting) return 'Only a cast film still shooting can be recast.';
    if (!filmNeedsRecast(w, this.film)) return 'Nothing on it needs recasting.';
    return null;
  }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    return {
      id: this.id, group: 'company', label: `Recast ${title}`,
      detail: 'As boss you run the studio’s usual recast pass on this film now — the same refill the quarterly casting pass runs for vacant parts and a missing director — instead of waiting for it.',
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    const offered = studioRecast(d, d.field('seed'), this.film);
    recordInterference(d);
    presentOffers(d, offered);
  }
}

/** The strategy settings an owner can set on a studio: its risk-appetite shift, cautious to bold. */
export const OWNER_STRATEGY_SHIFTS = [-0.4, -0.2, 0, 0.2, 0.4] as const;

/** Set a studio you own's slate strategy: how bold its greenlights run. */
export class OwnerSetStrategy extends WorldAction {
  readonly key = 'owner_strategy';
  readonly id: string;
  constructor(readonly studio: number, readonly shift: number) { super(); this.id = `owner:strategy:${studio}:${shift}`; }
  override cost(): Cost { return { quarters: 0, money: 0 }; }
  override blocked(w: World): string | null {
    if (!isPlayerOwned(w.studios, this.studio)) return 'Not your studio.';
    // A media group has no slate of its own, but its strategy is the strategy of the
    // studios under it: setting it fans out to every film-making subsidiary below.
    // riskShift is stored as f32, so compare at that precision: 0.2 reads back as 0.2000000030.
    if (!makesFilms(w.studios.get('kind', this.studio))) {
      const subs = Company.forRow(w, this.studio).subsidiaries.filter((c) => c.makesFilms);
      if (subs.length === 0) return 'A media group with no studios has no slate to steer.';
      if (subs.every((c) => w.studios.get('riskShift', c.id) === Math.fround(this.shift))) return 'That is already its strategy.';
      return null;
    }
    if (w.studios.get('riskShift', this.studio) === Math.fround(this.shift)) return 'That is already its strategy.';
    return null;
  }
  describe(w: World): ActionView {
    const name = studioName(w.seed, this.studio);
    const word = this.shift > 0 ? 'bolder' : this.shift < 0 ? 'more cautious' : 'back to its usual appetite';
    const isGroup = !makesFilms(w.studios.get('kind', this.studio));
    return {
      id: this.id, group: 'company', label: `Set ${name} ${word}`,
      detail: isGroup
        ? `Sets the same strategy at every studio under ${name}: moves each one's risk appetite by ${this.shift > 0 ? '+' : ''}${this.shift}. A bolder studio greenlights harder packages and gives a troubled project more rope, a cautious one waits for safer packages and pulls the plug sooner. Genre taste, marketing and distribution stay each studio's own.`
        : `Moves its risk appetite by ${this.shift > 0 ? '+' : ''}${this.shift}: a bolder studio greenlights harder packages and gives a troubled project more rope, a cautious one waits for safer packages and pulls the plug sooner. Genre taste, marketing and distribution stay its own.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    // A group's strategy fans out to its film-making subsidiaries (and is recorded on
    // the group's own row too, so its status shows what its studios run); a studio's
    // strategy is just its own.
    const targets = makesFilms(d.studios.get('kind', this.studio))
      ? [this.studio]
      : Company.forRow(d, this.studio).subsidiaries.filter((c) => c.makesFilms).map((c) => c.id);
    for (const t of targets) d.studios.set('riskShift', t, this.shift);
    d.studios.set('riskShift', this.studio, this.shift);
    d.emit('strategy_set', [player(d).id], { studio: this.studio, riskShift: this.shift, ...(targets.length > 1 ? { subsidiaries: targets } : {}) });
  }
}

/** The best working directors by craft, for naming a replacement. */
function directorsForHire(w: World, count: number): number[] {
  const p = w.people;
  return livingWith(w.living, ROLE.director).filter((k) => living(p, k))
    .sort((a, b) => p.get('craft', b) - p.get('craft', a) || a - b).slice(0, count);
}

export class DevelopProject extends BudgetAction {
  readonly key = 'develop_project';
  readonly id: string;
  constructor(readonly budget: number | null, readonly animated = false) { super(); this.id = animated ? 'develop:project:animated' : 'develop:project'; }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null { return freeNow(w) ? null : bookedWhy(w); }
  describe(): ActionView {
    return {
      id: this.id, group: 'directing', label: 'Develop a script for a film of any budget',
      detail: `Spend a quarter writing and optioning an original script${this.budget === null ? '. Name the budget you are writing it for' : ` for a ${money(this.budget)} film`}. Enters your development slate to polish and package for greenlight.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const budget = this.budget!;
    const i = player(d).id;
    const craft = d.people.get('craft', i);
    const backers = backersFor(townNow(d), i, budget);
    if (backers.length === 0) {
      d.emit('pitched', [i], { scale: 'develop', budget, success: false, film: -1, reason: 'director_jail' });
      return;
    }
    book(d, 1);
    const backer = chooseBacker(r, backers);
    const studio = backer.studio;
    const frict = backer.friction;
    const film = newFilm(d, r, studio, featureKind(r, backer.kind), favouriteGenre(d.people, i), budget, -1, 0, false, this.animated);
    recordBudgetChoice(d, budget);
    d.films.set('stage', film, STAGE.development);
    d.films.set('director', film, i);
    d.films.set('writer', film, i);
    addRole(d, i, ROLE.writer);
    setScript(d, film, clamp(55 + 0.3 * craft + r.gauss(0, 8), 20, 95));
    const momentumBase = 0.70 + 0.15 * (craft / 100);
    const momentumDrag = frict.effectiveTrust < 0 ? (-frict.effectiveTrust / 100) : 0;
    setMomentum(d, film, clamp(momentumBase - momentumDrag + r.gauss(0, 0.04), 0.35, 0.95));
    directorTerms(d, r, film, budget, frict, [5, 9]);
    addRole(d, i, ROLE.director);
    d.emit('pitched', [i], { scale: 'develop', budget, success: true, film, studio, stage: 'development' });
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
    const moved = changeScript(d, this.film, gain);
    setMomentum(d, this.film, clamp(f.get('momentum', this.film) + 0.12, 0.1, 0.98));
    d.emit('script_note', [i], { film: this.film, choice: 'polish', scriptDelta: Math.round(moved), goodwillDelta: 0 });
  }
}



/** Option a source for a film of yours still in development (part-09 §9.4): you name the source, pay the rights ceiling from your own money, and the project gains momentum from the source's pull. The source is named when you perform it, like a budget — ChoiceView.source. */
export class OptionSource extends WorldAction {
  readonly key = 'option_source';
  readonly id: string;
  constructor(readonly film: number, readonly source: string | null = null) { super(); this.id = `develop:option:${film}`; }
  override cost(): Cost { return { quarters: 1, money: 0 }; }
  override blocked(w: World): string | null {
    const f = w.films;
    if (f.get('stage', this.film) !== STAGE.development || f.get('director', this.film) !== w.player.id) {
      return 'Project is no longer in development.';
    }
    if (f.get('franchise', this.film) >= 0) return 'A franchise film already has its source.';
    if (f.get('source', this.film) !== 0) return 'This film already has a source.';
    if (this.source !== null && !(SOURCE_NAMES as readonly string[]).includes(this.source)) return `No such source: ${this.source}.`;
    if (!freeNow(w)) return bookedWhy(w);
    if (this.source !== null) {
      const cost = rightsCost(this.source as SourceName, f.get('budget', this.film));
      if (w.people.get('cash', w.player.id) < cost) return `Requires ${money(cost)} in personal cash for the rights.`;
    }
    return null;
  }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    const budget = w.films.get('budget', this.film);
    if (this.source === null) {
      const prices = SOURCE_NAMES.map((s) => `${s} ${money(rightsCost(s, budget))}`).join(', ');
      return {
        id: this.id, group: 'directing', label: `Option a source for ${title}`,
        detail: `Name the source to adapt: ${prices}. The rights come from your own money and take a quarter; the source's following joins the project.`,
        cost: costWords(this.cost()),
      };
    }
    const source = this.source as SourceName;
    return {
      id: this.id, group: 'directing', label: `Option the ${source} rights for ${title}`,
      detail: `Option the ${source} rights for ${title} for ${money(rightsCost(source, budget))} of your own money. The source's following joins the project.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const source = this.source as SourceName;
    const i = player(d).id;
    const f = d.films;
    book(d, 1);
    const cost = rightsCost(source, f.get('budget', this.film));
    addCash(d, 'person', i, -cost);
    const pop = drawSourcePop(r);
    f.set('source', this.film, sourceCode(source));
    f.set('sourcePop', this.film, SOURCE_POPS.indexOf(pop));
    setMomentum(d, this.film, clamp(f.get('momentum', this.film) + optionMomentum(source), 0.1, 0.98));
    d.emit('optioned', [i], { film: this.film, source, popularity: pop, cost: Math.round(cost * 1000) / 1000 });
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
  override cost(w?: World): Cost { return { quarters: w && writesOwnDraft(w, this.film, this.person) ? 1 : 0, money: 0 }; }
  override blocked(w: World): string | null {
    const f = w.films;
    const stage = f.get('stage', this.film);
    if (f.get('director', this.film) !== w.player.id || (stage !== STAGE.development && stage !== STAGE.casting)) return 'You can only change the writer of your own film before it shoots.';
    if (!(this.person >= 0 && this.person < w.people.count)) return 'No such person.';
    return studioSays(w, this.film, 'writer') ?? writerBlocked(w, this.film, this.person);
  }
  describe(w: World): ActionView {
    const self = this.person === w.player.id;
    const title = titleOf(w, this.film);
    const fee = self ? 0 : writerFee(w.people.get('craft', this.person), w.films.get('budget', this.film));
    return {
      id: this.id, group: 'directing', label: self ? `Write ${title} yourself` : `Hire ${personName(w.seed, this.person)} to write ${title}`,
      detail: `${writesOwnDraft(w, this.film, this.person) ? 'Your draft takes your quarter.' : self ? 'You write a new draft as part of getting the film ready.' : 'They hand in a new draft.'} It replaces the current one, better or worse.${self ? '' : ` Their fee (${money(fee)}) goes on the budget; you pay it if the film is your money.`}`,
      cost: self ? costWords(this.cost(w)) : 'their fee, on the budget',
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    if (writesOwnDraft(d, this.film, this.person)) book(d, 1);
    commissionDraft(d, r, this.film, this.person);
  }
}

/** Your own rewrite of a film still in development takes your quarter. During casting it is pre-production. */
function writesOwnDraft(w: World | WorldDraft, film: number, writer: number): boolean {
  return writer === ('field' in w ? player(w) : w.player).id && w.films.get('stage', film) === STAGE.development;
}

/** Why this person cannot write the next draft of this film for you now; null when they can. The same for a director hiring a writer and a boss giving a script note. */
function writerBlocked(w: World, film: number, writer: number): string | null {
  const f = w.films, p = w.people;
  const self = writer === w.player.id;
  if (!(writer >= 0 && writer < p.count)) return 'No such person.';
  if (!self && !(p.get('role', writer) & ROLE.writer)) return 'They do not write.';
  if (!living(p, writer)) return 'They are not working.';
  if (f.get('writer', film) === writer) return 'They already wrote this draft.';
  if (!self && p.get('prestige', writer) > p.get('prestige', w.player.id) + WRITER_REACH) return 'They would not take your call yet.';
  const last = f.get('draftQ', film);
  if (last > 0 && w.q + 1 - last < 4) return 'This script already had a new draft this year.';
  if (!self && (p.get('booked', writer) & 1)) return 'They are writing something else this quarter.';
  // Only your own writing takes your time.
  return writesOwnDraft(w, film, writer) && !freeNow(w) ? bookedWhy(w) : null;
}

/** The best writers who would say yes to you, for the action list; you can name anyone else. */
export function writersFor(w: World, film: number, count = 3): number[] {
  const p = w.people;
  return willingWriters(w, w.player.id, film).sort((a, b) => p.get('craft', b) - p.get('craft', a)).slice(0, count);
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
    setMomentum(d, this.film, clamp(f.get('momentum', this.film) + 0.20, 0.2, 1.0));
    const row = ensure(d.edges, this.person, i, yearOf(d.field('q')));
    if (d.edges.get('owed', row) > 0) {
      changeOwed(d.edges, row, -1);
    }
    d.emit('favour_called', [i, this.person], { from: this.person, film: this.film });
  }
}

/** Whether any studio is open to put a film out (outletFor's filter, without the pick). */
function hasOpenStudio(w: World | WorldDraft): boolean {
  for (let s = 0; s < w.studios.count; s++) if (isOpen(w.studios, s)) return true;
  return false;
}

/** A studio that puts out a film of this size, picked among those that make films that size (a media group makes none). */
function outletFor(d: WorldDraft, r: Rng, budget: number): number {
  const outlets: [string, number][] = [];
  for (let s = 0; s < d.studios.size; s++) {
    const info = STUDIO_KINDS[d.studios.get('kind', s)];
    if (!info || !isOpen(d.studios, s)) continue;
    const sizes = studioSizes(info, d.studios.get('sizeShift', s));
    outlets.push([String(s), sizeStretch(sizes, budget) * sizeInterest(sizes, budget)]);
  }
  return Number(pickWeighted(r, outlets));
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
    const p = d.people;
    const budget = Math.exp(r.uniform(Math.log(1), Math.log(15)));
    // No outlet at all (every studio closed): outletFor falls through to studio 0, which
    // is closed, so newFilm would return -1 — refuse before spending the favour, so no
    // phantom film -1 is ever directed or booked for them.
    const outlet = outletFor(d, r, budget);
    if (!isOpen(d.studios, outlet)) {
      d.emit('favour_called', [i, this.from], { from: this.from, film: -1 });
      return;
    }
    const row = ensure(d.edges, this.from, i, yearOf(d.field('q')));
    changeOwed(d.edges, row, -1);
    const film = newFilm(d, r, outlet, r.chance(0.5) ? 'indie' : 'prestige', topIndex(Array.from(GENRES, (_, k) => p.get(`g${k}` as Col, this.from))), budget);
    d.films.set('director', film, this.from);
    bookQuarters(d, this.from, bookingMask(d.field('q'), d.films.get('start', film), d.films.get('quarters', film)));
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

/**
 * Borrow against your credit limit (game/debt.ts): cash now, principal owed, interest
 * yearly at a history-based rate, and a negotiated pay-by year. The limit, the rate and
 * the term all come from your own tracked history — past repayments, defaults,
 * bankruptcy, standing, owned library value, cash flow, star years — and from how much
 * you borrow at once. No flat limit, no flat rate, no flat term, and no binary gate
 * beyond the limit itself. Miss a scheduled payment once and the term is renegotiated;
 * miss again, or reach the pay-by year still owing, and your smallest assets are
 * repossessed to cover it.
 */
export class BorrowMoney extends BudgetAction {
  readonly key = 'borrow';
  readonly id = 'borrow';
  constructor(readonly budget: number | null) { super(); }
  private profile(w: World) { return personProfile(w, w.player.id, yearOf(w.q), w.seed, w.player.id, w.player.tendencies.latePayments); }
  override cost(): Cost { return { quarters: 0, money: -(this.budget ?? 0) }; }
  override blocked(w: World): string | null {
    if (this.budget === null || !(this.budget > 0)) return 'Name an amount to borrow.';
    const lim = creditLimit(this.profile(w));
    return this.budget > lim ? `You can borrow up to ${money(lim)} right now. Your limit comes from your standing, your library, your cash flow and your repayment history.` : null;
  }
  describe(w: World): ActionView {
    const prof = this.profile(w);
    const lim = creditLimit(prof);
    // The rate and the term, agreed together at this moment (game/debt.ts negotiateLoan).
    const loan = this.budget !== null ? negotiateLoan(prof, this.budget, worldBooks(w.seed).interest, yearOf(w.q)) : null;
    const rate = loan?.rate ?? 0;
    const sched = loan && this.budget !== null ? scheduledPayment(this.budget, loan.due, yearOf(w.q), this.budget * rate) : null;
    return {
      id: this.id, group: 'money', label: this.budget === null ? 'Borrow money' : `Borrow ${money(this.budget)}`,
      detail: `Cash now, debt later: you owe it back with interest (about ${Math.round(rate * 1000) / 10}% a year at this size, from your history)${loan && sched ? `, pay it back by ${loan.due} — about ${money(sched.total)} a year` : ''}. Interest keeps running until it is paid off, so a loan held long can cost more than it lent. You can borrow up to ${money(lim)}; borrowing a lot at once costs more and leaves less room for the next loan. You owe ${money(w.people.get('debt', w.player.id))} now.`,
      cost: costWords(this.cost()),
    };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const amount = this.budget!;
    const year = yearOf(d.field('q'));
    const prof = personProfile(d, i, year, d.field('seed'), i, player(d).tendencies.latePayments);
    const loan = negotiateLoan(prof, amount, worldBooks(d.field('seed')).interest, year);
    borrow(d, 'person', i, amount, { year, years: loan.years, rate: loan.rate });
    d.emit('borrowed', [i], { amount: Math.round(amount * 1000) / 1000, debt: Math.round(d.people.get('debt', i) * 1000) / 1000, rate: Math.round(loan.rate * 1000) / 1000, due: loan.due, termYears: loan.years });
  }
}

/** Pay borrowed principal down, any amount up to cash on hand and up to what you owe. */
export class RepayDebt extends BudgetAction {
  readonly key = 'repay';
  readonly id = 'repay';
  constructor(readonly budget: number | null) { super(); }
  override cost(w?: World): Cost {
    return { quarters: 0, money: Math.min(this.budget ?? 0, w ? Math.max(0, w.people.get('debt', w.player.id)) : Infinity) };
  }
  override blocked(w: World): string | null {
    const debt = w.people.get('debt', w.player.id);
    if (debt <= 0) return 'You owe nothing.';
    if (this.budget === null || !(this.budget > 0)) return 'Name an amount to repay.';
    if (this.budget > w.people.get('cash', w.player.id)) return 'You do not have that much cash.';
    return null;
  }
  describe(w: World): ActionView {
    const debt = w.people.get('debt', w.player.id);
    return {
      id: this.id, group: 'money', label: this.budget === null ? 'Repay what you owe' : `Repay ${money(Math.min(this.budget, debt))} of what you owe`,
      detail: `Pay down your debt (${money(debt)} owed). Repaying builds the clean record that borrows more and cheaper next time.`,
      cost: costWords(this.cost(w)),
    };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const paid = repay(d, 'person', i, this.budget!);
    d.emit('repaid', [i], { amount: Math.round(paid * 1000) / 1000, debt: Math.round(d.people.get('debt', i) * 1000) / 1000 });
  }
}

/** The way out of debt (part-11 §11.6): the debt goes, and so do the things worth taking. */
export class FileBankruptcy extends WorldAction {
  readonly key = 'bankruptcy';
  readonly id = 'bankruptcy';
  override blocked(w: World): string | null { return canFileBankruptcy(w.people.get('cash', w.player.id), w.people.get('floor', w.player.id)) ? null : 'You don’t owe enough for a court to take it.'; }
  describe(w: World): ActionView {
    return { id: this.id, group: 'money', label: 'File for bankruptcy', detail: `Wipe what you owe (${money(Math.max(0, -w.people.get('cash', w.player.id)) + Math.max(0, w.people.get('debt', w.player.id)))}). You drop to the least you can live on, lose any franchise or company you own, and the town hears about it.`, cost: 'your name; affection too, if you have to cut how you live' };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const fr = d.franchises, st = d.studios;
    // Spending past zero and borrowed principal are separate debts; the court wipes both.
    const debt = writeOffDebt(d, 'person', i);
    let lost = 0;
    for (let k = 0; k < fr.size; k++) if (fr.get('playerOwned', k)) { fr.set('playerOwned', k, 0); lost++; }
    let companiesLost = 0;
    // A lost company keeps the studios under it, as repossession leaves them (game/debt.ts):
    // a player-owned studio's parent is player-owned too, so each chain stays whole, just no longer yours.
    for (let s = 0; s < st.size; s++) if (st.get('playerOwned', s)) { st.set('playerOwned', s, 0); companiesLost++; }
    setCash(d, 'person', i, 0);
    changeLiving(d, SPENDING_MIN);
    addStat(d, i, 'notoriety', BANKRUPTCY_NOTORIETY);
    d.emit('bankruptcy', [i], { debt: Math.round(debt * 1000) / 1000, franchisesLost: lost, companiesLost });
  }
}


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
export function playerActions(w: World, budget: number | null = null, source: string | null = null): WorldAction[] {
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
  out.push(new PitchFilm(budget), new PitchFilm(budget, true), new DevelopProject(budget), new DevelopProject(budget, true), new SelfFinanceFilm(budget), new SelfFinanceFilm(budget, true));
  out.push(new BorrowMoney(budget), new RepayDebt(budget));
  // Companies: found one of any kind, including an empty media group, buy any company including a media group,
  // assign any of yours under any other of yours, and run the ones you own. All company lists are in entity-id order.
  for (let k = 0; k < STUDIO_KINDS.length; k++) out.push(new StartCompany(k));
  for (let s = 0; s < w.studios.count; s++) {
    if (isPlayerOwned(w.studios, s)) {
      out.push(new SellCompany(s), new CloseCompany(s), new InvestTech(s), new StudioFilm(s, budget), new StudioFilm(s, budget, true));
      for (const shift of OWNER_STRATEGY_SHIFTS) out.push(new OwnerSetStrategy(s, shift));
      // Candidates are listed in entity-id order: every other player-owned studio as a
      // possible parent for each of your studios, then every buyable studio as a target.
      for (let t = 0; t < w.studios.count; t++) {
        if (t === s) continue;
        if (isPlayerOwned(w.studios, t)) out.push(new AssignParent(t, s));
        else if (buyableStudio(w, t)) out.push(new AcquireCompany(s, t));
      }
    } else if (buyableStudio(w, s)) {
      out.push(new BuyStudio(s));
    }
  }
  // Owner interference on the films at your studios: script notes, firing and replacing a
  // director, killing a project, its budget, its release, and its recast — boss moves, not
  // director moves, so they list only for films you do not direct yourself.
  // The replacement list is one ranking of the working directors, the same for every film.
  let hires: number[] | null = null;
  for (const film of w.live) {
    const studio = w.films.get('studio', film);
    if (studio < 0 || !isPlayerOwned(w.studios, studio)) continue;
    const stage = w.films.get('stage', film);
    const directs = w.films.get('director', film) === i;
    if (stage === STAGE.development || stage === STAGE.casting) {
      if (!directs) {
        for (const writer of [i, ...writersFor(w, film)]) if (w.films.get('writer', film) !== writer) out.push(new OwnerScriptNote(film, writer));
      }
      // Only a project still in development, with a director to sack, can change director (fireBlocked):
      // one still waiting for its director has nobody to fire or replace.
      if (!directs && stage === STAGE.development && w.films.get('director', film) >= 0) {
        out.push(new OwnerFireDirector(film));
        for (const dir of (hires ??= directorsForHire(w, 5))) out.push(new OwnerReplaceDirector(film, dir));
      }
      out.push(new OwnerKillProject(film));
      out.push(new OwnerSetBudget(film, budget));
    }
    if (stage === STAGE.booked || stage === STAGE.shooting) out.push(new OwnerRecast(film));
    if (stage === STAGE.shooting || stage === STAGE.post) out.push(new OwnerShiftRelease(film, 1), new OwnerShiftRelease(film, -1));
  }
  // Owners make the sequel themselves. A studio-owned franchise can be bought only by a director who has
  // directed one of its installments (part-09 §9, v33: "a director who's crossed into directing their own installments").
  const directed = new Set<number>();
  for (let f = 0; f < w.films.count; f++) {
    const fr = w.films.get('franchise', f);
    if (fr >= 0 && w.films.get('director', f) === i) directed.add(fr);
  }
  const buyable = new Set<number>();
  // A universe sells as one: having directed any of its series lets you bid for the whole.
  for (const k of directed) buyable.add(rootOf(w, k));
  for (let k = 0; k < w.franchises.count; k++) {
    if (w.franchises.get('playerOwned', k) && w.franchises.get('alive', k)) {
      out.push(new SelfFinanceSequel(k, 'main', budget), new SelfFinanceSequel(k, 'spinoff', budget));
      if (crossoverMembers(w, k).length) out.push(new SelfFinanceSequel(k, 'teamup', budget));
    }
    else if (buyable.has(k) && !w.franchises.get('playerOwned', k) && universeAlive(w, k)) out.push(new BuyFranchise(k));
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
      // Optioning a source: the source is named when it is performed. Franchise films and films already
      // sourced stay listed and refuse in blocked(), like any other action that cannot be taken now.
      out.push(new OptionSource(film, source));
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
    addStat(d, pl.id, 'drive', 5);
  }
}
