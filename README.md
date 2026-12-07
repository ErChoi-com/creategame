# Callback

A Hollywood career sim: one life, up to age 90. You do not control whether the film is good. You control what you say yes to.

## Repository layout

- `engine/` — **TypeScript simulation engine** (current). Dependency-free runtime with typed stores, SQLite saves, event log, story layer, Vitest suite, and Node MCP servers. See [`engine/DESIGN.md`](engine/DESIGN.md).
- `callback/docs/` — Design specifications (`design/`) and UX specifications (`ux/`).
- `callback/engine/` — Legacy Python engine. See [`callback/engine/README.md`](callback/engine/README.md).
- `web/` — TypeScript web frontend (Vite + React, Cinematic Noir styling).

## TypeScript engine (`engine/`)

The simulation is organized into three layers (see [`engine/DESIGN.md`](engine/DESIGN.md)):

| Layer | Location | Responsibility |
|---|---|---|
| Simulation | `engine/src/{core,actor,awards,contacts,director,game,genre,leverage,life,studio,world}/` | State, systems, actions, people, studios, RNG |
| World event log | `engine/schema/events.schema.json` | Ordered factual log with actors and causes |
| Story layer | `engine/src/story/` | Readings, milestones, history, and player-facing prose |

### Commands

Run from `engine/` (after `npm install`):

```bash
npm test            # run the Vitest test suite
npm run typecheck   # typecheck src and test suites
npm run fuzz        # run fuzz tests
npm run accept      # run acceptance checks
npm run play        # interactive/scripted play runner
npm run bench       # performance benchmark
```

## MCP servers

[`.mcp.json`](.mcp.json) registers three MCP servers:

| Server | Entrypoint | Purpose |
|---|---|---|
| `callback-ts` | `node --experimental-transform-types --no-warnings engine/mcp/server.ts` | Play and inspect the TypeScript engine |
| `callback-dev` | `node --experimental-transform-types --no-warnings engine/mcp/dev/server.ts` | Developer inspection and repo tools |
| `callback` | `python3 -m callback.engine.simulation.mcp_server` | Legacy Python engine MCP server |

## Web frontend (`web/`)

```bash
cd web && npm install && npm run build      # production build
```

For local development with hot reload against the legacy Python web server (`python3 -m callback.engine.simulation.web_server`, port 8765):

```bash
cd web && npm run dev                         # http://localhost:5173
```

```bash
cd web && npm run typecheck
```
