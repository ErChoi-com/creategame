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
import { personName, studioName } from '../core/names.ts';
import { AMBITIONS, AMBITION_LINES, AMBITION_NAMES, driveSentence, playerWeights, type Ambition } from '../actor/ambition.ts';
import { GENRE_WORDS, GENRES, legibility, legibilityBand, topIndex, TYPE_WORDS, TYPES } from '../actor/persona.ts';
import { standingBand, standingRank, standingScore } from '../actor/standing.ts';
import { agencyKind } from '../leverage/agents.ts';
import { EDGE_WORDS, edgeWord, slotsOf } from '../contacts/edges.ts';
import { KIND_SLOTS, STUDIO_KINDS } from '../studio/studios.ts';
import { KIND_WORDS } from '../story/words.ts';
import { SelectShootStyle } from './beats.ts';
import { SHOOT_STYLES, type ShootStyleKey } from '../director/shoot_style.ts';
import { evaluateDirectorFriction, JOBS, studioTendencies } from '../studio/tendencies.ts';
import { greenlightProbability, momentumWords, packageStrength, projectDifficulty } from '../director/development.ts';
import { money } from '../story/money.ts';
import { eras, extendHistory, filmography, history, milestones, news, progressWords, rivals, roadNotTaken, timeline, together, trades, tradeArticles, filmReviews, viewAt, yearCard, type History, type NewsLine, type YearCard, type TradeArticle, type RottenTomatoesSummary } from '../story/history.ts';
import { itemText } from '../story/inbox.ts';
import { sketchPerson, storyBrief, type StoryBrief } from '../story/brief.ts';
import { ERA_NAMES } from '../world/genres.ts';
import { measureWords, verdict, MILESTONES } from '../story/milestones.ts';
import { lifestyleWord, moneyWords, movementWord, quarterName } from '../story/words.ts';
import { WorldDraft } from './draft.ts';
import { changeLiving, setPlayer } from './inbox.ts';
import { runYears, step } from './loop.ts';
import { payWords, playerActions, BudgetAction, HireWriter, OptionSource } from './playeractions.ts';
import { checkBudget } from './pitching.ts';
import { NameCast } from './market.ts';
import { search, searchFields, type SearchKind, type SearchOptions, type SearchRow, type Where, saleRows, type SaleRow, filmSaleRows, type FilmSaleRow } from './search.ts';
import { addPerson, createWorld, FULL, MEDIUM, SMALL } from './population.ts';
import { newPlayerState, STANCES, type Stance } from './player.ts';
import { fromSave, toSave, type SaveFile } from './save.ts';
import { FLAG, ROLE, STAGE, yearOf, type PEOPLE, type World, titleOf } from './world.ts';
import type { WorldAction } from './actions.ts';
import { KINDS, type FilmKind } from '../actor/ambition.ts';
import { canFileBankruptcy, clampSpending, playerNet, spendingPaid, SPENDING_MIN, TAX_RATE } from '../life/money.ts';
import { borrowRate, creditLimit, personProfile } from './debt.ts';
import { playerStudios } from './company_sale.ts';
import { worldBooks } from '../studio/books.ts';
import { teamCosts } from '../life/team.ts';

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

export interface ChoiceView { readonly id: string; readonly label: string; readonly detail: string; readonly cost: string; readonly group: string; readonly blocked: string | null; /** Set only when perform() needs a budget in $M. */ readonly budget?: true; /** Set only when perform() needs a source type to option. */ readonly source?: true }
export interface ProjectSlot { readonly part: string; readonly person: string | null; readonly personId: number | null }
export interface ProjectView { readonly film: number; readonly title: string; readonly kind: string; readonly budget: string; readonly writer: string | null;
  /** Where the film is: development, casting, booked (cast, waiting to shoot), shooting or post. Only casting takes cast(). */
  readonly stage: string;
  /** Jobs the studio fills itself; every other job is yours to name or leave to autofill. */
  readonly studioPicks: readonly string[]; readonly slots: readonly ProjectSlot[]; readonly parts: readonly number[] }
