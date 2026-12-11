/**
 * design/open-calendar-redesign.md §12.2 — how the event log sits in `game.db`.
 *
 * `events` holds what every event has. Franchise sales, offers and releases keep their details in typed
 * tables; every other kind keeps them as JSON in `events.data`. A fact is stored once: a detail with a
 * column leaves `data`, and a film value that never changes is read back from the film's row.
 * `event_links` is the index from a studio, film or franchise to its events (`event_actors` does people).
 * Loading gives back every event exactly as it was logged, keys in the same order.
 */
import type { DatabaseSync as Db } from 'node:sqlite';
import type { EventValue, WorldEvent } from '../src/core/events.ts';
import { yearOf, type World } from '../src/game/world.ts';

type Data = WorldEvent['data'];

/** n: a finite number. s: text. b: true or false. cast: the release's cast, as rows of `release_cast`. */
type Type = 'n' | 's' | 'b' | 'cast';
interface Detail {
  readonly table: string;
  /** Every key the emitter writes, in its order: [data key, column type]. */
  readonly keys: readonly (readonly [string, Type | 'film'])[];
}

/** Film columns set only when the film is made (market.ts). `film` keys are read back from them. Not its studio:
 * a finished film can be sold (game/film_sale.ts), so each event keeps the studio it had then. */
const FROM_FILM = ['genre', 'kind', 'quarters'] as const;
/** Keys an older database read back from the film row: a database from before film sales has no column for them,
 * and the film's row is right for it, since no film had changed hands then. */
const ONCE_FROM_FILM = ['studio'] as const;

const SALE: Detail = { table: 'franchise_sales', keys: [['franchise', 'n'], ['buyer', 'n'], ['seller', 'n'], ['price', 'n']] };
// shortcut: debug_patch can rewrite a film's fixed columns, which then rewrites them in old events on load.
const OFFER: Detail = {
  table: 'offers',
  keys: [['film', 'n'], ['row', 'n'], ['billing', 'n'], ['fee', 'n'], ['start', 'n'], ['quarters', 'film'], ['kind', 'film'], ['genre', 'film'],
    ['budget', 'n'], ['studio', 'n'], ['director', 'n'], ['installment', 'n'], ['via', 's']],
};
// franchise and installment stay: the film row gains them after the release that starts a series.
const RELEASE: Detail = {
  table: 'releases',
  keys: [['writer', 'n'], ['film', 'n'], ['studio', 'n'], ['kind', 'film'], ['genre', 'film'], ['budget', 'n'], ['director', 'n'],
    ['franchise', 'n'], ['installment', 'n'], ['quality', 'n'], ['critic', 'n'], ['audience', 'n'], ['gross', 'n'], ['roi', 'n'], ['rating', 's'], ['animated', 'b'], ['edit', 'n'],
    ['demand', 'n'], ['cast', 'cast'], ['forecast', 'n'], ['window', 'n'], ['rivals', 'n'], ['opening', 'n'], ['marketing', 'n'], ['profit', 'n'], ['merch', 'n'], ['selfFinanced', 'b']],
};
/** A finished film sold before release (game/film_sale.ts): seller -1 is the player; worth is the seller's own read. */
const FILM_SALE: Detail = { table: 'film_sales', keys: [['film', 'n'], ['seller', 'n'], ['buyer', 'n'], ['price', 'n'], ['worth', 'n']] };
const DETAILS: Readonly<Record<string, Detail>> = { franchise_sold: SALE, buyout_declined: SALE, buyout_refused: SALE, film_sold: FILM_SALE, offer: OFFER, released: RELEASE };
const ALL = [SALE, FILM_SALE, OFFER, RELEASE];

/** The cast entry of a `released` event, by position (production.ts). Older releases stop before `bonus`. */
// `points` is the back-end points a cast member held (production.ts release, index 9, only when held).
const CAST_COLS = ['person', 'billing', 'part_type', 'notices', 'performance', 'fee', 'flags', 'heat_delta', 'bonus', 'points'] as const;

const q = (name: string) => `"${name}"`;
/** The columns of a detail table that hold a data key. `cast` holds the number of cast rows. */
const columns = (d: Detail) => d.keys.filter(([, t]) => t !== 'film').map(([k]) => k);

export const EVENT_TABLES = ['events', 'event_actors', 'event_links', 'release_cast', ...ALL.map((d) => d.table)] as const;

