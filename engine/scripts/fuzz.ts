/**
 * design/open-calendar-redesign.md §4.4, §11.8, §12.2 — the all-purpose engine fuzzer. It plays seeded careers through
 * the `Game` facade and the play MCP server, checks rules that hold in every state, and reports what it never reached.
 *
 *   npm run fuzz                    fast: every rule, class-level coverage
 *   npm run fuzz -- --deep          more careers; an option that was offered but never taken also fails
 *   npm run fuzz -- --seed=9000     other careers
 *   npm run fuzz -- --replay=fuzz-repro.json
 *
 * Nothing here lists the game's features. What exists is read at run time: action classes and inbox kinds from the
 * source, Game methods from the prototype, MCP tools and their enum values from the server. Everything is keyed on ids,
 * keys, groups and kinds, never on label or description text. A new feature that play does not reach is reported.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Game, type CreateOptions } from '../src/game/game.ts';
import { BudgetAction, OptionSource, playerActions } from '../src/game/playeractions.ts';
import { SOURCE_NAMES } from '../src/genre/adaptation.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { SHOOT_STYLES } from '../src/director/shoot_style.ts';
import { GENRES } from '../src/actor/persona.ts';
import { KINDS } from '../src/actor/ambition.ts';
import { genreTrait } from '../src/genre/traits.ts';
import { handle, server, TOOLS } from '../mcp/play/server.ts';

export type Move =
  | { op: 'perform'; id: string; budget?: number; source?: string }
  | { op: 'answer'; item: string; option: string }
  | { op: 'advance' }
  | { op: 'stance'; key: string }
  | { op: 'spending'; k: number }
  | { op: 'cast'; film: number; billing: number; person: number }
  | { op: 'style'; film: number; style: string }
  | { op: 'call'; method: string; args: (string | number)[] }
  | { op: 'patch'; table: string; id: number; fields: Record<string, number> }
  | { op: 'sweep' }
  | { op: 'restore'; ahead: number };

export interface Failure {
  rule: string; message: string; options: CreateOptions; moves: Move[];
  /** For a save-load failure: the move after which the game was saved and loaded. */
  twinAt?: number;
}

/** Rules the engine breaks on purpose, or bugs already reported. Printed on every run; they do not fail it. */
export const KNOWN: { rule: string; match: RegExp; why: string }[] = [
];
const knownSeen = new Map<string, number>();

/** True for a failure listed in KNOWN; counts it. Only checks that run on a fork may carry on past one. */
function tolerated(e: unknown): boolean {
  const k = e instanceof Violation && KNOWN.find((x) => x.rule === e.rule && x.match.test(e.message));
  if (k) knownSeen.set(k.why, (knownSeen.get(k.why) ?? 0) + 1);
  return Boolean(k);
}

/** Units that need no coverage, each with its reason. A unit listed here and then reached is reported as stale. */
export const EXEMPT: Record<string, string> = {
  'tool:new_game.size=full': 'a full world takes too long to build here',
  'method:adminSetPlayer': 'test cheat, not play',
  'method:adminSetStudioTrust': 'test cheat, not play',
};

/** Facade methods that change the game. Every other zero-argument method is a query and must change nothing. */
const MUTATORS = new Set(['advance', 'selfFinanceFilm']);
/** MCP tools that may change a game. Every other tool is a query. A new mutating tool fails until it is added. */
const MUTATING_TOOLS = new Set(['new_game', 'answer', 'perform', 'advance', 'cast', 'hire_writer', 'set_shoot_style', 'set_spending', 'set_stance', 'debug_advance_until', 'debug_snapshot', 'debug_patch', 'load_game', 'close_game']);
/** Numeric action fields that pick a variant. All other numbers in an action are entity ids. */
const VARIANT_NUMBERS = new Set(['spend', 'billing']);

const BAD_TEXT = /\bundefined\b|\bNaN\b|\[object [A-Z]\w*\]/;

class Violation extends Error {
  constructor(readonly rule: string, message: string) { super(message); }
}
const fail = (rule: string, message: string): never => { throw new Violation(rule, message); };

// ---- coverage ------------------------------------------------------------------------------------

export class Coverage {
  readonly exists = new Set<string>();
  readonly hits = new Map<string, number>();
  see(unit: string): void { this.exists.add(unit); }
  hit(unit: string): void { this.exists.add(unit); this.hits.set(unit, this.count(unit) + 1); }
  count(unit: string): number { return this.hits.get(unit) ?? 0; }
  unreached(): string[] { return [...this.exists].filter((u) => !this.count(u)).sort(); }
}

const SRC = new URL('../src/game/', import.meta.url);

