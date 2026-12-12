# The Open Calendar — Game Design and Engine Structure Redesign

Status: **proposal, revision 2, 2026-11-20.** Nothing in this file is built yet. Slices S0–S3 are
behaviour-preserving and may proceed. Every slice marked "changes outcomes" needs the user's
approval before it is built. Revision 2 folds in the critic review (IDs R1–R21).

Inputs: `../ux/06-playtest-critique.md` (finding IDs A1–E8), `gameplay-simplification-review.md`
§4–§6, `world-sim-plan.md` §2, §4–§6 and §9, part-00's four design rules and §0.2's prompt budget.

## 0. Decisions already made (user, 2026-11-20)

| Question | Decision |
|---|---|
| What "OOP" means here | **Classes with behaviour over frozen state.** Actions, beats and systems are classes behind shared interfaces. State stays immutable: performing an action returns a new state. CLAUDE.md's conventions (frozen dataclasses, `replace`, one-way imports, docstrings citing sections) stay. |
| May outcomes change? | **Restructure first.** S0–S3 change code shape only; careers must replay identically. Design changes then land one at a time, each checked against part-14's targets. |
| What "organic and open" means | **An open calendar.** The player decides what to do with their time. Offers, calls and trouble arrive from the world and the people they know. |
| The UI meanwhile | Small fixes only (quick task 261120-hjg). Hub and decision screens are rebuilt on the new loop. |
| **Engine language (later the same day)** | **The engine is redesigned in TypeScript**, as a new dependency-free package that runs in the browser (and in Node for tests). It implements the open calendar directly rather than first restructuring the Python. The Python engine stays as the reference for formulas: TS formulas are checked against Python-generated test vectors. Byte-identical career replays across languages are not a goal (different RNG). This supersedes §7's Python slices S1–S3; world-sim's Rust core is shelved until the user revisits it. |
| **Scale and stats (same day)** | The TS engine is built whole, not in stopping slices. It runs world-sim's full population (~10k actors, ~1k directors/producers, ~1k others, ~100 studios, ~600 films/year) in a data-oriented store, with every NPC using the player's actions. People are a few **tendencies** (about 4–6) instead of many stats; the Python engine's variable sprawl is collapsed to the ideas that carry design intent (`engine/DESIGN.md` lists them). A game-designer critic agent reviews the design and play against part-00, part-03's pillars and the inspirations (BitLife's actor pack, Football Manager-style hidden reads). |

## 1. What is wrong with the design today

Most playtest findings come from four structural facts.

**1.1 The year is a script.** Every year runs board → deal → prep → shoot → release → Reckoning.
The player never decides what to do with their time, which is what the calendar exists to express
(part-00 §0.6). Results: open quarters nobody can use (the engine allows a second role; the loop
never offers one), dry years that are three clicks of nothing (B7), and the biggest lever in a
career, the agent, buried in a tab (B1).

**1.2 Nothing comes from the world.** Offers are 20–30 independent rolls a year that ignore
Standing (E4). Rolodex check-ins have no measured effect (B9). A relationship never produces an
opportunity.

**1.3 The game state lives in two places.** `FullState` is frozen. A project in progress lives in
about 35 mutable private fields on `Session` (`_role`, `_board`, `_approvals`, `_prep_choice`,
`_scenes`, `_actor_quarters_this_year`, …). So one film a year is enforced only in the browser,
`accept()` can overwrite quarters already spent (`session.py:556`, E6), and an NPC can't take the
player's actions: the actions are welded to one object's private fields.

**1.4 There is no goal.** Ambition is inert (B2, E3). Money and your own films are invisible.
Standing changes band about 4 times in 68 years (B3), and its top two bands are never reached (E4).

## 2. Design goals

1. **Time is the currency, and every cost is said out loud** before the player commits (A3).
2. **The world comes to you.** Opportunities are events from systems and people.
3. **Every prompt is a real choice** (§0.1's Decision Test). A lever that is always right is not a
   choice: it happens automatically and is announced (R2: the agent).
4. **Reveal by relevance.** An action appears only when it can do something (R4: no "Rest" at full
   health, no "Hang it up" at 22).
5. **A prompt budget.** At most **8 prompts in a normal year** (part-00 §0.2 budgets about 13).
   Quiet quarters pass without asking (R5).
6. **The goal is visible.** Ambition sets what the game measures; the hub shows progress; the
   obituary gives a verdict.
7. **Parity.** The player and every NPC choose from the same action objects (world-sim §4.1).

## 3. The open calendar

### 3.1 Inbox and stance: who asks whom (R5, R6)

- **Inbox = someone asking you.** Each item has its own buttons and a default if left unanswered:
  an offer, a booking beat (prep, a scene), an awards invitation, a studio hire offer, a strike
  vote, a health scare. Only inbox items that need an answer interrupt (ux/05's push rule).
- **Stance = what you're doing with your time.** A sticky setting, changed whenever the player
  wants, never re-asked each quarter:

| Stance | Each free quarter |
|---|---|
| **Keep auditioning** (default) | Applications go out, half as many while you are booked; offers arrive as inbox items |
| **Take side work** (R9) | A play, a commercial, a day job: small money, a little craft, keeps you visible |
| **Lie low** | Nothing goes out; health and burnout recover (only shown once they are visible in words) |

- **Actions = you asking the world, once.** Rare, deliberate verbs that appear by relevance:
  *Call in a favour* (when a favour exists), *Pitch a film* (once directing is open), *Campaign*
  (as the answer to an awards item), *Disappear* (once Heat is high), *Hang it up* (from about 55).

A booked quarter still sends a few applications, fewer than a quarter spent looking (the user's
rule, 2026-11-27). Only parts that fit your calendar count, so a long booking can leave none, and with a
single open part both send one. When you give a number of quarters to pass, time never moves further than that.

A quarter with nothing in the inbox passes on its own under the stance. A run of quiet quarters
folds into one line on the hub ("Spring and summer: auditions, nothing landed").

### 3.2 The first quarter (R4, R17)

1. **Hub, age 22, Q1.** One line: "A year is four quarters. Roles book quarters. Everything else
   comes to your inbox." Stance: *Keep auditioning*. Inbox: one item.
2. **Inbox:** the guaranteed first offer (pending decision §8.1): "A non-union short, 1 quarter,
   pays $8K. Your first credit." Buttons: *Take it* / *Pass*.
3. **Take it:** the booking holds Q1. Its beats arrive as inbox items in order: prep, then three
   scenes (one prompt each, ux/03 §4), then a wrap card.
4. **Q2–Q4** pass under the stance. Offers that land arrive as inbox items. The reveal for the
   short arrives when it releases (§3.3), with its cause lines (E7).
5. **Year end:** the Reckoning (§3.5). First-year prompt count: 1 offer + 4 beats + 0–2 offers.

### 3.3 Offers, bookings and timing (R13)

- **An offer** names its start quarter, its length in quarters and its fee. It **expires** at its
  start quarter. An offer that overlaps a booking shows the conflict in words ("Clashes with *The
  Second Debt* in Q3") and can only be taken by dropping the other (a later, separate decision).
- **A booking** holds its quarters. Its **beats** are pending decisions attached to it, each with a
  quarter, a default and a deadline: deal (only when a live fork exists, §6.3), prep (first
  quarter), scenes (spread across the booked quarters), rating (only under studio pressure, B6),
  release (only when the actor's influence changes the studio's choice, B5).
- **Release and reveal** land a fixed number of quarters after the wrap (films: 2; series: at the
  season's end). A reveal can land in the next year; it is an inbox item like any other.
- **One booking per quarter** is enforced by the engine (fixes the client-only rule, E6).

### 3.4 Organic sources (R9, R3)

| Source | Produces |
|---|---|
| Casting market (reads Standing, agent tier and Persona; S4c) | Offers, more and better as you rise (E4) |
| People you have worked with | Most relationships form on set. A Familiar-or-closer director or producer can send an offer or ask a favour (fixes B9's zero payoff) |
| Agent | Signs you automatically when eligible; announced as an inbox line, not a button (R18, B1) |
| Awards season | An invitation when a film is in contention (E4's gate fixed in S5) |
| Life, guild, genre cycle | Health, family, strike and trades items |

### 3.5 The year end and the goal

The Reckoning is a short card (ux/03 §7): the year's film(s), money in words, one line of progress
toward the ambition, and at most one relationship or Persona line. Dry years fold into one card
(B7). The obituary scores the career against the ambition (§0.4, E3).

### 3.6 What this replaces

- The simplification review §4 "year, after" table: its stops become booking beats; "Offers"
  becomes the auditioning stance plus offer items; "push harder" disappears.
- ux/02's "what's happening" card becomes the inbox's top item; ux/03's seven stops become beats.
- The empty first year (A2) is closed by the first offer (§8.1) and folded quiet quarters.

## 4. Engine structure (OOP over frozen state)

### 4.1 Interfaces in `core/` (R10–R13)

`core/` keeps depending on nothing. State is always the world state (today `FullState`, later the
world-sim store), so there is no `Generic` parameter (R12).

```python
@dataclass(frozen=True)
class Cost:
    quarters: int = 0
    money_millions: float = 0.0

class Event:                       # base class; every event type is a frozen dataclass subclass
    kind: ClassVar[str]
    person_id: str | None          # None = for everyone (a trades line)
    def text(self) -> str: ...     # player-facing sentence (ux/05)

class Action(ABC):                 # a concrete, already-parameterised choice: TakeRole(offer_id="o17")
    key: ClassVar[str]             # frozen dataclass subclasses; enumerable, hashable, comparable
    def cost(self, state) -> Cost: ...
    def describe(self, state) -> dict: ...                  # plain data for the UI
    def perform(self, state, rng) -> tuple[state, tuple[Event, ...]]: ...

class ActionSource(ABC):           # lists the concrete Actions a person can take right now
    def actions_for(self, state, person_id: str) -> tuple[Action, ...]: ...

class Beat(ABC):                   # a pending decision attached to a booking
    quarter: int; deadline: int
    def options(self, state) -> tuple[Action, ...]: ...      # each option is an Action
    def default(self, state) -> Action: ...

class System(ABC):                 # a part of the world that moves on its own
    key: ClassVar[str]
    phase: ClassVar[int]           # world-sim §5.0 order
    cadence: ClassVar[str]         # "quarterly" | "yearly"
    def tick(self, state, rng) -> tuple[state, tuple[Event, ...]]: ...
```

- **Actions are frozen value objects** (R10). `available_actions(person)` returns concrete
  instances, so an NPC policy scores an enumerable set (world-sim §4.2's utility over options), and
  the player's click is the same object. Nothing free-form crosses `perform`.
- **Events are typed frozen subclasses** with tuple fields, never a mutable `dict` (R11). They
  convert to plain data at the `Session` boundary.
- **`SystemPipeline`** runs systems by cadence and phase and stops when an inbox item needs input
  ("run until input", world-sim §5.0, R13).
- **RNG.** Through S3 the existing shared `random.Random` is passed unchanged, so replays stay
  identical. S4 introduces a stream interface (`rng_for(entity_id, purpose)`) matching world-sim
  §6, before any NPC uses the actions (R14).

### 4.2 State

- `FullState` gains a frozen **`Calendar`** (year, quarter, bookings), a frozen **`Inbox`**, and
  the **stance**.
- **`Booking`** lives in `actor/` (it holds a `Role`, and `actor/` beats must import it; the
  one-way rule forbids putting it in `simulation/`, R13).
- `Meter`/`StandingModel` stay the one mutable exception, always `.copy()`-ed before going into
  frozen state (watch `_last_result`'s copies in S1, R15).

### 4.3 Where classes live

| Layer | Contents |
|---|---|
| `core/` | `Cost`, `Event`, `Action`, `ActionSource`, `Beat`, `System`, `SystemPipeline` |
| `actor/` | `Booking`; `PrepBeat`, `SceneBeat`, `RatingBeat`; side-work and audition systems that use only actor functions |
| `rolodex/`, `leverage/`, `life/`, `awards/`, `director/`, `world/` | Their own actions and systems (`leverage/AgentSystem`, `rolodex/CoWorkSystem`, `life/LifeSystem`, `director/Pitch`, …) |
| `simulation/` | Cross-package actions and beats (`TakeRole`, `DealBeat`, `ReleaseBeat`, `CastingMarket`), registry wiring, `Session` |

### 4.4 `Session` becomes thin

New surface, all plain data: `calendar()`, `inbox()`, `stance()`, `set_stance(key)`,
`available_actions()`, `perform(action_id)`, `answer(item_id, option_id)`, `advance()`. Every
current verb stays as a thin alias (simplification review §5), so `cli.py`, the bridge, the MCP
server and the web routes keep working unchanged through S3.

### 4.5 Why not mutable objects, and why not an ECS

Mutable objects would break the deterministic replays the tests and the Rust parity plan rely on
(world-sim §6, §7.5). world-sim §7.2 rejects an ECS for the Rust store; these Python classes are
the behaviour layer and map onto that store's grouped columns unchanged.

## 5. Today's verbs, mapped

| Today (`Session`) | Becomes | Package |
|---|---|---|
| `offer_board`, `generate_more_listings` | Auditioning stance + `CastingMarket` system → offer items | `simulation/` |
| `accept`, `decline_board` | `TakeRole(offer_id)`, `PassOffer(offer_id)`; only real offers count as declined (E6) | `simulation/` |
| `choose_deal`, `request_holdout`, `sign_multi_picture_deal` | `DealBeat`, one live fork | `simulation/` |
| `choose_prep`, `play_scene`, `choose_rating_stance` | `PrepBeat`, `SceneBeat`, `RatingBeat` | `actor/` |
| `choose_release`, `request_marketing_push` | `ReleaseBeat`, only when influence matters | `simulation/` |
| `run_awards_campaign` | Answer to an awards item | `awards/` + `simulation/` |
| `interact` | Mostly replaced by `CoWorkSystem`; `CallInFavour` action when one exists | `rolodex/` |
| `try_advance_agent_tier` | `AgentSystem` (automatic, announced) | `leverage/` |
| `request_director` | `CallInFavour` | `rolodex/` + `leverage/` |
| `disappear`, `cut_lifestyle_floor` | `Disappear`, `CutLifestyle`, by relevance | `leverage/`, `life/` |
| directing verbs | `Pitch`; one standing order per project per year (simplification §4, R8); hire offers as items | `director/` + `simulation/` |
| `end_year` | Yearly systems + Reckoning item | `simulation/` |
| *(new)* | Side-work stance, `HangItUp` | `actor/`, `simulation/` |

Deferred (R7, R21): Train, Rest as actions, "change agents", Meet-people-as-a-quarter.

## 6. Coverage: every finding has a home (R3)

| Finding | Where |
|---|---|
| A1, E1 Standing start | P1 (before S4) |
| A2 empty first year | §3.2 + P3 |
| A3 hidden costs | quick task now; §2.1 |
| A4 directing gate | P4 |
| A5 seed field | quick task |
| B1, E2 agent | P2 (before S4) |
| B2, E3 goal | S6 |
| B3, E4 dead bands, awards, deal fork | S4c (Standing-aware market) + S5 |
| B4 the shoot | S5 (dailies line, cause lines) + simplification §6 step 8 (engine, `.planning`) |
| B5, B6 release, rating asks | S4a beats |
| B7 dry years, lifespan | §3.1 fold + P5 |
| B8, E5 directing order and momentum | S5 |
| B9 Rolodex payoff | S4b `CoWorkSystem` + offer source |
| C1–C8 screens | quick task now; S7 |
| C9 auto policy | S4a (a quarterly auto policy for Skip ahead and the CLI) |
| E6 counting, quarters | S4a (engine-enforced bookings) |
| E7 cause fields | S5 |
| E8 lifespan | P5 |

## 7. Slices

Each slice keeps `python -m unittest discover callback/engine/tests` green and runs
`cd web && npm run typecheck`. Each is its own GSD phase.

| # | Slice | Changes outcomes? | Exit check |
|---|---|---|---|
| **S0** | Replay harness: (a) hashes of CLI `--auto` transcripts for seeds 1–30; (b) fuzzed random-policy `Session` call logs that also use the Rolodex, holdouts, approvals, directing and a mid-year reload, with a hash of the serialised `FullState` after **every** call (R15) | No | Harness in tests; fixtures recorded |
| **S1** | Move into frozen state only the fields that survive S4 (quarters, pending series and spin-off, deal terms, last result). Existing bugs (the `accept()` overwrite, unlimited films, board reset) are kept on purpose and listed in the slice summary | No | All replays identical |
| **S2** | `core/` interfaces; each verb wrapped as an `Action`; `Session` verbs become aliases | No | Replays identical; alias tests |
| **S3** | `end_year` split into `System` classes run by `SystemPipeline` | No | Replays identical (a diff means random draws changed order: fix the order, never re-record) |
| **P1–P2** | Small independent fixes before S4, so they don't confound S4's measurements: P1 Standing starts "unknown" (E1); P2 automatic agent (E2) | Yes | part-14 targets re-measured |
| **S4a** | Calendar, bookings and beats on the current verbs; engine-enforced quarters; quarterly auto policy; RNG streams | Yes | Playable `?dev` prototype; replays re-recorded with approval |
| **S4b** | Inbox, stance, events; `CoWorkSystem` | Yes | Prompt count ≤ 8 in a normal year |
| **S4c** | Standing-aware casting market | Yes | part-14 §14.9 career shapes; first-time playtest of the prototype |
| **P3–P5** | The open decisions in §8, as decided | Yes | Measured |
| **S5** | Feedback depth: dailies and cause lines (B4, E7), awards gate (E4), directing order and momentum (B8, E5) | Yes | Each cited and measured |
| **S6** | Goal: ambition progress, money and filmography reads, obituary verdict | Yes | Hub and obituary show the ambition's measure |
| **S7** | Web UI rebuilt on `calendar()`, `inbox()`, `available_actions()` | UI only | Repeat `06-playtest-critique.md`'s measures with a first-time player |
| **S8** | NPCs use the same actions (world-sim M2–M5) | Yes | world-sim §9 |

## 8. Decisions on the open questions (user, 2026-11-20)

| # | Question | Critic recommended | **User decided** | Consequence for this plan |
|---|---|---|---|---|
| 1 | Guarantee a first offer | Yes | **No** | part-04 §4.0 stands. §3.2's first quarter may open with an empty inbox; the side-work stance (5) is what year one offers instead. P3 is dropped. |
| 2 | Automatic agent | Yes | **No** | The agent stays the player's move. It must be visible: a *Find an agent* action shown on the hub whenever the player is eligible or close, with its cost and what it does in words. P2 is dropped; B1 is handled by visibility in S4b and S7. |
| 3 | Directing unlocks later | Yes | **No** | Directing stays open from the start, as `directing_unlocked()`'s docstring designs. *Pitch a film* is always available, phrased so a newcomer knows it is a long shot. P4 is dropped. |
| 4 | Lifespan | End at 82 | **Keep 90** | `MAX_AGE` stays 90. The UI drops "22 to 82" from its copy (quick task 261120-hjg). P5 is dropped; quiet late-career years rely on the fold rule (§3.1). |
| 5 | Side-work stance | Yes | **Yes** | Built in S4b as a stance. Its money and craft effects are new formulas: they need a design-doc section and part-14 measurement before tuning. |

Train and Rest stay deferred (R21).

## 9. Risks

- **Replay drift** in S1–S3: caught by S0's per-call state hashes.
- **Menu chore:** guarded by the stance, the fold rule and the ≤ 8 prompt budget, checked in S4b.
- **Understandability can't wait for S7:** S4a ships a `?dev` prototype and S4c ends with a
  first-time playtest.
- **Scope:** `session.py` is 2,234 lines; each slice is one phase with its own plan.

## 10. Design-doc follow-ups

When S4 lands: ux/02 (hub = calendar + stance + inbox), ux/03 (stops → beats), the simplification
review §4 table, part-03 §3.4's loop diagram. When S8 lands: world-sim §5.0's "the player's turn"
becomes "each quarter, every person's turn".

## 11. Game-design fixes (user direction, 2026-11-20)

The structural work above does not fix the game by itself: most playtest problems are rules, not
code. These seven fixes are the design the TypeScript engine builds in. The user asked that
**ambitions factor in mechanically**; the rest are proposed and sent with that direction.

### 11.1 Ambition is a mechanic, not a label (part-00 §0.4, made to bite)

§0.4 says an ambition "doesn't restrict anything" and decides what the obituary measures. That
stays: nothing is gated. Ambition now also changes play in three ways:

1. **The town reads what you want.** Your ambition is public, the way a reputation is. It weights
   who seeks you out and what reaches your inbox:

   | Ambition | More of | Less of |
   |---|---|---|
   | The Work | demanding directors, theatre, rehearsal-heavy roles, character parts | tentpoles |
   | The Prize | prestige drama, festival films, awards-season campaigns that open sooner | franchise offers |
   | The Fortune | tentpoles, commercials, endorsements, backend points | festival films |
   | The Run | steady supporting and TV work, character roles past 40 | leading-role gambles |
   | The Franchise | sequels, IP launches, holdout leverage once you're in one | one-off dramas |
   | The Voice | auteur directors, passion projects, directing pitches and financiers | studio safe bets |

   The weights shift the mix of offers (an ambition never creates or blocks an offer by itself).

2. **Drive.** One hidden value per person, the only new one: how far the career is serving what
   they want. Progress toward the ambition raises it; years spent against it (a Prize actor
   doing tentpole after tentpole) lower it. Low drive feeds the life layer that already exists
   (burnout, addiction risk, early retirement) and makes NPCs drift or quit. High drive is
   resilience through a dry spell. The player sees it as a sentence at the Reckoning ("You're
   doing well. You're not sure it's what you wanted."), never a number.

3. **A scoreboard and a verdict.** Each ambition has its §0.4 measure and 3–4 milestones (Prize:
   first nomination, first win, a second win, a lifetime honour). The hub shows progress in words;
   reaching a milestone is an inbox event with a real effect (a Heat or Prestige bump, an
   offer). The obituary scores the life against the ambition. Changing ambition is allowed once,
   and the game notes when.

**NPCs have ambitions too.** Each NPC's tendency mix maps to an ambition, so Prize actors compete
with you in awards season, Fortune actors take the tentpole you passed on, and the trades report
it. This is where rivals come from.

**Merged with tendencies (user, 2026-11-20).** There is no separate tendency list. A person's
tendencies *are* their ambitions: six weights, one per ambition (Work, Prize, Fortune, Run,
Franchise, Voice), summing to 1. That vector is the whole personality:

- **The player** picks a main ambition at the start (it takes most of the weight); the
  background adds a smaller second lean (Family Money leans Voice, Discovered leans Fortune, and so
  on). The player can refocus once, as §0.4 allows; otherwise the weights drift on their own.
- **NPCs** draw their weights at debut (Dirichlet, so most people are one or two ambitions).
- **Drift.** Getting what you want quiets it (a second Prize win weighs less than the first);
  money trouble raises Fortune; age raises Run and Voice and lowers Franchise.
- **Everything reads from the one vector.** The offer mix (the table above) is weighted by it.
  Drive is progress toward each ambition, weighted by it. NPC choices are utility weighted by it
  (world-sim §4.2's `w_k`). Temperament is derived from it, not stored: Prize and Voice lean
  risk-taking, Run and Fortune lean safe, Work leans toward craft and preparation, Franchise
  toward money and leverage.
- **The obituary** judges the life mainly against the main ambition, and notes the others.

Per person this is six weights plus drive: the entire "tendencies" budget.

### 11.2 Bottom rungs

Small work is always reachable and is a route up: background work, commercials, theatre, student
films, and *make your own short* (costs money and a quarter; can play a festival). It pays little
but gets you seen and builds relationships, which lead to real offers. This replaces the
guaranteed first offer the user declined.

### 11.3 The agent is a trade-off that comes to you

Agents notice visible work (a short at a festival, a breakout supporting role) and approach you
as an inbox item. Signing is a real choice: a big agency gets you into rooms but neglects you and
pushes its packages; a boutique fights for you with less reach; both take a cut. Seeking an agent
yourself stays a visible action. No automatic signing (user decision).

### 11.4 Momentum and breakouts

Heat rises fast on a hit and fades if you don't follow it up. A small film can overperform and
make you hot for a season. Movement inside a Standing band is shown in words. The top bands must
be reachable: part-14 §14.9's career shapes are the bar (about 18% of careers reach Heat > 80, a
median career of 26 years, about 55% with zero nominations, median lifetime earnings $6–11M).
Note: those targets were "verified" by a scripted 3,000-career sim, yet a UI-like player ended
"an unknown" in 48 of 48 careers; the TS engine must hit them with a UI-like player, not only a
scripted optimiser.

### 11.5 Only real choices

Cut choices the engine ignores (release request below influence, rating without studio pressure,
the shoot's dial reads that move critics by two points). Keep choices with felt trade-offs:
playing against type (range vs risk), giving a co-star the scene (notices vs a friend), holding
out (money vs the studio's goodwill). The shoot's three identical prompts become §5.12's on-set
moments: the scene that isn't working, the note you disagree with, the discovery.

### 11.6 The world comes to you

People you came up with become rivals or allies; a director you made look good calls back; a role
you passed on makes someone else a star and the trades say so; the Era turns every 10–15 years
and can obsolete a lane.

### 11.7 Dry stretches fold

A quiet stretch is one line, run by your stance. No dead clicks.

### 11.8 How we know it worked

A scripted *UI-like* player (takes the best visible offer, uses the obvious actions, never reads
the docs) and the critic agent run hundreds of careers. Targets, all measured on the UI-like
player:

| Measure | Today | Target |
|---|---|---|
| First years with nothing to do | ~50% | 0% (small work always exists) |
| Careers ending "an unknown" | 48/48 | under 40% |
| Careers reaching the top Standing band | 0 | ~10–20% |
| Careers where the ambition's first milestone is reached | not measured | most, for every ambition |
| No ambition strictly best on its own measure | — | each ambition's careers beat the others on its own measure |
| Prompts in a normal year | ~22 | ≤ 8 |
| Awards prompt, deal fork | 0%, 0% | each fires in a meaningful share of careers |

### 11.9 Your career's history (user, 2026-11-20)

The player can look back over the whole career at any time, from a pull tab (never pushed).
Today the engine keeps a filmography (`FullState.filmography`) but `Session` exposes only a count,
so a 60-year career leaves nothing on screen (playtest C3).

- **Filmography.** Every credit: title, year and age, role and billing, director and main
  co-stars (named), reviews and box office in words, awards, and one line of what it did for you
  ("Your breakout.", "The one that typecast you."). Each opens to its reveal card and cause lines.
- **Timeline.** The moments that shaped the career, one line each, by year: first credit,
  breakout, signing (and leaving) an agent, ambition milestones, awards nights, scandals, the Era
  turning, the age shifts (§ "phases"), directing debut, a death in the Rolodex.
- **The road not taken.** Roles you passed on, once they resolve: who took them and what became of
  them ("You passed on *Cold Harbor*. It made Priya Varga a star."). Only real offers count.
- **People.** For each relationship: how you met, the films you made together, and how it went
  (favours, falling-outs). The same history exists for any NPC, so a rival's career can be read
  too.
- **Standing and money over time** in words by era ("Your thirties: in demand, comfortable."),
  not charts (ux/03 §7), with the four §15 meters available as simple bars.

Engine: one append-only, compact career log per person (events plus credit rows), written by the
systems that cause each event. NPCs keep the same log at coarser grain (world-sim §2: a small row
per credit), so the history of 12,000 people stays cheap. The Reckoning, the trades and the
obituary all read from this one log instead of each keeping their own record.

## 12. Systemic rules, the event log, and the story layer (user, 2026-11-20)

**Governing rule: the engine simulates and records facts; it never scripts meaning.** Arcs such as
"a comeback", "a breakout", "a rivalry", "typecast", "the fall" are *readings* of what happened,
made by a separate story layer, not mechanics the engine forces. The user plans a generated-story
layer on top of the engine; the engine's job is to feed it a clean, complete record.

### 12.1 Three layers

| Layer | Owns | Never does |
|---|---|---|
| **Simulation** (`engine/`) | State, systems, actions, people, RNG. Every outcome comes from state + rules + tendencies (the six ambition weights). | Write prose; decide what something "means"; trigger an event because a story needs one |
| **World event log** (JSON) | Every fact that happened, in order, with its causes and the ids of everyone involved | Hold derived opinions |
| **Story layer** | *Checks* over the log (pure functions: "is this a comeback?", "are these two rivals?") that tag arcs, and text generation (templates now, a generated-story layer later) | Change simulation state |

The UI shows facts from the simulation and sentences from the story layer. The Reckoning, the trades,
the career history (§11.9) and the obituary are story-layer views over the same log.

### 12.2 The world event log is JSON

- Every event is a typed record with a **versioned JSON schema** (`engine/schema/events.schema.json`):
  `{ "v": 1, "t": <world quarter>, "kind": "...", "actors": [ids], "data": {...}, "causes": [event ids] }`.
  `causes` links each event to the events that produced it (a film's reception cites the prep,
  the director, the genre heat), so the story layer can explain without re-simulating.
- The log is append-only and is the single source of history (it replaces §11.9's separate
  per-person career log: a person's history is the log filtered by their id).
- **Storage:** a save is the seed + state snapshot + log. In Node each game has its own folder,
  `games/<date>-<name>-<seed>/` (not the seed alone, which two games can share): `game.db` (SQLite,
  Node's built-in module) holds the snapshot as real rows and columns and the log as `events`,
  written after every change, only what changed and all or nothing; the first write after a load is
  complete. Debugger snapshots are `snapshots/<name>.db`. One JSON file stays the export and import
  form, and `scripts/export-log.ts` writes JSON Lines, one file per world-year, into
  `exports/`. In the browser the same save is kept in IndexedDB and exportable as one `.json`
  download.
- **Event tables** (`engine/node/eventdb.ts`): `events` holds what every event has (id, version,
  quarter, year, kind, actors, causes). Franchise sales and turned-down bids (`franchise_sales`),
  offers (`offers`) and releases (`releases`, with one `release_cast` row per cast entry) keep their
  details in typed columns; rare kinds keep theirs as JSON in `events.data`. A fact is stored once: a
  detail with a column leaves `data`, and a film's genre, kind, studio and (for an offer) length, set
  when the film is made, are read from the film's row. Values that can change later stay with the
  event: an offer's budget, start, director and installment number are what was offered at the time.
  `event_links (event, kind, id, role)`, indexed by `(kind, id)`, links studios, films and franchises
  to events as `event_actors` links people. A bid names its buyer: the player's person id when the
  player is the event's actor, else a studio id (`franchise_sales.buyer_kind` says which).
  The `*_v` views add names. Loading gives back exactly the logged events. A database from before
  the tables is read as written and converts on its next save; `layout` in `meta` marks it, apart
  from the save version, because the JSON save did not change. Without SQL, `history` view `sales`
  and the franchise fields of `find` say who bought a series, from whom and for how much.
- **Scale:** at ~600 films and ~12,000 people a year the log is large. Detail is levelled like the
  simulation (world-sim §3): full events for the player and anyone within two steps of them;
  coarse summary events for the rest (credits, signings, deaths, award results). The README states
  bytes per world-year.

### 12.3 Everything systemic: what changes in §11 and the improvement list

| Item | Scripted version (dropped) | Systemic version (kept) |
|---|---|---|
| §11.1 offer mix by ambition | A fixed "more of / less of" table per ambition | Offers come from NPC directors, producers and studios choosing by their own utility. One input is how likely you are to say yes, which they **learn from what you have accepted and declined**, not from your declared ambition. A Prize actor who keeps taking tentpoles gets tentpole offers. |
| §11.1 milestones | Hardcoded milestone events with fixed rewards | Story-layer checks over the log ("first nomination"). Their only mechanical effect is through existing systems: an award already raises Prestige; no bonus is bolted on. |
| §11.3 agents approach you | A rule "agents approach after visible work" | Agents are NPCs with ambition weights and a client list. They sign people by their own utility (your Heat, your recent visibility, their room). Big vs boutique is their size and how they split attention, not a flavour label. |
| §11.4 breakouts | A "breakout" event | Heat rises and decays as a formula; "breakout" is a story-layer check (Heat jump over a threshold from a small film). |
| §11.5 on-set moments | A pool of authored moments | A moment occurs when state makes it likely: low director–actor affinity, high temperament gap, a weak script, a scene the read is failing. The engine records the fact and the choice; the story layer writes the scene. |
| §11.6 the world comes to you | — | Already systemic: people act by their weights; the log records it. |
| Improvement 4: aging shifts | Announced "the roles are changing" moments | Offer demand by age and the genre cycle shift on their own; the story layer notices and says so. |
| Improvement 5: scandals | A scandal event table | Notoriety-raising actions and incidents arise from state (Notoriety, risk lean from the weights, addiction stage); responses are actions; the story layer writes the headline. |
| Improvement 8: career phases | Separate early/mid/late loops | One loop. Actions appear by relevance (§2.4), so a late career naturally shows legacy and directing actions; "phase" is a story-layer reading. |
| **Improvement 9: failure that leads somewhere** | Scripted comeback arcs, "a call from someone you helped" | **Dropped as a mechanic.** Comebacks happen if the systems produce them (favours owed, a director who remembers, Heat recovering). "Comeback" is a story-layer check that tags it. |
| Improvement 10: the ending | Hand-built obituary sections | The obituary is a story-layer view over the log, scored against the main ambition. |

**Cut (user, 2026-11-20):** addiction, health and burnout/strain are removed from the engine
entirely. The career ends at 90; NPCs retire and die by an age-based hazard with no stored health.
Low drive leads only to drift and early retirement.

**Test for anything new:** if it can't be expressed as state + a rule + people's weights, it
belongs in the story layer, not the engine. If two rules would both decide the same outcome, keep
one.

## 13. A career-management sim (user, 2026-11-20)

Callback borrows its **structure** from management sims and keeps a life sim's **presentation**.
Inspirations, and what each lends:

| Game | What Callback takes |
|---|---|
| **Football Manager** | The inbox + calendar as the whole interface; hidden attributes read through reports that sharpen; staff you hire who handle routine work; a world of thousands that runs without you |
| **Total Extreme Wrestling** | A roster of people with personalities, contracts and morale; booking a schedule of commitments; reports whose accuracy depends on who wrote them |
| **Crusader Kings** | People driven by their own wants (here, the six ambition weights); relationships, favours and grudges as the real currency; stories that come out of the systems |

Limits (from §2, §11–§12): no spreadsheets of visible stats, no micromanagement screens, at most
8 prompts in a normal year, and nothing scripted.

### 13.1 Your team

Agent, manager and publicist are **NPCs** with ambition weights, a cut, a client list and a
relationship with you. You hire, fire and leave them; they can drop you. Each one does real work:

- **Agent:** finds offers (their reach is their Standing), negotiates (their lean decides fee vs
  points vs package), writes script and director reports.
- **Manager:** runs your delegation rules (13.2) and your calendar; spots clashes.
- **Publicist:** handles press around releases and incidents (lowers Notoriety damage, raises
  Heat around a release); costs money every year.

No team member is required. Each is a trade-off between their cut, their lean and what they do.

**How staff join (user, 2026-11-21).** Nobody joins your team on their own. Staff come one of two
ways, and the player picks which:

- **You hire them yourself.** A *Hire* action for each job (manager, publicist, lawyer, and later
  crew), searching the whole world (§13.7). The person decides by their own weights.
- **Your agent staffs you.** A delegation setting: "let my agent hire my team". The agent picks by
  *their* lean (a big agency hires its own people, a boutique hires who suits you), and each hire
  arrives as news ("Dana brought on a publicist, Reid Abara, 5% of everything"), never silently.
  You can fire anyone they hired. With no agent, this setting does nothing.

Until one of these happens the job is empty, costs nothing, and its benefit is absent. Every cut
your team takes is shown at the Reckoning as one line of where the money went.

### 13.2 Delegation

The player sets standing rules once and edits them any time, for example: "take supporting roles
in dramas that fit the calendar", "pass on anything under $50K", "always ask me about leads". The
manager (or, without one, the player's own stance) applies them to routine offers and small work.
Only offers outside the rules reach the inbox as questions. This is the main tool for staying
within the prompt budget without auto-playing the career.

### 13.3 Projects in flight

A view of every commitment: each film's stage (cast, shooting, in post, releasing, out), the
quarters it holds, what is next on it, and anything waiting on you. Several projects at once is the
normal state of a working career.

### 13.4 Reports with uncertainty

Scripts, directors, studios and co-stars are read through **reports** from your team (or your own
read without one). A report states its confidence in words and can be wrong. Accuracy rises with
the writer's craft and how long they have known you (§4.7's sharpening read, applied to people
other than you). Reports are facts in the event log; their wording is the story layer's.

### 13.5 Planning ahead

Offers book quarters months out, so the player builds a slate (§3.3). The calendar shows the next
16 quarters; clashes, holds and options are visible there.

### 13.6 Object structure

The engine stays object-oriented with a clear structure:

- **Domain objects** the rest of the code talks to: `Person`, `Film`, `Studio`, `Franchise`,
  `Agency`, `Team`, `Report`, `DelegationRule`. Each is a small class with readable methods
  (`person.standing()`, `film.stage()`, `team.agent()`), backed by the data-oriented store, which
  stays private to one storage module.
- **Actions, beats and systems** are classes behind the `core/` interfaces (§4.1).
- **One folder per domain**, each with its objects, its actions and its systems. The `game/`
  folder holds only the `Game` facade and wiring, not systems.
- **One-way imports**, enforced by the layering test.

### 13.7 Crew and hiring: anyone, for any job (user, 2026-11-21)

**Rule: you can hire anyone for the job you want.** Jobs are what people do, not what they are
allowed to do (part-00: "requirements are resources, never permissions"). Any person in the
world can be asked to fill any job on your film or your team: cinematographer, editor, composer,
production designer, casting director, writer, producer, agent, manager, publicist, or a part in
the cast.

- **Whether they're good at it is derived, not stored.** Skill in a job = the person's craft and
  gift, scaled by their experience in *that* job (credits in it, read from the event log). A
  veteran editor is reliable; a movie star cutting their first film is a gamble with a high
  ceiling if their gift is high. No per-job stats.
- **Whether they say yes is their choice.** They decide by their own ambition weights and state:
  the fee against their quote, how the film serves what they want (Prize and Voice people want
  acclaimed projects, Fortune people want money, Run people want steady work), their calendar,
  and their relationship with you. Asking someone far above your Standing usually fails; a friend
  might say yes anyway. Taking a job outside their usual line is a real decision for them too.
- **What each job affects** (through rules that already exist, weighted by genre):
  cinematographer and production designer → how the film looks to critics; editor → how much of
  each performance survives the cut (pillar 1); composer → audience feeling; casting director →
  ensemble fit; writer → script quality during development; producer → budget and greenlight odds.
- **The decision stays small.** Your producer or manager proposes a full crew (delegation rules
  apply). The card is *keep this crew* or *change a slot*. Changing a slot opens a search over the
  whole world (filter by job experience, availability, fee, relationship), with suggestions on
  top. Usually zero or one prompt per film.
- **Long partnerships** come from relationship affinity growing over shared films (no chemistry
  stat). Firing someone mid-shoot or passing on a loyal collaborator costs affinity. "A famous
  partnership" is a story-layer reading.
- **Parity:** NPC directors and producers crew up through the same system, so crew have careers,
  get poached, and change hands; the trades report it.
- **As an actor** you don't staff the film, but a star with approvals can ask for a specific
  person in any slot as a favour spent (the existing director request, generalised).
- **Objects:** `Job` (what a slot needs and which film terms it feeds), `CrewSlot` (job + person),
  `Film.crew()`, `HireAction(person, job, film)` / `ReplaceAction`, `CrewUpBeat`, and a
  `CrewMarket` system that staffs every film in the world. A hire writes `hired`, and later
  `fired` or `partnership` facts, to the event log.

### 13.8 Mechanics lifted from the inspirations (user, 2026-11-21)

All systemic: state + a rule + people's weights, facts in the event log, meaning in the story layer.

| Mechanic | From | How it works here |
|---|---|---|
| **Promises** | Football Manager | A promise ("I'll do your next film", "I'll back the sequel") is a recorded commitment with a deadline. Kept: affinity and trust up. Broken: affinity down, and the person remembers. |
| **Press junkets** | Football Manager | Around a release, one short set of answers (talk up the film, take a shot at a co-star, stay humble). Each answer is an action on relationships and Notoriety. The publicist can answer under delegation rules. |
| **Expectations** | Football Manager (board confidence) | A film you direct or produce carries the studio's expectation (break even, a hit, awards contention), set from budget and kind. Beating it raises that studio's trust and your next budget; missing it lowers both ("director jail" is a story-layer reading). |
| **Contract clauses** | Total Extreme Wrestling | Exclusive deals with a studio or streamer (steady pay, fewer offers elsewhere), sequel options that hold future quarters, pay-or-play. Trade-offs of money against calendar freedom. |
| **Reputation on set** | Total Extreme Wrestling | "Difficult" or "a pro" is derived from your history in the log (fights, firings, walkouts, broken and kept promises), never stored. It changes who will hire you and who will work for you. |
| **Opinions with reasons** | Crusader Kings | Affinity stays one number, but every change is a logged fact with a reason, and recent reasons weigh more. The story layer shows why ("+ you made *Cold Harbor* together; − you passed on her film"). |
| **Schemes and leverage** | Crusader Kings | A small set of multi-quarter plays: poach a collaborator, campaign against a rival, leak a story, call in something someone owes or wants hidden. Each can succeed, fail or be discovered; discovery hits reputation. |
| **Family and legacy** | Crusader Kings, BitLife | Partners in the industry (power couples affect Heat and offers). Children can enter the business with part of your gift and some of your relationships. At death the player may continue as a child or protégé. |

Left out on purpose: traits and stress (cut in §12), perk trees, attribute screens, tactics,
show-by-show booking. Owning a production company is deferred: it is a second game.

### 12.4 Names, titles and plots (user, 2026-11-21)

Today `engine/src/core/names.ts` builds names from 60 first × 60 last names (3,600 combinations
for 12,000–25,000 people, so duplicates everywhere) and titles from 20 × 20 words (400 titles for
about 600 films a year, none tied to genre). This replaces it.

**Split by layer (§12.1).** The engine stores small structured *facts*; the story layer turns them
into text through a pluggable generator.

| Layer | Stores / does |
|---|---|
| Engine | Per person: a name (picked once at debut, unique in the world) and, if they take one, a stage name. Per film: its **premise card** (seven codes, below), its title, and its parts. |
| Story layer | `NameGenerator` and `StoryGenerator` interfaces. The default `TemplateStoryGenerator` renders titles, loglines and part descriptions. A later generated-story layer (the user's plan) implements the same interface and receives the premise card and the event log. |

**The premise: Mad Libs, refined (user, 2026-11-21).** A premise is a fill-in-the-blanks card.
The refinement is in how the blanks are defined, filled and changed, so cards make sense, differ
from each other, and connect to the simulation.

1. **The card.** Seven blanks, each a small code into a data table (`engine/data/premise/`):

   | Blank | Example values |
   |---|---|
   | **Source** | original, true story, book, remake, sequel |
   | **Who** | an archetype plus a defining detail: "a disgraced harbour pilot", "a retired stunt double" |
   | **Where / when** | a place and a period: "a fishing town, 1970s", "a generation ship" |
   | **Wants** | the goal: clear her name, get the family back, win the race |
   | **Against** | the opposition: a syndicate, a sister, the weather, herself |
   | **Clock** | the deadline or stakes: "one winter", "before the vote", "before the baby comes" |
   | **Twist** | the hook: "the body is her own brother's", "it's a musical" |

2. **Tables are per genre, and blanks must agree.** Each genre has its own tables, so a horror
   "Who" differs from a romantic-comedy "Who". Values carry tags (period, scale, tone), and a fill
   is rejected if its tags clash with blanks already filled (no medieval stockbroker unless the
   Twist allows it). Fill order: Source, Where/when, Who, Wants, Against, Clock, Twist.
3. **The blanks are filled by the world, not uniformly at random.** Weights come from:
   - the **source**: a true story draws Who and Where/when from the event log (a real NPC, a real
     strike, a real scandal, a studio that collapsed), so the industry makes films about its own
     history; a sequel keeps Who and Where/when and redraws the rest; a remake keeps the card and
     redraws the Twist;
   - the **originator's** ambition weights: Voice favours strange Twists and personal Wants;
     Prize favours serious Against and Clock values; Fortune favours high-concept Twists; Franchise
     favours Where/when values that can repeat;
   - the **market**: the studio's kind, the genre cycle and the Era tilt the tables, and a value
     used often recently loses weight (fatigue), so cards don't repeat.
4. **Each value carries two small weights, hook and heart.** The card's hook (how easy it is to
   sell) and heart (what it's really about) are *sums over its blanks*, scaled by the writer's
   craft. They replace today's single hidden script quality, so the crowd-pleaser vs prestige
   trade-off comes out of the card itself. Nothing new is stored: both are derived from the codes.
5. **Parts come from the blanks.** Who is the lead; Against gives the rival or antagonist; the
   genre adds standard parts (the love interest, the mentor, the friend). Each part's type is a
   Persona type, so typecasting lines up with the story, and its size follows the genre.
6. **Development re-rolls one blank.** A rewrite, a studio note, a new director or a star
   attaching redraws a single blank under the same rules ("the studio wanted a different
   ending" = a new Clock or Twist). Each redraw is a logged fact with its reason, the hook and
   heart change with it, and your part can grow, shrink or change.
7. **Rendering.** Per-genre sentence templates with several variants each, chosen without repeating
   recently used ones; the same card always renders the same text for a given seed. Example:
   *"Based on a true story: when a disgraced harbour pilot finds a body in the shipping lanes, she
   has one winter to clear her name before the syndicate clears it for her."* Your part: *"you'd
   play her brother, the one who knows more than he says."*

The engine stores the seven codes per film (cheap at 600 films a year). All text is the story
layer's, so a generated-story layer can later write richer prose from the same card.

**Names**

- Data tables in JSON (`engine/data/names/`): first names weighted by **birth decade** (so a
  1950s-born director and a 2010s-born newcomer sound like their generations) and by heritage
  group; surnames by heritage group; groups weighted to a plausible Los Angeles industry mix that
  shifts by era. Mixed and hyphenated names occur.
- **Unique in the world:** a registry re-picks on collision (no two living people share a full
  name).
- **Stage names:** some actors adopt one at debut or after a few credits (more likely for Fortune
  and Franchise leans); it is a logged fact, and the trades can mention it.
- **Studios and agencies:** names by kind and founding era (an indie house sounds different from a
  blockbuster machine); a merger produces a combined or new name.
- **No real people, films or companies:** a blocklist of famous names, studio names and the most
  famous film titles is checked on every pick.

**Titles**

- Built from the premise card (genre, Who, Where/when, Twist), with patterns per genre and kind: a thriller, a horror film, a romantic
  comedy and a prestige drama read differently. Unique within a decade.
- Sequels use subtitles more often than numerals; a reboot reuses the original title with a new
  year; TV seasons share the series title.

**Plots**

- A logline per film from the card (rule 7); it is re-rendered when development redraws a blank.
- Your part is described in the same terms ("you'd play the pilot's brother, the one who knows
  more than he says"), so an offer reads like a script landing on your desk.
- What gets pitched drifts with the Era, the genre cycle and the world's own history, so a decade
  feels like a decade and films look back on events the player lived through.

**Constraints:** deterministic by seed, no runtime dependencies, data files small enough for the
browser (target under 200 KB), and every rendered string reads from facts the engine already has.

## 14. Directing, rebuilt from the Python engine's depth (user, 2026-11-21)

The TypeScript engine reduced directing to one "pitch" button. The Python engine and part-07 had a
whole second career. This section brings that depth back, in the new engine's form: systemic, no
new per-person stats, facts in the log, at most a few prompts a year. Part-07 section numbers are
cited; its formulas are the starting point (ported with parity tests where kept).

**The point of directing (part-07 §7.1): three inversions.** As an actor the edit happens to you;
as a director you make it. As an actor you pass the casting gate; as a director you are the gate.
As an actor you produce a performance; as a director you draw it out of others. Every feature
below serves one of these.

### 14.1 The pitch: your film, your choices

Starting a project is one decision with four parts, all always available (no gating):

- **Budget**: micro (about $0.5M), indie ($2M), prestige ($12M), studio ($30M), tentpole ($120M).
  Bigger is harder to finance: `Difficulty = 30 + 22·log10(budget + 1)` (§7.4).
- **Genre**: any of the ten, your lane suggested first.
- **Source**: an original idea, a book or play you option (costs money; its author is a person),
  a remake of an old film in the world, or a true story from the event log.
- **The premise card** (§12.4): drawn with you as the originator, so your ambition weights shape
  it. You may redraw one blank before you pitch.

### 14.2 Development hell and the slate (§7.4, §7.14)

- Each project carries **momentum** (hidden; shown as "dead / fading / building / real heat /
  can't-miss") and a **package**: the attached star's bankability, the card's hook and heart, and
  your standing. Each quarter: `P(greenlight) = 0.16 · sigmoid(0.10·(Package − Difficulty)) ·
  momentum`; momentum decays ×0.96 a quarter and the project dies below 0.22.
- **The slate**: 1 project at low standing, up to 4 at high standing (§7.14's capacity table).
- **One standing order per project per year** (part-00 §0.5; the simplification review), chosen
  from the Python engine's nine development actions: *rewrite* (redraws one card blank; result
  depends on your craft and the writer you hire), *attach a star* (ask any actor: open hiring
  §13.7; they decide by their own weights; a star raises the budget you can reach:
  `maxBudget = 3·exp(0.041·Bankability)`, §7.5), *cut the budget*, *find a new financier*, *take
  it to market*, *self-finance* (your own money, your own film), *put it in the drawer*, *call in
  a favour*, *option an adaptation* (switch the source). The manager can set these by delegation
  rules (§13.2).

### 14.3 Greenlight: the three decisions, together (§7.5–§7.7)

When a project is greenlit, three decisions arrive in one sitting, as part-07 v10 specifies:

1. **Casting: you are the gatekeeper.** You choose the cast from the whole world. The trade-offs
   come from people, not labels: the bankable star who is wrong for it (budget, but a fit
   penalty), the right actor with no heat, the unknown discovery (huge variance; a breakout
   creates a lifelong loyal edge), your regulars (affinity: reliable, work under quote), the
   difficult genius (high gift, low affinity with others: ceiling up, chaos up).
2. **The crew** (§13.7, part-07 §7.9 "the Unit"): cinematographer, editor, composer, production
   designer, first AD. Your loyal crew are the people with high affinity from past films; they get
   poached, retire, or leave to direct.
3. **Shoot style** (§7.6): heavy coverage, long takes, many takes, improvisation, lean and fast.
   Each trades performance ceiling against schedule, money and cast goodwill, and sets the
   **overage** risk (`Overage% = 0.35·ambition + 0.40·chaos − efficiency + noise`). More than 25%
   over: the studio takes final cut, or your next project gets harder.

### 14.4 The edit: where films live or die (§7.7)

- **Final cut** is earned, not bought: high director standing, two profitable films in a row, or
  a large fee cut. Without it, the studio's cut blends in, biased toward audiences and against
  critics. A contested cut goes to test screenings, with at most one reshoot.
- As director, the edit's luck becomes yours to steer: your craft, your read of the material, and
  a loyal editor raise the mean and narrow the spread.
- **Disown it** (the pseudonym): if the studio recut you badly, take your name off. Your standing
  is shielded, you lose backend and most of the fee, and the studio remembers.
- Marketing spend is set after the shoot, before the edit (§7.6), then the release request
  (with festival and platform expansion, §7.12) when the film is done.

### 14.5 Your signature (§7.8): derived, not stored

Part-07's three signature vectors (visual, tonal, thematic) would be stat spam. Instead, your
signature is **read from the cards and styles you keep choosing** (the event log): repeated
Twists, tones, genres and shoot styles. A recognisable signature works the opposite way to an
actor's typecasting: critics and festivals reward it, studios get nervous of it. After 25 years of
a strong signature, *late style* doubles the spread of critics' verdicts (masterpiece or
self-parody).

### 14.6 Director attributes, without new stats

Part-07 §7.2's five attributes become readings of what exists:

| Part-07 attribute | Here |
|---|---|
| Vision | gift, plus the Voice weight |
| Command (raises the cast's performances) | craft, plus years directing (from the log) |
| Craft | craft |
| Taste (how well you read a script) | report accuracy (§13.4): craft plus experience |
| Efficiency | your on-budget history (from the log) |

**How the table is computed (user, 2026-11-26: Prestige is a reputation and must not set how well
someone directs; TypeScript engine).** DirectorSkill keeps part-07 §7.3's weights, 0.34 Vision +
0.28 Command + 0.38 Craft. The table gives no weight to either "plus". These two readings keep the
scores on the same scale as the abilities, so that neither "plus" lifts every director at once:
- Command = craft − (20 − 4 for each film directed, to five films). A first-timer is 20 short and a
  director with five films commands at their craft. The points are those a record earns when
  pitching. Films directed stand in for years directing.
- Vision = gift, moved by how far the Voice weight is from the typical director's. Above typical, each
  point closes that share of what gift is missing. Below, it takes that share of gift away. "Typical"
  is the mean Voice weight of the directors of the year's releases, measured with the other norms. A
  world that has not measured it reads gift alone.

Prestige still counts where it is about reputation: critics' scores (§4.10), final cut, the long-take
critics' boost, studio notes, and pitching through standing. Part-07's per-project noise and its
passion-or-paycheck modifier are not built.

### 14.7 Hire offers and the sellout choice (§7.10, §7.13)

Studios are NPCs; they offer directing jobs by their own utility (your standing, how well your
signature fits their film, the genre's heat). A hire skips development hell, the studio holds
final cut, it pays well, raises Heat more than Prestige, and softens your signature. Declining the
same studio repeatedly costs trust. Right after a festival breakout, the big franchise offer is
the career's real temptation; nothing scripts it, the systems produce it.

### 14.8 Expectations and director jail (§13.8)

Every directed film carries the studio's expectation, set from budget and kind. Beating it raises
that studio's trust and the budgets you can reach; missing it badly lowers both. "Director jail"
and "the comeback" are story-layer readings.

### 14.9 Acting and directing together (§7.11)

One calendar. A quarter directing is a quarter not acting. Starring in your own film is allowed:
your bankability helps finance it, and your performance and the edit are both yours.

### 14.11 Casting and crew by name (user, 2026-11-21)

- **Cast anyone by name, yourself included.** You name a person for a part. They decide for
  themselves with the same reading NPCs use; you always say yes. A busy person cannot take the part.
- **Offer a salary.** When you name someone, you are shown their average salary (their quote). You
  may offer more or less. Acceptance uses the offer the same way a fee already does; no new formula.
  Whoever pays for the film covers the person's usual fee and no more (playtest 2026-12-04: a
  studio paid a $500M self-cast fee). Above that, the rest comes from your own money, paid to them,
  and is a cost only: it never adds to the film's scale. A raise you give yourself on someone
  else's film is no raise. Less than the fee saves the payer the difference.
- **Finding things** (user, 2026-11-26: all sorts of criteria; TypeScript engine). One search covers
  people, films, studios and franchises. A field can be an exact value, any one of a list, a range,
  an exclusion, a piece of text, or present or missing. Groups combine with any, all and not. Results
  sort by several fields. Links find the people on a film, the people who worked with someone, and a
  person's films. A search that is not for particular people lists only those still working. It shows
  only what a player could know: reputation, skill, quotes and records, and a film's scores and money
  only once it is out. Drive, hidden taste weights, other people's cash and unreleased results stay
  with the debugger. An assistant playing the game gets numbers and tells the player in words.
- **Crew follows the same rules.** Cinematographer, editor, composer, production designer and first
  AD are named by you, or filled for you.
- **A film can have any number of parts** (user, 2026-11-25; TypeScript engine). Each kind has a usual
  cast. Naming more people than that adds parts. Naming someone never replaces another name: to
  swap, hand the billing back first. The costs and gains:
  - An added part's whole fee goes on the budget, and you pay it on a film you pay for. It is a cost
    only: it adds nothing to the film's scale, so it sells no tickets and no overrun grows it.
  - Each added part raises the shoot's `chaos` by 0.04 to 0.13, more for a bigger name (§7.6).
  - The script is rewritten for the added people once casting ends and the writer is settled (user,
    2026-11-25). It loses 4 (what the "Strengthen the ensemble" note gives) times the billing weights
    of the added parts that signed (lead 1, supporting 0.55, small 0.2), times
    `1.5 - rewriter's craft / 100`. An extra lead costs five times an extra small part. Size means the
    part, never the person's star power.
  - The film's writer does the rewrite at once, so a missing or late answer changes nothing. A film
    with no writer is rewritten by you. When the studio does not hold the writer job, you are then
    asked who should do it: that writer, you, or one of the three best other writers who would take
    your call. Another choice replaces the first rewrite and its fee. An outside rewriter's fee is a
    draft fee on the on-screen budget, times the added size over the usual cast's size. It is a cost
    off screen. Your own rewrite is free and takes no calendar time. A rewrite revises the draft: it
    does not use the year's one new draft or change the writer's credit.
  - A film with added parts also keeps only part of every later script gain (a note, an on-set
    moment, a scene fix): usual size over usual plus added size, where size is the billing weights.
    A studio film with four added leads keeps 38%; with one added small part, 93%. Losses count in
    full. Polishing and new drafts come before anyone is cast, so they are not slowed. Every change
    to a finished draft goes through one rule, with one range of 5 to 98.
  - The upside of a big cast (user, 2026-11-26: big casts should be able to win out with strong
    implementation). The cast's average cannot rise above its best performer, so each added performance
    above this world's typical one also takes a share of the film's acting still missing: how far it
    beats typical, `(perf - typical) / (100 - typical)`, times its billing weight, times the director's
    command out of 100. The strongest counts in full and each next one half as much, and acting never
    passes 100. A weak added performance gives nothing here and drags the average. "Typical" is the
    world's own billing-weighted mean performance, measured each year with the other norms. A world
    that has not measured it gives no lift.
  - Screen time is limited. When a billing holds more people than usual, they share its weight, so
    each gets less Standing, Persona and notices from the film.
  - The film is sold on the biggest name among its leads, and on every other name billed on it, usual
    part or added, strongest first (2026-12-11: only added parts counted, so a known face in a usual
    supporting part sold nothing and the same face in an added part sold a lot). Each takes a share of
    the draw still missing: how far its star power beats this world's typical billed name, out of the
    way left to 100, times its billing weight, halved for each name before it. "Typical" is the
    billing-weighted mean star power of the year's billed names, measured with the other norms; a
    world that has not measured it gives nothing here, as with the acting. So a cast of typical names
    sells on its lead alone, a first big name adds real sales, later ones little, and a name no better
    known than the usual cast adds nothing (it had sold 12% of the missing draw).
  - **Studios add parts too** (user, 2026-12-11: "NPCs should have unlimited parts too, although that
    also comes with its own sets of cons"). Once a film's usual cast is in, its studio weighs one
    more name at a time, on the terms above: for each billing it reads the room it would draw for the
    part and reads the film with and without each name in it, every performance at what it can
    expect (no luck, no breakthrough). A name is worth what the film then earns the studio
    (game/film_sale.ts worthTo: its marketing, its share of the gross, merchandise, library), over
    what the studio's money usually returns, less the fee, the rewrite's fee and the overrun the extra
    chaos is expected to cause; the script loss comes through the forecast. It asks whoever is worth
    most; a yes adds the part, a no takes that person off its list, and it stops when nobody would pay
    for themselves. You can be that name: the offer waits for your answer like any other. Not on a
    film you direct or pay for: those parts are yours to add. game/added_parts.ts, market.ts
    studioAddsParts.
  - Two nominees from one film in one category both lose 9 (§4.11). This applies to every film.
  - Everyone you work with takes one of your contact places, so a big cast can push out weaker ones.
  - If someone you add says no, the part is dropped. Nobody else is cast in it.
  - Not built: a studio has no say over what you add to its film beyond judging the result, and §7.6's
    25%-over-budget penalty is not wired. Without a shoot style, `chaos` changes only which on-set
    moments happen, because the overrun is computed only for a styled shoot.
- **If you skip casting, a casting director fills the parts.** The automatic filling in `castFilm`
  is that casting director. A news line says so.
- **Studios have their own tendencies.** Each studio greenlights by its own taste and risk, and
  gives notes through development and shooting. Notes are news; at most one prompted note per
  film per phase.

Status: naming (including yourself), any number of parts and the casting director are built. Salary
offers, crew and studio tendencies: see §15.

### 14.10 Prompt budget

A pitch is one prompt. Standing orders: at most one per project per year (zero if delegated).
Greenlight: one sitting of up to three decisions, which only happens when a film is actually
made. The edit and the release: one each. A normal directing year adds about 1–3 prompts; a year
a film gets made adds about 5. NPC directors run the same actions through their own weights.


---

## 15. World, NPCs and the entity map (draft, user 2026-11-21)

Status: a plan, not built. Every claim cites the code it describes. Parts of §14 and the open
decisions from the 2026-11-21 session are folded in here, not dropped.

### 15.1 What exists now (TypeScript engine, `engine/src/game/`)

**Entity tables (`world.ts`).**
- **PEOPLE** (`world.ts:21–35`): role bits (actor, director, agent, producer, critic), born, flags
  (alive, retired), cohort, the ambition weights `w0–w5`, drive, craft, gift, standing (heat,
  prestige, affection, notoriety, recognition), genre and type persona (`g0–g9`, `t0–t5`), kind
  knowledge (`k0–k5`), agent, clients, booked quarters, money (cash, floor, peak), career counts
  (credits, noms, wins, honours), and year scratch.
- **EDGES** (`rolodex/edges.ts:9`): other, affinity, shared work, last year, favours owed, clash.
- **FILMS** (`world.ts:39–44`): studio, director, genre, kind, budget, script, stage (casting,
  booked, shooting, post, released, dead), start, quarters, release, franchise, quality, critic,
  audience, gross, ROI, cast slots (`cast0`, `castN`), chaos, reserved lead, event id.
- **CAST** (`world.ts:46–48`): film, person, billing, type, character age, performance, notices,
  fee, prep, mod, alternate, pending offer, flags, points.
- **STUDIOS** (`world.ts:50`): kind and cash. Nothing else yet: no tendencies, no notes, no trust.
- **FRANCHISES** (`world.ts:52–54`): studio, genre, installments, lead, indispensability, last
  year, audience, alive, first film, event id.
- **PlayerState** (`game/player.ts`): inbox, bookings, offers, goodwill (per studio), stance, team,
  named cast (new this session).

**Steps (`loop.ts:26–38`).** Quarterly: beats, slate, casting, shoot, release. Yearly:
contention, awards, life, ambitions, population, world, agents, summary.

**Events (`schema/events.schema.json`).** 42 kinds, each with a schema rule and a `history.ts` line
where the story needs one.

**Money (`life/money.ts`, `life/team.ts`).**
- The player: team costs come from people they hired, then tax (done this session).
- **NPCs still use the old formula.** `netIncome` takes a flat 20% team take and a $70K publicist
  fee from everyone, including people who hired nobody (`money.ts:14–28`, used through `moneyYear`
  at `yearly.ts:172`). This is the rule the user rejected for the player. **Decision needed**: it
  changes NPC money, so parity tests need a new baseline.

### 15.2 Offer logic: one function, three inputs

Three places decide a yes today: `acceptChance` (`life/team.ts`, hires), `signUtility`
(`leverage/agents.ts`, agents), and `roleAppeal` (`market.ts`, casting). Plan: one
`decide(person, offer, context)` built on `roleAppeal`'s reading. Hires, named cast, crew, studio
offers and the casting director all call it. Each caller supplies its own offer terms.

### 15.3 Casting, instant offers and audition (from the Python original)

Python's rule (`actor/offers.py`, `resolve_casting_path`): if utility minus difficulty is above
`OPEN_OFFER_UTILITY_MARGIN`, the role is a **direct offer** (no audition). Otherwise it is an
**audition**, decided by a sigmoid roll (`offer_probability`). Two more direct paths:

- **Director affinity above 70** (§4.4): a director who likes you hands you the part regardless of
  standing. Python notes this path is not built. The TypeScript edge (`affinity`) already exists.
- **Agent package** (`leverage/catalogue.py:151`): a top-tier agent packages a guaranteed offer,
  no audition, 15% fee share forever.

TypeScript today: `castFilm` already has the margin check (`DIRECT_OFFER_MARGIN`). But the player is
only in the candidate pool if they applied, so a direct offer never reaches the player. **Fix**:
put the player in the pool for direct offers (margin, director affinity above 70, or package), and
mark them as offered without an audition.

### 15.4 Studio directing offers (§14.7, from the user)

A studio can offer you a film to direct without development hell. Its own utility decides: your
standing, how well your signature fits its film, and the genre's heat (§14.7). It skips the pitch,
holds final cut, pays well, raises Heat more than Prestige, and softens your signature. Declining
the same studio repeatedly costs its trust. Studio tendencies (§15.5) decide who it offers to.

### 15.5 Studio tendencies (user 2026-11-21)

Each studio has its own taste and risk. Derived from `hashKey(seed, studio)` and the studio kind,
so nothing is stored and no seed's world changes. Tendencies cover:
- genre tastes and the kinds it favours (`studio/studios.ts`),
- risk appetite (how far above difficulty a package must be to greenlight),
- reliance on stars (how much named cast bankability counts),
- how often it gives notes and how hard it pushes (§15.7),
- how it reads your trust: `goodwill[studio]` (PlayerState) and studio cash (STUDIOS).

Greenlight: each quarter the studio judges the package (named cast bankability, script, your
standing, genre heat) against difficulty, weighted by its tendencies. `slate()` should use the same
judgement later, as its own step, because it changes every world.

### 15.5a Studio goals (user 2026-12-12)

"Different studios can have different goals and different ways of getting there." A company is in the
business for four things, in its own mix (`studio/goals.ts`, `game/studio_goals.ts`):

- **money**: what its films return;
- **acclaim**: what critics make of them;
- **reach**: how many people see them;
- **series**: keeping stories going.

**The mix.** Its kind sets the base:
- an indie house: money and acclaim
- a prestige house: mostly acclaim
- a blockbuster machine: reach and series
- a streamer: mostly reach
- a mid-major: mostly money
- a media group: money first, the rest evenly

Its own culture moves each goal from half to half again as much, so two houses of a kind can care three times
as much as each other about one goal. The goals are four more culture traits (`gMoney`…`gSeries`,
`studio/tendencies.ts CULTURE`). Heads therefore pull them toward their own style. Boards hire heads who share
their owner's. A new owner replaces a head whose goals are far from its own.

**One rule.** A film's outcome is read on each goal in the world's own spreads (`goalScores`), against the
typical release, as `Norms.goals` measures it each year:

| Goal | What is measured | Against the typical release |
|---|---|---|
| money | log of its return | median return |
| acclaim | its reviews | typical review, over the spread of reviews |
| reach | log of its gross | mean, over its spread |
| series | whether it carries a series, then how loved it is | how common a series film is |

A studio weighs these by how much more or less than the typical studio *of its own kind* it cares
(`goalLean`, against `Norms.goals.mean[kind]`). The engine already prices what such a studio gets from a review
or a series, and the kind's habits (what films it makes, how big) already follow its kind's goals, so only the
difference is new. Measured against all studios, a blockbuster machine overrated every film it made and made
worse ones (sim 2026-12-12). That lean multiplies what the film's money is to the studio: `goalValue`, money
× e^(lean). A loss on a film it is glad of is divided by the same factor instead.

**Different ways of getting there** come out of that one rule. Nothing is scripted per goal.

- *What it makes.* Each slate's mix of film kinds and its genre pick lean by what each kind and genre usually
  does for the goals the studio cares about more than most (`Norms.goals.kinds`, `.genres`, measured
  yearly). A genre with few releases in a year is pulled toward zero in proportion to how noisy its mean is
  against how far genres truly differ (empirical-Bayes shrinkage), so one lucky drama does not turn a slate. A prestige-minded house makes more prestige pictures and dramas. A reach-minded one makes bigger,
  wider films.
- *What it pays.* A finished film's worth to a bidder (`film_sale.ts worthTo`), and so every bid, every
  keep-or-sell, and every added part (§14.11), is that worth as the studio's goals value it. A series-minded
  rival bids more for a series (`series_worth.ts universeValue`). Its owner makes the next film on a weaker
  return (`market.ts planSequel`, and `seriesWorth` with it).
- *When it opens.* A house that cares for reviews dates a film it expects critics to like late, where awards
  voters remember it, and one it does not early (`release_dates.ts`).
- *How it is judged.* `goalVerdict` (−1 to 1) is its usual return against what it owes, and its Prestige,
  reach and series records (`usualReach`, `usualSeries`) against its kind's peers (`Norms.goals.records`),
  weighed by the goals of whoever judges. Three things read it:
  - the greenlight's confidence;
  - the head's Heat and Prestige, and the board's firing;
  - the owner's backing of its slate and the payout it takes (by the owner's goals).

**The downsides stay real.** Cash, credit, debt and insolvency read money alone. A house that chases reviews
on films that lose money keeps its head and its owner's backing only while that owner shares its goals, and
keeps making films only while its cash, library and credit last.

Not built: an NPC studio's own awards campaign (only people campaign, §4.11).

### 15.6 Crew (user 2026-11-21)

Cinematographer, editor, composer, production designer, first AD. Crew uses the same rules as cast:
named by you, or filled by the casting director. Crew is a new department on cast rows, so
`castFilm`, `NameCast` and `TakeRole` are reused. **Decision needed**: crew as real people added to
the world (changes every seed), or drawn from the existing pool with a department bit.

### 15.7 Notes (development and shooting)

Port Python's script notes (`core/script_notes.py`, `choose_script_note`). A note asks for a
decision with a default. Accepting or refusing moves `goodwill[studio]` and momentum or quality.
Most notes are news. At most one prompted note per film per phase. Follow the `PlayMoment` pattern
in `beats.ts`.

### 15.8 Salary (user 2026-11-21)

When you name someone, you see their average salary (their quote, `quote(standing, 50)`). You may
offer more or less. Acceptance passes the offer into `roleAppeal` as the fee, so no new formula.
When they sign, the salary is added to the film's budget and set as their fee. Player films only.
Timing gap: salaries land after financing. Studio greenlight should count them later (§15.5).

### 15.9 Casting director (user 2026-11-21)

If you skip casting, a casting director fills the parts. That is what `castFilm` already does for
unnamed slots. Add a news line when it fills a part you left open.

### 15.10 Entity map: what changes what

| Entity | Generated in | Changed by (step or event) | Read by |
|---|---|---|---|
| PEOPLE | `population.ts`, `start.ts` | yearly life, aging, drive, standing, releases, notes | casting, offers, hub |
| EDGES | `start.ts` `connectStart`, `rolodex/edges.ts` | work together, favours, clashes | direct offers, director affinity |
| FILMS | `market.ts` `newFilm` | slate, casting, shoot, release, notes | release, history |
| CAST | `market.ts` `castFilm` | casting, prep, moments, deals | release, history |
| STUDIOS | `studio/studios.ts` | release (cash), slate | greenlight, offers |
| FRANCHISES | `genre/franchise.ts` | release, sequels | franchise offers |
| PlayerState | `player.ts` `newPlayerState` | every action | hub, inbox |

### 15.11 Decisions needed

1. **NPC team costs.** Replace NPC's flat 20% and $70K with hires, as for the player? Breaks parity baselines.
2. **Crew.** Real people in the world, or a department bit on the existing pool?
3. **Pitch.** Keep the instant film, or move to development (§14.2)?
4. **Salary timing.** Accept the gap until studio tendencies land, or count salaries at greenlight now?
5. **Publicist cost with no income.** Tune, or keep as the trade-off?
6. **Manager and lawyer.** Keep deferred?

### 15.12 Build order and cost

| Step | Adds | Changes every world? | Prompts | Parity tests |
|---|---|---|---|---|
| 1 | Salary offers, casting director news | No | none | none |
| 2 | Direct offers to the player (§15.3) | No | fewer | yes |
| 3 | Studio directing offers (§15.4) | No | +1 at most a year | yes |
| 4 | Studio tendencies and greenlight (§15.5) | Only if `slate` switches | none | yes |
| 5 | Crew (§15.6) | Yes, if real people | +0 to 2 per film | yes |
| 6 | Notes (§15.7) | No | at most 1 per film per phase | yes |
| 7 | Development (§14.2) | No | 1 standing order a year | yes |
| 8 | Shoot style and overage (§14.3) | No | +1 per greenlight | yes |
| 9 | Edit and final cut (§14.4) | No | +1 per film | yes |
| 10 | Expectations, signature, attributes (§14.5 to 14.8) | No | none | yes |

Each step: typecheck, the full suite, one acceptance run in the background, read once. The prompt
budget must stay at a median of 4 and a 90th percentile of 8 or below.

### 15.13 Built this round (status)

- **Salary offers (§15.8).** Built. Naming someone shows their average salary (`quote`). An offer
  replaces the standard fee in acceptance, and the budget takes the difference. Player films only.
- **Casting director (§15.9).** Built. A news event (`cast_filled`) says how many parts you left open.
- **Direct offers, widened (2026-11).** The casting office can now think of you for any part, scaled by
  your exposure, your age and your typecasting (part-04 §4.4, "parts you did not apply for"). Tested in
  `casting.test.ts`. The agent package path is not built. The note below is the earlier, narrower form.
- **Direct offers (§15.3, §4.4).** Built, not yet tested. A part you did not apply for can be
  offered outright, when the utility margin clears `DIRECT_OFFER_MARGIN` and the director's
  affinity for you is 70 or more (`DIRECTOR_AFFINITY_OFFER`). There is no world-wide roll: an
  earlier version rolled on every slot of every film and flooded the prompt budget, and was removed.
  Logged as `via: 'direct'` (`CAST` flags bit 2).
- **Studio directing offers (§15.4).** Built. The studio's director pick now weighs you on the same
  reading as any director, on your own roll, and only when you have a directing record or standing of
  35 or more (`DIRECTING_STANDING`), at most one ask a year. In the test starts no studio asked in
  40 careers: the gate is not reached without a visible name, so this path is dormant there. If you win, you are asked (`directing` item). Accept
  books you as director, as a landed pitch does. Decline, or no answer, goes to the default (decline),
  and the studio picks another director.
- **NPC money (§15.1).** Built. NPCs pay only their own agent's cut, then tax. The Python parity
  formula (`moneyYear`) is kept for the parity tests; NPCs use `npcMoneyYear`. This changes every world.
- **Simulated player.** Answers directing offers (voice and franchise say yes), hires a publicist once
  it has credits, and casts itself as lead in its own film when its ambition is voice.
- **Not built:** the fixed-fee scoring fix (§15 item 6 of the advisor's list). It needs the quote scale
  calibrated first. Crew, notes, development, and the rest of §15.12 steps 5 to 10 remain.

### 15.0 Design principle: emergent and systemic (user, 2026-11-21)

The career is built from systems, not from scripted events. Outcomes come from how the parts
interact: people with their own weights and memories, studios with their own tastes, films that
move through stages, and a world that keeps running whether or not the player acts.

What this means in practice:

- **No scripted story beats.** A moment happens because a person, a studio, or a film state makes it
  happen, and the log records why. The story layer phrases what the systems produced (§12.1); it
  never invents an event.
- **Every entity acts under its own rules.** A studio, an agent, a director, a critic or an
  executive each decide with their own weights (`roleAppeal`, `signUtility`, the studio tendencies in
  §15.5). New behaviour is added as a system that reads and writes shared state, not as a special case.
- **One reading for every decision.** Hires, casting, crew, studio offers and notes are all decided
  by the same kind of judgement, on the entity's own utility. A new decision reuses that reading.
- **The world runs without the player.** The NPC path is the same systems with no player input.
  A system that only works when the player touches it is a bug. Acceptance and the headless tests
  check this (§11.8).
- **The player's levers are real, and their effects spread.** A hire, a casting choice, a salary,
  or a turned-down offer changes relationships, standing, money and the next film's odds through the
  same state the NPCs use.
- **Gates come from the world, not from tuning constants.** A studio asks a player who has a name or
  a record (§14.7). Standing, credits and affinity are the gates. A probability roll with no cause in
  the world is a last resort.

Test of a feature against this principle: remove the player from the feature. Does the world still
produce it, through the same systems? If not, the feature is scripted.

---

## 16. Simplified events for world entities (draft, user 2026-11-21)

Status: a draft. It reads from `part-12-data-schemas.md`, `world-sim-plan.md` §2 and §5.9, and
`npc-autonomy-and-world-state-plan.md` (the team exception). It adds no new level of detail; it says
which entities log what, so the world can be simulated and audited without a flood of events.

### 16.1 Measurement (2026-11-21, `scripts/world-events.ts`)

Headless medium world, seed 77, ten years, no player input:

| Measure | Value |
|---|---|
| Events logged | 3,492 (about 349 a year) |
| Event kinds seen | 11 |
| `released` | 1,675 |
| `debut` | 1,081 |
| `retired` | 396 |
| `honour` / `nominated` / `won` | 92 / 77 / 20 |
| `died` | 72 |
| `became_director` | 63 |
| Save size | about 5 MB |

What this shows: the log records films and careers. Studios, franchises, agents, critics and
executives leave almost no trace. Their state changes, if any, are not visible, so the entity audit
(§11.8) cannot see them. The save size is mostly the people and film tables, not the log.

### 16.2 The rule: state first, events only where something reads them

Each entity keeps its numbers in its table (state). An event is logged only when:

1. **the player's story reads it** (near-player, `d.near(i)`, at L0), or
2. **another system must react to it** (for example, a release changes studio cash and franchise
   audience), or
3. **it is an audit total** that makes the world checkable (a yearly summary, below).

Anything else is state only, with no event. This keeps the log small and the simulation complete.

### 16.3 Per entity

| Entity | State (tables) | Events, at each level | Notes |
|---|---|---|---|
| **Person** (actor, director, producer, critic, executive, agent) | `PEOPLE`: standing, money, drive, craft, persona, booked quarters, agent id | L0 (near player): `debut`, `retired`, `died`, `became_director`, `honour`. L1/L2: state only | Life milestones are the only per-person events. |
| **Film** | `FILMS`: stage, budget, cast slots, release, quality | `released` (exists): carries director, cast, critic, audience, gross, ROI. Stage changes at L1 are state only | `released` is the one per-film record. It already lists the cast. |
| **Studio** | `STUDIOS`: kind, cash | **New: `studio_year`**, once a year per studio: cash delta, films released, profit. | Makes studio cash auditable. Needed before greenlight and tendencies (§15.5). |
| **Franchise** | `FRANCHISES`: installments, lead, audience, indispensability | `franchise_started` (exists). **New: `franchise_installment`** when a sequel releases | Sequel roles depend on this. |
| **Agent (world)** | `PEOPLE` columns: clients, reach | `agent_signed` / `agent_left` near player (exists). World agents: state only | Team roles for NPCs are an exception: none are given (npc-autonomy plan). |
| **Critic** | `PEOPLE` flags, craft | None. Their review is the `critic` field of `released` | Critics act through releases. No per-critic event. |
| **Executive / producer** | `PEOPLE` | None. Attached to a film, they appear in its `released` cast/actors | Only player-relevant ones are named in the story. |
| **Guild, genre cycle, world heat** | `genreHeat`, era | `genres` (exists, yearly) | World-level totals, already yearly. |

### 16.4 Yearly summary (the audit)

One `world_year` event per year, at L2, with totals only: people alive, deaths, retirements,
films released, studio cash total, franchise installments, and total gross. Its purpose is to make
the whole world checkable in one line a year, without reading 3,000 people. Its size is fixed, so the
log grows by about one event a year, not by the number of entities.

### 16.5 Cost and budget

- Current: about 349 events a year, about 5 MB save.
- Proposed additions: `studio_year` (one per studio, about 1 to 2 a year at medium), `franchise_installment`
  (a few a year), `world_year` (one a year). The total stays under 10 new events a year.
- Measure with `scripts/bench.ts` and `scripts/world-events.ts` before and after each addition (§5.9).

### 16.6 Build order

1. `world_year` summary and a test that every year has one (smallest, and it makes the rest checkable).
2. `studio_year` and a test that studio cash changes are explained by the year's releases.
3. `franchise_installment` and a test that sequel roles can be found from it.
4. Only then give studios greenlight tendencies (§15.5), which read `studio_year` and cash.

### 16.7 What is not an event

Money (cash, floor, peak) for NPCs, decay of heat, drive, age, and booked quarters. These change every
year in the tables. They are audited through `world_year` totals, not logged per person.
