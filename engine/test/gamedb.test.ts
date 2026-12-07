/**
 * design/open-calendar-redesign.md §12.2 — the per-game database: an exact round trip, saves that
 * write only what changed, and a failed or foreign write that cannot corrupt it.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createGameDir, GameStore, queryGame, readSave, SnapshotFolder } from '../node/gamedb.ts';
import { Table } from '../src/core/store.ts';
import { Game } from '../src/game/index.ts';

const sql = process.getBuiltinModule('node:sqlite');

function inTemp(f: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'callback-db-'));
  try { f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const fresh = (seed = 7) => Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small' });
/** Moves on until the world has really changed `n` times, answering whatever waits. */
function play(g: Game, n: number): void {
  for (let i = 0; i < n; i++) {
    for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    g.advance();
  }
}
const same = (a: unknown, b: unknown) => expect(JSON.stringify(a)).toBe(JSON.stringify(b));
/** The save with its keys in one order, as meta rows come back in their own. */
const canon = (g: Game) => { const s = g.save(); return { ...s, snapshot: Object.fromEntries(Object.entries(s.snapshot).sort(([a], [b]) => a.localeCompare(b))) }; };

describe('game database', () => {
  it('loads back exactly what was saved, after a full and several partial writes', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    const store = new GameStore(file);
    const g = fresh();
    expect(store.save(g.state).full).toBe(true);
    for (let i = 0; i < 6; i++) {
      play(g, 1);
      expect(store.save(g.state).full).toBe(false);
      same(canon(new GameStore(file).load()), canon(g));
    }
  }), 120000);

  it('writes nothing when nothing changed, and only changed rows after a move', () => inTemp((dir) => {
    const store = new GameStore(join(dir, 'game.db'));
    const g = fresh();
    store.save(g.state);
    const generation = () => {
      const db = new sql.DatabaseSync(store.file, { readOnly: true });
      try { return db.prepare("SELECT value FROM meta WHERE key = 'generation'").get()!.value; } finally { db.close(); }
    };
    const first = generation();
    const none = store.save(g.state);
    expect(generation()).toBe(first);
    expect(Object.values(none.tables).reduce((a, b) => a + b, 0) + none.events).toBe(0);
    g.debugger.patchEntity('people', 3, { drive: 12 });
    const move = store.save(g.state);
    expect(move.tables.people).toBe(1);
    expect(move.tables.edges).toBe(0);
  }), 60000);

  it('keeps NaN in a float column', () => inTemp((dir) => {
    const g = fresh();
    const d = g.state.studios.draft();
    d.set('cash', 0, NaN);
    const file = join(dir, 'game.db');
    new GameStore(file).save({ ...g.state, studios: d.seal() });
    const back = Table.restore(g.state.studios.schema, readSave(file).snapshot.studios as never);
    expect(back.get('cash', 0)).toBeNaN();
  }), 60000);

  it('a save that fails partway leaves the last one whole', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    const store = new GameStore(file);
    const g = fresh();
    store.save(g.state);
    const kept = readSave(file);
    play(g, 2);
    // `targets` is written after the tables and the log; a BigInt cannot be turned into JSON.
    expect(() => store.save({ ...g.state, targets: 1n as never })).toThrow();
    same(readSave(file), kept);
    store.save(g.state);
    same(canon(new GameStore(file).load()), canon(g));
  }), 60000);

  it('writes everything again if another writer changed the file', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    const mine = new GameStore(file);
    const g = fresh();
    mine.save(g.state);
    const other = new GameStore(file);
    const theirs = other.load();
    play(theirs, 3);
    other.save(theirs.state);
    g.debugger.patchEntity('people', 3, { drive: 12 });
    expect(mine.save(g.state).full).toBe(true);
    same(canon(new GameStore(file).load()), canon(g));
  }), 60000);

  it('shrinks the tables and the log when the world goes back in time', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    const store = new GameStore(file);
    const snaps = new SnapshotFolder(join(dir, 'snapshots'));
    const g = fresh();
    snaps.save('Before/..', g.state);
    const early = canon(g);
    store.save(g.state);
    play(g, 6);
    store.save(g.state);
    expect(g.save().log.length).toBeGreaterThan(early.log.length);
    expect(snaps.names()).toEqual(['Before/..']);
    g.adopt(Game.load(new SnapshotFolder(join(dir, 'snapshots')).read('Before/..')!).state);
    store.save(g.state);
    same(canon(new GameStore(file).load()), early);
  }), 120000);

  it('loads a database that lacks a newer column, as an old save does', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    new GameStore(file).save(fresh().state);
    const db = new sql.DatabaseSync(file);
    db.exec("DELETE FROM columns WHERE tbl = 'films' AND name = 'writer'");
    db.close();
    const g = new GameStore(file).load();
    expect(g.state.films.get('writer', 0)).toBe(-1);
  }), 60000);

  // Bug guarded: a live game saved before series had a memory must load, play on, and save into the same file.
  it('saves into a database written before a series column existed', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    new GameStore(file).save(fresh().state);
    const db = new sql.DatabaseSync(file);
    db.exec("DELETE FROM columns WHERE tbl = 'franchises' AND name = 'affection'");
    db.exec('ALTER TABLE franchises DROP COLUMN affection');
    db.close();
    const store = new GameStore(file);
    const g = store.load();
    expect(g.state.franchises.get('affection', 0)).toBe(0);
    play(g, 4);
    store.save(g.state);
    same(canon(new GameStore(file).load()), canon(g));
  }), 120000);

  // Bug guarded: an old save has no record of how studios' sizes moved; it must start at each kind's sizes, never near $0.
  it('loads a database from before studio sizes could move', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    new GameStore(file).save(fresh().state);
    const db = new sql.DatabaseSync(file);
    db.exec("DELETE FROM columns WHERE tbl = 'studios' AND name = 'sizeShift'");
    db.exec('ALTER TABLE studios DROP COLUMN sizeShift');
    db.close();
    const store = new GameStore(file);
    const g = store.load();
    expect(g.state.studios.get('sizeShift', 0)).toBe(0);
    play(g, 4);
    store.save(g.state);
    same(canon(new GameStore(file).load()), canon(g));
  }), 120000);

  it('answers every bundled query without being able to change the game', () => inTemp((dir) => {
    const g = fresh();
    play(g, 4);
    new GameStore(join(dir, 'game.db')).save(g.state);
    const files = readdirSync('queries').filter((f) => f.endsWith('.sql'));
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const f of files) expect(() => queryGame(dir, readFileSync(`queries/${f}`, 'utf-8')), f).not.toThrow();
    expect(queryGame(dir, readFileSync('queries/top_people.sql', 'utf-8')).length).toBeGreaterThan(0);
    expect(queryGame(dir, 'SELECT name FROM player')[0]!.name).toBe(g.status().name);
    expect(() => queryGame(dir, 'DELETE FROM people')).toThrow();
  }), 120000);

  it('gives each game its own folder, even with the same name and seed', () => inTemp((dir) => {
    const a = createGameDir(dir, 'Ana  O’Neil', 5, '2026-01-01');
    const b = createGameDir(dir, 'Ana  O’Neil', 5, '2026-01-01');
    expect(a).toContain('2026-01-01-ana-o-neil-5');
    expect(b).toBe(`${a}-2`);
  }));
});