/** What the code says exists, whether or not play ever shows it. Throws if a parser stops matching the source. */
export function declare(cov: Coverage): void {
  let classes = 0;
  let parsed = 0;
  for (const file of readdirSync(fileURLToPath(SRC))) {
    const text = readFileSync(new URL(file, SRC), 'utf-8');
    // A shared abstract base (BudgetAction) is not an action of its own.
    classes += [...text.matchAll(/^(?:export )?class \w+ extends (?:World|Budget)Action\b/gm)].length;
    for (const m of text.matchAll(/^(?:export )?class \w+ extends (?:World|Budget)Action \{\s*readonly key = '(\w+)'/gm)) { parsed++; cov.see(`action:${m[1]}`); }
  }
  if (!parsed || parsed !== classes) throw new Error(`fuzz: found ${classes} action classes but read ${parsed} keys; fix declare()`);
  const kinds = /export type ItemKind =([^;]+);/.exec(readFileSync(new URL('player.ts', SRC), 'utf-8'))?.[1]?.match(/\w+/g);
  if (!kinds?.length) throw new Error('fuzz: cannot read ItemKind from player.ts; fix declare()');
  for (const k of kinds) cov.see(`kind:${k}`);
  const hidden = privateMethods();
  for (const name of methodNames().filter((n) => !hidden.has(n))) cov.see(`method:${name}`);
  cov.see('tool:enable_tools'); // the server's own tool: not in TOOLS
  for (const t of TOOLS) {
    cov.see(`tool:${t.name}`);
    for (const [param, values] of enumsOf(t)) for (const v of values) cov.see(`tool:${t.name}.${param}=${v}`);
  }
}

const methodNames = (): string[] => Object.entries(Object.getOwnPropertyDescriptors(Game.prototype))
  .filter(([n, d]) => n !== 'constructor' && typeof d.value === 'function').map(([n]) => n);

/** Private methods exist on the prototype at run time; only the source says they are not part of the facade. */
const privateMethods = (): Set<string> => new Set([...readFileSync(new URL('game.ts', SRC), 'utf-8').matchAll(/^\s+private (\w+)\(/gm)].map((m) => m[1]!));

/** Counts every facade call while `run` runs. */
function counting<T>(cov: Coverage, run: () => T): T {
  const proto = Game.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const originals = methodNames().map((n) => [n, proto[n]!] as const);
  for (const [n, f] of originals) {
    proto[n] = function (this: unknown, ...a: unknown[]) { const out = f.apply(this, a); cov.hit(`method:${n}`); return out; };
    Object.defineProperty(proto[n], 'length', { value: f.length }); // the sweep finds zero-argument queries by length
  }
  try { return run(); } finally { for (const [n, f] of originals) proto[n] = f; }
}

// ---- rules on plain data -------------------------------------------------------------------------

/** Only plain data, no bad number and no bad word, anywhere in a value the facade returned. */
export function checkPlain(value: unknown, where: string, seen = new Set<unknown>()): void {
  if (value === null || value === undefined || typeof value === 'boolean') return;
  if (typeof value === 'number') { if (!Number.isFinite(value)) fail('bad-number', `${where} is ${value}`); return; }
  if (typeof value === 'string') { if (BAD_TEXT.test(value)) fail('bad-text', `${where}: ${JSON.stringify(value.slice(0, 200))}`); return; }
  if (typeof value !== 'object') fail('not-plain', `${where} is a ${typeof value}`);
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) fail('not-plain', `${where} is a ${proto?.constructor?.name}`);
  if (seen.has(value)) return;
  seen.add(value);
  for (const [k, v] of Object.entries(value as object)) {
    if (BAD_TEXT.test(k)) fail('bad-text', `${where} has the key ${k}`);
    checkPlain(v, `${where}.${k}`, seen);
  }
}

const saved = (g: Game): string => JSON.stringify(g.save());

/** An option's shape: its action key plus whatever picks the variant, without entity ids. */
export function shapeOf(a: object): string {
  const parts: string[] = [];
  const walk = (o: object) => {
    for (const [k, v] of Object.entries(o)) {
      if (k === 'id' || k === 'key') continue;
      if (typeof v === 'string' || typeof v === 'boolean') parts.push(`${k}=${v}`);
      else if (typeof v === 'number' && VARIANT_NUMBERS.has(k)) parts.push(`${k}=${v}`);
      else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v);
    }
  };
  walk(a);
  return [(a as { key: string }).key, ...parts].join(' ');
}

/** A throwaway copy. State is immutable, so the copy can share it; save and load are checked by the twin instead. */
const forkOf = (g: Game): Game => new (Game as unknown as new (w: unknown) => Game)(g.state);

// ---- one career ----------------------------------------------------------------------------------

/** The action object behind a perform or answer move, for coverage keys. Internal state is read here and nowhere else. */
function actionBehind(g: Game, m: Move): { key: string } | null {
  if (m.op === 'answer') return g.state.player.inbox.find((i) => i.id === m.item)?.options.find((o) => o.id === m.option) ?? null;
  return null;
}

/** Performed actions are keyed by listing them once per state. */
const listed = new WeakMap<object, Map<string, { key: string }>>();
function performable(g: Game): Map<string, { key: string }> {
  let m = listed.get(g.state);
  if (!m) listed.set(g.state, (m = new Map(playerActions(g.state).map((a) => [a.id, a]))));
  return m;
}

/** Applies one move to a game. Throws whatever the engine throws. */
export function applyMove(g: Game, m: Move): void {
  switch (m.op) {
    case 'perform': checkPlain(g.perform(m.id, m.budget, m.source), 'perform news'); return;
    case 'answer': checkPlain(g.answer(m.item, m.option), 'answer news'); return;
    case 'advance': checkPlain(g.advance(), 'advance'); return;
    case 'stance': g.setStance(m.key as never); return;
    case 'spending': checkPlain(g.setSpending(m.k), 'setSpending news'); return;
    case 'cast': checkPlain(g.castNamed(m.film, m.billing, m.person), 'castNamed news'); return;
    case 'style': checkPlain(g.setShootStyle(m.film, m.style as never), 'setShootStyle news'); return;
    case 'call': checkPlain((g as unknown as Record<string, (...a: unknown[]) => unknown>)[m.method]!(...m.args), `${m.method}()`); return;
    case 'sweep': sweep(g); return;
    case 'restore': try { checkRestore(forkOf(g), m.ahead); } catch (e) { if (!tolerated(e)) throw e; } return;
    case 'patch': {
      if (m.table !== 'franchises') { g.debugger.patchEntity(m.table as 'people', m.id, m.fields); return; }
      // Test-only state setup: debug_patch has no franchises table.
      const d = new WorldDraft(g.state);
      for (const [c, v] of Object.entries(m.fields)) d.franchises.set(c as 'alive', m.id, v);
      (g as unknown as { w: unknown }).w = d.seal();
      return;
    }
  }
}

/** A move the engine may refuse. A refusal must say why and change nothing; any other error is a crash. */
function attempt(g: Game, m: Move): boolean {
  const before = g.state;
  try { applyMove(g, m); return true; } catch (e) {
    if (e instanceof Violation) throw e;
    if (!(e instanceof Error) || e.constructor !== Error) throw e;
    if (!e.message.trim()) fail('no-reason', `${JSON.stringify(m)} was refused without a reason`);
    if (BAD_TEXT.test(e.message)) fail('bad-text', `refusal: ${e.message}`);
    if (g.state !== before) fail('refusal-changed-game', `${JSON.stringify(m)} was refused ("${e.message}") but changed the game`);
    return false;
  }
}

