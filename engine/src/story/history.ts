/**
 * design/open-calendar-redesign.md §12.1 (the story layer) and §11.9 (your career's history): pure
 * readings of the world event log. Nothing here changes the simulation; nothing here is read by it.
 * One pass over the log builds a person's history; every view (the reveal, the filmography, the
 * timeline, the road not taken, people, eras, the Recap, the obituary, the trades) is a function
 * of that history. Checks such as "breakout", "typecast", "comeback" and "rival" are readings
 * (§12.3), never engine events.
 */
import { filmWord, lifestyleWord } from './words.ts';
import type { EventLog, WorldEvent } from '../core/events.ts';
import { personName, plainTitles, studioName, type Titler } from '../core/names.ts';
import { AMBITIONS, AMBITION_NAMES, type Ambition } from '../actor/ambition.ts';
import { GENRE_WORDS, GENRES, TYPE_WORDS, TYPES } from '../actor/persona.ts';
import { standingBand } from '../actor/standing.ts';
import { audienceWord, criticWord, festivalBuzzWord, festivalName, moneyWords, movementWord, performanceWord, quarterWords, roiWord, yearOfQ } from './words.ts';
import { money } from './money.ts';
import { KINDS } from '../actor/ambition.ts';
import { stream, Purpose } from '../core/rng.ts';
import { MILESTONES, type MilestoneDef } from './milestones.ts';
import { momentAfter } from '../actor/onset.ts';

/**
 * PLACEHOLDERS. None of these numbers comes from a design source or from real-world box office.
 * They are tunable guesses that set how the revenue is split for display.
 *
 * Scope is set here:
 *   domestic share  = domesticBase[kind] + domesticTilt[genre] + domesticSpread × gauss (theatrical
 *                     only: TV has no domestic or international split, so its share is null),
 *                     clamped to [domesticFloor, domesticCeiling];
 *   TV licensing    = licensingBase + licensingSpread × gauss, clamped to [licensingFloor,
 *                     licensingCeiling]. Advertising is the rest of TV revenue.
 *
 * Display-only: these shares are worked out when a history is read. They never change gross, ROI,
 * profit or studio cash. Randomness comes from the world seed and the film id, so one world always
 * splits a film the same way, and different films differ.
 */
export const SPLIT = {
  domesticBase: { indie: 0.55, studio: 0.5, tentpole: 0.45, sequel: 0.5, prestige: 0.55 } as Readonly<Record<string, number>>,
  domesticTilt: {
    comedy: 0.04, family: 0.03, romance: 0.03, period: 0.02, drama: 0, crime: 0,
    horror: -0.02, thriller: -0.02, scifi: -0.03, action: -0.04, // 2026-12-11: home sports travels least, superhero most
    sports: 0.07, western: 0.05, musical: 0.02, war: 0.01, fantasy: -0.04, superhero: -0.05,
  } as Readonly<Record<string, number>>,
  domesticSpread: 0.1,
  domesticFloor: 0.2,
  domesticCeiling: 0.8,
  licensingBase: 0.6,
  licensingSpread: 0.12,
  licensingFloor: 0.3,
  licensingCeiling: 0.9,
};

export interface RevenueSplit {
  /** Share of gross taken at home. Null for TV, which has no domestic or international split. */
  readonly domesticShare: number | null;
  /** TV only: share of revenue from licensing (advertising is the rest). Null for theatrical. */
  readonly licensingShare: number | null;
}

const clampTo = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** The display split for one release. Draws from its own stream (Purpose.split), keyed by film. */
export function revenueSplit(seed: number, film: number, kind: string, genre: string): RevenueSplit {
  const r = stream(seed, Purpose.split, film);
  const dz = r.gauss();
  const lz = r.gauss();
  // Both draws always happen, in this order, so TV's licensing draw is the same whatever kind it is.
  const domesticShare = kind === 'tv'
    ? null
    : clampTo(
      (SPLIT.domesticBase[kind] ?? 0.5) + (SPLIT.domesticTilt[genre] ?? 0) + SPLIT.domesticSpread * dz,
      SPLIT.domesticFloor, SPLIT.domesticCeiling,
    );
  const licensingShare = kind === 'tv'
    ? clampTo(SPLIT.licensingBase + SPLIT.licensingSpread * lz, SPLIT.licensingFloor, SPLIT.licensingCeiling)
    : null;
  return { domesticShare, licensingShare };
}

/** Domestic gross in $M, rounded to $1K, or null when there is no split (TV). International is the rest. */
export function domesticGross(c: CreditFact): number | null {
  if (c.domesticShare === null) return null;
  return Math.round(c.gross * c.domesticShare * 1000) / 1000;
}

const BILLING_WORDS = ['the lead', 'a supporting part', 'a small part'];
const listWords = (xs: readonly string[]): string => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? 'a part');
const actingParts = (billings: readonly number[]): string[] => billings.map((b) => BILLING_WORDS[b] ?? 'a part');
/** One readable credit line: "writer, director, and the lead". */
function creditLine(c: CreditFact, disowned: boolean): string {
  const crew = [...(c.writing ? ['writer'] : []), ...(c.directing ? [disowned ? 'director (disowned as Alan Smithee)' : 'director'] : [])];
  if (!crew.length) return listWords(actingParts(c.billings));
  return c.acting ? `${crew.join(', ')}, and ${listWords(actingParts(c.billings))}` : crew.join(' and ');
}
const CAST_NOW = ' Name your cast before you move time on, or the casting director fills the open parts.';

type Num = number;
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

/** One credit, as the log records it. */
export interface CreditFact {
  readonly ev: number;
  readonly t: number;
  readonly year: number;
  readonly film: number;
  readonly title: string;
  readonly kind: number;
  readonly genre: number;
  readonly budget: number;
  readonly director: number;
  readonly franchise: number;
  readonly installment: number;
  readonly critic: number;
  readonly audience: number;
  readonly gross: number;
  readonly roi: number;
  /** The opening the town expected and the one it got, $M (part-09 §9.5). Null on releases logged before. */
  readonly forecast: number | null;
  /** The date's share of the audience (part-08 §8.6) and how many films of its genre came out with it; null in old logs. */
  readonly window: number | null;
  readonly rivals: number | null;
  /** What the film earned in toys, games and licences (mogul-features step 4); 0 when nothing, as in old logs. */
  readonly merch: number;
  /** The film was animated (actor/animation.ts); false on releases logged before. */
  readonly animated: boolean;
  readonly opening: number | null;
  readonly edit: number;
  /** You directed it (even if you also acted in it). */
  readonly directing: boolean;
  /** You are in its cast. A film you direct and star in is both `directing` and `acting` (§14.9). */
  readonly acting: boolean;
  readonly billing: number;
  readonly billings: readonly number[];
  /** You wrote the script. `writer` is whoever did; -1 when the record names nobody. */
  readonly writing: boolean;
  readonly writer: number;
  readonly type: number;
  readonly notices: number;
  readonly performance: number;
  readonly fee: number;
  /** Marketing spend, $M. Null on releases logged before the field existed. */
  readonly marketing: number | null;
  /** Studio profit, $M: 62% of gross, less budget and marketing (production.ts). Null when unlogged. */
  readonly profit: number | null;
  /** The studio that released it, named from its id at read time (names stay out of the log). */
  readonly studioName: string | null;
  /** Your back-end share (net points), $M, kept apart from the guaranteed fee. Null when unlogged. */
  readonly bonus: number | null;
  /** The share of the takings you held, as a fraction; 0 with none. */
  readonly points: number;
  readonly selfFinanced: boolean;
  /** Display split: share of gross at home (see SPLIT). Null for TV. Derived from seed and film, never logged. */
  readonly domesticShare: number | null;
  /** TV only: licensing share of revenue (see SPLIT). Null for theatrical. */
  readonly licensingShare: number | null;
  readonly flags: number;
  readonly heatDelta: number;
  readonly cast: readonly (readonly number[])[];
  readonly causes: readonly number[];
}

