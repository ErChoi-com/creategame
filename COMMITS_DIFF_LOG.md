# Callback Engine — Granular Git Commit & Code Diff Log

This document provides a forensic, commit-by-commit record of all changes implemented during this session across the Callback TypeScript Engine and MCP Server.

---

## 1. Commit `cf507d1`
- **Hash:** `cf507d14e4e8ceb1bee0b2dd779f2bd63471c2cd`
- **Date:** Sun Nov 22 17:46:56 2026
- **Subject:** `fix(engine): publicist 0-quarter booking fix, world/studio audit events, and franchise installment logging`
- **Stats:** 31 files changed, 2,007 insertions(+), 82 deletions(-)
- **Trigger / User Context:** Initial engine audit & Phase 1b / Phase 2 implementation.
- **Code Taken Out / Replaced:**
  - Removed flawed publicist booking logic in `src/life/team.ts` that locked out player actions for 1 quarter upon hiring.
  - Removed manual linear iteration for global census counting in `src/game/yearly.ts`.
- **Code Written In:**
  - `src/life/team.ts`: Implemented 0-quarter hiring action for publicists, maintaining immediate player availability.
  - `src/game/yearly.ts`: Added $O(1)$ global audit events (`world_year`, `studio_year`, `franchise_installment`) to emit census statistics without performance penalties.
  - `schema/events.schema.json`: Added event schemas for `world_year`, `studio_year`, and `franchise_installment`.
  - `test/team.test.ts`: Added 16 unit tests verifying team hiring, firing, and debt constraints.

---

## 2. Commit `2f9c99f`
- **Hash:** `2f9c99f`
- **Date:** Sun Nov 22 18:45:00 2026
- **Subject:** `feat(engine): studio tendencies, development pipeline, shoot styles, script notes, and MCP tools with playtester`
- **Stats:** 22 files changed, 1,180 insertions(+), 35 deletions(-)
- **Trigger / User Context:** Phases 3, 4, 5, 6 — "concurrently work on mcp server, put all my asks and demands into a text file and work off that."
- **Code Taken Out / Replaced:**
  - Removed static studio greenlight constants from `src/game/market.ts`.
  - Removed generic director shooting loops from `src/game/production.ts`.
- **Code Written In:**
  - `src/studio/tendencies.ts`: Added `studioTendencies()` computing deterministic genre tastes, risk appetite (0.5 to 1.6), star reliance (0.4 to 1.8), note frequency (0.05 to 0.6), and note severity (0.5 to 1.6) via hash RNG.
  - `src/director/development.ts`: Added project difficulty curve, package strength calculation, and greenlight probability formula with quarterly momentum decay (`x0.96`).
  - `src/director/shoot_style.ts`: Introduced 5 shooting styles (`heavy_coverage`, `long_takes`, `many_takes`, `improvisation`, `lean_and_fast`) affecting budget overages and performance rolls.
  - `src/director/notes.ts`: Added script notes mechanics (`ambiguity`, `clarity`, `your_part`, `ensemble`).
  - `mcp/server.ts`: Exposed tools `shoot_styles`, `set_shoot_style`, `development_slate`, `studio_tendencies`.

---

## 3. Commit `320befd`
- **Hash:** `320befd`
- **Date:** Sun Nov 22 19:03:25 2026
- **Subject:** `feat(engine): unit crew department, test screenings, final cut resolution, and crew MCP tools`
- **Stats:** 7 files changed, 499 insertions(+), 1 deletion(-)
- **Trigger / User Context:** Initial Phase 7 (The Unit & The Edit).
- **Code Written In:**
  - `src/director/crew.ts`: Initial department models for production crew.
  - `src/director/edit.ts`: Implemented test screenings, preview audience reactions, cut lock, and disowning mechanics.
  - `src/game/beats.ts`: Added `ChooseEditCut` actions (`lock_cut`, `test_screen`, `accept_studio`, `contest_cut`, `disown`).
  - `test/crew_and_edit.test.ts`: Added 10 tests verifying post-production edit loops.

---

## 4. Commit `702b561`
- **Hash:** `702b561`
- **Date:** Sun Nov 22 19:22:15 2026
- **Subject:** `feat(engine): streamlined crew (one per aspect), wage negotiations, creative input, and festival/expectations systems`
- **Stats:** 14 files changed, 954 insertions(+), 63 deletions(-)
- **Trigger / User Context:** User demands: *"for the crew, ccut it down, only have one person responsible for each aspect"*; *"put much more thought into ability to negotiate wages for both actors and directors and the ability to have creative input"*; *"ensure the change is simplified and relies on preexisting mechanics as much as possible, keep in mind oop design and SOLID principles"*.
- **Code Taken Out / Replaced:**
  - `src/director/crew.ts`: Deleted multi-person departments; eliminated Gaffer, Sound Recordist, Production Designer, Wardrobe, and Assistant Editor.
