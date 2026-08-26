"""design/part-04-the-actor.md §4.10-4.11 — reception, the release, and awards as a campaign.

A mixin of the Session façade (see session/__init__.py). Same contract as the whole
façade: plain method calls in, plain data out — no engine dataclass crosses it.
"""
from __future__ import annotations

from dataclasses import replace

from callback.engine.actor.rating import rating_band
from callback.engine.actor.release import (
    FESTIVAL_ACQUISITION_BASE_MULTIPLIER,
    LIMITED,
    RELEASE_STRATEGIES,
    STREAMING_BUYOUT_MULTIPLIER,
    WIDE,
    weekly_gross_curve,
)
from callback.engine.actor.standing import standing_score
from callback.engine.actor.studios import (
    SELF_DISTRIBUTE_MULTIPLIER,
    STUDIOS,
    decide_release_strategy,
    festival_bidders,
    streaming_bidders,
)
from callback.engine.awards.awards import (
    BREAKTHROUGH,
    BREAKTHROUGH_COMPETITOR_CRITIC_MEAN,
    BREAKTHROUGH_COMPETITOR_CRITIC_SD,
    BREAKTHROUGH_COMPETITOR_SPOTLIGHT_MEAN,
    BREAKTHROUGH_COMPETITOR_SPOTLIGHT_SD,
    CAMPAIGN_COST_HI,
    CAMPAIGN_COST_LO,
    DIRECTOR,
    ENSEMBLE,
    FIELD_COMPETITOR_CRITIC_MEAN,
    FIELD_COMPETITOR_CRITIC_SD,
    FIELD_COMPETITOR_SPOTLIGHT_MEAN,
    FIELD_COMPETITOR_SPOTLIGHT_SD,
    NarrativeContext,
    apply_award_ceiling,
    award_win_bonus,
    buzz_score,
    category_fraud,
    eligible_performance_categories,
    ensemble_buzz_score,
    narrative_bonus,
)
from callback.engine.core.util import clamp
from callback.engine.director import skill
from callback.engine.leverage.approvals import box_office_bonus_earned, fee_after_approvals
from callback.engine.leverage.merchandising import MerchandisingDeal
from callback.engine.simulation._festival_sales import PendingFestivalSale
from callback.engine.simulation._relationships import trust_of
from callback.engine.simulation._release_labels import RELEASE_LABELS
from callback.engine.simulation.bands import audience_band, critic_band, performance_band, roi_band
from callback.engine.simulation.career import ProjectResult
from callback.engine.simulation.full_career import accept_and_play, accept_and_play_season