export interface PersonMatch { readonly id: number; readonly name: string; readonly role: string; readonly age: number; readonly alive: boolean; /** Their average salary, $M (their quote, §14.11). */ readonly salary: number; /** Their craft, 0 to 100 (open-calendar §14.11). Whoever narrates puts it in words. */ readonly skill: number; /** Their record. */ readonly credits: number; readonly noms: number; readonly wins: number }
export interface PersonFilter { readonly role?: 'actor' | 'director' | 'writer' | 'agent' | 'producer'; readonly alive?: boolean; readonly minAge?: number; readonly maxAge?: number; readonly maxSalary?: number }
const BILLING_WORDS: readonly string[] = ['lead', 'supporting', 'bit'];
const STAGE_WORDS: readonly string[] = ['casting', 'booked', 'shooting', 'post', 'released', 'dead', 'development'];
export interface InboxView { readonly id: string; readonly kind: string; readonly about?: string; /** The film the item is about, when it is about one (a casting call opens that film's casting room). */ readonly film?: number; readonly title: string; readonly body: string; readonly options: readonly ChoiceView[]; readonly defaultOption: string }
export type NewsView = NewsLine;
export interface CalendarView {
  readonly year: number; readonly season: string; readonly quarter?: string; readonly age: number;
  readonly quarters: readonly { readonly label: string; readonly state: 'now' | 'booked' | 'free'; readonly what: string | null }[];
}
export interface AdvanceResult { readonly waiting: boolean; readonly news: readonly NewsView[]; readonly recap: YearCard | null; readonly over: boolean }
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
import { setCash, setFloor } from './cash.ts';
import { setStat } from './stats.ts';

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
      shootStyles: Object.values(SHOOT_STYLES).map((x) => ({ key: x.key, label: x.label, detail: x.detail })),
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
    const genreLane = b.lane ? GENRES.indexOf(b.lane[0] as never) : r.int(0, GENRES.length - 1);
    const typeLane = b.lane ? TYPES.indexOf(b.lane[1] as never) : 3;
    const id = addPerson(d, {
      role: ROLE.actor, born: year - b.age, weights: playerWeights(o.ambition, b.lean ?? o.ambition), craft: b.craft, gift: b.gift,
      heat: b.heat, prestige: b.prestige, affection: b.affection, notoriety: b.notoriety, recognition: b.recognition, cash: b.cash, credits: 0,
      genreLane, typeLane, laneStrength: b.laneStrength, drive: 65, flags: FLAG.alive | FLAG.player,
    }, year);
    connectStart(d, b, id, year, r);
    setFloor(d, id, SPENDING_MIN); // a new life starts at the least you can spend (§11.6 analog)
    const name = o.name?.trim() || personName(o.seed, id);
    d.set('player', newPlayerState(id, name, o.background, o.ambition));
    d.emit('debut', [id], { role: ROLE.actor, age: b.age, player: true, background: o.background, ambition: o.ambition, cash: Math.round(d.people.get('cash', id) * 1000) / 1000 });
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
    const reasons = this.bookedQuarters(this.hist());
    const quarters = Array.from({ length: 8 }, (_, k) => {
      const q = w.q + k;
      const b = pl.bookings.find((x) => q >= x.start && q < x.start + x.quarters);
      const isBooked = b !== undefined || ((booked >> k) & 1) === 1;
      const title = b ? titleOf(w, b.film) : null;
      return { label: `${quarterName(q)} ${yearOf(q)}`, state: k === 0 ? 'now' as const : isBooked ? 'booked' as const : 'free' as const, what: title ? (b?.directing ? `Directing ${title}` : title) : isBooked ? (reasons.get(q) ?? 'Busy') : null };
    });
    return { year: yearOf(w.q), season: quarterName(w.q), quarter: quarterName(w.q), age: this.age(), quarters };
  }

  inbox(): InboxView[] {
    const w = this.w;
    return w.player.inbox.map((item) => {
      const t = item.film >= 0 ? titleOf(w, item.film) : '';
      const text = itemText(w.seed, item.kind, item.about, t);
      return { id: item.id, kind: item.kind, about: item.about, ...(item.film >= 0 ? { film: item.film } : {}), title: text.title, body: text.body, options: item.options.map((a) => this.view(a)), defaultOption: item.options[item.defaultIndex]?.id ?? '' };
    });
  }

  stance(): { key: Stance; label: string; detail: string } {
    const k = this.w.player.stance;
    return { key: k, ...STANCES[k] };
  }

  availableActions(): ChoiceView[] {
    return playerActions(this.w).map((a) => this.view(a));
  }

  /**
   * Ledger: where this year's money stands, in thousands of dollars. Pay is collected through the year and settled
   * once at year end (the same sum the year-end update uses): earned, less your team's cut, less tax, less what you
   * spend, added to the bank. `bankAtYearEnd` is where the bank lands if nothing else changes.
   */
  ledger() {
    const w = this.w;
    const i = w.player.id;
    const p = w.people;
    const earned = p.get('yIncome', i);
    const afterTeam = earned - teamCosts(w.player.team, earned);
    const tax = TAX_RATE * Math.max(0, afterTeam);
    const spend = p.get('floor', i);
    const cash = p.get('cash', i);
    const k = (millions: number) => Math.round(millions * 1000);
    // Only what you can pay is spent (life/money.ts spendingPaid), so the forecast takes the same amount.
    const paid = spendingPaid({ cash, peak: p.get('peak', i), floor: spend }, earned, w.player.team);
    const last = w.player.lastYear ?? null;
    return {
      earnedThisYear: k(earned), teamCut: k(earned - afterTeam), tax: k(tax), spendPerYear: k(spend),
      bankNow: k(cash), bankAtYearEnd: k(cash + playerNet(earned, w.player.team) - paid),
      debt: k(Math.max(0, p.get('debt', i))), interestPaid: k(p.get('interestPaid', i)),
      ...(last ? { lastYear: { earned: k(last.earned), kept: k(last.kept), spent: k(last.spent) } } : {}),
    };
  }

  status() {
    const w = this.w;
    const p = w.people;
    const pl = w.player;
    const i = pl.id;
    const st = { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
    const g = Array.from(GENRES, (_, k) => p.get(`g${k}` as Col, i));
    const t = Array.from({ length: 6 }, (_, k) => p.get(`t${k}` as Col, i));
    const kv = Array.from({ length: 6 }, (_, k) => p.get(`k${k}` as Col, i));
    const h = this.hist();
    const credits = h.credits.length;
    const leg = legibility(g, t);
    const agent = p.get('agent', i);
    const topKind = topIndex(kv);
    const lastYear = h.years[h.years.length - 1];
    const credit = personProfile(w, i, w.seed, i, pl.tendencies.latePayments);
    return {
      name: pl.name, background: BACKGROUNDS[pl.background as BackgroundKey]?.name ?? (pl.background === 'custom' ? 'Your own way in' : pl.background), age: this.age(), year: yearOf(w.q), season: quarterName(w.q), quarter: quarterName(w.q),
      standing: standingBand(standingScore(st)), standingRank: standingRank(standingScore(st)), movement: p.get('heat', i) === p.get('heatLast', i) && lastYear ? movementWord(Number(lastYear.d.heat), Number(lastYear.d.heatLast)) : movementWord(p.get('heat', i), p.get('heatLast', i)), // nothing yet this year: last year's way stands
      meters: { heat: Math.round(st.heat), prestige: Math.round(st.prestige), affection: Math.round(st.affection), notoriety: Math.round(st.notoriety) },
      money: moneyWords(p.get('cash', i), p.get('floor', i)) + (canFileBankruptcy(p.get('cash', i), p.get('floor', i)) ? ' You can file for bankruptcy.' : ''), lifestyle: lifestyleWord(p.get('floor', i)), cash: Math.round(p.get('cash', i) * 1000) / 1000, spendingThousands: Math.round(p.get('floor', i) * 1000),
      debt: Math.round(p.get('debt', i) * 1000) / 1000, interestPaid: Math.round(p.get('interestPaid', i) * 1000) / 1000,
      debtDue: p.get('debtDue', i) > 0 ? p.get('debtDue', i) : null, debtMissed: p.get('debtMissed', i),
      creditLimit: Math.round(creditLimit(credit) * 1000) / 1000,
      borrowRate: Math.round(borrowRate(credit, Math.max(0, p.get('debt', i)), worldBooks(w.seed).interest) * 1000) / 1000,
      // Your own animated films (game/tendencies.ts animTaken), not every animated film in town.
      animatedFilms: pl.tendencies.animTaken,
      persona: credits === 0 && leg <= 35 ? 'Nobody knows what you are yet.' : `The town sees you as ${TYPE_WORDS[TYPES[topIndex(t)] ?? 'everyman']} in ${GENRE_WORDS[GENRES[topIndex(g)] ?? 'drama']}${leg > 70 ? ', and only that' : leg > 35 ? '' : ', loosely'}.`,
      saysYesTo: credits >= 3 && (kv[topKind] as number) >= 35 ? `They think you mostly do ${KIND_WORDS[KINDS[topKind] ?? 'studio']}s.` : null,
      legibility: legibilityBand(leg),
      ambition: { key: pl.ambition, name: AMBITION_NAMES[pl.ambition], progress: progressWords(h, pl.ambition), refocused: pl.refocusedAt !== null },
      drive: lastYear ? driveSentence(Number(lastYear.d.drive), true) : 'You want this.',
      agent: agent >= 0 ? `${personName(w.seed, agent)}, ${agencyKind(standingScore({ heat: p.get('heat', agent), prestige: p.get('prestige', agent), affection: p.get('affection', agent), notoriety: p.get('notoriety', agent) })) === 'big' ? 'a big agency' : 'a boutique'}` : null,
      team: teamLines(w),
      companies: playerStudios(w).map((s) => ({
        id: s, name: studioName(w.seed, s), kind: STUDIO_KINDS[w.studios.get('kind', s)]?.name ?? 'studio',
        cash: Math.round(w.studios.get('cash', s) * 1000) / 1000, library: Math.round(w.studios.get('library', s) * 1000) / 1000,
        owner: w.studios.get('owner', s) > 0 ? studioName(w.seed, w.studios.get('owner', s) - 1) : null,
        ownerId: w.studios.get('owner', s) > 0 ? w.studios.get('owner', s) - 1 : null,
        riskShift: Math.round(w.studios.get('riskShift', s) * 100) / 100,
        // What the owner can interfere with: every unreleased film at the studio, with the
        // facts a boss reads before giving a note, firing a director, or killing a project.
        // Unreleased films are the live list (world.ts), so this never walks the whole film history.
        films: w.live.filter((f) => w.films.get('studio', f) === s && w.films.get('stage', f) !== STAGE.dead && w.films.get('stage', f) !== STAGE.released).map((f) => {
          const dir = w.films.get('director', f);
          return {
            film: f, title: titleOf(w, f), stage: STAGE_WORDS[w.films.get('stage', f)] ?? 'unknown',
            director: dir, directorName: dir >= 0 ? personName(w.seed, dir) : null,
            script: Math.round(w.films.get('script', f)), momentum: Math.round(w.films.get('momentum', f) * 100) / 100,
            budget: Math.round(w.films.get('budget', f) * 1000) / 1000, animated: w.films.get('animation', f) === 1,
          };
        }),
      })),
      gift: credits >= 3 ? (p.get('gift', i) >= 60 ? 'The camera loves you.' : p.get('gift', i) >= 40 ? 'The camera is on your side, mostly.' : 'You have to work for every frame.') : null,
      people: this.people(), stance: pl.stance, credits,
      creditsBreakdown: { acting: credits, directing: p.get('dirCredits', i), total: credits + p.get('dirCredits', i) },
      honours: { nominations: p.get('noms', i), wins: p.get('wins', i) },
      promptsThisYear: h.events.filter((e) => e.kind === 'asked' && yearOf(e.t) === yearOf(w.q)).length, isOver: this.isOver(), endReason: pl.endReason,
      lastYear: lastYear ? yearCard(h, pl.ambition, lastYear.year) : null,
    };
  }

  isOver(): boolean {
    return this.w.player.endedAt !== null; // life() alone ends a life at MAX_AGE, so the death is recorded
  }

  // ---- §11.9: the career's history (pull, never pushed) ----------------------------------------

  filmography() {
    return filmography(this.hist());
  }

  timeline() {
    return timeline(this.hist(), this.w.player.ambition, this.collaboratorDeaths());
  }

  /**
   * One year of the life as a narrator's brief (story/brief.ts): the year's news in order, its films with their
   * numbers and the game's words for them, the people in it, the shapes it gave the career, what the trades ran,
   * and the career so far. Facts only: narrator/ (or Claude, through the MCP play server) writes the chapter.
   * `year` defaults to the last year that has closed, or this one before any has.
   */
  storyBrief(year?: number): StoryBrief {
    const w = this.w;
    const h = this.hist();
    const pl = w.player;
    const i = pl.id;
    const p = w.people;
    const y = year ?? h.years.at(-1)?.year ?? yearOf(w.q);
    const rec = h.years.find((x) => x.year === y)?.d;
    const at = (k: string, live: number): number => (rec && typeof rec[k] === 'number' ? (rec[k] as number) : live);
    const st = this.status();
    const born = p.get('born', i);
    const cash = at('cash', p.get('cash', i));
    const floor = at('floor', p.get('floor', i));
    const standingNow = standingScore({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
    const protagonist = {
      name: pl.name, age: y - born, born, background: st.background,
      ambition: { name: st.ambition.name, progress: st.ambition.progress }, persona: st.persona,
      standing: {
        band: standingBand(at('standing', standingNow)), heat: Math.round(at('heat', p.get('heat', i))), prestige: Math.round(at('prestige', p.get('prestige', i))),
        affection: Math.round(at('affection', p.get('affection', i))), notoriety: Math.round(at('notoriety', p.get('notoriety', i))),
      },
      money: { words: moneyWords(cash, floor), cashM: Math.round(cash * 1000) / 1000, debtM: Math.round(at('debt', p.get('debt', i)) * 1000) / 1000, lifestyle: lifestyleWord(floor) },
      drive: rec ? driveSentence(Number(rec.drive), true) : st.drive,
      agent: st.agent,
      honours: st.honours,
      credits: h.credits.filter((c) => c.year <= y).length,
    };
    const people = this.briefPeople(h, y);
    const order = GENRES.map((g, k) => ({ g, heat: w.genreHeat[k] ?? 50 })).sort((a, b) => b.heat - a.heat);
    const world = {
      era: ERA_NAMES[w.era % ERA_NAMES.length] ?? null,
      hotGenres: order.slice(0, 3).map((x) => GENRE_WORDS[x.g]),
      coldGenres: order.slice(-2).map((x) => GENRE_WORDS[x.g]),
      trades: this.tradeArticles(y, 6).map((a) => ({ outlet: a.outletName, headline: a.headline, snippet: a.snippet, rumor: a.isRumor })),
    };
    const ended = pl.endedAt !== null && yearOf(pl.endedAt) === y;
    return storyBrief(h, y, { ambition: pl.ambition, protagonist, people, world, collaboratorDeaths: this.collaboratorDeaths(), ended, endReason: ended ? pl.endReason : null });
  }

  /** Who is in a year's chapter (story/brief.ts): the year's directors and co-stars first, then the people you know best. */
  private briefPeople(h: History, y: number) {
    const w = this.w;
    const i = w.player.id;
    const p = w.people;
    const contacts = new Map(this.people().map((x) => [x.id, x] as const));
    const why = new Map<number, string>();
    for (const c of h.credits.filter((x) => x.year === y)) {
      if (c.director >= 0 && c.director !== i) why.set(c.director, `directed ${c.title}`);
      for (const x of c.cast.slice().sort((a, b) => (a[1] as number) - (b[1] as number)).slice(0, 4)) {
        const o = x[0] as number;
        if (o !== i && !why.has(o)) why.set(o, `${['led', 'co-starred in', 'had a small part in'][x[1] as number] ?? 'was in'} ${c.title}`);
      }
    }
    const agent = p.get('agent', i);
    if (agent >= 0 && !why.has(agent)) why.set(agent, 'your agent');
    for (const id of contacts.keys()) if (!why.has(id) && why.size < 12) why.set(id, 'someone you know');
    return [...why.entries()].slice(0, 12).map(([o, reason]) => this.briefPerson(h, y, o, reason, contacts.get(o)));
  }

  private briefPerson(h: History, y: number, o: number, reason: string, c: ReturnType<Game['people']>[number] | undefined) {
    const w = this.w;
    const p = w.people;
    const roles = p.get('role', o);
    const sto = standingScore({ heat: p.get('heat', o), prestige: p.get('prestige', o), affection: p.get('affection', o), notoriety: p.get('notoriety', o) });
    return {
      name: personName(w.seed, o), role: c?.role ?? (roles & ROLE.director ? 'director' : roles & ROLE.agent ? 'agent' : roles & ROLE.producer ? 'producer' : 'actor'),
      age: y - p.get('born', o), alive: (p.get('flags', o) & FLAG.alive) !== 0, relation: c?.relation ?? 'someone you worked with', met: c?.met ?? 'on set',
      filmsTogether: c?.films.length ?? together(h, o).films.length, standing: standingBand(sto), why: reason,
      // Meters are only known as they are now, so only the latest year gets a sketch.
      sketch: y >= (h.years.at(-1)?.year ?? y) ? sketchPerson({
        age: y - p.get('born', o), heat: p.get('heat', o), heatLast: p.get('heatLast', o), prestige: p.get('prestige', o),
        notoriety: p.get('notoriety', o), affection: p.get('affection', o), craft: p.get('craft', o), drive: p.get('drive', o),
        credits: p.get('credits', o), noms: p.get('noms', o), wins: p.get('wins', o),
      }) : null,
    };
  }

  private collaboratorDeaths(): { year: number; who: number }[] {
    const h = this.hist();
    const collaborators = new Set<number>();
    for (const c of h.credits) for (const x of c.cast) collaborators.add(x[0] as number);
    collaborators.delete(h.person);
    const deaths: { year: number; who: number }[] = [];
    for (const e of this.w.log.since(0)) if (e.kind === 'died' && collaborators.has(e.actors[0] ?? -1)) deaths.push({ year: yearOf(e.t), who: e.actors[0] as number });
    return deaths;
  }

  roadNotTaken() {
    const h = this.hist();
    const wanted = new Set(h.events.filter((e) => e.kind === 'passed_role').map((e) => Number(e.data.film)));
    const releases = new Map<number, WorldEvent>();
    const later = new Map<number, number>();
    if (wanted.size) for (const e of this.w.log.since(0)) {
      if (e.kind === 'released' && wanted.has(Number(e.data.film))) releases.set(Number(e.data.film), e);
      if (e.kind === 'reappraised' && wanted.has(Number(e.data.film))) later.set(Number(e.data.film), yearOf(e.t));
    }
    return roadNotTaken(h, releases, later);
  }

  /** Contacts: the top eight people you know, how you know them, and what you've been through (design docs: Rolodex). */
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
    const h = history(w.log, w.seed, id, w.people.get('born', id), this.titler);
    return { name: nameOf(w, id), age: yearOf(w.q) - w.people.get('born', id), alive: (w.people.get('flags', id) & FLAG.alive) !== 0, skill: Math.round(w.people.get('craft', id)), films: filmography(h, w.player.id), withYou: together(this.hist(), id) };
  }

  eras() {
    return eras(this.hist());
  }

  trades(year = yearOf(this.w.q) - 1): string[] {
    return trades(this.w.log, this.w.seed, year, this.tradeTables());
  }

  tradeArticles(year = yearOf(this.w.q) - 1, limit = 12): TradeArticle[] {
    return tradeArticles(this.w.log, this.w.seed, year, this.tradeTables(), limit);
  }

  filmReviews(filmId: number): RottenTomatoesSummary | null {
    return filmReviews(this.w.log, this.w.seed, filmId, this.tradeTables());
  }

  // ---- writes ------------------------------------------------------------------------------

  setStance(key: Stance): void {
    if (!(key in STANCES)) throw new Error(`unknown stance: ${key}`);
    const d = new WorldDraft(this.w);
    setPlayer(d, () => ({ stance: key }));
    d.emit('stance', [this.w.player.id], { stance: key });
    this.w = d.seal();
  }

  /** The listed action at the budget you name, in $M. Only the actions that make a film of your size take one, and they need it. The source is named the same way, for the one action that options one (develop:option). */
  private actionAt(actionId: string, budget: number | undefined, source: string | undefined) {
    const a = playerActions(this.w, budget === undefined ? null : checkBudget(budget), source === undefined ? null : source).find((x) => x.id === actionId);
    if (!a) throw new Error(`no such action right now: ${actionId}`);
    if (budget !== undefined && !(a instanceof BudgetAction)) throw new Error(`${actionId} takes no budget`);
    if (source !== undefined && !(a instanceof OptionSource)) throw new Error(`${actionId} takes no source`);
    return a;
  }

  /** What an action would be at this budget, the odds in words, without doing it. */
  preview(actionId: string, budget?: number, source?: string): ChoiceView {
    return this.view(this.actionAt(actionId, budget, source));
  }

  perform(actionId: string, budget?: number, source?: string): NewsView[] {
    const a = this.actionAt(actionId, budget, source);
    if (a instanceof BudgetAction && a.budget === null) throw new Error(`${actionId} needs a budget in $M, any amount: 0.5 is $500K, 120 is $120M`);
    if (a instanceof OptionSource && a.source === null) throw new Error(`${actionId} needs a source: novel, comic, true_story, video_game or stage`);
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
    // A blocked choice changes nothing: the item stays, so a "take" never turns into a pass.
    if (why) throw new Error(why);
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
      const writer = f.get('writer', film);
      out.push({ film, title: titleOf(w, film), stage: STAGE_WORDS[st] ?? 'post', kind, budget: money(f.get('budget', film)), writer: writer >= 0 ? nameOf(w, writer) : null, studioPicks: Object.entries(JOBS).filter(([, bit]) => f.get('studioPicks', film) & bit).map(([job]) => job), slots, parts: [nl, ns, nb] });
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
      const tend = studioTendencies(w.seed, w.studios, studio);
      const star = f.get('reserved', film);
      const starBankability = star >= 0 ? w.people.get('heat', star) : 0;
      const rawTrust = w.player.goodwill[studio] ?? 0;
      const frict = evaluateDirectorFriction(
        rawTrust,
        tend.riskAppetite,
        budget,
        w.people.get('prestige', pid),
        w.people.get('craft', pid),
        starBankability,
      );
      const diff = projectDifficulty(budget, heat, tend.riskAppetite, frict.difficultyPenalty);
      const pkg = packageStrength(w.player.id >= 0 ? 50 : 40, w.people.get('craft', pid), f.get('script', film), starBankability, heat, tend.starReliance);
      const mom = f.get('momentum', film);
      const pGreen = greenlightProbability(pkg, diff, mom);
      out.push({
        film,
        title: titleOf(w, film),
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
  studioTendencies(): Array<{
    id: number;
    kind: string;
    riskAppetite: number;
    starReliance: number;
    noteFrequency: number;
    noteSeverity: number;
    marketingPush: number;
    distributionLeverage: number;
  }> {
    const w = this.w;
    const s = w.studios;
    const out: Array<{
      id: number;
      kind: string;
      riskAppetite: number;
      starReliance: number;
      noteFrequency: number;
      noteSeverity: number;
      marketingPush: number;
      distributionLeverage: number;
    }> = [];
    for (let i = 0; i < s.count; i++) {
      const kindIdx = s.get('kind', i);
      const tend = studioTendencies(w.seed, w.studios, i);
      const kind = STUDIO_KINDS[kindIdx]?.name ?? 'studio';
      out.push({
        id: i,
        kind,
        riskAppetite: tend.riskAppetite,
        starReliance: tend.starReliance,
        noteFrequency: tend.noteFrequency,
        noteSeverity: tend.noteSeverity,
        marketingPush: tend.marketingPush,
        distributionLeverage: tend.distributionLeverage,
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
    if (mutations.cash !== undefined) setCash(d, 'person', pid, mutations.cash);
    if (mutations.heat !== undefined) setStat(d, pid, 'heat', mutations.heat);
    if (mutations.prestige !== undefined) setStat(d, pid, 'prestige', mutations.prestige);
    if (mutations.affection !== undefined) setStat(d, pid, 'affection', mutations.affection);
    if (mutations.notoriety !== undefined) setStat(d, pid, 'notoriety', mutations.notoriety);
    if (mutations.craft !== undefined) setStat(d, pid, 'craft', mutations.craft);
    if (mutations.gift !== undefined) setStat(d, pid, 'gift', mutations.gift);
    if (mutations.drive !== undefined) setStat(d, pid, 'drive', mutations.drive);
    if (mutations.spendingFloor !== undefined) setFloor(d, pid, Math.max(0.06, mutations.spendingFloor));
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

  // orphan-ok: test admin helper for studio trust
  adminSetStudioTrust(studioId: number, trustVal: number): { studioId: number; trust: number } {
    const d = new WorldDraft(this.w);
    const clampedTrust = clamp(trustVal, -50, 50);
    setPlayer(d, (p) => ({
      goodwill: { ...p.goodwill, [studioId]: clampedTrust },
    }));
    this.w = d.seal();
    return { studioId, trust: clampedTrust };
  }

  /** Search people, films, studios or franchises by any field a player could know (search.ts). */
  find(kind: SearchKind, where: Where = {}, options: SearchOptions = {}): { total: number; rows: SearchRow[] } {
    return search(this.w, kind, where, options);
  }

  /** Who bid for a series (or for any), from whom, and for how much. */
  franchiseSales(franchise?: number): SaleRow[] {
    if (franchise !== undefined && !(franchise >= 0 && franchise < this.w.franchises.count)) throw new Error(`no such franchise: ${franchise}`);
    return saleRows(this.w, franchise);
  }

  /** Finished films sold before release (or one film's sale): who sold, who bought, for how much. */
  filmSales(film?: number): FilmSaleRow[] {
    if (film !== undefined && !(film >= 0 && film < this.w.films.count)) throw new Error(`no such film: ${film}`);
    return filmSaleRows(this.w, film);
  }

  /** What each kind can be searched by. */
  findFields(kind: SearchKind): Record<string, string> {
    return searchFields(this.w, kind);
  }

  /**
   * Everyone whose name contains `name` (names repeat, so every match is returned). With no name but a role or a
   * price limit, you browse those still working who match, the dearest first.
   */
  findPeople(name: string, limit = 25, only: PersonFilter = {}): PersonMatch[] {
    const q = name.trim();
    if (!q && !only.role && only.maxSalary === undefined) return [];
    const where: Where = {
      name: q || undefined, role: only.role, alive: only.alive || undefined,
      age: only.minAge === undefined && only.maxAge === undefined ? undefined : { min: only.minAge, max: only.maxAge === Infinity ? undefined : only.maxAge },
      salary: only.maxSalary === undefined || only.maxSalary === Infinity ? undefined : { max: only.maxSalary },
    };
    return this.find('person', where, { sort: q ? 'id' : '-salary', limit }).rows as unknown as PersonMatch[];
  }

  /** Bring any writer to your film, or yourself, for a new draft (§7.4). */
  hireWriter(film: number, person: number): NewsView[] {
    const a = new HireWriter(film, person);
    const why = a.blocked(this.w);
    if (why) throw new Error(why);
    this.w = a.perform(this.w, this.rngFor(a.id)).state;
    return this.freshNews();
  }

  /** Name anyone alive for a part in one of your films while it is still casting (§14.3). */
  castNamed(film: number, billing: number, person: number, salary?: number): NewsView[] {
    const a = new NameCast(film, billing, person, salary);
    const why = a.blocked(this.w);
    if (why) throw new Error(why);
    this.w = a.perform(this.w, this.rngFor(a.id)).state;
    return this.freshNews();
  }

  selfFinanceFilm(budget: number): NewsView[] {
    return this.perform('pitch:self_finance', budget);
  }

  developProject(budget: number): NewsView[] {
    return this.perform('develop:project', budget);
  }

  polishScript(film: number): NewsView[] {
    return this.perform(`develop:polish:${film}`);
  }

  // orphan-ok: facade helper for star packaging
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
    changeLiving(d, amount);
    d.emit('spending', [pl.id], { floor: Math.round(amount * 1000) / 1000, asked: Math.round(thousands) / 1000 });
    this.w = d.seal();
    return this.freshNews();
  }

  /**
   * Run the world until something needs an answer, or the year ends. Quiet quarters fold (§11.7).
   * The calendar moves at most `quarters` quarters: a number you give is never passed (the user's rule, 2026-11-27).
   */
  advance(quarters = Infinity): AdvanceResult {
    if (this.isOver()) return { waiting: false, news: this.freshNews(), recap: null, over: true };
    if (this.w.player.inbox.length) return { waiting: true, news: this.freshNews(), recap: null, over: false };
    let recap: YearCard | null = null;
    let passed = 0;
    for (let guard = 0; guard < 8 && passed < quarters; guard++) {
      const out = step(this.w);
      if (out.result !== 'input') passed++;
      this.w = out.world;
      if (out.result === 'year') recap = yearCard(this.hist(), this.w.player.ambition, yearOf(this.w.q) - 1);
      if (out.result === 'input' || out.result === 'year' || this.isOver()) break;
    }
    return { waiting: this.w.player.inbox.length > 0, news: this.freshNews(), recap, over: this.isOver() };
  }

  obituary() {
    const w = this.w;
    const p = w.people;
    const pl = w.player;
    const i = pl.id;
    const h = this.hist();
    const v = viewAt(h);
    // Milestones read year-end money. The peak shown also counts your start and today.
    const born = h.events.find((e) => e.kind === 'debut')?.data.cash;
    const peak = Math.max(v.peakCash, p.get('cash', i), typeof born === 'number' ? born : 0);
    const main = pl.ambition;
    // One rule for a milestone: the hub's, reached once and kept (a second check here disagreed with it).
    const score = (a: Ambition): number => milestones(h, a).length / MILESTONES[a].length;
    const hidden = [...h.credits].filter((c) => c.acting).sort((a, b) => (b.performance - b.notices) - (a.performance - a.notices))[0];
    return {
      name: pl.name, born: p.get('born', i), age: this.age(), ended: pl.endReason ?? 'still working',
      ambition: { key: main, name: AMBITION_NAMES[main], measure: measureWords({ ...v, peakCash: peak }, main), verdict: verdict(score(main)), reached: milestones(h, main).map((m) => m.text), refocusedAt: pl.refocusedAt !== null ? yearOf(pl.refocusedAt) : null },
      others: AMBITIONS.filter((a) => a !== main && score(a) >= 0.5).map((a) => `${AMBITION_NAMES[a]}: ${measureWords(v, a)}`),
      credits: filmography(h).map((f) => ({ title: f.title, year: f.year, part: f.part, roles: f.roles, reviews: f.reviews, audience: f.audience, boxOffice: f.boxOffice, awards: f.awards, whatItDid: f.whatItDid })),
      bestHiddenPerformance: hidden && hidden.performance - hidden.notices >= 8 ? { title: hidden.title, year: hidden.year } : null,
      // Its public counterpart (part-09 §9.9): the work nobody saw until they did.
      rediscovered: filmography(h).filter((f) => f.rediscovered !== null).map((f) => ({ title: f.title, year: f.rediscovered as number, wasOut: f.year })),
      honours: { nominations: v.noms, wins: v.wins, ...(v.honours ? { other: v.honours } : {}) },
      money: moneyWords(p.get('cash', i), p.get('floor', i)), peakMoney: Math.round(peak * 10) / 10,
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

  /** Reads the live world, so a cached history names films the same way every screen does. */
  private readonly titler = (film: number): string => titleOf(this.w, film);

  private tradeTables() {
    return { edges: this.w.edges, people: this.w.people, films: this.w.films, titleOf: this.titler };
  }

  /** For the debugger: put in a state that did not come from a move. Anything read from the old one is dropped. */
  adopt(world: World): void {
    this.w = world;
    // The history cache only reads new log records, so it cannot follow a restore or a patched column.
    this.cache = null;
  }

  private hist(): History {
    if (this.cache?.seen === this.w.log.size) return this.cache;
    this.cache = extendHistory(this.cache ?? { seed: this.w.seed, titleOf: this.titler, person: this.w.player.id, born: this.w.people.get('born', this.w.player.id), events: [], credits: [], years: [], awards: new Map(), seen: 0 }, this.w.log);
    return this.cache;
  }

  private age(): number {
    // An ended life stops aging: the yearly death is followed by the move into the next year.
    return yearOf(this.w.player.endedAt ?? this.w.q) - this.w.people.get('born', this.w.player.id);
  }

  private view(a: WorldAction): ChoiceView {
    return { ...a.describe(this.w), blocked: a.blocked(this.w), ...(a instanceof BudgetAction ? { budget: true as const } : {}), ...(a instanceof OptionSource ? { source: true as const } : {}) };
  }

  private rngFor(id: string) {
    let x = 0;
    for (let k = 0; k < id.length; k++) x = (Math.imul(x, 31) + id.charCodeAt(k)) | 0;
    return stream(this.w.seed, Purpose.player, hashKey(x), this.w.q, this.w.player.itemSeq);
  }

  /**
   * The quarters the player was booked, and why, read from the log. The calendar shows the reason
   * (a film's title wins over it); the news treats every key as a quarter that was not quiet.
   */
  private bookedQuarters(h: History): Map<number, string> {
    const out = new Map<number, string>();
    const mark = (from: number, n: number, text: string): void => { for (let k = 0; k < n; k++) out.set(from + k, text); };
    const small: Record<string, string> = { theatre: 'A theatre run', student: 'A student film', commercial: 'A commercial', background: 'Background work' };
    for (const e of h.events) {
      if (e.kind === 'took_role') {
        const offer = this.w.log.get(e.causes[0] ?? -1);
        if (offer) mark(Number(offer.data.start), Number(offer.data.quarters), 'On a film');
      }
      if (e.kind === 'small_work') mark(e.t, Number(e.data.quarters ?? 1), small[String(e.data.kind)] ?? 'Small work');
      if (e.kind === 'short') mark(e.t, Number(e.data.quarters ?? 1), 'Making your short');
      if (e.kind === 'agent_search') mark(e.t, Number(e.data.quarters ?? 1), 'Meeting agents');
      if (e.kind === 'pitched') {
        // A green light ('development' scale) is not your quarter's work, and director jail books nothing.
        if (e.data.scale !== 'development' && e.data.reason !== 'director_jail') mark(e.t, 1, e.data.stage === 'development' ? 'Developing a script' : 'Pitching');
        if (e.data.success && e.data.quarters !== undefined) mark(Number(e.data.start), Number(e.data.quarters), 'On a film');
      }
      if (e.kind === 'script_note' && e.data.choice === 'polish') mark(e.t, 1, 'Polishing a script');
      if (e.kind === 'disappeared') mark(e.t, 4, 'Away from it all');
      if (e.kind === 'prep' && e.data.choice === 'transform') {
        const film = Number(e.data.film);
        mark(this.w.films.get('start', film) + this.w.films.get('quarters', film), 1, 'Recovering from the transformation');
      }
    }
    return out;
  }

  private freshNews(): NewsView[] {
    const h = this.hist();
    const out = news(h, this.newsFrom, this.w.log.size, this.newsQ, this.w.q, this.w.player.stance, new Set(this.bookedQuarters(h).keys()));
    this.newsFrom = this.w.log.size;
    this.newsQ = this.w.q;
    return out;
  }
}
