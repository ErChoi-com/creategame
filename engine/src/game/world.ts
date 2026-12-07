/**
 * The world state (world-sim-plan §2, engine/DESIGN.md): one immutable value holding every table.
 * People, relationship slots, films, cast rows, studios and franchises are column tables
 * (core/store); the player's full-grain detail (world-sim §3.2 L0) is plain frozen data.
 */
import { filmTitle } from '../core/names.ts';
import { GENRES } from '../actor/persona.ts';
import { Table, type Schema, type TableDraft } from '../core/store.ts';
import type { EventLog } from '../core/events.ts';
import type { Norms, Standing } from '../actor/standing.ts';
import type { PlayerState } from './player.ts';
import { EDGE_SCHEMA, SLOTS } from '../contacts/edges.ts';

export { SLOTS };

export const START_YEAR = 2026;
export const MAX_AGE = 90;

export const ROLE = { actor: 1, director: 2, agent: 4, producer: 8, critic: 16, writer: 32 } as const;
export const FLAG = { alive: 1, retired: 2, player: 4 } as const;

export const PEOPLE = {
  role: 'u8', born: 'i16', flags: 'u8', cohort: 'i16',
  w0: 'f32', w1: 'f32', w2: 'f32', w3: 'f32', w4: 'f32', w5: 'f32', drive: 'f32',
  craft: 'f32', gift: 'f32',
  heat: 'f32', prestige: 'f32', affection: 'f32', notoriety: 'f32', heatLast: 'f32', recognition: 'f32',
  g0: 'f32', g1: 'f32', g2: 'f32', g3: 'f32', g4: 'f32', g5: 'f32', g6: 'f32', g7: 'f32', g8: 'f32', g9: 'f32',
  t0: 'f32', t1: 'f32', t2: 'f32', t3: 'f32', t4: 'f32', t5: 'f32',
  k0: 'f32', k1: 'f32', k2: 'f32', k3: 'f32', k4: 'f32', k5: 'f32', sameLane: 'u8',
  cash: 'f64', floor: 'f32', peak: 'f32',
  agent: 'i32', clients: 'u16', booked: 'u16',
  credits: 'u16', workYears: 'u8', leadYears: 'u8', lastCredit: 'i16', noms: 'u8', wins: 'u8', honours: 'f32',
  noticesSum: 'f32', noticesN: 'u16', dirCredits: 'u8', dirCriticSum: 'f32', bestFranchise: 'f32',
  // Year scratch: reset every year; the inputs of drive and Heat decay, not stats.
  yIncome: 'f64', yNotices: 'f32', yBilling: 'u8', yFlags: 'u8', yHonours: 'f32', peakCash: 'f64',
} as const satisfies Schema;

export const EDGES = EDGE_SCHEMA;

export const FILMS = {
  studio: 'i16', director: 'i32', genre: 'u8', kind: 'u8', budget: 'f32', script: 'f32', stage: 'u8',
  start: 'i32', quarters: 'u8', release: 'i32', franchise: 'i32', installment: 'u8',
  quality: 'f32', critic: 'f32', audience: 'f32', gross: 'f32', roi: 'f32',
  cast0: 'i32', castN: 'u16', honours: 'u8', chaos: 'f32', reserved: 'i32', ev: 'i32',
  momentum: 'f32', shootStyle: 'u8', dirFee: 'f32', dirPoints: 'f32',
  /** Who wrote the script (§7.4); -1 for nobody we know. */
  writer: 'i32',
  /** The quarter after the last new draft was ordered (0 = never): one new draft a year. */
  draftQ: 'i32',
  /** The jobs the studio fills itself on your film (bits, studio/tendencies JOBS); set when you take the film. */
  studioPicks: 'u8',
  /** Pay that puts nothing on screen, in $M and part of `budget`: added parts, rewrites, and a series lead's higher ask (below 0 when they take less). */
  extraPay: 'f32',
  /** What its payer made or lost on it at release, in $M. */
  profit: 'f32',
  /** What it opened with, in $M: what a sequel can carry over (part-09 §9.5). 0 on a save from before. */
  opening: 'f32',
} as const satisfies Schema;