export interface YearFact {
  readonly year: number;
  readonly t: number;
  readonly d: WorldEvent['data'];
}

/** Everything the log says about one person, in order. */
export interface History {
  readonly seed: number;
  /** The film's title, from the game (a sequel's name needs its series, which the log lacks). */
  readonly titleOf: Titler;
  readonly person: number;
  readonly born: number;
  readonly events: readonly WorldEvent[];
  readonly credits: readonly CreditFact[];
  readonly years: readonly YearFact[];
  /** Awards by film: 'won' | 'nominated' | 'critics' | 'festival'. */
  readonly awards: ReadonlyMap<number, readonly string[]>;
}

function credit(seed: number, titled: Titler, person: number, e: WorldEvent): CreditFact | null {
  const d = e.data;
  const cast = (d.cast as readonly (readonly number[])[]) ?? [];
  // You can play several parts: the credit reads from the biggest one, pays them all, and names them all.
  const parts = cast.filter((x) => x[0] === person).sort((a, b) => (a[1] as number) - (b[1] as number));
  const mine = parts[0];
  const total = (k: number): number => parts.reduce((s, x) => s + ((x[k] as number | undefined) ?? 0), 0);
  const directing = d.director === person;
  const writing = d.writer === person;
  if (!mine && !directing && !writing) return null;
  return {
    writing, writer: typeof d.writer === 'number' ? d.writer : -1,
    ev: e.id, t: e.t, year: yearOfQ(e.t), film: num(d.film), title: titled(num(d.film)), kind: num(d.kind), genre: num(d.genre),
    budget: num(d.budget), director: num(d.director), franchise: num(d.franchise), installment: num(d.installment), critic: num(d.critic), audience: num(d.audience),
    // A film you direct is a directed film, even when you also act in it (§14.9: acting and directing together).
    gross: num(d.gross), roi: num(d.roi), forecast: typeof d.forecast === 'number' ? d.forecast : null, window: typeof d.window === 'number' ? d.window : null, rivals: typeof d.rivals === 'number' ? d.rivals : null, merch: typeof d.merch === 'number' ? d.merch : 0, animated: d.animated === true, opening: typeof d.opening === 'number' ? d.opening : null, edit: num(d.edit), directing, acting: !!mine, billing: mine ? (mine[1] as Num) : -1, type: mine ? (mine[2] as Num) : -1,
    notices: mine ? (mine[3] as Num) : 0, performance: mine ? (mine[4] as Num) : 0, fee: total(5), billings: parts.map((x) => x[1] as Num), flags: mine ? (mine[6] as Num) : 0,
    heatDelta: mine ? (mine[7] as Num) : 0, marketing: typeof d.marketing === 'number' ? d.marketing : null,
    profit: typeof d.profit === 'number' ? d.profit : null, studioName: typeof d.studio === 'number' && d.studio >= 0 ? studioName(seed, num(d.studio)) : null,
    bonus: mine && typeof mine[8] === 'number' ? total(8) : null, points: total(9), selfFinanced: d.selfFinanced === true,
    ...revenueSplit(seed, num(d.film), KINDS[num(d.kind)] ?? '', GENRES[num(d.genre)] ?? ''),
    cast, causes: e.causes,
  };
}

/** Add one event to a history (only if it is about this person). */
function feed(h: { -readonly [K in keyof History]: History[K] } & { events: WorldEvent[]; credits: CreditFact[]; years: YearFact[]; awards: Map<number, string[]> }, e: WorldEvent): void {
  if (!e.actors.includes(h.person)) return;
  h.events.push(e);
  if (e.kind === 'released') {
    const c = credit(h.seed, h.titleOf, h.person, e);
    if (c) h.credits.push(c);
  } else if (e.kind === 'year') h.years.push({ year: yearOfQ(e.t), t: e.t, d: e.data });
  else if ((e.kind === 'won' || e.kind === 'nominated') && e.actors[0] === h.person) h.awards.set(num(e.data.film), [...(h.awards.get(num(e.data.film)) ?? []), e.kind]);
  else if (e.kind === 'honour') h.awards.set(num(e.data.film), [...(h.awards.get(num(e.data.film)) ?? []), String(e.data.kind)]);
}

export function history(log: EventLog, seed: number, person: number, born: number, titleOf: Titler = plainTitles(seed)): History {
  return extendHistory({ seed, titleOf, person, born, events: [], credits: [], years: [], awards: new Map(), seen: 0 }, log);
}

/**
 * A history read up to the end of `log`, continuing from what `prev` already read. The log is
 * append-only, so reading only the new records gives the same history as reading from the start.
 */
export function extendHistory(prev: History & { seen: number }, log: EventLog): History & { seen: number } {
  const h = { ...prev, events: [...prev.events], credits: [...prev.credits], years: [...prev.years], awards: new Map(prev.awards as Map<number, string[]>) };
  for (const e of log.since(prev.seen)) feed(h, e);
  return { ...h, seen: log.size };
}

// ---- checks: readings, not events (§12.3) ----------------------------------------------------

/** The films of yours the town went back to (part-09 §9.9, game/cult.ts): film → the year it was reappraised. */
export function rediscovered(h: History): Map<number, number> {
  const out = new Map<number, number>();
  for (const e of h.events) if (e.kind === 'reappraised') out.set(num(e.data.film), yearOfQ(e.t));
  return out;
}

/** The breakout: the first film whose Heat jumped 10 or more, from a small film or a small part. A later jump is a step up. */
export function breakout(h: History): CreditFact | undefined {
  return h.credits.find((c) => c.acting && c.heatDelta >= 10 && (c.budget < 25 || c.billing >= 1));
}

/** The film after which the town only saw one thing in you (legibility crossed 70 that year). */
export function typecastYear(h: History): number | null {
  for (let k = 1; k < h.years.length; k++) {
    if (num(h.years[k]?.d.legibility) > 70 && num(h.years[k - 1]?.d.legibility) <= 70) return h.years[k]?.year ?? null;
  }
  return null;
}

/** A comeback: a Heat jump of 8+ after four or more years under 25, having once been 35+. */
export function comebacks(h: History): CreditFact[] {
  return h.credits.filter((c) => {
    if (c.heatDelta < 8) return false;
    const before = h.years.filter((y) => y.year < c.year);
    const last4 = before.slice(-4);
    return last4.length === 4 && last4.every((y) => num(y.d.heat) < 25) && before.slice(0, -4).some((y) => num(y.d.heat) >= 35);
  });
}

/** Rivals: people you clashed with at least twice (shared nominations, a part one of you got). */
export function rivals(h: History): number[] {
  const n = new Map<number, number>();
  for (const e of h.events) {
    if (e.kind === 'nominated' || e.kind === 'won') for (const o of e.actors) if (o !== h.person) n.set(o, (n.get(o) ?? 0) + 1);
    if (e.kind === 'passed_role' && num(e.data.tookIt) >= 0) n.set(num(e.data.tookIt), (n.get(num(e.data.tookIt)) ?? 0) + 1);
  }
  return [...n.entries()].filter(([, k]) => k >= 2).map(([o]) => o);
}

export interface Reached { readonly key: string; readonly text: string; readonly year: number }

/** The facts a milestone check reads, kept as running totals while walking a history. */
export interface MilestoneView {
  readonly born: number;
  readonly credits: readonly CreditFact[];
  readonly honours: number;
  readonly noms: number;
  readonly wins: number;
  readonly peakCash: number;
  readonly cash: number;
  readonly lastYear: number;
  readonly asked: (kind: string) => boolean;
}

