# 03 — THE ORIGIN

## The problem

Character creation is currently two dropdowns and a name field. It resolves to
`start(background_key, ambition_key)` and the player is on the offer board within fifteen seconds,
knowing nothing about who they are.

Meanwhile `start()` has always accepted a third argument — `actor_attrs`, a full per-attribute
override — that **no client has ever passed**. The engine has supported a genuinely authored
character since the beginning; nothing has ever authored one.

Against the agency test the current origin fails three of four:

- **Foreseeability** ❌ — "Conservatory: Trained. Broke. Unknown." is evocative but tells the player
  nothing about how the next forty years will differ.
- **Desirability** ⚠️ — the four backgrounds are numerically distinct but read as flavor text.
- **Connection** ❌ — nothing in the run ever refers back to the choice.

## The redesign: four questions, one person

The Origin becomes a short authored sequence — **four questions, roughly ninety seconds** — that
produces a background, an ambition, and a real attribute distribution. It is the only place in the
game where the player is asked about the past rather than the future.

Design constraints:

- **It resolves to exactly one engine call.** `start(background, ambition, actor_attrs)`. Nothing
  else. The Origin is entirely a client-side authoring layer over an existing seam.
- **Every question moves numbers the player will later feel.** No purely cosmetic questions.
- **No question has a right answer.** Pillar 1's Desirability, enforced literally: each option is
  the best opening for some way of playing.
- **The four canonical backgrounds survive.** They are good, they are tuned, and
  `REGIONAL_STAGE_START_AGE` (33) already encodes real consequence. The Origin *routes into* them
  rather than replacing them.

### Question 1 — "Where did you learn?"

Selects the background. Presented not as a list of labels but as four short second-person
vignettes, each ending in the concrete fact that matters.

| Option | The fact it ends on |
|---|---|
| Conservatory | "Three years of technique. No credits, no money, and you are twenty-two." |
| Discovered | "Someone saw you in a coffee shop. You have a manager and no idea what you're doing." |
| Regional stage | "Eleven years of real parts nobody in this city saw. **You are thirty-three.**" |
| Family money | "Rent has never once been the problem. Everyone in the room knows it." |

The age difference for Regional stage is stated in bold because it is the single largest structural
consequence in the whole Origin and the current client buries it entirely.

**Read shown:** each option displays its starting shape as a band, not numbers — "strong craft,
little presence," "presence first, technique later."

### Question 2 — "What did you give up to be here?"

The first genuinely new content. A sacrifice question that reallocates a small attribute budget
*away* from one thing and toward another, and sets a narrative flag the client can call back to.

Options are drawn to be mutually attractive:

- **Stability** — you left something safe. → Resilience up, money down.
- **People** — you moved away from everyone. → Craft up, a smaller starting Rolodex.
- **Time** — you spent years on it. → Craft/Instinct up, start a year or two older.
- **Nothing yet** — you haven't paid for it yet. → No change now; flagged, and the game charges
  you later.

"Nothing yet" is the important one: it is genuinely viable (you start marginally stronger) and
genuinely worse (the engine's own life/money pressure arrives with you less prepared). It passes
Desirability without being a trap.

### Question 3 — "What do you actually want?"

Selects the ambition, unchanged from `ambition_options()` — but asked as a first-person statement
rather than a category, and **explicitly framed as revisable**: ambition shapes how the game reads
your career, not what you're allowed to do.

### Question 4 — "What are you best at, really?"

The attribute-authoring step, and the one that finally uses `actor_attrs`.

The player distributes a small pool (on the order of 10–15 points) across the four core attributes
— Craft, Instinct, Presence, Resilience — **on top of** their background's baseline. Gates
(Physicality, Look) are not player-assignable; they are dealt, because that is what they model.

Presented as a scene, not a stat block: four statements, each of which you can agree with strongly
or a little.

- "I can do it the same way twice." → Craft
- "I know what a scene needs before anyone explains it." → Instinct
- "People look at me when I walk in." → Presence
- "I don't break." → Resilience

**Read shown:** a live one-sentence summary of the person being assembled — "a technician who
nobody notices yet," "a natural with no stamina." This is the Connection hook: the game will use
this sentence again.

## The confirmation beat

Before `start()` is called, one screen: **the person you made**, as prose, with the three or four
facts that will actually shape the run.

> **Twenty-two. Conservatory-trained, and it shows — you can hit the same mark twice, every time.
> You gave up a steady job to be here, and you have no cushion at all if this takes a while. Nobody
> in this town knows your face.**

Then a single "Begin" — and one deliberately understated line the game will echo at the obituary.

## Why this is better

| Pillar | How it's satisfied |
|---|---|
| Foreseeability | Every option ends on a concrete consequence, not a mood. |
| Ability | The attribute pool is small enough to reason about, large enough to matter. |
| Desirability | Four backgrounds × four sacrifices × a distribution — no dominant opening. |
| Connection | The summary sentence is stored and re-surfaced: on the hub, and at the obituary. |

## Engine impact

**None.** Zero engine changes. The Origin composes:

- `background_options()` — existing
- `ambition_options()` — existing
- `start(background, ambition, actor_attrs)` — existing, third parameter finally used

The sacrifice question's effects (starting money, starting age, Rolodex size) are expressed
entirely through the existing background/attrs/money seams. Where a sacrifice implies something
the seam can't express, **the sacrifice is redesigned** — not the engine.

## Open question flagged for the build

The "Nothing yet" sacrifice implies a deferred cost the client would need to remember and later
apply. The engine has no hook for a client-owned deferred flag. Options, in preference order:

1. Express it purely as a *starting-state* difference (no deferred cost) — simplest, no new state.
2. Have the client hold the flag and express it as narrative framing only — no mechanical effect.
3. A façade extension to carry a client flag — **rejected**; state belongs in the engine or nowhere.

Recommend **(1)** unless play testing says the trade is too weak.