export const CAST = {
  film: 'i32', person: 'i32', billing: 'u8', type: 'u8', charAge: 'u8', perf: 'f32', notices: 'f32', fee: 'f32', prep: 'f32', mod: 'f32', alt: 'i32', pending: 'u8', flags: 'u16', points: 'f32',
} as const satisfies Schema;

export const STUDIOS = {
  kind: 'u8', cash: 'f64',
  /** The return, and the size of a profit or loss, that its films usually show (§9.5). 0 = no release yet. */
  usualRoi: 'f32', usualResult: 'f32',
  /** How far the sizes of its films have moved from where its kind started, as a log (§8.2). 0 = the start, as in old saves. */
  sizeShift: 'f32',
  /** What its older films will earn it this year (studio-economy-plan phase 1): one value, decaying yearly. 0 in old saves. */
  library: 'f32',
  /** The company that owns it, + 1 (companies-plan §2); 0 = independent, as in old saves. `since`: the year it was bought. */
  owner: 'i16', since: 'u16',
  /** Its standing meters (interactions-plan §3a). `prestige`: what its films' reviews usually are against a typical film, about its last twenty. `notoriety`: public trouble on its sets and in its books, fading yearly. */
  prestige: 'f32', notoriety: 'f32',
} as const satisfies Schema;

export const FRANCHISES = {
  studio: 'i16', genre: 'u8', installments: 'u8', lead: 'i32', indisp: 'f32', lastYear: 'i16', audience: 'f32',
  /** 0 only for a series a save closed before audience memory (§9.5): nothing ends a series now, a tired one just stops being made. */
  alive: 'u8', first: 'i32', ev: 'i32',
  /** The series' Affection (interactions-plan §3a): what the films before `last` left with the audience, in audience points against what was typical, newest counting most. Only a shortfall changes an opening. */
  affection: 'f32',
  /** 1 when the player owns the IP (self-financed at the start): only the owner may make its sequels. 0 = the studio owns it. A 0 default keeps old saves studio-owned. */
  playerOwned: 'u8',
  /** Recency-weighted gross per installment, the base of a buyout price (part-09 §9, v34). */
  trailing: 'f32',
  /** The last main-line film released, plus one (0 = unknown, as in old saves): its characters come back. */
  last: 'i32',
  /** The main-line film before `last`, plus one (0 = none): what the margin trend is measured against. */
  prev: 'i32',
  /** The series this one spun off under, plus one (0 = none, as in old saves). Always the head of the universe (§9.6). */
  parent: 'i32',
  /** The head of a universe's newest sub-series, plus one (0 = none). */
  child: 'i32',
  /** The sub-series made before this one under the same head, plus one (0 = none). */
  sibling: 'i32',
} as const satisfies Schema;

/** A film's title. A sequel carries the series' first title with its number; a spin-off has its own name. */
export function titleOf(w: { readonly seed: number; readonly films: { get(c: 'franchise' | 'installment' | 'honours' | 'genre', i: number): number }; readonly franchises: { get(c: 'first', i: number): number } }, film: number): string {
  const series = w.films.get('franchise', film);
  const own = series < 0 || (w.films.get('honours', film) & (FILM_FLAGS.spinoff | FILM_FLAGS.teamup)) !== 0;
  const named = own ? film : w.franchises.get('first', series);
  return filmTitle(w.seed, named, own ? 0 : w.films.get('installment', film), GENRES[w.films.get('genre', named)]);
}

export const STAGE = { casting: 0, booked: 1, shooting: 2, post: 3, released: 4, dead: 5, development: 6 } as const;
export const BILLING = ['lead', 'supporting', 'bit'] as const;
export type BillingName = (typeof BILLING)[number];

export const FILM_FLAGS = {
  scriptApproval: 1,
  selfFinanced: 2,
  disowned: 4,
  finalCut: 8,
  grossPoints: 16,
  commercialCut: 32,
  /** A sequel with its own name (part-09 §9.5). Only the title differs. */
  spinoff: 64,
  /** The head of a universe's film that brings in other series' leads (§9.6). */
  teamup: 128,
} as const;

