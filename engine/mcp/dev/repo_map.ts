/**
 * repo_map: the codebase as a short list of AREAS, each with its purpose, where it lives, the design docs behind it,
 * its tests, and the ways to CHECK on it (a play-server MCP call, a script, a test command). It answers "where do I
 * look, and with what?" before any file is opened.
 *
 * The purposes and check-ways below are written by hand, because no tool can infer them. What can be computed is
 * computed at call time (file counts, which tests exist, the run commands), and test/mcp_dev.test.ts fails when this
 * map drifts from the repo: a path that no longer exists, or a package or script that no area claims.
 */

export interface MapTool { name: string; description: string; inputSchema: Record<string, unknown>; run: (a: Record<string, any>) => unknown }

/** One way to check on an area. `kind` says where to run it. */
export interface Check {
  kind: 'play-mcp' | 'dev-mcp' | 'run';
  use: string; // the call or command
  for: string; // what it tells you
}

export interface Area {
  id: string;
  purpose: string;
  keywords: string[]; // words someone might use when asking about this area
  paths: string[]; // directories (end with /) or files, relative to the repo root; the Python side first, then the TypeScript side
  design: string[];
  testWords: string[]; // a test file whose name contains one of these belongs to the area
  check: Check[];
}

const D = 'callback/docs/design/';

