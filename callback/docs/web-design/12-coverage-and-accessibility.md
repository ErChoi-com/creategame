# 12 — COVERAGE AND ACCESSIBILITY

**The standing guarantee: every mechanic the engine models is reachable, noticeable, and used.**

02 proves every `Session` *method* has a home. This document proves every *mechanic* has a **path a
player can actually walk** — which is a stricter test, and the one the previous client failed.

## The four failure modes

A mechanic can be "implemented" and still be inaccessible. All four of these happened in the old
client:

| Failure | Meaning | Example from the old client |
|---|---|---|
| **Unreachable** | No control anywhere invokes it. | `theatre_season`, `blacklist`, `recommend` — built, never wired. |
| **Broken on arrival** | Reachable, but the path errors or renders wrong. | **Series releases** — the payload was fed into film-shaped screens. |
| **Invisible** | Reachable but nothing tells the player it exists. | Application fatigue; the scarcity payoff; `quarters_required`. |
| **Inert** | Reachable and visible, but does nothing. | `disappear()` banked Scarcity that never paid out. |

Every mechanic below is classified against these, and anything that fails gets a named remedy.

---

## Part 1 — Series: the named regression

Series is called out because it is the one the old client got most wrong, and because it is a
**parallel project path**, not a variant of a film.

### What the engine actually does

- `SERIES_CHANCE = 0.12` — roughly 12% of generated listings are series. On a 20–30 listing board
  that is **~2–4 series offers every single year.** Series was never rare; it was *unmarked*.
- A series carries `n_episodes` and `series_renewable`, both already in `_listing_extra_fields()`.
- `quarters_for_role()` prices a season by episode count — a long season can eat most of a year.
- The shoot is **six scenes, not three** (`episode_labels()` → premiere + finale).
- Release is a **completely different resolution**: `_choose_release_series()`. No release-strategy
  question, no box-office bonus (neither exists for a season), no weekly gross. Instead: license
  value, retention percentages, renewal chance, renewal outcome.
- A renewed series **locks next year's board slot at the identical Role** — same fee, same terms,
  no renegotiation. That is `../design/part-09` §9.6's trap, and the only way out is a holdout.

### Why it broke

The client had one release view model with optional fields. A series payload has
`license_value_millions` where a film has `gross_millions`, and lacks `weekly_gross`,
`release_label`, and the box-office bonus fields entirely. Everything rendered blank or crashed.

### The remedy — series is a first-class path

1. **Separate Zod schemas and view models.** `FilmRelease` and `SeriesRelease` are distinct types,
   never one with optionals (08 §2). A series payload cannot reach a film screen; it fails at the
   boundary with the mismatch named.
2. **Marked on the board.** A series listing shows its type, episode count, and whether it's
   renewable — as prominent as genre and billing, because the commitment is different in kind.
3. **The shoot knows.** Six scenes across two labeled episodes (premiere, finale), with the client
   naming which episode you're playing. The engine already discounts everything in between as an
   echo; say so, so the player understands why two episodes decide a season.
4. **Its own aftermath screen.** Retention curve, license value, and — the emotional beat — the
   renewal roll.
5. **The renewal trap is stated before you sign.** If `series_renewable` is true, the board says
   so, and says what it means: a hit locks you in at today's price. That is the whole point of the
   mechanic and the player must be able to see it coming.
6. **A renewed slot is flagged on next year's board** as guaranteed and locked, with the holdout
   offered as the only lever.

### Verification requirement

A slice-4 exit criterion: **play a series start to finish** — accept, six scenes, resolve, renewal
roll, and (if renewed) the locked listing next year. Not a code review; an actual playthrough.

---

## Part 2 — Reach classes

Every mechanic falls into one of five, and each class has a different client obligation.

| Class | Definition | Client obligation |
|---|---|---|
| **A — Always** | Available every year, unconditionally. | Present in persistent navigation. |
| **B — Choice** | Available whenever the player sets up the precondition. | Show the precondition. |
| **C — Threshold** | Gated on a stat crossing a line. | **Show it locked, with the bar named.** |
| **D — Offered** | The world offers it at real odds. | Make it unmissable when it appears. |
| **E — Compound** | Requires several independent conditions at once. | Show progress toward it; never let it be a surprise the player couldn't have pursued. |

