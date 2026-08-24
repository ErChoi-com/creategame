# 02 — ENGINE SURFACE LEDGER

**This is the completeness artifact.** Every public `Session` method, grouped by domain, with where
the redesigned client surfaces it. Built by walking `engine/simulation/session.py` end to end
(141 public methods) rather than from memory.

Use this as the rebuild's checklist: a method with no home is either a deliberate cut (marked) or
an omission.

> ### Scope limit — read this before trusting the coverage claim
>
> **This ledger audits the `Session` façade, not the engine.** A capability that never reaches
> `Session` at all is invisible to it, and "every method has a home" says nothing about such a
> module.
>
> At least one exists: **`director/composer.py`** — composer hiring, score genre, style fit,
> scene-tier salaries, needle-drop tokens — is fully implemented, is wired into
> `simulation/career.py`'s signature, and **no caller anywhere passes `composer=`.** It is dead to
> every player and was never a `Session` method, so this ledger's grep could not see it.
>
> That audit has now been done: **[Appendix B](B-engine-module-audit.md)**. It found seven dead
> player-facing capabilities this ledger structurally could not see.

## Legend

| Mark | Meaning |
|---|---|
| **KEEP** | Current client serves it adequately; carry the pattern forward. |
| **LIFT** | Reachable today but flat/clunky; redesigned in the named doc. |
| **FIX** | Broken, hidden, or absent in the current client. |
| **NEW** | Façade extension this redesign requires (does not exist yet). |
| **CUT** | Deliberately not surfaced; reason given. |

---

## Character creation and identity

| Method | Status | Home |
|---|---|---|
| `background_options` | LIFT | 03 — becomes formative-choice content, not a dropdown |
| `ambition_options` | LIFT | 03 |
| `start(background, ambition, actor_attrs)` | **FIX** | 03 — `actor_attrs` has **never been used by any client**; the Origin now produces it |
| `age` / `is_over` | KEEP | 07 (chrome) |
| `standing_summary` | KEEP | 07 |
| `persona_status` | KEEP | 07 — already carries `top_genres`/`top_archetypes` |

## The offer board

| Method | Status | Home |
|---|---|---|
| `offer_board(size)` | LIFT | 04 |
| `generate_more_listings(count)` | LIFT | 04 — becomes a costed "keep looking", not a free button |
| `director_info(npc_id)` | LIFT | 04 — from typed id to a tappable name |
| `actor_quarters_remaining_this_year` | **FIX** | 07 — the year's real budget, currently near-invisible |
| `accept(index)` | KEEP | 04 |
| `audition_approach_options` | LIFT | 04 |
| `audition(index, approach)` | **LIFT (core)** | 04 — the coin-flip problem; redesigned in full |
| `resolve_all_auditions` | CUT | Tooling/auto-play only; never a player-facing action |
| `negotiation_stance_options` | **LIFT (core)** | 05 |
| `negotiate_fee(index, stance)` | **LIFT (core)** | 05 |
| `request_marketing_push` | LIFT | 06 |
| `decline_board` | KEEP | 04 |
| **`audition_read(index)`** | **NEW** | 04 — banded pre-audition signals |
| **`callback_available(index)`** | **NEW** | 04 — second-look rule |
| **`negotiation_context(index)`** | **NEW** | 05 — what the studio wants, banded |

## Franchises, spin-offs, deals

| Method | Status | Home |
|---|---|---|
| `franchise_status` | KEEP | 07 |
| `pending_festival_sale_status` | KEEP | 06 |
| `merchandising_status` | KEEP | 07 |
| `holdout_available` / `holdout_posture_options` / `request_holdout` | LIFT | 05 — a negotiation, so it belongs with negotiation |
| `spinoff_options` / `launch_spinoff` | KEEP | 07 |
| `multi_picture_deal_available` | LIFT | 05 |
| `multi_picture_deal_terms` | LIFT | 05 |
| `sign_multi_picture_deal` | LIFT | 05 |
| `multi_picture_deal_status` | LIFT | 05 |
| `break_multi_picture_deal` | LIFT | 05 |
| `directing_franchise_options` | KEEP | 09 |
| `directing_reboot_options` / `pitch_reboot` | KEEP | 09 |
| `directing_spinoff_options` / `launch_directing_spinoff` | KEEP | 09 |

## The deal

| Method | Status | Home |
|---|---|---|
| `approvals_available` | **LIFT (core)** | 05 — from a toggle to a negotiated issue |
| `box_office_bonus_available(type)` | **LIFT (core)** | 05 |
| `box_office_bonus_type_options` | LIFT | 05 |
| `merchandising_available` | **LIFT (core)** | 05 |
| `choose_deal(...)` | **LIFT (core)** | 05 — the four-toggle checklist becomes multi-issue bargaining |

