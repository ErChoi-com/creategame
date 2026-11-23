/**
 * design/open-calendar-redesign.md §4.4 — the one class a UI touches. Its whole API is plain data
 * in and out: calendar(), inbox(), stance(), setStance(), availableActions(), perform(), answer(),
 * advance(), status(), obituary(), plus §11.9's career reads (filmography, timeline, the road not
 * taken, people, eras) and §12.2's log and save. Facts come from the simulation; sentences come
 * from the story layer (§12.1). No table, draft or Action object crosses this boundary.
 */
import { hashKey, Purpose, stream } from '../core/rng.ts';
import { clamp } from '../core/util.ts';
import type { WorldEvent } from '../core/events.ts';
import { filmTitle, personName, studioName } from '../core/names.ts';
import { AMBITIONS, AMBITION_LINES, AMBITION_NAMES, playerWeights, type Ambition } from '../actor/ambition.ts';
import { GENRE_WORDS, GENRES, legibility, legibilityBand, topIndex, TYPE_WORDS, TYPES } from '../actor/persona.ts';
import { quote, standingBand, standingRank, standingScore } from '../actor/standing.ts';
import { agencyKind } from '../leverage/agents.ts';
import { EDGE_WORDS, edgeWord, ensure, slotsOf } from '../rolodex/edges.ts';
import { KIND_SLOTS, KIND_WORDS, STUDIO_KINDS } from '../studio/studios.ts';
import { SelectShootStyle } from './beats.ts';
import type { ShootStyleKey } from '../director/shoot_style.ts';
import { studioTendencies } from '../studio/tendencies.ts';
import { greenlightProbability, momentumWords, packageStrength, projectDifficulty } from '../director/development.ts';
import { money } from '../story/money.ts';
import { eras, extendHistory, filmography, history, milestones, news, progressWords, rivals, roadNotTaken, timeline, together, trades, viewAt, yearCard, driveSentence, type History, type NewsLine, type YearCard } from '../story/history.ts';
import { itemText } from '../story/inbox.ts';
import { measureWords, verdict, MILESTONES } from '../story/milestones.ts';
import { moneyWords, movementWord, quarterName } from '../story/words.ts';
import { WorldDraft } from './draft.ts';
import { setPlayer } from './inbox.ts';
import { runYears, step } from './loop.ts';
import { payWords, playerActions, type PitchScale } from './playeractions.ts';
import { NameCast } from './market.ts';
import { addPerson, createWorld, FULL, MEDIUM, SMALL } from './population.ts';
import { newPlayerState, STANCES, type Stance } from './player.ts';
import { fromSave, toSave, type SaveFile } from './save.ts';
import { FLAG, MAX_AGE, ROLE, STAGE, yearOf, type PEOPLE, type World } from './world.ts';
import type { WorldAction } from './actions.ts';
import { KINDS, type FilmKind } from '../actor/ambition.ts';
import { clampSpending, SPENDING_MIN } from '../life/money.ts';

type Col = keyof typeof PEOPLE;

import { BACKGROUNDS, CUSTOM, connectStart, resolveStart, type BackgroundKey, type CustomStart } from './start.ts';

/** A person's display name. The player's own name is the one chosen at the start, not a generated one. */
function nameOf(w: World, i: number): string {
  return i === w.player.id ? w.player.name : personName(w.seed, i);
}

/** Your hired team, one line each, for the hub (life/team.ts, §13.1). Empty when nobody is hired. */
function teamLines(w: World): string[] {
  const t = w.player.team;
  const lines: string[] = [];
  if (t.agent) lines.push(`Agent: ${personName(w.seed, t.agent.person)}, ${payWords(t.agent.terms)}`);
  if (t.publicist) lines.push(`Publicist: ${personName(w.seed, t.publicist.person)}, ${payWords(t.publicist.terms)}`);
  return lines;
}
export { BACKGROUNDS, CUSTOM };
export type { BackgroundKey, CustomStart };

