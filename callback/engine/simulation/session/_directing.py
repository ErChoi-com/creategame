"""design/part-07-the-director.md — the second career, sharing one calendar with the acting track.

A mixin of the Session façade (see session/__init__.py). Same contract as the whole
façade: plain method calls in, plain data out — no engine dataclass crosses it.
"""
from __future__ import annotations

from dataclasses import replace
import random
from types import SimpleNamespace

from callback.engine.actor.offers import negotiate_fee_outcome
from callback.engine.actor.persona import GENRES
from callback.engine.actor.rating import rating_band
from callback.engine.actor.release import RELEASE_STRATEGIES
from callback.engine.actor.standing import standing_score
from callback.engine.actor.studios import STUDIOS
from callback.engine.core.script_notes import DIRECTOR_SCRIPT_NOTE_OPTIONS
from callback.engine.core.util import clamp
from callback.engine.director import (
    casting as director_casting,
    development as director_development,
    shoot_style as director_shoot_style,
    skill,
)
from callback.engine.director.attributes import DirectorAttributes
from callback.engine.director.composer import (
    COMPOSER_SCENES,
    Composer,
    SCORE_GENRES,
    composer_salary_millions,
    needle_drop_tokens,
    resolve_score_effect,
    style_fit,
)
from callback.engine.director.development import (
    DEV_ACTIONS,
    attach_star_favour_cost,
    momentum_band as director_momentum_band,
)
from callback.engine.director.edit import (
    FINAL_CUT_CONSECUTIVE_PROFITABLE,
    FINAL_CUT_PRESTIGE_THRESHOLD,
    has_final_cut,
)
from callback.engine.leverage.approvals import DIRECTOR_FEE_SHARE_STUDIO_RANGE
from callback.engine.simulation._director import (
    DirectedReleaseSnapshot,
    MAX_PROJECTS,
    PLAYER_DIRECTOR_ID,
    THEMATIC_FOCI,
    TONAL_REGISTERS,
    VISUAL_STYLES,
    apply_dev_action_and_advance,
    can_start_new_project,
    choose_director_casting,
    choose_director_script_note,
    choose_director_shoot_style,
    choose_director_thematic_focus,
    choose_director_tonal_register,
    choose_director_visual_style,
    director_box_office_bonus_available as director_can_negotiate_box_office_bonus,
    director_deal_available as director_deal_still_open,
    franchise_pitch_in_flight,
    is_register_break,
    new_director_state,
    push_director_deal_for_backend as negotiate_director_backend_deal,
    request_director_marketing_push,
    request_director_release,
    request_final_cut_fee_cut,
    scrap_project,
    start_development,
)
from callback.engine.simulation._franchises import (
    franchise_buyout_cost,
    franchise_buyout_refusal_probability,
    studio_protectiveness,
    update_franchise_after_project,
)
from callback.engine.simulation._relationships import (
    NEGOTIATION_ACCEPT_TRUST_BONUS,
    TRUST_DEFAULT,
    bump_trust,
    trust_of,
    update_relationship,
)
from callback.engine.simulation._release_labels import RELEASE_LABELS
from callback.engine.simulation.bands import (
    audience_band,
    critic_band,
    performance_band,
    roi_band,
    standing_band,
)
from callback.engine.studio.slate import TIER_BUDGETS, sample_tier_budget_millions
from callback.engine.world.genre_cycle import accumulate_heat, genre_demand as world_genre_demand
from callback.engine.world.guild import add_residual_stream

