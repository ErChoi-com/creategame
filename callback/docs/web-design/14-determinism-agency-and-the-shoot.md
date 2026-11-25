# 14 — DETERMINISM AND AGENCY

**This document authorizes engine modifications.** 00's "the engine is frozen" boundary is
narrowed by this document: formulas may now change where they violate one of the two rules below.
The protocol for doing so is Part D.

Three related problems, one root cause — the engine occasionally resolves something important on a
number that doesn't know anything about the world around it.

- **Part A** — nothing resolves on a coinflip.
- **Part B** — nobody does something their job wouldn't let them do.
- **Part C** — moved to [15 — The Shoot](15-the-shoot.md).
- **Part D** — how engine changes get made.

---

# PART A — THE NO-COINFLIP RULE

> **No outcome may resolve on a probability that ignores the state around it.**
>
> Every roll takes at least **three independent, player-legible factors**, at least one of which
> the player can move through play.

Randomness stays — a career is uncertain and that's the point. What goes away is randomness that
is *the same for everyone*. A flat 35% is the game refusing to have an opinion about who you are.

### The test

For any `rng.random() < p`, ask: **would this number be different for a different actor, in a
different year, with a different history?** If no, it's a coinflip and it gets fixed.

## A.1 — Audit: the flat probabilities

Everything in the engine that resolves on a constant, with the factor set it should read instead.

### Priority 1 — player-facing, high-stakes

| Constant | Current | Should depend on |
|---|---|---|
| `CATEGORY_FRAUD_CAUGHT_CHANCE` | flat **0.35** | **Notoriety** (a suspect actor gets scrutinized), **how blatant the gap is** (lead billing campaigned supporting vs. a genuine borderline part), **campaign spend** (a loud campaign draws attention), **prior attempts** (you only get away with it once), **press relationships** |
| `HOLDOUT_RECAST_CHANCE` | flat **0.65** (± posture) | **Indispensability** (already computed, already the whole point), **studio protectiveness**, **installment number** (recasting film 5 is harder than film 2), **trailing gross** (a bigger property recasts more readily — it survives anyone), **your Standing**, **posture** (existing) |
| `NON_UNION_SUBSTITUTION_CHANCE` | flat **0.25** | **Credits so far** (already gates it at 3 — should scale, not cliff), **Standing**, **agent tier** (representation is exactly what stops this), **genre/budget tier** |
| `DIRECTOR_ATTACH_CHANCE` | flat **0.35** | **Rolodex size**, **relationship strength** with tracked directors, **your Standing**, **genre overlap** with their work |

### Priority 2 — background, but felt

| Constant | Current | Should depend on |
|---|---|---|
| `INJURY_PHYSICALITY_CAP_CHANCE` | flat **0.30** | **Age**, **Resilience**, **current Condition**, **whether the role was physical** |
| `EMBEZZLEMENT_CHANCE` | flat **0.01** | **Net worth** (a bigger pot is a bigger target), **how long since you last looked**, **entourage size / Affection** |
| `CONTACT_CHANCE_ON_PROJECT` | flat **0.6** | **Billing** (a lead meets everyone; an extra meets nobody), **project type**, **shoot length in quarters** |
| `HIRE_OFFER_BASE_PROBABILITY` | 0.10 × standing/genre-heat | Already multi-factor. **Add:** signature legibility (present), **recent ROI**, **slate space** |
| **`TRANSCENDENCE_INSTINCT_DIVISOR`** | `rng.random() < instinct / DIVISOR` — **one factor** | The rarest, best thing that can happen in a performance, and it reads exactly one stat. Should read **Instinct**, **Condition**, **prep**, **chemistry with the director**, and — per [15](15-the-shoot.md) — **whether you actually took a risk in the scene.** Transcendence should not be available to someone playing it safe. |

### Already compliant — do not touch

These already read three or more real factors and are the model for the rest:

- `offer_probability(utility, difficulty)` — Utility folds Standing, Fit, attributes, relationships,
  studio trust; Difficulty folds the role's bar, type-break tax, agent pull, and saturation. **This
  is the reference implementation.**
- `greenlight_probability(...)` — package strength, difficulty, momentum, bankability, signature fit.
- `sequel_probability`, `reboot_probability` — scaled off real franchise state.
- `actor_influence_on_studio_decision(trust, importance)` — two factors, power-4 curve. Borderline;
  see B.3.

## A.2 — The shape a fixed roll takes