export interface ChoiceView { readonly id: string; readonly label: string; readonly detail: string; readonly cost: string; readonly group: string; readonly blocked: string | null }
export interface ProjectSlot { readonly part: string; readonly person: string | null; readonly personId: number | null }
export interface ProjectView { readonly film: number; readonly title: string; readonly kind: string; readonly budget: string; readonly slots: readonly ProjectSlot[]; readonly parts: readonly number[] }
export interface PersonMatch { readonly id: number; readonly name: string; readonly role: string; readonly age: number; readonly alive: boolean; /** Their average salary, $M (their quote, §14.11). */ readonly salary: number }
const BILLING_WORDS: readonly string[] = ['lead', 'supporting', 'bit'];
function roleWord(role: number): string {
  return role & ROLE.director ? 'director' : role & ROLE.agent ? 'agent' : role & ROLE.producer ? 'producer' : 'actor';
}
export interface InboxView { readonly id: string; readonly kind: string; readonly about?: string; readonly title: string; readonly body: string; readonly options: readonly ChoiceView[]; readonly defaultOption: string }
export type NewsView = NewsLine;
export interface CalendarView {
  readonly year: number; readonly season: string; readonly quarter?: string; readonly age: number;
  readonly quarters: readonly { readonly label: string; readonly state: 'now' | 'booked' | 'free'; readonly what: string | null }[];
}
export interface AdvanceResult { readonly waiting: boolean; readonly news: readonly NewsView[]; readonly reckoning: YearCard | null; readonly over: boolean }
export type { YearCard };

export interface CreateOptions {
  readonly seed: number;
  readonly background: BackgroundKey | 'custom';
  /** Only with background 'custom': the player's own starting values (start.ts CUSTOM). */
  readonly custom?: CustomStart;
  readonly ambition: Ambition;
  readonly name?: string;
  /** 'full' is world-sim scale (about 12,000 people); 'medium' a quarter of it; 'small' is for tests. */
  readonly size?: 'full' | 'medium' | 'small';
  readonly warmupYears?: number;
}

import { EngineDebugger } from './debugger.ts';

export class Game {
  private newsFrom: number;
  private newsQ: number;
  private cache: (History & { seen: number }) | null = null;
  private dbg?: EngineDebugger;

  get state(): World {
    return this.w;
  }

  get debugger(): EngineDebugger {
    return (this.dbg ??= new EngineDebugger(this));
  }

  private constructor(private w: World) {
    this.newsFrom = w.log.size;
    this.newsQ = w.q;
  }

  static options() {
    return {
      backgrounds: Object.entries(BACKGROUNDS).map(([key, b]) => ({ key, name: b.name, tagline: b.tagline })),
      custom: CUSTOM,
      ambitions: AMBITIONS.map((key) => ({ key, name: AMBITION_NAMES[key], line: AMBITION_LINES[key] })),
      stances: (Object.keys(STANCES) as Stance[]).map((key) => ({ key, ...STANCES[key] })),
    };
  }

  static create(o: CreateOptions): Game {
    const size = o.size === 'small' ? SMALL : o.size === 'medium' ? MEDIUM : FULL;
    let w = createWorld(o.seed, size);
    w = runYears(w, o.warmupYears ?? (o.size === 'small' ? 4 : 6));
    const d = new WorldDraft(w);
    const year = yearOf(w.q);
    const r = stream(o.seed, Purpose.player, 0, 0);
    const b = resolveStart(o.background, o.custom, r);
    const genreLane = b.lane ? GENRES.indexOf(b.lane[0] as never) : r.int(0, 9);
    const typeLane = b.lane ? TYPES.indexOf(b.lane[1] as never) : 3;
    const id = addPerson(d, {
      role: ROLE.actor, born: year - b.age, weights: playerWeights(o.ambition, b.lean ?? o.ambition), craft: b.craft, gift: b.gift,
      heat: b.heat, prestige: b.prestige, affection: b.affection, notoriety: b.notoriety, recognition: b.recognition, cash: b.cash, credits: 0,
      genreLane, typeLane, laneStrength: b.laneStrength, drive: 65, flags: FLAG.alive | FLAG.player,
    }, year);
    connectStart(d, b, id, year, r);
    d.people.set('floor', id, SPENDING_MIN); // a new life starts at the least you can spend (§11.6 analog)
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
    return { year: yearOf(w.q), season: quarterName(w.q), quarter: quarterName(w.q), age: this.age(), quarters };
  }

