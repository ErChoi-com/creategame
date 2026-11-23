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
import { CREW_LABELS } from '../src/director/crew.ts';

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
function hub(g: Game) {
  return { status: g.status(), calendar: g.calendar(), stance: g.stance(), inbox: g.inbox(), actions: g.availableActions() };
}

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
      return { game_id: id, seed, ...hub(g) };
    },
  },
  {
    name: 'look',
    description: 'The hub: status, calendar, stance, inbox (things waiting on you) and available actions.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => hub(game(a.game_id)),
  },
  {
    name: 'answer',
    description: 'Answer an inbox item with one of its options. Returns what happened and the updated hub.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), item_id: str('Inbox item id.'), option_id: str('Option id from that item.') }, required: ['game_id', 'item_id', 'option_id'] },
    run: (a) => { const g = game(a.game_id); const news = g.answer(a.item_id, a.option_id); return { news, ...hub(g) }; },
  },
  {
    name: 'perform',
    description: 'Do one of the available actions (small work, find an agent, pitch a film, call in a favour...).',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), action_id: str('Action id from look().actions.') }, required: ['game_id', 'action_id'] },
    run: (a) => { const g = game(a.game_id); const news = g.perform(a.action_id); return { news, ...hub(g) }; },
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
    run: (a) => { const g = game(a.game_id); const news = g.castNamed(Number(a.film), Number(a.billing), Number(a.person), a.salary === undefined ? undefined : Number(a.salary)); return { news, ...hub(g) }; },
  },
  {
    name: 'shoot_styles',
    description: 'List the five director shoot styles (heavy coverage, long master takes, dozens of takes, improvisation, lean and fast) and their trade-offs (§14.3).',
    inputSchema: { type: 'object', properties: {} },
    run: () => Object.values(SHOOT_STYLES),
  },
  {
    name: 'set_shoot_style',
    description: 'Set a shoot style for a film you direct (§14.3).',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), film: { type: 'integer', description: 'Film id from my_projects.' }, style: str('Shoot style key.', { enum: Object.keys(SHOOT_STYLES) }) }, required: ['game_id', 'film', 'style'] },
    run: (a) => { const g = game(a.game_id); const news = g.setShootStyle(Number(a.film), a.style as ShootStyleKey); return { news, ...hub(g) }; },
  },
  {
    name: 'development_slate',
    description: 'Projects you direct currently in development hell (§14.2), showing momentum words, package strength, difficulty, and greenlight probability.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => ({ slate: game(a.game_id).developmentSlate() }),
  },
  {
    name: 'studio_tendencies',
    description: 'List all studios in the world, their kinds, and their tendencies (risk appetite, star reliance, note frequency, note severity) (§15.5).',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => ({ studios: game(a.game_id).studioTendencies() }),
  },
  {
    name: 'crew_departments',
    description: 'List the 3 key unit crew aspects (Cinematographer for Visuals, Picture Editor for Editorial, Composer for Sound) with one lead responsible per aspect (§14.3, §15.6).',
    inputSchema: { type: 'object', properties: {} },
    run: () => Object.entries(CREW_LABELS).map(([dept, info]) => ({ department: dept, ...info })),
  },
  {
    name: 'studio_expectations',
    description: 'Check studio expectations, studio goodwill, and director jail status across all studios (§14.8).',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => ({ expectations: game(a.game_id).studioExpectations() }),
  },
  {
    name: 'negotiate_deal',
    description: 'Negotiate deal terms on a booked role or directing gig: counter for higher fee, profit points, script approval, or final cut (§14.11, §15.8).',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        strategy: str('Negotiation strategy.', { enum: ['push_fee', 'trade_points', 'trade_net_points', 'demand_gross_points', 'creative_clause', 'final_cut'] }),
      },
      required: ['game_id', 'strategy'],
    },
    run: (a) => {
      const g = game(a.game_id);
      const inbox = g.inbox();
      const dealItem = inbox.find((x) => x.kind === 'deal' || x.kind === 'directing');
      if (!dealItem) throw new Error('No pending deal or directing offer to negotiate in inbox.');
      let targetOptionKey = '';
      if (dealItem.kind === 'deal') {
        if (a.strategy === 'push_fee') targetOptionKey = 'counter:';
        else if (a.strategy === 'demand_gross_points') targetOptionKey = 'gross_points:';
        else if (a.strategy === 'trade_points' || a.strategy === 'trade_net_points') targetOptionKey = 'points:';
        else if (a.strategy === 'creative_clause') targetOptionKey = 'creative_clause:';
        else targetOptionKey = 'fee:';
      } else {
        if (a.strategy === 'push_fee') targetOptionKey = 'direct:counter:';
        else if (a.strategy === 'demand_gross_points' || a.strategy === 'trade_points' || a.strategy === 'trade_net_points') targetOptionKey = 'direct:counter:';
        else if (a.strategy === 'final_cut') targetOptionKey = 'direct:final_cut:';
        else targetOptionKey = 'direct:yes:';
      }
      const opt = dealItem.options.find((o) => o.id.includes(targetOptionKey)) ?? dealItem.options[0];
      const news = g.answer(dealItem.id, opt.id);
      return { news, negotiated: opt.label, ...hub(g) };
    },
  },
  {
    name: 'creative_input',
    description: 'Choose your creative approach on set during production: character_arc (+fit/notices), elevate_subtext (+critic), or adlib_take (gamble for transcendent performance) (§14.11, §15.8).',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        approach: str('Creative approach key.', { enum: ['character_arc', 'elevate_subtext', 'adlib_take'] }),
      },
      required: ['game_id', 'approach'],
    },
    run: (a) => {
      const g = game(a.game_id);
      const inbox = g.inbox();
      const creativeItem = inbox.find((x) => x.about === 'creative_input' || x.options.some((o) => o.id.startsWith('creative:')));
      if (!creativeItem) throw new Error('No pending creative input moment on set in inbox.');
      const opt = creativeItem.options.find((o) => o.id.includes(a.approach)) ?? creativeItem.options[0];
      const news = g.answer(creativeItem.id, opt.id);
      return { news, approach: opt.label, ...hub(g) };
    },
  },
  {
    name: 'self_finance_film',
    description: 'Directly finance a micro-budget feature ($500K) from your personal savings. Guarantees greenlight, gives 25% backend equity, and secures complete Final Cut (§14.4).',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => {
      const g = game(a.game_id);
      const news = g.selfFinanceFilm();
      return { news, ...hub(g) };
    },
  },
  {
    name: 'develop_project',
    description: 'Option an original screenplay idea into your studio development slate (§14.2). Enters STAGE.development where you can polish the script and attach stars before greenlight.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        scale: str('Budget scale.', { enum: ['micro', 'indie', 'prestige', 'studio', 'tentpole'] }),
      },
      required: ['game_id', 'scale'],
    },
    run: (a) => {
      const g = game(a.game_id);
      const news = g.developProject(a.scale);
      return { news, ...hub(g) };
    },
  },
  {
    name: 'polish_script',
    description: 'Spend a quarter polishing a screenplay currently in your development slate (§14.2), boosting script quality (+10-15) and project momentum.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        film: { type: 'integer', description: 'Film id in development.' },
      },
      required: ['game_id', 'film'],
    },
    run: (a) => {
      const g = game(a.game_id);
      const news = g.polishScript(a.film);
      return { news, ...hub(g) };
    },
  },
  {
    name: 'attach_star',
    description: 'Attach a known actor or collaborator from your rolodex to a project in development (§14.2), significantly accelerating greenlight odds.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        film: { type: 'integer', description: 'Film id in development.' },
        person_id: { type: 'integer', description: 'Person id to attach.' },
      },
      required: ['game_id', 'film', 'person_id'],
    },
    run: (a) => {
      const g = game(a.game_id);
      const news = g.attachStar(a.film, a.person_id);
      return { news, ...hub(g) };
    },
  },
  {
    name: 'set_spending',
    description: 'Set how much you spend a year, in thousands of dollars: from $60K up to $1,000K. The amount is fixed until you change it, and a higher spend gives a small bonus to heat, prestige and notoriety. You cannot raise it while you owe money.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), thousands: { type: 'number', description: 'Yearly spending, in thousands of dollars.' } }, required: ['game_id', 'thousands'] },
    run: (a) => { const g = game(a.game_id); const news = g.setSpending(a.thousands); return { news, ...hub(g) }; },
  },
  {
    name: 'set_stance',
    description: 'Choose what your free quarters do: keep auditioning, take side work, or lie low.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), stance: str('Stance key.', { enum: opts.stances.map((s) => s.key) }) }, required: ['game_id', 'stance'] },
    run: (a) => { const g = game(a.game_id); g.setStance(a.stance); return { stance: g.stance() }; },
  },
  {
    name: 'advance',
    description: 'Let time pass. Stops as soon as someone asks you something, at a year-end Reckoning, or when the life ends. Unanswered inbox items take their defaults.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), steps: { type: 'integer', description: 'How many advances to try (default 1, max 40). Stops early if the inbox fills.' } }, required: ['game_id'] },
    run: (a) => {
      const g = game(a.game_id);
      const steps = Math.max(1, Math.min(40, Number.isInteger(a.steps) ? a.steps : 1));
      const news: unknown[] = [];
      const reckonings: unknown[] = [];
      let over = false;
      for (let i = 0; i < steps; i++) {
        const out = g.advance();
        news.push(...out.news);
        if (out.reckoning) reckonings.push(out.reckoning);
        over = out.over;
        if (over || g.inbox().length > 0) break;
      }
      return { news, reckonings, over, ...hub(g) };
    },
  },
  {
    name: 'history',
    description: 'Look back over the career (never asks anything): films, timeline, road (roles passed on and what became of them), people, eras, trades, milestones, or events.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.'), view: str('Which view.', { enum: ['films', 'timeline', 'road', 'people', 'eras', 'trades', 'milestones', 'events'] }) }, required: ['game_id', 'view'] },
    run: (a) => {
      const g = game(a.game_id);
      switch (a.view) {
        case 'films': return g.filmography();
        case 'timeline': return g.timeline();
        case 'road': return g.roadNotTaken();
        case 'people': return g.people();
        case 'eras': return g.eras();
        case 'trades': return g.trades();
        case 'milestones': return g.milestones();
        case 'events': return g.events();
        default: throw new Error(`unknown view ${a.view}`);
      }
    },
  },
  {
    name: 'world_log',
    description: 'Inspect the raw world event log (§12.2). Filter by event kind, actor (including player), or quarter, with pagination.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        from: { type: 'integer', description: 'Start event id (default 0).' },
        limit: { type: 'integer', description: 'Max events to return (default 50, max 200).' },
        kind: str('Filter by event kind (e.g. released, deal, moment, directing_offer, studio_expectation, festival_premiere).'),
        actor_id: { type: 'integer', description: 'Filter events involving this person id (pass -1 for all actors).' },
      },
      required: ['game_id'],
    },
    run: (a) => {
      const g = game(a.game_id);
      const from = Math.max(0, Number(a.from ?? 0));
      const limit = Math.max(1, Math.min(200, Number(a.limit ?? 50)));
      let all = g.events(from);
      if (a.kind) all = all.filter((e) => e.kind === a.kind);
      if (a.actor_id !== undefined && a.actor_id >= 0) all = all.filter((e) => e.actors.includes(Number(a.actor_id)));
      return { total: g.logSize(), returned: Math.min(limit, all.length), events: all.slice(0, limit) };
    },
  },
  {
    name: 'career_review',
    description: 'Comprehensive career review: full filmography, timeline highlights, milestones achieved, honours, collaborators, and obituary summary.',
    inputSchema: { type: 'object', properties: { game_id: str('Game id.') }, required: ['game_id'] },
    run: (a) => {
      const g = game(a.game_id);
      return {
        status: g.status(),
        filmography: g.filmography(),
        timeline: g.timeline(),
        milestones: g.milestones(),
        eras: g.eras(),
        people: g.people(),
        roadNotTaken: g.roadNotTaken(),
        obituary: g.obituary(),
      };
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
    name: 'admin_cheat_player',
    description: 'ADMIN/CHEAT MODE: Directly set player stats, cash ($M), standing meters, craft, gift, drive, or yearly spending floor.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        cash: { type: 'number', description: 'Net cash in $M.' },
        heat: { type: 'number', description: 'Heat (0-100).' },
        prestige: { type: 'number', description: 'Prestige (0-100).' },
        affection: { type: 'number', description: 'Affection (0-100).' },
        notoriety: { type: 'number', description: 'Notoriety (0-100).' },
        craft: { type: 'number', description: 'Craft (0-100).' },
        gift: { type: 'number', description: 'Gift (0-100).' },
        drive: { type: 'number', description: 'Drive (0-100).' },
        spendingFloor: { type: 'number', description: 'Spending floor in $M (e.g. 0.06 to 1.0).' },
      },
      required: ['game_id'],
    },
    run: (a) => ({ player: game(a.game_id).adminSetPlayer(a) }),
  },
  {
    name: 'admin_cheat_film',
    description: 'ADMIN/CHEAT MODE: Directly mutate any film (budget, script quality, momentum, stage, chaos, shootStyle, dirFee, dirPoints).',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        film_id: { type: 'integer', description: 'Film id.' },
        budget: { type: 'number', description: 'Budget in $M.' },
        script: { type: 'number', description: 'Script score (0-100).' },
        momentum: { type: 'number', description: 'Development momentum (0-1.0).' },
        stage: { type: 'integer', description: 'Stage (0: dev, 1: casting, 2: pre, 3: shoot, 4: post, 5: released, 6: dead).' },
        chaos: { type: 'number', description: 'Chaos factor (0-1.0).' },
        shootStyle: { type: 'integer', description: 'Shoot style index.' },
        dirFee: { type: 'number', description: 'Director guaranteed fee in $M.' },
        dirPoints: { type: 'number', description: 'Director backend profit points percentage.' },
      },
      required: ['game_id', 'film_id'],
    },
    run: (a) => ({ film: game(a.game_id).adminSetFilm(Number(a.film_id), a) }),
  },
  {
    name: 'admin_force_greenlight',
    description: 'ADMIN/CHEAT MODE: Force greenlight a project in development immediately, bypassing momentum and difficulty checks.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        film_id: { type: 'integer', description: 'Film id in development.' },
      },
      required: ['game_id', 'film_id'],
    },
    run: (a) => ({ greenlight: game(a.game_id).adminForceGreenlight(Number(a.film_id)) }),
  },
  {
    name: 'admin_cheat_relationship',
    description: 'ADMIN/CHEAT MODE: Set affinity (-100 to 100) or owed favours with any NPC in the world.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        person_id: { type: 'integer', description: 'Target person id.' },
        affinity: { type: 'number', description: 'Affinity value (-100 to 100).' },
        favours_owed: { type: 'integer', description: 'Number of favours they owe you (0-10).' },
      },
      required: ['game_id', 'person_id', 'affinity'],
    },
    run: (a) => ({ relationship: game(a.game_id).adminSetRelationship(Number(a.person_id), Number(a.affinity), Number(a.favours_owed ?? 0)) }),
  },
  {
    name: 'admin_cheat_studio',
    description: 'ADMIN/CHEAT MODE: Set studio trust/goodwill (-50 to 50), lifting you out of Director Jail instantly.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        studio_id: { type: 'integer', description: 'Studio id.' },
        trust: { type: 'number', description: 'Goodwill/trust (-50 to 50).' },
      },
      required: ['game_id', 'studio_id', 'trust'],
    },
    run: (a) => ({ studio: game(a.game_id).adminSetStudioTrust(Number(a.studio_id), Number(a.trust)) }),
  },
  {
    name: 'admin_raw_set',
    description: 'ADMIN/CHEAT MODE: Low-level state modifier: set any column of any row in any world table directly.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        table: str('Table name.', { enum: ['people', 'films', 'cast', 'edges', 'studios', 'franchises'] }),
        col: str('Column name.'),
        row: { type: 'integer', description: 'Row index.' },
        value: { type: 'number', description: 'Numeric value to store.' },
      },
      required: ['game_id', 'table', 'col', 'row', 'value'],
    },
    run: (a) => ({ raw: game(a.game_id).adminRawSet(a.table as any, a.col, Number(a.row), Number(a.value)) }),
  },
  {
    name: 'debug_inspect',
    description: 'Debugger tool to inspect deep state of any entity or subsystem: player, person, film, studio, world, or rolodex.',
    inputSchema: {
      type: 'object',
      properties: {
        game_id: str('Game id.'),
        target: str('Inspection target.', { enum: ['player', 'person', 'film', 'studio', 'world', 'rolodex'] }),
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
      const g = Game.load(JSON.parse(readFileSync(a.path, 'utf8')) as SaveFile);
      const id = `g${nextId++}`;
      games.set(id, g);
      return { game_id: id, ...hub(g) };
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
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 1) }] };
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
  process.stderr.write('callback-ts MCP server ready\n');
}