## The project

| Method | Status | Home |
|---|---|---|
| `script_notes_available` / `script_note_options` / `choose_script_note` | KEEP | 06 |
| `rating_preview` / `rating_cut_available` | KEEP | 06 |
| `rating_cut_options` / `choose_rating_stance` | **LIFT + engine (E2)** | 06, 14 B.2 — reframed from "choose the rating" to lobbying a decision that isn't yours |
| `available_directors` / `request_director` | LIFT | 06 |
| `studio_relations_status` / `director_relationship_status` | KEEP | 07 |
| `costar_options` / `orientation_options` / `choose_orientation` | **LIFT + engine (E6)** | [15](15-the-shoot.md) §7 — moves from project-level to per-scene |
| `prep_options` / `choose_prep` | LIFT | 06 |
| `is_series` / `episode_labels` | KEEP | 06 |
| `scene_names` / `dial_options` / `position_options` / `play_scene` | **LIFT + engine (E4, E5)** | [15](15-the-shoot.md) — plays not dials; cost is distance from the note |
| `release_options` | KEEP | 06 |
| `streaming_bid_options` / `festival_bid_options` | KEEP | 06 |
| `choose_release(...)` | KEEP | 06 |

## Awards

| Method | Status | Home |
|---|---|---|
| `awards_campaign_available` / `available_award_categories` | KEEP | 06 |
| `campaign_spend_options` | KEEP | 06 |
| `run_awards_campaign(category, spend, fraud)` | KEEP | 06 |
| `director_awards_campaign_available` / `run_director_awards_campaign` | KEEP | 09 |

## Pull systems

| Method | Status | Home |
|---|---|---|
| `trades` | LIFT | 07 — persistent nav, not a 5-year interval print |
| `rolodex_summary` | KEEP | 07 |
| `interact(npc_id, action)` | KEEP | 07 |
| `application_status` | **FIX** | 04 — fatigue is a real strategic pressure and is nearly invisible |
| `leverage_status` | KEEP | 07 |
| `money_status` | KEEP | 07 |
| `try_advance_agent_tier` | LIFT | 07 |
| `disappear` | KEEP | 07 |
| `theatre_season_available` / `theatre_season` | KEEP | 07 (added this cycle) |
| `blacklist` / `recommend` | KEEP | 07 (added this cycle) |
| `cut_lifestyle_floor` | KEEP | 07 |

## Directing

All directing methods carry forward structurally unchanged; see 09. Listed for completeness.

`directing_unlocked` · `is_directing` · `become_director` · `director_status` ·
`director_genre_options` · `director_budget_tier_options` · `start_directing_project` ·
`scrap_directing_project` · `attach_star_target_options` · `attach_star_type_options` ·
`choose_attach_star_target` · `adaptation_source_type_options` · `choose_adaptation_source_type` ·
`choose_adaptation_licensing_fraction` · `rewrite_intensity_options` · `choose_rewrite_intensity` ·
`self_finance_stance_options` · `choose_self_finance_stance` · `favour_size_options` ·
`choose_favour_size` · `director_casting_options` · `choose_director_casting_action` ·
`director_deal_available` · `director_box_office_bonus_available` ·
`push_director_deal_for_backend` · `negotiate_director_fee` · `director_shoot_style_options` ·
`choose_director_shoot_style_action` · `director_visual_style_options` ·
`director_tonal_register_options` · `director_thematic_focus_options` ·
`choose_director_visual_style_action` · `choose_director_tonal_register_action` ·
`choose_director_thematic_focus_action` · `director_script_note_options` ·
`choose_director_script_note_action` · `director_release_options` ·
`request_director_release_strategy` · `request_director_marketing_push_action` ·
`director_dev_action_options` · `quarters_remaining_this_year` · `advance_directing` ·
`platform_expansion_available` · `request_platform_expansion` · `check_for_hire_offer` ·
`accept_hire_offer` / `decline_hire_offer`

Status: **KEEP** throughout, with one **LIFT** — `negotiate_director_fee` adopts the same
multi-issue model as the actor side (05), since it already shares
`actor.offers.negotiate_fee_outcome`.

**Plus seven NEW methods** for the two capabilities that never reached `Session` at all — final cut
as a choice, and the score. See [09 §10](09-directing.md) and [Appendix B](B-engine-module-audit.md).
The bare "KEEP throughout" this section used to carry is exactly the blind spot Appendix B exists
to close.

## The calendar and the world

| Method | Status | Home |
|---|---|---|
| `end_year` | KEEP | 07 |
| `strike_choice_options` / `strike_status` / `resolve_strike` | LIFT | 07 — a genuine industry event, currently a terse prompt |
| `filmography_status` | KEEP | 10 |
| `directed_filmography_status` | KEEP | 10 |
| `obituary_summary` | LIFT | 10 |

