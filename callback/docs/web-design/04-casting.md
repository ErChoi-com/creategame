# 04 — CASTING: THE BOARD, THE READ, THE ROOM

The flagship redesign. Everything else in this set is improvement; this is replacement.

## The problem, stated precisely

The engine already computes a genuinely rich casting model. For every listing it knows:

- **Utility** — your Standing, your Fit for the part, your attributes, your relationship with the
  studio (`utility_bonus_from_trust`), and — on a screen test — what happens when Standing is
  removed from the equation entirely.
- **Difficulty** — the role's own bar, plus a real type-break tax if this breaks your lane, minus
  your agent's pull, plus how oversaturated you already look this year.
- **Path** — whether this is a direct offer or something you have to go get.

Every one of those is real, tuned, and tested. And the current client reduces all of it to:

> a fee, one button, and a boolean.

This fails the agency test comprehensively:

| Pillar | Verdict |
|---|---|
| Foreseeability | ❌ No basis for the decision is shown at all. |
| Ability | ⚠️ Three approaches exist but their trades aren't legible. |
| Desirability | ❌ "Read it straight" dominates because nothing tells you when it shouldn't. |
| Connection | ❌ "Didn't land it — they went with someone else." No cause, ever. |

**The fix is not more math. It is surfacing the math that already runs.**

## The three-beat structure

An audition becomes three short beats instead of one click. Total added push cost: **zero** — it
replaces one push with one push; the interior beats are part of the same uninterrupted flow.

```
THE BOARD  →  THE READ  →  THE ROOM  →  the outcome
 (browse)     (scout)      (commit)      (attribution)
```

---

## Beat 1 — The Board

The listing card is the game's densest information surface. It carries the three grades explicitly.

**Known** (stated flat): genre (+ secondary genre for a hybrid), billing, studio, the quoted fee,
how many quarters it eats, whether it's a franchise installment, project type (film/series),
animation flag.

**Read** (attributed): buzz band, demand band, source-material popularity, the typecasting note,
whether you're in your lane or breaking type, the attached director if you know them.

**Unknown** (named as such): who else is up for it, what the room actually wants. *These are what
Beat 2 buys.*

### Changes from the current board

- **`quarters_required` gets equal billing with fee.** A year is four quarters. A tentpole eating
  all four is the single most consequential fact on the card and currently sits in a subtitle.
- **The fee is labeled a quote, not a price** — "they're saying $4.2M" — because 05 makes it
  movable. The current framing as a settled number is what makes negotiation feel bolted-on.
- **"Keep looking" becomes costed.** Generating more listings currently is a free infinite button
  while `application_status`'s fatigue tax quietly punishes it. That is a hidden cost attached to a
  free-looking action — a Foreseeability violation. The new board **shows the fatigue band on the
  button itself**: "Keep looking — you're starting to flood the market."