from callback.engine.simulation.session._base import AWARDS_SPOTLIGHT_THRESHOLD, _NEUTRAL_SCENE
class ReleaseMixin:
    """design/part-04-the-actor.md §4.10-4.11 — reception, the release, and awards as a campaign."""

    # ---- release --------------------------------------------------------------------------
    @staticmethod
    def release_options() -> list[tuple[str, str]]:
        return [(s, RELEASE_LABELS[s]) for s in RELEASE_STRATEGIES]

    def streaming_bid_options(self) -> list[dict]:
        """A rough, budget-only preview of who could plausibly buy streaming rights — before the
        film is actually made, nobody's seen it yet, so this can't reflect quality. Deterministic
        (no rng): a stable menu to compare, not a fresh roll each look. The real offers, shaped by
        the finished film's actual quality (fewer or worse bidders for a bad film, each buyer's own
        noisy read on it), are resolved inside choose_release("streaming") itself — see
        _streaming_bid_summary below. Always includes the financing studio's own SELF_DISTRIBUTE_
        MULTIPLIER option: they just put it up on their own service for nothing — you get your
        budget back, no more."""
        budget = self._role.film_budget_millions
        bidders = streaming_bidders(budget, self._role.studio)
        options = [
            {
                "studio_id": s.id, "studio_name": s.name,
                "multiplier": round(STREAMING_BUYOUT_MULTIPLIER + s.streaming_multiplier_delta, 2),
                "payout_millions": round(budget * (STREAMING_BUYOUT_MULTIPLIER + s.streaming_multiplier_delta), 2),
                "self_distribute": False,
            }
            for s in bidders
        ]
        financing = STUDIOS[self._role.studio]
        options.append({
            "studio_id": financing.id, "studio_name": financing.name,
            "multiplier": SELF_DISTRIBUTE_MULTIPLIER,
            "payout_millions": round(budget * SELF_DISTRIBUTE_MULTIPLIER, 2),
            "self_distribute": True,
        })
        return options

    def festival_bid_options(self) -> list[dict]:
        """A rough, budget-only preview of who could plausibly buy festival distribution rights —
        before the film has even premiered, nobody's seen it yet (§10.3's own "all reviews land at
        once" reveal), so this can't reflect quality or whether the film gets acquired at all.
        Deterministic (no rng), same shape as streaming_bid_options(). The real offers — fewer or
        worse bidders for a weak premiere, and the financing studio's own real self-release numbers
        in place of a flat guarantee — are resolved inside choose_release("festival") itself, and
        only reached at all if the submission clears festival_acquisition_probability's own gate;
        an unsold submission never gets this far."""
        budget = self._role.film_budget_millions
        bidders = festival_bidders(budget, self._role.studio)
        return [
            {
                "studio_id": s.id, "studio_name": s.name,
                "multiplier": round(FESTIVAL_ACQUISITION_BASE_MULTIPLIER + s.festival_acquisition_multiplier_delta, 2),
                "payout_millions": round(budget * (FESTIVAL_ACQUISITION_BASE_MULTIPLIER + s.festival_acquisition_multiplier_delta), 2),
            }
            for s in bidders
        ]

    def choose_release(
        self, strategy: str, streaming_multiplier: float | None = None, streaming_bid_selector=None,
        festival_bid_selector=None,
    ) -> dict:
        """Resolves the whole project — the one point everything collected since offer_board()
        actually gets spent. Does not advance the year itself (see end_year()) — you might also
        work on directing this same year; acting and directing no longer compete for the same
        calendar slot.

        strategy is your *request*, not the final word — the studio decides (studios.
        decide_release_strategy()). How often you actually get your way scales with how much this
        studio trusts you (studio_relations) and how big a star you currently are (Standing's own
        standing_score); otherwise it releases the film its own way (Studio.preferred_release).
        The resolved summary reports both what you asked for and what actually happened.

        streaming_multiplier: only meaningful when the studio's actual decision is "streaming" — a
        specific, already-known buyer's terms (e.g. the financing studio's own SELF_DISTRIBUTE_
        MULTIPLIER option from streaming_bid_options()), skipping the real quality-aware bid pool.
        streaming_bid_selector: only meaningful when the studio's actual decision is "streaming"
        and no streaming_multiplier is given. Called with the real bid pool (list[actor.studios.
        StreamingBid]) once the finished film's quality is actually known — an awful, no-wide-
        release film can draw a thin or empty outside pool, since each buyer's read on it varies.
        Must return the chosen StreamingBid. Defaults to auto-accepting the best offer when no
        selector is given.
        festival_bid_selector: only meaningful when the studio's actual decision is "festival" and
        the submission actually clears festival_acquisition_probability's own gate — an unsold
        submission never reaches it at all. Called with the real bid pool (list[actor.studios.
        FestivalBid] — competing distributors' flat guarantees, plus one self_release=True entry
        for keeping the film and releasing it yourselves at the real LIMITED-release numbers rather
        than a flat guarantee). Must return the chosen FestivalBid. Defaults to auto-accepting the
        best payout when no selector is given, same as streaming."""
        if self.is_series():
            return self._choose_release_series()
        scenes = tuple(self._scenes) if len(self._scenes) == 3 else (self._scenes + [_NEUTRAL_SCENE] * 3)[:3]
        franchise_installment = self._role.installment_number

        studio = STUDIOS[self._role.studio]
        trust = trust_of(self.state.studio_relations, self._role.studio)
        importance = standing_score(self.state.actor.standing)
        actual_strategy = decide_release_strategy(studio, strategy, trust, importance, self.rng)
        overruled = actual_strategy != strategy

        chosen_bid = {}
        chosen_festival_bid = {}

        def _capture(bids):
            nonlocal chosen_bid
            picked = streaming_bid_selector(bids) if streaming_bid_selector is not None else max(
                bids, key=lambda b: b.payout_millions,
            )
            chosen_bid = {"studio_name": picked.studio_name, "self_distribute": picked.self_distribute}
            return picked

        def _capture_festival(bids):
            nonlocal chosen_festival_bid
            picked = festival_bid_selector(bids) if festival_bid_selector is not None else max(
                bids, key=lambda b: b.payout_millions,
            )
            chosen_festival_bid = {"studio_name": picked.studio_name, "self_release": picked.self_release}
            return picked

        self.state, result = accept_and_play(
            self.state, self._role, self._prep_choice or "table_work", scenes, self.rng,
            release_strategy=actual_strategy,
            script_note=self._script_note,
            orientation_npc_id=self._resolved_orientation_npc_id(),
            orientation_effect=self._resolved_orientation_effect(),
            # §4.4 v17 — if the listing already had a known director attached (role.director_npc_id,
            # visible on the offer before accepting) and the player never explicitly pulled a
            # different one via request_director(), that already-attached director is who actually
            # directs — the info shown pre-accept is real, not decorative.
            requested_director_npc_id=self._requested_director_npc_id or self._role.director_npc_id,
            streaming_multiplier_override=streaming_multiplier if actual_strategy == "streaming" else None,
            streaming_bid_selector=_capture if actual_strategy == "streaming" and streaming_multiplier is None else None,
            festival_bid_selector=_capture_festival if actual_strategy == "festival" else None,
            studio_trust=trust, requested_marketing_push=self._requested_marketing_push,
            palette=self._palette, requested_rating_stance=self._requested_rating_stance,
        )
        if result.festival_sale_pending:
            # §3.4 v35 — sold to an outside buyer, but the real theatrical release (and every
            # state-level consequence that rides on it — Standing, credits, franchise, genre heat,
            # studio trust, box-office bonus) is a year out. accept_and_play already left self.state
            # untouched for exactly this reason; record the deferred sale here, since Session is
            # the only layer holding this project's negotiated bonus terms.
            self.state = replace(self.state, pending_festival_sales=(
                *self.state.pending_festival_sales,
                PendingFestivalSale(
                    result=result, buyer_studio_id=result.festival_sale_buyer_studio_id, sale_year=self.age(),
                    box_office_bonus_type=self._box_office_bonus_type if self._box_office_bonus_negotiated else None,
                    box_office_bonus_share=self._box_office_bonus_share,
                ),
            ))
            bonus = 0.0
        else:
            bonus = (
                box_office_bonus_earned(result.gross, result.break_even, self._box_office_bonus_share, self._box_office_bonus_type)
                if self._box_office_bonus_negotiated else 0.0
            )
        if self._merch_negotiated:
            deal = MerchandisingDeal(franchise_id=self._role.franchise_id, royalty_share=self._merch_share, signed_year=self.age())
            self.state = replace(self.state, merchandising_deals=(*self.state.merchandising_deals, deal))
        # v29 — a second/later role this year has no once-a-year quote_value()-based salary of its
        # own (that's still a single per-year read, unchanged — see end_year()/advance_between_
        # years' own "one salary-shaped number" design), so its real, role-scaled fee routes
        # through the same windfall income channel a box-office bonus or merch royalty already
        # uses, rather than a second parallel salary model.
        extra_role_income = fee_after_approvals(self._role.budget_for_role, self._approvals) if self._role_is_extra_this_year else 0.0
        self._acting_worked_this_year = True
        self._billings_this_year.append(self._role.billing)
        self._pending_bonus_income += bonus + extra_role_income
        self._last_result = result
        self._scenes = []
        self._project_in_progress = False  # the project is finished; _role outlives it

        return {
            "requested_release": RELEASE_LABELS[strategy],
            "studio_overruled": overruled,
            "streaming_buyer": chosen_bid.get("studio_name"),
            "streaming_self_distributed": chosen_bid.get("self_distribute", False),
            "festival_buyer": chosen_festival_bid.get("studio_name"),
            "festival_self_released": chosen_festival_bid.get("self_release", False),
            "marketing_push_requested": result.marketing_push_requested,
            "marketing_push_honored": result.marketing_push_honored,
            "rating_band": result.rating_band,
            "rating_stance": result.rating_stance_applied,
            "rating_cut_forced": result.rating_cut_forced,
            "rating_studio_pressure": result.rating_studio_pressure,
            "performance_band": performance_band(result.performance),
            "critic_band": critic_band(result.film_critic_score),
            "critic_score": round(result.film_critic_score),
            "audience_band": audience_band(result.audience_score),
            "release_label": RELEASE_LABELS[actual_strategy],
            "studio_name": STUDIOS[result.studio_id].name,
            "roi_band": roi_band(result.roi),
            "gross_millions": round(result.gross, 1),
            "budget_millions": round(result.budget, 1),
            "marketing_millions": round(result.marketing, 1),
            "roi": round(result.roi, 2),
            "weekly_gross": self._weekly_gross(result, actual_strategy),
            "franchise_installment": franchise_installment,
            "box_office_bonus_millions": round(bonus, 2),
            "box_office_bonus_type": self._box_office_bonus_type if self._box_office_bonus_negotiated else None,
            "box_office_bonus_share_pct": round(self._box_office_bonus_share * 100, 2) if self._box_office_bonus_negotiated else None,
            "merchandising_negotiated": self._merch_negotiated,
            "merchandising_share_pct": round(self._merch_share * 100, 2) if self._merch_negotiated else None,
            "director_note_choice": result.director_note_choice,
            # §3.4 v35 — every number above (critic/audience/gross/roi/marketing) is the real,
            # quality-locked projection: TRUE, but not yet realized. festival_sale_pending tells
            # the caller none of it has landed on Standing/credits/franchise/genre-heat/studio-
            # trust/box-office-bonus yet — that happens for real at expected_release_year's own
            # end_year() call, against whatever the actor's state is by then.
            # §5.4 / §A.7 (R4) — career.py has computed this since landmarks existed and the
            # summary dropped it, so the one genuinely rare, NAMED outcome in the game never
            # reached the player. Nothing else changes: it is reported, not scored.
            "is_landmark": result.is_landmark,
            "festival_sale_pending": result.festival_sale_pending,
            "expected_release_year": self.age() + 1 if result.festival_sale_pending else None,
        }

    def _choose_release_series(self) -> dict:
        """§5.18 — the season-shaped counterpart to choose_release's film path. Expects 6 real
        scenes collected via play_scene() (3 for the premiere, 3 for the finale — see
        episode_labels()); short of that, pads with the neutral default position the same way the
        film path tolerates fewer than 3 (a caller that isn't series-aware still gets a sane,
        if lesser, finale rather than an error).

        No release-strategy question and no box-office bonus here, deliberately: unlike a film, a
        season isn't sold to theaters or shopped for streaming rights after the fact — role.studio
        (already fixed at offer time — a streamer vs. a network deal) already IS the distribution,
        and "box office bonus" (leverage.approvals) is a first-dollar-gross/net-points deal against
        theatrical/streaming receipts, neither of which exists for a season. The real money is
        series.aggregate_season's own license_value, reported below.

        Renewal (role.series_renewable only) is rolled here, once, off the season's own real
        retention/audience numbers (actor.series.renewal_probability) — a renewed season's next
        listing is guaranteed and locked at this exact Role next year (see _guaranteed_listing's
        own "renewed_series" branch), the real trap §9.6 already names for a franchise, not a
        fresh negotiation. Deliberately out of scope this pass: routing a renewed show through the
        Franchise/Indispensability holdout system so a player can fight the quote lock — a real,
        bounded follow-up, not attempted here."""
        scenes = (self._scenes + [_NEUTRAL_SCENE] * 6)[:6]
        premiere_scenes = tuple(scenes[0:3])
        finale_scenes = tuple(scenes[3:6])
        studio = STUDIOS[self._role.studio]
        trust = trust_of(self.state.studio_relations, self._role.studio)

        self.state, result, renewal_chance, retention_summary = accept_and_play_season(
            self.state, self._role, self._prep_choice or "table_work", premiere_scenes, finale_scenes, self.rng,
            orientation_npc_id=self._resolved_orientation_npc_id(),
            orientation_effect=self._resolved_orientation_effect(),
            studio_trust=trust, requested_marketing_push=self._requested_marketing_push,
            requested_rating_stance=self._requested_rating_stance,
        )

        renewed = None
        if renewal_chance is not None:
            renewed = self.rng.random() < renewal_chance
            if renewed:
                self._pending_renewed_series = self._role

        if self._merch_negotiated:
            deal = MerchandisingDeal(franchise_id=self._role.franchise_id, royalty_share=self._merch_share, signed_year=self.age())
            self.state = replace(self.state, merchandising_deals=(*self.state.merchandising_deals, deal))

        extra_role_income = fee_after_approvals(self._role.budget_for_role, self._approvals) if self._role_is_extra_this_year else 0.0
        self._acting_worked_this_year = True
        self._billings_this_year.append(self._role.billing)
        self._pending_bonus_income += extra_role_income
        self._last_result = result
        self._scenes = []
        self._project_in_progress = False  # the project is finished; _role outlives it

        return {
            "n_episodes": self._role.n_episodes,
            "studio_name": studio.name,
            "merchandising_negotiated": self._merch_negotiated,
            "merchandising_share_pct": round(self._merch_share * 100, 2) if self._merch_negotiated else None,
            "marketing_push_requested": result.marketing_push_requested,
            "marketing_push_honored": result.marketing_push_honored,
            "rating_band": result.rating_band,
            "rating_stance": result.rating_stance_applied,
            "rating_cut_forced": result.rating_cut_forced,
            "rating_studio_pressure": result.rating_studio_pressure,
            "performance_band": performance_band(result.performance),
            "critic_band": critic_band(result.film_critic_score),
            "critic_score": round(result.film_critic_score),
            "audience_band": audience_band(result.audience_score),
            "roi_band": roi_band(result.roi),
            "license_value_millions": round(result.gross, 1),
            "budget_millions": round(result.budget, 1),
            "marketing_millions": round(result.marketing, 1),
            "roi": round(result.roi, 2),
            "final_retention_pct": retention_summary["final_retention_pct"],
            "average_retention_pct": retention_summary["average_retention_pct"],
            "renewable": self._role.series_renewable,
            "renewal_chance": round(renewal_chance, 2) if renewal_chance is not None else None,
            "renewed": renewed,
        }

    @staticmethod
    def _weekly_gross(result: ProjectResult, strategy: str) -> list[float] | None:
        if strategy not in (WIDE, LIMITED) or result.gross <= 0:
            return None
        return [round(w, 1) for w in weekly_gross_curve(result.opening, result.legs, weeks=5)]

    # ---- awards (§4.11) — six distinct categories, researched against how real ceremonies
    # actually differ (Academy: Lead/Supporting, no genre split; Globes: Lead splits Drama vs.
    # Musical/Comedy, Supporting doesn't; SAG: Ensemble judges the cast, not one performance;
    # Gotham/Spirit-style bodies: a genuinely easier Breakthrough lane) — see awards/awards.py's
    # own module-level note. -------------------------------------------------------------------
    def awards_campaign_available(self) -> bool:
        return self._last_result is not None and self._last_result.spotlight >= AWARDS_SPOTLIGHT_THRESHOLD

    def available_award_categories(self) -> list[str]:
        """The honest lane(s) your last completed role can campaign in — see
        awards.eligible_performance_categories's own docstring for why this can be more than one
        (Ensemble is always on the list; Breakthrough only for an early-career actor)."""
        if self._last_result is None:
            return []
        r = self._last_result
        return list(eligible_performance_categories(
            r.role.genre, r.role.billing, self.state.actor.credits, is_animation=r.role.is_animation,
        ))

    @staticmethod
    def campaign_spend_options() -> list[tuple[float, str]]:
        """awards.CAMPAIGN_COST_LO/HI's own real range — a genuine tradeoff (run_awards_campaign/
        run_director_awards_campaign both actually deduct this from net worth now) rather than a
        parameter nobody ever set, stuck forever at a default too small to move BuzzScore at all
        before awards._campaign_spend_scaled's own fix."""
        return [
            (CAMPAIGN_COST_LO, f"Modest push — ${CAMPAIGN_COST_LO:.1f}M"),
            (round((CAMPAIGN_COST_LO + CAMPAIGN_COST_HI) / 2, 1), f"Standard campaign — ${round((CAMPAIGN_COST_LO + CAMPAIGN_COST_HI) / 2, 1):.1f}M"),
            (CAMPAIGN_COST_HI, f"Full-court press — ${CAMPAIGN_COST_HI:.1f}M"),
        ]

    def run_awards_campaign(self, category: str, spend_millions: float = 1.0, attempt_category_fraud: bool = False) -> dict:
        """A real BuzzScore campaign, resolved on the spot against a handful of generated
        competitors — not the full multi-year awards-season calendar (out of scope), but a real
        use of awards/awards.py's formulas instead of leaving them unreachable.

        category: one of awards.AWARD_CATEGORIES. Ensemble reads the film (ensemble_buzz_score),
        not your own performance; every other category reads buzz_score as before.

        attempt_category_fraud: §4.11's lead-in-supporting play — a real, player-chosen risk
        (category_fraud()'s own +18 advantage against a 35% chance of getting caught and paying a
        real Notoriety cost). Only meaningful when campaigning SUPPORTING with a lead-billed role
        — the actual "played a lead, campaigned it as supporting" move this constant has always
        described. False (the default) campaigns straight, no advantage, no risk.

        Career history (award_nominations/award_wins) now feeds NarrativeContext for real — before
        this pass those were always 0, which meant "she's due" could never actually fire. Genre and
        role_depth gate every category (awards.apply_award_ceiling), per design/part-09 §9.1's
        genre table and creative-revamp-plan.md §14.3's role-depth gate — a horror film or an
        underwritten part is a real, capped lane, not a fair fight against a drama showcase.

        A win moves exactly one Standing meter by a small, one-time amount (awards.award_win_bonus)
        — Prestige for Lead/Supporting, Affection for Ensemble, Heat for Breakthrough — "a small
        amount of benefit, nothing too significant," never a second system on top of Standing."""
        spend_millions = clamp(spend_millions, CAMPAIGN_COST_LO, CAMPAIGN_COST_HI)
        self.state = replace(self.state, life=replace(
            self.state.life, money=replace(self.state.life.money, net_worth=self.state.life.money.net_worth - spend_millions),
        ))
        r = self._last_result
        actor = self.state.actor
        prestige = actor.standing["prestige"]
        category_advantage = 0.0
        caught = False
        applied_notoriety_delta = 0.0
        if attempt_category_fraud:
            category_advantage, caught, notoriety_delta = category_fraud(self.rng)
            if caught:
                applied_notoriety_delta = notoriety_delta
                standing = actor.standing.copy()
                standing.add("notoriety", notoriety_delta)
                actor = replace(actor, standing=standing)
                self.state = replace(self.state, actor=actor)
        ctx = NarrativeContext(
            prior_nominations=actor.award_nominations, prior_wins=actor.award_wins,
            is_first_nomination=actor.credits <= 3, age=actor.age,
            transformation_flag=r.transformation,
        )
        bonus = narrative_bonus(ctx)
        if category == ENSEMBLE:
            your_buzz = ensemble_buzz_score(r.film_critic_score, r.project_quality, r.spotlight, spend_millions, self.rng)
            comp_spotlight_mean, comp_spotlight_sd = FIELD_COMPETITOR_SPOTLIGHT_MEAN, FIELD_COMPETITOR_SPOTLIGHT_SD
            comp_critic_mean, comp_critic_sd = FIELD_COMPETITOR_CRITIC_MEAN, FIELD_COMPETITOR_CRITIC_SD
        else:
            your_buzz = buzz_score(r.spotlight, r.film_critic_score, spend_millions, prestige, bonus, category_advantage, self.rng)
            if category == BREAKTHROUGH:
                comp_spotlight_mean, comp_spotlight_sd = BREAKTHROUGH_COMPETITOR_SPOTLIGHT_MEAN, BREAKTHROUGH_COMPETITOR_SPOTLIGHT_SD
                comp_critic_mean, comp_critic_sd = BREAKTHROUGH_COMPETITOR_CRITIC_MEAN, BREAKTHROUGH_COMPETITOR_CRITIC_SD
            else:
                comp_spotlight_mean, comp_spotlight_sd = FIELD_COMPETITOR_SPOTLIGHT_MEAN, FIELD_COMPETITOR_SPOTLIGHT_SD
                comp_critic_mean, comp_critic_sd = FIELD_COMPETITOR_CRITIC_MEAN, FIELD_COMPETITOR_CRITIC_SD
        your_buzz = apply_award_ceiling(your_buzz, r.role.genre, r.role.role_depth, category)
        competitors = [
            buzz_score(self.rng.gauss(comp_spotlight_mean, comp_spotlight_sd), self.rng.gauss(comp_critic_mean, comp_critic_sd),
                       self.rng.uniform(0.2, 2.0), self.rng.gauss(50, 20), 0.0, 0.0, self.rng)
            for _ in range(4)
        ]
        won = your_buzz > max(competitors)
        nominated = won or your_buzz > sorted(competitors)[1]
        win_bonus_meter, win_bonus_delta = None, 0.0
        if won:
            win_bonus_meter, win_bonus_delta = award_win_bonus(category)
            standing = self.state.actor.standing.copy()
            standing.add(win_bonus_meter, win_bonus_delta)
            self.state = replace(self.state, actor=replace(self.state.actor, standing=standing))
        self.state = replace(self.state, actor=replace(
            self.state.actor,
            award_nominations=self.state.actor.award_nominations + (1 if nominated else 0),
            award_wins=self.state.actor.award_wins + (1 if won else 0),
        ))
        return {
            "category": category, "won": won, "nominated": nominated, "narrative_bonus": bonus,
            "category_fraud_attempted": attempt_category_fraud, "category_fraud_caught": caught,
            # awards.category_fraud's own Notoriety cost — applied to Standing the instant you're
            # caught, but the magnitude itself never made it back to either UI until now.
            "category_fraud_notoriety_delta": round(applied_notoriety_delta, 1),
            "spend_millions": round(spend_millions, 2),
            # awards.award_win_bonus — a real, one-time Standing bump on a win, applied every time
            # but never named/quantified for the player until now.
            "win_bonus_meter": win_bonus_meter, "win_bonus_delta": round(win_bonus_delta, 1),
        }

    # ---- director awards — same six-category system, judged on director inputs instead of an
    # actor's own Spotlight/Persona, competing against other directors. --------------------------
    def director_awards_campaign_available(self) -> bool:
        return self._last_directed_release is not None and self._last_directed_release.film_critic_score >= AWARDS_SPOTLIGHT_THRESHOLD

    def run_director_awards_campaign(self, spend_millions: float = 1.0) -> dict:
        """DIRECTOR is the only category a director campaigns — Lead/Supporting/Ensemble/
        Breakthrough are all actor-track categories by design (they read Persona/billing/credits,
        none of which a director has); this stays a real, separate, single-category campaign
        rather than force-fitting a director into the actor pool as a sixth flavor of "lead."""
        spend_millions = clamp(spend_millions, CAMPAIGN_COST_LO, CAMPAIGN_COST_HI)
        self.state = replace(self.state, life=replace(
            self.state.life, money=replace(self.state.life.money, net_worth=self.state.life.money.net_worth - spend_millions),
        ))
        snapshot = self._last_directed_release
        d = self.state.director
        director_input = (
            skill.VISION_WEIGHT * d.attrs.vision + skill.COMMAND_WEIGHT * d.attrs.command + skill.CRAFT_WEIGHT * d.attrs.craft
        )
        prestige = d.standing["prestige"]
        your_buzz = buzz_score(director_input, snapshot.film_critic_score, spend_millions, prestige, 0.0, 0.0, self.rng)
        your_buzz = apply_award_ceiling(your_buzz, snapshot.genre, "standard")
        competitors = [
            buzz_score(self.rng.gauss(FIELD_COMPETITOR_SPOTLIGHT_MEAN, FIELD_COMPETITOR_SPOTLIGHT_SD),
                       self.rng.gauss(FIELD_COMPETITOR_CRITIC_MEAN, FIELD_COMPETITOR_CRITIC_SD),
                       self.rng.uniform(0.2, 2.0), self.rng.gauss(50, 20), 0.0, 0.0, self.rng)
            for _ in range(4)
        ]
        won = your_buzz > max(competitors)
        nominated = won or your_buzz > sorted(competitors)[1]
        win_bonus_meter, win_bonus_delta = None, 0.0
        if won:
            win_bonus_meter, win_bonus_delta = award_win_bonus(DIRECTOR)
            standing = d.standing.copy()
            standing.add(win_bonus_meter, win_bonus_delta)
            self.state = replace(self.state, director=replace(d, standing=standing))
        # One campaign per film: unlike the acting track (which naturally gets a fresh
        # ProjectResult almost every year), a director can spend several years developing the
        # next one — director_awards_campaign_available() would otherwise keep reading this same
        # snapshot as "eligible" and let the same finished film win or get nominated over and
        # over, once per year, until a new film actually wraps. Clearing it here means a real new
        # release is required before the next campaign, the same one-shot-per-film rule the
        # awards system is meant to enforce.
        self._last_directed_release = None
        return {
            "category": DIRECTOR, "won": won, "nominated": nominated, "spend_millions": round(spend_millions, 2),
            "win_bonus_meter": win_bonus_meter, "win_bonus_delta": round(win_bonus_delta, 1),
        }
