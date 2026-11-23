# Callback Project — User Directives, Principles & Master Plan

## 1. Core Principles & Philosophy (Non-Negotiable)
- **Living, Breathing World:** The world is simulated systemically and runs continuously whether or not the player acts. NPCs and player share the same core rules and spine (one calendar, one standing model, one legibility engine, one rolodex).
- **The Decision Test (§0.1):** Every system must produce a choice where two options are defensible. No chores, rote maintenance, or mathematical upkeep buttons.
- **Player Agency & Always An Option:** The player must always have options to act—pitch projects, audition, negotiate, campaign, defend creative vision, take risks, call in favours.
- **No Hardcoded Numbers / Organic Variability:** Never use rigid static constants for world interactions, outcomes, offers, or tendencies. Always derive values from seeded distributions, gaussians, uniform spreads, and natural variance across ranges.
- **Prompt Budget (≤ 8 pushed prompts/year):** Quiet quarters fold without dead clicks; inbox prompts only fire when a human decision is needed.
- **Attribution & Facts vs Story Layer:** The simulation computes and logs raw objective facts (ratings, box office, quarters, events). The story layer interprets and generates prose. Every outcome connects cleanly to its causes.
- **OOP Design & SOLID Architecture:** Each aspect of production has a single clear owner (Single Responsibility Principle). Mechanics reuse preexisting pipelines (`WorldAction`, `ChoiceView`, `beats.ts`, `inbox.ts`) without redundant parallel subsystems.
- **Clear Quarterly Terminology (Q1, Q2, Q3, Q4):** No seasonal ambiguity ("spring", "summer", "autumn", "winter"); all calendars, quarters, logs, and state labels use clear, standard quarterly notation (Q1, Q2, Q3, Q4).

## 2. Technical & Architectural Commitments
- **TypeScript Engine & MCP Server:** Work concurrently on the engine systems and the Model Context Protocol (MCP) server so users/agents can play Callback via JSON-RPC stdio.
- **Continuous Subagent Playtesting & Auditing:** Deploy testing subagents acting from the perspective of normal players, making authentic choices, noticing weird quirks or balance bugs, and reporting them back for rapid iteration. Dedicated auditor subagent reviews SOLID compliance, schema validity, and budget constraints.
- **Deterministic RNG Streams:** Counter-based pseudo-random streams (`stream(seed, Purpose, ...)`). New purposes must use the next available integer (`negotiate: 23`, `creative: 24`).
- **Regular Git Commits:** Regularly commit working versions to git to safeguard progress and milestone history.

## 3. Systems Implementation Pipeline
- [x] **Phase 1b:** Fix publicist booking lock (0-quarter cost) and annual heat lift scaling to resolve Prize career regression.
- [x] **Phase 2:** Global audit events (`world_year`, `studio_year`, `franchise_installment`) with $O(1)$ counting.
- [x] **Phase 3:** Studio tendencies (`studio/tendencies.ts`) with deterministic hash-derived taste, risk appetite, star reliance, and note frequency.
- [x] **Phase 4:** Development & greenlight pipeline (`director/development.ts`) with momentum decay, difficulty, package strength, and greenlight probability.
- [x] **Phase 5:** Entity interactions & script notes (`director/notes.ts`), clash avoidance, and calling in favours.
- [x] **Phase 6:** Crew, shoot styles, budget overage risk, and final cut / disown options (`director/shoot_style.ts`).
- [x] **MCP Server Concurrency & Deep History Inspection:** Expose all new systems directly through MCP server tools:
  - `shoot_styles`, `set_shoot_style`, `development_slate`, `studio_tendencies`
  - `crew_departments` (streamlined 3-aspect unit)
  - `negotiate_deal`, `creative_input`, `studio_expectations`
  - `world_log` (raw event log with kind and actor filtering)
  - `career_review` (comprehensive filmography, timeline, milestones, and obituary)
  - `history` view expanded to include `'events'` and `'milestones'`.
