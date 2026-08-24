# 15 — THE SHOOT

The scene, the note, what you actually do, and the take. Engine changes here are authorized by
[14 Part D](14-determinism-agency-and-the-shoot.md#part-d--the-engine-modification-protocol)
(E4–E6).

> ## RESOLVED: the mechanical change is required, not optional
>
> An earlier draft of this document proposed shipping the writing first and treating the mechanics
> as conditional. **That was wrong, and §1a below is the proof.** The payoff table contains two
> strictly dominated cells and resolves to one optimal play that never changes. No amount of prose
> fixes a solved problem.
>
> **Phase 1 (required).** Note-vs-scene divergence (§2), Instinct-as-read (§2), cost measured from
> the note (§3.3), the `BEYOND` repricing (§1a), plus all the writing (§3.1a). The mechanic and its
> presentation ship together, because neither works alone.
>
> **Phase 2 (genuinely optional).** Takes (§5), transcendence requiring risk (§6), per-scene
> orientation (§7). Real improvements, none of them load-bearing.

---

## 1. What's wrong

The engine's shoot model has good bones — four dials, four positions, a contrast budget from
Craft + the director's Command, real overspend penalties, genre reweighting that knows stillness
is worth 1.5× in horror. It is dramaturgically literate.

The **mechanic** is a 4×4 grid of abstractions repeated three times:

> Scene 1 — Energy: [Match it / Hold back / Go big / Play against it]
> Scene 1 — Size: [Match it / Hold back / Go big / Play against it]
> Scene 1 — Warmth: [Match it / Hold back / Go big / Play against it]
> Scene 1 — Tempo: [Match it / Hold back / Go big / Play against it]

Twelve of those per film. The specific failures:

| # | Failure | Why it happens |
|---|---|---|
| 1 | **"Match" has no referent.** | Match *what*? The player is never told what the scene is, what it needs, or what anyone wants. |
| 2 | **`WITH`'s real trade is invisible.** | `WITH` returns `(0.5, 1.5)` — best for the film, worst for you — for zero cost. That is a **genuine trade**, not a dominant strategy: matching everything makes the best movie and gets you noticed least (`_sim_policy_shared.py`'s "good in a film nobody watched" trap). The problem is the player is never shown it, so matching reads as free and correct. |
| 3 | **The dials are flat and independent.** | Four separate small choices, not one characterful one. And no actor thinks "I'll play against on the warmth dial." |
| 4 | **Nothing is scene-specific.** | The same four dials for a horror confrontation and a musical number. |
| 5 | **The real tension is invisible.** | `(forYou, forFilm)` — Spotlight vs. film quality — is the heart of the whole system, and it lives in a lookup table the player never sees. |
| 6 | **Instinct does nothing you can decide with.** | It's a passive term in the performance base plus a one-factor transcendence roll. A *core attribute* with no decision attached. |

Against the agency test: Foreseeability ❌, Ability ❌, Desirability ❌ (the alternatives to
matching have no visible reason to exist), Connection ❌.

**Keep:** the you-vs-film economy, the contrast budget, genre reweighting, overspend penalties.
**Remake:** everything the player touches — and the payoff table, for the reason below.

## 1a. The balance proof: the table is solved

`POSITION_COST` = `{with: 0, beneath: 1, beyond: 2, against: 3}`. Payouts are `(for_you, for_film)`.
`_reweight()` multiplies *both* by the same factor, so genre never changes the ranking within a
cell — and makes a negative film value *more* negative.

### Two strictly dominated cells

**`BEYOND` on Size** `(0.5, −1.5)` cost 2, against **`WITH`** `(0.5, 1.5)` cost 0:
identical spotlight, **3.0 worse for the film**, costs 2 more. There is no state in which it is
correct.

**`BEYOND` on Energy** `(1.0, −0.5)` cost 2, against **`BENEATH`** `(2.5, 1.0)` cost 1:
worse on *both* payouts and costs double. Also never correct.

### The optimal spend is fixed

Δ from `WITH`, per point of budget:

| Play | Δyou | Δfilm | Cost | You/pt |
|---|---|---|---|---|
| **Size — `BENEATH`** | +2.5 | **0.0** | 1 | **2.50** |
| Energy — `BENEATH` | +2.0 | −0.5 | 1 | 2.00 |
| Tempo — `BENEATH` | +1.5 | −0.5 | 1 | 1.50 |
| Energy — `AGAINST` | +4.0 | −1.0 | 3 | 1.33 |
| Warmth — `AGAINST` | +3.5 | −2.0 | 3 | 1.17 |
| Size — `AGAINST` | +3.0 | −1.5 | 3 | 1.00 |
| Warmth — `BENEATH` | +1.0 | −1.0 | 1 | 1.00 |
| Tempo — `BEYOND` | +2.0 | −1.5 | 2 | 1.00 |
| Tempo — `AGAINST` | +2.5 | −1.0 | 3 | 0.83 |
| Warmth — `BEYOND` | +1.5 | −1.0 | 2 | 0.75 |
| Energy — `BEYOND` | +0.5 | −2.0 | 2 | 0.25 ✗ |
| Size — `BEYOND` | 0.0 | −3.0 | 2 | 0.00 ✗ |

`BENEATH` is best-in-slot on three of four dials, and **Size/`BENEATH` is the only cell in the table
that buys Spotlight for free** — zero film cost.

Typical budget is `(craft + command) / 28` ≈ 3.6 at average stats, so the answer is always:
**`BENEATH` on Size, Energy, and Tempo.** +6 spotlight, −1 film, exactly on budget. Every scene,
every film, every career.

### Why repricing alone can't fix it

> **A static payoff table plus a fixed budget is a knapsack problem with one right answer.**

Re-tuning the constants moves *which* cell is optimal; it does not stop there being one. The fix
must make the payoffs **contextual** — which is precisely what §2's note-vs-scene mechanic does, and
why it is required rather than optional.

### The `BEYOND` repricing, alongside it

Contextual payoffs stop the table being solved, but `BEYOND` still needs a reason to exist.

1. **`POSITION_COST[BEYOND]`: 2 → 1.** At cost 2 it is priced above `BENEATH` while paying less on
   three dials. Repricing to 1 makes big and small symmetrically priced deviations, which is what
   they are.
2. **Soften the film penalties**: Energy `−0.5 → 0.0`, Size `−1.5 → −0.5`. Going big should be
   *risky*, not automatically damaging.
3. **Give `BEYOND` sole ownership of the upside** — it becomes the only position that can produce a
   **transcendent** take (§6). Thematically exact: swinging big is how you catch lightning, and it
   gives `BEYOND` an identity that isn't payout efficiency.