from callback.engine.simulation.session._base import (
    COMPOSER_CANDIDATES,
    COMPOSER_SKILL_CENTRE,
    QUARTERS_PER_YEAR,
    STANDING_WEIGHTS,
    _composer_name,
    _with_attr_overrides,
)
class DirectingMixin:
    """design/part-07-the-director.md — the second career, sharing one calendar with the acting track."""

    # ---- directing — a second career fused into this same Session/FullState ------------------
    def directing_unlocked(self) -> bool:
        """Directing is reachable at any point — no Prestige/credits gate. Whether you actually
        get films made and how good they are comes entirely from your own DirectorAttributes
        (vision/command/craft/taste/efficiency, director/attributes.py) once you're in the chair,
        an independent stat block that never reads your acting Standing at all — there's no
        acting-side threshold to walk through first, only the director-side numbers you actually
        earn by directing. Kept as a method (not just always-True inline) so a future real gate —
        e.g. requiring a favour, or a one-time cost — has one call site to change."""
        return True

    def is_directing(self) -> bool:
        return self.state.director is not None

    def become_director(self, director_attrs: dict[str, float] | None = None) -> str:
        """`director_attrs` is an optional playtesting/balance-tooling override — a dict of
        `DirectorAttributes` field names (vision/command/craft/taste/efficiency) — layered onto
        `DirectorAttributes()`'s own defaults. `None` (the default) is exactly today's behavior."""
        if self.state.director is not None:
            return "You're already directing."
        attrs = _with_attr_overrides(DirectorAttributes(), director_attrs)
        self.state = replace(self.state, director=new_director_state(attrs=attrs))
        return "You step behind the camera for the first time."

    def director_status(self) -> dict:
        """§7.4 v16 — every project is reported the same way, indexed by its position in the slate;
        there's no privileged "active" one. "quarters_this_year"/"quarters_per_year" tell a caller
        how much of this year's real attention is still available to spend."""
        d = self.state.director
        return {
            "credits": d.credits,
            "standing": standing_band(d.standing.weighted_score(STANDING_WEIGHTS)),
            "max_projects": MAX_PROJECTS,
            "can_start_new_project": can_start_new_project(d),
            "quarters_this_year": self._director_quarters_this_year,
            "quarters_per_year": QUARTERS_PER_YEAR,
            "trailing_roi": round(d.trailing_roi, 2),  # director.development.bankability_multiplier's
            # own input — a recency-weighted read of recent films' real ROI, not a lifetime average
            "consecutive_release_years": d.consecutive_release_years,  # director.development.
            # director_release_cadence_penalty's own input — how oversaturated the release
            # schedule already is walking into the NEXT film, same transparency trailing_roi gets.
            "next_release_cadence_penalty": round(
                director_development.director_release_cadence_penalty(d.consecutive_release_years + 1), 1,
            ),
            # §7.8 v34 — Signature/Legibility: "same engine as the actor's Persona, different
            # vectors," and the inverted stakes that make it worth watching (critics reward it,
            # studios narrow around it, festivals open up for it).
            "signature_legibility": round(d.signature.legibility(), 1),
            "signature_legibility_band": d.signature.legibility_band(),
            "signature_top_visual_style": d.signature.top_visual(),
            "signature_top_tonal_register": d.signature.top_tonal(),
            "signature_top_thematic_focus": d.signature.top_thematic(),
            "late_style": d.late_style,
            "projects": [
                {
                    "index": i, "genre": s.genre, "secondary_genre": s.secondary_genre,
                    "budget_ask": round(s.project.budget_ask, 2),
                    "franchise_id": s.project.franchise_id, "installment_number": s.project.installment_number,
                    "is_animation": s.project.is_animation,
                    "momentum_band": director_momentum_band(s.project.momentum),
                    # v21 — perceived_script_quality (director/attributes.py) existed but was never
                    # wired to anything; the player previously had zero read, true or perceived, on
                    # their own project's script quality. Banded through the same critic_band()
                    # scale everything else already uses — no new band table.
                    "script_quality_read": critic_band(s.perceived_script_quality),
                    "quarters_in_dev": s.project.quarters_in_dev,
                    "self_financed": s.project.self_financed,
                    "frozen": s.project.frozen,
                    # v12 — a real, visible production state: not developing anymore, and not
                    # resolved yet either. quarters_remaining_in_shoot counts down at end_year(),
                    # on its own real calendar, regardless of what other project gets this year's
                    # dev-action attention.
                    "shooting": s.project.quarters_remaining_in_shoot is not None,
                    "quarters_remaining_in_shoot": s.project.quarters_remaining_in_shoot,
                    # None for a self-financed or guaranteed (hire) project — neither ever rolls
                    # against a studio's own greenlight_probability, so bankability never applies.
                    "bankability": (
                        None if (s.project.self_financed or s.project.guaranteed_greenlight)
                        else round(director_development.bankability_multiplier(d.trailing_roi, s.project.budget_ask), 2)
                    ),
                    "attachments": [
                        {"id": a.attachment_id, "type": a.attachment_type, "quarters_attached": a.quarters_attached}
                        for a in s.project.attachments
                    ],
                    # §7.4 v25 — never a silently moving number: the same fee/backend terms
                    # push_director_deal_for_backend() can trade against, visible before and after.
                    "fee_share_pct": (
                        None if s.project.self_financed or s.project.negotiated_fee_share is None
                        else round(s.project.negotiated_fee_share * 100, 1)
                    ),
                    "box_office_bonus_type": s.project.box_office_bonus_type,
                    "box_office_bonus_share_pct": (
                        round(s.project.box_office_bonus_share * 100, 2) if s.project.box_office_bonus_type else None
                    ),
                    "visual_style": s.pending_visual_style,
                    "tonal_register": s.pending_tonal_register,
                    "thematic_focus": s.pending_thematic_focus,
                    # Whether the CURRENT pending register choices genuinely fight Signature —
                    # live, before greenlight/resolution, so the player can see the gamble before
                    # committing to it, not just read it off the finished film afterward.
                    "is_register_break": is_register_break(
                        d.signature, s.pending_visual_style, s.pending_tonal_register, s.pending_thematic_focus,
                    ),
                }
                for i, s in enumerate(d.projects)
            ],
        }

    @staticmethod
    def director_genre_options() -> list[tuple[str, str]]:
        return [(g, g.title()) for g in GENRES]

    @staticmethod
    def director_budget_tier_options() -> list[tuple[str, str]]:
        # §7.4 v22 — a tier is a real range now, not a fixed number; "~$XM" is the honest label.
        return [(tier, f"{tier.title()} — ~${budget:.0f}M") for tier, budget in TIER_BUDGETS.items()]

    def start_directing_project(
        self, genre: str, budget_tier: str, self_financed: bool = False,
        franchise_id: str | None = None, new_franchise: bool = False,
        cast_decision: str | None = None, is_animation: bool = False, secondary_genre: str | None = None,
    ) -> bool:
        """§7.4 v16 — returns False (a no-op) when the slate is already at MAX_PROJECTS; never
        gated behind Standing. Always appends — a new pitch never displaces anything in progress.

        §7.4 v22 — the chosen tier sets a real range to land in (sample_tier_budget_millions), the
        same log-normal-around-a-median shape the acting side's own budgets already use, not a
        single flat number every time.

        self_financed: a genuinely independent project — no studio ever attached, never a mid-
        development buyout. Real, matching trade: it routes through the exact same self_financed
        branch a buyout already does, so the very next action taken resolves the film outright —
        no runway left to attach anyone or rewrite the script first — and the whole budget comes
        out of your own net worth the moment it's made (see advance_directing()'s own deduction),
        whether or not you can actually afford it. Not a gate, a real financial cliff you choose to
        walk off — the same one an acquired project already walks off, just from day one instead.

        franchise_id: v27 — pitch the next installment of an existing franchise from directing_
        franchise_options() instead of an original property; genre is overridden to the
        franchise's own (matching how a sequel role's genre already works on the actor side).
        new_franchise: start a brand-new property instead — not registered in the shared pool
        until this first installment actually resolves (same shape update_franchise_after_project
        already uses for a fresh actor-side franchise).

        cast_decision: v28 — compartmentalized from the sequel/reboot/spinoff pitching above; only
        meaningful alongside franchise_id (an actual sequel). "recast" or "write_out" reuses the
        SAME two real outcomes a lost actor holdout already resolves through — director-initiated
        this time, not triggered by an actor's own leverage failure. Any other value (the default,
        None) keeps the returning cast, no penalty, no roll.

        is_animation: v32 — the director track's own version of Session.start()'s actor_attrs-
        adjacent Role.is_animation. Set once here, never re-rolled — see director/development.py's
        DevProject.is_animation for what it actually changes (production schedule, rating, and
        reception all read it at resolution).

        secondary_genre: design/part-09 §9.2 — the director-track mirror of an actor listing's own
        secondary_genre (offer_board()'s "sci-fi horror" hybrid tag). Any value from director_
        genre_options() other than the primary genre; equal to genre, or not a real genre key, is
        silently dropped rather than raising, matching this method's own "never gated, never a
        hard error on a bad pick" convention.

        franchise_id, two more real gates, both playtesting findings (§9's own franchise design
        never anticipated either): a franchise can have at most one un-resolved pitch in the slate
        at a time (franchise_pitch_in_flight) — otherwise FranchiseEntry.installments_starred only
        advances at resolution while installment_number is locked in at pitch time, so more than
        one in-flight pitch of the same franchise silently collides on the same installment number.
        And self_financed=True against a franchise a studio actually built (FranchiseEntry.
        owned_by_studio) now costs a real buyout — simulation._franchises.franchise_buyout_cost,
        priced off the property's own real trailing earnings and how protective the studio is of
        it, not a flat personnel-recast number — deducted from net worth and flipping
        owned_by_studio False (permanently — see that field's own docstring) the moment it's paid.
        Affording the price isn't the whole story either: simulation._
        franchises.franchise_buyout_refusal_probability rolls a real, protectiveness-scaled chance
        the studio just says no regardless — capped well short of certain, so even their biggest
        hit can eventually be pried loose, just not reliably. Returns False, a no-op exactly like
        the existing MAX_PROJECTS gate, whenever any of these checks fails: slate full, franchise
        already in flight, buyout unaffordable, or the studio refuses."""
        if not can_start_new_project(self.state.director):
            return False
        if franchise_id and franchise_pitch_in_flight(self.state.director, franchise_id):
            return False
        if secondary_genre is not None and (secondary_genre == genre or secondary_genre not in GENRES):
            secondary_genre = None
        budget = sample_tier_budget_millions(budget_tier if budget_tier in TIER_BUDGETS else "low", self.rng)
        franchise = self.state.franchises.get(franchise_id) if franchise_id else None
        if self_financed and franchise is not None and franchise.owned_by_studio:
            # v34 — priced off the property's own real trailing earnings (franchise_buyout_cost),
            # not leverage.indispensability.recast_cost — that formula's own $55M hard ceiling
            # (0.55 × Indispensability, which never exceeds 100) priced a real box-office hit the
            # same as a brand-new franchise; see franchise_buyout_cost's own module-level note.
            buyout = franchise_buyout_cost(franchise.trailing_gross, studio_protectiveness(franchise))
            if self.state.life.money.net_worth < buyout:
                return False
            # v33 — money alone was never the whole story: a studio that's built a real hit doesn't
            # sell it just because the asking price is met. A real, protectiveness-scaled chance
            # they simply say no — capped well short of certain (franchise_buyout_refusal_
            # probability's own BUYOUT_REFUSAL_CEILING), so even their biggest property can
            # eventually be pried loose, just not reliably and not on the first ask. A refusal costs
            # nothing but the attempt — no deduction, no ownership change, no state touched at all.
            if self.rng.random() < franchise_buyout_refusal_probability(studio_protectiveness(franchise)):
                return False
            self.state = replace(
                self.state,
                life=replace(self.state.life, money=replace(self.state.life.money, net_worth=self.state.life.money.net_worth - buyout)),
                franchises={**self.state.franchises, franchise_id: replace(franchise, owned_by_studio=False)},
            )
            franchise = self.state.franchises[franchise_id]
        self.state = replace(
            self.state,
            director=start_development(
                self.state.director, genre, budget, self.rng,
                self_financed=self_financed, studio_relations=self.state.studio_relations,
                franchise=franchise, current_year=self.age(), new_franchise=new_franchise,
                cast_decision=cast_decision, is_animation=is_animation, secondary_genre=secondary_genre,
            ),
        )
        self._director_attach_target_npc_id = None
        return True

    def scrap_directing_project(self, project_index: int) -> None:
        """§7.4 v16 — real permission to just walk away and free the slot, no cost, no roll."""
        self.state = replace(self.state, director=scrap_project(self.state.director, project_index))

    # ---- attach someone (§7.4 v11) — not necessarily a star, read from the real Rolodex ---------
    def attach_star_target_options(self) -> list[dict]:
        """Every tracked Rolodex NPC (any type — doesn't have to be a costar you've already worked
        with) plus the always-available cold/untracked option. Bankability reads their own Heat (a
        real Standing meter) where they have one tracked; untracked NPCs and the cold option both
        fall back to a neutral 50 — a real number regardless of who they turn out to be."""
        options = [{"id": None, "label": "Someone new — a cold approach", "relationship": "stranger", "bankability": 50.0}]
        for n in self.state.rolodex.tracked():
            bankability = n.standing["heat"] if n.standing is not None else 50.0
            options.append({
                "id": n.npc_id, "label": n.npc_id, "relationship": n.relationship_state, "bankability": round(bankability, 1),
            })
        return options

    @staticmethod
    def attach_star_type_options() -> list[tuple[str, str]]:
        return [
            (director_development.ATTACHMENT_BANKABLE, "Bankable — real fame, real PackageStrength, the fee to match"),
            (director_development.ATTACHMENT_GENRE_FIT, "Good fit — not famous, but right for it; eases the ask itself"),
            (director_development.ATTACHMENT_STUDIO_FAVORITE, "A studio favourite — reliable, modest, not fame-scaled at all"),
        ]

    def choose_attach_star_target(self, npc_id: str | None, attachment_type: str = "bankable") -> None:
        self._director_attach_target_npc_id = npc_id
        self._director_attach_type = attachment_type if attachment_type in director_development.ATTACHMENT_TYPES else director_development.ATTACHMENT_BANKABLE

    @staticmethod
    def adaptation_source_type_options() -> list[tuple[str, str]]:
        """design/part-09 §9.4's own "where scripts come from" table — each source's real rights-
        cost tier and built-in audience, read straight off director_development.ADAPTATION_SOURCE_
        COST_CEILING_FRACTION/ADAPTATION_SOURCE_AUDIENCE_BONUS."""
        labels = {
            "public_domain": "Public domain — free rights, but everyone knows it",
            "foreign_remake": "Foreign remake — low-moderate cost, no built-in audience here",
            "novel": "Novel — moderate cost, a small loyal readership",
            "stage_play": "Stage play — moderate cost, a prestige audience",
            "true_story": "True story — life rights, a moderate real-person risk",
            "comic": "Comic / graphic novel — high cost, a large vocal fanbase",
            "video_game": "Video game — high cost, a large young fanbase",
            "toy_line": "Toy line / brand — very high cost, an enormous built-in audience",
            "animated_original": "Animated original — high cost, the single biggest nostalgia pull there is",
            "live_action_original": "Live-action original — moderate cost, real but modest interest",
        }
        return [(t, labels[t]) for t in director_development.ADAPTATION_SOURCE_TYPES]

    def choose_adaptation_source_type(self, source_type: str) -> None:
        self._director_adaptation_source_type = (
            source_type if source_type in director_development.ADAPTATION_SOURCE_TYPES else "novel"
        )

    def choose_adaptation_licensing_fraction(self, fraction: float) -> None:
        """v19/v20 — how much of this source's own real option-cost ceiling (adaptation_option_
        cost, scaled by choose_adaptation_source_type's own pick) to actually offer on the next
        "option_adaptation" dev action taken (any project) — a cut-rate option on obscure material
        costs little and moves momentum little; paying closer to the going rate pulls harder. A
        real production cost, added straight onto the project's own budget_ask the moment that
        action is taken (advance_directing) — not a personal expense, the same way a bigger cast or
        longer shoot inflates the real budget rather than coming out of your own pocket directly.
        Resets to the 0.5 default after each use."""
        self._director_licensing_cost_fraction = clamp(fraction, 0.0, 1.0)

    @staticmethod
    def rewrite_intensity_options() -> list[tuple[str, str]]:
        return [
            ("polish", "Polish it — a safe, narrower pass"),
            ("overhaul", "Overhaul it — a wider gamble, real upside and real risk"),
        ]

    def choose_rewrite_intensity(self, intensity: str) -> None:
        """§16.8 — how hard the next "rewrite" dev action taken (any project) actually pushes the
        draft; see director.development.rewrite_quality_gain's own docstring for what "overhaul"
        trades against "polish" (the default). Resets to "polish" after each use, same shape as
        choose_adaptation_licensing_fraction above."""
        self._director_rewrite_intensity = intensity if intensity in director_development.REWRITE_INTENSITIES else "polish"

    @staticmethod
    def self_finance_stance_options() -> list[tuple[str, str]]:
        return [
            ("negotiate", "See what they say — the normal roll"),
            ("pay_upfront", "Offer fair value upfront — guaranteed, no chance of walking away free"),
            ("push_hard", "Push hard for a free release — better odds, but it costs more if they don't budge"),
        ]

    def choose_self_finance_stance(self, stance: str) -> None:
        """§16.8 — how the next "self_finance" dev action taken (any project) actually makes the
        ask; see director.development.attempt_self_finance's own docstring for what each stance
        trades against "negotiate" (the default). Resets to "negotiate" after each use, same shape
        as choose_rewrite_intensity above."""
        self._director_self_finance_stance = stance if stance in director_development.SELF_FINANCE_STANCES else "negotiate"

    @staticmethod
    def favour_size_options() -> list[tuple[str, str]]:
        return [
            ("small", "A small ask — modest, safe"),
            ("medium", "A real ask — the normal size"),
            ("large", "Call in everything you can — the biggest push this favour can buy"),
        ]

    def choose_favour_size(self, size: str) -> None:
        """§7.4 v10 — director.development.favour_momentum's own favour_size input
        (FAVOUR_SIZE_SATURATION=5.0), made a real player choice instead of always landing on the
        same flat middling ask. Resets to "medium" after each use, same shape as choose_rewrite_
        intensity/choose_self_finance_stance above."""
        self._director_favour_size = {"small": 1.0, "medium": 3.0, "large": 5.0}.get(size, 3.0)

    # ---- casting (§7.5) and the shoot's style (§7.6) — set once per project, like script notes --
    @staticmethod
    def director_casting_options() -> list[tuple[str, str]]:
        labels = {
            director_casting.BANKABLE_WRONG_FIT: "The bankable star, wrong for it — budget unlocked, a real fit penalty",
            director_casting.RIGHT_ACTOR_NO_HEAT: "The right actor, no heat — best performance, Difficulty stays high",
            director_casting.DISCOVERY: "The discovery — enormous variance, a real shot at a breakout",
            director_casting.YOUR_ROSTER: "Your roster — reliable, a Chemistry bonus, below quote",
            director_casting.DIFFICULT_GENIUS: "The difficult genius — highest ceiling, real chaos risk",
            director_casting.SELF_CAST_LEAD: "Play the lead yourself — full Condition/Performance risk, and real vanity risk if it flops on your own hype",
            director_casting.SELF_CAST_SUPPORTING: "Take a supporting role yourself — a real but smaller Condition/Performance trade",
            director_casting.SELF_CAST_BIT: "Give yourself a bit part — barely any Condition cost, barely moves the film",
            director_casting.SELF_CAST_EXTRA: "A background cameo — almost no risk, almost no reward",
        }
        return [(c, labels[c]) for c in director_casting.CASTING_CHOICES]

    def choose_director_casting_action(self, project_index: int, choice: str) -> None:
        self.state = replace(self.state, director=choose_director_casting(self.state.director, project_index, choice))

    # ---- the director's own Deal (§7.4 v25) — the actor's choose_deal()/box_office_bonus_
    # available() mirrored onto directing: start_development() already auto-negotiates this
    # project's base fee and, for a high-Standing director, a box-office bonus for free; this is
    # the deliberate ask that trades a lower guaranteed fee for real backend upside instead of
    # waiting on that automatic roll. -------------------------------------------------------------
    def director_deal_available(self, project_index: int) -> bool:
        return director_deal_still_open(self.state.director, project_index)

    def director_box_office_bonus_available(self, bonus_type: str = "net_points") -> bool:
        return director_can_negotiate_box_office_bonus(self.state.director, bonus_type)

    def push_director_deal_for_backend(self, project_index: int, bonus_type: str = "net_points") -> dict:
        """Trades this project's negotiated fee down to the studio range's own floor for a real
        shot at the box-office bonus director_box_office_bonus_available() gates on Standing —
        a no-op (granted: False) if either gate says no, same quiet failure shape as choose_deal()."""
        bonus_type = bonus_type if bonus_type in ("net_points", "first_dollar_gross") else "net_points"
        if not self.director_deal_available(project_index) or not self.director_box_office_bonus_available(bonus_type):
            return {"granted": False}
        self.state = replace(
            self.state, director=negotiate_director_backend_deal(self.state.director, project_index, bonus_type, self.rng),
        )
        project = self.state.director.projects[project_index].project
        return {
            "granted": True,
            "fee_share_pct": round(project.negotiated_fee_share * 100, 1),
            "bonus_type": bonus_type,
            "bonus_share_pct": round(project.box_office_bonus_share * 100, 2),
        }

    def negotiate_director_fee(self, project_index: int, stance: str = "accept") -> dict:
        """§7.4/§16.8 — the director-side mirror of Session.negotiate_fee(): the studio-backed
        base fee start_development() already auto-negotiated (negotiated_fee_share), pushed by
        hand instead of left as the automatic roll. Shares actor.offers.negotiate_fee_outcome's
        exact stance/risk shape rather than a second formula for the same idea — "push" carries
        the same real chance the studio simply walks (the project dies, same as any other pitch
        the studio pulls out on) a maxed-out actor push already can. Gated by the same director_
        deal_available() a fee-for-backend push already is (no studio fee to negotiate on a
        self-financed or for-hire project); one shot per project, same as the actor side."""
        if not self.director_deal_available(project_index):
            return {"granted": False}
        slot = self.state.director.projects[project_index]
        project = slot.project
        if project.fee_negotiated:
            return {"granted": False, "message": "You've already been through this negotiation on this project."}
        leverage = clamp(standing_score(self.state.director.standing) / 100.0, 0.0, 1.0)
        multiplier, withdrawn = negotiate_fee_outcome(stance, leverage, self.rng)
        studio_name = STUDIOS[project.financing_studio_id].name
        if withdrawn:
            new_project = replace(project, dead=True, fee_negotiated=True)
            projects = list(self.state.director.projects)
            projects[project_index] = replace(slot, project=new_project)
            self.state = replace(self.state, director=replace(self.state.director, projects=tuple(projects)))
            return {
                "granted": True, "landed": False,
                "message": f"{studio_name} pulls out rather than pay it — the project's dead.",
            }
        current_share = project.negotiated_fee_share if project.negotiated_fee_share is not None else 0.0
        lo, hi = DIRECTOR_FEE_SHARE_STUDIO_RANGE
        new_share = clamp(current_share * multiplier, lo, hi)
        new_project = replace(project, negotiated_fee_share=new_share, fee_negotiated=True)
        projects = list(self.state.director.projects)
        projects[project_index] = replace(slot, project=new_project)
        self.state = replace(self.state, director=replace(self.state.director, projects=tuple(projects)))
        if stance == "accept":
            # Same small trust signal Session.negotiate_fee() gives the actor side — taking the
            # fee as offered reads as easy to work with, separate from the eventual film's P&L.
            self.state = replace(
                self.state,
                studio_relations=bump_trust(self.state.studio_relations, project.financing_studio_id, NEGOTIATION_ACCEPT_TRUST_BONUS),
            )
        message = {
            "accept": "You take the deal as offered.",
            "counter": f"{studio_name} meets you partway.",
            "push": f"{studio_name} pays up.",
        }[stance]
        return {"granted": True, "landed": True, "fee_share_pct": round(new_share * 100, 1), "message": message}

    @staticmethod
    def director_shoot_style_options() -> list[tuple[str, str]]:
        labels = {
            director_shoot_style.HEAVY_COVERAGE: "Heavy coverage — safer, fixable in the edit",
            director_shoot_style.LONG_TAKES: "Long takes — higher ceiling, real risk if the cast is weak",
            director_shoot_style.MANY_TAKES: "Many takes — rewards real Craft, punishes weak Craft",
            director_shoot_style.IMPROVISATION: "Improvisation — rewards Instinct, script matters less",
            director_shoot_style.LEAN_AND_FAST: "Lean and fast — lower ceiling, real Efficiency reputation",
        }
        return [(s, labels[s]) for s in director_shoot_style.SHOOT_STYLES]

    def choose_director_shoot_style_action(self, project_index: int, style: str) -> None:
        self.state = replace(self.state, director=choose_director_shoot_style(self.state.director, project_index, style))

    # ---- final cut and the score (web-design/09 §7.2-7.3, Appendix B.1/B.2) ---------------------
    # Two capabilities that were fully implemented in director/edit.py and director/composer.py and
    # never reached Session at all — final cut was a hidden derived boolean the player never chose,
    # and no caller anywhere passed a composer. These seven methods are the wiring, not new math.
    def _director_slot(self, project_index: int):
        if self.state is None or self.state.director is None:
            raise ValueError("not directing — call become_director() first")
        projects = self.state.director.projects
        if not (0 <= project_index < len(projects)):
            raise ValueError(f"no such directing project: {project_index}")
        return projects[project_index]

    def final_cut_status(self, project_index: int) -> dict:
        """09 §7.2 — final cut, as a choice rather than a derived boolean.

        Three routes earn it (edit.has_final_cut): enough Prestige, a profitable streak, or paying
        for it with a real fee cut. The first two are 12's Class C — a threshold, which must be
        shown *locked with its bar named* rather than hidden. The third is the choice this screen
        exists for. Running long strips it back off however it was earned, so that is stated
        whichever route applies."""
        slot = self._director_slot(project_index)
        d = self.state.director
        prestige = d.standing["prestige"]
        streak = d.consecutive_profitable_films
        has_it = has_final_cut(prestige, streak, slot.took_fee_cut_for_cut)
        route = None
        if has_it:
            if slot.took_fee_cut_for_cut:
                route = "fee_cut"
            elif prestige >= FINAL_CUT_PRESTIGE_THRESHOLD:
                route = "prestige"
            else:
                route = "streak"
        return {
            "project_index": project_index,
            "has_final_cut": has_it,
            "route": route,
            "prestige_band": standing_band(prestige),
            "prestige_threshold_met": prestige >= FINAL_CUT_PRESTIGE_THRESHOLD,
            "profitable_streak": streak,
            "profitable_streak_needed": FINAL_CUT_CONSECUTIVE_PROFITABLE,
            "took_fee_cut": slot.took_fee_cut_for_cut,
            "can_take_fee_cut": not has_it and not slot.self_financed,
            "self_financed": slot.self_financed,
            "overage_warning": "Running long takes it back, however you earned it.",
        }

    def take_fee_cut_for_final_cut(self, project_index: int) -> dict:
        """§B.2 (R1) — _director.request_final_cut_fee_cut() existed and was unreachable: there was
        no way for a player to make this trade. You give up real money; the film is yours."""
        status = self.final_cut_status(project_index)
        if status["has_final_cut"]:
            raise ValueError("you already have final cut on this project")
        if not status["can_take_fee_cut"]:
            raise ValueError("there's no studio fee to trade away on a self-financed project")
        self.state = replace(
            self.state, director=request_final_cut_fee_cut(self.state.director, project_index))
        return {
            "project_index": project_index,
            "has_final_cut": True,
            "route": "fee_cut",
            "message": "You give up the fee. The film is yours.",
        }

    @staticmethod
    def score_genre_options() -> list[dict]:
        """§B.1 — the six score genres director/composer.py has always defined. All six are always
        available; the genre is a creative choice, not a gated one."""
        labels = {
            "orchestral": "Strings and brass. The sound of a film taking itself seriously.",
            "pop": "Songs with names. It will be on the radio before the film is in cinemas.",
            "electronic": "Synths, pulse, unease. Cheap to make and impossible to date precisely.",
            "country": "Steel and storytelling. It knows exactly where it's set.",
            "rock": "Guitars. Somebody in this film is going to drive fast.",
            "hip_hop": "Beats and bars. The film wants to sound like right now.",
        }
        return [{"id": g, "label": g.replace("_", "-").title(), "description": labels[g]}
                for g in SCORE_GENRES]

    def composer_options(self, project_index: int) -> list[dict]:
        """§B.1 — who you could hire. Salary is Known (a plain number they are asking for); Fit is
        a Read ("perfect for this score", not "+2.5 critic"), per 01's grade rule.

        The candidate list is drawn on _scene_rng, so browsing it never perturbs the main stream —
        and so the same project offers the same names every time you open the screen."""
        slot = self._director_slot(project_index)
        seed = (project_index * 7919) ^ int(slot.budget_ask * 100) ^ 0xC0FFEE
        rng = random.Random(seed)
        wanted = slot.pending_score_genre
        candidates = []
        for i in range(COMPOSER_CANDIDATES):
            scene = rng.choice(COMPOSER_SCENES)
            style = rng.choice(SCORE_GENRES)
            skill = clamp(rng.gauss(COMPOSER_SKILL_CENTRE[scene], 12.0), 5.0, 98.0)
            composer = Composer(scene=scene, style=style, skill=skill,
                                name=_composer_name(rng))
            fit = "no score genre chosen yet"
            if wanted is not None:
                fit = "exactly this score" if style_fit(style, wanted) else "not what this score is"
            candidates.append({
                "id": i,
                "name": composer.name,
                "tier": scene,
                "style": style,
                "style_label": style.replace("_", "-").title(),
                "skill_band": performance_band(skill),
                "salary_millions": round(composer_salary_millions(composer, rng), 2),
                "fit_read": fit,
                "affordable": composer_salary_millions(composer, rng) <= self.state.life.money.net_worth,
            })
        return candidates

    def hire_composer(self, project_index: int, composer_id: int, score_genre: str) -> dict:
        """§B.1 (R2) — the hire. Sets the project's score genre and composer so
        _resolve_directed_film folds resolve_score_effect()'s real delta into the film."""
        if score_genre not in SCORE_GENRES:
            raise ValueError(f"unknown score genre: {score_genre}")
        slot = self._director_slot(project_index)
        options = self.composer_options(project_index)
        if not (0 <= composer_id < len(options)):
            raise ValueError(f"no such composer: {composer_id}")
        chosen = options[composer_id]
        composer = Composer(scene=chosen["tier"], style=chosen["style"],
                            skill=100.0, name=chosen["name"])
        # Rebuild at the real skill the option was generated with rather than trusting the band.
        seed = (project_index * 7919) ^ int(slot.budget_ask * 100) ^ 0xC0FFEE
        rng = random.Random(seed)
        for i in range(composer_id + 1):
            scene = rng.choice(COMPOSER_SCENES)
            style = rng.choice(SCORE_GENRES)
            skill = clamp(rng.gauss(COMPOSER_SKILL_CENTRE[scene], 12.0), 5.0, 98.0)
        composer = Composer(scene=scene, style=style, skill=skill, name=chosen["name"])

        projects = list(self.state.director.projects)
        projects[project_index] = replace(
            projects[project_index], pending_score_genre=score_genre, pending_composer=composer)
        self.state = replace(self.state, director=replace(self.state.director, projects=tuple(projects)))
        aud, crit = resolve_score_effect(composer, score_genre)
        return {
            "composer_name": composer.name,
            "score_genre": score_genre,
            "salary_millions": chosen["salary_millions"],
            "fit": "exactly this score" if style_fit(composer.style, score_genre) else "not what this score is",
            "audience_read": "helps" if aud > 0 else ("hurts" if aud < 0 else "neutral"),
            "critic_read": "helps" if crit > 0 else ("hurts" if crit < 0 else "neutral"),
            "needle_drops_available": needle_drop_tokens(score_genre, slot.budget_ask),
        }

    def needle_drop_status(self, project_index: int) -> dict:
        """§B.1 — licensed music. composer.needle_drop_tokens() gates it on the score genre (an
        orchestral score doesn't use licensed tracks) and, for a second slot, on a real marketing
        budget. When there are none, the reason is stated plainly rather than the option vanishing
        (12's Class C rule)."""
        slot = self._director_slot(project_index)
        genre = slot.pending_score_genre
        if genre is None:
            return {"project_index": project_index, "available_slots": 0, "slots_used": 0,
                    "reason": "Pick a score genre first."}
        tokens = needle_drop_tokens(genre, slot.budget_ask)
        if tokens == 0:
            reason = f"{genre.replace('_', '-').title()} scores don't use licensed music."
        elif tokens == 1:
            reason = "Marketing budget won't carry a second track."
        else:
            reason = ""
        return {
            "project_index": project_index,
            "score_genre": genre,
            "available_slots": tokens,
            "slots_used": slot.needle_drops_used,
            "slots_left": max(0, tokens - slot.needle_drops_used),
            "reason": reason,
        }

    def spend_needle_drop(self, project_index: int) -> dict:
        status = self.needle_drop_status(project_index)
        if status["slots_left"] <= 0:
            raise ValueError("no needle-drop slots left — check needle_drop_status(i) first")
        projects = list(self.state.director.projects)
        projects[project_index] = replace(
            projects[project_index], needle_drops_used=projects[project_index].needle_drops_used + 1)
        self.state = replace(self.state, director=replace(self.state.director, projects=tuple(projects)))
        return self.needle_drop_status(project_index)

    def edit_outcome_detail(self) -> dict | None:
        """§B.2 — who actually held the scissors on your last finished film, and why.

        resolve_edit()'s three real outcomes (you had final cut / you contested it on Prestige /
        the studio simply had it) were resolved and discarded. Returns None until a directed film
        has actually finished."""
        for film in reversed(self._directed_filmography):
            detail = film.get("edit")
            if detail is None:
                continue
            if detail["had_final_cut"]:
                headline = "You had it."
                why = ("You paid for it." if detail["took_fee_cut"]
                       else "Your standing carried it.")
            elif detail["contested"]:
                headline = "You fought for it."
                why = "Your Prestige bought you a say. You and the studio met in the edit."
            else:
                headline = "They took it."
                why = ("You ran long, and it cost you the cut you'd earned."
                       if detail["overage_stripped_it"]
                       else "It was never yours to hold.")
            return {
                "title": film.get("title") or film.get("genre", "the film"),
                "headline": headline,
                "attribution": why,
                "reshot": detail["reshot"],
                "reshot_note": "It went back for reshoots after a bad screening." if detail["reshot"] else "",
                **detail,
            }
        return None

    # ---- Signature (§7.8) — Visual/Tonal/Thematic register, set once per project, same pattern
    # as casting/shoot style. Each defaults (director_status()'s own per-project read) to the
    # director's own current top affinity — never engaging with these keeps making the same kind
    # of film; picking something else is the deliberate register-break gamble. --------------------
    @staticmethod
    def director_visual_style_options() -> list[tuple[str, str]]:
        labels = {
            "naturalist": "Naturalist — handheld, unlit, the world as it actually looks",
            "expressionist": "Expressionist — distorted, subjective, the frame as a feeling",
            "formalist": "Formalist — symmetrical, composed, the camera never wanders",
            "kinetic": "Kinetic — always moving, cut for momentum",
            "static": "Static — locked-off, patient, the scene comes to the camera",
            "maximalist": "Maximalist — dense, ornate, every frame overflowing",
            "minimalist": "Minimalist — stripped down, negative space doing the work",
        }
        return [(v, labels[v]) for v in VISUAL_STYLES]

    @staticmethod
    def director_tonal_register_options() -> list[tuple[str, str]]:
        labels = {
            "bleak": "Bleak — no comfort offered, none pretended",
            "ironic": "Ironic — a real distance between what's shown and what's meant",
            "sincere": "Sincere — plays it straight, earns it or doesn't",
            "comic": "Comic — the tone is the joke, even in the serious parts",
            "operatic": "Operatic — big, heightened, feelings turned up past realism",
            "cool": "Cool — detached, controlled, nothing oversold",
        }
        return [(t, labels[t]) for t in TONAL_REGISTERS]

    @staticmethod
    def director_thematic_focus_options() -> list[tuple[str, str]]:
        labels = {
            "family": "Family — blood, inheritance, who you owe",
            "violence": "Violence — its costs, or its absence of any",
            "faith": "Faith — belief, doubt, what it costs either way",
            "class": "Class — money, status, who gets to leave the room",
            "memory": "Memory — what's remembered, what's rewritten",
            "obsession": "Obsession — one idea, followed past reason",
            "institutions": "Institutions — the system, and what it does to a person inside it",
            "the_west": "The West — frontier, myth, the land itself as a character",
            "the_city": "The City — density, anonymity, the crowd as a force",
        }
        return [(t, labels[t]) for t in THEMATIC_FOCI]

    def choose_director_visual_style_action(self, project_index: int, style: str) -> None:
        self.state = replace(self.state, director=choose_director_visual_style(self.state.director, project_index, style))

    def choose_director_tonal_register_action(self, project_index: int, register: str) -> None:
        self.state = replace(self.state, director=choose_director_tonal_register(self.state.director, project_index, register))

    def choose_director_thematic_focus_action(self, project_index: int, focus: str) -> None:
        self.state = replace(self.state, director=choose_director_thematic_focus(self.state.director, project_index, focus))

    # ---- a director's own script notes, release request, and marketing push ------------------
    # Reuses the same underlying formulas as the acting side: script notes (core.script_notes),
    # the release-strategy request (studios.decide_release_strategy), and the marketing push
    # (studios.decide_marketing_spend) — but weighed by director_influence_on_studio_decision()
    # instead of the actor curve, since it's the director's own film either way. On a directed
    # project the director's script note IS the film's primary note (core.script_notes.DIRECTOR_
    # NOTE_WEIGHT, full strength) — there's no separate NPC director sampling one on top, unlike an
    # actor's own film (simulation/career.py's resolve_shoot/resolve_quality).
    @staticmethod
    def director_script_note_options() -> list[tuple[str, str]]:
        labels = {
            "clarity": "Push for clarity — audiences follow it, critics call it obvious",
            "ambiguity": "Push for ambiguity — critics lean in, audiences find it cold",
            "whole_film": "Push for the whole film — no angle, it just gets better",
        }
        return [(o, labels[o]) for o in DIRECTOR_SCRIPT_NOTE_OPTIONS]

    def choose_director_script_note_action(self, project_index: int, choice: str) -> None:
        self.state = replace(self.state, director=choose_director_script_note(self.state.director, project_index, choice, self.rng))

    @staticmethod
    def director_release_options() -> list[tuple[str, str]]:
        return [(s, RELEASE_LABELS[s]) for s in RELEASE_STRATEGIES]

    def request_director_release_strategy(self, project_index: int, strategy: str) -> None:
        self.state = replace(self.state, director=request_director_release(self.state.director, project_index, strategy))

    def request_director_marketing_push_action(self, project_index: int) -> None:
        self.state = replace(self.state, director=request_director_marketing_push(self.state.director, project_index))

    @staticmethod
    def director_dev_action_options() -> list[tuple[str, str]]:
        labels = {
            "rewrite": "Rewrite — improve the script",
            "attach_star": "Attach a star — real bankability, real momentum",
            "cut_budget": "Cut the budget — easier to greenlight, less to work with",
            "new_financier": "Find a new financier",
            "take_to_market": "Take it to market",
            "self_finance": "Self-finance — buy the project out from the studio (or they let it go for "
                            "nothing) and make it entirely your own, on your own money",
            "drawer": "Put it in the drawer — walk away for now",
            "call_in_favour": "Call in a favour — a Rolodex financier owes you one",
            "option_adaptation": "Option an adaptation — pivot onto existing IP",
            "reassure_talent": "Check in with your attached talent — no momentum gained, but it buys down the chance any of them walk",
        }
        return [(a, labels[a]) for a in DEV_ACTIONS]

    def quarters_remaining_this_year(self) -> int:
        return max(0, QUARTERS_PER_YEAR - self._director_quarters_this_year)

    def advance_directing(self, project_index: int, action: str) -> dict:
        """One quarter's directing work, spent on state.director.projects[project_index] — mirrors
        the acting side's one-project-a-year cadence, but directing now runs up to QUARTERS_PER_YEAR
        times a year, once per quarter, so a real triage decision (which project gets *this*
        quarter) sits alongside the dev-action choice itself. Refuses once this year's quarters are
        already spent — call end_year() to reset the count. Does not advance the shared calendar
        itself (see end_year())."""
        if self.quarters_remaining_this_year() <= 0:
            return {"error": "no quarters left this year", "greenlit": False, "dead": False, "frozen": False}
        genre = self.state.director.projects[project_index].genre if 0 <= project_index < len(self.state.director.projects) else None
        demand = world_genre_demand(self.state.genre_heat, genre)

        attach_kwargs = {}
        leverage = self.state.leverage
        attach_star_favour_spent = 0
        if action == "attach_star":
            target_id = self._director_attach_target_npc_id
            target = self.state.rolodex.npcs.get(target_id) if target_id else None
            tier = target.relationship_state if target is not None else "stranger"
            bankability = (target.standing["heat"] if target is not None and target.standing is not None else 50.0)
            rivalry_depth = clamp((target.grudge if target is not None else 0.0) / 100.0, 0.0, 1.0)
            attach_kwargs = {
                "attach_star_target_tier": tier, "attach_star_target_bankability": bankability,
                "attach_star_target_npc_id": target_id, "attach_attachment_type": self._director_attach_type,
                "attach_star_rivalry_depth": rivalry_depth,
            }
            if target is not None and tier in ("loyal", "ally") and target_id is not None:
                # Real, discounted favour cost for a Loyal/Ally attachment — §7.4 v10's own
                # relationship-tiered price, not the flat market rate.
                cost = attach_star_favour_cost(base_cost=2, tier=tier)
                if leverage.favours.can_spend(target_id, cost):
                    leverage = replace(leverage, favours=leverage.favours.spend(target_id, cost))
                    attach_star_favour_spent = cost
        has_rival = any(n.relationship_state == "rival" for n in self.state.rolodex.npcs.values())
        # v11 fix — the studio a project already named at start_development()/accept_hire_offer()
        # time (project.financing_studio_id) reads the SAME studio_relations trust ledger the
        # acting track builds, so a real history with that studio actually moves this project's
        # own greenlight odds instead of being scored against a studio picked fresh and unrelated.
        financing_studio_id = None
        if 0 <= project_index < len(self.state.director.projects):
            financing_studio_id = self.state.director.projects[project_index].project.financing_studio_id
        studio_trust = trust_of(self.state.studio_relations, financing_studio_id) if financing_studio_id else TRUST_DEFAULT

        director, info = apply_dev_action_and_advance(
            self.state.director, project_index, action, demand, self.rng,
            available_money=self.state.life.money.net_worth,
            has_tracked_rival_same_genre=has_rival,
            studio_trust=studio_trust,
            licensing_cost_fraction=self._director_licensing_cost_fraction,
            adaptation_source_type=self._director_adaptation_source_type,
            current_year=self.age(),
            franchise_last_release_year={fid: f.last_installment_year for fid, f in self.state.franchises.items()},
            rewrite_intensity=self._director_rewrite_intensity,
            self_finance_stance=self._director_self_finance_stance,
            favour_size=self._director_favour_size,
            **attach_kwargs,
        )
        self._director_attach_target_npc_id = None
        self._director_attach_type = director_development.ATTACHMENT_BANKABLE
        self._director_licensing_cost_fraction = 0.5
        self._director_rewrite_intensity = "polish"
        self._director_self_finance_stance = "negotiate"
        self._director_favour_size = 3.0
        self._director_adaptation_source_type = "novel"
        self._director_quarters_this_year += 1

        life = self.state.life
        self.state = replace(self.state, leverage=leverage)
        if info.get("self_finance_cost_paid", 0.0) > 0.0:
            # The studio wouldn't just walk away — bought the rights outright, out of your own
            # money, before you've made a dollar back on the film itself.
            life = replace(life, money=replace(life.money, net_worth=life.money.net_worth - info["self_finance_cost_paid"]))
        # §7.4 v16 — limbo buyouts are real money spent too, same as a deliberate self_finance —
        # potentially several in one quarter, one per neglected project that got bought out.
        limbo_cost = sum(e.get("cost_paid", 0.0) for e in info.get("limbo_events", []))
        if limbo_cost > 0.0:
            life = replace(life, money=replace(life.money, net_worth=life.money.net_worth - limbo_cost))

        # v12 — a greenlight no longer means the film is finished; info["greenlit"] here just means
        # "started shooting" (see simulation._director.apply_dev_action_and_advance's own
        # docstring). Every real consequence of an actually-finished film (money, Standing, genre
        # heat, studio trust) now only ever fires once it resolves, in end_year() — see
        # _apply_resolved_directed_film below.
        self.state = replace(self.state, director=director, life=life)

        result = {"greenlit": info["greenlit"], "resolved": info.get("resolved", False),
                  "shooting": info.get("shooting", False),
                  "quarters_remaining_in_shoot": info.get("quarters_remaining_in_shoot"),
                  "dead": info["dead"], "frozen": info.get("frozen", False),
                  "momentum": info["momentum"], "momentum_band": info.get("momentum_band", ""),
                  "dropped_attachments": info.get("dropped_attachments", []),
                  "attachment_offer_accepted": info.get("attachment_offer_accepted"),
                  "limbo_outcome": info.get("limbo_outcome"),
                  "blocked_on_money": info.get("blocked_on_money", False),
                  "shortfall": info.get("shortfall"),
                  "adaptation_cost_added_to_budget": round(info.get("adaptation_cost_added", 0.0), 2),
                  # attach_star_favour_cost's own Loyal/Ally discount — a real favour spent with
                  # that NPC whenever it fires, never reflected back to the player until now.
                  "attach_star_favour_spent": attach_star_favour_spent,
                  "limbo_events": [
                      {**e, "cost_paid": round(e["cost_paid"], 2)} for e in info.get("limbo_events", [])
                  ]}
        if "self_finance_acquired" in info:
            # An acquisition-only year — the studio either released it for free or you bought it
            # out, but the film itself isn't made yet (that's a separate, later action).
            result.update({
                "self_finance_acquired": info["self_finance_acquired"],
                "self_finance_released_free": info["self_finance_released_free"],
                "self_finance_cost_paid": round(info["self_finance_cost_paid"], 2),
                "self_finance_could_not_afford": info["self_finance_could_not_afford"],
                "self_finance_buyout_cost": round(info["self_finance_buyout_cost"], 2),
            })
        return result

    def _apply_resolved_directed_film(self, info: dict) -> dict:
        """A shooting project's quarters_remaining_in_shoot just hit 0 (simulation._director.
        advance_shoots_and_resolve, called once a year from end_year()) — every real consequence of
        an actually-finished directed film that used to fire inline the instant it was greenlit now
        fires here instead, plus the one genuinely new piece: a real, separate studio-trust penalty
        for blowing past the studio's own original schedule expectation (director.development.
        schedule_trust_penalty), on top of (not instead of) the usual ROI-driven trust update — a
        studio remembers "you took way longer than you told us" as its own real betrayal, not just
        whatever the resulting profit did to the relationship."""
        life = self.state.life
        genre_heat = accumulate_heat(self.state.genre_heat, info["genre"], info["roi"])
        guild = add_residual_stream(self.state.guild, info["roi"], info["budget"])
        if info.get("self_financed"):
            # You took the studio's usual role, including the studio's usual money — the whole
            # budget comes straight out of your own net worth the moment the film is actually
            # made, real risk for the real control request_director_release_strategy()/
            # request_director_marketing_push_action() now genuinely guarantee on this project.
            # §7.4 v23 — this only ever fires once the engine's own affordability gate has
            # already confirmed you can cover it (see apply_dev_action_and_advance's
            # blocked_on_money check) — never pushes net worth negative to make a film happen.
            life = replace(life, money=replace(life.money, net_worth=life.money.net_worth - info["budget"]))
        # §7.4 v23 — real director income, finally: net proceeds on a self-financed film (gross
        # minus the marketing you also covered yourself), a real fee on a studio-backed or hire
        # film. Directing paid literally nothing before this — now it does.
        director_income = info.get("director_income", 0.0)
        if director_income:
            life = replace(life, money=replace(life.money, net_worth=life.money.net_worth + director_income))

        studio_relations = self.state.studio_relations
        financing_studio_id = info.get("financing_studio_id")
        if financing_studio_id is not None:
            # simulation._director never tracked a director-studio relationship at all before this
            # (a real, named gap its own module docstring called out) — reused straight off the
            # same studio_relations ledger the acting track already builds trust in, rather than a
            # second, disconnected number: a studio that ate a bad schedule overrun on a directed
            # film remembers it the same way it'd remember a bad acting deal.
            studio_relations = update_relationship(studio_relations, financing_studio_id, info["budget"], info["roi"], info["gross_millions"])
            expected = info.get("studio_expected_quarters")
            if expected is not None:
                penalty = director_development.schedule_trust_penalty(info.get("quarters_taken", 0), expected)
                if penalty > 0.0:
                    rel = studio_relations[financing_studio_id]
                    studio_relations = {**studio_relations, financing_studio_id: replace(rel, trust=clamp(rel.trust - penalty, 0.0, 100.0))}

        franchises = self.state.franchises
        franchise_id = info.get("franchise_id")
        if franchise_id is not None:
            # v27 — directors write back into the SAME shared franchises pool the actor track
            # reads/writes, via a real function (update_franchise_after_project) that expects a
            # Role — SimpleNamespace duck-types the attributes it actually reads (franchise_id/
            # genre/studio, plus self_financed so a founding installment that was privately funded
            # from day one registers as never studio-owned — see FranchiseEntry.owned_by_studio's
            # own docstring) rather than forking a director-specific copy of that logic.
            role_like = SimpleNamespace(
                franchise_id=franchise_id, genre=info["genre"], studio=financing_studio_id or "mid_major",
                self_financed=info.get("self_financed", False),
            )
            franchises = update_franchise_after_project(
                franchises, role_like, spotlight=info["audience_score"], audience_score=info["audience_score"],
                standing_model=self.state.director.standing, current_year=self.age(),
                requested_director_npc_id=PLAYER_DIRECTOR_ID, gross=info["gross_millions"],
            )

        self.state = replace(self.state, genre_heat=genre_heat, guild=guild, life=life, studio_relations=studio_relations, franchises=franchises)

        result = {
            "greenlit": True, "resolved": True,
            "franchise_id": franchise_id, "installment_number": info.get("installment_number"),
            "momentum": info.get("momentum", 1.0), "momentum_band": info.get("momentum_band", ""),
            "critic_band": critic_band(info["film_critic_score"]),
            "critic_score": info["critic_score"],
            "audience_band": audience_band(info["audience_score"]),
            "roi_band": roi_band(info["roi"]),
            "roi": info["roi"],
            "gross_millions": info["gross_millions"],
            "budget_millions": round(info["budget"], 1),
            "budget_ask_millions": info.get("budget_ask", info["budget"]),
            "schedule_overage_pct": info.get("schedule_overage_pct", 0.0),
            "quarters_taken": info.get("quarters_taken"),
            "studio_expected_quarters": info.get("studio_expected_quarters"),
            "marketing_millions": info["marketing_millions"],
            "requested_release": RELEASE_LABELS[info["requested_release"]] if info["requested_release"] else None,
            "release_label": RELEASE_LABELS[info["release_strategy"]],
            "release_overruled": info["release_overruled"],
            "marketing_push_requested": info["marketing_push_requested"],
            "marketing_push_honored": info["marketing_push_honored"],
            "self_financed": info["self_financed"],
            "director_income_millions": round(info.get("director_income", 0.0), 2),
            "box_office_bonus_type": info.get("box_office_bonus_type"),
            "casting_choice": info.get("casting_choice", ""),
            "shoot_style": info.get("shoot_style", ""),
            "rating_band": info.get("rating_band", ""),
            "genre": info["genre"],
            "is_animation": info.get("is_animation", False),
            # §7.11 — "playing both": whether this film's own lead/supporting/bit/extra was the
            # player themselves, and whether a high-Prestige flop on that self-cast lead read as
            # a real act of hubris (vanity_penalty_applied is always False for anything else).
            "self_cast": info.get("self_cast", False),
            "vanity_penalty_applied": info.get("vanity_penalty_applied", False),
            # §7.8 v34 — Signature/Legibility: this project's own chosen register, whether it was
            # a genuine, successful reinvention (a real Prestige bonus + a Legibility reset), and
            # the director's own Legibility/late-style reading as of right after this film.
            "visual_style": info.get("visual_style"),
            "tonal_register": info.get("tonal_register"),
            "thematic_focus": info.get("thematic_focus"),
            "reinvention": info.get("reinvention", False),
            "signature_legibility": info.get("signature_legibility"),
            "signature_legibility_band": info.get("signature_legibility_band"),
            "late_style": info.get("late_style", False),
        }
        if info["release_strategy"] in ("limited", "festival"):
            self._last_directed_release = DirectedReleaseSnapshot(
                genre=info["genre"], budget_millions=info["budget"], release_strategy=info["release_strategy"],
                rating_band=info.get("rating_band", "PG"), film_critic_score=info["film_critic_score"],
                audience_score=info["audience_score"], opening_millions=info.get("opening_millions", 0.0),
                legs=info.get("legs", 1.0), roi=info["roi"],
            )
        self._directed_filmography.append({**result, "year": self.age()})
        return result
