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
import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync } from 'node:fs';
import { Game, type SaveFile } from '../src/game/index.ts';
import { SHOOT_STYLES, type ShootStyleKey } from '../src/director/shoot_style.ts';

const PROTOCOL = '2024-11-05';
const INSTRUCTIONS = `Callback is a Hollywood life sim: you play one actor (and maybe director) from their twenties to 90.
How a turn works:
  1. options, then new_game (a preset background, or "custom" to spend points on your own start), then look. The hub shows age, standing, money, the calendar (your next quarters), your stance
     (what free quarters do), the inbox (people asking you something) and actions (things you can choose to do).
  2. Answer every inbox item with answer(item_id, option_id). Unanswered items take their default.
  3. Optionally perform(action_id) (small work, find an agent, pitch a film...) or set_stance.
  4. advance moves time forward. It stops early when someone asks you something.
  5. history shows your films, timeline, roads not taken and people. obituary at the end.
Play it as a story: describe what happens in plain words, and ask the player before every choice.`;

export interface Tool { name: string; description: string; inputSchema: Record<string, unknown>; run: (a: Record<string, any>) => unknown }

const games = new Map<string, Game>();
let nextId = 1;

function game(id: unknown): Game {
  const g = games.get(String(id));
  if (!g) throw new Error(`no game ${JSON.stringify(id)}; active: ${[...games.keys()].join(', ') || 'none'}`);
  return g;
}