export const AREAS: Area[] = [
  {
    id: 'actor',
    purpose: 'The actor career: standing, persona, casting offers, performance, reception, ambition.',
    keywords: ['actor', 'acting', 'standing', 'persona', 'offer', 'audition', 'reception', 'ambition', 'typecasting', 'role', 'release', 'rating', 'series'],
    paths: ['callback/engine/actor/', 'engine/src/actor/'],
    design: [D + 'part-04-the-actor.md', D + 'part-05-the-work.md'],
    testWords: ['acting', 'casting', 'formulas', 'latent', 'typecasting', 'release', 'rating', 'series', 'role_budget', 'ambition_status', 'persona_lane', 'partial_scene', 'scene_orientation', 'moment_news', 'recast'],
    check: [
      { kind: 'play-mcp', use: 'debug_inspect {target:"player"}', for: 'the player\'s full hidden state (meters, standing, persona)' },
      { kind: 'play-mcp', use: 'look / history {view:"films"}', for: 'what a player sees now, and the career so far' },
      { kind: 'run', use: 'python -m callback.engine.simulation.verify', for: 'reception and release statistics against design part-14 targets' },
    ],
  },
  {
    id: 'director',
    purpose: 'The directing career: pitching, development hell, shoot styles, script notes, editing, crew.',
    keywords: ['director', 'directing', 'pitch', 'greenlight', 'development', 'shoot', 'notes', 'edit', 'crew', 'film', 'cast'],
    paths: ['callback/engine/director/', 'callback/engine/simulation/_director.py', 'engine/src/director/'],
    design: [D + 'part-07-the-director.md'],
    testWords: ['director', 'shoot', 'development', 'crew', 'auteur', 'script_notes', 'free_budgets', 'set_chaos'],
    check: [
      { kind: 'play-mcp', use: 'debug_explain {topic:"pitch", scale:"indie"}', for: 'the pitch-odds formula, term by term' },
      { kind: 'play-mcp', use: 'debug_explain {topic:"development", film:<id>}', for: 'why a project is or is not moving toward greenlight' },
      { kind: 'play-mcp', use: 'development_slate / my_projects', for: 'projects in development and films still casting' },
      { kind: 'play-mcp', use: 'debug_inspect {target:"film", id:<id>}', for: 'one film\'s full state' },
    ],
  },
  {
    id: 'leverage',
    purpose: 'Favours, agents, deals, approvals, indispensability and the holdout.',
    keywords: ['leverage', 'favour', 'favor', 'agent', 'deal', 'negotiation', 'fee', 'holdout', 'indispensable', 'package'],
    paths: ['callback/engine/leverage/', 'engine/src/leverage/'],
    design: [D + 'part-06-leverage.md'],
    testWords: ['leverage', 'deals', 'multi_picture', 'package_offer', 'npc_points'],
    check: [
      { kind: 'play-mcp', use: 'debug_explain {topic:"negotiation", fee:<m>, budget:<m>}', for: 'the negotiation odds and what moves them' },
      { kind: 'play-mcp', use: 'look {detail:true}', for: 'which leverage actions are open or blocked, and why' },
    ],
  },
  {
    id: 'studio',
    purpose: 'Studios as a business: kinds, taste and risk tendencies, and what a studio remembers about you.',
    keywords: ['studio', 'tendencies', 'risk', 'taste', 'relationship', 'business', 'greenlight'],
    paths: ['callback/engine/studio/', 'callback/engine/simulation/_relationships.py', 'engine/src/studio/'],
    design: [D + 'part-08-the-studio.md'],
    testWords: ['studios', 'companies', 'company', 'studio_economy', 'overhead', 'trends', 'genre_studio', 'tendencies', 'relationships', 'owner', 'money_audit', 'film_sale', 'bankruptcy', 'tech', 'buyouts', 'running_cost', 'antitrust', 'dividends', 'heads'],
    check: [
      { kind: 'play-mcp', use: 'debug_inspect {target:"studio", id:<id>}', for: 'one studio\'s tendencies, slate and director jail' },
    ],
  },
  {
    id: 'world',
    purpose: 'The industry as a character: eras, genre boom and bust, guilds, strikes, the trade press.',
    keywords: ['world', 'era', 'boom', 'bust', 'strike', 'guild', 'trades', 'industry', 'market', 'genre'],
    paths: ['callback/engine/world/', 'engine/src/world/'],
    design: [D + 'part-10-the-world.md', D + 'world-sim-plan.md', D + 'npc-autonomy-and-world-state-plan.md'],
    testWords: ['world', 'trades', 'genre_demand', 'cult', 'npc_careers', 'living', 'studio_meters'],
    check: [
      { kind: 'play-mcp', use: 'debug_inspect {target:"world"}', for: 'the current era, genre cycle and market state' },
      { kind: 'play-mcp', use: 'history {view:"eras"} / {view:"trades"}', for: 'the eras lived through, and the trade headlines' },
    ],
  },
  {
    id: 'genre-franchise',
    purpose: 'Genres, franchises and sequels, adaptations, merchandising and tie-ins.',
    keywords: ['franchise', 'sequel', 'genre', 'adaptation', 'merchandising', 'tie-in', 'tentpole', 'series'],
    paths: ['callback/engine/genre/', 'callback/engine/simulation/_franchises.py', 'callback/engine/simulation/_adaptations.py', 'engine/src/genre/'],
    design: [D + 'part-09-genres-franchises-and-tie-ins.md'],
    testWords: ['franchises', 'franchise_start', 'franchise_ownership', 'franchise_sale', 'franchise_wear', 'adaptation', 'merchandising', 'animation'],
    check: [
      { kind: 'run', use: 'python -m unittest callback.engine.tests.test_franchises', for: 'the sequel-value curve and the franchise rules' },
    ],
  },
  {
    id: 'life',
    purpose: 'The life outside the work: health, addiction, family, money and the going-broke ratchet, the obituary.',
    keywords: ['life', 'money', 'cash', 'spending', 'health', 'addiction', 'family', 'obituary', 'broke', 'team', 'mortality'],
    paths: ['callback/engine/life/', 'engine/src/life/'],
    design: [D + 'part-11-the-life.md'],
    testWords: ['life', 'finance', 'spending', 'team', 'debt'],
    check: [
      { kind: 'play-mcp', use: 'look {detail:true}', for: 'the money ledger: bank now, year-end projection, spending' },
      { kind: 'play-mcp', use: 'obituary', for: 'the life judged against the ambition (available any time)' },
    ],
  },
  {
    id: 'awards',
    purpose: 'Awards as a campaign: buzz, nominations, wins, honours.',
    keywords: ['awards', 'oscar', 'nomination', 'win', 'honours', 'campaign', 'buzz', 'prize'],
    paths: ['callback/engine/awards/', 'engine/src/awards/'],
    design: [D + 'part-04-the-actor.md'],
    testWords: ['awards', 'festival_sales'],
    check: [
      { kind: 'play-mcp', use: 'history {view:"milestones"} / {view:"events"}', for: 'nominations and wins as they happened' },
      { kind: 'play-mcp', use: 'debug_advance_until {condition:"event", kind:"won"}', for: 'run the simulation until a win happens' },
    ],
  },
  {
    id: 'contacts',
    purpose: 'The people you know as a living graph (the Rolodex): relationships, trust, who owes whom.',
    keywords: ['contacts', 'rolodex', 'relationship', 'people', 'network', 'trust', 'person', 'npc'],
    paths: ['callback/engine/rolodex/', 'engine/src/contacts/'],
    design: [D + 'part-04-the-actor.md', D + 'part-10-the-world.md'],
    testWords: ['rolodex'],
    check: [
      { kind: 'play-mcp', use: 'debug_inspect {target:"network"} / {target:"contacts"}', for: 'the relationship graph around the player' },
      { kind: 'play-mcp', use: 'find {kind:"person", where:{name}} then person {person_id}', for: 'anyone in the world, and your history together' },
      { kind: 'play-mcp', use: 'history {view:"people"}', for: 'the people in your career' },
    ],
  },
  {
    id: 'core',
    purpose: 'Career-agnostic primitives: meters, the standing model, RNG, the event log, the store. Imports nothing.',
    keywords: ['core', 'meter', 'rng', 'random', 'events', 'log', 'store', 'util', 'primitive', 'layering', 'dependency', 'direction', 'imports', 'names', 'titles'],
    paths: ['callback/engine/core/', 'engine/src/core/'],
    design: [D + 'part-12-data-schemas.md', D + 'part-00-design-rules-and-cut-list.md'],
    testWords: ['core', 'layering', 'state_isolation', 'store_contradictions', 'log', 'names'],
    check: [
      { kind: 'run', use: 'cd engine && npx vitest run test/layering.test.ts', for: 'the one-way dependency rule (core imports nothing)' },
      { kind: 'run', use: 'cd engine && npm run dep-graph', for: 'the import graph, to see what depends on what' },
      { kind: 'run', use: 'cd engine && npm run audit:orphans', for: 'capabilities that exist and nothing calls' },
      { kind: 'dev-mcp', use: 'imports {path}', for: 'what one file imports and who imports it' },
    ],
  },
  {
    id: 'game-loop',
    purpose: 'The TypeScript engine\'s Game facade: calendar, actions, inbox, the yearly loop, saves, the debugger.',
    keywords: ['game', 'loop', 'calendar', 'action', 'inbox', 'yearly', 'save', 'debugger', 'advance', 'quarter', 'facade'],
    paths: ['engine/src/game/', 'engine/DESIGN.md', 'engine/scripts/play.ts', 'engine/scripts/trace.ts', 'engine/scripts/fuzz.ts', 'engine/node/', 'engine/queries/', 'engine/scripts/query.ts'],
    design: [],
    testWords: ['gamedb', 'mcp_folders', 'game.test', 'headless', 'interactions', 'stress', 'debugger', 'budget.test', 'fuzz', 'playtest_fixes', 'playtest_review', 'calendar_and_series', 'playtest_haiku', 'spinoff', 'design_calls', 'open_cast', 'age_casting'],
    check: [
      { kind: 'play-mcp', use: 'debug_snapshot {action:"save"|"restore"|"diff"}', for: 'branch a game, try something, compare, roll back' },
      { kind: 'play-mcp', use: 'debug_advance_until {condition:"offer"|"inbox"|"metric"|...}', for: 'fast-forward to a condition' },
      { kind: 'run', use: 'cd engine && npm run fuzz [-- --deep]', for: 'every rule over seeded careers and the MCP tools; names what was never reached' },
      { kind: 'run', use: 'cd engine && npx vite-node scripts/trace.ts [ambition] [seed] [background]', for: 'one UI-like career, year by year' },
      { kind: 'run', use: 'cd engine && npx vite-node scripts/play.ts [seed] [years]', for: 'a seeded playthrough as a player would see it' },
    ],
  },
  {
    id: 'story',
    purpose: 'The story layer: the career\'s history, milestones, trade headlines, words for hidden numbers, and narrative mode (a year told as a chapter).',
    keywords: ['story', 'history', 'milestones', 'trades', 'words', 'timeline', 'headline', 'inbox', 'narrative', 'narrator', 'chapter', 'brief', 'voice', 'prose'],
    paths: ['engine/src/story/', 'callback/engine/simulation/bands.py', 'narrator/'],
    design: [D + 'part-12-data-schemas.md'],
    testWords: ['trades', 'person_view', 'story_brief'],
    check: [
      { kind: 'play-mcp', use: 'history {view:"timeline"|"road"|"milestones"|"events"|"trades"}', for: 'the career told back, including roles passed on' },
      { kind: 'play-mcp', use: 'story_brief {year}', for: 'a finished year as the brief the narrator tells' },
      { kind: 'run', use: 'narrator/: vite-node src/cli.ts --dry-run', for: 'the narrator prompt for a year, without calling Claude' },
    ],
  },
  {
    id: 'session',
    purpose: 'The Python player-facing facade (Session) and the glue that wires the packages into one career.',
    keywords: ['session', 'facade', 'career', 'full_career', 'bands', 'backgrounds', 'seam', 'wiring', 'simulation'],
    paths: ['callback/engine/simulation/session/', 'callback/engine/simulation/_festival_sales.py', 'callback/engine/simulation/career.py', 'callback/engine/simulation/full_career.py',
      'callback/engine/simulation/bands.py', 'callback/engine/simulation/_backgrounds.py', 'callback/engine/simulation/_release_labels.py',
      'callback/engine/simulation/__init__.py', 'callback/engine/__init__.py', 'callback/__init__.py', 'callback/engine/README.md'],
    design: [D + 'part-03-design-overview.md', 'callback/docs/ux/00-index.md'],
    testWords: ['session', 'full_career', 'composer', 'engine_changes', 'film_year', 'project_status'],
    check: [
      { kind: 'run', use: 'python -m callback.engine.simulation.cli --auto --seed=7', for: 'a whole self-played career (now a short log)' },
      { kind: 'run', use: 'python -m unittest callback.engine.tests.test_session', for: 'the Session seam' },
    ],
  },
  {
    id: 'play-surfaces',
    purpose: 'Every way to play: the terminal CLI, the web client and its JSON API, and the two MCP play servers.',
    keywords: ['cli', 'web', 'client', 'ui', 'react', 'server', 'mcp', 'play', 'api', 'screens'],
    paths: ['callback/engine/simulation/cli.py', 'callback/engine/simulation/web_server.py', 'callback/engine/simulation/_web_routes.py',
      'callback/engine/simulation/_session_bridge.py', 'callback/engine/simulation/mcp_server.py', 'web/', 'callback/web/', 'callback/tools/', 'engine/mcp/server.ts', 'engine/mcp/play/', 'engine/mcp/core/'],
    design: ['callback/docs/ux/01-principles-and-first-session.md', 'callback/docs/ux/02-home-and-calendar.md', 'callback/docs/ux/03-the-season-loop.md'],
    testWords: ['mcp_server', 'mcp.test', 'api_schema', 'client_vocabularies', 'screen_reachability'],
    check: [
      { kind: 'run', use: 'python -m callback.engine.simulation.cli', for: 'play the Python game in the terminal' },
      { kind: 'run', use: 'python3 -m callback.engine.simulation.mcp_server', for: 'the Python MCP play server (stdio)' },
      { kind: 'run', use: 'node --experimental-transform-types --no-warnings engine/mcp/server.ts', for: 'the TypeScript MCP play server (stdio)' },
      { kind: 'play-mcp', use: 'options, new_game, look, advance', for: 'play a life through the callback-ts server' },
    ],
  },
  {
    id: 'balance-playtest',
    purpose: 'Tuning and playtesting: policy sweeps, archetype bots, balance analysis, decision coverage, acceptance runs.',
    keywords: ['balance', 'tuning', 'playtest', 'sweep', 'archetype', 'policy', 'coverage', 'acceptance', 'bench', 'diag', 'verify', 'report', 'dominant'],
    paths: ['callback/engine/simulation/verify.py', 'callback/engine/simulation/_sweep.py', 'callback/engine/simulation/_archetype_policies.py',
      'callback/engine/simulation/_balance_analysis.py', 'callback/engine/simulation/_decision_coverage.py', 'callback/engine/simulation/_replay.py',
      'callback/engine/simulation/_sim_policy_shared.py', 'callback/engine/simulation/_full_data_report.py', 'callback/engine/simulation/_director_report.py',
      'callback/engine/simulation/_quality_report.py', 'callback/engine/simulation/_report_sim.py', 'callback/engine/simulation/_smart_report.py',
      'engine/scripts/balance_audit.ts', 'engine/scripts/acceptance.ts', 'engine/scripts/bench.ts', 'engine/scripts/diag.ts', 'engine/scripts/trends.ts',
      'engine/scripts/player.ts', 'engine/scripts/mcp-player.ts', 'engine/scripts/mcp-exec.ts', 'engine/scripts/inspect-tom.ts', 'engine/scripts/session_manager.ts'],
    design: [D + 'part-14-tuning-targets.md', D + 'decision-map.md', D + 'part-15-risks.md'],
    testWords: ['sweep', 'balance', 'archetype', 'decision_coverage', 'replay'],
    check: [
      { kind: 'run', use: 'python -m callback.engine.simulation.verify', for: 'statistics against the part-14 tuning targets' },
      { kind: 'run', use: 'python -m callback.engine.simulation._sweep', for: 'the 8-archetype policy sweep' },
      { kind: 'run', use: 'python -m callback.engine.simulation._balance_analysis', for: 'which policies dominate or dead-end' },
      { kind: 'run', use: 'python -m callback.engine.simulation._decision_coverage', for: 'which catalogued decisions the bots never reach' },
      { kind: 'run', use: 'cd engine && npx vite-node scripts/balance_audit.ts', for: 'skilled, average and reckless players through the play MCP server' },
      { kind: 'run', use: 'cd engine && npx vite-node scripts/acceptance.ts [careers=240] [workers=8]', for: 'many whole careers: does the design hold' },
      { kind: 'run', use: 'cd engine && npx vite-node scripts/trends.ts [worlds=6] [workers=6] [small|medium|full]', for: 'whole games read as lines over the years: runaway, concentration, collapse, what waxes and wanes' },
      { kind: 'run', use: 'cd engine && npx vite-node scripts/diag.ts [small|full] [years]', for: 'Standing, money and work distribution of the NPC population' },
      { kind: 'run', use: 'cd engine && npx vite-node scripts/bench.ts [years]', for: 'how long a full world year takes' },
    ],
  },
  {
    id: 'parity',
    purpose: 'Keeping the TypeScript port true to the Python reference engine, by shared test vectors.',
    keywords: ['parity', 'vectors', 'port', 'reference', 'python', 'typescript', 'schema'],
    paths: ['engine/test/vectors/', 'engine/test/parity.test.ts', 'engine/tools/dump_vectors.py', 'engine/schema/', 'engine/test/helpers.ts'],
    design: [],
    testWords: ['parity'],
    check: [
      { kind: 'run', use: 'cd engine && npm run vectors', for: 'regenerate input/output vectors from the Python engine' },
      { kind: 'run', use: 'cd engine && npx vitest run test/parity.test.ts', for: 'does the TypeScript engine still match them' },
    ],
  },
  {
    id: 'dev-tooling',
    purpose: 'Tools for working on the code: the dependency graph, the orphan audit, this dev MCP server, the prod build and CI.',
    keywords: ['tooling', 'dev', 'audit', 'orphans', 'dependency', 'graph', 'search', 'repo', 'map', 'typecheck', 'build', 'workflow', 'quality', 'ratchet', 'baseline'],
    paths: ['engine/tools/', 'engine/mcp/dev/', 'engine/scripts/mcp-call.ts', 'architecture.mermaid', 'nodes.csv', 'edges.csv', 'engine/scripts/export-log.ts', 'engine/scripts/build.mjs', 'engine/.gitignore', '.github/workflows/', 'engine/scripts/code_quality.ts', 'engine/quality_baseline.json', 'engine/README.md', 'engine/docs/', 'engine/scripts/mutate.ts', 'engine/scripts/handoff.ts', 'engine/test/properties.ts', '.gitattributes', '.editorconfig'],
    design: [],
    testWords: ['dependency_graph', 'audit_orphans', 'mcp_dev', 'mcp_envs', 'requirements_declared', 'code_quality', 'properties', 'mutate'],
    check: [
      { kind: 'dev-mcp', use: 'find_files / find_symbol / outline / read_lines / search_text', for: 'locate and read code in small pieces' },
      { kind: 'dev-mcp', use: 'imports {path} / tests_for {path}', for: 'what a change could touch, and which tests to run' },
      { kind: 'run', use: 'cd engine && npm run typecheck', for: 'both TypeScript projects' },
      { kind: 'run', use: 'cd engine && npm run quality [-- --report|--update]', for: 'the per-file count ratchet against quality_baseline.json (rules: engine/docs/CODING_STANDARDS.md)' },
      { kind: 'run', use: 'cd engine && npm run handoff', for: 'before handing a change back: the ratchet plus the tests for files changed since HEAD' },
      { kind: 'run', use: 'cd engine && npm run properties', for: 'every property test (PROPERTY_SEED_OFFSET=<n> tries new seeds)' },
      { kind: 'run', use: 'cd engine && npm run mutate -- <file> --tests <test> [--lines a-b] [--max-mutants N]', for: 'which changed lines no test would notice breaking (advisory)' },
      { kind: 'run', use: 'cd engine && npm run mcp -- dev list', for: 'any MCP tool from the shell (dev or play), with every tool group on: npm run mcp -- <dev|play> <tool> <json-args>' },
      { kind: 'run', use: 'cd engine && npx vite-node scripts/export-log.ts [seed] [years]', for: 'the world event log as JSON Lines' },
    ],
  },
  {
    id: 'design-docs',
    purpose: 'The design: parts 00-16, the UX docs, the decision map, and the reviews behind the tuning.',
    keywords: ['design', 'docs', 'doc', 'part', 'ux', 'spec', 'rules', 'section', 'review', 'plan'],
    paths: ['callback/docs/', 'README.md'],
    design: [D + '00-index.md'],
    testWords: [],
    check: [
      { kind: 'dev-mcp', use: 'find_section {ref:"14.3"}', for: 'a design section\'s heading and every line of code that cites it' },
      { kind: 'dev-mcp', use: 'outline {path:"callback/docs/design/part-06-leverage.md", kind:"h2"}', for: 'a doc\'s sections with line numbers' },
    ],
  },
  {
    id: 'planning',
    purpose: 'The project\'s own record: roadmap, requirements, per-phase findings, codebase notes, demands and commit logs.',
    keywords: ['planning', 'roadmap', 'requirements', 'phase', 'findings', 'state', 'concerns', 'conventions', 'testing', 'stack'],
    paths: ['.planning/', 'USER_DEMANDS.md', 'COMMITS_DIFF_LOG.md', 'SESSION_PATCH.diff', '.mcp.json', '.claude/', '.gitignore'],
    design: [],
    testWords: [],
    check: [
      { kind: 'dev-mcp', use: 'read_lines {path:".planning/codebase/ARCHITECTURE.md"}', for: 'the architecture notes' },
      { kind: 'dev-mcp', use: 'git_log {limit:10}', for: 'what changed lately, and the working-tree status' },
    ],
  },
];

