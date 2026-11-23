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
- [x] **Phase 11 (Interactive Engine Debugger & Introspection Suite):**
  - **Debugger vs Cheat Architecture:** Transitioned raw admin tools into a first-class interactive engine debugger (`src/debug/debugger.ts`) designed for deep introspection, mathematical transparency, non-destructive time travel, and pinpoint entity modification.
  - **State Introspection (`debug_inspect` / `dbg.inspect`):**
    - `player`: Inspects career standing, finances, heat, awards, unfulfilled promises, creative clauses, active calendar schedules, and current inbox items.
    - `film`: Inspects film record, genre, budget, script quality, director, cast attachments, shooting style, unit crew, post-production state, and box office gross.
    - `studio`: Inspects studio kind, tendencies (genre tastes, risk appetite, star reliance, note frequency/severity), slate capacity, and player trust/goodwill.
    - `world`: Inspects macro simulation census, active production pipeline, release schedules, and 10-genre heat leaderboard.
    - `rolodex`: Inspects full network of relationships, affinity meters, and owed favours with directors, actors, and studio heads.
  - **Formula & Math Explainer (`debug_explain` / `dbg.explain`):**
    - `pitch`: Step-by-step breakdown of pitch scoring (director standing vs budget difficulty, star attachment lift, relationship bonus, and greenlight odds).
    - `development`: Momentum, package strength, script quality, and difficulty curve evaluation.
    - `negotiation`: Player vs studio leverage metrics, counter-offer push odds, creative clause approval threshold, and backend point equity valuation.
    - `box_office`: Multiplier breakdown, critic bias by genre, star power, buzz multiplier, and break-even revenue benchmarks.
  - **Execution Watchpoints & Breakpoints (`debug_advance_until` / `dbg.advanceUntil`):**
    - Step through simulation quarters until trapping on specific conditions: `inbox` (pending decisions), `offer` (acting offers received), `directing_offer` (directing pitches/offers), `film_stage` (when a targeted film reaches casting/shooting/post/released), `event` (specific event kind emitted), `metric` (threshold comparison on cash, heat, prestige, etc.), or `director_jail` (studio goodwill <= -15).
  - **Time-Travel Snapshots & Branching (`debug_snapshot` / `dbg.snapshot*`):**
    - Capture in-memory snapshots of full game state (`save`), restore previous states (`restore`), view snapshot catalog (`list`), and compute structural delta between two points in time (`diff`).
  - **Surgical Entity Patching (`debug_patch` / `dbg.patchEntity`):**
    - Safe, validated live mutation of records in `people`, `films`, `studios`, or `player` without corrupting relational integrity.
  - **MCP Server Integration:** Exposed `debug_inspect`, `debug_explain`, `debug_advance_until`, `debug_snapshot`, `debug_patch` tools with full input validation and schemas.
- [x] **Phase 12 (Backend Equity Depth — Gross Revenue vs Net Profit):**
  - **First-Dollar Gross (FDG / Revenue Points) vs Net Profit Points:**
    - First-Dollar Gross pays direct percentage on worldwide box office receipts starting from ticket #1, completely bypassing studio distribution fees, marketing costs, and Hollywood accounting.
    - Net Profit Points pays only after production budget and marketing clear the $2.2 \times \text{budget}$ break-even benchmark.
  - **Contract Actions & Negotiation Strategies:**
    - `TakePoints`: Takes 6.0% Net Profit Points (trades half salary; pays out if film clears $2.2 \times \text{budget}$).
    - `DemandGrossPoints` (`deal_gross_points` / MCP strategy `demand_gross_points`): Demands 2.0% to 5.0% First-Dollar Gross. Requires high star leverage ($\ge 1.4$ / Heat $\ge 45$); on moderate leverage studio compromises with generous Net Points.
    - Updated `CAST_FLAGS` and `FILM_FLAGS` with bitmask `grossPoints: 16`.
  - **Production Payout Architecture (`production.ts`):**
    - Unified actor and director backend resolution using `calculateBackendBonus(gross, budget, points, pointsKind)`.
    - Automatically recognizes self-financed indie films as First-Dollar Gross equity.
  - **Transparency & Math Explainers:**
    - Debugger `explain('negotiation')` and `explain('box_office')` break down side-by-side projected payouts for Gross Revenue Points vs Net Profit Points and report the break-even hurdle.

