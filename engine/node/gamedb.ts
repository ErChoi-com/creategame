/**
 * design/open-calendar-redesign.md §12.2 — Node storage: one folder per game, holding `game.db`
 * (SQLite) and `snapshots/*.db`. It stores the same parts as a JSON save (`saveParts`), as real
 * rows and columns so they can be queried. The engine still runs in memory.
 *
 * Node only: it stays outside src/, which the web build compiles.
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS } from '../src/actor/ambition.ts';
import { GENRES, TYPES } from '../src/actor/persona.ts';
import { personName, studioName } from '../src/core/names.ts';
import type { WorldEvent } from '../src/core/events.ts';
import { toBase64, type ColumnKind, type Schema, type Table } from '../src/core/store.ts';
import { Game, type SaveFile } from '../src/game/index.ts';
import { SAVE_FORMAT, SAVE_VERSION, saveParts } from '../src/game/save.ts';
import { SLOTS } from '../src/contacts/edges.ts';
import { BILLING, FLAG, ROLE, STAGE, START_YEAR, titleOf, yearOf, type World } from '../src/game/world.ts';
import { STUDIO_KINDS } from '../src/studio/studios.ts';

// vite-node (tests, scripts) cannot resolve `import 'node:sqlite'`, so ask Node for the module.
const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
type Db = InstanceType<typeof DatabaseSync>;

export const DB_FILE = 'game.db';
/** Where game folders live: CALLBACK_GAMES_DIR, else `games/` at the repo root. */
export const gamesRoot = (): string => process.env.CALLBACK_GAMES_DIR || fileURLToPath(new URL('../../games', import.meta.url));

const ARRAYS = { f32: Float32Array, f64: Float64Array, i32: Int32Array, u8: Uint8Array, u16: Uint16Array, i16: Int16Array } as const;
const isFloat = (k: ColumnKind) => k === 'f32' || k === 'f64';
const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

export interface Written {
  /** Rows written per table (inserted or updated). */
  readonly tables: Record<string, number>;
  readonly events: number;
  readonly full: boolean;
}

function open(file: string, readOnly = false): Db {
  const db = new DatabaseSync(file, { readOnly });
  // The default rollback journal leaves one file per database between saves. A query waits out a save.
  db.exec('PRAGMA busy_timeout=5000');
  if (!readOnly) db.exec('PRAGMA journal_mode=DELETE');
  return db;
}

function readMeta(db: Db, key: string): unknown {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? JSON.parse(String(row.value)) : undefined;
}

/** Writes the rows of one table that differ from `prev` (all of them without it). Returns their ids. */
function writeTable(db: Db, name: string, table: Table<Schema>, prev: Table<Schema> | null): number[] {
  const cols = Object.keys(table.schema);
  if (!prev) {
    db.exec(`DROP TABLE IF EXISTS ${q(name)}`);
    db.exec(`CREATE TABLE ${q(name)} (id INTEGER PRIMARY KEY, ${cols.map((c) => `${q(c)} ${isFloat(table.schema[c]!) ? 'REAL' : 'INTEGER'}`).join(', ')})`);
    db.prepare('DELETE FROM columns WHERE tbl = ?').run(name);
    const add = db.prepare('INSERT INTO columns (tbl, name, kind, pos) VALUES (?, ?, ?, ?)');
    cols.forEach((c, i) => add.run(name, c, table.schema[c]!, i));
  }
  // An unchanged column is the very same array in both tables (core/store.ts clones only on write).
  const dirty = prev ? cols.filter((c) => prev.col(c) !== table.col(c)) : cols;
  const before = prev?.count ?? 0;
  if (prev && table.count < before) db.prepare(`DELETE FROM ${q(name)} WHERE id >= ?`).run(table.count);
  if (prev && dirty.length === 0 && table.count <= before) return [];
  const arrays = cols.map((c) => table.col(c));
  const pairs = dirty.map((c) => [table.col(c), prev?.col(c)] as const);
  const put = db.prepare(`INSERT OR REPLACE INTO ${q(name)} (id, ${cols.map(q).join(', ')}) VALUES (?${', ?'.repeat(cols.length)})`);
  const written: number[] = [];
  for (let i = 0; i < table.count; i++) {
    if (i < before && !pairs.some(([now, old]) => !Object.is(now[i], old![i]))) continue;
    put.run(i, ...arrays.map((a) => a[i]!));
    written.push(i);
  }
  return written;
}