export function createEventTables(db: Db): void {
  const detail = (d: Detail, extra = '') => `CREATE TABLE ${d.table} (event INTEGER PRIMARY KEY, ${columns(d).map((k) => `${q(k)} ${d.keys.find(([n]) => n === k)![1] === 's' ? 'TEXT' : 'NUMERIC'}`).join(', ')}${extra})`;
  db.exec(`CREATE TABLE events (id INTEGER PRIMARY KEY, v INTEGER, t INTEGER, year INTEGER, kind TEXT, actors TEXT, data TEXT, causes TEXT);
    CREATE TABLE event_actors (person INTEGER, event INTEGER, PRIMARY KEY (person, event)) WITHOUT ROWID;
    CREATE TABLE event_links (event INTEGER, kind TEXT, id INTEGER, role TEXT, PRIMARY KEY (event, role)) WITHOUT ROWID;
    ${detail(SALE, ', buyer_kind TEXT')};
    ${detail(FILM_SALE)};
    ${detail(OFFER)};
    ${detail(RELEASE)};
    CREATE TABLE release_cast (event INTEGER, pos INTEGER, ${CAST_COLS.map((c) => `${c} NUMERIC`).join(', ')}, PRIMARY KEY (event, pos)) WITHOUT ROWID`);
}

export function indexEventTables(db: Db): void {
  db.exec(`CREATE INDEX IF NOT EXISTS events_kind ON events (kind);
    CREATE INDEX IF NOT EXISTS event_actors_event ON event_actors (event);
    CREATE INDEX IF NOT EXISTS event_links_id ON event_links (kind, id);
    CREATE INDEX IF NOT EXISTS franchise_sales_franchise ON franchise_sales (franchise);
    CREATE INDEX IF NOT EXISTS offers_film ON offers (film);
    CREATE INDEX IF NOT EXISTS film_sales_film ON film_sales (film);
    CREATE INDEX IF NOT EXISTS releases_film ON releases (film);
    CREATE INDEX IF NOT EXISTS release_cast_person ON release_cast (person)`);
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fits = (t: Type, v: unknown): boolean =>
  t === 'n' ? finite(v) : t === 's' ? typeof v === 'string' : t === 'b' ? typeof v === 'boolean'
    : Array.isArray(v) && v.every((row) => Array.isArray(row) && row.length <= CAST_COLS.length && row.every(finite));

interface Split {
  /** One value per column of the table; null means the event has no such value there. */
  readonly row: (number | string | null)[];
  /** What stays in `events.data`. */
  readonly rest: Record<string, EventValue>;
  readonly cast: readonly (readonly number[])[];
}

/**
 * Parts an event's data into columns and leftovers. Null: the event stays whole in `data`, because
 * loading could not rebuild it exactly (keys out of order, or no film to read a fixed value from).
 */
function split(d: Detail, data: Data, w: World): Split | null {
  const keys = Object.keys(data);
  const known = d.keys.map(([k]) => k);
  const order = [...known.filter((k) => k in data), ...keys.filter((k) => !known.includes(k))];
  if (order.join() !== keys.join()) return null;
  const film = Number(data.film);
  const fixed = [...d.keys.filter(([, t]) => t === 'film').map(([k]) => k), ...ONCE_FROM_FILM.filter((k) => d.keys.some(([n]) => n === k))];
  if (fixed.length && !(Number.isInteger(data.film) && film >= 0 && film < w.films.count && fixed.every((k) => k in data))) return null;
  const rest: Record<string, EventValue> = {};
  const values = new Map<string, number | string>();
  let cast: readonly (readonly number[])[] = [];
  for (const k of keys) {
    const v = data[k]!;
    const type = d.keys.find(([n]) => n === k)?.[1];
    if (type === 'film') {
      if (v !== w.films.get(k as (typeof FROM_FILM)[number], film)) rest[k] = v;
    } else if (type && fits(type, v)) {
      if (type === 'cast') cast = v as unknown as number[][];
      values.set(k, type === 'cast' ? cast.length : type === 'b' ? Number(v) : v as number | string);
    } else rest[k] = v;
  }
  return { row: columns(d).map((k) => values.get(k) ?? null), rest, cast };
}

/** A sale's buyer is a person only when it is the player, who is then the event's actor. */
const buyerKind = (e: WorldEvent): 'person' | 'studio' => (e.actors.includes(Number(e.data.buyer)) ? 'person' : 'studio');

/** Writes the events the file does not hold yet (all of them after the world went back in time). */
export function writeEvents(db: Db, w: World, base: World | null): number {
  const size = base?.log.size ?? 0;
  // The log is append-only: if the last event already saved is still the same record, all before it are too.
  const appends = base !== null && size <= w.log.size && (size === 0 || w.log.get(size - 1) === base.log.get(size - 1));
  const from = appends ? size : 0;
  if (!appends && base) for (const table of EVENT_TABLES) db.exec(`DELETE FROM ${table}`);
  const insert = (table: string, cols: readonly string[]) => db.prepare(`INSERT INTO ${table} (${cols.map(q).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`);
  const put = insert('events', ['id', 'v', 't', 'year', 'kind', 'actors', 'data', 'causes']);
  const who = db.prepare('INSERT OR IGNORE INTO event_actors (person, event) VALUES (?, ?)');
  const link = insert('event_links', ['event', 'kind', 'id', 'role']);
  const typed = new Map(ALL.map((d) => [d, insert(d.table, ['event', ...columns(d), ...(d === SALE ? ['buyer_kind'] : [])])]));
  const part = insert('release_cast', ['event', 'pos', ...CAST_COLS]);
  const linked = (e: WorldEvent, kind: string, id: EventValue | undefined, role: string) => {
    if (Number.isInteger(id) && (id as number) >= 0) link.run(e.id, kind, id as number, role);
  };
  let n = 0;
  for (const e of w.log.since(from)) {
    const detail = DETAILS[e.kind];
    const parts = detail ? split(detail, e.data, w) : null;
    put.run(e.id, e.v, e.t, yearOf(e.t), e.kind, JSON.stringify(e.actors), JSON.stringify(parts ? parts.rest : e.data), JSON.stringify(e.causes));
    for (const p of e.actors) who.run(p, e.id);
    if (parts) {
      typed.get(detail!)!.run(e.id, ...parts.row, ...(detail === SALE ? [e.data.buyer === undefined ? null : buyerKind(e)] : []));
      parts.cast.forEach((c, pos) => part.run(e.id, pos, ...CAST_COLS.map((_, k) => c[k] ?? null)));
    }
    for (const name of ['studio', 'film', 'franchise'] as const) linked(e, name, e.data[name], name);
    if (e.kind === 'franchise_started') linked(e, 'franchise', e.data.parent, 'parent');
    if (detail === SALE) {
      if (buyerKind(e) === 'studio') linked(e, 'studio', e.data.buyer, 'buyer');
      linked(e, 'studio', e.data.seller, 'seller');
    }
    if (detail === FILM_SALE) {
      linked(e, 'studio', e.data.buyer, 'buyer');
      linked(e, 'studio', e.data.seller, 'seller');
    }
    n++;
  }
  return n;
}

/** The detail rows of one table, by event id, with the film values that stayed on the film row. */
function detailRows(db: Db, d: Detail): Map<number, Record<string, unknown>> {
  // A database from before a detail table existed has none of its events either.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(d.table)) return new Map();
  const fixed = d.keys.filter(([, t]) => t === 'film').map(([k]) => k);
  const sql = fixed.length
    ? `SELECT d.*, ${fixed.map((k) => `f.${q(k)} AS ${q(`film_${k}`)}`).join(', ')} FROM ${d.table} d LEFT JOIN films f ON f.id = d.film`
    : `SELECT * FROM ${d.table} d`;
  return new Map(db.prepare(sql).all().map((r) => [Number(r.event), r as Record<string, unknown>]));
}

function castRows(db: Db): Map<number, number[][]> {
  const out = new Map<number, number[][]>();
  for (const r of db.prepare('SELECT * FROM release_cast ORDER BY event, pos').all()) {
    const entry: number[] = [];
    // A column an older database never had reads as undefined: the entry simply ends there, as at a null.
    for (const c of CAST_COLS) { if (r[c] === null || r[c] === undefined) break; entry.push(Number(r[c])); }
    const id = Number(r.event);
    const list = out.get(id);
    if (list) list.push(entry); else out.set(id, [entry]);
  }
  return out;
}

function join(d: Detail, row: Record<string, unknown>, rest: Record<string, EventValue>, cast: number[][] | undefined): Data {
  const data: Record<string, EventValue> = {};
  for (const [k, type] of d.keys) {
    // A column an older database never had reads as undefined, not null: the event simply
    // lacks that detail, it does not gain it as true (a boolean column) or undefined.
    if (type !== 'film' && row[k] !== null && row[k] !== undefined) data[k] = type === 'cast' ? cast ?? [] : type === 'b' ? row[k] !== 0 : row[k] as number | string;
    else if (k in rest) data[k] = rest[k]!;
    else if ((ONCE_FROM_FILM as readonly string[]).includes(k) && row[`film_${k}`] != null) data[k] = Number(row[`film_${k}`]);
    else if (type === 'film') {
      if (row[`film_${k}`] == null) throw new Error(`game database: event ${row.event} names film ${row.film}, which has no row`);
      data[k] = Number(row[`film_${k}`]);
    }
  }
  for (const k of Object.keys(rest)) if (!(k in data)) data[k] = rest[k]!;
  return data;
}

/** The whole log, one pass over each table. `typed` is false for a database from before the detail tables. */
export function readEvents(db: Db, typed: boolean): WorldEvent[] {
  const rows = typed ? new Map(ALL.map((d) => [d, detailRows(db, d)])) : null;
  const casts = typed ? castRows(db) : null;
  return db.prepare('SELECT * FROM events ORDER BY id').all().map((e) => {
    const id = Number(e.id);
    const kind = String(e.kind);
    const detail = DETAILS[kind];
    const row = detail ? rows?.get(detail)!.get(id) : undefined;
    const stored = JSON.parse(String(e.data)) as Record<string, EventValue>;
    return {
      v: Number(e.v), id, t: Number(e.t), kind, actors: JSON.parse(String(e.actors)),
      data: row ? join(detail!, row, stored, casts!.get(id)) : stored, causes: JSON.parse(String(e.causes)),
    };
  });
}

/** Readable views of the detail tables, with names. */
export function writeEventViews(db: Db): void {
  const name = (kind: string, col: string) => `(SELECT name FROM names WHERE kind = '${kind}' AND id = ${col})`;
  const series = (col: string) => `(SELECT ${name('film', 'fr.first')} FROM franchises fr WHERE fr.id = ${col})`;
  const views = ['franchise_sales_v', 'film_sales_v', 'offers_v', 'releases_v', 'release_cast_v', 'events_v'];
  db.exec(`${views.map((v) => `DROP VIEW IF EXISTS ${v}`).join('; ')};
    CREATE VIEW franchise_sales_v AS SELECT s.event, e.year,
      CASE e.kind WHEN 'franchise_sold' THEN 'sold' WHEN 'buyout_declined' THEN 'declined' ELSE 'refused' END AS outcome,
      s.franchise, ${series('s.franchise')} AS franchise_title, s.buyer, s.buyer_kind,
      CASE s.buyer_kind WHEN 'person' THEN ${name('person', 's.buyer')} ELSE ${name('studio', 's.buyer')} END AS buyer_name,
      s.seller, ${name('studio', 's.seller')} AS seller_name, s.price FROM franchise_sales s JOIN events e ON e.id = s.event;
    CREATE VIEW film_sales_v AS SELECT s.*, e.year, ${name('film', 's.film')} AS title,
      CASE WHEN s.seller < 0 THEN 'you' ELSE ${name('studio', 's.seller')} END AS seller_name, ${name('studio', 's.buyer')} AS buyer_name
      FROM film_sales s JOIN events e ON e.id = s.event;
    CREATE VIEW offers_v AS SELECT o.*, e.year, ${name('film', 'o.film')} AS title, f.genre, f.kind, ${name('studio', 'o.studio')} AS studio_name
      FROM offers o JOIN events e ON e.id = o.event JOIN films f ON f.id = o.film;
    CREATE VIEW releases_v AS SELECT r.*, e.year, ${name('film', 'r.film')} AS title, f.genre, f.kind, ${name('studio', 'r.studio')} AS studio_name
      FROM releases r JOIN events e ON e.id = r.event JOIN films f ON f.id = r.film;
    CREATE VIEW release_cast_v AS SELECT c.*, ${name('person', 'c.person')} AS name, r.film, ${name('film', 'r.film')} AS title
      FROM release_cast c JOIN releases r ON r.event = c.event;
    CREATE VIEW events_v AS SELECT e.id, e.year, e.kind, e.data,
      (SELECT group_concat(l.role || ': ' || CASE l.kind WHEN 'studio' THEN ${name('studio', 'l.id')} WHEN 'film' THEN ${name('film', 'l.id')} ELSE ${series('l.id')} END || ' (' || l.id || ')', '; ')
        FROM event_links l WHERE l.event = e.id) AS links FROM events e`);
}