---

## Façade extensions required

The complete list of **NEW** methods this redesign asks for. Each is a *view over existing state*
or a *client-side rule*, not new simulation math.

| Method | Returns | Why it can't be done client-side |
|---|---|---|
| `audition_read(index)` | Banded signals: fit read, competition read, what the room wants, your fatigue read | Needs `_board_utility`/`_board_difficulty`/persona internals that must not leak past `Session` |
| `callback_available(index)` | bool | Needs board attempt state |
| `negotiation_context(index)` | Studio's posture band, trust band, what they care about | Composes `studio_relations` + `STUDIOS` + standing gates |
| `deal_issue_options()` | The legal issue set for the current role, each with its gate and whether it's met | Composes the four existing `*_available()` gates into one legal-moves list |

Each ships with a test in `engine/tests/test_session.py`, per the engine's own convention.

## Engine modifications required

Authorized by [14](14-determinism-agency-and-the-shoot.md) under the no-coinflip rule and the
authority model — the **only** two reasons the engine may change. Sequenced in 14 Part D.

| # | Change | Module | Reason |
|---|---|---|---|
| E1 | `actor_influence_on_studio_decision` → 4 factors (add track record, franchise leverage) | `actor/studios.py` | No-coinflip |
| E2 | Rating-cut authority check on the `not wants_cut` branch | `actor/studios.py` | **Authority** — an actor cannot order a trim |
| E3 | `CATEGORY_FRAUD_CAUGHT_CHANCE`, `HOLDOUT_RECAST_CHANCE` → multi-factor | `awards/awards.py`, `leverage/indispensability.py` | No-coinflip |
| E4 | Scene descriptors, `director_note_for_scene()`, note-vs-scene divergence by Vision, cost = distance from note | `actor/scenes.py` (new), `actor/positions.py` | Shoot rebuild ([15](15-the-shoot.md)) |
| E5 | **Takes** — ask/grant, best-of with narrowed variance; transcendence → multi-factor + requires risk | `actor/performance.py`, `simulation/career.py` | Shoot rebuild / no-coinflip |
| E6 | Orientation moves from project to scene | `simulation/career.py` | Shoot rebuild |
| E7 | Remaining flat probabilities; `pick_studio()` gains studio memory | `actor/offers.py`, `life/*`, `actor/studios.py` | No-coinflip |
| E8 | Richer outcomes: holdout counter, conditional greenlight, negotiated trim, short final season | various | No-coinflip (A.3) |

Concrete constants and formulas for every row: **[Appendix A](A-engine-change-specs.md)**.

**E5 is the only one that adds player power** and is the only one requiring statistical balance
verification (`simulation/verify.py` against `../design/part-14`) before it ships.

New `Session` surface these imply:

| Method | For |
|---|---|
| `scene_brief(index)` | The scene description + the director's note (E4) |
| `take_available()` / `request_take()` | Asking for another take, and whether you got it (E5) |
| `scene_orientation_options(index)` | Per-scene co-star orientation (E6) |
| `final_cut_status(i)` / `take_fee_cut_for_final_cut(i)` | Final cut as a real choice ([09 §7.2](09-directing.md)) — wires B.2 |
| `score_genre_options()` / `composer_options(i)` / `hire_composer(...)` / `needle_drop_status(i)` | The score ([09 §7.3](09-directing.md)) — wires B.1 |
| `edit_outcome_detail()` | had it / contested / lost it, attributed |

### Restorations (Appendix B) — wiring, not new math

| # | Change | Module | Spec |
|---|---|---|---|
| R1 | `request_final_cut_fee_cut` becomes callable | `simulation/_director.py` | [A.7](A-engine-change-specs.md#a7--restorations-appendix-b) |
| R2 | Composer + score genre passed into `accept_and_play` | `simulation/career.py` | A.7 |
| R3 | `after_project()` / `apply_injury()` actually called | `life/state.py` | A.7 — **balance-gated** |
| R4 | `coherence` / `outcome_variance_multiplier` / `landmark_roll` wired | `simulation/career.py` | A.7 |
| R5 | `scale_fee()` as a floor; health plan / pension as reads | `world/guild.py` | A.7 |

## Deliberate cuts

| Capability | Why cut |
|---|---|
| `resolve_all_auditions` | Auto-play/tooling helper. Surfacing it would let a player bypass the audition system wholesale — the exact thing 04 exists to make interesting. |
| Raw probabilities anywhere | Pillar 2. |
| Personal-life systems (addiction arc, caretaking) | Out of scope for this pass by explicit direction. The engine machinery stays untouched and unwired; noted here so it is not mistaken for an oversight. |
