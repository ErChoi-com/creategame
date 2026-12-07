/**
 * design/open-calendar-redesign.md §12.2 — the event tables: details sit in columns, links make studios, films
 * and franchises findable, a loaded log is exactly the saved one, and an older database converts.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { GameStore, queryGame, readSave } from '../node/gamedb.ts';
import { handle } from '../mcp/play/server.ts';
import { Game } from '../src/game/index.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { PLAYER, transferFranchise } from '../src/game/franchise_sale.ts';
import type { Rng } from '../src/core/rng.ts';
import { yearOf, type World } from '../src/game/world.ts';

const sql = process.getBuiltinModule('node:sqlite');

function inTemp(f: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'callback-events-'));
  try { f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const g = Game.create({ seed: 3, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 12 });
const text = (w: World) => JSON.stringify(w.log.toArray());
const stored = (file: string) => JSON.stringify(readSave(file).log);

describe('event tables', () => {
  // Every detail of a sale, an offer or a release has a column: leftovers in data would be a second copy.
  it('keeps typed details out of data and loads the log exactly', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    new GameStore(file).save(g.state);
    expect(stored(file)).toBe(text(g.state));
    expect(queryGame(dir, "SELECT id FROM events WHERE kind IN ('released','franchise_sold','buyout_declined','buyout_refused','offer') AND data <> '{}'")).toEqual([]);
    const count = (table: string) => Number(queryGame(dir, `SELECT count(*) AS n FROM ${table}`)[0]!.n);
    expect(count('releases')).toBeGreaterThan(0);
    expect(count('release_cast')).toBeGreaterThan(count('releases'));
    expect(count('franchise_sales')).toBeGreaterThan(0);
  }), 120000);

  // The shapes that could come back changed: absent against false, a short cast entry, a value no column can
  // hold, an unknown key, keys out of order, a fixed film value that differs, and an older bid with no bidder.
  it('gives back awkward events exactly', () => inTemp((dir) => {
    const d = new WorldDraft(g.state);
    const data = g.state.log.toArray().find((e) => e.kind === 'released')!.data;
    const cast = (data.cast as number[][]).map((c) => c.slice(0, 8));
    d.emit('released', [1], { ...data, cast }, []);
    d.emit('released', [1], { ...data, cast: [], selfFinanced: false }, []);
    d.emit('released', [1], { ...data, gross: null, extra: [1, null, 'a'] }, []);
    d.emit('released', [1], { ...data, genre: 99 }, []);
    d.emit('buyout_declined', [], { franchise: 0, price: 2.5 }, []);
    d.emit('buyout_refused', [], { price: 2, franchise: 0 }, []);
    d.emit('offer', [1], { row: 1, film: 0 }, []);
    const w = d.seal();
    const file = join(dir, 'game.db');
    new GameStore(file).save(w);
    expect(stored(file)).toBe(text(w));
  }), 120000);

  // The player's person id can equal a studio id, so a link must say which kind the buyer is. Turned-down
  // bids used to leave the bidder out.
  it('records who bid, and never links the player as a studio', () => inTemp((dir) => {
    const year = yearOf(g.state.q);
    const holder = g.state.franchises.get('studio', 0);
    const rival = (holder + 1) % g.state.studios.count;
    const d = new WorldDraft(g.state);
    const pid = g.state.player.id;
    d.studios.set('cash', rival, 1e9);
    d.people.set('cash', pid, 1e9);
    // A studio's turned-down bid is logged only near you (§12.2): you lead the series here.
    d.franchises.set('lead', 0, pid);
    const refuses = { chance: () => true } as unknown as Rng;
    const accepts = { chance: () => false } as unknown as Rng;
    const first = transferFranchise(d, 0, rival, year, refuses, { playerId: pid, cause: -1, seed: g.state.seed });
    expect(['declined', 'refused']).toContain(first);
    expect(transferFranchise(d, 0, PLAYER, year, refuses, { playerId: pid, cause: -1 })).toBe('refused');
    expect(transferFranchise(d, 0, PLAYER, year, accepts, { playerId: pid, cause: -1 })).toBe('sold');
    const w = d.seal();
    const added = w.log.toArray(g.state.log.size);
    expect(added.map((e) => e.data.buyer)).toEqual([rival, pid, pid]);
    const file = join(dir, 'game.db');
    new GameStore(file).save(w);
    expect(stored(file)).toBe(text(w));
    const from = { from: g.state.log.size };
    const rows = queryGame(dir, 'SELECT buyer_kind, buyer_name FROM franchise_sales_v WHERE event >= :from ORDER BY event', from);
    expect(rows.map((r) => r.buyer_kind)).toEqual(['studio', 'person', 'person']);
    expect(rows[2]!.buyer_name).toBe(w.player.name);
    expect(queryGame(dir, "SELECT event FROM event_links WHERE role = 'buyer' AND event >= :from", from).map((r) => r.event)).toEqual([added[0]!.id]);
    const last = Game.load(readSave(file)).franchiseSales(0).at(-1)!;
    expect(last).toMatchObject({ outcome: 'sold', buyer: w.player.name });
    expect(last.buyerStudioId).toBeUndefined();
  }), 120000);

  // Finding a sale took a raw script: no tool or query showed who sold a series to whom.
  it('answers who bought a franchise, from whom and for how much, without SQL', () => inTemp((dir) => {
    const sale = g.state.log.toArray().find((e) => e.kind === 'franchise_sold')!;
    const k = Number(sale.data.franchise);
    const sold = g.franchiseSales(k).filter((r) => r.outcome === 'sold');
    expect(sold[0]).toMatchObject({ buyerStudioId: sale.data.buyer, sellerStudioId: sale.data.seller });
    expect(sold[0]!.price).toBeCloseTo(Number(sale.data.price), 1);
    expect(g.find('franchise', { soldById: Number(sale.data.seller), id: k }, { show: ['lastBuyer', 'lastPrice'] }).rows[0]).toMatchObject({ lastBuyer: sold.at(-1)!.buyer });
    expect(() => g.franchiseSales(-1)).toThrow(/no such franchise/);
    const call = (name: string, args: object) => JSON.parse((handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) as { content: { text: string }[] }).content[0]!.text);
    const file = join(dir, 'save.json');
    writeFileSync(file, JSON.stringify(g.save()));
    const id = call('load_game', { path: file }).game_id;
    expect(call('history', { game_id: id, view: 'sales', franchise: k }).total).toBe(g.franchiseSales(k).length);
    call('close_game', { game_id: id });
  }), 120000);

  // An older database holds every detail as JSON and has none of the new tables.
  it('reads an older database exactly, and converts it on the next save', () => inTemp((dir) => {
    const file = join(dir, 'game.db');
    new GameStore(file).save(g.state);
    const db = new sql.DatabaseSync(file);
    const full = db.prepare('UPDATE events SET data = ? WHERE id = ?');
    db.exec('BEGIN');
    for (const e of g.state.log.since(0)) full.run(JSON.stringify(e.data), e.id);
    db.exec('COMMIT');
    for (const view of ['events_v', 'offers_v', 'releases_v', 'release_cast_v', 'franchise_sales_v']) db.exec(`DROP VIEW ${view}`);
    db.exec("DROP TABLE event_links; DROP TABLE franchise_sales; DROP TABLE offers; DROP TABLE releases; DROP TABLE release_cast; DELETE FROM meta WHERE key = 'layout'");
    db.close();
    expect(stored(file)).toBe(text(g.state));
    const store = new GameStore(file);
    const loaded = store.load();
    expect(store.save(loaded.state).full).toBe(true);
    expect(stored(file)).toBe(text(g.state));
    expect(Number(queryGame(dir, 'SELECT count(*) AS n FROM releases')[0]!.n)).toBeGreaterThan(0);
  }), 120000);

  // Going back in time must not leave the later events' rows behind.
  it('drops the detail rows of events the world no longer has', () => inTemp((dir) => {
    const store = new GameStore(join(dir, 'game.db'));
    const early = Game.create({ seed: 3, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 4 });
    store.save(g.state);
    store.save(early.state);
    for (const table of ['event_actors', 'event_links', 'franchise_sales', 'offers', 'releases', 'release_cast']) {
      expect(queryGame(dir, `SELECT count(*) AS n FROM ${table} WHERE event >= :size`, { size: early.state.log.size })[0]!.n, table).toBe(0);
    }
    expect(stored(store.file)).toBe(text(early.state));
  }), 120000);
});
