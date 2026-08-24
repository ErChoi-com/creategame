# APPENDIX A — ENGINE CHANGE SPECIFICATIONS

Concrete constants and formulas for E1–E8. [14](14-determinism-agency-and-the-shoot.md) says *why*;
this says *what to type*.

**Every value here is a starting point, not a tuned result.** They are chosen to satisfy three
constraints, and they hold to those constraints; the exact numbers are expected to move during
balance verification.

1. **Neutral case preserved** — a neutral career reproduces today's numbers, so existing tuning and
   regression expectations survive (14 Part D rule 2).
2. **Bounded** — nothing becomes certain or impossible.
3. **Three factors minimum** — the no-coinflip rule.

Every change ships with a test, including a regression test pinning the neutral case.

---

## A.1 — E1: `actor_influence_on_studio_decision`

`actor/studios.py`. Currently two factors (trust, importance); reaches every "they decide, you
lobby" screen.

```python
# Existing, unchanged:
#   importance_term = COEF * (importance/100) ** POWER
#   trust_multiplier = 1.0 + TRUST_SWING * (trust - 50)/50
#   influence = BASE + importance_term * trust_multiplier

# NEW — a studio listens to someone who has recently made them money, and to someone
# they currently need. Both centred on 1.0 so a neutral actor is unchanged.
INFLUENCE_TRACK_RECORD_SWING = 0.25   # +/-25% from recent ROI
INFLUENCE_TRACK_RECORD_CENTRE = 1.0   # ROI 1.0 == break-even == neutral
INFLUENCE_TRACK_RECORD_CLAMP = (-1.0, 1.5)
INFLUENCE_FRANCHISE_LEVERAGE = 0.20   # you carry a property they own
```

```python
track_term = 1.0 + INFLUENCE_TRACK_RECORD_SWING * clamp(
    trailing_roi - INFLUENCE_TRACK_RECORD_CENTRE, *INFLUENCE_TRACK_RECORD_CLAMP)
franchise_term = 1.0 + (INFLUENCE_FRANCHISE_LEVERAGE if carries_their_franchise else 0.0)
influence = clamp(BASE + importance_term * trust_multiplier * track_term * franchise_term,
                  FLOOR, CEILING)
```

**Neutral:** `trailing_roi = 1.0`, no franchise → both terms `1.0` → today's exact value.

---

## A.2 — E2: the rating-cut authority fix

`actor/studios.py`, `decide_rating_cut()`. The `not wants_cut` branch currently honours any
requested stance with no check — letting an actor unilaterally order a trim.

```python
if not wants_cut:
    if requested_stance == RATING_RELEASE_AS_SHOT:
        # Agreeing with a studio that already agrees costs nothing.
        return RatingCutDecision(requested_stance, False, False, requested_stance)
    # Asking for a cut nobody wants is a real ask, resolved like any other.
    if has_final_cut:                       # director/edit.py's own has_cut
        return RatingCutDecision(RATING_CUT, False, False, requested_stance)
    if rng.random() < influence_fn(trust, importance) * UNREQUESTED_CUT_PENALTY:
        return RatingCutDecision(RATING_CUT, False, False, requested_stance)
    return RatingCutDecision(RATING_RELEASE_AS_SHOT, False, True, requested_stance)
```

```python
UNREQUESTED_CUT_PENALTY = 0.5   # asking to trim a film nobody wants trimmed is a harder sell
```

New parameter `has_final_cut: bool = False` — default preserves every existing call site.

**Neutral:** the `wants_cut` branch is untouched, which is the branch every current test exercises.

**A.3 outcome (E8): the negotiated trim.** A third result between cut and as-shot — a smaller trim
at a smaller critic cost. Reuse the existing penalty range rather than inventing one:

```python
TRIM_CRITIC_PENALTY_LO = 1.5   # vs CUT_CRITIC_PENALTY_LO = 3.0
TRIM_CRITIC_PENALTY_HI = 3.0   # vs CUT_CRITIC_PENALTY_HI = 6.0
TRIM_BAND_HOLD = True          # keeps the harder band; a partial trim buys goodwill, not a rating
```

---

## A.4 — E3 and E4: the two high-stakes flat rolls, plus the shoot

### Category fraud — `awards/awards.py`

```python
FRAUD_BASE_CAUGHT = 0.35            # unchanged — the neutral case
FRAUD_NOTORIETY_COEF = 0.010        # per Notoriety point above 50
FRAUD_BLATANCY = {"lead": 1.45, "supporting": 1.00, "bit": 0.75}
FRAUD_SPEND_COEF = 0.12             # per $M above CAMPAIGN_COST_LO
FRAUD_REPEAT_MULT = 1.60            # compounding, per prior attempt
FRAUD_CAUGHT_BOUNDS = (0.08, 0.92)
```

