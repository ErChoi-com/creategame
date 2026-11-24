# 06 — THE PROJECT

From "you have the part" to "the world has seen it." This is the most mechanically complete part of
the current client; the work here is **pacing and attribution**, not restructuring.

## The spine

```
THE TERMS (05)  →  PREP  →  THE SHOOT  →  THE CUT  →  RELEASE  →  AFTERMATH  →  AWARDS
```

Seven beats, of which four are pushes. Within the ~15–20/year budget this is the single largest
spend, and correctly so — it is what the year is *about*.

## Prep

`prep_options()` / `choose_prep()`. Currently a bare list.

**LIFT:** each option states what it trades, and the client shows the one durable consequence the
engine actually applies — prep moves **Craft** and **Resilience** permanently
(`career.py` applies `prep_result.craft_delta` / `resilience_delta` via `with_deltas`). A choice
that permanently changes your character is currently presented as a per-project flavor pick. Say
what it is: *"Table work — you'll be better at this for the rest of your life."*

The Resilience cost of the harder options is the honest counterweight and must be equally visible.

## The Shoot

> **Superseded by [15 — The Shoot](15-the-shoot.md).**
> The shoot is rebuilt around the scene, the director's note, and takes — the things a film
> set has that the current model does not. Summary below; 15 is authoritative.

Three scenes (`scene_names()`), each with dials (`dial_options()`) and a position
(`position_options()`), plus a scene-partner orientation (`choose_orientation`). For a series, six
(`episode_labels()`).

The engine's underlying math — READ_TABLE, contrast budget, genre reweighting, overspend penalties
— is kept intact. **What the player touches is rebuilt**, because "Match it" had no referent and
reads as free and correct — its real cost (the film gets better, nobody notices you) is never shown.

- **Each scene is described**, so there is finally something to match.
- **The director gives a note first** — the baseline the contrast budget was always measured
  against, and which the player could never see.
- **The note and the scene can disagree.** A low-Vision director asks for the wrong thing, and
  matching him now costs the film. **Required, not optional** — it is what stops the payoff
  table being solved ([15 §1a](15-the-shoot.md)).
- **Instinct is how much of the scene's real demand you can read** — the decision that core
  attribute never had.
- **Plays, not dials.** ~4 concrete, scene-specific acting choices, each internally a dial bundle.
  "Work the scene" opens the dials for anyone who wants them.
- **Cost is distance from the note**, not absolute position — so doing what was asked is free,
  whatever was asked.
- **Takes** — you ask, the director decides.
- **Orientation moves to the scene**, where generosity and upstaging actually happen.

**The turn is the spike.** `_sim_policy_shared.py` documents that matching every dial maximizes
craft while producing no personal Spotlight — the "good in a film nobody noticed you in" trap. That
trade is now on screen at the moment of choosing, and transcendence requires having taken a risk.

## The Cut — rating

`rating_preview()` / `rating_cut_available()` / `choose_rating_stance()`.

> **Superseded by [14 Part B.2](14-determinism-agency-and-the-shoot.md#b2--the-rating-cut-the-flagged-case).**
> An actor cannot order a film trimmed. The engine currently lets them.

The rating is **fixed at accept()**, off the palette, and nothing in prep or the shoot moves it.
The client says so, because players reasonably assume their choices affected it.

The cut question is reframed from "choose the rating" to what it actually is — **the studio is
deciding, and you get to make a case**:

- *"They want it trimmed for PG-13. Push to keep it as shot?"* — the real, historically true
  choice: talent fighting to keep the film they made.
- *"Let it go"* — agree, spend no influence.

Whether you hold resolves against a real influence check. A director with contracted final cut
succeeds automatically; an actor mostly doesn't. **It is now a fight you can lose**, which is
better than a stat you could tune.

## Release

`release_options()` / `streaming_bid_options()` / `festival_bid_options()` / `choose_release()`.

**KEEP.** This is the best-designed screen in the current client and the redesign preserves it
wholesale, including:

- The request-vs-outcome distinction — you *ask*; the studio decides
  (`decide_release_strategy`), weighted by trust and your Standing. `studio_overruled` is already
  returned and already shown.
- Real bid pools for streaming and festival, resolved against the finished film's actual quality.
- The self-distribute / self-release options as genuine floors.

**LIFT:** when the studio overrules you, say *why* — trust band and Standing are both to hand.
"You asked for a festival run; they don't trust you with it yet" is attribution; the current
neutral phrasing is not.

## Aftermath

The results screen. Everything the engine returns from `choose_release()` — critic and audience
bands, ROI, gross vs. budget vs. marketing, the weekly gross curve, box-office bonus earned,
merchandising, franchise installment, rating outcome, marketing push honored or not.

**The attribution rule applies hardest here.** The screen must connect the result to the decisions:
prep, the shoot's contrast spending, script notes, the release ask, the marketing push. The engine
returns enough to do this honestly (`director_note_choice`, `marketing_push_honored`,
`rating_cut_forced`, `rating_studio_pressure` are all already in the payload and several are
currently dropped).

**Series get their own screen.** `_choose_release_series()` returns a genuinely different shape —
license value rather than gross, retention percentages, renewal chance and outcome. The current
client's most severe bug was feeding this dict into film-shaped screens. The rebuild treats series
as a first-class release path with its own view model, not a variant.

**Pending festival sales** resolve a year later and are already tracked
(`pending_festival_sale_status`). They surface twice: as a known-future item in the year view, and
as a real event when `end_year()` returns it.

## Awards

`awards_campaign_available()` / `available_award_categories()` / `campaign_spend_options()` /
`run_awards_campaign()`.

**KEEP,** with the strategic layer made legible:

- **Six categories with real, different ceilings** (`award_ceiling`) gated by genre and role depth.
  Show the ceiling as a read — "horror caps out lower than they'll admit" — so category choice is
  a decision rather than a guess.
- **The narrative bonus** ("the comeback," "she's due") is real and reads your actual career
  history. Name it when it fires.
- **Category fraud** — campaigning a lead as supporting — is a genuine risk/reward play with a
  real Notoriety cost when caught. Both halves stated before choosing.
- **The win bonus** moves exactly one Standing meter by a small amount. Say which and how much.

**Deliberately not built:** a full awards-season calendar. Out of scope, and the current on-the-spot
resolution against generated competitors is honest about what it is.

## Engine impact

**Mostly none** — every method in this document exists, and the work is largely presentation,
pacing, and attribution. Two exceptions, both authorized and specified in
[14](14-determinism-agency-and-the-shoot.md):

- **The shoot** is rebuilt — scene descriptors, the director's note, note-vs-scene divergence, cost-as-distance, and takes ([15](15-the-shoot.md) / E4–E6).
- **The rating cut** gains an authority check on the branch that currently has none (14 B.2 / E2).

The one purely structural client change: treating series releases as their own path rather than a
film variant — a view-model split, no engine involvement.