Exact constants in [Appendix A](A-engine-change-specs.md#a4--the-shoot).

---

## 2. The new mechanic: the note, the scene, and you

The redesign turns one flat comparison into a **three-way tension**.

```
          THE NOTE                    THE SCENE
   what the director asked for   what it actually needs
              ╲                        ╱
               ╲                      ╱
                ╲                    ╱
                     YOUR PLAY
              what you actually do
```

Three things you can serve, and you cannot fully serve all three:

| Serve… | You get | You give up |
|---|---|---|
| **The note** | Director trust, no contrast cost, safety | Nothing distinctive |
| **The scene** | Film quality — `craft_contribution` | Cost, if the note disagrees |
| **Yourself** | Spotlight | Film quality, and the room |

### The key insight: the note and the scene can disagree

Today, `WITH` serves the note and the film simultaneously, for free. Its cost is real but
indirect — you disappear — which is why matching *reads* as the safe default even though it isn't.

**The fix: the director's note is not automatically right.**

A director with high **Vision** reads the scene correctly and their note *is* what the scene needs
— follow it and you serve both. A director with low Vision asks for the wrong thing, and now
matching them is a **mistake that costs the film**.

That single change adds a second axis of risk without touching the READ_TABLE, because it
changes what "match" is being measured against.

### What Instinct finally does

**Instinct is how much of the scene's real demand you can read.** This is the decision the
attribute never had.

| Instinct | What you see |
|---|---|
| Low | Only the note. You are trusting the director completely. |
| Middling | The note, plus a sense when something's off — *"this doesn't feel like a shouting scene."* |
| High | The note **and** a real read on the scene — *"he wants it loud. The scene wants stillness."* |

That is the moment the whole system exists for: **you can see the director is wrong, and you have
to decide whether to do it anyway.** High Craft plays it consistently; high Instinct knows what to
play; and those are now genuinely different actors.

---

## 3. What the player actually touches

### 3.1 — Plays, not dials

Twelve dropdowns become **one choice from about four concrete, scene-specific plays.** Each play is
internally a bundle of dial/position values — the engine math is untouched — but what the player
reads is an acting choice, not a matrix coordinate.

> **The turn.** *A kitchen, late. She's telling you she already knew.*
> *He wants it big — says the scene needs to break open.*
>
> - **Give him the explosion.** — *what he asked for*
> - **Let it land. Say nothing.** — *the scene may want this instead*
> - **Laugh.** — *nobody asked for this. It's yours.*
> - **Break, but quietly.** — *split the difference*

Each play shows its trade as a read, never a number: *"the moment is hers"* / *"you take the room"*
/ *"this isn't the film he's making."*

Four legible options beat 4³ meaningless ones. The current combinatorial space is enormous and
**unusable**, because nothing on screen tells you what any coordinate means.

### 3.1a — Flavor text is the load-bearing part

> **NOTE — this is the highest-value writing surface in the game, and the highest-priority slot for
> generated narration ([13](13-generated-narration.md)).**

The correction that drives this: `WITH` is **not** strictly dominant. It returns `(0.5, 1.5)` —
best for the film, worst for you. **The trade already exists in the engine.** It is simply invisible.

Which means most of what's wrong with the shoot is a *writing* problem, not a math problem. Text
has to carry four jobs here, and each one is real:

| Job | What has to be written |
|---|---|
| **The scene** | What's happening, who's in it, what's at stake. Without this, "Match it" has no referent at all. |
| **The note** | The director's ask, in his voice — the baseline every other choice is measured against. |
| **The trade, at the point of choosing** | *"the film is better for this / nobody's watching you"* vs. *"you take the room, and the scene pays for it."* This is the single most important line in the mechanic and it currently does not exist anywhere. |
| **The result** | What the take actually looked like — attribution, not a score. |

**Volume is enormous.** Three scenes per film (six per series) × four dials × four positions ×
thirteen genres × three scene positions (setup / turn / resolution). Hand-authoring the full matrix
is not realistic; hand-authoring a good *fallback* set is. This is exactly the shape generated
narration is for — a fact sheet in, one line out.

**Two facts the writing must convey, because the player will otherwise never learn them** (see the
payout table in §1):

- **Hold back on Size is the best move in the table** — `(3.0, 1.5)`, as good for the film as
  matching *and* six times the visibility, for one point of budget. Stillness is enormously
  undervalued and no player would ever discover this from the numbers.
- **Go big is close to a trap** — costs 2, actively *damages* the film on Energy and Size, and
  returns less visibility than Hold back at half the price.

That asymmetry is good design saying something true — *underplaying is how real actors get noticed;
shouting is amateur hour.* The prose has to make that legible as craft wisdom, not as a stat tip.
A player should come to believe it because the writing taught them, not because they read a table.

**Fallback discipline** ([13](13-generated-narration.md)): every slot ships an authored line first.
Generation raises the ceiling; it is never the floor, and the shoot must read well with the model
switched off.

### 3.2 — "Work the scene" — depth stays available

An opt-in control opens the dials for players who've learned the system, with the note shown as the
baseline on each dial and the contrast cost of deviation live.

This is the standard shape: **a good default, and real depth for anyone who wants it.** The plays
are not a simplification — they're an interface. Everything the dials could express is still
expressible.

### 3.3 — The cost is now distance from the note

**Engine change.** `POSITION_COST` is currently absolute: `{with: 0, beneath: 1, beyond: 2,
against: 3}`. That only makes sense if the director always wants "match."

It becomes **distance from what was asked**:

```
cost = position_distance(note_position, your_position)
```

Playing it big when the director asked for big is now free — as it should be. Playing it small when
he asked for big costs, because you are pulling against the room.

**Neutral-case preservation** (14 Part D rule 2): when the note is `WITH` on every dial, the new
distance function reproduces today's exact costs. Existing tuning and regression tests survive
unchanged.

---

## 4. The scene and the note

### 4.1 — The scene (engine addition, content only)

Every scene gets a real description generated from genre, the palette's dials, billing, and scene
position (setup / turn / resolution). It feeds no formula — it is the missing *referent* that makes
every subsequent decision legible.

New module `actor/scenes.py`, and the ideal slot for generated narration ([13](13-generated-narration.md)).

### 4.2 — The note (engine addition, a real function)

`director_note_for_scene(director, role, palette, scene_index) → SceneNote`

Carrying:
- An intended position per dial — **the baseline**.
- A short read in the director's voice.
- Internally: the scene's *true* demand, and how far the note sits from it (driven by the
  director's **Vision**).

The client surfaces the true demand only to the extent the actor's **Instinct** permits.

### 4.3 — This makes directors matter

Requesting a director (`request_director`, 2 favours) currently buys a stat nudge. Now it buys
something you can feel:

- **High Vision** → notes you can trust. Follow them and the film is good.
- **High Command** → a bigger contrast budget; you can deviate further before it shows.
- **Low Vision, high Command** → confidently wrong, and hard to pull against. A real, recognizable
  kind of nightmare.

---

## 5. Takes

The actor **asks**; the director **decides** (14 B.1).

Grounded in machinery that exists: `performance.py` already sets roll variance from Craft
(`ROLL_SIGMA_CRAFT_COEF` — "craft = consistency"). A retake is a second roll, keeping the better,
with narrowed variance — converging on it, which is what takes are for.

Whether you get one reads (per the no-coinflip rule): the director's **Command** and
**Efficiency**, their **relationship with you**, your **billing** (a lead gets another take; an
extra does not), how many you've already had, **budget tier**, and **schedule**.

Costs, all existing systems: **Condition**, **schedule** (exactly what Efficiency punishes), and
**the director's patience** (a Rolodex cost).

This produces the best small decision in the game: *you know that take wasn't it. Do you ask again,
and what does asking cost you with this director?*

**Balance risk.** A best-of-N reroll is a straight power increase. It must be genuinely expensive
and genuinely gated or it becomes the new dominant strategy — the exact failure this document
exists to remove. Ships behind `simulation/verify.py` against `../design/part-14`. **This is the
one change here that can go wrong.**

---

## 6. Transcendence should require risk

`transcendent = rng.random() < attrs.instinct / TRANSCENDENCE_INSTINCT_DIVISOR` — the rarest, best
thing that can happen in a performance, resolved on **one factor**.

It should read Instinct, Condition, prep, chemistry — and, most importantly, **whether you took a
risk in the scene**. Playing exactly what you were told should not produce transcendence. That is
both true to the craft and the final piece that keeps safe play from dominating.

---

## 7. The co-star, per scene

`choose_orientation` currently applies once to a whole project. Generosity and upstaging are
**scene-level acts** — nobody decides to be generous for four months.

Orientation moves to the scene, offered only where a co-star is actually present. Fewer, more
meaningful instances, and the favour economy (`GENEROSITY_FAVOUR`) becomes a real per-scene trade.

---

## 8. Series

Premiere and finale each get the full treatment — six scenes, labeled by episode
([12 Part 1](12-coverage-and-accessibility.md)). The engine's "everything between is a discounted
echo" model is stated plainly so the player understands why two episodes decide a season.

---

## 9. Cost and risk

| Change | Type | Risk |
|---|---|---|
| Scene descriptors | New module, content only | None |
| `director_note_for_scene` | New function over existing attributes | Low — additive |
| Note/scene divergence by Vision | **Behavioral** — adds a second risk axis. **Phase 2** | **Medium — retune** |
| Cost = distance from note | Formula change, neutral case preserved | Low |
| Plays as interface | **Client only** | None |
| Instinct → the read | New use of an existing attribute | Low |
| Takes | New mechanic | **Medium — balance-verify** |
| Transcendence → multi-factor | Formula change | Low |
| Per-scene orientation | Moves an existing choice | Low |

## 10. Why this is better

1. **The trade is finally visible**, and matching is safe only when the director is right — knowing whether
   he's right requires Instinct.
2. **Every core attribute now has a decision.** Craft = consistency, Instinct = reading the room,
   Presence = the Spotlight floor, Resilience = surviving takes.
3. **Directors are characters**, distinguishable by Vision and Command, not stat nudges.
4. **The choices are actorly**, not coordinates.
5. **The real tension is on screen** — serve the note, the scene, or yourself.
6. **Depth is preserved** for anyone who wants the dials.
7. **The engine's good math is untouched.** READ_TABLE, contrast budget, genre reweighting, and the
   overspend penalty all survive. What changes is what "match" is measured against — and who can
   see it.