function writeEvents(db: Db, w: World, base: World | null): number {
  const size = base?.log.size ?? 0;
  // The log is append-only: if the last event already saved is still the same record, all before it are too.
  const appends = base !== null && size <= w.log.size && (size === 0 || w.log.get(size - 1) === base.log.get(size - 1));
  const from = appends ? size : 0;
  if (!appends && base) db.exec('DELETE FROM events; DELETE FROM event_actors');
  const put = db.prepare('INSERT INTO events (id, v, t, year, kind, actors, data, causes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const who = db.prepare('INSERT OR IGNORE INTO event_actors (person, event) VALUES (?, ?)');
  let n = 0;
  for (const e of w.log.since(from)) {
    put.run(e.id, e.v, e.t, yearOf(e.t), e.kind, JSON.stringify(e.actors), JSON.stringify(e.data), JSON.stringify(e.causes));
    for (const p of e.actors) who.run(p, e.id);
    n++;
  }
  return n;
}

function writeCodes(db: Db): void {
  const put = db.prepare('INSERT INTO codes (kind, code, label) VALUES (?, ?, ?)');
  const lists: Record<string, readonly string[]> = {
    genre: GENRES, film_kind: KINDS, part_type: TYPES, billing: BILLING, studio_kind: STUDIO_KINDS.map((k) => k.name),
  };
  for (const [kind, list] of Object.entries(lists)) list.forEach((label, code) => put.run(kind, code, label));
  for (const [label, code] of Object.entries(STAGE)) put.run('stage', code, label);
}

/** Readable views for queries, built from the engine's own constants so no query repeats them. */
function writeViews(db: Db): void {
  const year = (col: string) => `(${START_YEAR} + ${col} / 4)`; // yearOf
  const label = (kind: string, col: string) => `(SELECT label FROM codes WHERE kind = '${kind}' AND code = ${col})`;
  const who = (kind: string, col: string) => `(SELECT name FROM names WHERE kind = '${kind}' AND id = ${col})`;
  const now = `${year("CAST((SELECT value FROM meta WHERE key = 'snapshot.q') AS INTEGER)")}`;
  const roles = Object.entries(ROLE).map(([name, bit]) => `CASE WHEN p.role & ${bit} THEN '${name} ' ELSE '' END`).join(' || ');
  db.exec(`DROP VIEW IF EXISTS people_v; DROP VIEW IF EXISTS films_v; DROP VIEW IF EXISTS contacts; DROP VIEW IF EXISTS cast_v; DROP VIEW IF EXISTS player;
    CREATE VIEW people_v AS SELECT p.id, ${who('person', 'p.id')} AS name, ${now} - p.born AS age,
      (p.flags & ${FLAG.alive}) != 0 AS alive, (p.flags & ${FLAG.retired}) != 0 AS retired, trim(${roles}) AS roles, p.* FROM people p;
    CREATE VIEW films_v AS SELECT f.id, ${who('film', 'f.id')} AS title, ${who('studio', 'f.studio')} AS studio_name,
      CASE WHEN f.stage = ${STAGE.released} THEN ${year('f.release')} END AS year, ${label('genre', 'f.genre')} AS genre_name,
      ${label('film_kind', 'f.kind')} AS kind_name, ${label('stage', 'f.stage')} AS stage_name, ${who('person', 'f.director')} AS director_name, f.* FROM films f;
    CREATE VIEW contacts AS SELECT e.id / ${SLOTS} AS person, e.other, ${who('person', 'e.other')} AS other_name,
      e.aff, e.shared, e.last, e.owed, e.clash FROM edges e WHERE e.other >= 0;
    CREATE VIEW cast_v AS SELECT c.film, ${who('film', 'c.film')} AS title, c.person, ${who('person', 'c.person')} AS name,
      ${label('billing', 'c.billing')} AS billing_name, ${label('part_type', 'c.type')} AS part_type, c.perf, c.notices, c.fee FROM "cast" c;
    CREATE VIEW player AS SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.name') AS name FROM meta WHERE key = 'snapshot.player'`);
}

/** One database file and what this process last wrote to it, so the next save writes only the difference. */
export class GameStore {
  private base: World | null = null;
  /** The world the file already holds: just saved, or just loaded. */
  private clean: World | null = null;
  private generation = 0;

  constructor(readonly file: string) {}

  /** All or nothing: a failed save leaves the previous one in place. */
  save(w: World): Written {
    // Nothing moved, so nothing to open. Another process's write is caught at the next real change.
    if (w === this.clean) return { tables: {}, events: 0, full: false };
    const db = open(this.file);
    try {
      db.exec('BEGIN IMMEDIATE');
      db.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE IF NOT EXISTS columns (tbl TEXT, name TEXT, kind TEXT, pos INTEGER, PRIMARY KEY (tbl, name))`);
      const stored = Number(readMeta(db, 'generation') ?? 0);
      // Someone else wrote since we did (or this is our first write): the difference is unknown, so write it all.
      const base = stored === this.generation ? this.base : null;
      if (!base) {
        db.exec('DROP TABLE IF EXISTS events; DROP TABLE IF EXISTS event_actors; DROP TABLE IF EXISTS names; DROP TABLE IF EXISTS codes; DELETE FROM meta; DELETE FROM columns');
        db.exec(`CREATE TABLE events (id INTEGER PRIMARY KEY, v INTEGER, t INTEGER, year INTEGER, kind TEXT, actors TEXT, data TEXT, causes TEXT);
          CREATE TABLE event_actors (person INTEGER, event INTEGER, PRIMARY KEY (person, event)) WITHOUT ROWID;
          CREATE TABLE names (kind TEXT, id INTEGER, name TEXT, PRIMARY KEY (kind, id)) WITHOUT ROWID;
          CREATE TABLE codes (kind TEXT, code INTEGER, label TEXT, PRIMARY KEY (kind, code)) WITHOUT ROWID`);
        writeCodes(db);
      }

      const now = saveParts(w);
      const old = base ? saveParts(base) : null;
      const counts: Record<string, number> = {};
      const changed: Record<string, number[]> = {};
      const was = old?.tables as unknown as Record<string, Table<Schema>> | undefined;
      for (const [name, table] of Object.entries(now.tables as unknown as Record<string, Table<Schema>>)) {
        changed[name] = writeTable(db, name, table, was?.[name] ?? null);
        counts[name] = changed[name]!.length;
      }
      const events = writeEvents(db, w, base);
      for (const [kind, count] of [['person', w.people.count], ['studio', w.studios.count], ['film', w.films.count]] as const) {
        db.prepare('DELETE FROM names WHERE kind = ? AND id >= ?').run(kind, count);
      }

      const name = db.prepare('INSERT OR REPLACE INTO names (kind, id, name) VALUES (?, ?, ?)');
      // Names never change once made; a title can (it depends on the film's honours and franchise).
      for (const i of changed.people!) if (!base || i >= base.people.count) name.run('person', i, i === w.player.id ? w.player.name : personName(w.seed, i));
      for (const i of changed.studios!) if (!base || i >= base.studios.count) name.run('studio', i, studioName(w.seed, i));
      for (const i of changed.films!) name.run('film', i, titleOf(w, i));

      const meta = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');
      db.exec("DELETE FROM meta WHERE key LIKE 'snapshot.%'");
      for (const [key, value] of Object.entries(now.meta)) if (value !== undefined) meta.run(`snapshot.${key}`, JSON.stringify(value));
      for (const [key, value] of Object.entries({ format: SAVE_FORMAT, v: SAVE_VERSION, seed: w.seed, generation: stored + 1 })) meta.run(key, JSON.stringify(value));

      db.exec(`CREATE INDEX IF NOT EXISTS events_kind ON events (kind);
        CREATE INDEX IF NOT EXISTS event_actors_event ON event_actors (event);
        CREATE INDEX IF NOT EXISTS cast_person ON "cast" (person);
        CREATE INDEX IF NOT EXISTS cast_film ON "cast" (film);
        CREATE INDEX IF NOT EXISTS films_director ON films (director)`);
      if (!base) writeViews(db);
      db.exec('COMMIT');
      // Only now: after a failed save the old base still matches what is on disk.
      this.base = this.clean = w;
      this.generation = stored + 1;
      return { tables: counts, events, full: !base };
    } finally {
      db.close(); // rolls back an uncommitted transaction
    }
  }

  /** The game in this file. The first save after a load writes everything. */
  load(): Game {
    const save = readSave(this.file);
    const db = open(this.file, true);
    try { this.generation = Number(readMeta(db, 'generation') ?? 0); } finally { db.close(); }
    this.base = null;
    const g = Game.load(save);
    this.clean = g.state;
    return g;
  }
}

/**
 * Rebuilds the JSON save from the rows, with the columns and types the database was written with,
 * so `fromSave` handles an older layout exactly as it does for an old JSON save.
 */
export function readSave(file: string): SaveFile {
  if (!existsSync(file)) throw new Error(`no game database at ${file}`);
  const db = open(file, true);
  try {
    if (readMeta(db, 'format') !== SAVE_FORMAT) throw new Error(`${file} is not a Callback game database`);
    const snapshot: Record<string, unknown> = {};
    for (const row of db.prepare("SELECT key, value FROM meta WHERE key LIKE 'snapshot.%'").all()) snapshot[String(row.key).slice('snapshot.'.length)] = JSON.parse(String(row.value));
    const tables = new Map<string, { name: string; kind: ColumnKind }[]>();
    for (const c of db.prepare('SELECT tbl, name, kind FROM columns ORDER BY tbl, pos').all()) {
      const list = tables.get(String(c.tbl)) ?? [];
      list.push({ name: String(c.name), kind: String(c.kind) as ColumnKind });
      tables.set(String(c.tbl), list);
    }
    for (const [tbl, cols] of tables) {
      const rows = db.prepare(`SELECT * FROM ${q(tbl)} ORDER BY id`).all();
      rows.forEach((r, i) => { if (r.id !== i) throw new Error(`${file}: table ${tbl} is missing row ${i}`); });
      const encoded = cols.map(({ name, kind }) => {
        const a = new ARRAYS[kind](rows.length);
        // SQLite stores NaN as NULL, and nothing else here is ever NULL. (It also reads -0 back as 0.)
        for (let i = 0; i < rows.length; i++) { const v = rows[i]![name]; a[i] = v === null ? NaN : Number(v); }
        return [name, toBase64(new Uint8Array(a.buffer))] as const;
      });
      snapshot[tbl] = { count: rows.length, cols: Object.fromEntries(encoded) };
    }
    const log: WorldEvent[] = db.prepare('SELECT * FROM events ORDER BY id').all().map((e) => ({
      v: Number(e.v), id: Number(e.id), t: Number(e.t), kind: String(e.kind),
      actors: JSON.parse(String(e.actors)), data: JSON.parse(String(e.data)), causes: JSON.parse(String(e.causes)),
    }));
    return { format: SAVE_FORMAT, v: Number(readMeta(db, 'v')), seed: Number(readMeta(db, 'seed')), snapshot, log };
  } finally {
    db.close();
  }
}

/** The folder a path means: a folder name under `root`, a game folder, or its game.db. Null: none of these. */
export function findGameFolder(root: string, path: string): string | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.db')) {
    if (!lower.endsWith(DB_FILE)) throw new Error(`open a game folder or its ${DB_FILE}; restore a snapshot with debug_snapshot`);
    return resolve(dirname(path));
  }
  for (const dir of [join(root, path), path]) if (existsSync(join(dir, DB_FILE))) return resolve(dir);
  return null;
}

/** Every saved game under `root`, with just enough to pick one. A folder that cannot be read says why. */
export function listGameFolders(root: string): { folder: string; name?: string; year?: number; error?: string }[] {
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((d) => existsSync(join(root, d, DB_FILE))).map((d) => {
    const folder = resolve(root, d);
    try {
      const db = open(join(folder, DB_FILE), true);
      try {
        return { folder, name: (readMeta(db, 'snapshot.player') as { name: string }).name, year: yearOf(Number(readMeta(db, 'snapshot.q'))) };
      } finally {
        db.close();
      }
    } catch (e) {
      return { folder, error: (e as Error).message };
    }
  });
}

/** Runs one statement against a game without being able to change it. */
export function queryGame(dir: string, sql: string, params: Record<string, number | string> = {}): Record<string, number | string | null>[] {
  const file = join(dir, DB_FILE);
  if (!existsSync(file)) throw new Error(`no game database at ${file}`);
  const db = open(file, true);
  try {
    const statement = db.prepare(sql);
    return Object.keys(params).length ? statement.all(params) : statement.all();
  } finally {
    db.close();
  }
}

/** A new folder for one game. Its name is the game's lasting id: ids like g1 restart with the server. */
export function createGameDir(root: string, playerName: string, seed: number, date = new Date().toISOString().slice(0, 10)): string {
  const slug = playerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'player';
  mkdirSync(root, { recursive: true });
  const stem = `${date}-${slug}-${seed}`;
  let dir = join(root, stem);
  for (let n = 2; existsSync(dir); n++) dir = join(root, `${stem}-${n}`);
  mkdirSync(dir);
  return dir;
}

/** Snapshot names become file names. Anything outside a-z, 0-9, - and _ is written as ~code, so no
 *  name can leave the folder, and "A" and "a" stay apart on a disk that ignores case. */
const encodeName = (name: string) => name.replace(/[^a-z0-9_-]/g, (c) => `~${c.charCodeAt(0).toString(16)}~`);
const decodeName = (file: string) => file.replace(/~([0-9a-f]+)~/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

/** The debugger's snapshots, kept as one database each under `<game folder>/snapshots`. */
export class SnapshotFolder {
  constructor(readonly dir: string) {}

  private file(name: string): string {
    const stem = encodeName(name);
    if (!stem || stem.length > 100) throw new Error(`snapshot name must be 1 to 100 characters once encoded: ${JSON.stringify(name)}`);
    return join(this.dir, `${stem}.db`);
  }

  save(name: string, w: World): void {
    const file = this.file(name);
    mkdirSync(this.dir, { recursive: true });
    // Written aside and moved into place, so a failed write keeps the older snapshot of this name.
    const tmp = `${file}.tmp`;
    rmSync(tmp, { force: true });
    rmSync(`${tmp}-journal`, { force: true }); // a crashed write must not replay into the new file
    new GameStore(tmp).save(w);
    renameSync(tmp, file);
  }

  read(name: string): SaveFile | undefined {
    const file = this.file(name);
    return existsSync(file) ? readSave(file) : undefined;
  }

  /** What a snapshot list shows, read without loading the snapshot. */
  info(name: string): { q: number; seed: number; events: number } {
    const db = open(this.file(name), true);
    try {
      return { q: Number(readMeta(db, 'snapshot.q')), seed: Number(readMeta(db, 'seed')), events: Number(db.prepare('SELECT count(*) AS n FROM events').get()!.n) };
    } finally {
      db.close();
    }
  }

  names(): string[] {
    return existsSync(this.dir) ? readdirSync(this.dir).filter((f) => f.endsWith('.db')).map((f) => decodeName(f.slice(0, -3))) : [];
  }
}