/** Rules that must hold after every move. */
function checkState(g: Game, cov: Coverage): void {
  const inbox = g.inbox();
  const actions = g.availableActions();
  checkPlain(inbox, 'inbox()');
  checkPlain(actions, 'availableActions()');
  checkPlain(g.status(), 'status()');
  checkPlain(g.calendar(), 'calendar()');
  const unique = (ids: string[], what: string) => { const d = ids.find((x, i) => ids.indexOf(x) !== i); if (d !== undefined) fail('duplicate-id', `${what}: ${d}`); };
  unique(inbox.map((i) => i.id), 'inbox item id');
  unique(actions.map((a) => a.id), 'action id');
  const questions = g.state.player.inbox.map((i) => `${i.kind} film=${i.film} about=${i.about}`);
  unique(questions, 'the same question is open twice');
  for (const item of inbox) {
    cov.see(`kind:${item.kind}`);
    unique(item.options.map((o) => o.id), `option id in ${item.kind}`);
    const def = item.options.find((o) => o.id === item.defaultOption);
    if (!def) fail('bad-default', `${item.kind} ${item.id}: default "${item.defaultOption}" is not one of its options`);
    else if (def.blocked !== null) fail('bad-default', `${item.kind} ${item.id}: default "${def.id}" is blocked: ${def.blocked}`);
  }
  for (const a of [...actions, ...inbox.flatMap((i) => i.options)]) if (a.blocked !== null && !a.blocked.trim()) fail('no-reason', `${a.id} is blocked with an empty reason`);
  for (const item of g.state.player.inbox) for (const o of item.options) { cov.see(`action:${o.key}`); cov.see(`option:${item.kind}: ${shapeOf(o)}`); }
  for (const a of performable(g).values()) { cov.see(`action:${a.key}`); cov.see(`option:action: ${shapeOf(a)}`); }
}

/** Tries one blocked choice of each new shape: it must be refused with a reason and change nothing. */
function probeBlocked(g: Game, probed: Set<string>): void {
  const tryOne = (m: Move, shape: string) => {
    if (probed.has(shape)) return;
    probed.add(shape);
    const fork = forkOf(g);
    if (attempt(fork, m)) fail('blocked-accepted', `a blocked choice was accepted: ${JSON.stringify(m)}`);
  };
  for (const a of g.availableActions()) if (a.blocked !== null) tryOne({ op: 'perform', id: a.id }, `action ${shapeOf(performable(g).get(a.id)!)}`);
  for (const item of g.inbox()) for (const o of item.options) if (o.blocked !== null) tryOne({ op: 'answer', item: item.id, option: o.id }, `${item.kind} ${shapeOf(actionBehind(g, { op: 'answer', item: item.id, option: o.id })!)}`);
}

/** Every query on the facade and the debugger: plain data, and the game stays exactly as it was. */
export function sweep(g: Game): void {
  const before = g.state;
  const text = saved(g);
  const q = (name: string, run: () => unknown) => {
    checkPlain(run(), name);
    if (g.state !== before) fail('query-changed-game', `${name} replaced the game state`);
  };
  const call = g as unknown as Record<string, (...a: unknown[]) => unknown>;
  // A new zero-argument query is picked up here by itself.
  const hidden = privateMethods();
  for (const n of methodNames()) {
    const f = (Game.prototype as unknown as Record<string, { length: number }>)[n]!;
    if (!hidden.has(n) && !MUTATORS.has(n) && f.length === 0 && n !== 'save') q(`${n}()`, () => call[n]!());
  }
  checkPlain(Game.options(), 'Game.options()');
  const year = g.status().year;
  const me = g.state.player.id;
  const film = g.state.films.count - 1;
  q('events(from)', () => g.events(Math.max(0, g.logSize() - 200)));
  q('trades(year)', () => g.trades(year - 1));
  q('tradeArticles(year)', () => g.tradeArticles(year - 1, 5));
  q('filmReviews(film)', () => g.filmReviews(film));
  q('findPeople(name)', () => g.findPeople(g.status().name));
  for (const kind of toolEnum('find', 'kind') as Parameters<Game['find']>[0][]) {
    q(`findFields(${kind})`, () => g.findFields(kind));
    q(`find(${kind})`, () => g.find(kind, {}, { limit: 3 }));
  }
  for (const id of [me, ...g.people().slice(0, 2).map((p) => p.id)]) q('person(id)', () => g.person(id));
  const dbg = g.debugger;
  for (const target of toolEnum('debug_inspect', 'target')) q(`debug inspect ${target}`, () => dbg.inspect(target as never, target === 'film' ? film : target === 'studio' ? 0 : me));
  const ownFilm = g.developmentSlate()[0]?.film ?? film;
  for (const topic of toolEnum('debug_explain', 'topic')) q(`debug explain ${topic}`, () => dbg.explain(topic as never, { scale: 'indie', film: ownFilm, fee: 1, budget: 25, script: 60, genre: 'drama' }));
  q('debug snapshotSave', () => dbg.snapshotSave('fuzz-a'));
  q('debug snapshotList', () => dbg.snapshotList());
  q('debug snapshotDiff', () => dbg.snapshotDiff('fuzz-a', 'fuzz-a'));
  if (saved(g) !== text) fail('query-changed-game', 'the queries changed the saved game in place');
}

/** After a debugger restore, every read must match a fresh load of the same save. */
function checkRestore(g: Game, ahead: number): void {
  const dbg = g.debugger;
  const then = saved(g);
  dbg.snapshotSave('fuzz-restore');
  for (let k = 0; k < ahead && !g.isOver(); k++) {
    for (const item of g.inbox()) if (g.inbox().some((i) => i.id === item.id)) g.answer(item.id, item.defaultOption);
    g.advance();
    g.status();
  }
  dbg.snapshotRestore('fuzz-restore');
  // The state and the reads that skip the history must be right. These are never tolerated.
  if (saved(g) !== then) fail('restore', 'a snapshot restore did not bring the saved state back');
  const fresh = Game.load(g.save());
  for (const read of ['inbox', 'availableActions', 'calendar', 'ledger'] as const) {
    if (JSON.stringify(g[read]()) !== JSON.stringify(fresh[read]())) fail('restore', `${read}() after a restore differs from a fresh load of the same state`);
  }
  for (const read of ['status', 'filmography', 'timeline', 'milestones', 'obituary'] as const) {
    if (JSON.stringify(g[read]()) !== JSON.stringify(fresh[read]())) fail('restore-stale-read', `${read}() after a snapshot restore differs from a fresh load of the same state`);
  }
}

/** Replays a move list on a new game. */
export function replay(options: CreateOptions, moves: readonly Move[]): Game {
  const g = Game.create(options);
  for (const m of moves) attempt(g, m);
  return g;
}

/** Plays a failure's moves again with the same checks. Returns what breaks, or null when nothing does now. */
export function reproduce(f: Failure): { rule: string; message: string; move: number } | null {
  let move = 0;
  try {
    const cov = new Coverage();
    const g = Game.create(f.options);
    const probed = new Set<string>();
    let twin: Game | null = null;
    checkState(g, cov);
    for (const m of f.moves) {
      probeBlocked(g, probed);
      move++;
      attempt(g, m);
      if (twin) attempt(twin, m);
      checkState(g, cov);
      if (f.rule === 'save-load' && move === f.twinAt) twin = Game.load(JSON.parse(saved(g)));
    }
    probeBlocked(g, probed);
    if (twin) sameGame(g, twin, 'save-load', 'a saved and loaded game plays on differently');
    sameGame(g, replay(f.options, f.moves), 'same-seed', 'the same seed and moves played a different game');
    return null;
  } catch (e) {
    return { rule: e instanceof Violation ? e.rule : 'crash', message: e instanceof Violation ? e.message : String((e as Error).stack ?? e), move };
  }
}

