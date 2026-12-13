/**
 * design/open-calendar-redesign.md §4.4 — an MCP server for the TypeScript engine, so a person can
 * play Callback by talking to an assistant. It is a host like `web/`: it touches only the `Game`
 * facade, and everything it returns is the facade's own plain data.
 *
 * Transport: MCP's stdio transport, newline-delimited JSON-RPC 2.0, with no dependencies.
 * stdout carries protocol messages only; diagnostics go to stderr.
 *
 * Run: node --experimental-transform-types --no-warnings engine/mcp/server.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createGameDir, DB_FILE, findGameFolder, gamesRoot, GameStore, listGameFolders, SnapshotFolder } from '../../node/gamedb.ts';
import { Game, type SaveFile } from '../../src/game/index.ts';
import { quarterOf, yearOf } from '../../src/game/world.ts';
import { SEARCH_KINDS } from '../../src/game/search.ts';
import { SHOOT_STYLES, type ShootStyleKey } from '../../src/director/shoot_style.ts';
import { SOURCE_NAMES } from '../../src/genre/adaptation.ts';
import { createServer, isEntry, loadConfig, runStdio, type Tool } from '../core/server.ts';


export type { Tool };

const games = new Map<string, Game>();
let nextId = 1;

interface Folder { readonly dir: string; readonly store: GameStore; readonly snapshots: SnapshotFolder }

/** Where games are kept (§12.2). Null, the default for code that calls `handle()`, writes nothing. */
let gamesDir: string | null = null;
const folders = new WeakMap<Game, Folder>();
export function useGameFolders(root: string | null): void { gamesDir = root; }

const folderAt = (dir: string): Folder => ({ dir, store: new GameStore(join(dir, DB_FILE)), snapshots: new SnapshotFolder(join(dir, 'snapshots')) });
const folderReply = (g: Game) => (folders.has(g) ? { folder: folders.get(g)!.dir } : {});

/** Puts a game that has no folder yet into a new one. The save itself follows the tool call. */
function giveFolder(g: Game, seed: number): void {
  if (gamesDir !== null) folders.set(g, folderAt(createGameDir(gamesDir, g.status().name, seed)));
}

/** A game in a folder is known by the folder's name, so its id outlives a restart (playtest 2026-12-04). */
function register(g: Game): string {
  const dir = folders.get(g)?.dir;
  const id = dir ? basename(dir) : `g${nextId++}`;
  games.set(id, g);
  return id;
}

function loadGameFrom(path: string): Game {
  const dir = gamesDir === null ? null : findGameFolder(gamesDir, path);
  if (dir === null) {
    const g = Game.load(JSON.parse(readFileSync(path, 'utf-8')) as SaveFile);
    giveFolder(g, g.state.seed);
    return g;
  }
  // Two live copies of one folder would each overwrite the other's life.
  const open = [...games].find(([, g]) => folders.get(g)?.dir.toLowerCase() === dir.toLowerCase());
  if (open) throw new Error(`that folder is already open as ${open[0]}`);
  const folder = folderAt(dir);
  const g = folder.store.load();
  folders.set(g, folder);
  return g;
}

/** Writes what changed. A failed save is reported with the reply: the move itself already happened. */
function autosave(id: unknown, reply: unknown): unknown {
  const g = games.get(String(id));
  const folder = g && folders.get(g);
  if (!folder) return reply;
  try {
    folder.store.save(g.state);
    return reply;
  } catch (e) {
    return { ...(reply as object), save_error: `not saved to ${folder.dir}: ${(e as Error).message}` };
  }
}

function snapshotTool(g: Game, a: Record<string, any>) {
  const dbg = g.debugger;
  const disk = folders.get(g)?.snapshots;
  const inMemory = () => new Set(dbg.snapshotList().map((s) => String(s.name)));
  const fetch = (name: string) => {
    if (!disk || inMemory().has(name)) return;
    const saved = disk.read(name);
    if (saved) dbg.snapshotPut(name, saved);
  };
  switch (a.action) {
    case 'save': {
      if (!a.name) throw new Error('Snapshot name required to save');
      const reply = dbg.snapshotSave(String(a.name));
      disk?.save(String(a.name), g.state);
      return reply;
    }
    case 'restore':
      if (!a.name) throw new Error('Snapshot name required to restore');
      fetch(String(a.name));
      return dbg.snapshotRestore(String(a.name));
    case 'list': {
      const have = inMemory();
      const stored = (disk?.names() ?? []).filter((n) => !have.has(n)).map((name) => {
        const s = disk!.info(name);
        return { name, year: yearOf(s.q), quarter: `Q${quarterOf(s.q) + 1}`, seed: s.seed, logEventsCount: s.events };
      });
      return { snapshots: [...dbg.snapshotList(), ...stored] };
    }
    case 'diff':
      if (!a.name || !a.name_b) throw new Error('Both name and name_b required for diff');
      fetch(String(a.name));
      fetch(String(a.name_b));
      return dbg.snapshotDiff(String(a.name), String(a.name_b));
    default:
      throw new Error(`Unknown snapshot action: ${a.action}`);
  }
}

function game(id: unknown): Game {
  const g = games.get(String(id));
  if (!g) throw new Error(`no game ${JSON.stringify(id)}; active: ${[...games.keys()].join(', ') || 'none'}`);
  return g;
}