  inbox(): InboxView[] {
    const w = this.w;
    return w.player.inbox.map((item) => {
      const t = item.film >= 0 ? filmTitle(w.seed, item.film, w.films.get('installment', item.film)) : '';
      const text = itemText(w.seed, item.kind, item.about, t);
      return { id: item.id, kind: item.kind, about: item.about, title: text.title, body: text.body, options: item.options.map((a) => this.view(a)), defaultOption: item.options[item.defaultIndex]?.id ?? '' };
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
      name: pl.name, background: BACKGROUNDS[pl.background as BackgroundKey]?.name ?? (pl.background === 'custom' ? 'Your own way in' : pl.background), age: this.age(), year: yearOf(w.q), season: quarterName(w.q), quarter: quarterName(w.q),
      standing: standingBand(standingScore(st)), standingRank: standingRank(standingScore(st)), movement: movementWord(p.get('heat', i), p.get('heatLast', i)),
      meters: { heat: Math.round(st.heat), prestige: Math.round(st.prestige), affection: Math.round(st.affection), notoriety: Math.round(st.notoriety) },
      money: moneyWords(p.get('cash', i), p.get('floor', i)), cash: Math.round(p.get('cash', i) * 1000) / 1000, spendingThousands: Math.round(p.get('floor', i) * 1000),
      persona: credits === 0 && leg <= 35 ? 'Nobody knows what you are yet.' : `The town sees you as ${TYPE_WORDS[TYPES[topIndex(t)] ?? 'everyman']} in ${GENRE_WORDS[GENRES[topIndex(g)] ?? 'drama']}${leg > 70 ? ', and only that' : leg > 35 ? '' : ', loosely'}.`,
      saysYesTo: credits >= 3 && (kv[topKind] as number) >= 35 ? `They think you mostly do ${KIND_WORDS[KINDS[topKind] ?? 'studio']}s.` : null,
      legibility: legibilityBand(leg),
      ambition: { key: pl.ambition, name: AMBITION_NAMES[pl.ambition], progress: progressWords(h, pl.ambition), refocused: pl.refocusedAt !== null },
      drive: lastYear ? driveSentence(Number(lastYear.d.drive), true) : 'You want this.',
      agent: agent >= 0 ? `${personName(w.seed, agent)}, ${agencyKind(standingScore({ heat: p.get('heat', agent), prestige: p.get('prestige', agent), affection: p.get('affection', agent), notoriety: p.get('notoriety', agent) })) === 'big' ? 'a big agency' : 'a boutique'}` : null,
      team: teamLines(w),
      gift: credits >= 3 ? (p.get('gift', i) >= 60 ? 'The camera loves you.' : p.get('gift', i) >= 40 ? 'The camera is on your side, mostly.' : 'You have to work for every frame.') : null,
      people: this.people(), stance: pl.stance, credits,
      creditsBreakdown: { acting: credits, directing: p.get('dirCredits', i), total: credits + p.get('dirCredits', i) },
      honours: { nominations: p.get('noms', i), wins: p.get('wins', i) },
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
        relation: t.met === 'your parent' ? 'family' : rival.has(o) ? EDGE_WORDS.rival : EDGE_WORDS[edgeWord(w.edges.get('aff', row), w.edges.get('shared', row), w.edges.get('clash', row))],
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
    if (why) {
      if (item.kind === 'offers' || item.kind === 'directing') {
        const d = new WorldDraft(this.w);
        setPlayer(d, (p) => ({ inbox: p.inbox.filter((x) => x.id !== itemId) }));
        const filmId = (item as unknown as { film?: number }).film ?? -1;
        d.emit('passed_role', [this.w.player.id], { film: filmId, reason: why });
        this.w = d.seal();
        return [{ kind: 'work', text: `Offer passed: ${why}` }];
      }
      throw new Error(why);
    }
    const d = new WorldDraft(this.w);
    setPlayer(d, (p) => ({ inbox: p.inbox.filter((x) => x.id !== itemId) }));
    d.emit('answered', [this.w.player.id], { item: itemId, kind: item.kind, choice: a.key, option: optionId, default: optionId === item.options[item.defaultIndex]?.id }, [item.event]);
    this.w = a.perform(d.seal(), this.rngFor(optionId)).state;
    return this.freshNews();
  }

  /** Films you direct that are still casting, with who holds each part (§14.3). Plain data only. */
  projects(): ProjectView[] {
    const w = this.w;
    const f = w.films;
    const out: ProjectView[] = [];
    for (const film of w.live) {
      const st = f.get('stage', film);
      if (f.get('director', film) !== w.player.id || (st !== STAGE.casting && st !== STAGE.booked && st !== STAGE.shooting && st !== STAGE.post && st !== STAGE.development)) continue;
      const kind = KINDS[f.get('kind', film)] as FilmKind;
      const [nl, ns, nb] = KIND_SLOTS[kind];
      const c0 = f.get('cast0', film);
      const slots: ProjectSlot[] = [];
      // Before casting runs, the parts you have named show up as slots; after, the cast rows are shown.
      if (f.get('castN', film) === 0) {
        for (const n of w.player.named) {
          if (n.film !== film) continue;
          slots.push({ part: BILLING_WORDS[n.billing] ?? 'bit', person: nameOf(w, n.person), personId: n.person });
        }
      }
      for (let k = 0; k < f.get('castN', film); k++) {
        const row = c0 + k;
        const person = w.cast.get('person', row);
        const billing = w.cast.get('billing', row);
        slots.push({ part: BILLING_WORDS[billing] ?? 'bit', person: person >= 0 ? nameOf(w, person) : null, personId: person >= 0 ? person : null });
      }
      out.push({ film, title: filmTitle(w.seed, film, 0), kind, budget: money(f.get('budget', film)), slots, parts: [nl, ns, nb] });
    }
    return out;
  }

  /** Projects you direct currently in development hell (§14.2). */
  developmentSlate(): Array<{ film: number; title: string; momentum: string; momentumValue: number; budget: string; difficulty: number; packageStrength: number; greenlightChance: number }> {
    const w = this.w;
    const f = w.films;
    const pid = w.player.id;
    const out: Array<{ film: number; title: string; momentum: string; momentumValue: number; budget: string; difficulty: number; packageStrength: number; greenlightChance: number }> = [];
    for (const film of w.live) {
      if (f.get('director', film) !== pid || f.get('stage', film) !== STAGE.development) continue;
      const budget = f.get('budget', film);
      const genre = f.get('genre', film);
      const heat = w.genreHeat[genre] ?? 50;
      const studio = f.get('studio', film);
      const tend = studioTendencies(w.seed, studio, w.studios.get('kind', studio));
      const diff = projectDifficulty(budget, heat, tend.riskAppetite);
      const pkg = packageStrength(w.player.id >= 0 ? 50 : 40, w.people.get('craft', pid), f.get('script', film), 0, heat, tend.starReliance);
      const mom = f.get('momentum', film);
      const pGreen = greenlightProbability(pkg, diff, mom);
      out.push({
        film,
        title: filmTitle(w.seed, film, 0),
        momentum: momentumWords(mom),
        momentumValue: Math.round(mom * 100) / 100,
        budget: money(budget),
        difficulty: Math.round(diff * 100) / 100,
        packageStrength: Math.round(pkg * 10) / 10,
        greenlightChance: Math.round(pGreen * 1000) / 10,
      });
    }
    return out;
  }

  /** Set shoot style for a film you direct (§14.3). */
  setShootStyle(film: number, style: ShootStyleKey): NewsLine[] {
    const f = this.w.films;
    if (f.get('director', film) !== this.w.player.id) throw new Error(`You do not direct film ${film}`);
    const action = new SelectShootStyle(film, style);
    this.w = action.perform(this.w, this.rngFor(`style:${film}`)).state;
    return this.freshNews();
  }

  /** Studio tendencies and taste profiles (§15.5). */
  studioTendencies(): Array<{ id: number; kind: string; riskAppetite: number; starReliance: number; noteFrequency: number; noteSeverity: number }> {
    const w = this.w;
    const s = w.studios;
    const out: Array<{ id: number; kind: string; riskAppetite: number; starReliance: number; noteFrequency: number; noteSeverity: number }> = [];
    for (let i = 0; i < s.count; i++) {
      const kindIdx = s.get('kind', i);
      const tend = studioTendencies(w.seed, i, kindIdx);
      const kind = STUDIO_KINDS[kindIdx]?.label ?? 'studio';
      out.push({
        id: i,
        kind,
        riskAppetite: tend.riskAppetite,
        starReliance: tend.starReliance,
        noteFrequency: tend.noteFrequency,
        noteSeverity: tend.noteSeverity,
      });
    }
    return out;
  }

  /** Studio expectations and goodwill status (§14.8). */
  studioExpectations(): Array<{ studioId: number; name: string; trust: number; inDirectorJail: boolean }> {
    const w = this.w;
    const s = w.studios;
    const out: Array<{ studioId: number; name: string; trust: number; inDirectorJail: boolean }> = [];
    const goodwill = w.player.goodwill;
    for (let i = 0; i < s.count; i++) {
      const trust = goodwill[i] ?? 0;
      out.push({
        studioId: i,
        name: studioName(w.seed, i),
        trust,
        inDirectorJail: trust <= -15,
      });
    }
    return out;
  }

  /**
   * Admin Mode / Cheats: Direct state modifiers (§user).
   */
  adminSetPlayer(mutations: {
    cash?: number;
    heat?: number;
    prestige?: number;
    affection?: number;
    notoriety?: number;
    craft?: number;
    gift?: number;
    drive?: number;
    spendingFloor?: number;
  }): Record<string, number> {
    const d = new WorldDraft(this.w);
    const pid = d.field('player').id;
    if (pid < 0) throw new Error('No active player in world');
    const p = d.people;
    if (mutations.cash !== undefined) p.set('cash', pid, mutations.cash);
    if (mutations.heat !== undefined) p.set('heat', pid, clamp(mutations.heat, 0, 100));
    if (mutations.prestige !== undefined) p.set('prestige', pid, clamp(mutations.prestige, 0, 100));
    if (mutations.affection !== undefined) p.set('affection', pid, clamp(mutations.affection, 0, 100));
    if (mutations.notoriety !== undefined) p.set('notoriety', pid, clamp(mutations.notoriety, 0, 100));
    if (mutations.craft !== undefined) p.set('craft', pid, clamp(mutations.craft, 0, 100));
    if (mutations.gift !== undefined) p.set('gift', pid, clamp(mutations.gift, 0, 100));
    if (mutations.drive !== undefined) p.set('drive', pid, clamp(mutations.drive, 0, 100));
    if (mutations.spendingFloor !== undefined) p.set('floor', pid, Math.max(0.06, mutations.spendingFloor));
    this.w = d.seal();
    return {
      cash: p.get('cash', pid),
      heat: p.get('heat', pid),
      prestige: p.get('prestige', pid),
      affection: p.get('affection', pid),
      notoriety: p.get('notoriety', pid),
      craft: p.get('craft', pid),
      gift: p.get('gift', pid),
      drive: p.get('drive', pid),
    };
  }

  adminSetFilm(filmId: number, mutations: {
    budget?: number;
    script?: number;
    momentum?: number;
    stage?: number;
    chaos?: number;
    shootStyle?: number;
    dirFee?: number;
    dirPoints?: number;
  }): Record<string, number> {
    const d = new WorldDraft(this.w);
    const f = d.films;
    if (filmId < 0 || filmId >= f.count) throw new Error(`Film ${filmId} does not exist`);
    if (mutations.budget !== undefined) f.set('budget', filmId, mutations.budget);
    if (mutations.script !== undefined) f.set('script', filmId, clamp(mutations.script, 0, 100));
    if (mutations.momentum !== undefined) f.set('momentum', filmId, clamp(mutations.momentum, 0, 1));
    if (mutations.stage !== undefined) f.set('stage', filmId, mutations.stage);
    if (mutations.chaos !== undefined) f.set('chaos', filmId, clamp(mutations.chaos, 0, 1));
    if (mutations.shootStyle !== undefined) f.set('shootStyle', filmId, mutations.shootStyle);
    if (mutations.dirFee !== undefined) f.set('dirFee', filmId, mutations.dirFee);
    if (mutations.dirPoints !== undefined) f.set('dirPoints', filmId, mutations.dirPoints);
    this.w = d.seal();
    return {
      film: filmId,
      budget: f.get('budget', filmId),
      script: f.get('script', filmId),
      momentum: f.get('momentum', filmId),
      stage: f.get('stage', filmId),
    };
  }

  adminForceGreenlight(filmId: number): { film: number; stage: string; start: number; quarters: number } {
    const d = new WorldDraft(this.w);
    const f = d.films;
    if (filmId < 0 || filmId >= f.count) throw new Error(`Film ${filmId} does not exist`);
    f.set('stage', filmId, STAGE.casting);
    f.set('momentum', filmId, 0.95);
    const q = d.field('q');
    f.set('start', filmId, q + 1);
    this.w = d.seal();
    return {
      film: filmId,
      stage: 'casting',
      start: q + 1,
      quarters: f.get('quarters', filmId),
    };
  }

  adminSetRelationship(targetPersonId: number, affinityVal: number, favoursOwed = 0): { affinity: number; owed: number } {
    const d = new WorldDraft(this.w);
    const pid = d.field('player').id;
    if (pid < 0) throw new Error('No active player in world');
    const year = yearOf(d.field('q'));
    const row = ensure(d.edges, pid, targetPersonId, year);
    d.edges.set('aff', row, clamp(affinityVal, -100, 100));
    d.edges.set('owed', row, clamp(favoursOwed, 0, 10));
    this.w = d.seal();
    return { affinity: affinityVal, owed: favoursOwed };
  }

  adminSetStudioTrust(studioId: number, trustVal: number): { studioId: number; trust: number } {
    const d = new WorldDraft(this.w);
    const clampedTrust = clamp(trustVal, -50, 50);
    setPlayer(d, (p) => ({
      goodwill: { ...p.goodwill, [studioId]: clampedTrust },
    }));
    this.w = d.seal();
    return { studioId, trust: clampedTrust };
  }

  adminRawSet(table: 'people' | 'films' | 'cast' | 'edges' | 'studios' | 'franchises', col: string, row: number, value: number): { table: string; col: string; row: number; value: number } {
    const d = new WorldDraft(this.w);
    const t = (d as any)[table];
    if (!t) throw new Error(`Unknown table ${table}`);
    t.set(col, row, value);
    this.w = d.seal();
    return { table, col, row, value };
  }

  /** Everyone whose name contains `name` (names repeat, so every match is returned). */
  findPeople(name: string, limit = 25): PersonMatch[] {
    const w = this.w;
    const q = name.trim().toLowerCase();
    const out: PersonMatch[] = [];
    if (!q) return out;
    for (let i = 0; i < w.people.count && out.length < limit; i++) {
      const pn = nameOf(w, i);
      if (!pn.toLowerCase().includes(q)) continue;
      const alive = (w.people.get('flags', i) & FLAG.alive) !== 0;
      const st = { heat: w.people.get('heat', i), prestige: w.people.get('prestige', i), affection: w.people.get('affection', i), notoriety: w.people.get('notoriety', i) };
      out.push({ id: i, name: pn, role: roleWord(w.people.get('role', i)), age: yearOf(w.q) - w.people.get('born', i), alive, salary: quote(st, 50) });
    }
    return out;
  }

  /** Name anyone alive for a part in one of your films while it is still casting (§14.3). */
  castNamed(film: number, billing: number, person: number, salary?: number): NewsView[] {
    const a = new NameCast(film, billing, person, salary);
    const why = a.blocked(this.w);
    if (why) throw new Error(why);
    this.w = a.perform(this.w, this.rngFor(a.id)).state;
    return this.freshNews();
  }

  selfFinanceFilm(): NewsView[] {
    return this.perform('pitch:self_finance');
  }

  developProject(scale: PitchScale): NewsView[] {
    return this.perform(`develop:project:${scale}`);
  }

  polishScript(film: number): NewsView[] {
    return this.perform(`develop:polish:${film}`);
  }

  attachStar(film: number, person: number): NewsView[] {
    return this.perform(`develop:attach:${film}:${person}`);
  }

  /**
   * Choose how much you spend a year, in thousands of dollars: a fixed amount, not a share of income.
   * Lowering it is always allowed; raising it is blocked while you owe money.
   */
  setSpending(thousands: number): NewsView[] {
    const pl = this.w.player;
    if (pl.id < 0 || pl.endedAt !== null) throw new Error('your life is over');
    if (!Number.isFinite(thousands)) throw new Error('spending must be a number of thousands of dollars');
    const amount = clampSpending(thousands / 1000);
    const current = this.w.people.get('floor', pl.id);
    // Stored as f32, so compare with a small tolerance: setting the same amount is not a raise.
    if (amount > current + 1e-6 && this.w.people.get('cash', pl.id) < 0) throw new Error('You owe money. Pay it down before you spend more.');
    const d = new WorldDraft(this.w);
    d.people.set('floor', pl.id, amount);
    d.emit('spending', [pl.id], { floor: Math.round(amount * 1000) / 1000 });
    this.w = d.seal();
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
    const hidden = [...h.credits].filter((c) => c.acting).sort((a, b) => (b.performance - b.notices) - (a.performance - a.notices))[0];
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

  /** Milestones achieved toward your chosen ambition so far (§11.9). */
  milestones(): Array<{ key: string; text: string }> {
    return milestones(this.hist(), this.w.player.ambition);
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