/** Everything a player needs to see between turns: the hub (ux/02), as plain data. */
function hub(g: Game, compact = false) {
  if (!compact) return { status: g.status(), ledger: g.ledger(), calendar: g.calendar(), stance: g.stance(), inbox: g.inbox(), actions: g.availableActions() };
  return compactHub(g);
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

/** Tools that return the hub also take `compact` (see compactHub). */
const HUB_TOOLS = new Set(['new_game', 'look', 'answer', 'perform', 'cast', 'set_shoot_style', 'set_spending', 'advance', 'load_game']);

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
      const id = `g${nextId++}`;
      games.set(id, g);
      return { game_id: id, seed, ...hub(g, a.compact === true) };
    },
  },
  {
    name: 'look',
    description: 'The hub: status, calendar, stance, inbox (things waiting on you) and available actions.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => hub(game(a.game_id), a.compact === true),
  },
  {
    name: 'answer',
    description: 'Answer an inbox item with one of its options. Returns what happened and the updated hub.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), item_id: str('Inbox item id.'), option_id: str('Option id from that item.') }, required: ['game_id', 'item_id', 'option_id'] },
    run: (a) => { const g = game(a.game_id); const news = g.answer(a.item_id, a.option_id); return { news, ...hub(g, a.compact === true) }; },
  },
  {
    name: 'perform',
    description: 'Do one of the available actions (small work, find an agent, pitch a film, call in a favour...).',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), action_id: str('Action id from look().actions.') }, required: ['game_id', 'action_id'] },
    run: (a) => { const g = game(a.game_id); const news = g.perform(a.action_id); return { news, ...hub(g, a.compact === true) }; },
  },
  {
    name: 'find_person',
    description: 'Find people by name. Names repeat, so every match comes back with its id, role, age and whether they are alive. Use an id with cast().',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), name: str('Part or all of a name.') }, required: ['game_id', 'name'] },
    run: (a) => ({ people: game(a.game_id).findPeople(String(a.name)) }),
  },
  {
    name: 'my_projects',
    description: 'Films you direct that are still casting, with the part slots and who holds each. Use the film id with cast().',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => ({ projects: game(a.game_id).projects() }),
  },
  {
    name: 'cast',
    description: 'Name anyone alive for a part in a film you direct while it is casting. billing: 0 lead, 1 supporting, 2 small part. You can name yourself. The named person decides for themselves when casting runs; you always say yes.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), film: { type: 'integer', description: 'Film id from my_projects.' }, billing: { type: 'integer', minimum: 0, maximum: 2 }, person: { type: 'integer', description: 'Person id from find_person.' }, salary: { type: 'number', description: 'Optional salary offer, in $M. Default is their standard fee. Added to the film budget when they sign.' } }, required: ['game_id', 'film', 'billing', 'person'] },
    run: (a) => { const g = game(a.game_id); const news = g.castNamed(Number(a.film), Number(a.billing), Number(a.person), a.salary === undefined ? undefined : Number(a.salary)); return { news, ...hub(g, a.compact === true) }; },
  },
  {
    name: 'set_shoot_style',
    description: 'Set a shoot style for a film you direct (§14.3).',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), film: { type: 'integer', description: 'Film id from my_projects.' }, style: str('Shoot style key.', { enum: Object.keys(SHOOT_STYLES) }) }, required: ['game_id', 'film', 'style'] },
    run: (a) => { const g = game(a.game_id); const news = g.setShootStyle(Number(a.film), a.style as ShootStyleKey); return { news, ...hub(g, a.compact === true) }; },
  },
  {
    name: 'development_slate',
    description: 'Projects you direct currently in development hell (§14.2), showing momentum words, package strength, difficulty, and greenlight probability.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => ({ slate: game(a.game_id).developmentSlate() }),
  },
  {
    name: 'set_spending',
    description: 'Set how much you spend a year, in thousands of dollars: from $60K up to $1,000K. The amount is fixed until you change it, and a higher spend gives a small bonus to heat, prestige and notoriety. You cannot raise it while you owe money.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), thousands: { type: 'number', description: 'Yearly spending, in thousands of dollars.' } }, required: ['game_id', 'thousands'] },
    run: (a) => { const g = game(a.game_id); const news = g.setSpending(a.thousands); return { news, ...hub(g, a.compact === true) }; },
  },
  {
    name: 'set_stance',
    description: 'Choose what your free quarters do: keep auditioning, take side work, or lie low.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), stance: str('Stance key.', { enum: opts.stances.map((s) => s.key) }) }, required: ['game_id', 'stance'] },
    run: (a) => { const g = game(a.game_id); g.setStance(a.stance); return { stance: g.stance() }; },
  },
  {
    name: 'advance',
    description: 'Let time pass. Stops as soon as someone asks you something, at a year-end Recap, or when the life ends. Unanswered inbox items take their defaults.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), steps: { type: 'integer', description: 'How many advances to try (default 1, max 40). Stops early if the inbox fills.' } }, required: ['game_id'] },
    run: (a) => {
      const g = game(a.game_id);
      const steps = Math.max(1, Math.min(40, Number.isInteger(a.steps) ? a.steps : 1));
      const news: unknown[] = [];
      const recaps: unknown[] = [];
      let over = false;
      for (let i = 0; i < steps; i++) {
        const out = g.advance();
        news.push(...out.news);
        if (out.recap) recaps.push(out.recap);
        over = out.over;
        if (over || g.inbox().length > 0) break;
      }
      return { news, recaps, over, ...hub(g, a.compact === true) };
    },
  },
  {
    name: 'history',
    description: 'Look back over the career (never asks anything): films, timeline, road (roles passed on and what became of them), people, eras, trades, milestones, or events.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        view: str('Which view.', { enum: ['films', 'timeline', 'road', 'people', 'eras', 'trades', 'milestones', 'events'] }),
        year: { type: 'integer', description: 'Optional calendar year for trades view.' },
        format: str('Optional format for trades: "headlines" (default) or "articles" (rich trade press pieces with review digests, feuds, and rumors).', { enum: ['headlines', 'articles'] }),
      },
      required: ['game_id', 'view'],
    },
    run: (a) => {
      const g = game(a.game_id);
      switch (a.view) {
        case 'films': return g.filmography();
        case 'timeline': return g.timeline();
        case 'road': return g.roadNotTaken();
        case 'people': return g.people();
        case 'eras': return g.eras();
        case 'trades': return a.format === 'articles' ? g.tradeArticles(a.year) : g.trades(a.year);
        case 'milestones': return g.milestones();
        case 'events': return g.events();
        default: throw new Error(`unknown view ${a.view}`);
      }
    },
  },
  {
    name: 'person',
    description: 'Everything you know about one person in the world (their career, your history together).',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), person_id: { type: 'integer', description: 'Person id from history(people) or status().people.' } }, required: ['game_id', 'person_id'] },
    run: (a) => game(a.game_id).person(a.person_id),
  },
  {
    name: 'obituary',
    description: 'The life, judged against what you wanted. Available any time; final once the life is over.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => game(a.game_id).obituary(),
  },
  {
    name: 'debug_inspect',
    description: 'Debugger tool to inspect deep state of any entity or subsystem: player, person, film, studio, world, or network (contacts).',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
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
        game_id: str('Game id.'),
        topic: str('Formula topic to explain.', { enum: ['pitch', 'development', 'negotiation', 'box_office'] }),
        scale: str('Scale for pitch breakdown (micro, indie, prestige, studio, tentpole).'),
        film: { type: 'integer', description: 'Film id for development or box office breakdown.' },
        fee: { type: 'number', description: 'Fee for negotiation breakdown.' },
        budget: { type: 'number', description: 'Budget for negotiation or box office breakdown.' },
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
        game_id: str('Game id.'),
        condition: str('Breakpoint condition type.', { enum: ['inbox', 'offer', 'directing_offer', 'film_stage', 'event', 'metric', 'director_jail'] }),
        kind: str('Event kind for event breakpoint (e.g. won, nominated, festival_premiere, studio_expectation).'),
        film: { type: 'integer', description: 'Film id for film_stage breakpoint.' },
        stage: str('Target stage name for film_stage breakpoint (casting, booked, shooting, post, released, dead, development).'),
        metric: str('Metric name for metric breakpoint (cash, heat, prestige, craft).'),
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
    description: 'Debugger time-travel machine: save, restore, list, or diff named in-memory game state snapshots to explore divergent branches or test changes.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        action: str('Snapshot action.', { enum: ['save', 'restore', 'list', 'diff'] }),
        name: str('Snapshot name.'),
        name_b: str('Second snapshot name for diff action.'),
      },
      required: ['game_id', 'action'],
    },
    run: (a) => {
      const dbg = game(a.game_id).debugger;
      switch (a.action) {
        case 'save':
          if (!a.name) throw new Error('Snapshot name required to save');
          return dbg.snapshotSave(String(a.name));
        case 'restore':
          if (!a.name) throw new Error('Snapshot name required to restore');
          return dbg.snapshotRestore(String(a.name));
        case 'list':
          return { snapshots: dbg.snapshotList() };
        case 'diff':
          if (!a.name || !a.name_b) throw new Error('Both name and name_b required for diff');
          return dbg.snapshotDiff(String(a.name), String(a.name_b));
        default:
          throw new Error(`Unknown snapshot action: ${a.action}`);
      }
    },
  },
  {
    name: 'debug_patch',
    description: 'Debugger surgical mutator: patch arbitrary fields on any entity in people, films, studios, or edges tables.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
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
    description: 'Save a game to a JSON file.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), path: str('File path to write.') }, required: ['game_id', 'path'] },
    run: (a) => { writeFileSync(a.path, JSON.stringify(game(a.game_id).save())); return { saved: a.path }; },
  },
  {
    name: 'load_game',
    description: 'Load a game saved with save_game.',
    inputSchema: { type: 'object', properties: { path: str('File path to read.') }, required: ['path'] },
    run: (a) => {
      const g = Game.load(JSON.parse(readFileSync(a.path, 'utf-8')) as SaveFile);
      const id = `g${nextId++}`;
      games.set(id, g);
      return { game_id: id, ...hub(g, a.compact === true) };
    },
  },
  {
    name: 'list_games',
    description: 'Games held by this server.',
    inputSchema: { type: 'object', properties: {} },
    run: () => [...games.entries()].map(([id, g]) => { const s = g.status(); return { game_id: id, name: s.name, age: s.age, over: g.isOver() }; }),
  },
  {
    name: 'close_game',
    description: 'Forget a game and free its memory.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => { game(a.game_id); games.delete(String(a.game_id)); return { closed: a.game_id }; },
  },
];