// ---- the tool ------------------------------------------------------------------------------------------------

/** What the map needs from the file index; passed in by devtools.ts so this file imports nothing. */
export interface MapDeps {
  files: () => { path: string; lowerName: string }[];
  fit: (lines: string[], budget?: number) => { lines: string[]; cut: boolean };
}

const inArea = (area: Area, path: string) => area.paths.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p));

function scoreArea(area: Area, q: string, words: string[]): number {
  if (area.id === q) return 100;
  let s = 0;
  if (area.id.includes(q) || q.includes(area.id)) s += 40;
  for (const w of words) {
    if (area.keywords.includes(w)) s += 20;
    else if (area.keywords.some((k) => k.startsWith(w) || (w.length >= 4 && w.startsWith(k)))) s += 10;
    if (area.purpose.toLowerCase().includes(w)) s += 5;
    if (area.id.split('-').includes(w)) s += 15;
  }
  return s;
}

export function makeRepoMapTool(deps: MapDeps): MapTool {
  // The list shows each area's short title (the purpose up to its colon); the full purpose is in the area's detail.
  const title = (p: string) => { const c = p.indexOf(':'); const s = c > 0 ? p.slice(0, c) : p.replace(/\.$/, ''); return s.length > 70 ? s.slice(0, 69) + '…' : s; };
  const oneLine = (a: Area, n: number) => `${a.id} (${n}) - ${title(a.purpose)}`;
  const filesOf = (a: Area) => deps.files().filter((f) => inArea(a, f.path));

  return {
    name: 'repo_map',
    description: 'A map of the codebase by AREA (actor, director, leverage, studio, world, life, core, balance-playtest, parity, ...): what each is for, where it lives, its design docs and tests, and how to check on it (a play-server MCP call, a script, a test command). Call with no arguments for the list of areas; with `area` (an id, or a few words such as "money" or "balance") for one area in detail.',
    inputSchema: { type: 'object', properties: { area: { type: 'string', description: 'An area id or a few words describing what you want to check on. Omit for the list of all areas.' } } },
    run: (a) => {
      const raw = typeof a.area === 'string' ? a.area.trim().toLowerCase() : '';
      if (!raw) {
        return {
          areas: AREAS.map((x) => oneLine(x, filesOf(x).length)),
          next: 'repo_map {area:"<id or words>"} for one area. find_files / find_symbol / outline to go to a file. Play-server calls are marked play-mcp; scripts are marked run.',
        };
      }
      if (raw.length > 100) throw new Error('area is too long; give an id or a few words');
      const words = raw.split(/[^a-z0-9]+/).filter(Boolean);
      const ranked = AREAS.map((x) => ({ x, s: scoreArea(x, raw, words) })).filter((r) => r.s > 0).sort((p, q) => q.s - p.s);
      if (ranked.length === 0) {
        return { match: 'none', areas: AREAS.map((x) => x.id), next: 'Nothing matched. Pick one of these ids, or try other words (e.g. "money", "balance", "web").' };
      }
      const top = ranked[0]!;
      const clear = top.s >= 100 || ranked.length === 1 || top.s >= (ranked[1]?.s ?? 0) * 1.5;
      if (!clear) {
        return { match: 'several', areas: ranked.slice(0, 5).map((r) => oneLine(r.x, filesOf(r.x).length)), next: 'Several areas fit. Call repo_map again with one id.' };
      }
      const area = top.x;
      const files = filesOf(area);
      // Folders list their files; single files are grouped by folder ("callback/engine/simulation/: a.py, b.py").
      const where: string[] = [];
      const loose = new Map<string, string[]>();
      for (const p of area.paths) {
        if (p.endsWith('/')) {
          const names = files.filter((f) => f.path.startsWith(p)).map((f) => f.path.slice(p.length));
          const shown = deps.fit(names.sort(), 350);
          where.push(`${p} (${names.length}): ${shown.lines.join(', ')}${shown.cut ? ', ...' : ''}`);
        } else {
          const slash = p.lastIndexOf('/');
          const dir = slash === -1 ? '' : p.slice(0, slash + 1);
          loose.set(dir, [...(loose.get(dir) ?? []), p.slice(slash + 1)]);
        }
      }
      for (const [dir, names] of loose) where.push(`${dir || './'}: ${names.join(', ')}`);
      const testFiles = deps.files().filter((f) => (f.path.startsWith('callback/engine/tests/') || f.path.startsWith('engine/test/'))
        && f.path.includes('test') && area.testWords.some((w) => f.lowerName.includes(w)) && /\.(py|ts)$/.test(f.path)).map((f) => f.path).sort();
      const py = testFiles.filter((t) => t.endsWith('.py')).slice(0, 6);
      const ts = testFiles.filter((t) => t.endsWith('.ts')).slice(0, 6);
      const run: string[] = [];
      if (py.length) run.push('python -m unittest ' + py.map((t) => t.replace(/\.py$/, '').replace(/\//g, '.')).join(' '));
      if (ts.length) run.push('cd engine && npx vitest run ' + ts.map((t) => t.replace(/^engine\//, '')).join(' '));
      const first = files.find((f) => /\.(py|ts)$/.test(f.path) && !f.path.endsWith('__init__.py'));
      return {
        id: area.id, purpose: area.purpose, where,
        design: area.design, tests: testFiles.slice(0, 10), run,
        check: area.check.map((c) => `[${c.kind}] ${c.use} - ${c.for}`),
        ...(first ? { next: `outline {path:"${first.path}"} to see a file's shape; find_symbol {name} to find a definition` } : {}),
      };
    },
  };
}