- **Locked listings are shown, not omitted**, with their gate named (per 01's Ability rule).

---

## Beat 2 — The Read (`audition_read`)

**The new façade method, and the heart of the redesign.** Before committing, the player can scout
a listing. This is where hidden information becomes a *system* rather than a slot machine.

`audition_read(index)` returns bands — never numbers — across the factors the engine is already
using:

| Signal | Sourced from | Renders as |
|---|---|---|
| **Fit** | persona vs. role (`in_lane`, `is_breaking_type`) | "This is exactly what you're known for." / "Nobody thinks of you for this." |
| **The bar** | role difficulty band | "An ordinary read." / "Half the town wants this." |
| **Your standing here** | `utility_bonus_from_trust` + studio relation | "You've made this studio money." / "You burned them once." |
| **Your name** | how much Standing is carrying the bid | "Your name is doing most of the work here." / "Your name isn't the argument." |
| **Saturation** | `application_status` fatigue band | "You've been everywhere this year." |
| **The room** | director/casting relationship where known | "You know the director. That's worth something." |

The **"your name is doing the work"** signal is the key one — it is what makes the screen-test
approach a real decision instead of a curiosity, because it directly tells the player whether
zeroing Standing helps or hurts them *for this specific part*.

### The cost, and why there is one

Scouting is **free for the first look each year** and **costs nothing but is rate-limited by
fatigue thereafter** — reading for a part means putting your name in.

This preserves the pull-system principle (information is never paywalled behind a push) while
making saturation a real strategic pressure rather than an invisible tax.

### What stays Unknown

Deliberately: the actual odds, and whether anyone else has already been offered it. Named on the
screen as unknown, so the player knows they are choosing under uncertainty on purpose.

---

## Beat 3 — The Room

The commitment. Three approaches, now with their trades legible because Beat 2 told the player
which one applies.

| Approach | Engine reality | Now framed as |
|---|---|---|
| **Read it straight** | Full Utility vs. Difficulty | "Walk in as yourself — everything you've built comes with you." |
| **Screen test** | `bypass_standing=True` — Standing zeroed, Fit/attributes/relationships carry it | "No name attached. Just the work." **Shown as recommended when the Read says your name isn't the argument.** |
| **Have your agent call** | Extra `agent_application_boost`, costs an extra application against fatigue | "Let them make the call — it costs you an ask." |

The recommendation is a *suggestion with its reason attached*, never an auto-pick. It converts the
Read into actionable advice, satisfying Foreseeability without removing the decision.

### The agent-call clarification

A known confusion, resolved here explicitly: **asking your agent to call is one call, about one
part.** It does not sweep the board, it does not burn your other auditions, and it does not
guarantee anything. It is a boost to one attempt, paid for with one extra application against the
year's fatigue budget. The client states this in the option copy so it can never be misread again.

---

## The outcome: four results, not two

The single biggest experiential change. `audition()` returns a bool; the client composes **four**
outcomes from that bool plus state it already has.

| Outcome | Condition | What the player gets |
|---|---|---|
| **Offer** | landed | The part, and an attribution of *why* — the Read's strongest positive signal, restated. |
| **Callback** | didn't land, but the Read was strong and it's your first attempt | A second shot, at a real cost (see below). |
| **Passed — but remembered** | didn't land, relationship present or performance was near | No part. A relationship read, or a note that they'll think of you next time. |
| **Cold pass** | didn't land, nothing else present | No part, and an honest reason drawn from the Read's weakest signal. |

**Every one of the four names a cause.** This is the Connection rule applied where it currently
fails hardest — "they went with someone else" becomes "they wanted a name, and you aren't one yet."

### The callback rule

A callback is **one** additional attempt on the same listing, and it costs a **quarter**. Not a
free re-roll: it is the player spending real calendar on a part they believe in.

This is the mechanic that makes auditioning feel like auditioning — sometimes you go back in — and
it is a pure Session-level rule (`callback_available(index)` + a permitted second attempt), not new
simulation math.

Guardrails:
- One callback per listing, ever.
- Only offered when the Read supports it (not on a cold pass).
- Costs a quarter, so it competes with everything else the year could hold.

---

## Why the whole thing is better

The engine's inputs were always there. What changes:

1. **The player can see why a part is hard** (Beat 2), so choosing which parts to chase becomes
   the real strategic layer — which is what a casting system should be about.
2. **The approaches become genuinely differentiated**, because the Read tells you when each one is
   right. Screen test stops being a curiosity.
3. **Failure carries information**, so a lost audition teaches instead of just subtracting.
4. **Saturation becomes visible pressure**, converting a hidden tax into a resource the player
   manages on purpose.
5. **A quarter is a real currency**, spent on callbacks, scouting depth, and everything in 07.

## Engine impact

| Change | Type |
|---|---|
| `audition_read(index)` | **NEW** façade — bands over `_board_utility`/`_board_difficulty`/persona/trust/fatigue |
| `callback_available(index)` + permitted second attempt | **NEW** façade rule (Session-level guard, no new math) |
| Everything else | Existing methods, re-presented |

No formula, constant, or engine module is modified — and notably, **none needs to be.**
`offer_probability(utility, difficulty)` already folds Standing, Fit, attributes, relationships,
studio trust, the role's own bar, the type-break tax, agent pull, and saturation into one number.
[14 Part A](14-determinism-agency-and-the-shoot.md#part-a--the-no-coinflip-rule) names it the
engine's **reference implementation** of the no-coinflip rule.

The audition never *was* a coinflip mathematically. It was a coinflip **experientially**, because
nine real factors were shown to the player as one button and one boolean. Beats 2 and 3 surface the
factors; the four outcomes replace the boolean. That is 14 A.3's rule — *a binary outcome is a
coinflip in disguise* — applied to the place it matters most.

One related engine change lands nearby: **E7** gives `pick_studio()` the studio memory the director
side already has (`financing_studio_weight`), so studios you've made money with are likelier to be
the ones financing what shows up on your board.
