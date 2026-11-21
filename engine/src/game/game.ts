/**
 * design/open-calendar-redesign.md §4.4 — the one class a UI touches. Its whole API is plain data
 * in and out: calendar(), inbox(), stance(), setStance(), availableActions(), perform(), answer(),
 * advance(), status(), obituary(). No table, draft or Action object ever crosses this boundary
 * (the Python engine's Session rule, kept).
 */
import { hashKey, Purpose, stream } from '../core/rng.ts';
import { AMBITIONS, AMBITION_LINES, AMBITION_NAMES, playerWeights, type Ambition } from '../actor/ambition.ts';
import { GENRE_WORDS, GENRES, legibility, legibilityBand, topIndex, TYPE_WORDS, TYPES } from '../actor/persona.ts';
import { standingBand, standingRank, standingScore } from '../actor/standing.ts';
import { agencyKind } from '../leverage/agents.ts';
import { healthWords } from '../life/health.ts';
import { EDGE_WORDS, edgeWord, slotsOf } from '../rolodex/edges.ts';
import { WorldDraft } from './draft.ts';
import { setPlayer } from './inbox.ts';
import { runYears, step } from './loop.ts';
import { measureWords, progressWords, scores, verdict } from './milestones.ts';
import { filmTitle, personName } from './names.ts';
import { playerActions } from './playeractions.ts';
import { addPerson, createWorld, FULL, SMALL } from './population.ts';
import { newPlayerState, STANCES, type Stance, type YearCard } from './player.ts';
import { audienceWord, criticWord, moneyWords, movementWord, performanceWord, quarterName, roiWord } from './words.ts';
import { FLAG, MAX_AGE, quarterOf, ROLE, yearOf, type PEOPLE, type World } from './world.ts';
import { quarterWords } from './market.ts';
import type { WorldAction } from './actions.ts';

type Col = keyof typeof PEOPLE;

export const BACKGROUNDS = {
  conservatory: { name: 'Conservatory', tagline: 'Trained. Broke. Unknown.', craft: 62, gift: 42, age: 22, cash: 0.02, recognition: 2, lean: 'work' },
  discovered: { name: 'Discovered', tagline: 'A manager, momentum, and no technique yet.', craft: 28, gift: 66, age: 22, cash: 0.03, recognition: 14, lean: 'fortune' },
  regional_stage: { name: 'Regional stage', tagline: 'Years of range. Not young any more.', craft: 70, gift: 48, age: 33, cash: 0.04, recognition: 6, lean: 'run' },
  family_money: { name: 'Family money', tagline: 'The rent’s solved. The room can tell.', craft: 45, gift: 40, age: 22, cash: 2, recognition: 4, lean: 'voice' },
} as const;
export type BackgroundKey = keyof typeof BACKGROUNDS;

export interface ChoiceView { readonly id: string; readonly label: string; readonly detail: string; readonly cost: string; readonly group: string; readonly blocked: string | null }
export interface InboxView { readonly id: string; readonly kind: string; readonly title: string; readonly body: string; readonly options: readonly ChoiceView[]; readonly defaultOption: string }
export interface NewsView { readonly when: string; readonly kind: string; readonly text: string; readonly lines: readonly (readonly [string, string])[] }
export interface CalendarView {
  readonly year: number; readonly season: string; readonly age: number;
  readonly quarters: readonly { readonly label: string; readonly state: 'now' | 'booked' | 'free'; readonly what: string | null }[];
}
export interface AdvanceResult { readonly waiting: boolean; readonly news: readonly NewsView[]; readonly reckoning: YearCard | null; readonly over: boolean }

export interface CreateOptions {
  readonly seed: number;
  readonly background: BackgroundKey;
  readonly ambition: Ambition;
  readonly name?: string;
  /** 'full' is world-sim scale (about 12,000 people); 'small' is for tests and quick demos. */
  readonly size?: 'full' | 'small';
  readonly warmupYears?: number;
}

export class Game {
  private newsSeen = 0;
  private constructor(private w: World) {}

  static options() {
    return {
      backgrounds: Object.entries(BACKGROUNDS).map(([key, b]) => ({ key, name: b.name, tagline: b.tagline })),
      ambitions: AMBITIONS.map((key) => ({ key, name: AMBITION_NAMES[key], line: AMBITION_LINES[key] })),
      stances: (Object.keys(STANCES) as Stance[]).map((key) => ({ key, ...STANCES[key] })),
    };
  }

