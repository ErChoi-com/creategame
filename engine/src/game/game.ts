/**
 * design/open-calendar-redesign.md §4.4 — the one class a UI touches. Its whole API is plain data
 * in and out: calendar(), inbox(), stance(), setStance(), availableActions(), perform(), answer(),
 * advance(), status(), obituary(), plus §11.9's career reads (filmography, timeline, the road not
 * taken, people, eras) and §12.2's log and save. Facts come from the simulation; sentences come
 * from the story layer (§12.1). No table, draft or Action object crosses this boundary.
 */
import { hashKey, Purpose, stream } from '../core/rng.ts';
import type { WorldEvent } from '../core/events.ts';
import { filmTitle, personName } from '../core/names.ts';
import { AMBITIONS, AMBITION_LINES, AMBITION_NAMES, playerWeights, type Ambition } from '../actor/ambition.ts';
import { GENRE_WORDS, GENRES, legibility, legibilityBand, topIndex, TYPE_WORDS, TYPES } from '../actor/persona.ts';
import { standingBand, standingRank, standingScore } from '../actor/standing.ts';
import { agencyKind } from '../leverage/agents.ts';
import { EDGE_WORDS, edgeWord, slotsOf } from '../rolodex/edges.ts';
import { KIND_WORDS } from '../studio/studios.ts';
import { eras, extendHistory, filmography, history, milestones, news, progressWords, rivals, roadNotTaken, timeline, together, trades, viewAt, yearCard, driveSentence, type History, type NewsLine, type YearCard } from '../story/history.ts';
import { itemText } from '../story/inbox.ts';
import { measureWords, verdict, MILESTONES } from '../story/milestones.ts';
import { moneyWords, movementWord, quarterName } from '../story/words.ts';
import { WorldDraft } from './draft.ts';
import { setPlayer } from './inbox.ts';
import { runYears, step } from './loop.ts';
import { playerActions } from './playeractions.ts';
import { addPerson, createWorld, FULL, MEDIUM, SMALL } from './population.ts';
import { newPlayerState, STANCES, type Stance } from './player.ts';
import { fromSave, toSave, type SaveFile } from './save.ts';
import { FLAG, MAX_AGE, ROLE, yearOf, type PEOPLE, type World } from './world.ts';
import type { WorldAction } from './actions.ts';
import { KINDS } from '../actor/ambition.ts';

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
export type NewsView = NewsLine;
export interface CalendarView {
  readonly year: number; readonly season: string; readonly age: number;
  readonly quarters: readonly { readonly label: string; readonly state: 'now' | 'booked' | 'free'; readonly what: string | null }[];
}
export interface AdvanceResult { readonly waiting: boolean; readonly news: readonly NewsView[]; readonly reckoning: YearCard | null; readonly over: boolean }
export type { YearCard };

export interface CreateOptions {
  readonly seed: number;
  readonly background: BackgroundKey;
  readonly ambition: Ambition;
  readonly name?: string;
  /** 'full' is world-sim scale (about 12,000 people); 'medium' a quarter of it; 'small' is for tests. */
  readonly size?: 'full' | 'medium' | 'small';
  readonly warmupYears?: number;
}

export class Game {
  private newsFrom: number;
  private newsQ: number;
  private cache: (History & { seen: number }) | null = null;

  private constructor(private w: World) {
    this.newsFrom = w.log.size;
    this.newsQ = w.q;
  }

  static options() {
    return {
      backgrounds: Object.entries(BACKGROUNDS).map(([key, b]) => ({ key, name: b.name, tagline: b.tagline })),
      ambitions: AMBITIONS.map((key) => ({ key, name: AMBITION_NAMES[key], line: AMBITION_LINES[key] })),
      stances: (Object.keys(STANCES) as Stance[]).map((key) => ({ key, ...STANCES[key] })),
    };
  }

  static create(o: CreateOptions): Game {
    const size = o.size === 'small' ? SMALL : o.size === 'medium' ? MEDIUM : FULL;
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
    const name = o.name?.trim() || personName(o.seed, id);
    d.set('player', newPlayerState(id, name, o.background, o.ambition));
    d.emit('debut', [id], { role: ROLE.actor, age: b.age, player: true, background: o.background, ambition: o.ambition });
    return new Game(d.seal());
  }

  static load(save: SaveFile): Game {
    const g = new Game(fromSave(save));
    g.newsFrom = g.w.log.size;
    g.newsQ = g.w.q;
    return g;
  }