// ---- forcing rare states -------------------------------------------------------------------------

type Setup = (g: Game) => Move[];
const me = (g: Game) => g.state.player.id;
const patchMe = (g: Game, fields: Record<string, number>): Move => ({ op: 'patch', table: 'people', id: me(g), fields });
const famous = { heat: 95, prestige: 95, affection: 90, craft: 95, gift: 95, recognition: 100, cash: 400 };

/** Each profile forces a part of the state space, then the same generic walk runs from there. */
export const PROFILES: Record<string, Setup> = {
  plain: () => [],
  famous: (g) => [patchMe(g, famous)],
  broke: (g) => [patchMe(g, { cash: -3, floor: 0.9 })],
  old: (g) => [patchMe(g, { born: g.status().year - 62, heat: 70 })],
  // Directs: strong numbers, the director role, and every contact owes a favour.
  director: (g) => {
    const out: Move[] = [patchMe(g, { ...famous, role: g.state.people.get('role', me(g)) | 2 })];
    for (let k = 0; k < 24; k++) if (g.state.edges.get('other', me(g) * 24 + k) >= 0) out.push({ op: 'patch', table: 'edges', id: me(g) * 24 + k, fields: { owed: 1 } });
    return out;
  },
  // Owns one franchise, and directed an installment of another that a studio owns.
  franchise: (g) => {
    const out = PROFILES.director!(g);
    const w = g.state;
    const alive = Array.from({ length: w.franchises.count }, (_, k) => k).filter((k) => w.franchises.get('alive', k));
    if (alive[0] !== undefined) out.push({ op: 'patch', table: 'franchises', id: alive[0], fields: { playerOwned: 1 } });
    const film = Array.from({ length: w.films.count }, (_, f) => f).find((f) => alive.slice(1).includes(w.films.get('franchise', f)));
    if (film !== undefined) out.push({ op: 'patch', table: 'films', id: film, fields: { director: me(g) } });
    // The studio's other franchises cannot do without you as their lead: this is what a holdout needs.
    for (const k of alive.slice(1)) out.push({ op: 'patch', table: 'franchises', id: k, fields: { lead: me(g), indisp: 100 } });
    return out;
  },
};

// ---- choosing moves ------------------------------------------------------------------------------

function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Prefers what has been taken least, so anything new is tried first. */
function weighted<T>(r: () => number, items: T[], unit: (t: T) => string, cov: Coverage): T {
  const weights = items.map((t) => 1 / (1 + cov.count(unit(t))) ** 2);
  let x = r() * weights.reduce((a, b) => a + b, 0);
  return items[weights.findIndex((w) => (x -= w) <= 0)] ?? items[items.length - 1]!;
}

interface Choice { move: Move; units: string[] }

const answers = (g: Game, item: ReturnType<Game['inbox']>[number]): Choice[] => item.options.filter((o) => o.blocked === null).map((o) => {
  const move: Move = { op: 'answer', item: item.id, option: o.id };
  const a = actionBehind(g, move)!;
  return { move, units: [`option:${item.kind}: ${shapeOf(a)}`, `action:${a.key}`, `kind:${item.kind}`] };
});

/** Budgets to try in $M: nothing, the smallest there is, ordinary sizes, the biggest asked for, and far past it. */
const BUDGETS = [0, 0.001, 0.5, 2, 30, 120, 400, 100000];
// An action that takes an amount is judged at each amount, not at none: borrowing is blocked until you name one.
const performs = (g: Game): Choice[] => g.availableActions().flatMap((a) => {
  const x = performable(g).get(a.id);
  if (!x || (a.blocked !== null && !(x instanceof BudgetAction) && !(x instanceof OptionSource))) return [];
  const units = [`option:action: ${shapeOf(x)}`, `action:${x.key}`];
  // An action that takes a source is judged at each source, not at none: optioning is blocked until you name one.
  if (x instanceof OptionSource) return SOURCE_NAMES.filter((s) => g.preview(a.id, undefined, s).blocked === null).map((source) => ({ move: { op: 'perform' as const, id: a.id, source }, units: [...units, `source:${source}`] }));
  if (!(x instanceof BudgetAction)) return [{ move: { op: 'perform' as const, id: a.id }, units }];
  return BUDGETS.filter((b) => g.preview(a.id, b).blocked === null).map((budget) => ({ move: { op: 'perform' as const, id: a.id, budget }, units: [...units, `budget:${budget}`] }));
});

/** Moves for films the player directs: casting, shoot style and the facade's shortcut methods. */
function directing(g: Game, r: () => number): Move[] {
  const out: Move[] = [];
  const styles = Object.keys(SHOOT_STYLES);
  for (const p of g.projects().slice(0, 2)) {
    const others = g.people().filter((x) => x.alive);
    const who = r() < 0.5 || !others.length ? me(g) : others[Math.floor(r() * others.length)]!.id;
    out.push({ op: 'cast', film: p.film, billing: Math.floor(r() * 3), person: who });
    out.push({ op: 'style', film: p.film, style: styles[Math.floor(r() * styles.length)]! });
  }
  const offered = [...performable(g).values()] as unknown as { key: string; film: number; person?: number; from?: number }[];
  const polish = offered.find((a) => a.key === 'polish_script');
  if (polish) out.push({ op: 'call', method: 'polishScript', args: [polish.film] });
  const attach = offered.find((a) => a.key === 'attach_star');
  if (attach) out.push({ op: 'call', method: 'attachStar', args: [attach.film, (attach.person ?? attach.from)!] });
  const writer = offered.find((a) => a.key === 'hire_writer');
  if (writer) out.push({ op: 'call', method: 'hireWriter', args: [writer.film, writer.person!] });
  out.push({ op: 'call', method: 'developProject', args: [0.5] }, { op: 'call', method: 'selfFinanceFilm', args: [0.001] });
  return out;
}

/**
 * Extra leads on the film you direct. The usual parts fill first and only a name past them forces a rewrite (§14.11),
 * so one random casting a turn seldom gets there: these are named together, at prices the film can carry.
 */