/** Walk a history once, calling `at` with the running view after each event. */
function walk(h: History, at: (v: MilestoneView, e: WorldEvent) => void): MilestoneView {
  const credits: CreditFact[] = [];
  const asked = new Set<string>();
  let honours = 0, noms = 0, wins = 0, peakCash = 0, cash = 0, lastYear = 0;
  let ci = 0;
  const view = (): MilestoneView => ({ born: h.born, credits, honours, noms, wins, peakCash, cash, lastYear, asked: (k) => asked.has(k) });
  for (const e of h.events) {
    if (e.kind === 'released') { while (ci < h.credits.length && (h.credits[ci] as CreditFact).ev <= e.id) credits.push(h.credits[ci++] as CreditFact); }
    else if (e.kind === 'honour' || (e.kind === 'short' && e.data.festival === true)) honours++;
    else if ((e.kind === 'nominated' || e.kind === 'won') && e.actors[0] === h.person) { noms++; if (e.kind === 'won') wins++; }
    else if (e.kind === 'year') { cash = num(e.data.cash); peakCash = Math.max(peakCash, cash); lastYear = yearOfQ(e.t); }
    else if (e.kind === 'asked') asked.add(String(e.data.kind));
    else continue;
    at(view(), e);
  }
  return view();
}

/** The view as of the end of the history. */
export function viewAt(h: History): MilestoneView {
  return walk(h, () => undefined);
}

const reachedCache = new WeakMap<History, Map<Ambition, Reached[]>>();

/** Milestones in the order they were reached, from the log alone. */
export function milestones(h: History, ambition: Ambition): Reached[] {
  const memo = reachedCache.get(h)?.get(ambition);
  if (memo) return memo;
  const out: Reached[] = [];
  const defs = MILESTONES[ambition];
  walk(h, (v, e) => {
    for (const m of defs) if (!out.some((r) => r.key === m.key) && m.reached(v)) out.push({ key: m.key, text: m.text, year: yearOfQ(e.t) });
  });
  const map = reachedCache.get(h) ?? new Map<Ambition, Reached[]>();
  map.set(ambition, out);
  reachedCache.set(h, map);
  return out;
}
export type { MilestoneDef };

// ---- the reveal ---------------------------------------------------------------------------------

/**
 * Your own read of the day (part-04 §4.7): the hidden Performance seen through noise that narrows
 * with experience (credits so far) and with a director you've worked with before.
 */
export function selfRead(h: History, c: CreditFact): string {
  const before = h.credits.filter((x) => x.ev < c.ev);
  const knows = before.some((x) => x.director === c.director);
  const sd = Math.max(3, 18 - 0.8 * Math.min(before.length, 14) - (knows ? 5 : 0));
  const u = ((c.film * 2654435761) >>> 0) / 4294967296;
  const z = Math.sqrt(-2 * Math.log(Math.max(u, 1e-9))) * Math.cos(2 * Math.PI * (((c.ev * 40503) % 65536) / 65536));
  const guess = c.performance + sd * z;
  const felt = guess >= 80 ? 'extraordinary' : guess >= 65 ? 'strong' : guess >= 50 ? 'solid' : guess >= 35 ? 'uneven' : 'a rough one';
  const sure = sd <= 6 ? 'You’re sure.' : sd <= 11 ? 'You think so.' : 'You honestly can’t tell.';
  return `On the day it felt ${felt}. ${sure}`;
}

/**
 * The money lines of a release, in the same units and one-decimal $M format Python's release
 * result uses (session.py: gross_millions, budget_millions, marketing_millions, roi, 2 dp).
 * Lines whose value was never logged are left out rather than shown as $0 or NaN.
 */
export function financeLines(c: CreditFact, own = true): (readonly [string, string])[] {
  const out: (readonly [string, string])[] = [];
  if (c.studioName !== null) out.push(['Studio', c.studioName]);
  // TV earns revenue, not box office: licensing plus advertising, then the same home/abroad split.
  const isTV = KINDS[c.kind] === 'tv';
  out.push(['Budget', money(c.budget)], [isTV ? 'Revenue' : 'Gross', money(c.gross)]);
  if (c.licensingShare !== null) {
    const lic = Math.round(c.gross * c.licensingShare * 1000) / 1000;
    out.push(['Licensing', money(lic)], ['Advertising', money(c.gross - lic)]);
  }
  const dom = domesticGross(c);
  if (dom !== null) out.push(['Domestic', money(dom)], ['International', money(c.gross - dom)]);
  if (c.marketing !== null) out.push(['Marketing', money(c.marketing)]);
  out.push(['ROI', `${c.roi.toFixed(2)}x`]);
  if (c.profit !== null) out.push([c.selfFinanced ? 'Your profit' : 'Studio profit', money(c.profit)]);
  if (c.acting) {
    // Logged releases carry the guaranteed fee and the bonus apart. Older ones carry only one
    // figure, which already includes any bonus, so the bonus line is left out for them.
    out.push([own ? 'Your pay' : 'Their pay', money(c.fee)]);
    if (c.bonus !== null && c.bonus > 0) out.push(['Box-office bonus', money(c.bonus)]);
  }
  return out;
}

/** What the date did (§8.6), in the trades' words: the quarter it opened in and who it opened against. */
function dateWords(c: CreditFact): string {
  if (c.window === null) return '';
  const against = c.rivals ? `, against ${c.rivals === 1 ? 'one other film' : `${c.rivals} other films`} of its kind` : '';
  const when = c.window >= 1.08 ? 'a good date' : c.window <= 0.92 ? 'a hard date' : 'an ordinary date';
  return `. It had ${when}${against}`;
}

export function revealLines(h: History, c: CreditFact, own = true): (readonly [string, string])[] {
  const edit = c.edit > 0.6 ? 'The edit was kind to it.' : c.edit < -0.6 ? 'The edit buried it.' : 'The edit did its job.';
  // The figure is what the film took in; the word is how the studio did on it. Say both, in that order.
  const opened = c.forecast !== null && c.opening !== null ? `. Opened to ${money(c.opening)}; the town expected ${money(c.forecast)}` : '';
  const box = `${money(c.gross)} gross, ${roiWord(c.roi)} for ${c.selfFinanced ? 'you' : 'the studio'}${opened}${dateWords(c)}${c.merch >= 0.05 ? `. Toys and licences brought in ${money(c.merch)} more` : ''}`;
  const boxLabel = KINDS[c.kind] === 'tv' ? 'Revenue' : 'Box office';
  const whose = own ? 'Your' : 'Their';
  // Where the money went for you (playtest 2026-12-04: points and your own film's returns showed nowhere).
  const pay: (readonly [string, string])[] = !own ? [] : c.selfFinanced && c.profit !== null
    ? [['Your money', `You put in ${money(c.budget)} and got back ${money(Math.max(0, c.budget + c.profit))}.`]]
    : c.acting && c.bonus !== null && c.bonus > 0 ? [['Your pay', `${money(c.fee)} fee, and your share of the takings paid ${money(c.bonus)} more.`]]
    : c.acting && c.points > 0 ? [['Your pay', `${money(c.fee)} fee. Your share of the takings paid nothing: on the books, the film never made a profit.`]]
    : c.acting && c.fee > 0 ? [['Your pay', `${money(c.fee)} fee.`]] : [];
  if (c.directing) return [[`${whose} film`, criticWord(c.critic)], ['The edit', edit], ['Audience', audienceWord(c.audience)], [boxLabel, box], ...pay];
  // How the day felt is a private read: only your own.
  return [[`${whose} work`, `${performanceWord(c.notices)} notices.${own ? ` ${selfRead(h, c)}` : ''}`], ['The edit', edit], ['Reviews', criticWord(c.critic)], [boxLabel, box], ...pay];
}