```python
p = FRAUD_BASE_CAUGHT
p *= 1.0 + FRAUD_NOTORIETY_COEF * (notoriety - 50.0)
p *= FRAUD_BLATANCY.get(billing, 1.0)
p *= 1.0 + FRAUD_SPEND_COEF * max(0.0, spend - CAMPAIGN_COST_LO)
p *= FRAUD_REPEAT_MULT ** prior_attempts
caught = rng.random() < clamp(p, *FRAUD_CAUGHT_BOUNDS)
```

**Neutral:** Notoriety 50, supporting billing, minimum spend, no priors → exactly `0.35`.

**Range:** quiet character actor ≈ 0.20; notorious star, lead billing, loud campaign, third attempt
→ ceiling. Same mechanic, entirely different decision.

### Holdout recast — `leverage/indispensability.py`

```python
RECAST_BASE = 0.65                  # unchanged
RECAST_INDISPENSABILITY_COEF = 0.011   # per point below 50; the whole point of the mechanic
RECAST_PROTECTIVENESS_COEF = 0.30      # a studio that guards a property recasts to keep it
RECAST_INSTALLMENT_COEF = 0.06         # per installment past the first — later = harder to replace
RECAST_TRAILING_GROSS_COEF = 0.0008    # per $M; a huge property survives anyone
RECAST_STANDING_COEF = 0.004           # per Standing point above 50
RECAST_BOUNDS = (0.10, 0.95)
```

```python
p = RECAST_BASE
p *= 1.0 - RECAST_INDISPENSABILITY_COEF * (indispensability - 50.0)
p *= 1.0 + RECAST_PROTECTIVENESS_COEF * protectiveness
p *= 1.0 - RECAST_INSTALLMENT_COEF * max(0, installment_number - 1)
p *= 1.0 + RECAST_TRAILING_GROSS_COEF * trailing_gross
p *= 1.0 - RECAST_STANDING_COEF * (standing - 50.0)
p = clamp(p + (HOLDOUT_QUIET_RECAST_DISCOUNT if posture == "quiet" else 0.0), *RECAST_BOUNDS)
```

**Neutral:** indispensability 50, protectiveness 0, installment 1, gross 0, Standing 50 → `0.65`.

**A.3 outcome (E8): the counter-offer.** Between "they paid" and "recast" — they meet you partway.

```python
COUNTER_BAND = 0.18                 # the probability band just below the pay threshold
COUNTER_RAISE_FRACTION = 0.45       # of the raise a full win would have given
COUNTER_NOTORIETY = 4.0             # vs HOLDOUT_FAILURE_NOTORIETY = 15.0
```

### The shoot — `actor/positions.py`

**Repricing `BEYOND`** (15 §1a):

```python
POSITION_COST = {WITH: 0, BENEATH: 1, BEYOND: 1, AGAINST: 3}   # BEYOND was 2

READ_TABLE = {
    "energy": {WITH: (0.5, 1.5), BENEATH: (2.5, 1.0), BEYOND: (1.0,  0.0), AGAINST: (4.5, 0.5)},
    "volume": {WITH: (0.5, 1.5), BENEATH: (3.0, 1.5), BEYOND: (0.5, -0.5), AGAINST: (3.5, 0.0)},
    "warmth": {WITH: (0.5, 1.5), BENEATH: (1.5, 0.5), BEYOND: (2.0,  0.5), AGAINST: (4.0, -0.5)},
    "speed":  {WITH: (0.5, 1.5), BENEATH: (2.0, 1.0), BEYOND: (2.5,  0.0), AGAINST: (3.0, 0.5)},
}
# Changed: energy/BEYOND film -0.5 -> 0.0, volume/BEYOND film -1.5 -> -0.5.
# Both dominations are resolved: BEYOND is now cheaper than it pays on Energy, and no
# longer strictly worse than WITH on Size.
```

**Cost as distance from the note** — replaces absolute `POSITION_COST` lookup:

```python
POSITION_AXIS = {WITH: 0, BENEATH: -1, BEYOND: 1, AGAINST: 2}   # AGAINST is furthest in any direction

def position_distance_cost(note_position: str, chosen: str) -> int:
    if chosen == note_position:
        return 0
    if AGAINST in (note_position, chosen):
        return POSITION_COST[AGAINST]
    return abs(POSITION_AXIS[chosen] - POSITION_AXIS[note_position])
```

**Neutral:** when every note is `WITH`, this returns `{with: 0, beneath: 1, beyond: 1, against: 3}`
— identical to the repriced `POSITION_COST`, so a note-less caller is unchanged.