function extraLeads(g: Game): Move[] {
  return g.projects().slice(0, 1).flatMap((p) => g.find('person', { role: 'actor', salary: { max: g.state.films.get('budget', p.film) / 10 } }, { sort: '-salary', limit: 5 })
    .rows.filter((x) => x.id !== me(g)).map((x): Move => ({ op: 'cast', film: p.film, billing: 0, person: Number(x.id) })));
}

const OPTIONAL_UNIT: Partial<Record<Move['op'], string>> = { cast: 'action:name_cast', style: 'action:shoot_style' };

export interface RunConfig {
  seeds: number[];
  profiles: string[];
  steps: number;
  /** Queries, save/load and restore checks run every this many steps. */
  every: number;
  /** How many untaken options one career may try in a throwaway copy of the game (new action classes are free). */
  forks: number;
  /** Replay every career to check the same seed plays the same game; otherwise only the first profile's. */
  replayAll: boolean;
}

/** How many steps a saved-and-loaded twin plays beside the game before the two are compared. */
const TWIN_STEPS = 8;

export const FAST: RunConfig = { seeds: [1], profiles: Object.keys(PROFILES), steps: 60, every: 30, forks: 30, replayAll: false };
export const DEEP: RunConfig = { seeds: [1, 2, 3, 4, 5, 6], profiles: Object.keys(PROFILES), steps: 220, every: 40, forks: 80, replayAll: true };

/** One career. Returns its failure, with the seed and moves that reproduce it, or null. */
export function career(seed: number, profile: string, cfg: RunConfig, cov: Coverage): Failure | null {
  const o = Game.options();
  const options: CreateOptions = {
    seed, size: 'small', warmupYears: 3,
    background: o.backgrounds[seed % o.backgrounds.length]!.key as CreateOptions['background'],
    ambition: o.ambitions[seed % o.ambitions.length]!.key,
  };
  const moves: Move[] = [];
  let twinFrom = 0;
  try {
    const g = Game.create(options);
    const r = prng(seed * 7919 + profile.length);
    const probed = new Set<string>();
    const forked = new Set<string>();
    let twin: Game | null = null;

    /** Applies a move to the game (and its saved-and-loaded twin) and checks the rules. */
    const play = (m: Move, optional = false): boolean => {
      moves.push(m);
      const act = m.op === 'perform' ? performable(g).get(m.id) : actionBehind(g, m);
      const kind = m.op === 'answer' ? g.state.player.inbox.find((i) => i.id === m.item)?.kind : undefined;
      const quarter = g.state.q;
      let ok = true;
      if (optional) ok = attempt(g, m); else applyMove(g, m);
      if (twin) attempt(twin, m);
      if (!ok) { moves.pop(); return false; }
      if (act) { cov.hit(`action:${act.key}`); cov.hit(`option:${kind ?? 'action'}: ${shapeOf(act)}`); }
      if (kind) cov.hit(`kind:${kind}`);
      const unit = OPTIONAL_UNIT[m.op];
      if (unit) cov.hit(unit);
      if (m.op === 'advance' && g.state.q === quarter && !g.isOver() && !g.inbox().length) fail('stuck', 'advance() did not move time and nothing is waiting for an answer');
      checkState(g, cov);
      return true;
    };

    /** Takes a choice in a copy of the game: reaches options the main walk passes by, even ones that end the life. */
    const fork = (c: Choice, base: Game = g, before: Move[] = []) => {
      const copy = forkOf(base);
      const mine = [...before, c.move];
      try {
        checkState(copy, cov);
        const act = c.move.op === 'perform' ? performable(copy).get(c.move.id) : actionBehind(copy, c.move);
        if (!act || !attempt(copy, c.move)) return;
        for (const u of c.units) cov.hit(u);
        checkState(copy, cov);
        for (let k = 0; k < 3 && !copy.isOver(); k++) {
          for (let n = 0, item = copy.inbox()[0]; item && n < 20; n++, item = copy.inbox()[0]) {
            const m: Move = { op: 'answer', item: item.id, option: item.defaultOption };
            mine.push(m);
            applyMove(copy, m);
          }
          mine.push({ op: 'advance' });
          applyMove(copy, { op: 'advance' });
          checkState(copy, cov);
        }
      } catch (e) {
        moves.push(...mine);
        throw e;
      }
    };

    /** Tries each option never taken before, in a copy. */
    const explore = (open: Choice[]) => {
      for (const c of open) {
        const [unit, action] = c.units as [string, string];
        const newClass = !cov.count(action) && !forked.has(action);
        if (cov.count(unit) || forked.has(unit) || !(newClass || forksLeft > 0)) continue;
        if (!newClass) forksLeft--;
        forked.add(unit).add(action);
        fork(c);
      }
    };

    /** A booking that clashes with what is being asked: random play almost never makes one. */
    const tryClash = (kind: string) => {
      if (forked.has(`clash:${kind}`)) return;
      forked.add(`clash:${kind}`);
      const copy = forkOf(g);
      const setup = patchMe(copy, { booked: 0xffff });
      try { applyMove(copy, setup); checkState(copy, cov); probeBlocked(copy, new Set()); } catch (e) { moves.push(setup); throw e; }
    };

    /**
     * An offered film becomes a sequel the studio cannot make without you: taking it raises the question a holdout
     * answers. Play almost never gets there. Every answer to what follows is tried in a further copy.
     */
    const trySequel = () => {
      const take = g.state.player.inbox.flatMap((i) => i.options).find((o) => o.key === 'take_role' && o.blocked(g.state) === null);
      const franchise = Array.from({ length: g.state.franchises.count }, (_, k) => k).find((k) => g.state.franchises.get('alive', k));
      if (!take || franchise === undefined || forked.has('sequel')) return;
      forked.add('sequel');
      const item = g.state.player.inbox.find((i) => i.options.includes(take))!;
      const film = g.state.cast.get('film', (take as unknown as { castRow: number }).castRow);
      const before: Move[] = [
        { op: 'patch', table: 'franchises', id: franchise, fields: { lead: me(g), indisp: 100, playerOwned: 0 } },
        { op: 'patch', table: 'films', id: film, fields: { franchise } },
        { op: 'answer', item: item.id, option: take.id },
      ];
      const copy = forkOf(g);
      try { for (const m of before) applyMove(copy, m); checkState(copy, cov); } catch (e) { moves.push(...before); throw e; }
      for (const i of copy.inbox()) for (const c of answers(copy, i)) if (!cov.count(c.units[0]!)) fork(c, copy, before);
    };

    /**
     * A lead in a studio's sequel, in the genre that sells the most toys this world, offered to someone with standing:
     * the deal then offers merchandising points (mogul-features step 4). Every answer to the deal is tried in a copy.
     */
    const tryMerch = () => {
      if (forked.has('merch')) return;
      const w = g.state;
      const take = w.player.inbox.flatMap((i) => i.options).find((o) => o.key === 'take_role' && o.blocked(w) === null && w.cast.get('billing', (o as unknown as { castRow: number }).castRow) <= 1);
      const franchise = Array.from({ length: w.franchises.count }, (_, k) => k).find((k) => w.franchises.get('alive', k) && w.franchises.get('lead', k) !== me(g));
      if (!take || franchise === undefined) return;
      forked.add('merch');
      const toys = GENRES.map((_, i) => i).sort((a, b) => genreTrait(w.seed, 'merchAppeal', b) - genreTrait(w.seed, 'merchAppeal', a))[0]!;
      const item = w.player.inbox.find((i) => i.options.includes(take))!;
      const film = w.cast.get('film', (take as unknown as { castRow: number }).castRow);
      const before: Move[] = [
        patchMe(g, famous),
        { op: 'patch', table: 'franchises', id: franchise, fields: { playerOwned: 0 } },
        { op: 'patch', table: 'films', id: film, fields: { franchise, genre: toys, kind: KINDS.indexOf('sequel') } },
        { op: 'answer', item: item.id, option: take.id },
      ];
      const copy = forkOf(g);
      try { for (const m of before) applyMove(copy, m); checkState(copy, cov); } catch (e) { moves.push(...before); throw e; }
      for (const i of copy.inbox()) for (const c of answers(copy, i)) if (!cov.count(c.units[0]!)) fork(c, copy, before);
    };

    checkState(g, cov);
    for (const m of PROFILES[profile]!(g)) play(m);
    let forksLeft = cfg.forks;

    for (let step = 0; step < cfg.steps && !g.isOver(); step++) {
      probeBlocked(g, probed);

      explore(performs(g));
      for (let n = 0, item = g.inbox()[0]; item && n < 30 && !g.isOver(); n++, item = g.inbox()[0]) {
        // Here, not once a step: one answer can raise the next question at once.
        tryClash(item.kind);
        trySequel();
        tryMerch();
        const choices = answers(g, item);
        if (!choices.length) fail('dead-end', `${item.kind} ${item.id} has no open option`);
        explore(choices);
        play(weighted(r, choices, (c) => c.units[0]!, cov).move);
      }
      if (g.isOver()) break;

      if (r() < 0.45) {
        // Ending the life is tried in a fork only, so the walk goes on.
        const choices = performs(g).filter((c) => !c.units.includes('action:retire'));
        if (choices.length) play(weighted(r, choices, (c) => c.units[0]!, cov).move);
      }
      if (!cov.count('action:rewrite_script')) for (const m of extraLeads(g)) play(m, true);
      const extra = directing(g, r);
      // A facade method not yet called goes first.
      const fresh = extra.find((m) => m.op === 'call' && !cov.count(`method:${m.method}`));
      if (fresh || r() < 0.5) play(fresh ?? extra[Math.floor(r() * extra.length)]!, true);
      if (r() < 0.08) play({ op: 'stance', key: o.stances[Math.floor(r() * o.stances.length)]!.key });
      if (r() < 0.08) play({ op: 'spending', k: [-5, Number.NaN, 0, 60, 200, 1000, 1e9][Math.floor(r() * 7)]! }, true);

      if (twin && step % cfg.every === 5 + TWIN_STEPS) {
        sameGame(g, twin, 'save-load', `a game saved and loaded after move ${twinFrom} plays on differently`);
        twin = null;
      }
      if (step % cfg.every === 5) {
        play({ op: 'sweep' });
        play({ op: 'restore', ahead: 3 });
        twinFrom = moves.length;
        twin = Game.load(JSON.parse(saved(g)));
      }
      play({ op: 'advance' });
    }

    play({ op: 'sweep' });
    if (twin) sameGame(g, twin, 'save-load', `a game saved and loaded after move ${twinFrom} plays on differently`);
    if (cfg.replayAll || profile === cfg.profiles[0]) sameGame(g, replay(options, moves), 'same-seed', 'the same seed and moves played a different game');
    return null;
  } catch (e) {
    const v = e as Error;
    return { rule: e instanceof Violation ? e.rule : 'crash', message: e instanceof Violation ? v.message : String(v.stack ?? v), options, moves, twinAt: twinFrom };
  }
}

