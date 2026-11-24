# 06 — IS IT A SANDBOX?

Measured, not asserted. Every number below comes from running the engine headlessly across many
seeds with distinct, plausible playstyles; the harnesses are in `scratchpad/` (`playstyles.py`,
`playstyles2.py`, `standing.py`, `prestige.py`).

The pass condition is CLAUDE.md's own: **no path strictly best, no path a dead end.**

## Verdict

**Sandbox-shaped, not sandbox-behaving.** The structure is genuinely open — two careers on one
calendar, a world that resolves without you, no win condition, real alternatives to working. But
four of the systems that are supposed to differentiate playstyles do not reach the career layer,
and one line is strictly dominant. Right now the prose is carrying more weight than the simulation,
which is the reverse of "sandbox first, text RPG second".

## What genuinely works

- **The world runs without you.** Every board listing never taken is resolved in the background.
  A 68-year run accumulated **1,685** of them, each with its own ROI and critic band, and the
  obituary reads them back. This is real, and it is the strongest sandbox element in the game.
- **Theatre is a real differentiated line.** Prestige after 38 years: **0.4** baseline vs **11.2**
  with a theatre season every third year (max 24.0). It costs two quarters and the acting year, and
  the runs that took it ended at a *lower* visibility band. That is a genuine trade with a genuine
  payoff — the shape every other line should have.
- **The directing slate is real triage.** Four projects, momentum decaying on everything untouched,
  one action a quarter.
- **The obituary reports without editorialising**, as 10 requires.

## What does not

### 1. Awards are unreachable — an entire pillar that never fires

`awards_campaign_available()` gates on `spotlight >= AWARDS_SPOTLIGHT_THRESHOLD` (68.0,
`session/_base.py`). Best spotlight observed across six full careers playing the optimal line
(hold-back on the pivot, `live_it` prep, agent worked every year): **57.9**, median ≈ 46.

`awards_campaign_available()` returned True **zero times in 24 careers.**

Six categories, campaign spend, category fraud, the narrative bonus, the win-bonus meters, all of
06 §Awards and all of the AWARDS copy — built, wired, and never seen.

### 2. Prestige is unreachable by acting

Baseline prestige after 38 years and ~28 credits: **0.4 / 100**. Only theatre moves it. So "the
serious actor" — one of the game's obvious fantasies — has exactly one route, and that route is
not acting. Since `standing_band` leans on prestige, this also pins the band: careers end at
"working" or "unknown" no matter what.

### 3. Working your agent is strictly dominant

Median credits over 38 years, 10 seeds, identical otherwise:

| line | credits | hits | raves |
|---|---|---|---|
| act | 14 | 0 | 2 |
| **act + `try_advance_agent_tier()` every year** | **28** | **2–3** | **4–5** |

Twice the career. That is the "strictly best path" the project's core value forbids.

**Located precisely (v2).** The cause is `agent_application_boost`, which subtracts from a
listing's Difficulty before the offer roll:

| agent tier | mean difficulty reduction | audition odds | vs unrepresented |
|---|---|---|---|
| unrepresented | 0.0 | 16.1% | 1.00× |
| regional | 10.0 | 36.7% | 2.28× |
| boutique | 19.0 | 60.9% | 3.78× |
| major | 28.0 | 80.7% | 5.01× |
| powerhouse | **38.0** | **92.6%** | **5.75×** |

Set that against §2 above: maxing EVERY attribute from a starting spread to 92 moved audition
success 2.5% → 4.1%, about **1.6×**. So representation is roughly three and a half times more
powerful than every attribute in the game combined.

The weights say the same thing. `UTILITY_ATTR_WEIGHT = 0.15` caps what attributes can contribute
at 15 points and `UTILITY_STANDING_WEIGHT = 0.40` caps Standing at 40 — and the agent boost alone
reaches 38. Representation is on par with the whole Standing term, and it is a free ask gated only
on Standing clearing a bar.

That is also why §2's "attributes are nearly inert" reads the way it does: they are not weak in
isolation, they are competing against a 38-point swing on the same number.

Whether 38 is too high is a design call and the number traces to no target in part-14, so it is
left stated rather than changed. It is the single biggest remaining threat to "no path strictly
best".

### 4. Scene play does not reach the career layer

The same strategy crossed with three ways of acting every scene — match the note, hold back on the
pivot, play against it — over 38 years:

| scenes | credits | hits | raves | $M | standing |
|---|---|---|---|---|---|
| safe | 28 | 2 | 5 | −1.1 | working |
| bold | 28 | 3 | 4 | −1.3 | working |
| against | 29 | 3 | 4 | −1.2 | working |

It *does* move the meters — bold ends at affection 22.3 / notoriety 3.1 against safe's 16.0 / 12.1,
and playing against everything is worse across the board, exactly as designed. It just never moves
enough to change a band, so nothing downstream notices.

15 §3.1a calls the shoot "the highest-value writing surface in the game". It is now fully legible
and mechanically inert at career scale.

### 5. Everyone dies broke

Net worth at 60, every acting line: **−1.1M to −2.4M**. The lifestyle floor ratchets up with income
and never comes down; income never catches it. `cut_lifestyle_floor()` exists and part-11 calls it
"the correct move almost nobody makes in time" — but if *nobody* can stay solvent, it is not a
missed move, it is the only move.

### 6. Relationships never survive a career

`obituary_summary()["kept"]` was **0 in every run measured**, so the obituary always reads "Nobody
from the work is still in your life." 07 calls the Rolodex "a relationship game"; nothing persists.

### 7. The project is a corridor, not an activity

Accepting a role enters a ~12-screen linear sequence (prep → notes → chair → marketing → three
scenes → cut → release → aftermath → awards → franchise) that cannot be left. The client had to
grow an explicit resume path because the chain assumes you never step out, and the board is locked
while a film is open.

A sandbox wants a film to be *a thing you are doing*. This is a mode you enter.

## Also found

- **The season's two-pass shoot is not implemented client-side.** §5.18 wants a season played as
  premiere + finale (two passes through `scene_names()`); the client plays three scenes and
  releases, so `_choose_release_series()` pads the finale with neutral positions every time. A
  whole project type is running at half its design.
- **`play_scene()` accepts a partial scene and dies later.** `resolve_scene_positions()` indexes
  `choices[d]` directly while treating the note with `.get(d, WITH)`, so a missing dial is a
  `KeyError` at `choose_release()` rather than a defaulted position at the call that was wrong.

## The one-line summary

The sandbox exists in the structure and in the world simulation. It does not yet exist in the
*consequences*: four systems that should make playstyles diverge are either unreachable (awards,
prestige-by-acting), dominant (the agent), or inert at the scale that matters (the shoot).

## F9 — staleness penalized variety (fixed)

Surfaced by a full 54-film playthrough (seed 7, conservatory, `live_it` prep every film). Two
numbers in the same status dict contradicted each other: `consecutive_same_lane: 35` alongside
`legibility_band: 'mid'`. An actor 35 years deep in one lane cannot have a mid Legibility.

`Persona.update()` incremented the counter whenever billing weight was >= 0.55 and never compared
the project's genre/archetype to the previous one — it counted consecutive *credits*, not
consecutive *same-lane* credits. Since it drives `staleness_penalty()`, every varied career was
paying the full −12 FilmCriticScore penalty (part-04 §4.2) for repetition it never committed.

Same seed, same choices, after the fix: `consecutive_same_lane: 1`, and the career's top genre
and archetype both changed (war/comic_relief → superhero/authority) — the penalty had been
distorting reception hard enough to reshape which lane the industry read her as.

## F10 — attribute growth: decay shipped, growth didn't (open, needs a number)

Part-04 §4.1 gives every attribute a "How it grows" column. Only Craft and Resilience move
(`prep_result.craft_delta` / `resilience_delta`, career.py:649). The decay column is fully
implemented.

Measured over 54 films, ages 22→90:

| attribute | §4.1 growth source | start | end | implemented |
|---|---|---|---|---|
| craft | coaching, theatre, repetition | 62.0 | 100.0 | yes |
| resilience | therapy, time off, choices under pressure | 50.0 | 8.0 | yes |
| instinct | "barely trainable (+1/yr max)" | 45.0 | 45.0 | **no** |
| presence | "screen work, on-camera hours" | 35.0 | 17.5 | **no** — decay only |
| physicality | "training, stunt work" | 50.0 | 0.0 | **no** — decay only |

Instinct is the only one the doc supplies a magnitude for (+1/yr max); it also gates
`instinct_read_level`, which part-05 says should make "the game literally become clearer to play"
as it grows — currently it never can. Presence and Physicality have named sources but no rate, and
Physicality's source ("training, stunt work") is a player action that does not exist yet.

Blocked on: the growth rate for Presence per screen credit, and whether Physicality gets a training
action at all. Not inventing either.