/** You paid for this film (§7.10): no studio's money is in it, so no studio rules apply to it. */
export function paidYourself(honours: number): boolean {
  return (honours & FILM_FLAGS.selfFinanced) !== 0;
}

export const CAST_FLAGS = {
  /** The actor transformed for the part (§4.4 prep). */
  transformation: 1,
  /** They came to you for this part: no application, no audition (§4.4). */
  direct: 2,
  transcendent: 4,
  scriptApproval: 8,
  grossPoints: 16,
  /** You are asked back to play a character of yours (part-09 §9.5). */
  returning: 32,
  /** A lead of another series of the universe, brought in for a team-up (§9.6). */
  crossover: 64,
  /** Whoever had this part left before it was shot (part-11 §11: died, retired). The next casting step refills it. */
  vacant: 128,
  /** The part broke the actor's type, and paid off at release (part-04 typecasting). */
  brokeType: 256,
  /** Merchandising points: `points` is a share of the film's merchandise money, not its profit (mogul-features step 4). */
  merchPoints: 512,
} as const;

/** Living people's ids in ascending order: everyone, and by job (`roles[k]` holds ROLE bit 1 << k). Rebuilt on load, never saved. */
export interface Living {
  readonly all: readonly number[];
  readonly roles: readonly (readonly number[])[];
}

export interface World {
  readonly seed: number;
  /** Absolute quarter index from START_YEAR Q1. */
  readonly q: number;
  readonly people: Table<typeof PEOPLE>;
  readonly edges: Table<typeof EDGES>;
  readonly films: Table<typeof FILMS>;
  readonly cast: Table<typeof CAST>;
  readonly studios: Table<typeof STUDIOS>;
  readonly franchises: Table<typeof FRANCHISES>;
  /** Films not yet released (casting, booked, shooting, post). */
  readonly live: readonly number[];
  /** Who is alive, kept by game/identity.ts: the dead stay in the people table as the record, and scans walk this. */
  readonly living: Living;
  readonly genreHeat: readonly number[];
  /** What an ordinary part's film and notices score in this world, from recent releases. Null until a year has closed. */
  readonly norms: Norms | null;
  readonly era: number;
  readonly nextEraYear: number;
  /** The world event log (§12.2): the single source of history. */
  readonly log: EventLog;
  readonly player: PlayerState;
  /** Which stage of the current quarter or year has run (resumable pipeline position). */
  readonly cursor: { readonly cadence: 'quarterly' | 'yearly'; readonly next: number } | null;
  /** How many working people of each job the world keeps (debuts replace the retired and dead). */
  readonly targets: { readonly actors: number; readonly directors: number; readonly writers: number; readonly agents: number; readonly producers: number; readonly critics: number };
}

export type People = Table<typeof PEOPLE>;
export type PeopleDraft = TableDraft<typeof PEOPLE>;

export const yearOf = (q: number): number => START_YEAR + Math.floor(q / 4);
export const quarterOf = (q: number): number => q % 4;
export const ageOf = (people: { get(c: 'born', i: number): number }, i: number, q: number): number => yearOf(q) - people.get('born', i);

export function standingOf(p: People, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

export function emptyTables(): Pick<World, 'people' | 'edges' | 'films' | 'cast' | 'studios' | 'franchises'> {
  return {
    people: Table.empty(PEOPLE, 16384),
    edges: Table.empty(EDGES, 16384 * SLOTS),
    films: Table.empty(FILMS, 8192),
    cast: Table.empty(CAST, 32768),
    studios: Table.empty(STUDIOS, 128),
    franchises: Table.empty(FRANCHISES, 1024),
  };
}

/** Quarters booked from absolute quarter `start` for `n` quarters, as a mask relative to `now`. */
export function bookingMask(now: number, start: number, n: number): number {
  let m = 0;
  for (let k = 0; k < n; k++) {
    const off = start + k - now;
    if (off >= 0 && off < 16) m |= 1 << off;
  }
  return m;
}