## 4. Pending Bug Fixes & Engine Pipeline Improvements
- [ ] **Phase 13 (Director Casting Agency: Greenlight-to-Booking Seam):**
  - **Issue Identified:** When a player-directed project in the development slate (`STAGE.development`) achieves greenlight during quarterly advancement (`stepDevelopment` in Phase 2 `slate`), its stage changes to `STAGE.casting`. However, `stepDevelopment` does not push an inbox prompt or yield input to the player (`needsInput(world)` remains false). As a result, the quarterly `SystemPipeline` immediately executes Phase 3 (`casting`) in the very same tick. The studio's casting algorithm auto-fills all open slots with NPC candidates and locks the film into `STAGE.booked`, completely bypassing the director's agency and depriving the player of the opportunity to use `castNamed` (`cast` tool) to cast themselves or attach actors to their own film.
  - **Required Architecture Fix:**
    - Introduce an explicit decision step / inbox yield between Greenlight and Booking:
      - When a player-directed project is greenlit in `stepDevelopment`, push a `project_greenlit` inbox prompt (e.g. `{ kind: 'project_greenlit', film }` or yield `needsInput`).
      - Keep the film in `STAGE.casting` until the player has a full turn to review the package, issue cast offers via `castNamed`, and confirm the casting slate.
      - Only after the player answers the prompt or explicitly passes casting to the studio should `castParts` auto-fill remaining open slots and transition the film to `STAGE.booked`.


- **Phase 14 (Agent Search Seam: Population-Wide Uniform Sampling Seam):**
  - **Issue Identified:** In `SeekAgent.apply` (`engine/src/game/playeractions.ts`), the agent search routine attempted to find interested agents by running 80 iterations of random sampling over the entire world population: `r.int(0, p.size - 1)`. In a simulated world with ~16,741 citizens where only ~268 are licensed agents (`ROLE.agent`), each draw had only a ~1.6% chance of hitting an agent. Sampling 80 times across 16,741 entries has a ~27.4% mathematical probability of selecting zero agents whatsoever, and an overwhelming probability of missing qualified agency heads matching player criteria. If no agent was found (`yes.length === 0`), `SeekAgent` returned early without generating an inbox prompt, while still having marked the player as `booked` for the quarter. A player who spent an entire quarter taking general agency meetings got completely blanked with no offers or choices.
  - **Architecture Fix Applied:**
    - In `SeekAgent.apply`, pre-filter active living agents from `p` into a dedicated candidate pool (`agents`) before sampling.
    - Sample up to 80 meetings directly from the valid `agents` pool, evaluating their utility function and Gumbel noise against the player's client profile.
    - Ensures actors with Heat and Star Power reliably receive competitive representation offers from distinct agency tiers (Big vs. Boutique).

- **Phase 15 (Agency Exposure & Audition Dynamic Volume: Organic Heat & Market Variance):**
  - **Issue Identified:** In `applications()` (`engine/src/game/market.ts`), the number of applications generated per quarter was locked to a rigid static formula: `n = Math.round(3 * agentFactor)`. This violated Core Principle §1 ("No Hardcoded Numbers / Organic Variability"). It failed to account for the player's personal Heat, Recognition, and market buzz, and had zero organic variance. An A-list star with Heat 60 had the exact same submission count as an unknown actor with Heat 0 under the same agency tier, and the count never varied quarter-to-quarter.
  - **Architecture Fix Applied:**
    - Upgraded `applications()` to dynamically incorporate the player's personal Heat and Recognition (`heatLift = 0.04 * heat + 0.02 * recognition`).
    - Combined agency baseline reach (`agentFactor`) with player momentum.
    - Added organic quarterly Gaussian variance (`r.gauss(0, 1.25)`), allowing casting breakdowns to naturally ebb and flow with market cycles (e.g. 10–14 submissions/quarter for a hot in-demand client with top agency representation).