// ---- the filmography (§11.9) ----------------------------------------------------------------------

export interface FilmRow {
  readonly film: number;
  readonly title: string;
  readonly year: number;
  readonly age: number;
  readonly part: string;
  /** The same credit by department, for grouping: your parts, and whether you directed or wrote it. */
  readonly roles: { readonly acting: readonly string[]; readonly directing: boolean; readonly writing: boolean };
  readonly kind: string;
  /** The film was animated. */
  readonly animated: boolean;
  readonly genre: string;
  readonly director: string;
  /** Who wrote it: 'you', a name, or null when the record names nobody. */
  readonly writer: string | null;
  readonly costars: readonly string[];
  readonly reviews: string;
  readonly audience: string;
  readonly boxOffice: string;
  readonly awards: readonly string[];
  readonly whatItDid: string | null;
  /** The year the town went back to it and called it a classic (part-09 §9.9); null when it never did. */
  readonly rediscovered: number | null;
  /** The four-line words card (ux/05). Money is kept out of it; see `finance`. */
  readonly reveal: readonly (readonly [string, string])[];
  /** The release's money lines, for the numbers view. */
  readonly finance: readonly (readonly [string, string])[];
}

/** `viewer` is the player: "you" means them, whoever's career this is. */
export function filmography(h: History, viewer: number = h.person): FilmRow[] {
  const own = h.person === viewer;
  const [Your, you] = own ? ['Your', 'you'] : ['Their', 'them'];
  const nameOf = (i: number): string => (i === viewer ? 'you' : personName(h.seed, i));
  const tc = typecastYear(h);
  const broke = breakout(h);
  let leads = 0;
  let best = 0;
  const found = rediscovered(h);
  return h.credits.map((c, k) => {
    const others = c.cast.filter((x) => x[0] !== h.person).sort((a, b) => (a[1] as number) - (b[1] as number)).slice(0, 2).map((x) => nameOf(x[0] as number));
    let did: string | null = null;
    if (k === 0) did = `${Your} first credit.`;
    if (c.acting && c.billing === 0 && leads++ === 0 && k > 0) did = `${Your} first lead.`;
    if (c === broke) did = `${Your} breakout.`;
    if (c.directing && h.credits.filter((x) => x.directing && x.ev < c.ev).length === 0) did = `${Your} first film as a director.`;
    if (tc !== null && c.year === tc && h.credits.filter((x) => x.year === tc).at(-1)?.ev === c.ev) did = `The one that typecast ${you}.`;
    if (c.acting && c.billing <= 1 && c.notices > best + 4 && k > 2) { best = c.notices; did ??= `The best work of ${Your.toLowerCase()} career, so far.`; }
    if (c.acting && c.heatDelta <= -6) did ??= `It cost ${you}.`;
    if (c.acting) best = Math.max(best, c.notices);
    const aw = (h.awards.get(c.film) ?? []).map((a) => (a === 'won' ? 'won' : a === 'nominated' ? 'nominated' : a === 'critics' ? 'a critics’ prize' : 'a festival prize'));
    const isDisowned = h.events.some((e) => e.kind === 'edit_cut' && num(e.data.film) === c.film && e.data.disowned === true);
    const later = found.get(c.film) ?? null;
    if (later !== null) did = `Nobody went at the time. ${later - c.year} years later, they called it a classic.`;
    return {
      film: c.film, title: c.title, year: c.year, age: c.year - h.born, part: creditLine(c, isDisowned), roles: { acting: actingParts(c.billings), directing: c.directing, writing: c.writing },
      kind: KINDS[c.kind] ? filmWord(KINDS[c.kind]!, c.budget) : 'a film', animated: c.animated, genre: GENRE_WORDS[GENRES[c.genre] ?? 'drama'], director: isDisowned && c.directing ? 'Alan Smithee (disowned)' : c.director >= 0 ? nameOf(c.director) : 'nobody',
      writer: c.writer >= 0 ? nameOf(c.writer) : null,
      costars: others, reviews: criticWord(c.critic), audience: audienceWord(c.audience), boxOffice: roiWord(c.roi), awards: aw, whatItDid: isDisowned && later === null ? 'Disowned under Alan Smithee pseudonym following creative clashes.' : did, rediscovered: later,
      reveal: revealLines(h, c, own), finance: financeLines(c, own),
    };
  });
}

// ---- the timeline (§11.9) ---------------------------------------------------------------------------

export interface Moment { readonly year: number; readonly age: number; readonly text: string }

export function timeline(h: History, ambition: Ambition, collaboratorDeaths: readonly { year: number; who: number }[]): Moment[] {
  const out: Moment[] = [];
  const add = (year: number, text: string): void => { out.push({ year, age: year - h.born, text }); };
  const first = h.credits[0];
  if (first) add(first.year, `Your first credit: ${first.title}.`);
  const firstLead = h.credits.find((c) => c.acting && c.billing === 0);
  if (firstLead && firstLead !== first) add(firstLead.year, `Your first lead: ${firstLead.title}.`);
  const broke = breakout(h);
  if (broke) add(broke.year, `${broke.title} made people notice you.`);
  for (const c of comebacks(h)) add(c.year, `${c.title} brought you back.`);
  const tc = typecastYear(h);
  if (tc !== null) add(tc, 'The town decided what you are.');
  const firstDirected = h.credits.find((c) => c.directing);
  if (firstDirected) add(firstDirected.year, `You directed your first film: ${firstDirected.title}.`);
  for (const e of h.events) {
    const y = yearOfQ(e.t);
    if (e.kind === 'agent_signed' && e.actors[0] === h.person) add(y, `You signed with ${personName(h.seed, num(e.data.agent))}.`);
    if ((e.kind === 'agent_left' || e.kind === 'agent_dropped') && e.actors[0] === h.person) add(y, `You and ${personName(h.seed, num(e.data.agent))} parted ways.`);
    if (e.kind === 'won' && e.actors[0] === h.person) add(y, `You won, for ${h.titleOf(num(e.data.film))}.`);
    if (e.kind === 'nominated' && e.actors[0] === h.person) add(y, `Nominated, for ${h.titleOf(num(e.data.film))}.`);
    if (e.kind === 'era') add(y, 'The industry turned under you.');
    if (e.kind === 'reappraised') add(y, `${h.titleOf(num(e.data.film))} found its audience, ${num(e.data.years)} years late.`);
    if (e.kind === 'refocused') add(y, `You changed what you wanted: ${AMBITION_NAMES[e.data.ambition as Ambition] ?? ''}.`);
    if (e.kind === 'holdout' && e.data.held === true) add(y, e.data.result === 'paid' ? 'You held out, and they paid.' : e.data.result === 'recast' ? 'You held out, and they recast you.' : 'You held out. They didn’t budge.');
  }
  for (const m of milestones(h, ambition)) add(m.year, `${AMBITION_NAMES[ambition]}: ${m.text}`);
  for (const d of collaboratorDeaths) add(d.year, `${personName(h.seed, d.who)} died.`);
  return out.sort((a, b) => a.year - b.year);
}

// ---- the road not taken (§11.9) ---------------------------------------------------------------------

export interface RoadNotTaken { readonly title: string; readonly year: number; readonly part: string; readonly tookIt: string; readonly outcome: string }