/**
 * How much a hub reply carries. The stdio server (an assistant is reading) defaults to `lean`; code that calls
 * `handle()` directly (tests, the balance and player scripts) keeps the old complete `full` shape unless it asks.
 *   full    - status, ledger, calendar, stance, inbox and every action, pretty-printed.
 *   compact - the same facts with empty values dropped and no indentation.
 *   lean    - only what the next decision needs: see leanHub().
 */
type View = 'full' | 'compact' | 'lean';
let defaultView: View = 'full';

function viewOf(a: Record<string, any>): View {
  if (a.full === true) return 'full';
  if (a.compact === true) return 'compact';
  return defaultView;
}

/** Everything a player needs to see between turns: the hub (ux/02), as plain data. */
function hub(g: Game, a: Record<string, any> = {}, opts: { actions?: boolean } = {}) {
  const view = viewOf(a);
  if (view === 'lean') return leanHub(g, a.detail === true, opts.actions === true, typeof a.category === 'string' && a.category ? a.category : null);
  if (view === 'compact') return compactHub(g);
  return { status: g.status(), ledger: g.ledger(), calendar: g.calendar(), stance: g.stance(), inbox: g.inbox(), actions: g.availableActions() };
}

/** Drops what is empty (null or an empty list), at any depth. In a compact reply a missing key means "none". */
function prune(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(prune);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) {
      if (val === null || val === undefined || (Array.isArray(val) && val.length === 0)) continue;
      out[k] = prune(val);
    }
    return out;
  }
  return v;
}

/** One person with their defaults left out: not owed, alive, no favours, no falling-outs and no shared films are implied. */
/** Reply budget for a list: a page stops before it would pass this many characters. */
const PAGE_BUDGET = 30000;

/** Cuts one page out of a list. Fills up to `limit` rows, stops early at the budget, and says where the next page starts (null on the last). */
function pageItems(rows: unknown[], a: Record<string, any>, fallbackLimit: number) {
  const offset = Math.max(0, Math.floor(Number(a.offset) || 0));
  const limit = Math.max(1, Math.min(Math.floor(Number(a.limit) || fallbackLimit), 200));
  const items: unknown[] = [];
  let size = 2; // the surrounding brackets
  let i = offset;
  for (; i < rows.length && items.length < limit; i++) {
    const cost = JSON.stringify(rows[i]).length + 1;
    if (items.length > 0 && size + cost > PAGE_BUDGET) break; // always return at least one row
    items.push(rows[i]);
    size += cost;
  }
  return { total: rows.length, offset, next_offset: i < rows.length ? i : null, items };
}

/** Films: filter by year or year range and by a text query, then project the fields for the chosen detail level, then page. */
function filmPage(all: any[], a: Record<string, any>) {
  const year = a.year == null ? null : Number(a.year);
  const from = a.from == null ? null : Number(a.from);
  const to = a.to == null ? null : Number(a.to);
  const q = typeof a.query === 'string' && a.query.trim() ? a.query.trim().toLowerCase() : null;
  const detail = a.detail === 'full' || a.detail === 'normal' ? a.detail : 'brief';
  const rows = all.filter((f) => (year === null || f.year === year)
    && (from === null || f.year >= from)
    && (to === null || f.year <= to)
    && (a.role == null || (a.role === 'acting' ? f.roles.acting.length > 0 : f.roles[String(a.role)] === true))
    && (q === null || JSON.stringify([f.title, f.part, f.genre, f.kind, f.director, f.costars]).toLowerCase().includes(q)));
  const project = (f: any) => {
    if (detail === 'full') return f;
    const brief = { film: f.film, title: f.title, year: f.year, part: f.part, roles: f.roles, genre: f.genre, boxOffice: f.boxOffice, awards: f.awards };
    return detail === 'brief' ? brief : { ...brief, kind: f.kind, director: f.director, reviews: f.reviews, audience: f.audience, costars: f.costars, whatItDid: f.whatItDid };
  };
  return pageItems(rows.map(project), a, 20);
}

function lean(person: { owesYou: boolean; alive: boolean; favours: number; fallings: number; films: readonly unknown[] }) {
  const { owesYou, alive, favours, fallings, films, ...rest } = person;
  return {
    ...rest,
    ...(owesYou ? { owesYou } : {}), ...(alive ? {} : { alive }),
    ...(favours > 0 ? { favours } : {}), ...(fallings > 0 ? { fallings } : {}), ...(films.length > 0 ? { films } : {}),
  };
}

/** Merges runs of quarters in the same state: "Q2 2030–Q4 2031: free" instead of six separate lines. */
function calendarLines(quarters: readonly { label: string; state: string; what: string | null }[]): string[] {
  const lines: string[] = [];
  let i = 0;
  while (i < quarters.length) {
    const first = quarters[i]!;
    const word = first.what ?? first.state;
    let j = i;
    while (j + 1 < quarters.length && (quarters[j + 1]!.what ?? quarters[j + 1]!.state) === word) j++;
    lines.push(j > i ? `${first.label}–${quarters[j]!.label}: ${word}` : `${first.label}: ${word}`);
    i = j + 1;
  }
  return lines;
}

/**
 * The hub without the padding (the `compact` flag). Nothing you decide with is cut: the full status, the money
 * ledger, the stance, the whole inbox, and every action you can take now with its description. What changes is the
 * shape: empty values are left out (a missing key means none), each person shows only what is not a default, the
 * calendar merges runs of the same state, actions sit under their category, actions you cannot take are grouped by
 * the reason they are blocked, and the reply is printed without indentation.
 */