  static create(o: CreateOptions): Game {
    const size = o.size === 'small' ? SMALL : FULL;
    let w = createWorld(o.seed, size);
    w = runYears(w, o.warmupYears ?? (o.size === 'small' ? 4 : 6));
    const b = BACKGROUNDS[o.background];
    const d = new WorldDraft(w);
    const year = yearOf(w.q);
    const r = stream(o.seed, Purpose.player, 0, 0);
    const id = addPerson(d, {
      role: ROLE.actor, born: year - b.age, weights: playerWeights(o.ambition, b.lean), craft: b.craft, gift: b.gift,
      heat: 4, prestige: 4, affection: 4, notoriety: 2, recognition: b.recognition, cash: b.cash, credits: 0,
      genreLane: r.int(0, 9), typeLane: 3, laneStrength: 0, drive: 65, flags: FLAG.alive | FLAG.player,
    }, year);
    d.set('player', newPlayerState(id, o.name?.trim() || personName(o.seed, id), o.background, o.ambition));
    const g = new Game(d.seal());
    return g;
  }

  // ---- reads -------------------------------------------------------------------------------

  calendar(): CalendarView {
    const w = this.w;
    const pl = w.player;
    const booked = w.people.get('booked', pl.id);
    const quarters = Array.from({ length: 8 }, (_, k) => {
      const q = w.q + k;
      const b = pl.bookings.find((x) => q >= x.start && q < x.start + x.quarters);
      const isBooked = b !== undefined || ((booked >> k) & 1) === 1;
      return { label: `${quarterName(q)} ${yearOf(q)}`, state: k === 0 ? 'now' as const : isBooked ? 'booked' as const : 'free' as const, what: b ? (b.directing ? `Directing ${b.title}` : b.title) : isBooked ? 'Busy' : null };
    });
    return { year: yearOf(w.q), season: quarterName(w.q), age: this.age(), quarters };
  }

  inbox(): InboxView[] {
    const w = this.w;
    return w.player.inbox.map((item) => ({
      id: item.id, kind: item.kind, title: item.title, body: item.body,
      options: item.options.map((a) => this.view(a)), defaultOption: item.options[item.defaultIndex]?.id ?? '',
    }));
  }

  stance(): { key: Stance; label: string; detail: string } {
    const k = this.w.player.stance;
    return { key: k, ...STANCES[k] };
  }

  availableActions(): ChoiceView[] {
    return playerActions(this.w).map((a) => this.view(a));
  }