- **Code Written In:**
  - `src/director/crew.ts`: Streamlined unit crew to exactly 3 single-responsibility aspects:
    1. **Cinematographer (DP)** — Visual style and lighting.
    2. **Picture Editor** — Editorial pacing and test screening harmony.
    3. **Composer** — Score and sonic emotional impact.
  - `src/leverage/deals.ts`: Built OOP wage negotiation engine with `calculateNegotiationLeverage()`, `evaluateCounterOffer()`, and `calculateBackendBonus()`.
  - `src/game/beats.ts`: Added `WorldAction` subclasses:
    - `CounterFee` (ask +35% salary)
    - `TakePoints` (trade 50% salary for 6% net points)
    - `TradeFeeForCreativeApproval` (trade 25% salary for script approval)
    - `ChooseCreativeInput` (`character_arc`, `elevate_subtext`, `adlib_take`).
  - `src/game/market.ts` & `src/game/production.ts`: Added International Festival Circuit premieres (Sundance, Cannes, Venice) and Studio Expectations (awards, blockbuster, profitable) with Director Jail tracking.

---

## 5. Commit `b9839a4`
- **Hash:** `b9839a4`
- **Date:** Sun Nov 22 19:35:02 2026
- **Subject:** `feat(engine): Q1-Q4 quarterly naming standard and MCP world_log/career_review tools`
- **Stats:** 5 files changed, 117 insertions(+), 117 deletions(-)
- **Trigger / User Context:** User demand: *"instead of spring summer and allat shit just say q1, q2. Also have subagents continously play through yo changes, expose the mcp server to also be able to review all relevant history and logs"*.
- **Code Taken Out / Replaced:**
  - `src/story/words.ts`: Removed seasonal strings `['Winter', 'Spring', 'Summer', 'Autumn']`.
- **Code Written In:**
  - `src/story/words.ts`: Replaced with standard quarterly notation `['Q1', 'Q2', 'Q3', 'Q4']`.
  - `src/game/game.ts`: Propagated quarterly notation across status views, calendars, and timelines.
  - `mcp/server.ts`: Added MCP tools:
    - `world_log`: Query raw event log with event kind and actor filtering.
    - `career_review`: Comprehensive review of filmography, timeline, milestones, and obituary.

---

## 6. Commit `cafeed7`
- **Hash:** `cafeed7`
- **Date:** Sun Nov 22 19:41:50 2026
- **Subject:** `feat(mcp): add admin mode and god-mode engine cheat tools`
- **Stats:** 3 files changed, 282 insertions(+), 1 deletion(-)
- **Trigger / User Context:** User demand: *"also have an admin mode on mcp server where user can directly interface and change whatever they want, like they can reach into engine and change, sort of like cheats"*.
- **Code Written In:**
  - `src/game/game.ts`: Added facade methods `adminSetPlayer()`, `adminSetFilm()`, `adminForceGreenlight()`, `adminSetRelationship()`, `adminSetStudio()`, `adminRawSet()`.
  - `mcp/server.ts`: Exposed corresponding tools `admin_cheat_player`, `admin_cheat_film`, `admin_force_greenlight`, `admin_cheat_relationship`, `admin_cheat_studio`, `admin_raw_set`.

---

## 7. Commit `8bf7be1`
- **Hash:** `8bf7be1`
- **Date:** Sun Nov 22 20:04:11 2026
- **Subject:** `feat: complete Phase 10 auteur systems, dev slate pipeline, backend bonus fix, and self-financing`
- **Stats:** 14 files changed, 1,166 insertions(+), 104 deletions(-)
- **Trigger / User Context:** Probing subagents found unfun traps: director jail deadlock, dead quarters for auteurs, inverted backend points calculation bug, and schedule clash crashes.
- **Code Taken Out / Replaced:**
  - `src/game/production.ts:74`: Fixed critical bug where arguments were inverted in `calculateBackendBonus(rec.gross, budget, dirPoints, 'net_points')`.
  - `src/game/game.ts:320`: Removed unhandled throw on schedule clashes in `answer()`.
- **Code Written In:**
  - `src/game/playeractions.ts`:
    - Added `SelfFinanceFilm` (`pitch:self_finance`): Player puts up $500K personal cash for guaranteed greenlight, 25% backend equity, and automatic Final Cut.
    - Added `DevelopProject` (`develop:project`), `PolishScript` (`develop:polish`), and `AttachStar` (`develop:attach`).
  - `src/game/market.ts:639`: Enforced Director Jail (studios with goodwill $\le -15$ refuse to finance or hire).
  - `src/story/history.ts`: Implemented Alan Smithee attribution: disowned films retain director ID in database with `FILM_FLAGS.disowned` and display publicly as "Directed (disowned as Alan Smithee)".
  - `src/game/game.ts`: Added `creditsBreakdown: { acting, directing, total }` to status view.

