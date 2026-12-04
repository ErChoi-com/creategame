---
name: callback-architecture
description: The user's principles and reasoning for Callback's technical work. Use when structuring engine code, adding modules or tables, choosing storage, planning for scale, adding MCP tools or tests, naming things, or refactoring.
---

# How the user reasons about the technical work

Reasons below are paraphrased from the user's chats. "They chose" means they picked an offered option; they did not give their own reason. A rule with no **Why** has no stated reason, so do not make one up. When a case is not covered, reason from these.

## Structure
- **Top priority: easy access.** Code is easy to find, and every feature is easy to reach.
- **A clean structure that extends what exists.** Build on the existing system. Never build a second version of it.
- **Code is modular, concise and neat.** They ask for good code quality.
- **Each area owns its own rules.** For example, actor files must not decide world events or film quality.
- **Keep features in their own compartments** (merchandising, reboot and spin-off pitching). No single file that holds everything.
- **Lay the foundation first.** Make sure what a feature needs exists, then build it. Make a good base that is modular and can grow, such as a pipeline that works for every genre.
- **Design so work can keep building on it.** Reuse components as often as possible.
- **OOP, as classes with frozen state** (they chose this). Keep it object-oriented with a clear structure. What that means in this repo (not their words):
  - Each system owns its behaviour behind a small public interface. Other code uses it and does not reach inside.
  - State never changes in place. Each step works on a new draft.
  - Entity data stays in the shared tables.
- **One entry point per job** (for example, buying a franchise). *Why:* simpler, and many scattered points make a mess of the code. See `.claude/CLAUDE.md` for root-cause fixes.
- **Changes go through a single abstraction point as much as possible,** so shared values do not get changed all over the place. In the engine, a shared column has one owner file. `OWNERS` in `engine/test/layering.test.ts` lists each column and its file; a new one gets a line there.
- **Structure must help the game.** They ask whether a reorganisation actually makes the game and the work better.

## Scale
- **Ask what it costs before making the world richer:** how computing grows, and what hardware gain it would need.
- **Take the middle ground.** Not every detail for everyone, but plenty of important interactions between entities. Track studios, directors and actors, with a good many more directors than studios, and more actors than directors. Bring in others, such as composers, only when needed. They asked about dropping NPCs who stop mattering.
- **Off-screen entities get simpler events,** just enough to drive the world. *Why:* too much detail becomes bloat.
- **Nothing may grow without end or fail to return.** Cut needless calculation overhead. See `.claude/CLAUDE.md` on scale.

## Data and storage
- **No single giant file.** *Their idea:* a database suits all the things that exist and change.
- **Each game gets its own folder** with everything about it. *Why:* a clean environment with separate files.
- **SQLite, with a few SQL query scripts,** and debug snapshots in the game's folder. *Why:* queries are easy to write, updating over and over gets much easier, and an agent cannot easily flood itself with the whole world.
- **Store history neatly by its parts,** such as credits by role (writers too).

## Layers
- **World events are recorded, and the engine is systemic.** Do not add things that conflict. Something that is really flavour should be a check that feeds the story. *Why:* a later layer of generated story will be driven by the engine.
- **The engine is separate from any UI.** A UI is an abstraction of the engine.

## Tools and tokens
- **Replies stay lean, but keep what is needed.** Return more or less depending on the arguments. *Why:* usage runs out fast.
- **Load only what is needed** (lazy loading), with a config for each MCP folder.
- **Search by any criteria.** For example, ask for films by year and get the matching list. Page long results, at about 30k characters.
- **Tools and scripts come before grepping and reading source** (memory: `tools-before-grepping`). Look for an existing script to change before writing one. Keep dev tools apart from play tools. A repo map helps find the right tool.
- **Make tools reusable and tough:** templates for new MCP functions (they asked for this), one all-purpose tool that tests features as they arrive, and a full-run test that tracks trends, with graphs for the agent.
- **Everything is reachable by the agent** without wasting tokens. Test the tools themselves so they behave.

## Changing code
- **Fix the general root of a bug,** not the one case (`.claude/CLAUDE.md`).
- **Keep a fix small and targeted,** so it disturbs little else. Big redesigns happen when asked.
- **Restructure before changing how careers turn out** (they chose this for the redesign).
- **A rewrite keeps what was learned and the design philosophy,** and starts clean.
- **Merge into `main` by hand, keeping the parts that are good.** No branches or worktrees (`.claude/CLAUDE.md`).
- **The Python engine is a stashed, read-only reference,** opened when they want changes there. Take its depth into the TypeScript engine where it helps.
- **Question the plan:** is it the best way, or only a way that works?

## Names
- **Plain words, ideally one word,** with a short comment where the term is stored. *Why:* names like "reckoning" or "rolodex" told them nothing.

## How to check (run in `engine/`)
| Check | Command |
|---|---|
| Types | `npm run typecheck` |
| Layer imports | `npx vitest run test/layering.test.ts` |
| World bloat | `npx vitest run test/budget.test.ts` |
| Speed at full scale | `npm run bench` (target is in the header of `scripts/bench.ts`) |
| Unused code | `npm run audit:orphans` |
| Dependency map | `npm run dep-graph` (overwrites three tracked files at the repo root; restore them after) |