export function roadNotTaken(h: History, releases: ReadonlyMap<number, WorldEvent>, rediscoveredFilms: ReadonlyMap<number, number> = new Map()): RoadNotTaken[] {
  const out: RoadNotTaken[] = [];
  for (const e of h.events) {
    if (e.kind !== 'passed_role') continue;
    const rel = releases.get(num(e.data.film));
    if (!rel) continue; // only once it resolves
    const took = num(e.data.tookIt);
    const theirs = ((rel.data.cast as readonly (readonly number[])[]) ?? []).find((x) => x[0] === took);
    const heatDelta = theirs ? (theirs[7] as number) : 0;
    const name = took >= 0 ? personName(h.seed, took) : 'nobody';
    const later = rediscoveredFilms.get(num(rel.data.film));
    const outcome = later !== undefined ? `It flopped. ${later - yearOfQ(rel.t)} years later, it is the one they still show.` : took >= 0 && heatDelta >= 10 ? `It made ${name} a star.` : num(rel.data.critic) >= 72 ? 'The critics loved it.' : num(rel.data.roi) >= 2 ? 'It made a fortune.' : num(rel.data.roi) < 0.9 ? 'It flopped.' : 'It came and went.';
    out.push({ title: h.titleOf(num(rel.data.film)), year: yearOfQ(rel.t), part: BILLING_WORDS[num(e.data.billing)] ?? 'a part', tookIt: name, outcome });
  }
  return out;
}

// ---- people (§11.9): any two people's shared history ------------------------------------------------

export interface Together {
  readonly name: string;
  readonly met: string;
  readonly films: readonly { title: string; year: number }[];
  readonly favours: number;
  readonly fallings: number;
}

/** How a starting contact knows you (start.ts `connected` events carry the code). */
const RELATION_WORDS: Record<string, string> = {
  parent: 'your parent', classmate: 'a classmate from drama school', teacher: 'your old acting teacher',
  castmate: 'a castmate from the old sitcom', show_producer: 'the producer of your old show', family_friend: 'a family friend',
  theatre_director: 'a theatre director you worked for', stage_partner: 'your old stage partner', doubled: 'a star you used to double',
  action_director: 'an action director you worked for', client: 'a former client', friend: 'a friend', acquaintance: 'someone you’ve met',
};

export function together(h: History, other: number): Together {
  const films: { title: string; year: number }[] = [];
  let met = '';
  let favours = 0;
  let fallings = 0;
  for (const e of h.events) {
    if (!e.actors.includes(other)) continue;
    const y = yearOfQ(e.t);
    if (e.kind === 'released') films.push({ title: h.titleOf(num(e.data.film)), year: y });
    if (!met) {
      if (e.kind === 'released') met = `on ${h.titleOf(num(e.data.film))}, ${y}`;
      else if (e.kind === 'small_work' || e.kind === 'short') met = `on a small job, ${y}`;
      else if (e.kind.startsWith('agent')) met = `in a meeting, ${y}`;
      else if (e.kind === 'nominated' || e.kind === 'won') met = `at the awards, ${y}`;
      else if (e.kind === 'passed_role') met = `when they took a part you passed on, ${y}`;
      else if (e.kind === 'connected') met = RELATION_WORDS[String(e.data.relation)] ?? 'someone from before';
    }
    if (e.kind === 'favour_owed' || e.kind === 'favour_called') favours++;
    if (e.kind === 'moment' && num(e.data.delta) < 0) fallings++;
    if (e.kind === 'holdout' && e.data.result === 'recast') fallings++;
  }
  return { name: personName(h.seed, other), met: met || 'you never really met', films, favours, fallings };
}

// ---- standing and money by era (§11.9) --------------------------------------------------------------

export function eras(h: History): { label: string; standing: string; money: string }[] {
  const by = new Map<number, YearFact[]>();
  for (const y of h.years) {
    const decade = Math.floor((y.year - h.born) / 10) * 10;
    by.set(decade, [...(by.get(decade) ?? []), y]);
  }
  return [...by.entries()].map(([dec, ys]) => {
    const peak = Math.max(...ys.map((y) => num(y.d.standing)));
    const last = ys[ys.length - 1] as YearFact;
    return { label: dec < 20 ? 'Your teens' : `Your ${dec}s`, standing: standingBand(peak), money: moneyWords(num(last.d.cash), num(last.d.floor)) };
  });
}

// ---- the Recap: the year-end summary (design docs: Reckoning, §3.5) ---------------------------------

export interface YearCard {
  readonly year: number;
  readonly age: number;
  readonly films: readonly string[];
  readonly standing: string;
  readonly movement: string;
  readonly money: string;
  readonly ambition: string;
  readonly drive: string;
  readonly extra: string | null;
  readonly prompts: number;
}

export function progressWords(h: History, ambition: Ambition): string {
  const done = milestones(h, ambition).length;
  const next = MILESTONES[ambition].find((m) => !milestones(h, ambition).some((r) => r.key === m.key));
  return `${done} of 4${next ? `. Next: ${next.text.replace(/\.$/, '').toLowerCase()}` : '. All of it.'}`;
}

export function driveSentence(drive: number, rising: boolean): string {
  if (drive >= 75) return rising ? 'You wake up wanting to work.' : 'You still love this. Most days.';
  if (drive >= 55) return rising ? 'This is starting to feel like the life you wanted.' : 'You’re doing fine. You’re not sure it’s what you wanted.';
  if (drive >= 35) return 'Some mornings it’s hard to remember why you started.';
  return 'You’ve stopped wanting it. People can tell.';
}

export function yearCard(h: History, wanted: Ambition, year: number): YearCard | null {
  // The log holds what you wanted at each point, so a later change of heart leaves old years alone.
  const set = h.events.filter((e) => (e.kind === 'debut' || e.kind === 'refocused') && e.actors[0] === h.person && yearOfQ(e.t) <= year);
  const ambition = (set.at(-1)?.data.ambition as Ambition | undefined) ?? wanted;
  const k = h.years.findIndex((y) => y.year === year);
  const y = h.years[k];
  if (!y) return null;
  const prev = h.years[k - 1];
  const films = h.credits.filter((c) => c.year === year).map((c) => c.title);
  const prompts = h.events.filter((e) => e.kind === 'asked' && yearOfQ(e.t) === year).length;
  const reached = milestones(h, ambition).filter((m) => m.year === year);
  const w = (y.d.weights as readonly number[]) ?? [];
  const pw = (prev?.d.weights as readonly number[]) ?? w;
  const main = AMBITIONS.indexOf(ambition);
  let lean: string | null = null;
  for (let a = 0; a < 6; a++) if (a !== main && (w[a] ?? 0) - (pw[a] ?? 0) >= 0.04) lean = `You find yourself wanting ${AMBITION_NAMES[AMBITIONS[a] as Ambition].replace('The ', '').toLowerCase()} more than you used to.`;
  const extra = reached.length ? `${AMBITION_NAMES[ambition]}: ${reached.map((r) => r.text).join(' ')}` : lean;
  return {
    year, age: year - h.born, films, standing: standingBand(num(y.d.standing)), movement: movementWord(num(y.d.heat), num(y.d.heatLast)),
    money: moneyWords(num(y.d.cash), num(y.d.floor)), ambition: `${AMBITION_NAMES[ambition]}: ${progressWords(h, ambition)}`,
    drive: driveSentence(num(y.d.drive), num(y.d.drive) >= num(prev?.d.drive ?? y.d.drive)), extra, prompts,
  };
}

// ---- news: the player's fresh facts, as sentences ---------------------------------------------------

export interface NewsLine { readonly when: string; readonly kind: string; readonly text: string; readonly lines: readonly (readonly [string, string])[] }

/** News for a hire: who it was, and whether they signed, refused, or left (life/team.ts). */
function hireText(s: number, d: Record<string, unknown>): string {
  const who = d.job === 'agent' ? 'agent' : 'publicist';
  if (d.outcome === 'left') return `You let your ${who} go.`;
  // A refusal with a person behind it names them; a publicist search that found nobody has none.
  if (d.outcome === 'refused') return typeof d.person === 'number' && d.person >= 0 ? `${personName(s, d.person)} turned down that offer.` : `No ${who} would take you on at that price.`;
  return `You hired ${personName(s, num(d.person))} as your ${who}.`;
}