**Class C is where the old client failed hardest** — Standing gates were invisible walls. Showing
them locked converts them into goals, which is most of what makes a career sim feel like
progression.

---

## Part 3 — The coverage matrix

### The season spine

| Mechanic | Class | Path | Status |
|---|---|---|---|
| Offer board | A | Every year | ✅ |
| Keep looking / more listings | A | Board, **now showing its fatigue cost** | Fixed (was Invisible) |
| Audition + approaches | B | Any audition-path listing | Redesigned (04) |
| The Read | A | Any listing, before committing | **New** (04) |
| Callback | D | Offered after a near miss | **New** (04) |
| Fee negotiation | B | Any non-guaranteed offer | Redesigned (05) |
| Deal issues (approvals / bonus / merch) | C | Standing gates, **shown locked with the bar** | Redesigned (05) |
| Script notes | B | Requires script approval from the deal | ✅ |
| Request a director | B | Requires 2 favours with a tracked director | ✅ |
| Co-star orientation | A | Every project | ✅ |
| Prep | A | Every project | ✅ |
| The shoot (3 scenes) | A | Every film | ✅ |
| **The shoot (6 scenes)** | A | **Every series** | **Fixed** |
| Contrast budget / overspend | A | The shoot — **now shown as escalating read** | Fixed (was Invisible) |
| Rating preview + cut | D | Cut offered only near a boundary | ✅ |
| Release strategy request | A | Every film | ✅ |
| Streaming bids | D | When the studio decides streaming | ✅ |
| Festival bids | D | When festival, and the submission sells | ✅ |
| Studio overrule | D | Trust + Standing decide | Attribution added (06) |
| **Series release** | A | **Every series — own path** | **Fixed** |
| Marketing push | A | Any project | ✅ |
| Awards campaign | C | Film scores ≥ 68 critic | ✅ |
| Category choice + ceilings | B | Within a campaign | Ceiling read added (06) |
| Category fraud | B | Supporting campaign, lead-billed role | ✅ |
| Pending festival sale | D | Resolves a year later | ✅ |

### Franchises and leverage

| Mechanic | Class | Path | Status |
|---|---|---|---|
| Franchise installments | D | Sequel listings appear on the board | ✅ |
| Holdout | C | Indispensability ≥ 30 | ✅ |
| Spin-off | C | Indispensability ≥ 55 | ✅ |
| Multi-picture deal | C | Standing ≥ 40, right after accepting | Shown locked (05) |
| Break a deal | B | While a deal is live | Cost stated up front (05) |
| **Merchandising** | **E** | Animated **+** franchise **+** Standing | See below |
| Agent tier advance | C | Standing gate per tier | ✅ |
| Application fatigue | A | Accrues from scanning — **now banded on the board** | Fixed (was Invisible) |
| Go quiet (Scarcity) | A | Leverage tab | Fixed (was Inert) |
| **Scarcity payoff** | A | **Next board after returning** | **Fixed** |
| Season of theatre | A | Leverage tab, 2 quarters | Fixed (was Unreachable) |
| Blacklist / recommend | A | Rolodex, any NPC | Fixed (was Unreachable) |
| Rolodex interactions ×4 | A | Rolodex, 1 quarter each | ✅ |
| Favours | B | Earned by generosity, spent on directors/attachments | ✅ |
| Lifestyle floor cut | A | Business tab | ✅ |
| Studio / director trust | A | Business tab, and inline at negotiation | ✅ |

### The world

| Mechanic | Class | Path | Status |
|---|---|---|---|
| Genre demand cycle | A | Board demand bands | ✅ |
| Strikes | D | Grievance accumulates, then fires | Full screen (07) |
| Trades digest | A | Persistent tab | Fixed (was every 5 years) |
| Guild residuals | A | Automatic, surfaced in money | ✅ |
| Declined roles resolving | A | Every year you pass | ✅ |
| Aging / attribute decay | A | Automatic; surfaced at the Reckoning | ✅ |