function compactHub(g: Game) {
  const all = g.availableActions();
  const actions: Record<string, { id: string; label: string; detail: string; cost: string }[]> = {};
  const blocked: Record<string, string[]> = {};
  for (const a of all) {
    if (a.blocked) (blocked[a.blocked] ??= []).push(a.id);
    else (actions[a.group] ??= []).push({ id: a.id, label: a.label, detail: a.detail, cost: a.cost });
  }
  const status = g.status();
  return prune({
    status: { ...status, people: status.people.map(lean) },
    ledger: g.ledger(),
    calendar: calendarLines(g.calendar().quarters),
    stance: g.stance(),
    inbox: g.inbox(),
    actions,
    blocked,
  }) as Record<string, unknown>;
}

/**
 * The lean hub: what an assistant needs to pick the next move, and no more. Left out on purpose, with where to get it:
 *   people (every contact)       -> history(people), person(id)
 *   ledger, spending             -> look(detail:true)
 *   action descriptions          -> look(detail:true); the id, label and cost are always enough to choose
 *   actions you cannot take      -> counted in `blocked`; look(detail:true) lists them with the reason
 *   duplicates (quarter, stance text, credit split, rank, prompt count) -> dropped
 * A missing key means none/empty. `withActions` is true only for look/new_game/load_game: a reply to a move
 * (answer, perform, advance...) carries the news and what is waiting, and the action list is one `look` away.
 */
function leanHub(g: Game, detail: boolean, withActions: boolean, category: string | null = null) {
  const st = g.status();
  const full: Record<string, unknown> = {
    name: st.name, age: st.age, year: st.year, season: st.season, standing: st.standing, movement: st.movement,
    meters: st.meters, money: st.money, persona: st.persona, saysYesTo: st.saysYesTo, legibility: st.legibility,
    ambition: st.ambition.progress, agent: st.agent, team: st.team, gift: st.gift, stance: st.stance,
    credits: st.credits, honours: st.honours.nominations || st.honours.wins ? st.honours : null,
    contacts: st.people.length, isOver: st.isOver ? true : null, endReason: st.endReason, lastYear: st.lastYear,
  };
  const listing = withActions || detail; // look, new_game, load_game: the whole picture. A move gets only what changed.
  const status = listing ? full : statusDelta(g, full);
  const waiting = g.inbox();
  const out: Record<string, unknown> = { inbox: slimInbox(waiting) };
  const needsDirecting = waiting.some((i) => i.kind === 'casting') || (listing && g.projects().length > 0);
  if (needsDirecting && !server.listedNames().includes('cast')) out.hint = 'To name your cast, call enable_tools {"group":"directing"}.';
  if (Object.keys(status).length > 0) out.status = status; // a move that changed nothing about you sends no status at all
  if (listing) {
    lastStatus.set(g, snapshot(full));
    out.calendar = calendarLines(g.calendar().quarters);
    const open: Record<string, unknown[]> = {};
    const blocked: Record<string, string[]> = {};
    let blockedCount = 0;
    const plain: Record<string, ActionRow[]> = {};
    for (const a of g.availableActions()) {
      if (a.blocked) { blockedCount++; (blocked[a.blocked] ??= []).push(a.id); continue; }
      if (detail) (open[a.group] ??= []).push({ id: a.id, label: a.label, cost: a.cost, detail: a.detail });
      else (plain[a.group] ??= []).push({ id: a.id, label: a.label, cost: a.cost });
    }
    if (category) {
      // One group, one row per action, nothing folded: the list you asked for and nothing else.
      out.actions = { [category]: (detail ? open : plain)[category] ?? [] };
    } else {
      out.actions = detail ? open : Object.fromEntries(Object.entries(plain).map(([group, rows]) => [group, mergeActions(rows)]));
    }
    if (detail) { out.blocked = blocked; out.ledger = g.ledger(); out.stance = g.stance(); }
    else if (blockedCount) out.blocked = blockedCount;
  }
  return prune(out) as Record<string, unknown>;
}

// ---- how a lean reply stays small ------------------------------------------------------------------------------

/** What each game's status looked like the last time it was sent, so a move can send only the difference. */
const lastStatus = new WeakMap<Game, Record<string, string>>();
const snapshot = (status: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(status).map(([k, v]) => [k, JSON.stringify(v ?? null)]));

/**
 * The status keys that changed since the last reply for this game. A key that became empty is sent as "none"
 * (an empty value would be dropped as "nothing here", which would read as "unchanged").
 */
function statusDelta(g: Game, full: Record<string, unknown>): Record<string, unknown> {
  const now = snapshot(full);
  const before = lastStatus.get(g);
  lastStatus.set(g, now);
  if (!before) return full;
  const delta: Record<string, unknown> = {};
  for (const k of Object.keys(now)) {
    if (now[k] === before[k]) continue;
    const v = full[k];
    delta[k] = v === null || v === undefined || (Array.isArray(v) && v.length === 0) ? 'none' : v;
  }
  return delta;
}