const quietKinds = new Set(['asked', 'answered', 'year', 'genres', 'stance']);

/**
 * Sentences for the player's events with ids in [from, to), for quarters fromQ..now. A quarter that
 * has finished with nothing in it is folded with its neighbours into one line (§11.7).
 */
export function news(h: History, from: number, to: number, fromQ: number, now: number, stance: string, busyQuarters: ReadonlySet<number>): NewsLine[] {
  const out: NewsLine[] = [];
  const mine = h.events.filter((e) => e.id >= from && e.id < to);
  const seen = new Set<number>();
  for (let q = fromQ; q <= now; q++) {
    const here = mine.filter((e) => e.t === q && !quietKinds.has(e.kind));
    const anything = here.length > 0 || h.events.some((e) => e.t === q && !quietKinds.has(e.kind));
    if (q < now && !anything && !busyQuarters.has(q)) {
      const text = stance === 'side' ? 'side work' : stance === 'low' ? 'lying low' : 'auditions, nothing landed';
      const prev = out[out.length - 1];
      if (prev?.kind === 'quiet' && prev.text.endsWith(`${text}.`)) {
        out[out.length - 1] = { ...prev, when: `${prev.when.split(' to ')[0]} to ${quarterWords(q, now)}`, text: `${(prev.when.split(' to ')[0] ?? '').replace(/^./, (s) => s.toUpperCase())} to ${quarterWords(q, now)}: ${text}.` };
      } else out.push({ when: quarterWords(q, now), kind: 'quiet', text: `${quarterWords(q, now).replace(/^./, (s) => s.toUpperCase())}: ${text}.`, lines: [] });
    }
    for (const e of here) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      const line = sentence(h, e);
      if (line) out.push({ when: quarterWords(e.t, now), kind: line.kind, text: line.text, lines: line.lines ?? [] });
    }
  }
  return out;
}

/**
 * One year of a person's news as beats for a narrator (story/brief.ts): the same sentences as the news, dated
 * absolutely, plus the parts turned down, which the news leaves to the road not taken. Quiet quarters are left out.
 */
export function yearBeats(h: History, year: number): NewsLine[] {
  const out: NewsLine[] = [];
  for (const e of h.events) {
    if (yearOfQ(e.t) !== year || quietKinds.has(e.kind)) continue;
    const when = `Q${(e.t % 4) + 1} ${year}`;
    if (e.kind === 'passed_role' && e.actors[0] === h.person) {
      const took = num(e.data.tookIt);
      out.push({ when, kind: 'work', text: `You turned down ${BILLING_WORDS[num(e.data.billing)] ?? 'a part'} in ${h.titleOf(num(e.data.film))}.${took >= 0 ? ` ${personName(h.seed, took)} took it.` : ''}`, lines: [] });
      continue;
    }
    const line = sentence(h, e);
    if (line) out.push({ when, kind: line.kind, text: line.text, lines: line.lines ?? [] });
  }
  return out;
}

