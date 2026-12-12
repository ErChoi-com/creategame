/**
 * One search over anything in the world: people, films, studios and franchises, by any field a player could know
 * (open-calendar §14.11, "Finding things"). Each kind only says how to read its fields; the criteria, sorting,
 * columns and paging are the same for all. A field is read only when asked about, so names are built for the rows
 * that need them, and links between kinds cost at most one pass over a table.
 */
import { personName, studioName } from '../core/names.ts';
import { seriesWear, familyOf, SEQUEL_LEAD } from './series.ts';
import { KINDS } from '../actor/ambition.ts';
import { GENRES, TYPES, topIndex } from '../actor/persona.ts';
import { quote, standingBand, standingScore } from '../actor/standing.ts';
import { EDGE_WORDS, edgeWord, slotsOf } from '../contacts/edges.ts';
import { STUDIO_KINDS, studioSizes } from '../studio/studios.ts';
import { ownerOf, topOwner } from '../studio/companies.ts';
import { studioTendencies } from '../studio/tendencies.ts';
import { GOALS } from '../studio/goals.ts';
import { goalsOf } from './studio_goals.ts';
import { living } from './market.ts';
import { FILM_FLAGS, FLAG, ROLE, STAGE, titleOf, yearOf, type PEOPLE, type World } from './world.ts';
import { ratingBand, ratingScore } from '../actor/animation.ts';

export const SEARCH_KINDS = ['person', 'film', 'studio', 'franchise'] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];
type Value = string | number | boolean | undefined;
type Scalar = string | number | boolean;
/** What one field must be: a value, any one of a list, or an object of tests that must all hold. */
export type Criterion = Scalar | readonly Criterion[] | {
  readonly min?: number; readonly max?: number; readonly not?: Criterion; readonly contains?: string; readonly exists?: boolean;
};
/** Every field must hold. `any`: at least one of these groups. `all`: each of them. `not`: not this group. */
export interface Where {
  readonly any?: readonly Where[]; readonly all?: readonly Where[]; readonly not?: Where;
  readonly [field: string]: Criterion | readonly Where[] | Where | undefined;
}
export type SearchRow = Record<string, Scalar>;
export interface SearchOptions {
  /** Fields to sort by, comma separated, `-` for highest first. */
  readonly sort?: string;
  /** Extra columns for each row. */
  readonly show?: readonly string[];
  readonly offset?: number;
  readonly limit?: number;
}

interface Field {
  readonly type: 'number' | 'text' | 'yes/no' | 'link';
  readonly note?: string;
  readonly values?: readonly string[];
  /** Absent for a link: it can be searched by, but it is not a column. */
  readonly get?: (i: number) => Value;
  /** For a field that holds several values at once, and for links. */
  readonly has?: (i: number, want: Scalar) => boolean;
  /** Text matched by any part of it; every other value must be equal. */
  readonly part?: boolean;
  /** A yes/no mark that a row shows only when it is yes. */
  readonly mark?: boolean;
}
interface Source {
  readonly count: number;
  readonly fields: Record<string, Field>;
  /** The columns a row has when nothing more is asked for. */
  readonly columns: readonly string[];
  /** The order with no sort given. */
  readonly order: string;
  /** Rows a search leaves out unless it asks for them. */
  readonly skip?: (i: number, where: Where) => boolean;
}

const STAGE_WORDS = Object.keys(STAGE) as (keyof typeof STAGE)[];
const round = (x: number, places = 0): number => Math.round(x * 10 ** places) / 10 ** places;

export function roleWord(role: number): string {
  return role & ROLE.director ? 'director' : role & ROLE.writer ? 'writer' : role & ROLE.agent ? 'agent' : role & ROLE.producer ? 'producer' : 'actor';
}