**Note-vs-scene divergence** (15 §2) — `actor/scenes.py`:

```python
NOTE_ACCURACY_CENTRE = 55.0     # Vision at which the note usually matches the scene
NOTE_ACCURACY_SLOPE = 0.030     # per Vision point
NOTE_DIVERGENCE_BOUNDS = (0.05, 0.70)   # even a great director is sometimes wrong; a bad one
                                        # is sometimes right
NOTE_DIVERGENCE_DIALS = (1, 2)  # how many dials diverge when it happens
```

```python
p_diverge = clamp(0.35 - NOTE_ACCURACY_SLOPE * (vision - NOTE_ACCURACY_CENTRE),
                  *NOTE_DIVERGENCE_BOUNDS)
```

Vision 90 → ~0.24. Vision 20 → ~0.60. **Following a bad director is now a real risk you can read.**

**Instinct as the read** (15 §2):

```python
INSTINCT_READ_THRESHOLDS = ((0, "note_only"), (45, "something_off"), (70, "full_read"))
```

Purely a client-facing disclosure level — it changes what you're *shown*, never the outcome. This
is important: Instinct must not become a second power stat.

---

## A.5 — E5: takes

`actor/performance.py`, `simulation/career.py`. **The only change here that adds player power, and
the only one requiring statistical balance verification.**

```python
TAKE_BASE_GRANT = 0.45
TAKE_COMMAND_COEF = 0.006        # per Command point above 50
TAKE_EFFICIENCY_COEF = -0.005    # per Efficiency point above 50 — lean shoots don't indulge
TAKE_RELATIONSHIP_COEF = 0.004   # per relationship point above neutral
TAKE_BILLING = {"lead": 1.25, "supporting": 1.00, "bit": 0.60, "extra": 0.20}
TAKE_FATIGUE_MULT = 0.55         # compounding, per take already granted this scene
TAKE_GRANT_BOUNDS = (0.05, 0.90)
TAKE_MAX_PER_SCENE = 3           # a hard ceiling regardless of rolls

TAKE_SIGMA_NARROWING = 0.70      # each retake's variance, vs the previous roll
TAKE_CONDITION_COST = 1.5        # per take
TAKE_PATIENCE_COST = 1.0         # director relationship, per take
```

A retake rolls again with `sigma * TAKE_SIGMA_NARROWING` and **keeps the better result** — the
power increase, and the thing to watch.

**Balance gate.** Ships only after `simulation/verify.py` confirms mean performance across a full
career moves by **no more than ~4%** against `../design/part-14`'s targets. If it exceeds that,
raise `TAKE_CONDITION_COST` before touching the grant probability — the cost should bind, not the
gate.

**Transcendence** — currently `rng.random() < instinct / DIVISOR`, a one-factor roll:

```python
TRANSCEND_BASE_DIVISOR = 400.0   # unchanged
TRANSCEND_CONDITION_COEF = 0.006 # per Condition point above 50
TRANSCEND_PREP_COEF = 0.004
TRANSCEND_CHEMISTRY_COEF = 0.003
TRANSCEND_REQUIRES_RISK = True   # no BEYOND or AGAINST in the scene -> impossible
```

`TRANSCEND_REQUIRES_RISK` is the piece that stops safe play from also owning the best outcome, and
it is what gives `BEYOND` its identity (15 §1a).

---

## A.6 — E7: the remaining flat probabilities

Same multiplicative shape; base preserved in every case.

| Constant | Base | Factors |
|---|---|---|
| `NON_UNION_SUBSTITUTION_CHANCE` | 0.25 | `× (1 − 0.20·credits)` · `× (1 − 0.006·(standing−50))` · `× AGENT_TIER_MULT` (unrepresented 1.3 → powerhouse 0.2). Replaces the hard cliff at 3 credits with a slope. |
| `DIRECTOR_ATTACH_CHANCE` | 0.35 | `× (1 + 0.04·tracked_directors)` · `× (1 + 0.005·(standing−50))` · `× (1.3 if genre overlap)` |
| `INJURY_PHYSICALITY_CAP_CHANCE` | 0.30 | `× (1 + 0.012·(age−40))` · `× (1 − 0.008·(resilience−50))` · `× (1 − 0.006·(condition−50))` |
| `EMBEZZLEMENT_CHANCE` | 0.01 | `× (1 + 0.004·net_worth_millions)` · `× (1 + 0.15·years_unchecked)` · `× (1 − 0.005·(affection−50))` |
| `CONTACT_CHANCE_ON_PROJECT` | 0.6 | `× BILLING_MULT` (lead 1.35 → extra 0.35) · `× (1 + 0.10·quarters)` |

