/**
 * Procedural names for people, studios and films (world-sim-plan §2.1, "Names").
 *
 * A name is a one-to-one function of (seed, id): the id is sent through a seeded shuffle of a
 * very large space of names, and each place in the space spells one different name. So two ids
 * never share a name, nothing is cached or saved, the cost per call is constant, no gameplay
 * random draw is used, and a restored save reads the same names. Word lists: names_data.ts.
 */
import { Purpose, Rng, stream } from './rng.ts';
import { ADJECTIVES, CULTURES, GENRE_NOUNS, PLACES, STUDIO_ENDS, STUDIO_HEADS, STUDIO_ROOTS, STUDIO_SUFFIXES, SUBTITLES, THINGS, type Culture } from './names_data.ts';

// -- The shuffle ---------------------------------------------------------------------------------

function mix(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * Where `index` lands in a seeded shuffle of [0, size): a small Feistel network, walked until it
 * lands inside the range. Different indexes always land on different places.
 */
export function shuffled(index: number, size: number, key: number): number {
  let half = 1;
  while (2 ** (2 * half) < size) half++;
  const side = 2 ** half;
  let x = index;
  do {
    let left = Math.floor(x / side);
    let right = x % side;
    for (let round = 0; round < 4; round++) [left, right] = [right, left ^ (mix((right + Math.imul(key + round, 0x9e3779b1)) >>> 0) % side)];
    x = left * side + right;
  } while (x >= size);
  return x;
}

/** One shuffle key per use. `sub` separates uses that share a seed. */
function keyFor(seed: number, entity: number, sub = 0): number {
  return stream(seed, Purpose.names, entity, 0, sub).nextU32() >>> 1;
}
const PEOPLE_KEY = 1;
const STUDIO_KEY = 2;
const TITLE_KEY = 3;
const SEQUEL_KEY = 4;

// -- The letter model ----------------------------------------------------------------------------

/**
 * A character-level Markov model: it learns which letter follows the two before it, then spells
 * new names that sound like the ones it read. (Three letters of memory only copies lists this
 * short, so it keeps two.)
 */
export class MarkovChain {
  private readonly next = new Map<string, string[]>();

  train(words: readonly string[]): void {
    for (const word of words) {
      const padded = `^^${word.toLowerCase()}$`;
      for (let i = 0; i + 2 < padded.length; i++) {
        const key = padded.slice(i, i + 2);
        let list = this.next.get(key);
        if (!list) this.next.set(key, (list = []));
        list.push(padded[i + 2]!);
      }
    }
  }

  /** One spelling, capitalised, or null if it runs past `maxLength`. */
  generate(rng: Rng, maxLength: number): string | null {
    let key = '^^';
    let out = '';
    for (;;) {
      const c = rng.pick(this.next.get(key)!);
      if (c === '$') break;
      out += c;
      key = key[1] + c;
      if (out.length > maxLength) return null;
    }
    return out.replace(/(^|[ -])(\p{L})/gu, (_m, gap: string, letter: string) => gap + letter.toUpperCase());
  }
}

/** Every run of four letters in these names, with their starts (^) and ends ($). */
function runsOfFour(names: Iterable<string>): Set<string> {
  const runs = new Set<string>();
  for (const name of names) {
    const word = `^${name.toLowerCase()}$`;
    for (let i = 0; i + 4 <= word.length; i++) runs.add(word.slice(i, i + 4));
  }
  return runs;
}

/**
 * Whether a new spelling reads as a name. The model joins any two letters it has seen together, so
 * each run of four must also occur in some real name on the lists.
 */
function soundsRight(name: string, shortest: number, known: readonly string[], attested: ReadonlySet<string>): boolean {
  const low = name.toLowerCase();
  if (name.length < shortest || /[ -]/.test(name) || /(..).*/.test(low)) return false;
  for (const run of runsOfFour([name])) if (!attested.has(run)) return false;
  // A real name cut short, at either end, or with more letters stuck on, reads as a typo.
  return !known.some((k) => {
    const o = k.toLowerCase();
    return o.startsWith(low) || o.endsWith(low) || (low.startsWith(o) && o.length >= 4) || (o.length >= 5 && low.includes(o));
  });
}

/** The list, then `extra` new names from the model, skipping any name already taken. */
function pool(list: readonly string[], extra: number, shortest: number, taken: Set<string>, known: readonly string[], attested: ReadonlySet<string>, rng: Rng): string[] {
  const out: string[] = [];
  for (const name of list) if (!taken.has(name)) { taken.add(name); out.push(name); }
  if (extra === 0) return out;
  const model = new MarkovChain();
  model.train(list);
  const longest = Math.max(...list.map((n) => n.length));
  for (let made = 0, tries = 0; made < extra && tries < extra * 500; tries++) {
    const name = model.generate(rng, longest);
    if (name === null || taken.has(name) || !soundsRight(name, shortest, known, attested)) continue;
    taken.add(name);
    out.push(name);
    made++;
  }
  return out;
}

// -- People --------------------------------------------------------------------------------------

interface Pairing { readonly first: readonly string[]; readonly last: readonly string[] }

let people: { readonly pools: readonly Pairing[]; readonly pairings: readonly Pairing[]; readonly size: number } | undefined;

/** Built on first use, from a fixed seed: the same pools in every world. */
function peopleSpace() {
  if (people) return people;
  const rng = new Rng(0x6e616d65);
  // A first name belongs to one culture and so does a surname: then each pairing below makes its own names.
  const takenFirst = new Set<string>();
  const takenLast = new Set<string>();
  // A model never invents a name that is real in another culture's list.
  const real = CULTURES.flatMap((c) => [...c.first, ...c.last]);
  const attested = runsOfFour(real);
  for (const c of CULTURES) {
    for (const n of c.first) takenFirst.add(n);
    for (const n of c.last) takenLast.add(n);
  }
  const listedFirst = new Set<string>();
  const listedLast = new Set<string>();
  const pools = CULTURES.map((c: Culture) => ({
    first: [...pool(c.first, 0, 4, listedFirst, real, attested, rng), ...pool(c.first, c.newFirst, 4, takenFirst, real, attested, rng)],
    last: [...pool(c.last, 0, 5, listedLast, real, attested, rng), ...pool(c.last, c.newLast, 5, takenLast, real, attested, rng)],
  }));
  const home: Pairing = pools[0]!;
  const others: Pairing[] = pools.slice(1);
  // Heritage names, then the mixed names a film industry is full of, in both directions.
  const pairings: Pairing[] = [...pools, ...others.map((o) => ({ first: home.first, last: o.last })), ...others.map((o) => ({ first: o.first, last: home.last }))];
  return (people = { pools, pairings, size: pairings.reduce((n, p) => n + p.first.length * p.last.length, 0) });
}

/** How many different full names there are. */
export const personCapacity = (): number => peopleSpace().size;

export function personName(seed: number, id: number): string {
  const { pairings, size } = peopleSpace();
  let n = shuffled(id % size, size, keyFor(seed, PEOPLE_KEY));
  for (const p of pairings) {
    const here = p.first.length * p.last.length;
    if (n < here) {
      // Past the whole space (far beyond any career), a middle initial keeps names apart.
      const round = Math.floor(id / size);
      const middle = round > 0 ? ` ${String.fromCharCode(64 + ((round - 1) % 26) + 1)}.` : '';
      return `${p.first[Math.floor(n / p.last.length)]}${middle} ${p.last[n % p.last.length]}`;
    }
    n -= here;
  }
  throw new RangeError(`no name for person ${id}`);
}

// -- Studios -------------------------------------------------------------------------------------

let studioHeadPool: readonly string[] | undefined;

/** The listed heads, then every root-and-ending compound not already listed: about 1,600 heads. Built on first use. */
export function studioHeads(): readonly string[] {
  if (studioHeadPool) return studioHeadPool;
  const listed = new Set(STUDIO_HEADS.map((h) => h.toLowerCase()));
  const out = [...STUDIO_HEADS];
  for (const root of STUDIO_ROOTS) for (const end of STUDIO_ENDS) if (!listed.has(`${root}${end}`.toLowerCase())) out.push(`${root}${end}`);
  return (studioHeadPool = out);
}

export function studioName(seed: number, id: number): string {
  const pool = studioHeads();
  const heads = pool.length;
  const key = keyFor(seed, STUDIO_KEY);
  const head = pool[shuffled(id % heads, heads, key)]!;
  // Studios past the number of heads reuse a head with a different second word.
  const suffix = (mix((id % heads) ^ key) + Math.floor(id / heads)) % STUDIO_SUFFIXES.length;
  return `${head} ${STUDIO_SUFFIXES[suffix]}`;
}

// -- Film titles ---------------------------------------------------------------------------------

/** A title shape: each part is fixed text or a word list. It spells one title per place in [0, size). */
interface Shape { readonly parts: readonly (string | readonly string[])[]; readonly size: number; readonly weight: number }

function shape(weight: number, ...parts: (string | readonly string[])[]): Shape {
  return { weight, parts, size: parts.reduce<number>((n, p) => n * (typeof p === 'string' ? 1 : p.length), 1) };
}

function spell(s: Shape, rank: number): string {
  let out = '';
  for (let i = s.parts.length - 1; i >= 0; i--) {
    const p = s.parts[i]!;
    if (typeof p === 'string') out = p + out;
    else {
      out = p[rank % p.length]! + out;
      rank = Math.floor(rank / p.length);
    }
  }
  return out.charAt(0).toUpperCase() + out.slice(1);
}

interface Grammar { readonly shapes: readonly Shape[]; readonly slots: readonly number[]; readonly deep: Shape }

const grammars = new Map<string, Grammar>();

function grammarFor(genre: string): Grammar {
  let g = grammars.get(genre);
  if (g) return g;
  const nouns = GENRE_NOUNS[genre];
  if (!nouns) throw new Error(`no title words for genre ${genre}`);
  const firsts = peopleSpace().pools.flatMap((p) => p.first);
  const endings = [...THINGS, ...PLACES.filter((p) => !THINGS.includes(p))];
  // The long shape holds millions: it takes its own share and any shape that has filled up.
  const deep = shape(2, 'The ', ADJECTIVES, ' ', nouns, ' of ', endings);
  const shapes = [
    shape(1, 'The ', nouns),
    shape(3, ADJECTIVES, ' ', nouns),
    shape(3, 'The ', ADJECTIVES, ' ', nouns),
    shape(1, nouns, ' of ', endings),
    shape(1, 'The ', nouns, ' of ', endings),
    shape(1, nouns, ' and ', THINGS),
    shape(1, firsts, '’s ', nouns),
    shape(1, 'The ', nouns, ' at ', PLACES),
    deep,
  ];
  g = { shapes, deep, slots: shapes.flatMap((s, i) => Array<number>(s.weight).fill(i)) };
  grammars.set(genre, g);
  return g;
}

/** The title of film `id` as a stand-alone film. Different ids give different titles. */
function ownTitle(seed: number, id: number, genre: string): string {
  const g = grammarFor(genre);
  const per = g.slots.length;
  // Ids are dealt in blocks: each block hands its ids to the shapes in a new order.
  const block = Math.floor(id / per);
  const at = shuffled(id % per, per, keyFor(seed, TITLE_KEY, 1) + block);
  const which = g.slots[at]!;
  const chosen = g.shapes[which]!;
  const rank = block * chosen.weight + (at - g.slots.indexOf(which));
  const reserved = Math.floor(g.deep.size / 2);
  const limit = chosen === g.deep ? reserved : chosen.size;
  if (rank < limit) return spell(chosen, shuffled(rank, limit, keyFor(seed, TITLE_KEY, 2 + which)));
  // A shape that is full hands the id to the other half of the long shape, one place per id.
  const spare = g.deep.size - reserved;
  const overflow = spell(g.deep, reserved + shuffled(id % spare, spare, keyFor(seed, TITLE_KEY)));
  return id < spare ? overflow : `${overflow}, ${roman(Math.floor(id / spare) + 1)}`;
}

/** How many film ids are sure to get different titles. */
export function titleCapacity(genre: string): number {
  const { deep } = grammarFor(genre);
  return deep.size - Math.floor(deep.size / 2);
}

export function roman(n: number): string {
  let out = '';
  for (const [value, letters] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) {
    while (n >= value) { out += letters; n -= value; }
  }
  return out;
}

/**
 * A film's title. For a sequel, `id` and `genre` are the series' first film and `installment` its
 * number: it gets the first title with that number, or sometimes with a name after a colon.
 */
export function filmTitle(seed: number, id: number, installment = 0, genre = 'drama'): string {
  const base = ownTitle(seed, id, genre);
  if (installment < 2) return base;
  const named = stream(seed, Purpose.names, SEQUEL_KEY, id, installment).chance(0.35);
  if (!named) return `${base} ${roman(installment)}`;
  // Each installment of one series takes a different place, so no two parts share a subtitle.
  return `${base}: ${SUBTITLES[shuffled(installment % SUBTITLES.length, SUBTITLES.length, keyFor(seed, SEQUEL_KEY, id))]}`;
}

/** A film id to its title. */
export type Titler = (film: number) => string;

/** Titles with no series or genre information: for tools that read a bare log. */
export const plainTitles = (seed: number): Titler => (film) => filmTitle(seed, film);
