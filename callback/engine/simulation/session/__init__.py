"""The player-facing façade. Every other file in this package (career.py, full_career.py,
bands.py, and every actor/rolodex/leverage/life/world/awards module underneath them) is engine —
built to be composed, tested, and reused, not to be handed to a UI directly.

Session is the one thing a UI (simulation/cli.py, or anything else built on this engine later)
should ever import from callback.engine. Its whole surface is: plain method calls in, plain data
(strings, numbers, small dicts/tuples) out — no Role, ActorState, ReceptionResult, StandingModel,
or any other engine type ever crosses this boundary. If a screen needs to know something, Session
has a method that returns exactly that, already shaped for printing.

This is also where the built-but-previously-unreachable systems get wired into actual play:
rolodex/interactions.py (check in / show up / read their agenda / vouch), leverage/catalogue.py
(agent-tier progression, Disappear/Scarcity), and awards/awards.py (a real campaign after a
Spotlight-worthy project) were all implemented and tested earlier but never called from anywhere a
player could reach. They're reachable through this file now.

leverage/indispensability.py's holdout is wired in too, now that simulation/_franchises.py gives
it the "this is installment N of a franchise" tracking it needs — see franchise_status()/
holdout_available()/request_holdout() below, composed with genre/franchise.py's sequel-value
curve and director/skill.py's engagement bonus for a director returning to their own franchise.

The director career (director/) is fused into this same Session/FullState rather than a second
Session — a sufficiently prestigious actor can cross into directing (become_director()) and the
two tracks share one calendar (a year spent developing/shooting a directed project is a year not
spent acting) and one Standing philosophy, via simulation/_director.py. See
directing_unlocked()/become_director()/director_status()/advance_directing() below — a distinct
set of methods and a distinct CLI menu, not the acting screens repurposed.
"""
from __future__ import annotations

import random

from callback.engine.actor.offers import Role
from callback.engine.actor.rating import RATING_RELEASE_AS_SHOT
from callback.engine.director import development as director_development
from callback.engine.simulation._director import DirectedReleaseSnapshot, HireOffer
from callback.engine.simulation.career import ProjectResult
from callback.engine.simulation.full_career import FullState
# Re-exported for consumers that imported it from the former single-file session module
# (simulation/cli.py). The package is the same public name; this keeps that import working.
from callback.engine.simulation.session._base import QUARTERS_PER_YEAR, STANDING_WEIGHTS
from callback.engine.simulation.session._casting import CastingMixin
from callback.engine.simulation.session._leverage import LeverageMixin
from callback.engine.simulation.session._project import ProjectMixin
from callback.engine.simulation.session._release import ReleaseMixin
from callback.engine.simulation.session._life import LifeMixin
from callback.engine.simulation.session._directing import DirectingMixin
from callback.engine.simulation.session._year import YearMixin