function sentence(h: History, e: WorldEvent): { kind: string; text: string; lines?: (readonly [string, string])[] } | null {
  const s = h.seed;
  const d = e.data;
  const title = (): string => h.titleOf(num(d.film));
  switch (e.kind) {
    case 'released': {
      const c = h.credits.find((x) => x.ev === e.id);
      return c ? { kind: 'reveal', text: `${c.title} is out.`, lines: revealLines(h, c) } : null;
    }
    case 'deal': {
      // A deal answer is news: what you asked for and what you got (playtest 2026-12-04: a counter came back as {"ok":true}).
      const t = h.titleOf(num(d.film));
      const got = String(d.outcome) === 'rejected' ? 'They said no and the old terms stand' : String(d.outcome) === 'walkaway' ? 'They walked away from the table' : String(d.outcome) === 'compromise' ? 'They met you partway' : '';
      const share = typeof d.points === 'number' && num(d.points) > 0 ? `, plus ${num(d.points) >= 1 ? num(d.points) : Math.round(num(d.points) * 1000) / 10}% of ${String(d.pointsKind) === 'first_dollar_gross' ? 'the gross from the first ticket' : String(d.pointsKind) === 'merch_points' ? 'the toys and licences' : 'the profits'}` : '';
      const what = String(d.choice) === 'script_approval' ? ' and approval of the script' : '';
      return { kind: 'money', text: `${got ? `${got}. ` : ''}Your deal on ${t}: ${money(num(d.fee))}${share}${what}.` };
    }
    case 'took_role': return { kind: 'work', text: `You’re in ${h.titleOf(num(d.film))}.` };
    case 'left_film': {
      const next = num(d.billing) === -1 ? 'The studio is looking for another director.' : num(d.billing) === 0 ? 'The lead will be recast.' : 'Their part will be recast.';
      if (String(d.cause) === 'overrun') return { kind: 'work', text: `${personName(s, e.actors[0] ?? -1)} dropped out of ${title()} to finish a shoot that ran long. ${next}` };
      const who = `${personName(s, e.actors[0] ?? -1)} ${String(d.cause) === 'died' ? 'died' : 'retired'}`;
      return { kind: 'work', text: d.shooting ? `${who} in the middle of shooting ${title()}. Everything stops. ${next}` : `${who} before ${title()} started shooting. ${next}` };
    }
    case 'setback': {
      const what = ({ stunt: `A stunt goes wrong on ${title()}.`, weather: `Weather shuts down the set of ${title()}.`, equipment: `The cameras on ${title()} break down mid-week.`, location: `${title()} loses its location and has to find another.` } as Record<string, string>)[String(d.kind)] ?? `${title()} hits a setback.`;
      return { kind: 'work', text: d.lost ? what : `${what} It costs days, and money.` };
    }
    case 'shoot_extended': {
      const why = String(d.cause) === 'setback' ? 'A setback on the shoot' : String(d.cause) === 'lost_lead' ? 'Recasting the lead' : 'Finding a new director';
      return { kind: 'work', text: `${why} adds ${num(d.quarters) === 1 ? 'a quarter' : `${num(d.quarters)} quarters`} to ${title()}. The release moves back with it.` };
    }
    case 'collapsed': return { kind: 'work', text: `${h.titleOf(num(d.film))} fell apart before cameras rolled.${typeof d.refund === 'number' ? ` Your ${money(d.refund)} comes back.` : ''}` };
    case 'writer_hired': return { kind: 'work', text: num(d.writer) === h.person ? `You write a new draft of ${h.titleOf(num(d.film))} yourself.` : `${personName(s, num(d.writer))} hands in a new draft of ${h.titleOf(num(d.film))}.${num(d.fee) > 0 ? ` Their fee is ${money(num(d.fee))}.` : ''}` };
    case 'own_money': return { kind: 'money', text: d.person !== undefined ? `You pay ${personName(s, num(d.person))} ${money(num(d.amount))} of your own on ${h.titleOf(num(d.film))}: more than the backers would pay.` : num(d.amount) > 0 ? `${h.titleOf(num(d.film))} costs more than planned. It is your film: you pay another ${money(num(d.amount))}.` : `${h.titleOf(num(d.film))} comes in cheaper than planned. ${money(-num(d.amount))} comes back to you.` };
    case 'small_work': return { kind: 'work', text: `${String(d.kind) === 'theatre' ? 'A theatre run' : String(d.kind) === 'student' ? 'A student film' : String(d.kind) === 'commercial' ? 'A commercial' : 'Background work'}, done.${typeof d.pay !== 'number' ? '' : d.pay > 0 ? ` It paid ${money(d.pay)}.` : ' It paid nothing.'}${num(d.met) >= 0 ? ` You got to know ${personName(s, num(d.met))}.` : ''}` };
    case 'short': return { kind: 'work', text: d.festival ? 'Your short played a festival. People asked who you were.' : 'You made a short. It’s fine. Your friends liked it.' };
    case 'moment': {
      const line = momentAfter(String(d.moment), String(d.choice), d.landed !== false, d.gamble === true, num(d.delta));
      const who = (k: string, none: string): string => (typeof d[k] === 'number' && num(d[k]) >= 0 ? personName(s, num(d[k])) : none);
      // Older saves carry no director/costar ids: fall back to the role.
      return line ? { kind: 'moment', text: line.replace(/\{dir\}/g, who('director', 'the director')).replace(/\{costar\}/g, who('costar', 'your scene partner')).replace(/^./, (c) => c.toUpperCase()) } : null;
    }
    case 'pitched': return {
      kind: 'work',
      text: d.success
        ? d.stage === 'development'
          ? `Someone said yes. ${h.titleOf(num(d.film))} is in development with you to direct. It still needs a green light.`
          : `Someone said yes. You’re directing ${h.titleOf(num(d.film))}.${CAST_NOW}`
        : d.reason === 'director_jail'
          ? 'You took meetings across town, but with your reputation in director jail, no studio would back a project of this scale.'
          : `You pitched it all quarter. Nobody bit.${d.odds ? ` Going in, it was ${String(d.odds)}. Standing, directing credits and people who like you raise the odds; a smaller budget does too.` : ''}`,
    };
    case 'optioned': return { kind: 'work', text: `You optioned the ${String(d.source)} rights for ${h.titleOf(num(d.film))} for ${money(num(d.cost))}. Its ${String(d.popularity)} following joins the project.` };
    case 'series_resting': return { kind: 'work', text: `The studio is not making another ${h.titleOf(num(d.film))} for now: ${d.reason === 'audience' ? 'the audience for it has cooled' : 'the next one would not pay for itself'}.` };
    case 'series_ended': return { kind: 'work', text: d.cancelled ? `The studio did not renew ${h.titleOf(num(d.film))}. The show is cancelled.` : `${h.titleOf(num(d.film))} lost money and its audience. The studio has ended the series.` };
    case 'favour_called': return { kind: 'work', text: `${personName(s, num(d.from))} said yes. There’s a part for you in their next film.` };
    case 'favour_owed': return { kind: 'people', text: num(d.from) === h.person ? `You owe ${personName(s, num(d.to))} one now.` : `${personName(s, num(d.from))} owes you one now.` };
    case 'agent_search': return (d.found as readonly number[]).length ? null : { kind: 'agent', text: 'A quarter of meetings. Everyone was polite. Nobody signed you.' };
    case 'agent_signed': return { kind: 'agent', text: `You signed with ${personName(s, num(d.agent))}.` };
    case 'agent_dropped': return { kind: 'agent', text: d.reason === 'agent_gone' ? `${personName(s, num(d.agent))} has left the business. Nobody is calling on your behalf now.` : `${personName(s, num(d.agent))} let you go. Nobody is calling on your behalf now.` };
    case 'hire': return { kind: 'team', text: hireText(s, d) };
    case 'directing_offer': return { kind: 'work', text: d.outcome === 'asked' ? `A studio wants you to direct ${h.titleOf(num(d.film))}.` : d.outcome === 'accepted' ? `You are directing ${h.titleOf(num(d.film))}.${CAST_NOW}` : `You turned down ${h.titleOf(num(d.film))}.` };
    case 'cast_filled': return { kind: 'work', text: `The casting director filled ${num(d.open)} part${num(d.open) === 1 ? '' : 's'} you left open in ${h.titleOf(num(d.film))}.` };
    case 'named_passed': {
      const t = h.titleOf(num(d.film));
      const who = num(d.person) === h.person ? 'You' : personName(s, num(d.person));
      const part = ['the lead', 'a supporting part', 'a small part'][num(d.billing)] ?? 'a part';
      const why = ({ booked: `${who} can't play ${part} in ${t}: you booked something else for those quarters.`, gone: `${who} can't play ${part} in ${t}: they are no longer working.`, busy: `${who} is booked elsewhere and can't play ${part} in ${t}.`, declined: `${who} turned down ${part} in ${t}.` } as Record<string, string>)[String(d.reason)] ?? `${who} won't play ${part} in ${t}.`;
      return { kind: 'work', text: `${why} The casting director will fill it.` };
    }
    case 'cast_named': return { kind: 'work', text: num(d.person) === h.person ? `You cast yourself in ${h.titleOf(num(d.film))}.` : `You named ${personName(s, num(d.person))} for a part in ${h.titleOf(num(d.film))}.` };
    case 'nominated': return e.actors[0] === h.person ? { kind: 'awards', text: `Nominated for ${h.titleOf(num(d.film))}.` } : null;
    case 'won': return e.actors[0] === h.person ? { kind: 'awards', text: `You won, for ${h.titleOf(num(d.film))}.` } : { kind: 'awards', text: `${personName(s, e.actors[0] ?? 0)} won. You were in the room.` };
    case 'honour': return { kind: 'awards', text: d.kind === 'festival' ? `A festival prize for ${h.titleOf(num(d.film))}.` : `A critics’ prize for ${h.titleOf(num(d.film))}.` };
    case 'campaign': return d.caught ? { kind: 'awards', text: 'The trades called out your category play. It’s a story now.' } : null;
    case 'holdout': return d.held ? { kind: 'work', text: d.result === 'paid' ? `They paid. Your fee on ${title()} went up.` : d.result === 'recast' ? `They called your bluff and recast you. ${num(d.tookIt) >= 0 ? `${personName(s, num(d.tookIt))} is in ${title()} now.` : `You are out of ${title()}.`}` : `They didn’t budge. You’re still in ${title()}.` } : null;
    case 'reappraised': return { kind: 'work', text: `${h.titleOf(num(d.film))} is back. It died in ${num(d.released)}; now they show it at midnight and quote it at parties, and your name is on it.` };
    case 'era': return { kind: 'world', text: `The industry has turned. ${GENRE_WORDS[GENRES[num(d.rose)] ?? 'drama']} is suddenly everywhere; ${GENRE_WORDS[GENRES[num(d.fell)] ?? 'drama']} can’t get made.` };
    case 'bankruptcy': return { kind: 'money', text: `You filed for bankruptcy. ${money(num(d.debt))} of debt is gone.${num(d.franchisesLost) > 0 || num(d.companiesLost) > 0 ? ' So is what you owned.' : ''} The town read about it.` };
    case 'company_founded': return { kind: 'money', text: `You founded ${studioName(s, num(d.studio))} for ${money(num(d.cost))}. It is yours to run.` };
    case 'company_sold': return { kind: 'money', text: num(d.player) === 1 ? `You bought ${studioName(s, num(d.studio))} for ${money(num(d.price))}.` : num(d.acquired) === 1 ? `Your ${studioName(s, num(d.buyer))} bought ${studioName(s, num(d.studio))} for ${money(num(d.price))}.` : `You sold ${studioName(s, num(d.studio))} for ${money(num(d.price))}.` };
    case 'company_moved': return { kind: 'money', text: `${studioName(s, num(d.studio))} now sits under your ${studioName(s, num(d.buyer))}.` };
    case 'deal_blocked': return { kind: 'money', text: num(d.player) === 1 ? `The regulator blocked your purchase of ${studioName(s, num(d.studio))}: it would have concentrated the film business too much.` : `The regulator blocked ${studioName(s, num(d.buyer))} from buying ${studioName(s, num(d.studio))}.` };
    // Studio heads (game/heads.ts): told to the player only for a company of theirs.
    case 'head_hired': return { kind: 'money', text: `${personName(s, num(d.person))} now runs your ${studioName(s, num(d.studio))}${num(d.from) >= 0 ? `, hired away from ${studioName(s, num(d.from))}` : ''}, for ${money(num(d.pay))} a year.` };
    case 'head_left': return { kind: 'money', text: `${personName(s, num(d.person))} ${({ fired: 'was let go from running', replaced: 'was replaced at the top of', poached: 'left for another company and no longer runs', died: 'died. They ran', retired: 'retired from running', closed: 'is out with the closing of' } as Record<string, string>)[String(d.reason)] ?? 'no longer runs'} your ${studioName(s, num(d.studio))}.` };
    case 'company_sale_declined': return { kind: 'money', text: num(d.player) === 1 ? `${studioName(s, num(d.studio))} would not sell for ${money(num(d.price))}.` : `${studioName(s, num(d.buyer))} would not buy ${studioName(s, num(d.studio))} for ${money(num(d.price))}.` };
    case 'cut_floor': return { kind: 'money', text: 'You sold the second house. The staff are gone. You sleep better.' };
    case 'spending': return { kind: 'money', text: `${typeof d.asked === 'number' && Math.abs(d.asked - num(d.floor)) > 1e-3 ? `${money(d.asked)} a year is less than a life costs. ` : ''}You settle on living on ${money(num(d.floor))} a year: ${lifestyleWord(num(d.floor))}.` };
    case 'disappeared': return { kind: 'work', text: 'You go quiet. People notice, eventually.' };
    case 'refocused': return { kind: 'drive', text: `You want something different now: ${AMBITION_NAMES[d.ambition as Ambition] ?? ''}.` };
    case 'script_note': return { kind: 'work', text: d.choice === 'ambiguity' ? `You defended your vision against studio notes on ${h.titleOf(num(d.film))}.` : d.choice === 'clarity' ? `You took the studio note on ${h.titleOf(num(d.film))} to sharpen clarity.` : `You revised the script on ${h.titleOf(num(d.film))} to ${d.choice === 'your_part' ? 'punch up your part' : 'strengthen the ensemble'}.` };
    case 'shoot_style': return { kind: 'work', text: `Shoot style for ${h.titleOf(num(d.film))}: ${String(d.style).replace(/_/g, ' ')}.` };
    case 'script_rewrite': return { kind: 'work', text: d.replaced ? `You changed who rewrote ${h.titleOf(num(d.film))} for its added parts.` : `${h.titleOf(num(d.film))} was rewritten for its added parts.` };
    case 'edit_cut': return { kind: 'work', text: d.disowned ? `You disowned ${h.titleOf(num(d.film))} as Alan Smithee following post-production fallout.` : d.choice === 'contest_cut' ? `You fought for your cut on ${h.titleOf(num(d.film))} (test screening score: ${Math.round(num(d.testScore))}).` : d.choice === 'lock_cut' ? `You locked your director's cut on ${h.titleOf(num(d.film))}.` : d.choice === 'test_screen' ? `You test screened your cut of ${h.titleOf(num(d.film))} (score: ${Math.round(num(d.testScore))}).` : `You yielded to the studio's edit on ${h.titleOf(num(d.film))}.` };
    case 'festival_premiere': return { kind: 'awards', text: `${h.titleOf(num(d.film))} premiered at ${festivalName(d.festival)}${num(d.buzz) > 0 ? ` to ${festivalBuzzWord(num(d.buzz))} buzz` : ', quietly'}.${d.acquired ? ' A distributor bought it.' : ''}` };
    case 'studio_expectation': return { kind: 'world', text: d.met ? `The studio was pleased with ${h.titleOf(num(d.film))} (${d.expectation} expectations met).` : `The studio was disappointed by ${h.titleOf(num(d.film))} (${d.inJail ? 'Director Jail warning' : 'missed expectations'}).` };
    // Debt (game/debt.ts). A studio's event carries `studio` and names the player only when they own it.
    case 'borrowed': return { kind: 'money', text: `You borrowed ${money(num(d.amount))}${typeof d.due === 'number' ? `, to pay back by ${d.due}` : ' to cover what you owed'}. You owe ${money(num(d.debt))} now.` };
    case 'studio_borrowed': return { kind: 'money', text: `Your ${studioName(s, num(d.studio))} borrowed ${money(num(d.amount))}, to pay back by ${num(d.due)}. It owes ${money(num(d.debt))} now.` };
    case 'interest': return { kind: 'money', text: `${d.studio !== undefined ? `Your ${studioName(s, num(d.studio))} paid` : 'You paid'} ${money(num(d.interest))} in interest this year.` };
    case 'repaid': return { kind: 'money', text: `${d.studio !== undefined ? `Your ${studioName(s, num(d.studio))} paid` : 'You paid'} back ${money(num(d.amount))}.${num(d.debt) > 0 ? ` ${money(num(d.debt))} is still owed.` : ' The loan is paid off.'}` };
    case 'debt_renegotiated': return { kind: 'money', text: `${d.studio !== undefined ? `Your ${studioName(s, num(d.studio))} missed` : 'You missed'} a loan payment. The lender gave more time: pay ${money(num(d.debt))} back by ${num(d.due)}. Another miss and they take what they can.` };
    case 'debt_repossessed': return { kind: 'money', text: `${d.studio !== undefined ? `The lenders called in your ${studioName(s, num(d.studio))}’s loan` : 'The lenders called in your loan'}: ${money(num(d.debt))}. They took ${money(num(d.covered))} in what was owned.${num(d.writtenOff) > 0 ? ` ${money(num(d.writtenOff))} could not be covered and was written off.` : ''}` };
    // Companies the player owns (game/yearly.ts).
    case 'company_rescued': return { kind: 'money', text: d.playerOwned ? `You paid ${money(num(d.paid))} of your own to keep ${studioName(s, num(d.studio))} out of bankruptcy.` : `${studioName(s, num(d.owner))} paid ${money(num(d.paid))} to keep ${studioName(s, num(d.studio))} out of bankruptcy.` };
    case 'studio_insolvent': return { kind: 'money', text: `Your ${studioName(s, num(d.studio))} owes ${money(num(d.debt))}, and its films, series and companies are worth about ${money(num(d.worth))}. Its lenders will close it unless ${money(num(d.short))} is paid.` };
    case 'studio_bankrupt': return { kind: 'money', text: `Your ${studioName(s, num(d.studio))} went bankrupt, owing ${money(num(d.debt))}, and closed. Its lenders took the film library, and it is no longer yours.` };
    case 'film_sold': return { kind: 'money', text: `You sold ${h.titleOf(num(d.film))} to ${studioName(s, num(d.buyer))} for ${money(num(d.price))} before it came out.` };
    // Projects (game/market.ts).
    case 'director_fired': return num(d.oldDirector) === h.person
      ? { kind: 'work', text: `You were taken off ${h.titleOf(num(d.film))}. ${personName(s, num(d.newDirector))} directs it now.` }
      : { kind: 'work', text: `You replace ${personName(s, num(d.oldDirector))} as director of ${h.titleOf(num(d.film))}.` };
    case 'project_killed': return { kind: 'work', text: `${h.titleOf(num(d.film))} is dead. ${d.cause === 'owner' ? (d.by === h.person ? 'You shut it down.' : 'The owner shut it down.') : 'It lost its momentum and nobody would pay for it.'}` };
    case 'passed_role': return null;
    default: return null;
  }
}

// ---- the trades (part-10 §10.0) -----------------------------------------------------------------

export {
  trades,
  tradeArticles,
  filmReviews,
  generateRottenTomatoesReview,
  type TradeArticle,
  type TradeOutlet,
  type TradeKind,
  type CriticArchetype,
  type CriticReview,
  type RottenTomatoesSummary,
  type TradeContextTables,
} from './trades.ts';

export { TYPE_WORDS, TYPES };
