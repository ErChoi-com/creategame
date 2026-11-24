# 07 — THE YEAR

The container everything else happens inside, and the place the current client is weakest at
conveying stakes.

## The central fix: quarters are the game's real currency

`actor_quarters_remaining_this_year()` returns how much of the year you have left. Four quarters.
Accepting a role spends `quarters_for_role()` — a small indie takes one, a tentpole takes all four.
Everything else you might do — checking in with someone, working your agent, going quiet, a season
of theatre, a callback (04) — costs quarters too.

**This is the resource that makes the year a puzzle, and the current client surfaces it in one
line on one screen.**

The redesign makes it persistent chrome: **always visible, always on the hub, always shown on any
control that spends it.** A player should never spend a quarter without having known it was a
quarter.

This single change is what converts a long list of available actions into a real allocation
problem — and it costs nothing but placement.

## The hub

Persistent, always reachable, never interrupting. Carries:

- **Who you are** — name, age, the Origin's summary sentence (03), current standing band.
- **The year's budget** — quarters remaining, rendered as the year's shape.
- **What's live** — a project in flight, a directing slate, a pending festival sale, a renewed
  series waiting on next year's board.
- **One line of world state** — what the industry is doing right now.

## Pull navigation

Persistent tabs, per 01's amendment. The CLI's `p`-to-open menu is replaced structurally.

| Tab | Contents |
|---|---|
| **Rolodex** | Everyone you know. Interactions (check in / show up / vouch / read agenda), plus recommend and blacklist. Director detail with trust and shared P&L. |
| **Leverage** | Agent tier and advancement, scarcity, application fatigue, going quiet, a season of theatre. |
| **Business** | Franchises, spin-offs, multi-picture deal, merchandising, pending festival sales, studio and director relationships, money and the lifestyle floor. |
| **Filmography** | Everything made, acted and directed. |
| **Trades** | The world's own voice. |

### The Rolodex is a relationship game, not a contact list

`interact()` offers four real actions with different costs and effects. Each costs a quarter — a
significant price against a four-quarter year — so the client must make the *value* legible:
favours earned, relationship movement, and what a relationship actually buys (a director you can
request; a co-star who owes you; someone who'll vouch).

**Recommend and blacklist** feed the recast path when you decline a role. They are the two most
"Hollywood" verbs in the game and should be framed with real weight — blacklisting is permanent
and there is no undo.

### Leverage is a set of real alternatives to working

The important framing: **a year without a film is not a wasted year.**

- **Go quiet** (`disappear`) — spends the whole year, banks Scarcity, and now genuinely pays off on
  your return (a real quality and fee bump on the next board).
- **A season of theatre** (`theatre_season`) — two quarters, no money, real Prestige and permanent
  Craft, and Heat cools. The classic image-reset move.
- **Work your agent** (`try_advance_agent_tier`) — better representation improves every future
  application.

Each is a genuine strategic play. The client presents them as *what you do with a year*, not as
menu items.

### Application fatigue must be visible

`application_status()` returns a band — "fresh," "getting known," "flooding the market,"
"overexposed." Scanning the board costs applications; auditioning costs more; the agent approach
costs an extra one. The tax is real and currently invisible until it's already hurting.

The band appears **on the board itself** (04) and in Leverage, so oversaturation is a pressure the
player manages rather than a trap they discover.

### Money is a slow ratchet, and the correct move is early

`money_status()` and `cut_lifestyle_floor()`. The lifestyle floor ratchets up with income and does
not come down on its own; cutting it costs real Affection with the people around you.

`../design/part-11` calls this "the correct move almost nobody makes in time." That is a design
intent the client must *support* — by showing the floor against income trend clearly enough that a
player can see it coming — without nagging. Present the trend; let them miss it.

## The year's end

`end_year()` is the one point the calendar moves. It returns real events:

- Directed films that wrapped.
- Festival sales that finally opened.
- Every board listing you never took, resolving in the world without you.

**The Reckoning.** A short screen: how your standing changed and why, what the world did while you
were busy, and what's waiting next year. This is the run's rhythm section — the beat that makes a
career feel like it has years in it rather than a queue of projects.

### Strikes

`strike_status()` / `strike_choice_options()` / `resolve_strike()`.

**LIFT.** A guild-wide strike is one of the most dramatic things the world does and currently
renders as a terse prompt. It gets a real screen: what's being fought over, how long it's expected
to last, and three postures with lasting Rolodex consequences — hold the line, sign an interim
deal, or cross. Crossing should feel like crossing.

## Directing in the same year

Acting and directing share the calendar but not the same quarter pool
(`actor_quarters_remaining_this_year` vs. `quarters_remaining_this_year`). The hub shows both
budgets when both careers are live, so the year reads as one calendar with two demands on it. See
09.

## Engine impact

**None.** Every method exists. The work is placement, persistence, and framing — particularly
making quarters the visible spine of the year.