- **Phase 16 (Procedural Name Generation Overhaul: People, Studios, and Films):**
  - **Issue Identified:** In `engine/src/core/names.ts`, names across the entire simulation were derived from tiny, formulaic pools:
    - 60 first names and 60 last names for all 16,741 simulated citizens.
    - 20 prefixes and 8 suffixes for all studios (only 160 studio names).
    - 20 `TITLE_A` prefixes and 20 `TITLE_B` nouns for all films in cinema history (only 400 total combinations, producing repetitive Mad-Libs titles like *The Quiet Country*, *The Sweet Country*, *A Quiet Weather*, *Bright Country*, *The Last Promise*, *The Lost Promise*).
  - **Architecture Fix Applied:**
    - **Person Names:** Expanded to 250+ first names and 350+ surnames spanning authentic global cinema heritage (Anglo, Romance, East Asian, South Asian, African, Nordic, Slavic, Middle Eastern), yielding 87,500+ unique name combinations while preserving pinned continuity for established player relationships (Ada Ekström, Elias Ward, Theo Kowalski, Ada Nakamura, etc.).
    - **Studio Names:** Implemented four distinct institutional naming architectures (Prestige Majors, Atmospheric/Geographic Studios, Auteur/Boutique Labels, and Founder Partnerships).
    - **Film Titles:** Replaced the rigid single-template formula with 8 distinct grammatical and cinematic title patterns (The [Adj] [Noun], [Adj] [Noun], [Noun] of [Noun], One-word punchy impact titles, Gerund actions, Compound pairs, Poetic atmospheric phrases, and Subtitled franchise entries), drawing from hundreds of evocative words to produce millions of varied, genre-resonant film titles.

- **Phase 17 (Externalized Lexical Dataset: names.json Integration):**
  - **User Directive:** "how about you store the names in another json and have the names.ts directly call that json?"
  - **Architecture Fix Applied:**
    - Created `engine/src/core/names.json` containing complete lexical datasets across all categories.
    - Configured `engine/tsconfig.json` with `"resolveJsonModule": true`.
    - Refactored `engine/src/core/names.ts` to import `names.json` directly (`import DATA from './names.json' with { type: 'json' }`), strictly separating data storage from deterministic hashing and formatting logic.

- **Phase 18 (True Procedural Generation: Multi-Cultural Markov Chains & Recursive PCFG Grammars):**
  - **User Directive:** "you're still doing a lot of hardcoding. Look at procedural name generation, research it online"
  - **Issue Identified:** Relying purely on static string lookups (`names[h % names.length]`) and hardcoded string concatenations in switch statements is fundamentally template-based Mad Libs, not true procedural synthesis. It lacks the ability to generate completely novel, unique, culturally distinct names or recursive genre-aware cinematic titles.
  - **Architecture Implemented:**
    1. **Multi-Cultural Phonotactic Markov Models (`MarkovChain`):**
       - Implemented order-3 character n-gram Markov transition models with order-2 backoff, trained on distinct linguistic corpora in `names.json`: Anglo/Celtic, Romance/Latin, East Asian, South Asian, African, Nordic/Slavic, and Middle Eastern.
       - Integrated rigorous phonotactic filters: minimum/maximum character boundaries (3–11), prohibition of triple identical characters, consonant cluster limits (no 4 consecutive consonants), and mandatory vowel presence.
       - Generates infinite novel, culturally coherent, believable, and pronounceable names on the fly.
    2. **Recursive Probabilistic Context-Free Grammar (`GrammarEngine`):**
       - Implemented a Tracery-style recursive PCFG engine supporting nested non-terminals (`#formula#`, `#concept#`, `#visceral#`), English modifiers (`.capitalize`, `.title`, `.s`), and recursion depth limits.
       - **Genre-Conditioned Titles:** Directly routes generation according to film genre (`action`, `thriller`, `drama`, `crime`, `scifi`, `horror`, `romance`, `comedy`, `adventure`, `mystery`), generating structurally and stylistically authentic cinematic titles.
       - **Franchise Expansion:** Dynamically attaches titled subtitles or Roman numerals for sequels (`installment >= 2`).
       - **Studio Corporate Morphology:** Synthesizes major conglomerates, atmospheric geographic labels, auteur boutiques, and founder partnerships (incorporating procedurally generated surnames).
    3. **Pinned Continuity:**
       - Pinned maps (`pinnedNames` and `pinnedFilms`) protect existing player contacts (Ada Ekström, Elias Ward, Theo Kowalski, Jules Ueda) and established career titles (*The Cost of Grace*, *The Hard Mirror*, *Dark Highway*) so active playthrough history remains seamless.