function sameGame(a: Game, b: Game, rule: string, message: string): void {
  const x = saved(a);
  const y = saved(b);
  if (x === y) return;
  let i = 0;
  while (x[i] === y[i]) i++;
  fail(rule, `${message}; saves differ at "${x.slice(Math.max(0, i - 80), i + 40)}"`);
}

// ---- the MCP surface -----------------------------------------------------------------------------

type Tool = (typeof TOOLS)[number];
const props = (t: Tool) => (t.inputSchema.properties ?? {}) as Record<string, { type?: string; enum?: string[] }>;
const enumsOf = (t: Tool): [string, string[]][] => Object.entries(props(t)).filter(([, p]) => p.enum).map(([n, p]) => [n, p.enum!]);
function toolEnum(tool: string, param: string): string[] {
  const t = TOOLS.find((x) => x.name === tool);
  return (t && props(t)[param]?.enum) || fail('crash', `fuzz: ${tool}.${param} has no enum any more`);
}

export interface McpCall { tool: string; args: Record<string, unknown> }

/**
 * Calls every tool, and every value of every enum parameter, with arguments built from its schema and the live game.
 * A unit is reached only when a call succeeds. A new tool is picked up by itself; if its arguments cannot be built,
 * it stays unreached and is reported.
 */
export function mcpSweep(cov: Coverage, rounds = 3): Failure | null {
  const log: McpCall[] = [];
  const options: CreateOptions = { seed: 77, background: 'industry_family' as never, ambition: 'voice', size: 'small' };
  let rpc = 0;
  const raw = (tool: string, args: Record<string, unknown>) => {
    log.push({ tool, args });
    const res = handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name: tool, arguments: args } }) as { isError?: boolean; content: { text: string }[] };
    return { error: res.isError === true, text: res.content[0]!.text };
  };
  const json = (tool: string, args: Record<string, unknown>): any => { const r = raw(tool, args); return r.error ? fail('mcp', `${tool}: ${r.text}`) : JSON.parse(r.text); };
  const dir = new URL('../.fuzz/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  const file = fileURLToPath(new URL('mcp-save.json', dir));
  const probe = file.replace('mcp-save', 'mcp-probe');

  try {
    // A real session starts with some groups hidden: enable_tools must bring back every tool.
    const names = () => (handle({ jsonrpc: '2.0', id: 0, method: 'tools/list' }) as { tools: Tool[] }).tools.map((t) => t.name);
    server.lazy('');
    try {
      if (!names().includes('enable_tools')) fail('mcp', 'enable_tools is not listed while groups are hidden');
      const on = raw('enable_tools', { group: 'all' });
      const lost = TOOLS.filter((t) => !names().includes(t.name)).map((t) => t.name);
      if (on.error || lost.length) fail('mcp', `enable_tools all left out: ${lost.join(', ') || on.text}`);
      cov.hit('tool:enable_tools');
    } finally { server.enableAll(); }
    const tools = (handle({ jsonrpc: '2.0', id: 0, method: 'tools/list' }) as { tools: Tool[] }).tools;
    for (const t of TOOLS) if (!tools.some((x) => x.name === t.name)) fail('mcp', `tool ${t.name} is not listed`);
    // Every starting point the schema offers.
    const start = TOOLS.find((t) => t.name === 'new_game')!;
    for (const [param, values] of enumsOf(start)) {
      for (const v of values) {
        if (`tool:new_game.${param}=${v}` in EXEMPT) continue;
        const args: Record<string, unknown> = { seed: 5, background: 'drama_school', ambition: 'work', size: 'small', warmup_years: 1, [param]: v };
        if (v === 'custom') args.custom = { age: 24, training: 2, talent: 2, fame: 2, money: 2, connections: 2 };
        const r = raw('new_game', args);
        if (r.error) continue;
        if (BAD_TEXT.test(r.text)) fail('bad-text', `new_game ${param}=${v}: ${r.text.slice(0, 300)}`);
        cov.hit(`tool:new_game.${param}=${v}`);
        json('close_game', { game_id: JSON.parse(r.text).game_id });
      }
    }
    const newGame = () => json('new_game', { seed: options.seed, background: options.background, ambition: options.ambition, size: 'small' }).game_id as string;
    const id = newGame();
    cov.hit('tool:new_game');
    const state = (g: string) => { json('save_game', { game_id: g, path: probe }); return readFileSync(probe, 'utf-8'); };
    // A director with money and favours owed can reach the directing tools.
    const player = json('debug_inspect', { game_id: id, target: 'player' }).id as number;
    json('debug_patch', { game_id: id, table: 'people', id: player, fields: { ...famous, role: 3 } });

    const live = () => {
      const look = json('look', { game_id: id, full: true });
      const item = look.inbox?.[0];
      const projects = json('my_projects', { game_id: id }).projects ?? [];
      const slate = json('development_slate', { game_id: id }).slate ?? [];
      const people = json('history', { game_id: id, view: 'people', full: true });
      return {
        item_id: item?.id, option_id: item?.defaultOption,
        action_id: (look.actions as { id: string; blocked: string | null }[]).find((a) => !a.blocked && /^(develop:project|pitch|small):/.test(a.id))?.id,
        film: projects[0]?.film ?? slate[0]?.film ?? 0,
        person_id: (people.items ?? people.rows ?? [])[0]?.id ?? player,
      };
    };

    /** Performs the open directing actions until a film of ours is casting: the directing tools need one. */
    const castingFilm = (): boolean => {
      const tried = new Set<string>();
      for (let n = 0; n < 40; n++) {
        if (json('my_projects', { game_id: id }).total > 0) return true;
        const look = json('look', { game_id: id, full: true });
        const item = look.inbox?.[0];
        if (item) { json('answer', { game_id: id, item_id: item.id, option_id: item.defaultOption }); continue; }
        const next = (look.actions as { id: string; group: string; blocked: string | null }[]).find((a) => !a.blocked && a.group === 'directing' && !tried.has(a.id));
        // The actions that make a film of your size also take an amount; the rest refuse one. Optioning also takes a source.
        if (next) { tried.add(next.id); json('perform', { game_id: id, action_id: next.id, ...(/^pitch$|^develop:project$|self_finance/.test(next.id) ? { budget: 2 } : {}), ...(/^develop:option:/.test(next.id) ? { source: 'novel' } : {}) }); continue; }
        tried.clear();
        json('debug_patch', { game_id: id, table: 'people', id: player, fields: famous });
        json('advance', { game_id: id });
      }
      return false;
    };

    const build = (t: Tool, param: string, p: { type?: string; enum?: string[] }, now: ReturnType<typeof live>): unknown => {
      if (p.enum) return p.enum[0];
      const known: Record<string, unknown> = {
        game_id: id, item_id: now.item_id, option_id: now.option_id, action_id: now.action_id, film: now.film, person: player, person_id: now.person_id,
        path: file, name: 'a', name_b: 'fuzz', billing: 0, thousands: 120, stage: 'released', kind: 'released', metric: 'cash', value: 0, max_quarters: 2,
        fields: { craft: 90 }, id: player, group: 'all',
      };
      if (t.name === 'debug_snapshot' && param === 'name') return 'fuzz';
      return param in known ? known[param] : p.type === 'integer' || p.type === 'number' ? 1 : p.type === 'boolean' ? true : p.type === 'string' ? 'fuzz' : undefined;
    };

    for (let round = 0; round < rounds; round++) {
      for (const t of TOOLS) {
        if (t.name === 'new_game') continue;
        const required = (t.inputSchema.required ?? []) as string[];
        const variants: [string, string][] = enumsOf(t).flatMap(([p, vs]) => vs.map((v) => [p, v] as [string, string]));
        for (const variant of variants.length ? variants : [null]) {
          const unit = variant ? `tool:${t.name}.${variant[0]}=${variant[1]}` : `tool:${t.name}`;
          if (round > 0 && cov.count(unit)) continue;
          if ('film' in props(t) && required.includes('film')) castingFilm();
          const now = live();
          const args: Record<string, unknown> = {};
          const wanted = new Set([...required, ...(variant ? [variant[0]] : [])]);
          // Optional arguments a variant may need.
          for (const extra of ['name', 'name_b', 'film', 'stage', 'kind', 'metric', 'value', 'max_quarters', 'id', 'person']) if (extra in props(t)) wanted.add(extra);
          for (const param of wanted) args[param] = build(t, param, props(t)[param] ?? {}, now);
          if (variant) args[variant[0]] = variant[1];
          if (t.name === 'debug_inspect') args.id = ({ film: now.film, studio: 0 } as Record<string, number>)[String(args.target)] ?? player;
          if (t.name === 'debug_patch') Object.assign(args, { table: variant?.[1], id: variant?.[1] === 'people' ? player : 0, fields: variant?.[1] === 'films' ? { script: 70 } : variant?.[1] === 'studios' ? { cash: 100 } : variant?.[1] === 'edges' ? { owed: 1 } : { craft: 90 } });
          if (required.some((p) => args[p] === undefined)) continue; // not buildable in this state; a later round may manage
          if (t.name === 'close_game') args.game_id = newGame();
          if (t.name === 'load_game') json('save_game', { game_id: id, path: file });
          const query = !MUTATING_TOOLS.has(t.name) && typeof args.game_id === 'string';
          const before = query ? state(id) : '';
          const res = raw(t.name, args);
          if (BAD_TEXT.test(res.text)) fail('bad-text', `${t.name} reply: ${res.text.slice(Math.max(0, res.text.search(BAD_TEXT) - 80), res.text.search(BAD_TEXT) + 80)}`);
          if (res.error && !res.text.trim()) fail('no-reason', `${t.name} failed without a reason`);
          if (res.error && /Cannot (read|set)|is not a function|is not iterable/.test(res.text)) fail('crash', `${t.name}: ${res.text}`);
          if (query && state(id) !== before) fail('query-changed-game', `MCP ${t.name} changed the game`);
          if (res.error) continue;
          cov.hit(unit);
          cov.hit(`tool:${t.name}`);
        }
      }
      json('advance', { game_id: id });
    }
    return null;
  } catch (e) {
    return { rule: e instanceof Violation ? e.rule : 'crash', message: String((e as Error).stack ?? e), options, moves: log.slice(-40) as unknown as Move[] };
  }
}