/** An inbox item without the parts that never change: the option group, and the fixed text of "Pass". */
function slimInbox(items: readonly any[]): unknown[] {
  return items.map((item) => ({
    ...item,
    options: item.options.map((o: any) => {
      const { group: _group, ...rest } = o;
      if (rest.cost === 'free') delete rest.cost; // no cost is the usual case, so a missing cost means free
      return /^pass(:|$)/.test(o.id) || o.label === 'Pass' ? { id: o.id, label: o.label } : rest;
    }),
  }));
}

interface ActionRow { id: string; label: string; cost: string }

const commonStart = (lists: string[][]) => { let n = 0; while (lists.every((l) => l[n] !== undefined && l[n] === lists[0]![n])) n++; return n; };
const commonEnd = (lists: string[][], skip: number) => {
  let n = 0;
  while (lists.every((l) => l.length - n - 1 >= skip && l[l.length - n - 1] === lists[0]![lists[0]!.length - n - 1])) n++;
  return n;
};

/**
 * One string per action ("id - label - cost"), with variants of one action folded into a single line: the five
 * "Change course" choices become one row. Only actions that share an id
 * prefix, a group and a cost are folded, and only when their labels share at least two words (so unrelated ones never merge).
 * An animated variant folds with its live-action twin: the `:animated` suffix is stripped for clustering, so
 * `pitch` and `pitch:animated` are one row, and a pair folds when their labels are identical (the twins differ
 * only in the medium, which the detail already names). The folded id keeps the common id prefix, so
 * `pitch{|:animated}` still reads back as both ids.
 */
function mergeActions(rows: ActionRow[]): string[] {
  const clusters = new Map<string, ActionRow[]>();
  for (const r of rows) {
    const base = r.id.endsWith(':animated') ? r.id.slice(0, -':animated'.length) : r.id;
    const cut = base.lastIndexOf(':');
    const key = `${cut === -1 ? base : base.slice(0, cut)}|${r.cost}`;
    (clusters.get(key) ?? clusters.set(key, []).get(key)!).push(r);
  }
  const lines: string[] = [];
  for (const members of clusters.values()) {
    const single = (r: ActionRow) => `${r.id} — ${r.label} — ${r.cost}`;
    const words = members.map((r) => r.label.split(' '));
    const head = commonStart(words);
    const tail = commonEnd(words, head);
    const identical = members.every((r) => r.label === members[0]!.label);
    if (members.length < 2 || (!identical && members.length < 3) || head + tail < 2) { members.forEach((r) => lines.push(single(r))); continue; }
    const mids = words.map((w) => w.slice(head, w.length - tail).join(' '));
    const common = members.map((r) => r.id).reduce((a, b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return a.slice(0, n); });
    // Cut back to a ':' so each variant is whole id parts (`cast:{12|13}`, not `cast:1{2|3}`), unless the prefix is itself an id (`pitch{|:animated}`).
    const prefix = members.some((r) => r.id === common) ? common : common.slice(0, common.lastIndexOf(':') + 1);
    const variants = members.map((r) => r.id.slice(prefix.length));
    const mid = mids.some((m) => m) ? ` {${mids.join('|')}}` : '';
    lines.push(`${prefix}{${variants.join('|')}} — ${words[0]!.slice(0, head).join(' ')}${mid} ${words[0]!.slice(words[0]!.length - tail).join(' ')} — ${members[0]!.cost}`.replace(/ {2,}/g, ' '));
  }
  return lines;
}

/** Tools that return the hub also take `compact` and `full` (see View). */
const HUB_TOOLS = new Set(['new_game', 'look', 'answer', 'perform', 'cast', 'hire_writer', 'set_shoot_style', 'set_spending', 'advance', 'load_game']);

const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra });
const opts = Game.options();