**`pick_studio()`** — currently `rng.choice(fits)`, uniform with no memory, while the director side
already has `financing_studio_weight()`. Bring the actor side into line by reusing that exact
function rather than writing a second one:

```python
weights = [financing_studio_weight(trust_of(studio_relations, s.id)) for s in fits]
return rng.choices(fits, weights=weights)[0]
```

**Neutral:** all relationships at `TRUST_DEFAULT` → all weights `1.0` → uniform, exactly as today.

---

## A.7 — Restorations (Appendix B)

Not new design. Each of these is already specified in `../design/`, already implemented, and simply
never called. They need wiring, not invention.

### B.3 — Working costs health

`life/state.py:39` currently reads:

```python
health = state.health if worked_this_year else after_idle_year(state.health)
```

A year of work changes nothing. `after_project()` and `apply_injury()` are never called.

```python
health = after_project(state.health) if worked_this_year else after_idle_year(state.health)

# Injury: a real event, not a certainty, and per the no-coinflip rule it reads the body it
# is happening to.
INJURY_BASE_CHANCE = 0.06           # per worked year
INJURY_PHYSICAL_ROLE_MULT = 2.10    # an action/stunt-heavy shoot
INJURY_AGE_COEF = 0.015             # per year above 40
INJURY_RESILIENCE_COEF = 0.008      # per Resilience point above 50 (reduces)
INJURY_CONDITION_COEF = 0.006       # per Condition point above 50 (reduces)
INJURY_BOUNDS = (0.01, 0.35)
```

```python
p = INJURY_BASE_CHANCE
p *= INJURY_PHYSICAL_ROLE_MULT if role_is_physical else 1.0
p *= 1.0 + INJURY_AGE_COEF * max(0, age - 40)
p *= 1.0 - INJURY_RESILIENCE_COEF * (resilience - 50.0)
p *= 1.0 - INJURY_CONDITION_COEF * (condition - 50.0)
if rng.random() < clamp(p, *INJURY_BOUNDS):
    health = apply_injury(health, flag)
```

**Balance gate.** This is the largest-impact item in the appendix — it restores a brake on
relentless working that nothing currently applies. `verify.py` against `../design/part-14` before
it ships; expect career-length output to fall, and treat that as the intended correction rather
than a regression.

**Client:** Condition becomes a real read on the hub and at prep (07, 06). A tired actor should be
able to see it before choosing `live_it`.

### B.4 — Coherence and landmarks

`generate_palette()` runs; everything built on it is dead. Wire the chain at
`resolve_quality()` in `simulation/career.py`:

```python
coh = coherence(palette)                            # already written
variance_mult = outcome_variance_multiplier(coh)    # already written — incoherent films swing wider
is_landmark = landmark_roll(coh, team_skill, rng)   # already written
```

`landmark_probability()` already encodes the rule that matters: a film only becomes a landmark if
it **diverges** from its genre archetype (`coherence < LANDMARK_COHERENCE_THRESHOLD`) *and* the
team is skilled enough (`skill > LANDMARK_SKILL_THRESHOLD`). Ambition plus competence; neither
alone.

`team_skill` is the one term needing a decision — it is not currently defined anywhere:

```python
LANDMARK_TEAM_SKILL = {"performance": 0.40, "director_skill": 0.40, "script": 0.20}
```

**Client:** a landmark is a **rare, named outcome** at the aftermath screen — not a stat, a
sentence. It is also the natural counterweight to [15](15-the-shoot.md)'s transcendence: one is the
film becoming great, the other is you becoming great, and both require having taken a risk.

### B.2 / B.1 — Final cut and the score

Pure wiring, no new constants. See [09 §7.2 and §7.3](09-directing.md) for the player-facing
design and [Appendix B](B-engine-module-audit.md) for what already exists.

### B.7 — Guild scale fee

```python
# world/guild.py's scale_fee() already exists — apply it as a floor at accept().
negotiated = scale_fee(role.budget_for_role)
```

Small, and thematically strong: a career that stalls still has a floor, because there's a union.
`has_health_plan()` and `pension_active()` surface as reads in the Business tab (07) — status you
can lose, which is what makes them matter.

---

## A.8 — Test requirements

Per change:

1. **Neutral-case regression** — pin the neutral inputs to the pre-change value. Non-negotiable.
2. **Monotonicity** — each factor moves the result in the stated direction.
3. **Bounds** — the result never leaves `[FLOOR, CEILING]` at extreme inputs.
4. **Authority (E2 only)** — an actor without final cut cannot force an unrequested trim.
5. **Balance (E5 only)** — `verify.py` within the stated tolerance.

Full suite (currently 832 tests) green before any change is considered done.