- [x] **Player Playthrough Subagents:** Run automated career playthrough sessions via MCP and evaluate game balance, career variety, and satisfaction (`scripts/mcp-player.ts`).
- [x] **Phase 7 (The Unit & The Edit — Streamlined):** Unit crew cut down to 3 single-responsibility aspects: Cinematographer (Visual), Picture Editor (Editorial), Composer (Sound) with exactly one person responsible per aspect. Post-production edit resolution, test screenings, reshoots, and final cut resolution (`director/crew.ts`, `director/edit.ts`, `beats.ts`, `events.schema.json`).
- [x] **Phase 8 (Deep Wage Negotiation & Creative Input):** Actor & director wage counter-offers (`push_fee`), backend points trade-offs (`trade_points`), creative control / script approval clauses (`creative_clause`, `SCRIPT_APPROVAL_FLAG`), on-set ad-lib takes (`adlib_take`), character arc reshaping, and subtext elevation (`leverage/deals.ts`, `beats.ts`, `market.ts`).
- [x] **Phase 9 (Festival Circuits & Studio Expectations / Director Jail):** International festival circuit premieres (Sundance, Cannes, Venice) with festival buzz and distribution acquisition odds; studio expectations (awards, blockbuster, profitable) with trust scaling and Director Jail mechanics (§7.12, §10.3, §13.8, §14.8).
- [x] **Quarterly Naming Standard:** Replaced seasonal terms ("Winter", "Spring", "Summer", "Autumn") with clean, unambiguous quarterly terms ("Q1", "Q2", "Q3", "Q4") across `words.ts`, `game.ts`, calendar, and status views.
- [x] **Admin Mode & God-Mode Engine Cheats:** Expose direct engine state manipulation tools on MCP server:
  - `admin_cheat_player`: Directly set cash ($M), standing meters, craft, gift, drive, and spending floor.
  - `admin_cheat_film`: Directly mutate any film (budget, script quality, momentum, stage, chaos, shootStyle, dirFee, dirPoints).
  - `admin_force_greenlight`: Bypass development momentum to force greenlight any project immediately.
  - `admin_cheat_relationship`: Set affinity (-100 to 100) and owed favours with any NPC in the world.
  - `admin_cheat_studio`: Set studio goodwill/trust (-50 to 50), lifting director out of Director Jail instantly.
  - `admin_raw_set`: Low-level state modifier to write to any cell of any world table directly.
- [x] **Phase 10 (Auteur & Director Systems Realization & Probing Fixes):**
  - **Director Backend Points Fixed:** Corrected parameter mapping in `calculateBackendBonus(gross, budget, points, 'net_points')` so director profit shares pay out properly on hits.
  - **Enforced Director Jail with Escape Routes:** Studios where trust <= -15 refuse directing offers and pitch financing. Added escape routes: self-financing micro-budgets ($500K personal cash), calling in producer favours, or acting roles to rebuild trust.
  - **Self-Financed Micro-Budget Action (`SelfFinanceFilm`):** Player can put up $500K of personal savings for guaranteed greenlight, 25% backend equity, and automatic Final Cut (`pitch:self_finance` and MCP tool `self_finance_film`).
  - **Active Development Slate Loop (`STAGE.development`):** Added `DevelopProject` (`develop:project`), `PolishScript` (`develop:polish`), and `AttachStar` (`develop:attach`) allowing players to develop scripts, rewrite drafts (+10-15 quality), and attach stars to accelerate greenlight odds.
  - **Alan Smithee Lore & History Credit:** Disowning a film under Alan Smithee retains true director record with `FILM_FLAGS.disowned`, displays as "Directed (disowned as Alan Smithee)" in filmography, and emits trades press headline.
  - **Narrative Flavor on Director Inboxes:** Populated evocative titles and narrative body text for `script_note`, `shoot_style`, and `edit_cut`.
  - **Full Director Milestone Event History:** `script_note`, `shoot_style`, `edit_cut`, `festival_premiere`, `studio_expectation` now render fully into career timelines and trade press.
  - **Self-Casting Recognition:** Directing self-castings are acknowledged ("You cast yourself in [Film Title]").
  - **Graceful Schedule Clash Handling:** Stale inbox offer clashes no longer crash the engine with uncaught exceptions; they cleanly decline with descriptive news lines.
  - **MCP Tools Expansion:** Exposed `self_finance_film`, `develop_project`, `polish_script`, `attach_star` directly on the MCP server.