### Directing

| Mechanic | Class | Path | Status |
|---|---|---|---|
| Become a director | A | **Always available, no gate** | Made visible (09) |
| Slate (up to MAX_PROJECTS) | A | Directing tab | ✅ |
| 10 dev actions | A | One per quarter, per project | ✅ |
| Action modifiers (rewrite/adaptation/self-finance/favour/attach) | B | Set before the action | Surfaced as real choices (09) |
| Greenlight roll / bankability | D | On taking it to market | ✅ |
| Casting choices (incl. self-cast ×4) | A | Per project | ✅ |
| Shoot style | A | Per project | ✅ |
| Signature registers ×3 | A | Per project | ✅ |
| Register break | B | Choosing against your signature | Shown live (09) |
| Director fee negotiation | B | Studio-financed projects | Unified with 05 |
| Fee-for-backend push | C | Standing gate | Unified with 05 |
| Self-financing | B | At pitch, or via dev action | Cliff stated (09) |
| Franchise buyout | E | Self-finance a studio-owned franchise + afford it + they agree | Stated in full (09) |
| Director-for-hire | D | Rare roll, once a year | Pushed notification (09) |
| Platform expansion | D | Limited/festival film that over-performs | ✅ |
| Director awards | C | Critic score gate | ✅ |
| Reboots / spin-offs / installments | C | Dormancy and indispensability gates | ✅ |
| Late style | D | Emerges with credits | ✅ |

### Endgame

| Mechanic | Class | Path | Status |
|---|---|---|---|
| Filmography (acted + directed) | A | Persistent tab | ✅ |
| Obituary | A | End of run | Expanded (10) |
| Declined-role reckoning | A | Obituary | ✅ |
| Best hidden performance | A | Obituary | ✅ |
| Collaborators | A | Obituary | ✅ |

---

## Part 4 — Class E: the compound-rare cases

Two mechanics require several independent conditions to line up. Both are real, both are tested,
and both are effectively invisible to a player who doesn't already know they exist.

**The rule for Class E: the client must make the conjunction visible, so the player can pursue it
deliberately instead of stumbling into it.**

### Merchandising

Needs an **animated** (`ANIMATION_CHANCE = 0.10`) **franchise** role **and** Standing above the
merch threshold. Three independent conditions; a player could easily run forty years and never see
the option.

**Remedy:**
- Animated listings are marked on the board as clearly as series.
- Franchise installments are already marked; the client notes when a listing is **both**.
- When a listing satisfies animation + franchise, the deal screen shows merchandising — locked if
  Standing isn't there, **with the bar named**, so the player learns the mechanic exists at the
  moment it's nearly reachable.
- The Business tab explains what merchandising is worth (a royalty stream outliving the film) so
  the goal is legible before it's achievable.

### Box-office bonus type — a live bug, found by audit

`box_office_bonus_type_options()` is **never called by the current web app.** Instead
`app.js` auto-selects:

```js
bonusType: netOk ? "net_points" : (grossOk ? "first_dollar_gross" : null)
```

A player who qualifies for **both** is silently given net points — payment only after the studio
recoups — and never sees first-dollar gross, the rarer, stronger deal their Standing actually
earned. The CLI prompts properly (`_negotiate_bonus_type`); the web app drifted.

The director path has the same shape inverted (`grossOk ? "first_dollar_gross" : "net_points"`) —
auto-picking the better one. Both are auto-picks; neither is a choice.

**Class B, currently Invisible.** In the rebuild it is a real negotiation issue on the deal table
([05](05-negotiation.md)), with both shapes shown and the trade stated: guaranteed-after-recoup
versus paid-from-dollar-one.

### Franchise buyout

Needs a studio-owned franchise, a self-financed pitch against it, enough net worth, **and** a
protectiveness-scaled roll the studio may simply refuse.