const num = (get: (i: number) => number | undefined, note?: string): Field => ({ type: 'number', get, note });
const text = (get: (i: number) => string | undefined, values?: readonly string[]): Field => ({ type: 'text', get, values, part: !values });
const yes = (get: (i: number) => boolean, note?: string): Field => ({ type: 'yes/no', get, mark: true, note });
const link = (has: (i: number, want: number) => boolean, note: string): Field => ({ type: 'link', note, has: (i, want) => has(i, Number(want)) });
/** A column that holds an id, or -1 for nobody. */
const ref = (id: (i: number) => number, note?: string): Field => num((i) => (id(i) >= 0 ? id(i) : undefined), note);
const named = (id: (i: number) => number, name: (id: number) => string): Field => text((i) => (id(i) >= 0 ? name(id(i)) : undefined));

/** Builds a value for each id once. */
function once<T>(build: (id: number) => T): (id: number) => T {
  const memo = new Map<number, T>();
  return (id) => {
    let v = memo.get(id);
    if (v === undefined) memo.set(id, v = build(id));
    return v;
  };
}

function nameOf(w: World, i: number): string {
  return i === w.player.id ? w.player.name : personName(w.seed, i);
}

/** Everyone with a credit on a film: its director, its writer and its cast. */
function onFilm(w: World, film: number): number[] {
  if (!Number.isInteger(film) || film < 0 || film >= w.films.count) return [];
  const out = [w.films.get('director', film), w.films.get('writer', film)];
  const from = w.films.get('cast0', film);
  for (let k = 0; k < w.films.get('castN', film); k++) out.push(w.cast.get('person', from + k));
  return out.filter((i) => i >= 0);
}

function inCast(w: World, film: number, person: number): boolean {
  const from = w.films.get('cast0', film);
  for (let k = 0; k < w.films.get('castN', film); k++) if (w.cast.get('person', from + k) === person) return person >= 0;
  return false;
}