for (const t of TOOLS) {
  if (HUB_TOOLS.has(t.name)) {
    (t.inputSchema.properties as Record<string, unknown>).compact = { type: 'boolean', description: 'Return the same information in fewer tokens: empty values left out (a missing key means none), calendar as short lines, actions grouped by category, blocked actions grouped by reason, no indentation. Default false.' };
  }
}

const byName = new Map(TOOLS.map((t) => [t.name, t]));

function handle(msg: any): unknown {
  switch (msg.method) {
    case 'initialize':
      return { protocolVersion: msg.params?.protocolVersion ?? PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'callback-ts', version: '0.1.0' }, instructions: INSTRUCTIONS };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
    case 'tools/call': {
      const tool = byName.get(msg.params?.name);
      if (!tool) return { isError: true, content: [{ type: 'text', text: `unknown tool ${msg.params?.name}` }] };
      try {
        const result = tool.run(msg.params?.arguments ?? {});
        // A compact reply is printed without indentation; the indent alone is a large share of a full reply.
        const indent = (msg.params?.arguments as { compact?: boolean } | undefined)?.compact === true ? undefined : 1;
        return { content: [{ type: 'text', text: JSON.stringify(result, null, indent) }] };
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }] };
      }
    }
    default:
      throw Object.assign(new Error(`method not found: ${msg.method}`), { code: -32601 });
  }
}

export { TOOLS, handle };

function send(obj: unknown): void {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('engine/mcp/server.ts')) {
  createInterface({ input: process.stdin }).on('line', (line) => {
    if (!line.trim()) return;
    let msg: any;
    try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
    if (msg.id === undefined || msg.id === null) return; // a notification (e.g. notifications/initialized): no reply
    try {
      send({ jsonrpc: '2.0', id: msg.id, result: handle(msg) });
    } catch (e: any) {
      send({ jsonrpc: '2.0', id: msg.id, error: { code: e?.code ?? -32603, message: e?.message ?? String(e) } });
    }
  });
  process.stderr?.write('callback-ts MCP server ready\n');
}