const TOOLS: Tool[] = [
  {
    name: 'options',
    description: 'Starting points (eight presets, plus the custom point-buy and what each dial level means), ambitions and stances.',
    inputSchema: { type: 'object', properties: {} },
    run: () => opts,
  },
  {
    name: 'new_game',
    description: 'Start a new life. Building the world takes about 10 seconds at full size.',
    inputSchema: {
      type: 'object',
      properties: {
        background: str('Where you came from: a preset, or "custom" to build your own start (then pass `custom`).', { enum: [...opts.backgrounds.map((b) => b.key), 'custom'] }),
        custom: {
          type: 'object',
          description: 'Only with background "custom". Spend points across five dials (0–4 each). Budget 10, +1 from age 30, +2 from age 38. See options().custom for what each level means.',
          properties: {
            age: { type: 'integer', minimum: 19, maximum: 45 },
            training: { type: 'integer', minimum: 0, maximum: 4 },
            talent: { type: 'integer', minimum: 0, maximum: 4 },
            fame: { type: 'integer', minimum: 0, maximum: 4 },
            money: { type: 'integer', minimum: 0, maximum: 4 },
            connections: { type: 'integer', minimum: 0, maximum: 4 },
            lane: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2, description: 'Optional [genre, type], e.g. ["action", "hero"].' },
          },
          required: ['age', 'training', 'talent', 'fame', 'money', 'connections'],
        },
        ambition: str('What you are chasing.', { enum: opts.ambitions.map((a) => a.key) }),
        name: str('Your name (optional; one is generated otherwise).'),
        seed: { type: 'integer', description: 'Optional seed; the same seed builds the same world.' },
        size: str('"full" (about 12,000 people, the real game) or "small" (fast, for testing).', { enum: ['full', 'small'] }),
      },
      required: ['background', 'ambition'],
    },
    run: (a) => {
      const seed = Number.isInteger(a.seed) ? a.seed : Math.floor(Math.random() * 1_000_000);
      const g = Game.create({ seed, background: a.background, custom: a.custom, ambition: a.ambition, name: a.name, size: a.size === 'small' ? 'small' : 'full' });
      giveFolder(g, seed);
      const id = register(g);
      return { game_id: id, seed, ...folderReply(g), ...hub(g, a, { actions: true }) };
    },
  },
  {
    name: 'look',
    description: 'The hub: status, calendar, stance, inbox (things waiting on you) and available actions.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, category: str('Only one group of actions, in full, one row per action (e.g. "small work", "directing", "team").') }, required: ['game_id'] },
    run: (a) => hub(game(a.game_id), a, { actions: true }),
  },
  {
    name: 'answer',
    description: 'Answer an inbox item with one of its options. Returns what happened and the updated hub. A blocked option is refused with the reason, and the item stays.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, item_id: str('Inbox item id.'), option_id: str('Option id from that item.') }, required: ['game_id', 'item_id', 'option_id'] },
    run: (a) => { const g = game(a.game_id); const news = g.answer(a.item_id, a.option_id); return { news, ...hub(g, a) }; },
  },
  {
    name: 'perform',
    description: 'Do one of the available actions.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, action_id: str('Action id from look().'), budget: { type: 'number', description: '$M' }, source: { type: 'string', enum: [...SOURCE_NAMES] }, preview: { type: 'boolean' } }, required: ['game_id', 'action_id'] },
    run: (a) => {
      const g = game(a.game_id);
      // Left out and null both mean none; anything else must be a number, never read as 0.
      const budget = a.budget == null ? undefined : typeof a.budget === 'number' ? a.budget : NaN;
      if (a.preview) return g.preview(a.action_id, budget, a.source);
      const news = g.perform(a.action_id, budget, a.source);
      return { news, ...hub(g, a) };
    },
  },
  {
    name: 'find',
    description: 'Search people, films, studios or franchises. where: {field: value | [any of] | {min,max,not,contains,exists}}, and any/all/not groups. fields:true lists the fields.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, kind: { type: 'string', enum: [...SEARCH_KINDS] }, where: { type: 'object', description: 'e.g. {"role":"actor","salary":{"max":5}}' }, sort: str('e.g. "-skill,salary".'), show: { type: 'array', items: { type: 'string' }, description: 'Extra columns.' }, fields: { type: 'boolean' }, limit: { type: 'integer', description: 'Default 10.' }, offset: { type: 'integer', description: 'Pass next_offset.' } }, required: ['game_id', 'kind'] },
    run: (a) => {
      const g = game(a.game_id);
      if (a.fields) return g.findFields(a.kind);
      const offset = Math.max(0, Math.floor(Number(a.offset) || 0));
      const limit = Math.max(1, Math.min(Math.floor(Number(a.limit) || 10), 200));
      const found = g.find(a.kind, a.where ?? {}, { sort: a.sort, show: a.show, offset, limit });
      const page = pageItems(found.rows, { limit }, limit); // the byte budget may cut the page short
      const next = offset + page.items.length;
      return { total: found.total, offset, next_offset: next < found.total ? next : null, items: page.items };
    },
  },
  {
    name: 'my_projects',
    description: 'Films you direct not yet out: stage, part slots and who holds each. cast() takes a film while it is casting. Pages of 10; pass next_offset.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, limit: { type: 'integer', description: 'Projects per page (default 10).' }, offset: { type: 'integer', description: 'Projects to skip.' } }, required: ['game_id'] },
    run: (a) => { const p = pageItems(game(a.game_id).projects() as unknown[], a, 10); return { projects: p.items, total: p.total, offset: p.offset, next_offset: p.next_offset }; },
  },
  {
    name: 'cast',
    description: 'Name anyone alive (yourself too) for a part in a film you direct while it is casting. billing 0 lead, 1 supporting, 2 small. They decide when casting runs. No limit: past the usual count adds a part. It costs its full fee, a harder shoot, a script rewrite and smaller later script gains (leads cost most), and a known name sells some tickets. An added performance better than typical lifts the film\'s acting. To swap, first perform autofill:<film>:lead|supporting|bit.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, film: { type: 'integer', description: 'Film id from my_projects.' }, billing: { type: 'integer', minimum: 0, maximum: 2 }, person: { type: 'integer', description: 'Person id from find.' }, salary: { type: 'number', description: 'Optional salary, $M. Default: their usual fee. Anything above it comes from your own money.' } }, required: ['game_id', 'film', 'billing', 'person'] },
    run: (a) => { const g = game(a.game_id); const news = g.castNamed(Number(a.film), Number(a.billing), Number(a.person), a.salary === undefined ? undefined : Number(a.salary)); return { news, ...hub(g, a) }; },
  },
  {
    name: 'hire_writer',
    description: 'Bring a writer to a film you direct while it is in development or casting, or write it yourself. The new draft can be better or worse, and a script takes one a year. The fee goes on the budget (you pay it if the film is your money). Writers with far more Prestige than you refuse.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, film: { type: 'integer', description: 'Film id from my_projects.' }, person: { type: 'integer', description: 'A writer id from find (role writer), or your own id.' } }, required: ['game_id', 'film', 'person'] },
    run: (a) => { const g = game(a.game_id); const news = g.hireWriter(Number(a.film), Number(a.person)); return { news, ...hub(g, a) }; },
  },
  {
    name: 'set_shoot_style',
    description: 'Set a shoot style for a film you direct (§14.3).',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, film: { type: 'integer', description: 'Film id from my_projects.' }, style: str('Shoot style key.', { enum: Object.keys(SHOOT_STYLES) }) }, required: ['game_id', 'film', 'style'] },
    run: (a) => { const g = game(a.game_id); const news = g.setShootStyle(Number(a.film), a.style as ShootStyleKey); return { news, ...hub(g, a) }; },
  },
  {
    name: 'development_slate',
    description: 'Projects you direct currently in development hell (§14.2), showing momentum words, package strength, difficulty, and greenlight probability.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, limit: { type: 'integer', description: 'Projects per page (default 10).' }, offset: { type: 'integer', description: 'Projects to skip.' } }, required: ['game_id'] },
    run: (a) => { const p = pageItems(game(a.game_id).developmentSlate() as unknown[], a, 10); return { slate: p.items, total: p.total, offset: p.offset, next_offset: p.next_offset }; },
  },
  {
    name: 'set_spending',
    description: 'Set how much you spend a year, in thousands of dollars: any amount from $60K up. The amount is fixed until you change it. A higher spend gives a yearly bonus to heat, prestige and notoriety (+1 at $150K, +2 at $300K, levelling off toward +3), paid only for what you can really cover. Cutting it costs Affection, more for a deeper cut. You cannot raise it while you owe money.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, thousands: { type: 'number', description: 'Yearly spending, in thousands of dollars.' } }, required: ['game_id', 'thousands'] },
    run: (a) => { const g = game(a.game_id); const news = g.setSpending(a.thousands); return { news, ...hub(g, a) }; },
  },
  {
    name: 'set_stance',
    description: 'Choose what your free quarters do: keep auditioning, take side work, or lie low.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, stance: str('Stance key.', { enum: opts.stances.map((s) => s.key) }) }, required: ['game_id', 'stance'] },
    run: (a) => { const g = game(a.game_id); g.setStance(a.stance); return { stance: g.stance() }; },
  },
  {
    name: 'advance',
    description: 'Let time pass. Stops early when someone asks you something, at a year-end Recap, or when the life ends. Time does not move while an inbox item is unanswered.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, steps: { type: 'integer', description: 'The most quarters to pass (default 1). A year-end stops it, so more than 4 changes nothing.' } }, required: ['game_id'] },
    run: (a) => {
      const g = game(a.game_id);
      const steps = Math.max(1, Math.min(40, Number.isInteger(a.steps) ? a.steps : 1));
      const out = g.advance(steps);
      return { news: out.news, recaps: out.recap ? [out.recap] : [], over: out.over || undefined, ...hub(g, a) };
    },
  },
  {
    name: 'history',
    description: 'Look up: films, reviews of a film, timeline, road (roles passed on), people, eras, trades, milestones, ambitions, sales, or events.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: { type: 'string' },
        view: str('Which view.', { enum: ['films', 'reviews', 'timeline', 'road', 'people', 'eras', 'trades', 'milestones', 'ambitions', 'sales', 'events'] }),
        film: { type: 'integer', description: 'A film: reviews, events, sales' },
        kind: str('Events: kinds, comma-separated.'),
        franchise: { type: 'integer' },
        year: { type: 'integer', description: 'Trades or films: one calendar year.' },
        from: { type: 'integer', description: 'Films: first year.' },
        to: { type: 'integer', description: 'Films: last year.' },
        role: str('Films: one department.', { enum: ['acting', 'directing', 'writing'] }),
        query: str('Films, people: rows containing this text.'),
        detail: str('Films: brief (default), normal (adds reviews, costars, what it did) or full.', { enum: ['brief', 'normal', 'full'] }),
        limit: { type: 'integer', description: 'Rows per page (max 200).' },
        offset: { type: 'integer', description: 'Pass next_offset.' },
        format: str('Trades: headlines (default) or full articles.', { enum: ['headlines', 'articles'] }),
      },
      required: ['game_id', 'view'],
    },
    run: (a) => {
      const g = game(a.game_id);
      const trim = <T,>(v: T): T => (viewOf(a) === 'lean' ? (prune(v) as T) : v); // a missing key means none
      switch (a.view) {
        case 'films': return filmPage(g.filmography(), a);
        case 'timeline': return pageItems(trim(g.timeline()) as unknown[], a, 20);
        case 'road': return pageItems(trim(g.roadNotTaken()) as unknown[], a, 20);
        case 'people': {
          const q = typeof a.query === 'string' && a.query.trim() ? a.query.trim().toLowerCase() : null;
          const rows = (viewOf(a) === 'lean' ? g.people().map(lean) : g.people()) as any[];
          const hits = q === null ? rows : rows.filter((p) => JSON.stringify(p).toLowerCase().includes(q));
          return pageItems(hits, a, 20);
        }
        case 'eras': return pageItems(trim(g.eras()) as unknown[], a, 20);
        case 'trades': return a.format === 'articles' ? g.tradeArticles(a.year) : pageItems(g.trades(a.year) as unknown[], a, 20);
        case 'milestones': return pageItems(trim(g.milestones()) as unknown[], a, 20);
        case 'ambitions': return g.ambitionScores();
        case 'sales': {
          // A series' bids, one film's sale, or every sale of either, newest first.
          const series = a.film === undefined ? g.franchiseSales(a.franchise === undefined ? undefined : Number(a.franchise)) : [];
          const films = a.franchise === undefined ? g.filmSales(a.film === undefined ? undefined : Number(a.film)) : [];
          return pageItems(([...series, ...films] as { year: number }[]).sort((x, y) => x.year - y.year).reverse() as unknown[], a, 20);
        }
        case 'reviews': {
          const summary = g.filmReviews(Number(a.film));
          if (!summary) throw new Error(`no reviews for film ${JSON.stringify(a.film)}: pass a released film's id (history view films lists them)`);
          const { reviews, ...head } = summary;
          return { ...head, ...pageItems(reviews as unknown[], a, 5) };
        }
        case 'events': {
          const kinds = typeof a.kind === 'string' && a.kind.trim() ? new Set(a.kind.split(',').map((k: string) => k.trim())) : null;
          const film = a.film === undefined ? null : Number(a.film);
          const hits = g.events().filter((e) => (!kinds || kinds.has(e.kind)) && (film === null || e.data.film === film));
          return pageItems(trim(hits) as unknown[], a, 50);
        }
        default: throw new Error(`unknown view ${a.view}`);
      }
    },
  },
  {
    name: 'person',
    description: 'Everything you know about one person in the world (their career, your history together).',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, person_id: { type: 'integer', description: 'Person id from history(people) or status().people.' }, limit: { type: 'integer', description: 'Films per page (default 10).' }, offset: { type: 'integer', description: 'Films to skip; pass films_next_offset to see more.' } }, required: ['game_id', 'person_id'] },
    run: (a) => {
      const p: any = game(a.game_id).person(a.person_id);
      if (!p || !Array.isArray(p.films)) return p;
      const films = pageItems(p.films, a, 10); // the films list pages; the rest of the person comes whole
      return { ...p, films: films.items, films_total: films.total, films_next_offset: films.next_offset };
    },
  },
  {
    name: 'obituary',
    description: 'The life, judged against what you wanted. Available any time; final once the life is over.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' } }, required: ['game_id'] },
    run: (a) => game(a.game_id).obituary(),
  },
  {
    name: 'story_brief',
    description: 'A finished year as a story brief, to tell as a chapter (narrative mode; narrator/CRAFT.md). Outcomes are fixed; texture is yours.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, year: { type: 'integer' } }, required: ['game_id'] },
    run: (a) => game(a.game_id).storyBrief(a.year === undefined ? undefined : Number(a.year)),
  },
  {
    name: 'debug_inspect',
    description: 'Debugger tool to inspect deep state of any entity or subsystem: player, person, film, studio, world (including what this world drew for each genre trait inside its range, its season by quarter and its release market), or network (contacts).',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: { type: 'string' },
        target: str('Inspection target.', { enum: ['player', 'person', 'film', 'studio', 'world', 'network', 'contacts'] }),
        id: { type: 'integer', description: 'Entity ID (optional for player and world).' },
      },
      required: ['game_id', 'target'],
    },
    run: (a) => game(a.game_id).debugger.inspect(a.target as any, a.id !== undefined ? Number(a.id) : undefined),
  },
  {
    name: 'debug_explain',
    description: 'Debugger tool to explain underlying simulation formulas and mechanical logic: pitch odds, development progress, negotiation leverage, or box office splits.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: { type: 'string' },
        topic: str('Formula topic to explain.', { enum: ['pitch', 'development', 'negotiation', 'box_office'] }),
        film: { type: 'integer', description: 'Film id for development or box office breakdown.' },
        fee: { type: 'number', description: 'Fee for negotiation breakdown.' },
        budget: { type: 'number', description: 'Budget in $M for the pitch, negotiation or box office breakdown.' },
      },
      required: ['game_id', 'topic'],
    },
    run: (a) => game(a.game_id).debugger.explain(a.topic as any, a as Record<string, unknown>),
  },
  {
    name: 'debug_advance_until',
    description: 'Debugger breakpoint execution: runs simulation until a specific watchpoint or condition triggers (e.g. event emitted, offer received, film stage reached, metric threshold crossed, or director jail entered).',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: { type: 'string' },
        condition: str('Breakpoint condition type.', { enum: ['inbox', 'offer', 'directing_offer', 'film_stage', 'event', 'metric', 'director_jail'] }),
        kind: str('Event kind for event breakpoint (e.g. won, nominated, festival_premiere, studio_expectation).'),
        film: { type: 'integer', description: 'Film id for film_stage breakpoint.' },
        stage: str('Target stage name for film_stage breakpoint (casting, booked, shooting, post, released, dead, development).'),
        metric: str('Metric name for metric breakpoint (cash, heat, prestige, affection, notoriety, craft, drive).'),
        op: str('Comparison operator for metric breakpoint.', { enum: ['<', '<=', '>', '>=', '=='] }),
        value: { type: 'number', description: 'Target metric value.' },
        max_quarters: { type: 'integer', description: 'Maximum quarters to run (default 24, max 120).' },
      },
      required: ['game_id', 'condition'],
    },
    run: (a) => {
      const g = game(a.game_id);
      const cond: any = {
        type: a.condition,
        kind: a.kind,
        film: a.film !== undefined ? Number(a.film) : undefined,
        stage: a.stage,
        metric: a.metric,
        op: a.op,
        value: a.value !== undefined ? Number(a.value) : undefined,
      };
      const maxQ = a.max_quarters !== undefined ? Number(a.max_quarters) : 24;
      return g.debugger.advanceUntil(cond, maxQ);
    },
  },
  {
    name: 'debug_snapshot',
    description: 'Debugger time-travel machine: save, restore, list, or diff named game state snapshots (kept in the game folder) to explore divergent branches or test changes. In diff, the name "live" means the current game.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: { type: 'string' },
        action: str('Snapshot action.', { enum: ['save', 'restore', 'list', 'diff'] }),
        name: str('Snapshot name.'),
        name_b: str('Second snapshot name for diff action.'),
      },
      required: ['game_id', 'action'],
    },
    run: (a) => snapshotTool(game(a.game_id), a),
  },
  {
    name: 'debug_patch',
    description: 'Debugger surgical mutator: patch numeric columns on a row in people, films, studios, or edges. Calculated values (heat on screen, starPower, age and the like) are refused with the column to patch instead; an unknown column changes nothing.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: { type: 'string' },
        table: str('Target table.', { enum: ['people', 'films', 'studios', 'edges'] }),
        id: { type: 'integer', description: 'Row ID.' },
        fields: { type: 'object', description: 'Key-value map of columns and values to update.' },
      },
      required: ['game_id', 'table', 'id', 'fields'],
    },
    run: (a) => game(a.game_id).debugger.patchEntity(a.table as any, Number(a.id), a.fields as Record<string, number>),
  },
  {
    name: 'save_game',
    description: 'Export a game to one JSON file. (A game with a folder already saves there after every change.)',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' }, path: str('JSON file to write.') }, required: ['game_id', 'path'] },
    run: (a) => { writeFileSync(a.path, JSON.stringify(game(a.game_id).save())); return { saved: a.path }; },
  },
  {
    name: 'load_game',
    description: 'Load a game: a game folder (its name or path), or a JSON save, which then gets a new folder.',
    inputSchema: { type: 'object', properties: { path: str('Game folder, or JSON file to read.') }, required: ['path'] },
    run: (a) => {
      const g = loadGameFrom(String(a.path));
      const id = register(g);
      return { game_id: id, ...folderReply(g), ...hub(g, a, { actions: true }) };
    },
  },
  {
    name: 'list_games',
    description: 'Games open in this server, then saved game folders that are not open (load_game one by its folder).',
    inputSchema: { type: 'object', properties: {} },
    run: () => {
      const open = [...games.entries()].map(([id, g]) => { const s = g.status(); return { game_id: id, name: s.name, age: s.age, over: g.isOver(), ...folderReply(g) }; });
      const held = new Set([...games.values()].map((g) => folders.get(g)?.dir.toLowerCase()));
      return [...open, ...(gamesDir === null ? [] : listGameFolders(gamesDir).filter((f) => !held.has(f.folder.toLowerCase())))];
    },
  },
  {
    name: 'close_game',
    description: 'Forget a game and free its memory.',
    inputSchema: { type: 'object', properties: { game_id: { type: 'string' } }, required: ['game_id'] },
    run: (a) => {
      const g = game(a.game_id);
      // An earlier save may have failed: save before forgetting, and keep the game open if that fails too.
      folders.get(g)?.store.save(g.state);
      games.delete(String(a.game_id));
      return { closed: a.game_id };
    },
  },
];