// ---- the run -------------------------------------------------------------------------------------

export interface Report {
  failures: Failure[];
  known: { why: string; count: number }[];
  /** Never reached, not exempt. These fail the run. */
  gaps: string[];
  /** Offered but never taken. These fail a deep run only. */
  optionGaps: string[];
  stale: string[];
  cov: Coverage;
}

export function run(cfg: RunConfig, log: (line: string) => void = () => {}, mcp = true): Report {
  const cov = new Coverage();
  declare(cov);
  const found: Failure[] = [];
  knownSeen.clear();
  const add = (f: Failure | null) => {
    if (!f) return;
    // One report per distinct failure: ids and numbers differ between careers.
    if (!found.some((x) => x.rule === f.rule && x.message.replace(/\d+/g, '#').slice(0, 160) === f.message.replace(/\d+/g, '#').slice(0, 160))) found.push(f);
  };
  counting(cov, () => {
    for (const seed of cfg.seeds) {
      cfg.profiles.forEach((profile, i) => {
        const t = performance.now();
        const f = career(seed * 100 + i, profile, cfg, cov);
        add(f);
        log(`seed ${seed * 100 + i} ${profile}: ${f ? `FAIL ${f.rule}` : 'ok'} (${((performance.now() - t) / 1000).toFixed(0)} s)`);
      });
    }
    if (mcp) add(mcpSweep(cov));
  });
  const hidden = privateMethods();
  for (const n of hidden) cov.exists.delete(`method:${n}`);
  const missing = cov.unreached().filter((u) => !(u in EXEMPT));
  return {
    failures: found,
    known: [...knownSeen].map(([why, count]) => ({ why, count })),
    gaps: missing.filter((u) => !u.startsWith('option:')),
    optionGaps: missing.filter((u) => u.startsWith('option:')),
    stale: Object.keys(EXEMPT).filter((u) => cov.count(u)),
    cov,
  };
}

