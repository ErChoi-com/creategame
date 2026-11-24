# APPENDIX B — ENGINE MODULE AUDIT

**The audit [02](02-engine-surface-ledger.md) could not perform.**

02 walks the `Session` façade and proves every public method has a documented home. That is a real
result, but it answers the wrong question. A capability that **never reaches `Session` at all** is
invisible to a method-level grep — and there turned out to be a lot of it.

This appendix audits the **engine itself**: every public function in every module, checked for a
call site outside its own file and outside `tests/`.

> ### Correction
>
> 02 claimed "0 uncovered" and 12 claimed "every mechanic is reachable." Both were measuring
> `Session` methods. **Neither claim covered the engine.** The findings below were dead before this
> redesign started and would have stayed dead through it.

## Method

```bash
# for each public def/class in each engine module:
#   count references outside its own file and outside tests/
#   zero  ->  candidate orphan
```

Candidates were then triaged by hand — dataclasses consumed by attribute access, helpers called
only within their own module, and tooling modules are false positives and are excluded below.

---

## Confirmed dead — player-facing capability, unreachable

### B.1 — `director/composer.py` — the whole module

Who scores your film. Fully built, zero call sites.

- 6 score genres; 4 composer tiers (indie / mainstream / superstar / legacy) with salary
  multipliers to 5×
- `style_fit()` — composer's style against the score genre, worth real audience **and** critic points
- `composer_salary_millions()` — skill-scaled fee with negotiation noise
- `needle_drop_tokens()` — licensed-music slots, gated on score genre and marketing budget

`simulation/career.py` accepts `composer=` and `score_genre=` and resolves them via
`resolve_score_effect()`. **No caller in the repository passes either.** Every film in this game has
been scored by nobody.

**Verdict: wire it.** A self-contained, characterful director decision, one parameter away.

### B.2 — `request_final_cut_fee_cut()` — buying final cut

`simulation/_director.py:732`. Its own docstring:

> *§7.7 — final cut can be earned outright by taking a real fee cut, independent of Prestige or a
> profitable streak. A one-time, explicit trade, not a standing condition.*

The `took_fee_cut_for_cut` field exists on the project. The function is never called.

This compounds the edit finding in [12 Part 4a](12-coverage-and-accessibility.md): final cut is
currently a **hidden derived boolean** computed from Prestige and schedule overage — and the
designed player route to earning it deliberately is unreachable. Together they mean the single most
consequential power a director has is something that silently happens to you.

**Verdict: wire it.** It is the fix for the edit gap, already written.

### B.3 — `life/health.py` — working costs you nothing

`life/state.py:39`:

```python
health = state.health if worked_this_year else after_idle_year(state.health)
```

**If you worked, health is unchanged.** `after_project()` is never called from anywhere.
`apply_injury()` is never called from anywhere.

So: shooting is free. A forty-year career of back-to-back tentpoles costs exactly as much health as
sitting at home — less, since idling at least runs a recovery step. Burnout debt never accrues from
work. Injuries never happen.

`HealthState` still feeds `condition()`, which feeds the performance roll — so the *machinery* is
live and load-bearing. It simply never receives the input that would make it move.

**Verdict: a real gap**, and the one with the largest balance implications on this list — it
removes a natural brake on relentless working that the design clearly intended.

### B.4 — `actor/palette.py` — Coherence and landmarks

`generate_palette()` is called and works. Everything built on top of it is dead:

| Function | What it does | Status |
|---|---|---|
| `coherence()` | How close the palette sits to its genre's canonical vector | Never called |
| `distance_to_nearest_archetype()` | Its input | Never called |
| `outcome_variance_multiplier()` | Incoherent films are more volatile | Never called |
| `landmark_probability()` / `landmark_roll()` | **An incoherent film by a skilled team becomes a landmark** | Never called |

`../design/part-05` §5.3–5.4 is named in the module docstring, and `actor/rating.py` refers to
`coherence()`/`landmark_bonus()` as though they run. They don't.

The landmark rule is the interesting part: a film that *diverges* from its genre archetype, made by
someone skilled enough, can become a landmark. That's the engine's model of how great films
actually happen — and it never fires.

**Verdict: real, and thematically the best thing on this list.**

### B.5 — `studio/slate.py` — rival releases

`marketing_spend()`, `resolve_slate_film()`, `simulate_slate()` — generating the other films a
studio puts out. Never called. Your career runs in a vacuum: nothing ever opened against you.

**Verdict: real but larger** — it implies a whole "what else came out" layer. Lower priority.

### B.6 — `awards/awards.py` — vote splitting

`apply_vote_splitting()` and `resolve_category()` are unused; `run_awards_campaign()` hand-rolls its
own win check against anonymous competitors, so two nominees from the same film can never
cannibalise each other.

**Verdict: real but needs a named-rival model first.** Deferred, not forgotten.

### B.7 — `world/guild.py` — the union side

`scale_fee()` (a floor on any negotiated fee), `has_health_plan()` (qualifying earnings), and
`pension_active()` (vesting years + age) are all unused. `add_residual_stream()` *is* used, so the
module isn't dead — but the parts modelling what a union actually does for a working actor are.

**Verdict: real, small, and thematically strong** — the scale-fee floor especially, for a career
that stalls.

---

## Dead by explicit direction — not defects

Out of scope by your instruction; listed so they are never mistaken for oversights.

| Capability | Notes |
|---|---|
| `life/addiction.py` — `enter_recovery()`, `comeback_eligible()` | The arc advances silently; the player's documented way out is uncallable. |
| `life/family.py` — `refuse_caretaking()`, `nepotism_penalty_cleared()` | `caretaking_load` is set and never read. |

## Known dormant — correctly left alone

| Item | Why it's fine |
|---|---|
| `actor/offers.py: relationship_bonus` | Dormant pending Rolodex-in-casting; already flagged in a background task. |
| Tooling: `_balance_analysis.py`, `_decision_coverage.py`, `_sweep.py` | Developer tools, correctly not player-facing. |
| `simulation/verify.py: all_checks` | Entry point, invoked by `__main__`. |

---

## Priority

Judged on player-visible value against wiring cost.

| # | Item | Value | Cost | Do it |
|---|---|---|---|---|
| 1 | **`request_final_cut_fee_cut`** (B.2) | Fixes the biggest authority hole in directing | Tiny — one `Session` method | **Yes** |
| 2 | **Composer / score** (B.1) | A whole characterful decision, already built | Small — pass two params | **Yes** |
| 3 | **`after_project` / injuries** (B.3) | Restores the intended brake on overwork | Small — one line, then rebalance | **Yes, with verify.py** |
| 4 | **Coherence / landmarks** (B.4) | The engine's model of how great films happen | Medium | **Yes** |
| 5 | Guild scale fee / health plan / pension (B.7) | Grounds the union layer | Small | Probably |
| 6 | Vote splitting (B.6) | Real awards strategy | Medium — needs named rivals | Later |
| 7 | Studio slate (B.5) | A living industry | Large | Later |

Items 1–4 are all **restorations**, not new design: the engine already specifies each, with a
design-doc section cited in its own docstring. Under [14 Part D](14-determinism-agency-and-the-shoot.md#part-d--the-engine-modification-protocol)
they need no new traceability argument — the docs already state the intent, and the code drifted.

## The process lesson

**Method coverage is not capability coverage.** A façade audit proves the UI reaches what the façade
exposes; it says nothing about what the façade never exposed.

Standing rule for this project: **before any coverage claim, audit the engine by module, not the
client by method.** This appendix is that audit, and it should be re-run whenever an engine package
changes.