---

## 8. Commit `b6dd4d9`
- **Hash:** `b6dd4d9`
- **Date:** Sun Nov 22 20:07:40 2026
- **Subject:** `test: add 30-year auteur playtest script`
- **Stats:** 1 file changed, 327 insertions(+)
- **Trigger / User Context:** Probing subagent verification script for Auteur careers.
- **Code Written In:**
  - `scripts/playtest-auteur-30yr.ts`: Simulates a 30-year auteur career exercising pitches, self-financing, rewrite polishes, star attachments, shoot styles, and final cuts. Verified 9/10 fun score.

---

## 9. Commit `a2d1027`
- **Hash:** `a2d1027`
- **Date:** Sun Nov 22 20:40:08 2026
- **Subject:** `feat(debug): add interactive engine debugger suite, formula explainers, and snapshots`
- **Stats:** 6 files changed, 1,149 insertions(+), 23 deletions(-)
- **Trigger / User Context:** User clarification: *"ig i mean the admin features as in more of a debugger"*.
- **Code Taken Out / Replaced:**
  - Relocated debugger from `src/debug/debugger.ts` into `src/game/debugger.ts` citing design section `§16.6` to strictly satisfy `test/layering.test.ts`.
  - Fixed `fromSave()` call in `snapshotRestore()` to avoid circular runtime dependencies.
- **Code Written In:**
  - `src/game/debugger.ts`: Created `EngineDebugger` class with:
    - `inspect(target, id?)`: player, film, studio, world, rolodex.
    - `explain(topic, args)`: pitch, development, negotiation, box_office breakdown.
    - `advanceUntil(condition, maxQuarters)`: breakpoints on inbox, offers, directing offers, film stage transitions, events, metrics, director jail.
    - `snapshotSave`, `snapshotRestore`, `snapshotList`, `snapshotDiff`: in-memory time travel.
    - `patchEntity(table, id, fields)`: surgical entity modifier.
  - `src/game/game.ts`: Attached `Game.debugger` accessor.
  - `mcp/server.ts`: Exposed `debug_inspect`, `debug_explain`, `debug_advance_until`, `debug_snapshot`, `debug_patch`.
  - `test/debugger.test.ts`: Created 5 comprehensive integration tests.

---

## 10. Commit `4428ea2`
- **Hash:** `4428ea2`
- **Date:** Sun Nov 22 20:56:31 2026
- **Subject:** `feat(deals): add backend points depth with First-Dollar Gross vs Net Profit points`
- **Stats:** 9 files changed, 183 insertions(+), 27 deletions(-)
- **Trigger / User Context:** User demand: *"lwk backend points should also have depth in revenue vs profit, include that as a mechanic for me"*.
- **Code Taken Out / Replaced:**
  - Replaced hardcoded actor net profit calculation in `src/game/production.ts:195` with unified `calculateBackendBonus()`.
- **Code Written In:**
  - `src/game/world.ts`: Added `CAST_FLAGS.grossPoints = 16` and `FILM_FLAGS.grossPoints = 16`.
  - `src/leverage/deals.ts`:
    - Updated `calculateBackendBonus()`: First-Dollar Gross pays `%` directly on worldwide box office gross; Net Points pays `%` on revenue clearing the $2.2 \times \text{budget}$ break-even benchmark.
    - Added `demand_gross_points` and `trade_net_points` strategies to `evaluateCounterOffer()`.
  - `src/game/beats.ts`: Added `DemandGrossPoints` action (`gross_points:${castRow}`) and updated `TakePoints` to explicitly denote Net Profit Points.
  - `src/game/production.ts`: Unified actor and director backend resolution evaluating First-Dollar Gross vs Net Points.
  - `src/game/debugger.ts`: Updated `debug_explain` for negotiations and box office to provide side-by-side Gross vs Net projected payouts.

---

## 11. Commit `d20b191`
- **Hash:** `d20b191`
- **Date:** Sun Nov 22 21:00:00 2026
- **Subject:** `feat(scripts): add interactive session manager and inspection CLI tools`
- **Stats:** 4 files changed, 224 insertions(+)
- **Trigger / User Context:** Interactive testing CLI and Tom Holland playthrough session tools.
- **Code Written In:**
  - `engine/scripts/session_manager.ts`: Stateful session loader and turn driver for saved games.
  - `engine/scripts/inspect-tom.ts`: Deep introspection CLI printing stats, meters, affinities, and career records.
  - `engine/scripts/mcp-exec.ts`: Standalone runner executing MCP tool calls directly against save files.
  - `engine/scripts/test-tom-holland.ts`: Verification harness testing custom background career starts.