function people(w: World): Source {
  const p = w.people;
  const col = (c: keyof typeof PEOPLE) => (i: number): number => p.get(c, i);
  const standing = (i: number) => ({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
  const rounded = (c: keyof typeof PEOPLE): Field => num((i) => round(p.get(c, i)));
  const lean = (prefix: 'g' | 't', words: readonly string[]): Field => text((i) => words[topIndex(words.map((_, k) => p.get(`${prefix}${k}` as keyof typeof PEOPLE, i)))], words);
  /** Your slot for each person you know. */
  let known: Map<number, number> | undefined;
  const slot = (i: number): number | undefined => (known ??= new Map(slotsOf(w.edges, w.player.id).map((row) => [w.edges.get('other', row), row]))).get(i);
  const filmPeople = once((film: number) => new Set(onFilm(w, film)));
  const colleagues = once((person: number) => {
    const out = new Set<number>();
    for (let f = 0; f < w.films.count; f++) {
      if (w.films.get('director', f) !== person && w.films.get('writer', f) !== person && !inCast(w, f, person)) continue;
      for (const other of onFilm(w, f)) if (other !== person) out.add(other);
    }
    return out;
  });
  return {
    count: p.count,
    order: '-salary',
    columns: ['id', 'name', 'role', 'age', 'alive', 'salary', 'skill', 'credits', 'noms', 'wins'],
    // A search that is not for particular people is a search for someone to hire: only those still working.
    skip: (i, where) => !living(p, i) && !(mentions(where, ['id', 'name', 'working', 'filmId', 'workedWith']) || (mentions(where, ['alive']) && String(where.alive) !== 'true')),
    fields: {
      id: num((i) => i),
      name: text((i) => nameOf(w, i)),
      // A person can hold several roles: match the role itself, not only the one word shown.
      role: { type: 'text', values: Object.keys(ROLE), get: (i) => roleWord(p.get('role', i)), has: (i, want) => (p.get('role', i) & (ROLE[String(want).toLowerCase() as keyof typeof ROLE] ?? 0)) !== 0 },
      age: num((i) => yearOf(w.q) - p.get('born', i)),
      born: num(col('born')),
      alive: { type: 'yes/no', get: (i) => (p.get('flags', i) & FLAG.alive) !== 0 },
      working: { type: 'yes/no', get: (i) => living(p, i), note: 'alive and not retired' },
      busy: yes((i) => (p.get('booked', i) & 1) !== 0, 'booked this quarter'),
      salary: num((i) => quote(standing(i), 50), 'their quote, $M'),
      skill: num((i) => round(p.get('craft', i)), '0-100'),
      standing: text((i) => standingBand(standingScore(standing(i)))),
      fame: num((i) => round(standingScore(standing(i))), '0-100, behind the standing word'),
      heat: rounded('heat'), prestige: rounded('prestige'), affection: rounded('affection'), notoriety: rounded('notoriety'),
      genre: lean('g', GENRES),
      type: lean('t', TYPES),
      credits: num(col('credits'), 'acting'),
      directed: num(col('dirCredits')),
      notices: num((i) => (p.get('noticesN', i) ? round(p.get('noticesSum', i) / p.get('noticesN', i)) : undefined), 'their mean personal reviews'),
      noms: num(col('noms')), wins: num(col('wins')),
      agent: named(col('agent'), (a) => nameOf(w, a)),
      agentId: ref(col('agent')),
      clients: num(col('clients'), 'for an agent'),
      relation: text((i) => { const row = slot(i); return row === undefined ? undefined : EDGE_WORDS[edgeWord(w.edges.get('aff', row), w.edges.get('shared', row), w.edges.get('clash', row))]; }, Object.values(EDGE_WORDS)),
      contact: yes((i) => slot(i) !== undefined, 'someone you know'),
      owesYou: yes((i) => { const row = slot(i); return row !== undefined && w.edges.get('owed', row) > 0; }),
      filmId: link((i, film) => filmPeople(film).has(i), 'credited on this film'),
      workedWith: link((i, person) => colleagues(person).has(i), 'shared a film with this person'),
    },
  };
}

function films(w: World): Source {
  const f = w.films;
  const out = (i: number): boolean => f.get('stage', i) === STAGE.released;
  // Nothing about how a film turned out exists for a player until it is out.
  const result = (column: 'critic' | 'audience' | 'gross' | 'roi', places = 0): Field => num((i) => (out(i) ? round(f.get(column, i), places) : undefined), 'once out');
  const id = (column: 'director' | 'writer' | 'studio' | 'franchise') => (i: number): number => f.get(column, i);
  const flag = (bit: number) => (i: number): boolean => (f.get('honours', i) & bit) !== 0;
  return {
    count: f.count,
    order: '-year',
    columns: ['id', 'title', 'year', 'genre', 'kind', 'stage', 'budget', 'studio', 'director', 'critic', 'audience', 'gross'],
    fields: {
      id: num((i) => i),
      title: text((i) => titleOf(w, i)),
      year: num((i) => (out(i) || f.get('release', i) > 0 ? yearOf(f.get('release', i)) : undefined), 'out, or due out'),
      genre: text((i) => GENRES[f.get('genre', i)], GENRES),
      kind: text((i) => KINDS[f.get('kind', i)], KINDS),
      stage: text((i) => STAGE_WORDS.find((s) => STAGE[s] === f.get('stage', i)), STAGE_WORDS),
      budget: num((i) => round(f.get('budget', i), 1), '$M'),
      studio: named(id('studio'), (s) => studioName(w.seed, s)),
      studioId: ref(id('studio')),
      director: named(id('director'), (d) => nameOf(w, d)),
      directorId: ref(id('director')),
      writer: named(id('writer'), (d) => nameOf(w, d)),
      writerId: ref(id('writer')),
      franchiseId: ref(id('franchise')),
      installment: num((i) => (f.get('franchise', i) >= 0 ? f.get('installment', i) : undefined), 'its number in a series'),
      sequel: yes((i) => f.get('installment', i) > 1),
      spinoff: yes(flag(FILM_FLAGS.spinoff)),
      teamup: yes(flag(FILM_FLAGS.teamup)),
      animated: yes((i) => f.get('animation', i) === 1, 'made in animation, whatever its genre'),
      sold: yes((i) => f.get('soldBy', i) !== 0, 'sold finished to another studio before it came out'),
      soldBy: named((i) => (f.get('soldBy', i) > 0 ? f.get('soldBy', i) - 1 : -1), (s) => studioName(w.seed, s)),
      salePrice: num((i) => (f.get('soldBy', i) !== 0 ? round(f.get('salePrice', i), 2) : undefined), '$M, what its buyer paid'),
      // The content rating is a read off the released film (animation.ts): friendlier when animated.
      rating: text((i) => (f.get('stage', i) === STAGE.released ? ratingBand(ratingScore(GENRES[f.get('genre', i)] ?? 'drama', f.get('critic', i), f.get('animation', i) === 1)) : undefined), ['G', 'PG', 'PG-13', 'R', 'NC-17']),
      selfFinanced: yes(flag(FILM_FLAGS.selfFinanced)),
      parts: num((i) => f.get('castN', i), 'cast size'),
      critic: result('critic'),
      audience: result('audience'),
      gross: result('gross', 1),
      roi: result('roi', 2),
      castId: link((i, person) => inCast(w, i, person), 'this person acts in it'),
      personId: link((i, person) => person >= 0 && (f.get('director', i) === person || f.get('writer', i) === person || inCast(w, i, person)), 'this person has any credit on it'),
    },
  };
}

/** The goal a mix weighs most. */
function mainGoal(goals: readonly number[]): number {
  return goals.indexOf(Math.max(...goals));
}

function studios(w: World): Source {
  const habit = once((i: number) => studioTendencies(w.seed, w.studios, i));
  const goals = once((i: number) => goalsOf(w.seed, w.studios, i));
  const goodwill = (i: number): number => w.player.goodwill[i] ?? 0;
  let owns: Int32Array | undefined;
  const owned = (): Int32Array => {
    if (!owns) {
      owns = new Int32Array(w.studios.count);
      for (let s = 0; s < w.studios.count; s++) { const o = ownerOf(w.studios, s); if (o >= 0) owns[o]!++; }
    }
    return owns;
  };
  let tallies: Map<number, { out: number; series: number }> | undefined;
  const tally = (i: number) => {
    if (!tallies) {
      tallies = new Map();
      const of = (s: number) => tallies!.get(s) ?? tallies!.set(s, { out: 0, series: 0 }).get(s)!;
      for (let f = 0; f < w.films.count; f++) if (w.films.get('stage', f) === STAGE.released) of(w.films.get('studio', f)).out++;
      for (let s = 0; s < w.franchises.count; s++) if (w.franchises.get('alive', s)) of(w.franchises.get('studio', s)).series++;
    }
    return tallies.get(i) ?? { out: 0, series: 0 };
  };
  return {
    count: w.studios.count,
    // Those with a view of you first, warm or cold.
    order: '-feeling,id',
    columns: ['id', 'name', 'kind', 'goal', 'trust', 'directorJail', 'risk', 'wantsStars', 'notes'],
    fields: {
      id: num((i) => i),
      name: text((i) => studioName(w.seed, i)),
      kind: text((i) => STUDIO_KINDS[w.studios.get('kind', i)]?.name, STUDIO_KINDS.map((k) => k.name)),
      trust: num((i) => round(goodwill(i)), 'in you'),
      feeling: num((i) => Math.abs(round(goodwill(i))), 'how strongly it feels about you, either way'),
      directorJail: yes((i) => goodwill(i) <= -15),
      // What it is in the business for (design/open-calendar-redesign.md §15.5a): the goal it weighs most, and how much.
      goal: text((i) => GOALS[mainGoal(goals(i))], [...GOALS]),
      goalWeight: num((i) => round(Math.max(...goals(i)), 2), 'how much of what it wants its main goal is, 0 to 1'),
      risk: num((i) => round(habit(i).riskAppetite, 2)),
      wantsStars: num((i) => round(habit(i).starReliance, 2)),
      usualBudget: num((i) => {
        const [lo, hi] = studioSizes(STUDIO_KINDS[w.studios.get('kind', i)]!, w.studios.get('sizeShift', i)).budget;
        return round(Math.sqrt(lo * hi), 2);
      }, 'the middle size in $M of the films it makes now'),
      notes: num((i) => round(habit(i).noteFrequency, 2)),
      released: num((i) => tally(i).out, 'films out'),
      franchises: num((i) => tally(i).series, 'series still running'),
      cash: num((i) => round(w.studios.get('cash', i), 1), '$M in hand (studio-economy-plan §3)'),
      library: num((i) => round(w.studios.get('library', i), 1), '$M its older films pay this year'),
      prestige: num((i) => round(w.studios.get('prestige', i), 1), 'what its films usually get from critics, against a typical film, in critic points'),
      notoriety: num((i) => round(w.studios.get('notoriety', i), 1), 'trouble on its sets and in its books, fading yearly'),
      // Who owns whom (companies-plan §2): a studio's owner, the group at the top of its chain, and what it owns.
      // A top-level player-owned studio's owner is the player, not a studio id; a subsidiary's
      // owner is its parent studio, and the player is its ultimate owner.
      yours: yes((i) => w.studios.get('playerOwned', i) !== 0, 'you own it'),
      owner: text((i) => {
        const o = ownerOf(w.studios, i);
        if (o >= 0) return studioName(w.seed, o);
        if (w.studios.get('playerOwned', i) !== 0) return w.player.name;
        return undefined;
      }),
      ownerId: num((i) => { const o = ownerOf(w.studios, i); return o >= 0 ? o : undefined; }, 'id of the company that owns it'),
      parent: text((i) => { const t = topOwner(w.studios, i); return t !== i ? studioName(w.seed, t) : undefined; }),
      owns: num((i) => owned()[i] || undefined, 'companies it owns'),
    },
  };
}

/** One bid on a series, as the log has it: a sale, or a bid the owner turned down. */
export interface SaleRow {
  readonly franchise: number;
  readonly title: string;
  readonly year: number;
  readonly outcome: 'sold' | 'declined' | 'refused';
  /** Who bid. Absent on a turned-down bid logged before the bidder was recorded. */
  readonly buyer?: string;
  /** The studio that bid; absent when you did. */
  readonly buyerStudioId?: number;
  readonly seller?: string;
  readonly sellerStudioId?: number;
  readonly price: number;
}

const SALE_KINDS: Readonly<Record<string, SaleRow['outcome']>> = { franchise_sold: 'sold', buyout_declined: 'declined', buyout_refused: 'refused' };

/** Every bid on any series (or on one), oldest first. */
export function saleRows(w: World, only?: number): SaleRow[] {
  const out: SaleRow[] = [];
  for (const e of w.log.since(0)) {
    const outcome = SALE_KINDS[e.kind];
    const franchise = Number(e.data.franchise);
    if (!outcome || (only !== undefined && franchise !== only)) continue;
    const buyer = e.data.buyer === undefined ? undefined : Number(e.data.buyer);
    // The player's own bid names a person, and the player is then the event's actor.
    const yours = buyer !== undefined && e.actors.includes(buyer);
    const seller = e.data.seller === undefined ? undefined : Number(e.data.seller);
    out.push({
      franchise, title: titleOf(w, w.franchises.get('first', franchise)), year: yearOf(e.t), outcome,
      ...(buyer === undefined ? {} : yours ? { buyer: w.player.name } : { buyer: studioName(w.seed, buyer), buyerStudioId: buyer }),
      ...(seller === undefined ? {} : { seller: studioName(w.seed, seller), sellerStudioId: seller }),
      price: round(Number(e.data.price), 2),
    });
  }
  return out;
}

/** One finished film sold before release (game/film_sale.ts). */
export interface FilmSaleRow {
  readonly film: number;
  readonly title: string;
  readonly year: number;
  readonly buyer: string;
  readonly buyerStudioId: number;
  readonly seller: string;
  /** The studio that sold it; absent when you did. */
  readonly sellerStudioId?: number;
  readonly price: number;
}

/** Every finished film sold (or one film's sale), oldest first. */
export function filmSaleRows(w: World, only?: number): FilmSaleRow[] {
  const out: FilmSaleRow[] = [];
  for (const e of w.log.since(0)) {
    if (e.kind !== 'film_sold') continue;
    const film = Number(e.data.film);
    if (only !== undefined && film !== only) continue;
    const seller = Number(e.data.seller);
    const buyer = Number(e.data.buyer);
    out.push({
      film, title: titleOf(w, film), year: yearOf(e.t), buyer: studioName(w.seed, buyer), buyerStudioId: buyer,
      ...(seller < 0 ? { seller: w.player.name } : { seller: studioName(w.seed, seller), sellerStudioId: seller }),
      price: round(Number(e.data.price), 2),
    });
  }
  return out;
}

function franchises(w: World): Source {
  const s = w.franchises;
  /** Completed sales of each series, oldest first: the log is read once, and only if a sale is asked about. */
  let sold: Map<number, SaleRow[]> | undefined;
  const salesOf = (i: number): readonly SaleRow[] => {
    if (!sold) {
      sold = new Map();
      for (const row of saleRows(w)) if (row.outcome === 'sold') (sold.get(row.franchise) ?? sold.set(row.franchise, []).get(row.franchise)!).push(row);
    }
    return sold.get(i) ?? [];
  };
  const last = (i: number): SaleRow | undefined => salesOf(i)[salesOf(i).length - 1];
  const id = (column: 'studio' | 'lead' | 'first') => (i: number): number => s.get(column, i);
  return {
    count: s.count,
    order: '-films',
    columns: ['id', 'title', 'genre', 'studio', 'films', 'lead', 'alive', 'yours'],
    fields: {
      id: num((i) => i),
      title: named(id('first'), (f) => titleOf(w, f)),
      genre: text((i) => GENRES[s.get('genre', i)], GENRES),
      studio: named(id('studio'), (x) => studioName(w.seed, x)),
      studioId: ref(id('studio')),
      films: num((i) => s.get('installments', i)),
      lead: named(id('lead'), (x) => nameOf(w, x)),
      leadId: ref(id('lead')),
      alive: { type: 'yes/no', get: (i) => s.get('alive', i) !== 0 },
      wear: num((i) => Math.round(seriesWear(w, i, w.q + SEQUEL_LEAD) * 10) / 10 || 0, 'how tired its audience is of weak films, its universe included: 0 is not at all, below 0 lowers the next opening'),
      affection: num((i) => round(s.get('affection', i), 1), 'what its films have left with the audience, against a typical film: below 0 means let down'),
      lastYear: num((i) => s.get('lastYear', i)),
      yours: yes((i) => s.get('playerOwned', i) !== 0, 'you own it'),
      parent: named((i) => { const head = s.get('parent', i) - 1; return head >= 0 ? s.get('first', head) : -1; }, (f) => titleOf(w, f)),
      parentId: ref((i) => s.get('parent', i) - 1, 'the head of its universe'),
      subSeries: num((i) => (s.get('parent', i) ? 0 : familyOf(w, i).length - 1), 'series that spun off under it'),
      sales: num((i) => salesOf(i).length, 'times it changed hands'),
      lastSaleYear: num((i) => last(i)?.year),
      lastBuyer: text((i) => last(i)?.buyer),
      lastSeller: text((i) => last(i)?.seller),
      lastPrice: num((i) => last(i)?.price, '$M'),
      soldById: link((i, studio) => salesOf(i).some((r) => r.sellerStudioId === studio), 'this studio has sold it'),
      boughtById: link((i, studio) => salesOf(i).some((r) => r.buyerStudioId === studio), 'this studio has bought it'),
    },
  };
}

const SOURCES: Record<SearchKind, (w: World) => Source> = { person: people, film: films, studio: studios, franchise: franchises };
const GROUPS = ['any', 'all', 'not'] as const;
const TESTS = ['min', 'max', 'not', 'contains', 'exists'];

function sourceOf(w: World, kind: SearchKind): Source {
  if (!Object.hasOwn(SOURCES, kind)) throw new Error(`unknown kind "${kind}": use one of ${SEARCH_KINDS.join(', ')}`);
  return SOURCES[kind](w);
}

/** Does a criteria tree test any of these fields? */
function mentions(where: Where, keys: readonly string[]): boolean {
  return keys.some((k) => where[k] !== undefined)
    || [...(where.any ?? []), ...(where.all ?? []), ...(where.not ? [where.not] : [])].some((g) => mentions(g, keys));
}

const isGroup = (x: unknown): x is Where => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Turns one field's criterion into a test, refusing anything that would silently match everything or nothing. */
function criterion(name: string, field: Field, want: unknown): (i: number) => boolean {
  if (Array.isArray(want)) {
    if (!want.length) throw new Error(`"${name}": an empty list matches nothing`);
    const each = want.map((x) => criterion(name, field, x));
    return (i) => each.some((t) => t(i));
  }
  if (isGroup(want)) {
    const ops = Object.entries(want).filter(([, v]) => v !== undefined);
    const bad = ops.find(([op]) => !TESTS.includes(op));
    if (bad || !ops.length) throw new Error(`"${name}": use a value, a list, or ${TESTS.join('/')}${bad ? `, not "${bad[0]}"` : ''}`);
    const each = ops.map(([op, v]): ((i: number) => boolean) => {
      if (op === 'not') {
        const inner = criterion(name, field, v);
        return (i) => !inner(i);
      }
      const get = field.get;
      if (!get) throw new Error(`"${name}" is a link: give it an id or a list of ids`);
      if (op === 'exists') {
        const should = String(v) === 'true';
        return (i) => (get(i) !== undefined && get(i) !== false) === should;
      }
      if (op === 'contains') {
        const piece = String(v).toLowerCase();
        return (i) => String(get(i) ?? '').toLowerCase().includes(piece);
      }
      const bound = Number(v);
      if (field.type !== 'number' || !Number.isFinite(bound)) throw new Error(`"${name}": ${op} needs a number field and a number`);
      return (i) => {
        const x = get(i);
        return typeof x === 'number' && (op === 'min' ? x >= bound : x <= bound);
      };
    });
    return (i) => each.every((t) => t(i));
  }
  if (typeof want !== 'string' && typeof want !== 'number' && typeof want !== 'boolean') throw new Error(`"${name}": no value given`);
  const { has, get, part, type } = field;
  if (has) return (i) => has(i, want);
  if (type === 'number') {
    if (typeof want === 'boolean' || !Number.isFinite(Number(want))) throw new Error(`"${name}" is a number, got ${JSON.stringify(want)}`);
    return (i) => get!(i) === Number(want);
  }
  if (type === 'yes/no') {
    if (String(want) !== 'true' && String(want) !== 'false') throw new Error(`"${name}" is yes/no: use true or false`);
    return (i) => get!(i) === (String(want) === 'true');
  }
  const piece = String(want).trim().toLowerCase();
  return (i) => {
    const x = get!(i);
    return typeof x === 'string' && (part ? x.toLowerCase().includes(piece) : x.toLowerCase() === piece);
  };
}

/** What can be searched for in one kind: each field's type, its allowed values, and a note. */
export function searchFields(w: World, kind: SearchKind): Record<string, string> {
  return Object.fromEntries(Object.entries(sourceOf(w, kind).fields)
    .map(([name, f]) => [name, [f.type, f.values?.join('|'), f.note].filter(Boolean).join('; ')]));
}

/**
 * Everything of one kind that meets the criteria. Rows without a sort field come after those with it. `total` counts
 * all matches; `rows` is the page asked for, each with the usual columns and every field searched, sorted or shown.
 */
export function search(w: World, kind: SearchKind, where: Where = {}, options: SearchOptions = {}): { total: number; rows: SearchRow[] } {
  const source = sourceOf(w, kind);
  const { fields } = source;
  const columns = new Set(source.columns);
  const known = (name: string): Field => {
    const field = Object.hasOwn(fields, name) ? fields[name] : undefined;
    if (!field) throw new Error(`a ${kind} has no field "${name}": use one of ${Object.keys(fields).join(', ')}`);
    if (field.get) columns.add(name);
    return field;
  };
  const compile = (group: unknown): ((i: number) => boolean) => {
    if (!isGroup(group)) throw new Error('criteria are an object of field: value');
    const tests: { slow: boolean; test: (i: number) => boolean }[] = [];
    for (const [key, want] of Object.entries(group)) {
      if (want === undefined) continue;
      if ((GROUPS as readonly string[]).includes(key)) {
        if (key === 'not') {
          const inner = compile(want);
          tests.push({ slow: true, test: (i) => !inner(i) });
        } else {
          if (!Array.isArray(want) || !want.length) throw new Error(`"${key}" takes a list of criteria objects`);
          const each = want.map(compile);
          tests.push({ slow: true, test: key === 'any' ? (i) => each.some((t) => t(i)) : (i) => each.every((t) => t(i)) });
        }
        continue;
      }
      const field = known(key);
      tests.push({ slow: field.part === true || field.type === 'link', test: criterion(key, field, want) });
    }
    // Cheap fields first, so a name is built only for rows everything else let through.
    tests.sort((a, b) => Number(a.slow) - Number(b.slow));
    return (i) => tests.every((t) => t.test(i));
  };
  if (options.sort !== undefined && typeof options.sort !== 'string') throw new Error('sort is text: field names, comma separated');
  if (options.show !== undefined && !Array.isArray(options.show)) throw new Error('show is a list of field names');
  const matches = compile(where);
  const order = (options.sort || source.order).split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const down = s.startsWith('-');
    const name = down ? s.slice(1) : s;
    const get = (options.sort ? known(name) : fields[name]!).get;
    if (!get) throw new Error(`cannot sort by the link "${name}"`);
    return { get, sign: down ? -1 : 1 };
  });
  for (const name of options.show ?? []) known(name);

  const found: { i: number; keys: Value[] }[] = [];
  for (let i = 0; i < source.count; i++) {
    if (source.skip?.(i, where)) continue;
    if (matches(i)) found.push({ i, keys: order.map((o) => o.get(i)) });
  }
  found.sort((a, b) => {
    for (let k = 0; k < order.length; k++) {
      const x = a.keys[k], y = b.keys[k];
      if (x === y) continue;
      if (x === undefined || y === undefined) return x === undefined ? 1 : -1;
      return (x < y ? -1 : 1) * order[k]!.sign;
    }
    return a.i - b.i;
  });
  const offset = options.offset ?? 0;
  const rows = found.slice(offset, offset + (options.limit ?? 25)).map(({ i }) => {
    const row: SearchRow = {};
    for (const name of columns) {
      const field = fields[name]!;
      const v = field.get!(i);
      if (v !== undefined && !(field.mark && v === false)) row[name] = v;
    }
    return row;
  });
  return { total: found.length, rows };
}
