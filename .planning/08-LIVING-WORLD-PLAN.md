# 08 — A LIVING WORLD

Third plan in the sequence. [06](06-SANDBOX-FINDINGS.md) measured what was there;
[07](07-SANDBOX-PLAN.md) closed the loops that were one connection from existing. This one is about
the thing neither touched: **the world and the people in it are frozen.**

## The finding this plan exists for

Callback simulates a background industry — every role you decline is really made, by a real person,
with a real result, and a 68-year run accumulates 1,685 of them. That is genuinely good, and it is
also the *only* thing about the world that moves.

Run the yearly advance and read what it touches (`full_career.advance_between_years`):

| moves every year | does not move, ever |
|---|---|
| your Standing, age, attributes, look | **every NPC's Standing** |
| the guild, your health plan | **every NPC's age, career, or existence** |
| genre heat (decay + accumulation) | **the industry's era** |
| strike grievance | **the studios** |
| franchise dormancy and revival | **anyone's Agenda** |
| the director's own Standing | |

Concretely, and all verified in the engine:

- **`NPC.standing` is generated once and never updated** — except for the single NPC who takes a
  role you personally declined (`rolodex/casting.py`). The director you have not worked with in
  fifteen years has exactly the heat and prestige they had at twenty-two.
- **`NPC.active` is documented as "False once retired/dead" and nothing ever sets it False.**
  Nobody in the game ever retires or dies. This is *why* `LEGACY_STATE` is never assigned, which is
  half of why `obituary_summary()["kept"]` was always empty (07 §A2 fixed the other half).
- **Agendas never act.** Six of them, generated per NPC, weighted by type, and read only when the
  player guesses at one.
- **The yearly Rolodex pass only re-ranks who is tracked.**

part-10 §10.0 is unambiguous that this is wrong: *"A director you haven't worked with in fifteen
years has not been standing still… when you finally work with them again, the person you're working
with is not the person you remember."* The doc describes a world. The engine has a snapshot.

## Why this is the sandbox work, not a nice-to-have

Research on emergent narrative in simulation games converges on one mechanism: **agent-based
simulation — characters modelled as autonomous agents whose own attributes drive their own
behaviour, producing stories no designer wrote.** That is the difference between a world and a
backdrop, and it is exactly what 07's diagnosis was circling: Callback is a wide simulation with
narrow couplings, and the widest uncoupled thing in it is *other people*.

It is also the cheapest kind of immersion to earn honestly, because the game already has the
formulas. NPCs carry the same `StandingModel` the player does. The engine already knows how to
resolve a film by someone else. Nothing here needs a new model — it needs the existing ones pointed
at the cast.

## Phase D — the people

### D1. Careers that continue without you *(the core)*

A yearly pass over the Rolodex, using the machinery that already exists:

- **Heat decays** the way the player's does — visibility is not free for anyone.
- **Working NPCs accrue** — the ones the background industry casts (already resolved through
  `resolve_declined_role`) keep their gains; the rest drift down. That alone produces rises and
  falls nobody scripted.
- **Careers end.** Age them, and retire them on the same curve the player's own late career runs
  on. Retirement sets `active=False`, which is the trigger §10.0 already specifies for
  **Ally/Loyal → Legacy** — so the fix lands in the obituary for free.

**What it changes elsewhere** (the test from 07): who you know starts *mattering differently over
time*. A loyalty roster you built at thirty is worth less at sixty because the director is gone —
so the Rolodex acquires a clock, and "work with them again while you still can" becomes a real
thought. Nothing currently makes a relationship urgent.

### D2. Legacy, and what it leaves

§10.0 §Losing them is already written and unimplemented: when a Loyal or Ally NPC's career ends the
edge converts to Legacy — no more interactions, a permanent entry, read back by the obituary. If
their Agenda was fulfilled first, a **one-time, bounded** bonus; if not, only the entry, *"which is
the point: the game doesn't soften an unfinished relationship into a reward."*

That last clause is the whole design, and it is worth honouring exactly.

### D3. Surfacing it — the trades already have the hooks

`world/trades.py` already tries to say *"X's new film is the one everyone's talking about"* (gated
on `standing["heat"] > 70`) and *"X is having a moment — and it isn't yours"*. Both fire almost
never, because heat never moves. Once D1 lands they start meaning something, and the natural
additions are the ones §10.0 lists by name: **a retirement, a rival's rise, a comeback.**

## Phase E — the world

### E1. Eras *(§10.6 — the biggest world feature, entirely unbuilt)*

*"Each transition rewrites `GenreDemand`, the gatekeeper weight table, and at least one rule of the
game."* The doc names nine, from Sound to Synthetic Performers. This is the single most
world-defining system in the design and there is no code for it at all.

Scoped honestly, the first cut is **an era clock plus three transitions that each change one rule**,
chosen because each is cheap to express in systems that already exist:

| era | the one rule it changes | why it is cheap |
|---|---|---|
| **New Wave** | Prestige worth ~2×; budgets shrink | Standing weights already exist and are already read per-gatekeeper |
| **Home video** | Residuals invented — back catalogue pays | `merch_income` in the yearly advance is already a per-year passive stream to model it on |
| **Streaming** | Theatrical grosses shrink; backend points near-worthless; mid-budget gutted | `release_strategy`, `box_office_bonus`, and the budget tiers all exist |

Each is a genuinely different game to play a career in, which is what makes an era a sandbox
feature rather than a skin: **the same playstyle is correct in one era and wrong in the next**, and
a long career has to survive a rule change it did not choose.

### E2. What an era does to the player who lived through it

The obsolescence events are the point — *"every established actor with Voice < 45 is career-ended in
two years"*. That is brutal and it is exactly what makes the world feel indifferent. The bounded
version: an era transition applies a one-time re-evaluation, announced by the trades, that a player
can see coming and cannot fully avoid.

### E3. Studios that are not fixtures

`STUDIOS` is a constant table. §8.8 specifies 3–5 rival studios on the full simulation. A studio
that can rise, fall, merge, or stop returning your calls turns `studio_relations` from a ledger into
a map.

## Sequencing, and why

**D1 → D2 → D3 → E1 → E2 → E3.**

The people first, for three reasons: it is the most doc-specified, it completes work already
half-done (`kept`/Legacy from 07 §A2), and it is the one that makes the *existing* Rolodex verbs
worth using — which is the coupling 06 measured as inert.

Eras second because they are the biggest change to what a career *is*, and they are much easier to
tune once the cast is already moving underneath them.

## The rules this plan inherits

From 07, unchanged, and they bind everything above:

1. **Every addition answers "what does this change about a decision somewhere else?"**
2. **No new dominant line.** `agent_first` already beats every other playstyle 2:1 (06 §3).
3. **Couplings must be legible** — a world that changes invisibly is indistinguishable from noise.
4. **No tuning number without a doc target or a measurement.** Every balance change so far traces
   to part-14 or to a measured distribution; keep it that way, and state the ones that cannot be
   traced rather than inventing them.