export function describeFailure(f: Failure): string {
  return `FAIL [${f.rule}] ${f.message}\n  game: ${JSON.stringify(f.options)}\n  moves (${f.moves.length}): ${JSON.stringify(f.moves)}`;
}

function main(argv: string[]): void {
  const value = (name: string) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const again = value('replay');
  if (again) {
    const f = JSON.parse(readFileSync(again, 'utf-8')) as Failure;
    const now = reproduce(f);
    if (now) { console.log(`reproduced at move ${now.move}/${f.moves.length}: [${now.rule}] ${now.message}`); process.exitCode = 1; }
    else console.log(`replayed ${f.moves.length} moves: no failure (the original was [${f.rule}])`);
    return;
  }
  const deep = argv.includes('--deep');
  const base = deep ? DEEP : FAST;
  const offset = Number(value('seed') ?? 0);
  const t0 = performance.now();
  const r = run({ ...base, seeds: base.seeds.map((s) => s + offset) }, (l) => console.log(l));
  const total = r.cov.exists.size;
  console.log(`\ncoverage: ${total - r.cov.unreached().length} of ${total} units reached, in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  for (const [u, why] of Object.entries(EXEMPT)) console.log(`  exempt ${u}: ${why}`);
  for (const k of KNOWN) if (!r.known.some((x) => x.why === k.why)) console.log(`  STALE known issue, not seen in this run (remove it from KNOWN if it is fixed): ${k.why}`);
  for (const k of r.known) console.log(`  KNOWN (${k.count}x): ${k.why}`);
  for (const u of r.stale) console.log(`  STALE exemption, it is reached now: ${u}`);
  for (const u of r.gaps) console.log(`  NEVER REACHED ${u}`);
  for (const u of r.optionGaps) console.log(`  ${deep ? 'NEVER REACHED' : 'not taken'} ${u}`);
  r.failures.forEach((f, i) => {
    const name = `fuzz-repro${i ? `-${i + 1}` : ''}.json`;
    const dir = new URL('../.fuzz/', import.meta.url);
    mkdirSync(dir, { recursive: true });
    writeFileSync(new URL(name, dir), JSON.stringify(f));
    console.log(`\n${describeFailure(f).slice(0, 3000)}\n  replay: npm run fuzz -- --replay=.fuzz/${name}${f.moves.some((m) => !('op' in m)) ? ' (MCP calls: not replayable, listed above)' : ''}`);
  });
  const bad = r.failures.length + r.gaps.length + (deep ? r.optionGaps.length : 0);
  console.log(bad ? `\nFUZZ FAILED: ${r.failures.length} broken rules, ${r.gaps.length + (deep ? r.optionGaps.length : 0)} never reached` : '\nFUZZ OK');
  if (bad) process.exitCode = 1;
}

// vite-node drops the script path from argv, so the only other importer, the test, is told apart by VITEST.
if (!process.env.VITEST) main(process.argv.slice(2));