class Session(
    CastingMixin,
    LeverageMixin,
    ProjectMixin,
    ReleaseMixin,
    LifeMixin,
    DirectingMixin,
    YearMixin,
):
    """One player's run, start to obituary. Owns all engine state; exposes none of it directly."""

    # ---- request your director — pull a tracked Rolodex director onto the project ----------

    DIRECTOR_REQUEST_FAVOUR_COST = 2

    def __init__(self, seed: int | None = None):
        self.rng = random.Random(seed)
        # web-design/15-the-shoot.md — the scene briefs and the director's notes are *presentation
        # of a decision*, drawn before the shoot resolves. They run on their own stream, seeded
        # from the same seed, so surfacing them never perturbs self.rng's ordering — every
        # existing by-seed regression in the suite reproduces byte for byte whether or not a
        # client ever asks for a brief.
        self._scene_rng = random.Random((seed if seed is not None else 0) ^ 0x5CE7E)
        self.state: FullState | None = None
        self.ambition: str = ""
        self.ambition_key: str = "work"
        self._start_age: int = 22
        # DirectorState carries no per-film history the way state.filmography does for acting
        # (only a running credits count) — Session keeps its own, UI-facing-only record of every
        # resolved directed film so a player can look back at their own directing career, not
        # just the count. See _apply_resolved_directed_film() and directed_filmography_status().
        self._directed_filmography: list[dict] = []
        self._role: Role | None = None
        self._board: list[Role] = []
        self._board_would_offer: list[bool | None] = []
        # Parallel to _board_would_offer/_board — the real Utility/Difficulty an "audition"
        # casting-path listing carries, held onto so audition() can roll it later (at real odds,
        # never shown as a number) instead of the roll happening silently before the card is even
        # shown, and so audition() can read them differently depending on the approach the player
        # takes into the room (see audition()'s own docstring). None for anything that never
        # needed a roll (a direct offer, or a guaranteed slot).
        self._board_utility: list[float | None] = []
        self._board_difficulty: list[float | None] = []
        # Parallel to _board — whether negotiate_fee() has already been called on this listing.
        # A guaranteed slot (multi-picture deal/spin-off/renewed series) starts already marked
        # negotiated: its fee is a locked term of an existing deal, not a fresh ask (see the
        # "renewed_series" trap's own docstring — no fresh negotiation unless you call a holdout).
        self._negotiated: list[bool] = []
        # web-design/04-casting.md — the second look. A missed audition whose read was genuinely
        # strong earns one more attempt at a real cost (a quarter); a cold pass earns nothing.
        # Parallel to _board: whether that one callback has been spent on this listing, ever.
        self._callback_used: list[bool] = []
        # leverage.catalogue.scarcity_return_bonus — (offer_quality_bonus, fee_multiplier), set by
        # offer_board() and spent immediately by _generate_listings(); (0.0, 1.0) is a no-op.
        self._scarcity_bonus: tuple[float, float] = (0.0, 1.0)
        # leverage.catalogue's agent-tier boost/fatigue — every application this year (every
        # listing actually rolled through offer_probability, not just generated) counts, win or
        # lose. Reset once a year, in offer_board().
        self._applications_this_year: int = 0
        self._approvals: frozenset[str] = frozenset()
        self._box_office_bonus_negotiated: bool = False
        self._box_office_bonus_type: str = "net_points"
        self._box_office_bonus_share: float = 0.0
        self._merch_negotiated: bool = False
        self._merch_share: float = 0.0
        self._prep_choice: str | None = None
        # web-design/17 §1.6 — whether there is a role actually being worked right now, as
        # opposed to one merely remembered. `_role` outlives its own project (choose_release()
        # deliberately keeps it for the franchise/billing reads that run after resolution), so it
        # cannot answer "is the player mid-film" on its own. A client that reloads mid-project
        # has no other way to find its way back, and without this it can accept a second role on
        # top of the first. Set by accept(), cleared the moment the project resolves.
        self._project_in_progress: bool = False
        self._scenes: list[dict[str, str]] = []
        # 15 §2 / §A.4 (E4) — the beats of this project, built once per role at accept(). Parallel
        # to _scenes: index i of one is the scene index i of the other.
        self._project_scenes: tuple = ()
        # §A.5 (E5) — takes already granted on the scene currently being played. Reset by
        # play_scene(); hard-capped by performance.TAKE_MAX_PER_SCENE.
        self._takes_this_scene: int = 0
        self._take_sigma_scale: float = 1.0
        self._took_risk_this_scene: bool = False
        # §A.4 (E6) — orientation moves from project-level to per-scene. Parallel to _scenes.
        self._scene_orientations: list[str] = []
        # …and WHO each of those scenes was played toward. Parallel to _scene_orientations, the
        # same way _project_scenes parallels _scenes. Generosity's favour is credited to a named
        # co-star (full_career's `costar_id`), so a stance with nobody attached to it earns
        # nothing — which is what happened to every per-scene choice before this existed.
        self._scene_orientation_npcs: list[str | None] = []
        self._last_result: ProjectResult | None = None
        self._script_note = None
        self._orientation_npc_id: str | None = None
        self._orientation_effect = None
        self._requested_director_npc_id: str | None = None
        self._requested_marketing_push: bool = False
        self._palette = None
        self._requested_rating_stance: str = RATING_RELEASE_AS_SHOT
        self._director_attach_target_npc_id: str | None = None
        self._director_attach_type: str = director_development.ATTACHMENT_BANKABLE
        self._director_licensing_cost_fraction: float = 0.5  # v19/v20 — "option_adaptation"'s own
        # real, player-chosen spend against adaptation_option_cost's ceiling; see choose_adaptation_
        # licensing_fraction(). 0.5 (a mid-range option) until the player actually picks.
        self._director_adaptation_source_type: str = "novel"
        self._director_rewrite_intensity: str = "polish"  # §16.8 — choose_rewrite_intensity()'s
        # own real, player-chosen ask (director.development.REWRITE_INTENSITIES); "polish" (the
        # engine's own default) until the player picks otherwise.
        self._director_self_finance_stance: str = "negotiate"  # §16.8 — choose_self_finance_
        # stance()'s own real ask (director.development.SELF_FINANCE_STANCES); "negotiate" (the
        # engine's own default) until the player picks otherwise.
        self._director_favour_size: float = 3.0  # choose_favour_size()'s own real ask on the next
        # "call_in_favour" dev action — apply_dev_action_and_advance's own favour_size param
        # already existed and worked; nothing ever threaded a player choice into it before this.
        # 3.0 (a middling ask) matches that function's own long-standing default.
        self._pending_strike: bool = False  # §10.2 — set True in end_year() the moment world.
        # strikes.advance_grievance() (already run every year, unconditionally) flips a fresh
        # strike active; cleared once resolve_strike() answers it. state.strikes itself was already
        # ticking every year with zero player-facing presence until this — see strike_status().
        self._director_quarters_this_year: int = 0
        self._actor_quarters_this_year: int = 0
        self._last_directed_release: DirectedReleaseSnapshot | None = None
        self._pending_hire_offer: HireOffer | None = None
        # This year's calendar-advance inputs, accumulated by whatever you did this year (acting
        # and/or directing — see end_year()) and applied exactly once when the year actually ends.
        self._acting_worked_this_year: bool = False
        self._pending_bonus_income: float = 0.0
        # v29 — playtesting/balance-tooling addition, not a design-doc-spec feature: a second (or
        # third...) acting role in the same year, gated on actor_quarters_remaining_this_year()
        # and bit/supporting billing only (see accept()'s own docstring note). Reset once a year,
        # in end_year().
        self._roles_accepted_this_year: int = 0
        self._role_is_extra_this_year: bool = False
        self._accepted_indices_this_year: list[int] = []
        self._billings_this_year: list[str] = []
        # A signed multi-picture deal or a launched spin-off guarantees one listing on the next
        # board — tracked by index so accept() knows to fulfill it rather than treat it as a
        # normal roll. Only one guaranteed slot per board (see _generate_listings).
        # §6.6 "Ask your agency to package" — once per year, tracked here rather than on the board
        # so that generating a fresh board mid-year (offer_board() is documented as once-a-year but
        # nothing enforces it) cannot hand out a second packaged offer in the same year. You have
        # one agency; it makes one of these calls a year.
        self._packaged_this_year: bool = False
        self._guaranteed_index: int | None = None
        self._guaranteed_source: str | None = None  # "deal" | "spinoff" | "renewed_series"
        self._pending_spinoff_franchise_id: str | None = None
        # §5.18 — a renewed season's real trap: next year's listing is guaranteed, not negotiated
        # fresh, and locked at the same Role (so the same fee) the season was originally sold at.
        self._pending_renewed_series: Role | None = None