**Remedy:** the directing franchise list shows `owned_by_studio`, the buyout cost, and states
plainly that a refusal costs nothing but the attempt — so it reads as a repeatable long-shot play
rather than a hidden wall.

---

## Part 4a — Whole modules that never reach the player

The four failure modes in Part 1 all assume a capability at least *reaches* `Session`. A module
that never gets there is invisible to a façade audit — worse than Unreachable, because nothing in
the ledger will ever flag it.

### `director/composer.py` — entirely dead

Fully implemented and completely unreachable:

- 6 score genres, 4 composer scene tiers (indie / mainstream / superstar / legacy) with real salary
  multipliers up to 5×
- `style_fit()` — composer style against score genre, worth real audience and critic points
- `composer_salary_millions()` — skill-scaled fee with negotiation noise
- `needle_drop_tokens()` — licensed-music slots, gated on score genre and marketing budget

`simulation/career.py` accepts `composer=` and `score_genre=` and resolves them
(`resolve_score_effect`). **No caller in the repository passes either.** Every film ever made in
this game has been scored by nobody.

This is a genuine, self-contained director decision — who scores your film, and what kind of score
— sitting one wiring change away from working. It belongs in [09](09-directing.md) as a real beat.

### The edit — computed, never played

`director/edit.py` models final cut properly: `has_final_cut`, a `contested` state when a
high-Prestige director without contractual cut fights for it, and `resolve_edit()` blending the
director's steer against the studio's.

But `_director.py` computes `has_cut` and `contested` **internally**, from Prestige and schedule
overage. The player never chooses, never fights, never even learns it happened.

Final cut is the single most consequential thing a director has, and it is currently a hidden
derived boolean. Per [14 B.1](14-determinism-agency-and-the-shoot.md#b1--the-authority-model) it is
a **Decides** cell for the director — it should be a screen.

### The lesson

**Method coverage is not capability coverage.** Before the rebuild closes, one pass per engine
module asking "can a player reach this at all," independent of the `Session` surface.

## Part 5 — Finding what you're looking for

Class D mechanics arrive on the board at real odds. The player's only tool is **keep looking** —
which is correct design (you can't summon a role) but currently blind.

**The remedy is a board that can be read, not filtered into submission:**

- **Sort and group** by what matters: fee, quarters cost, in-lane vs. type-break, project type.
- **Type markers** — series, animation, franchise, hybrid genre — visible at a glance.
- **A standing summary of the board**: "28 listings — 3 series, 2 animated, 1 franchise sequel."
  One line, and the player can find the series they never noticed existed.
- **Keep looking states its cost** in fatigue band, so scanning for a rare type is a real trade
  rather than a free grind.

This is pure client work over a board the engine already generated — no new odds, no new roles, no
engine change. It converts "series exists but I never saw one" into "there are three; here they
are."

---

## Part 6 — The verification protocol

Coverage is verified by **playing**, not by reading code. Each slice ships with a checklist of
mechanics that must be exercised in a real run before the slice is done.

| Slice | Must be played, not reviewed |
|---|---|
| 1 | Origin → board → accept a film |
| 2 | All three audition approaches; a callback; each of the four outcomes |
| 3 | Each deal issue taken and refused; a push that loses the offer |
| 4 | **A full series: accept → six scenes → series aftermath → renewal roll**; a film for contrast; a festival and a streaming release |
| 5 | A full year loop; a strike; going quiet and returning to the scarcity payoff; a season of theatre |
| 6 | An awards campaign incl. category fraud; a directing project start → greenlight → wrap; a director-for-hire offer |
| 7 | A full run to the obituary with a non-empty declined list |

**Seeded runs are the tool.** `Session(seed=N)` is deterministic, so once a seed is found that
produces a rare event, it becomes a permanent regression fixture. Class D and E mechanics get
recorded seeds so they never again depend on luck to test.

---

## Part 7 — The standing rule

> **A mechanic that cannot be found is not implemented.**

Any mechanic added to the engine after this document is written must be added to the matrix above
with its reach class and its path, or it does not ship. This document is the contract that keeps
"the engine supports it" from ever again meaning "and nobody will ever see it."