A consistent pattern, so this doesn't become 12 bespoke formulas. Each converted roll becomes:

```
p = clamp(BASE * f₁(state) * f₂(state) * f₃(state), FLOOR, CEILING)
```

- **`BASE`** — the current constant, preserved, so the average case stays where it's tuned.
- **Multiplicative factors** — each centered on 1.0 at the neutral state, so a neutral career gets
  today's numbers and the test suite's expectations mostly hold.
- **`FLOOR`/`CEILING`** — nothing ever becomes certain or impossible. A hard 0 or 1 is as
  uninteresting as a coinflip, and forecloses stories.

**Worked example — category fraud:**

```python
FRAUD_BASE_CAUGHT = 0.35          # unchanged — the neutral case
FRAUD_NOTORIETY_COEF = 0.010      # per point of Notoriety above 50
FRAUD_BLATANCY = {"lead": 1.45, "supporting": 1.0, "bit": 0.75}
FRAUD_SPEND_COEF = 0.12           # per $M of campaign spend
FRAUD_REPEAT_MULT = 1.6           # per prior attempt, compounding
FRAUD_CAUGHT_FLOOR, FRAUD_CAUGHT_CEILING = 0.08, 0.92
```

A quiet character actor running a modest campaign on a genuinely borderline part is taking a real
but sane risk. A notorious star loudly campaigning an obvious lead as supporting for the third time
is nearly certain to be called on it. **Same mechanic, entirely different decision** — which is the
whole point.

## A.3 — Binary outcomes are also coinflips

A roll can be perfectly multi-factor and still *feel* like a coinflip because it only ever produces
two results. 04 already replaces the audition's bool with four outcomes; the same treatment applies
wherever a rich state collapses to yes/no:

| Roll | Add |
|---|---|
| Holdout | Between "they paid" and "recast": **they counter** — a partial raise, or a reduced commitment |
| Greenlight | Between yes and no: **conditional yes** — greenlit at a lower budget, or contingent on an attachment |
| Rating cut | Between cut and as-shot: **a negotiated trim** — a smaller cut, smaller critic cost |
| Renewal | Between renewed and cancelled: **a short final season** — the engine already models episode counts |

Each is a client-visible outcome backed by an engine result the same roll can produce.

---

# PART B — REALISTIC AGENCY

> **A choice is only offered to the person who would actually make it.**

The engine mostly gets this right — `decide_release_strategy()` and `decide_rating_cut()` both
model the studio as the decider and the creative side as a petitioner. But there are real gaps, and
the client currently frames several *requests* as *commands*.

## B.1 — The authority model

Who actually decides what. This table governs every control in the client.

| Decision | Actor | Director | Studio |
|---|---|---|---|
| How to play a scene | **Decides** | Directs | — |
| Prep | **Decides** | — | — |
| Another take | **Asks** | **Decides** | Pays |
| Casting the co-star | Asks (approval) | **Decides** | Approves |
| Script changes | Asks (approval) | **Decides** | Approves |
| Shoot style | — | **Decides** | — |
| The edit / final cut | — | **Decides** *if contracted* | **Decides** otherwise |
| **Rating cut** | **Lobbies** | Lobbies (strongly) | **Decides** |
| Release strategy | Lobbies | Lobbies | **Decides** |
| Marketing spend | Lobbies | Lobbies | **Decides** |
| Your own fee | **Negotiates** | Negotiates | Counter-party |
| Whether to work at all | **Decides** | **Decides** | — |

**The rule the client must follow:** anything in a "Lobbies" or "Asks" cell is phrased as a
request, resolves against a real influence check, and reports what actually happened separately
from what was asked. Anything in a "Decides" cell is a real, immediate choice.

## B.2 — The rating cut: the flagged case

The engine is **half right**. `decide_rating_cut()` correctly models the studio wanting a cut and
the creative side holding only with `actor_influence_on_studio_decision()` probability.

**The bug is the other branch:**

```python
if not wants_cut:
    return RatingCutDecision(requested_stance, ...)   # honored unconditionally
```

If the studio is comfortable with the rating, the actor's requested stance is honored with no check
at all. **An actor can unilaterally order a film trimmed that nobody asked to trim.** No actor has
that power; final cut belongs to the director or the studio, never the lead.

### The fix — engine change, `actor/studios.py`

An actor-requested cut against a studio that doesn't want one is a **lobby like any other**:

1. If the studio wants a cut → current behavior, unchanged (influence decides whether you hold).
2. If the studio does *not* want a cut, and the creative side requests one → resolve through the
   same influence curve. **A director with contracted final cut succeeds automatically** (the
   engine already tracks `has_cut` in `director/edit.py`). An actor succeeds only with real
   influence, and mostly doesn't.

### And the client reframes it entirely

The actor's rating screen stops being "choose the rating" and becomes what it actually is: **the
studio is deciding, and you get to make a case.**

- *"They want it trimmed for PG-13. Push to keep it as shot?"* — the interesting choice, and the
  historically real one: talent fighting to keep the film they made.
- *"Let it go"* — agree with the studio, no influence spent.
- Requesting a cut the studio didn't ask for stays available, correctly framed as a rare, odd ask.

**This makes the mechanic better, not just more accurate.** The current version lets the player
tune a stat. The fixed version is a fight you can lose.

## B.3 — Other agency corrections

| Item | Problem | Fix |
|---|---|---|
| `request_marketing_push` | Correctly a request in the engine; the client shows no resistance | Client: state it's an ask and report whether it was honored (`marketing_push_honored` is already returned) |
| `choose_release` | Engine correct (`studio_overruled` returned) | Client: attribution — say *why* you were overruled (06) |
| `choose_orientation` | Set once for a whole project | See C — becomes per-scene, which is where it actually lives |
| `request_director` | Costs 2 favours — correct | Keep. Add: the director can be unavailable, not just unaffordable |
| `actor_influence_on_studio_decision` | Only 2 factors (trust, importance) | **Engine change:** add **recent track record** (your last films made them money or didn't) and **whether you're in a franchise they own** (they need you more). Brings it into A.1 compliance |

---

# PART C — THE SHOOT

> **Moved to [15 — The Shoot](15-the-shoot.md).**
>
> The shoot outgrew this document. 15 covers the scene, the director's note, the redesigned
> position mechanic, and takes. The engine changes it requires (E4–E6) are still sequenced in
> Part D below.

# PART D — THE ENGINE MODIFICATION PROTOCOL

00 said the engine was frozen. This document narrows that: **the engine may change where it
violates the no-coinflip rule or the authority model.** Everything else stays frozen.

### The rules

1. **Design-doc traceability is mandatory.** Every change either restores something
   `../design/part-XX` already specifies, or `../design/part-XX` is updated to state the new intent.
   Non-negotiable — it is the project's own stated constraint.
2. **Preserve the neutral case.** Converted rolls keep their constant as `BASE`, with factors
   centered on 1.0. A neutral career gets today's numbers, so the tuning work already done survives.
3. **Match existing conventions.** Frozen dataclasses, `dataclasses.replace`, module docstrings
   citing the design section, `UPPER_SNAKE_CASE` constants near the top, no new logging or
   exception frameworks, the one-way dependency direction.
4. **Every change ships with a test**, including a regression test locking the neutral case to its
   previous value where that value was previously asserted.
5. **The full suite passes** — currently 832 tests — before anything is considered done.
6. **Balance-verify anything that adds player power.** `simulation/verify.py` runs statistical
   checks against `../design/part-14`'s tuning targets. Takes, the holdout counter-offer, and the
   conditional greenlight all go through it.

Concrete constants and formulas for every change below: **[Appendix A](A-engine-change-specs.md)**.

### Sequencing

Engine work lands **before** the client slice that depends on it:

| Order | Work | Blocks |
|---|---|---|
| E1 | `actor_influence_on_studio_decision` → 4 factors | Rating, release, marketing (slices 3–4) |
| E2 | Rating-cut authority fix (B.2) | Slice 4 |
| E3 | Category fraud + holdout recast → multi-factor (A.1 P1) | Slices 3, 6 |
| E4 | Scene descriptors + director's note (C.2.1–2) | Slice 4 |
| E5 | Takes (C.2.4) — **with balance verification** | Slice 4 |
| E6 | Per-scene orientation (C.2.5) | Slice 4 |
| E7 | Remaining flat probabilities (A.1 P2) | Slice 5+ |
| E8 | Richer outcomes: holdout counter, conditional greenlight, negotiated trim, short final season (A.3) | Slices 4–6 |

`pick_studio()` is also flagged: it picks **uniformly** among budget-fitting studios with no memory
at all, while the director side already has `financing_studio_weight()` for exactly this. Bringing
the actor side into line is a small, obvious win — E7.