for (const t of TOOLS) {
  // Saving is tied to the world changing, not to a list of tools: an unchanged world costs nothing.
  const run = t.run;
  t.run = (a) => {
    const reply = run(a) as { game_id?: string } | undefined;
    return autosave(reply?.game_id ?? a.game_id, reply);
  };
  if (HUB_TOOLS.has(t.name)) {
    const props = t.inputSchema.properties as Record<string, unknown>;
    props.full = { type: 'boolean' }; // what it does is said once, in instructions.md
    if (t.name === 'look') props.detail = { type: 'boolean', description: 'Add action descriptions, the money ledger, and the actions you cannot take with their reasons. Default false.' };
  }
}

const config = loadConfig(import.meta.dirname);

/** How a result is written: lean hub replies drop empty values and indentation (see leanHub). */
export const server = createServer({
  config,
  tools: TOOLS,
  reply: (tool, args, raw) => {
    const lean = defaultView === 'lean' && args.full !== true && args.compact !== true;
    let value = lean && HUB_TOOLS.has(tool.name) ? prune(raw) : raw; // a missing key means none
    // A move that changed nothing you can see would otherwise be an empty object: say that it worked.
    if (lean && HUB_TOOLS.has(tool.name) && value && typeof value === 'object' && Object.keys(value).length === 0) value = { ok: true };
    // A compact or lean reply is printed without indentation; the indent alone is a large share of a full reply.
    return { value, indent: args.compact === true || lean ? undefined : 1 };
  },
});

/** Called directly (tests, scripts) every tool group is on and replies keep the full shape. */
export const handle = server.handle;
export { TOOLS };

/** Serve over stdio for an assistant: lean replies, and only the config's default tool groups listed. */
export function start(): void {
  defaultView = process.env.CALLBACK_MCP_FULL === '1' ? 'full' : 'lean';
  useGameFolders(gamesRoot());
  server.lazy();
  runStdio(server);
}

if (isEntry('engine/mcp/play/server.ts')) start();