  status() {
    const w = this.w;
    const p = w.people;
    const pl = w.player;
    const i = pl.id;
    const st = { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
    const g = Array.from({ length: 10 }, (_, k) => p.get(`g${k}` as Col, i));
    const t = Array.from({ length: 6 }, (_, k) => p.get(`t${k}` as Col, i));
    const credits = pl.credits.length;
    const leg = legibility(g, t);
    const agent = p.get('agent', i);
    const people = slotsOf(w.edges, i).slice(0, 8).map((row) => {
      const o = w.edges.get('other', row);
      const roles = p.get('role', o);
      return {
        name: personName(w.seed, o), role: roles & ROLE.director ? 'director' : roles & ROLE.agent ? 'agent' : roles & ROLE.producer ? 'producer' : 'actor',
        relation: EDGE_WORDS[edgeWord(w.edges.get('aff', row), w.edges.get('shared', row), w.edges.get('clash', row))],
        owesYou: w.edges.get('owed', row) > 0, filmsTogether: w.edges.get('shared', row),
      };
    });
    return {
      name: pl.name, background: BACKGROUNDS[pl.background as BackgroundKey]?.name ?? pl.background, age: this.age(), year: yearOf(w.q), season: quarterName(w.q),
      standing: standingBand(standingScore(st)), standingRank: standingRank(standingScore(st)), movement: movementWord(p.get('heat', i), p.get('heatLast', i)),
      money: moneyWords(p.get('cash', i), p.get('floor', i)), cash: Math.round(p.get('cash', i) * 1000) / 1000,
      persona: credits === 0 ? 'Nobody knows what you are yet.' : `The town sees you as ${TYPE_WORDS[TYPES[topIndex(t)] ?? 'everyman']} in ${GENRE_WORDS[GENRES[topIndex(g)] ?? 'drama']}${leg > 70 ? ', and only that' : leg > 35 ? '' : ', loosely'}.`,
      legibility: legibilityBand(leg),
      ambition: { key: pl.ambition, name: AMBITION_NAMES[pl.ambition], progress: progressWords(w), refocused: pl.refocusedAt !== null },
      drive: pl.years[pl.years.length - 1]?.drive ?? 'You want this.',
      health: healthWords(p.get('health', i), p.get('strain', i), p.get('trouble', i)),
      agent: agent >= 0 ? `${personName(w.seed, agent)}, ${agencyKind(standingScore({ heat: p.get('heat', agent), prestige: p.get('prestige', agent), affection: p.get('affection', agent), notoriety: p.get('notoriety', agent) })) === 'big' ? 'a big agency' : 'a boutique'}` : null,
      gift: credits >= 3 ? (p.get('gift', i) >= 60 ? 'The camera loves you.' : p.get('gift', i) >= 40 ? 'The camera is on your side, mostly.' : 'You have to work for every frame.') : null,
      people, stance: pl.stance, credits, honours: { nominations: p.get('noms', i), wins: p.get('wins', i) },
      promptsThisYear: pl.promptsThisYear, isOver: this.isOver(), endReason: pl.endReason,
      lastYear: pl.years[pl.years.length - 1] ?? null,
    };
  }

  isOver(): boolean {
    return this.w.player.endedAt !== null || this.age() >= MAX_AGE;
  }

  // ---- writes ------------------------------------------------------------------------------

  setStance(key: Stance): void {
    if (!(key in STANCES)) throw new Error(`unknown stance: ${key}`);
    const d = new WorldDraft(this.w);
    setPlayer(d, () => ({ stance: key }));
    this.w = d.seal();
  }

  perform(actionId: string): NewsView[] {
    const a = playerActions(this.w).find((x) => x.id === actionId);
    if (!a) throw new Error(`no such action right now: ${actionId}`);
    const why = a.blocked(this.w);
    if (why) throw new Error(why);
    this.w = a.perform(this.w, this.rngFor(actionId)).state;
    return this.freshNews();
  }

  answer(itemId: string, optionId: string): NewsView[] {
    const item = this.w.player.inbox.find((x) => x.id === itemId);
    if (!item) throw new Error(`no such inbox item: ${itemId}`);
    const a = item.options.find((x) => x.id === optionId) as WorldAction | undefined;
    if (!a) throw new Error(`no such option: ${optionId}`);
    const why = a.blocked(this.w);
    if (why) throw new Error(why);
    const d = new WorldDraft(this.w);
    setPlayer(d, (p) => ({ inbox: p.inbox.filter((x) => x.id !== itemId) }));
    const removed = d.seal();
    this.w = a.perform(removed, this.rngFor(optionId)).state;
    return this.freshNews();
  }

  /** Run the world until something needs an answer, or the year ends. Quiet quarters fold into one line (§11.7). */
  advance(): AdvanceResult {
    if (this.isOver()) return { waiting: false, news: this.freshNews(), reckoning: null, over: true };
    if (this.w.player.inbox.length) return { waiting: true, news: this.freshNews(), reckoning: null, over: false };
    let reckoning: YearCard | null = null;
    for (let guard = 0; guard < 8; guard++) {
      const before = this.w.player.years.length;
      const out = step(this.w);
      this.w = out.world;
      if (this.w.player.years.length > before) reckoning = this.w.player.years[this.w.player.years.length - 1] ?? null;
      if (out.result === 'input' || out.result === 'year' || this.isOver()) break;
    }
    return { waiting: this.w.player.inbox.length > 0, news: this.freshNews(), reckoning, over: this.isOver() };
  }

  obituary() {
    const w = this.w;
    const p = w.people;
    const pl = w.player;
    const i = pl.id;
    const sc = scores(w);
    const main = pl.ambition;
    const hidden = [...pl.credits].filter((c) => !c.directing).sort((a, b) => (b.performance - b.notices) - (a.performance - a.notices))[0];
    const collaborators = slotsOf(w.edges, i).filter((row) => w.edges.get('shared', row) > 0).slice(0, 6)
      .map((row) => ({ name: personName(w.seed, w.edges.get('other', row)), films: w.edges.get('shared', row), relation: EDGE_WORDS[edgeWord(w.edges.get('aff', row), w.edges.get('shared', row), w.edges.get('clash', row))] }));
    const passed = pl.passed.slice(-12).map((x) => {
      const f = x.film;
      const out = w.films.get('critic', f) > 0 ? `${criticWord(w.films.get('critic', f))}, ${roiWord(w.films.get('roi', f))}` : 'never finished';
      return { title: x.title, year: x.year, billing: x.billing, tookIt: x.tookIt >= 0 ? personName(w.seed, x.tookIt) : 'nobody', outcome: out };
    });
    return {
      name: pl.name, born: p.get('born', i), age: this.age(), ended: pl.endReason ?? 'still working',
      ambition: { key: main, name: AMBITION_NAMES[main], measure: measureWords(w, main), verdict: verdict(sc[main]), refocusedAt: pl.refocusedAt !== null ? yearOf(pl.refocusedAt) : null },
      others: AMBITIONS.filter((a) => a !== main && sc[a] >= 0.5).map((a) => `${AMBITION_NAMES[a]}: ${measureWords(w, a)}`),
      credits: pl.credits.map((c) => ({ title: c.title, year: c.year, part: c.directing ? 'director' : c.billing, performance: c.directing ? null : performanceWord(c.performance), notices: c.directing ? null : performanceWord(c.notices), critics: criticWord(c.critic), audience: audienceWord(c.audience), boxOffice: roiWord(c.roi) })),
      bestHiddenPerformance: hidden && hidden.performance - hidden.notices >= 8 ? { title: hidden.title, year: hidden.year, performance: performanceWord(hidden.performance), notices: performanceWord(hidden.notices) } : null,
      honours: { nominations: p.get('noms', i), wins: p.get('wins', i) },
      money: moneyWords(p.get('cash', i), p.get('floor', i)), peakMoney: Math.round(p.get('peakCash', i) * 10) / 10,
      passed, collaborators, workingYears: p.get('workYears', i),
    };
  }

  /** Plain data about the scripts and seeds behind this game (for tools, never for play). */
  debug() {
    const w = this.w;
    let people = 0;
    for (let i = 0; i < w.people.count; i++) if ((w.people.get('flags', i) & FLAG.alive) !== 0) people++;
    return { seed: w.seed, quarter: w.q, year: yearOf(w.q), season: quarterOf(w.q), alive: people, films: w.films.count, live: w.live.length, era: w.era };
  }

  // ---- internals ---------------------------------------------------------------------------

  private age(): number {
    return yearOf(this.w.q) - this.w.people.get('born', this.w.player.id);
  }

  private view(a: WorldAction): ChoiceView {
    const v = a.describe(this.w);
    return { ...v, blocked: a.blocked(this.w) };
  }

  private rngFor(id: string) {
    let h = 0;
    for (let k = 0; k < id.length; k++) h = (Math.imul(h, 31) + id.charCodeAt(k)) | 0;
    return stream(this.w.seed, Purpose.player, hashKey(h), this.w.q, this.w.player.itemSeq);
  }

  private freshNews(): NewsView[] {
    const all = this.w.player.news;
    const fresh = all.slice(this.newsSeen);
    this.newsSeen = all.length;
    const out: NewsView[] = [];
    let quiet: { from: number; to: number; text: string } | null = null;
    const flush = () => {
      if (!quiet) return;
      const span = quiet.from === quiet.to ? quarterWords(quiet.from, this.w.q) : `${quarterWords(quiet.from, this.w.q)} to ${quarterWords(quiet.to, this.w.q)}`;
      out.push({ when: span, kind: 'quiet', text: `${span[0]?.toUpperCase()}${span.slice(1)}: ${quiet.text}.`, lines: [] });
      quiet = null;
    };
    for (const n of fresh) {
      if (n.kind === 'quiet') {
        if (quiet && quiet.text === n.text && n.q === quiet.to + 1) quiet.to = n.q;
        else { flush(); quiet = { from: n.q, to: n.q, text: n.text }; }
        continue;
      }
      flush();
      out.push({ when: quarterWords(n.q, this.w.q), kind: n.kind, text: n.text, lines: n.lines ?? [] });
    }
    flush();
    return out;
  }
}

export { filmTitle };