  save(): SaveFile {
    return toSave(this.w);
  }

  /** Log records from `from` on (§12.2), for the host to persist (JSON Lines in Node, IndexedDB in a browser). */
  events(from = 0): WorldEvent[] {
    return this.w.log.toArray(from);
  }

  logSize(): number {
    return this.w.log.size;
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
      const title = b ? filmTitle(w.seed, b.film, w.films.get('installment', b.film)) : null;
      return { label: `${quarterName(q)} ${yearOf(q)}`, state: k === 0 ? 'now' as const : isBooked ? 'booked' as const : 'free' as const, what: title ? (b?.directing ? `Directing ${title}` : title) : isBooked ? 'Busy' : null };
    });
    return { year: yearOf(w.q), season: quarterName(w.q), age: this.age(), quarters };
  }

  inbox(): InboxView[] {
    const w = this.w;
    return w.player.inbox.map((item) => {
      const t = item.film >= 0 ? filmTitle(w.seed, item.film, w.films.get('installment', item.film)) : '';
      const text = itemText(w.seed, item.kind, item.about, t);
      return { id: item.id, kind: item.kind, title: text.title, body: text.body, options: item.options.map((a) => this.view(a)), defaultOption: item.options[item.defaultIndex]?.id ?? '' };
    });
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
    const kv = Array.from({ length: 6 }, (_, k) => p.get(`k${k}` as Col, i));
    const h = this.hist();
    const credits = h.credits.length;
    const leg = legibility(g, t);
    const agent = p.get('agent', i);
    const topKind = topIndex(kv);
    const lastYear = h.years[h.years.length - 1];
    return {
      name: pl.name, background: BACKGROUNDS[pl.background as BackgroundKey]?.name ?? pl.background, age: this.age(), year: yearOf(w.q), season: quarterName(w.q),
      standing: standingBand(standingScore(st)), standingRank: standingRank(standingScore(st)), movement: movementWord(p.get('heat', i), p.get('heatLast', i)),
      meters: { heat: Math.round(st.heat), prestige: Math.round(st.prestige), affection: Math.round(st.affection), notoriety: Math.round(st.notoriety) },
      money: moneyWords(p.get('cash', i), p.get('floor', i)), cash: Math.round(p.get('cash', i) * 1000) / 1000,
      persona: credits === 0 ? 'Nobody knows what you are yet.' : `The town sees you as ${TYPE_WORDS[TYPES[topIndex(t)] ?? 'everyman']} in ${GENRE_WORDS[GENRES[topIndex(g)] ?? 'drama']}${leg > 70 ? ', and only that' : leg > 35 ? '' : ', loosely'}.`,
      saysYesTo: credits >= 3 && (kv[topKind] as number) >= 35 ? `They think you mostly do ${KIND_WORDS[KINDS[topKind] ?? 'studio']}s.` : null,
      legibility: legibilityBand(leg),
      ambition: { key: pl.ambition, name: AMBITION_NAMES[pl.ambition], progress: progressWords(h, pl.ambition), refocused: pl.refocusedAt !== null },
      drive: lastYear ? driveSentence(Number(lastYear.d.drive), true) : 'You want this.',
      agent: agent >= 0 ? `${personName(w.seed, agent)}, ${agencyKind(standingScore({ heat: p.get('heat', agent), prestige: p.get('prestige', agent), affection: p.get('affection', agent), notoriety: p.get('notoriety', agent) })) === 'big' ? 'a big agency' : 'a boutique'}` : null,
      gift: credits >= 3 ? (p.get('gift', i) >= 60 ? 'The camera loves you.' : p.get('gift', i) >= 40 ? 'The camera is on your side, mostly.' : 'You have to work for every frame.') : null,
      people: this.people(), stance: pl.stance, credits, honours: { nominations: p.get('noms', i), wins: p.get('wins', i) },
      promptsThisYear: h.events.filter((e) => e.kind === 'asked' && yearOf(e.t) === yearOf(w.q)).length, isOver: this.isOver(), endReason: pl.endReason,
      lastYear: lastYear ? yearCard(h, pl.ambition, lastYear.year) : null,
    };
  }

  isOver(): boolean {
    return this.w.player.endedAt !== null || this.age() >= MAX_AGE;
  }

  // ---- §11.9: the career's history (pull, never pushed) ----------------------------------------

  filmography() {
    return filmography(this.hist());
  }

  timeline() {
    const h = this.hist();
    const collaborators = new Set<number>();
    for (const c of h.credits) for (const x of c.cast) collaborators.add(x[0] as number);
    collaborators.delete(h.person);
    const deaths: { year: number; who: number }[] = [];
    for (const e of this.w.log.since(0)) if (e.kind === 'died' && collaborators.has(e.actors[0] ?? -1)) deaths.push({ year: yearOf(e.t), who: e.actors[0] as number });
    return timeline(h, this.w.player.ambition, deaths);
  }

  roadNotTaken() {
    const h = this.hist();
    const wanted = new Set(h.events.filter((e) => e.kind === 'passed_role').map((e) => Number(e.data.film)));
    const releases = new Map<number, WorldEvent>();
    if (wanted.size) for (const e of this.w.log.since(0)) if (e.kind === 'released' && wanted.has(Number(e.data.film))) releases.set(Number(e.data.film), e);
    return roadNotTaken(h, releases);
  }

  /** The Rolodex lens: the top eight people, how you know them, and what you've been through. */
  people() {
    const w = this.w;
    const p = w.people;
    const i = w.player.id;
    const h = this.hist();
    const rival = new Set(rivals(h));
    return slotsOf(w.edges, i).slice(0, 8).map((row) => {
      const o = w.edges.get('other', row);
      const roles = p.get('role', o);
      const t = together(h, o);
      return {
        id: o, name: t.name, role: roles & ROLE.director ? 'director' : roles & ROLE.agent ? 'agent' : roles & ROLE.producer ? 'producer' : 'actor',
        relation: rival.has(o) ? EDGE_WORDS.rival : EDGE_WORDS[edgeWord(w.edges.get('aff', row), w.edges.get('shared', row), w.edges.get('clash', row))],
        owesYou: w.edges.get('owed', row) > 0, met: t.met, films: t.films, favours: t.favours, fallings: t.fallings,
        alive: (p.get('flags', o) & FLAG.alive) !== 0,
      };
    });
  }

  /** Anyone's history with anyone (§11.9: the same history exists for every NPC). */
  person(id: number) {
    const w = this.w;
    if (id < 0 || id >= w.people.count) throw new Error(`no such person: ${id}`);
    const h = history(w.log, w.seed, id, w.people.get('born', id));
    return { name: personName(w.seed, id), age: yearOf(w.q) - w.people.get('born', id), alive: (w.people.get('flags', id) & FLAG.alive) !== 0, films: filmography(h), withYou: together(this.hist(), id) };
  }

  eras() {
    return eras(this.hist());
  }

  trades(year = yearOf(this.w.q) - 1): string[] {
    return trades(this.w.log, this.w.seed, year);
  }

  // ---- writes ------------------------------------------------------------------------------

  setStance(key: Stance): void {
    if (!(key in STANCES)) throw new Error(`unknown stance: ${key}`);
    const d = new WorldDraft(this.w);
    setPlayer(d, () => ({ stance: key }));
    d.emit('stance', [this.w.player.id], { stance: key });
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
    d.emit('answered', [this.w.player.id], { item: itemId, kind: item.kind, choice: a.key, option: optionId, default: optionId === item.options[item.defaultIndex]?.id }, [item.event]);
    this.w = a.perform(d.seal(), this.rngFor(optionId)).state;
    return this.freshNews();
  }

  /** Run the world until something needs an answer, or the year ends. Quiet quarters fold (§11.7). */
  advance(): AdvanceResult {
    if (this.isOver()) return { waiting: false, news: this.freshNews(), reckoning: null, over: true };
    if (this.w.player.inbox.length) return { waiting: true, news: this.freshNews(), reckoning: null, over: false };
    let reckoning: YearCard | null = null;
    for (let guard = 0; guard < 8; guard++) {
      const out = step(this.w);
      this.w = out.world;
      if (out.result === 'year') reckoning = yearCard(this.hist(), this.w.player.ambition, yearOf(this.w.q) - 1);
      if (out.result === 'input' || out.result === 'year' || this.isOver()) break;
    }
    return { waiting: this.w.player.inbox.length > 0, news: this.freshNews(), reckoning, over: this.isOver() };
  }

  obituary() {
    const w = this.w;
    const p = w.people;
    const pl = w.player;
    const i = pl.id;
    const h = this.hist();
    const v = viewAt(h);
    const main = pl.ambition;
    const score = (a: Ambition): number => MILESTONES[a].filter((m) => m.reached(v)).length / 4;
    const hidden = [...h.credits].filter((c) => !c.directing).sort((a, b) => (b.performance - b.notices) - (a.performance - a.notices))[0];
    return {
      name: pl.name, born: p.get('born', i), age: this.age(), ended: pl.endReason ?? 'still working',
      ambition: { key: main, name: AMBITION_NAMES[main], measure: measureWords(v, main), verdict: verdict(score(main)), reached: milestones(h, main).map((m) => m.text), refocusedAt: pl.refocusedAt !== null ? yearOf(pl.refocusedAt) : null },
      others: AMBITIONS.filter((a) => a !== main && score(a) >= 0.5).map((a) => `${AMBITION_NAMES[a]}: ${measureWords(v, a)}`),
      credits: filmography(h).map((f) => ({ title: f.title, year: f.year, part: f.part, reviews: f.reviews, audience: f.audience, boxOffice: f.boxOffice, awards: f.awards, whatItDid: f.whatItDid })),
      bestHiddenPerformance: hidden && hidden.performance - hidden.notices >= 8 ? { title: hidden.title, year: hidden.year } : null,
      honours: { nominations: v.noms, wins: v.wins },
      money: moneyWords(p.get('cash', i), p.get('floor', i)), peakMoney: Math.round(v.peakCash * 10) / 10,
      passed: this.roadNotTaken().slice(-12), collaborators: this.people().filter((x) => x.films.length > 0).slice(0, 6).map((x) => ({ name: x.name, films: x.films.length, relation: x.relation })),
      workingYears: new Set(h.credits.map((c) => c.year)).size, eras: eras(h),
    };
  }

  /** How far this life met each ambition (milestones reached / 4), read from the log. */
  ambitionScores(): Record<Ambition, number> {
    const v = viewAt(this.hist());
    return Object.fromEntries(AMBITIONS.map((a) => [a, MILESTONES[a].filter((m) => m.reached(v)).length / 4])) as Record<Ambition, number>;
  }

  /** Plain numbers about the world, for tools (never for play). */
  debug() {
    const w = this.w;
    let alive = 0;
    for (let k = 0; k < w.people.count; k++) if ((w.people.get('flags', k) & FLAG.alive) !== 0) alive++;
    return { seed: w.seed, quarter: w.q, year: yearOf(w.q), alive, films: w.films.count, live: w.live.length, era: w.era, logSize: w.log.size };
  }

  // ---- internals ---------------------------------------------------------------------------

  private hist(): History {
    if (this.cache?.seen === this.w.log.size) return this.cache;
    this.cache = extendHistory(this.cache ?? { seed: this.w.seed, person: this.w.player.id, born: this.w.people.get('born', this.w.player.id), events: [], credits: [], years: [], awards: new Map(), seen: 0 }, this.w.log);
    return this.cache;
  }

  private age(): number {
    return yearOf(this.w.q) - this.w.people.get('born', this.w.player.id);
  }

  private view(a: WorldAction): ChoiceView {
    return { ...a.describe(this.w), blocked: a.blocked(this.w) };
  }

  private rngFor(id: string) {
    let x = 0;
    for (let k = 0; k < id.length; k++) x = (Math.imul(x, 31) + id.charCodeAt(k)) | 0;
    return stream(this.w.seed, Purpose.player, hashKey(x), this.w.q, this.w.player.itemSeq);
  }

  /** Quarters the player was booked, from the log (offers taken, films pitched, small work). */
  private busyQuarters(h: History): Set<number> {
    const busy = new Set<number>();
    for (const e of h.events) {
      if (e.kind === 'took_role') {
        const offer = this.w.log.get(e.causes[0] ?? -1);
        if (offer) for (let k = 0; k < Number(offer.data.quarters); k++) busy.add(Number(offer.data.start) + k);
      }
      if (e.kind === 'pitched' && e.data.success) for (let k = 0; k < Number(e.data.quarters); k++) busy.add(Number(e.data.start) + k);
      if (e.kind === 'small_work' || e.kind === 'short' || e.kind === 'agent_search') for (let k = 0; k < Number(e.data.quarters ?? 1); k++) busy.add(e.t + k);
      if (e.kind === 'disappeared') for (let k = 0; k < 4; k++) busy.add(e.t + k);
    }
    return busy;
  }

  private freshNews(): NewsView[] {
    const h = this.hist();
    const out = news(h, this.newsFrom, this.w.log.size, this.newsQ, this.w.q, this.w.player.stance, this.busyQuarters(h));
    this.newsFrom = this.w.log.size;
    this.newsQ = this.w.q;
    return out;
  }
}
