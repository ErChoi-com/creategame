"""design/part-06-leverage.md §6.3-6.6 — approvals, indispensability, and franchise influence.

A mixin of the Session façade (see session/__init__.py). Same contract as the whole
façade: plain method calls in, plain data out — no engine dataclass crosses it.
"""
from __future__ import annotations

from dataclasses import replace

from callback.engine.actor.standing import standing_score
from callback.engine.actor.studios import STUDIOS
from callback.engine.leverage.approvals import (
    BOX_OFFICE_BONUS_TYPES,
    can_negotiate_approvals,
    can_negotiate_box_office_bonus,
    fee_after_approvals,
    negotiated_bonus_share,
)
from callback.engine.leverage.indispensability import recast_cost, resolve_holdout
from callback.engine.leverage.merchandising import (
    annual_royalty_payout,
    can_negotiate_merchandising,
    negotiated_merch_share,
)
from callback.engine.leverage.multi_picture_deal import (
    BREAK_NOTORIETY_PENALTY,
    MULTI_PICTURE_MAX_FILMS,
    MULTI_PICTURE_MIN_FILMS,
    MULTI_PICTURE_MIN_STANDING,
    deal_terms,
    sign_deal,
)
from callback.engine.simulation._director import PLAYER_DIRECTOR_ID
from callback.engine.simulation._franchises import (
    FRANCHISE_INDISPENSABILITY_HOLDOUT_THRESHOLD,
    REBOOT_MIN_DORMANT_YEARS,
    WRITEOUT_HOLDOUT_NOTORIETY_DISCOUNT,
    apply_exit,
    create_spinoff_entry,
    describe_personality,
    dormancy_fade,
    franchise_buyout_cost,
    reboot_probability,
    revival_share,
    spinoff_available as _spinoff_available,
    studio_protectiveness,
)
from callback.engine.simulation.bands import audience_band, critic_band

from callback.engine.simulation.session._base import STANDING_WEIGHTS
class LeverageMixin:
    """design/part-06-leverage.md §6.3-6.6 — approvals, indispensability, and franchise influence."""

    # ---- franchises (design §9.5's sequel-value curve + §6.4-6.5's Indispensability holdout) --
    def franchise_status(self) -> list[dict]:
        return [
            {
                "id": f.franchise_id,
                "genre": f.genre,
                "studio_name": STUDIOS[f.studio_id].name,
                "installments": f.installments_starred,
                "indispensability": round(f.indispensability, 1),
                "recast_cost_millions": round(recast_cost(f.indispensability), 2),  # the cost to
                # swap the ACTOR off this franchise (leverage.indispensability.recast_cost) — a
                # personnel cost, distinct from buyout_cost_millions below.
                "trailing_gross_millions": round(f.trailing_gross, 1),
                # v34 — what the PROPERTY itself is worth: franchise_buyout_cost, priced off the
                # franchise's own real recent earnings (trailing_gross) and how protective the
                # studio is of it (studio_protectiveness), not off Indispensability at all. What
                # start_directing_project's own self-financed buyout gate actually charges.
                "buyout_cost_millions": round(franchise_buyout_cost(f.trailing_gross, studio_protectiveness(f)), 1),
                # A real playtesting finding, not a design-doc original: True until someone
                # actually pays the buyout above — start_directing_project's own self_financed=True
                # gate — to buy the whole franchise out of studio hands rather than to swap one
                # actor off it (recast_cost_millions, a different number, above).
                "owned_by_studio": f.owned_by_studio,
                "you_are_current_lead": f.you_are_current_lead,
                # v41 — what sets this franchise apart, in plain words (empty = unremarkable).
                "personality": describe_personality(f),
                "exit_type": f.exit_type,  # "recast", "written_out", or None while still active
                "exit_year": f.exit_year,
                # Only meaningful once you've left — a real, live "how's it doing without me" read:
                # the audience score frozen the moment you left vs. wherever it's drifted to since,
                # off-screen (simulation._franchises.advance_franchises_without_you).
                "audience_score_at_exit": (
                    round(f.audience_score_at_exit, 1) if f.audience_score_at_exit is not None else None
                ),
                "audience_score_now": round(f.prior_audience_score, 1) if not f.you_are_current_lead else None,
            }
            for f in self.state.franchises.values()
        ]

    def pending_festival_sale_status(self) -> list[dict]:
        """§3.4 v35 — every festival submission sold to an outside buyer but not yet released:
        real, projected numbers (fixed at sale time), plus how many years out the actual theatrical
        release is. Empty once resolve_due_festival_sales() files it into filmography for real."""
        return [
            {
                "genre": sale.result.role.genre,
                "billing": sale.result.role.billing,
                "buyer_studio_name": STUDIOS[sale.buyer_studio_id].name,
                "sale_year": sale.sale_year,
                "expected_release_year": sale.sale_year + 1,
                "critic_band": critic_band(sale.result.film_critic_score),
                "audience_band": audience_band(sale.result.audience_score),
                "projected_gross_millions": round(sale.result.gross, 1),
                "projected_roi": round(sale.result.roi, 2),
                "franchise_id": sale.result.role.franchise_id,
            }
            for sale in self.state.pending_festival_sales
        ]

    def directing_franchise_options(self) -> list[dict]:
        """v27 — directors now pitch sequels off the SAME shared franchises pool the actor track
        already uses (design/part-09's own sequel-value curve), not a second system. Same
        eligibility bar maybe_attach_franchise already applies to the acting side: not dormant too
        long, and still led by whoever's currently attached (a franchise you were recast/written
        out of as an actor is still visible here if a director never held it in the first place —
        franchises don't distinguish who's "in" them by role type, only by continuity)."""
        current_year = self.age()
        return [
            {
                "id": f.franchise_id, "genre": f.genre, "installment_number": f.installments_starred + 1,
                "prior_audience_score": round(f.prior_audience_score, 1),
                "years_since_last": current_year - f.last_installment_year,
                "you_directed_the_last_one": f.last_director_npc_id == PLAYER_DIRECTOR_ID,
            }
            for f in self.state.franchises.values()
            if dormancy_fade(current_year - f.last_installment_year, f.staying_power) > 0.0
        ]

    # ---- directing: reboots (compartmentalized from directing_franchise_options' ordinary
    # sequel pitch above — a retired property, not an active one) --------------------------------
    def directing_reboot_options(self) -> list[dict]:
        """Retired franchises (simulation.full_career's own retired_franchises archive —
        decay_dormant_franchises' one-way "fades to nothing" arc) real enough to pitch a comeback
        for. Same REBOOT_MIN_DORMANT_YEARS floor the background yearly roll (resolve_reboots)
        already uses — nothing that only just ended is eligible."""
        current_year = self.age()
        return [
            {
                "franchise_id": fid, "genre": f.genre,
                "years_dormant": current_year - (f.retired_year if f.retired_year is not None else current_year),
                "peak_indispensability": round(f.peak_indispensability, 1),
            }
            for fid, f in self.state.retired_franchises.items()
            if current_year - (f.retired_year if f.retired_year is not None else current_year) >= REBOOT_MIN_DORMANT_YEARS
        ]

    def pitch_reboot(self, franchise_id: str) -> bool:
        """A real ask, not a guarantee — rolls the SAME reboot_probability the background yearly
        check already uses (years dormant + the property's own peak_indispensability), just fired
        on demand instead of silently once a year. On success, revives it with the same partial-
        value shape resolve_reboots' own background revival already uses (never full peak value —
        a real, partial second life) and it's immediately pitchable via start_directing_project
        (franchise_id=...). Returns whether the studio actually said yes."""
        f = self.state.retired_franchises.get(franchise_id)
        if f is None:
            return False
        current_year = self.age()
        years_dormant = current_year - (f.retired_year if f.retired_year is not None else current_year)
        if self.rng.random() >= reboot_probability(years_dormant, f.peak_indispensability, f.reboot_appeal):
            return False
        revived = replace(
            f, indispensability=f.peak_indispensability * revival_share(self.rng),
            last_installment_year=current_year, retired_year=None, you_are_current_lead=True,
            exit_type=None, exit_year=None, audience_score_at_exit=None,
        )
        self.state = replace(
            self.state,
            franchises={**self.state.franchises, franchise_id: revived},
            retired_franchises={k: v for k, v in self.state.retired_franchises.items() if k != franchise_id},
        )
        return True

    # ---- directing: spin-offs (compartmentalized from the actor track's own spinoff_options/
    # launch_spinoff above — a director's own pitch, not gated on who's still playing the lead) ---
    def directing_spinoff_options(self) -> list[dict]:
        """Same SPINOFF_INDISPENSABILITY_THRESHOLD bar the actor path's spinoff_available() uses,
        deliberately WITHOUT that path's you_are_current_lead gate — spinning off a popular side
        element is the director's own creative pitch, not contingent on whether the original
        actor still holds the lead role."""
        return [
            {"franchise_id": fid, "genre": f.genre, "indispensability": round(f.indispensability, 1)}
            for fid, f in self.state.franchises.items() if f.indispensability >= f.spinoff_bar
        ]

    def launch_directing_spinoff(self, franchise_id: str) -> str | None:
        """Creates the new franchise immediately (seeded off the parent's own indispensability —
        simulation._franchises.create_spinoff_entry, the same real head-start the actor path's own
        launch_spinoff already gives) and returns its id — pitch it directly with
        start_directing_project(franchise_id=...), no separate guaranteed-offer step needed the
        way the actor path requires (a director pitches, they aren't cast)."""
        parent = self.state.franchises.get(franchise_id)
        if parent is None or parent.indispensability < parent.spinoff_bar:
            return None
        new_id = f"fr_dspinoff_{self.rng.randrange(10**6):06d}"
        entry = create_spinoff_entry(parent, new_id, current_year=self.age())
        self.state = replace(self.state, franchises={**self.state.franchises, new_id: entry})
        return new_id

    def merchandising_status(self) -> list[dict]:
        """Every active merchandising royalty stream (leverage/merchandising.py) and what it's
        actually paying this year — reads the franchise's own current indispensability fresh, so
        a fading property's own number here fades right along with it, and a reboot's own spike
        shows up here automatically, with no special-casing needed."""
        result = []
        for deal in self.state.merchandising_deals:
            f = self.state.franchises.get(deal.franchise_id)
            indispensability_now = f.indispensability if f is not None else 0.0
            result.append({
                "franchise_id": deal.franchise_id,
                "royalty_share_pct": round(deal.royalty_share * 100, 2),
                "signed_year": deal.signed_year,
                "still_active": f is not None,
                "this_years_payout_millions": round(annual_royalty_payout(deal.royalty_share, indispensability_now), 3),
            })
        return result

    def holdout_available(self) -> bool:
        """True only right after accept()-ing a sequel (installment 2+) to a franchise you've
        built real Indispensability in — a brand-new franchise's part 1 has nothing to hold out
        for yet."""
        if self._role is None or not self._role.franchise_id or self._role.installment_number <= 1:
            return False
        f = self.state.franchises.get(self._role.franchise_id)
        return f is not None and f.indispensability >= FRANCHISE_INDISPENSABILITY_HOLDOUT_THRESHOLD

    @staticmethod
    def holdout_posture_options() -> list[tuple[str, str]]:
        return [
            ("public", "Go to the trades — real pressure, but a failed ask gets ugly in public."),
            ("quiet", "Have your agent ask quietly — smaller odds and a lower ceiling, but a no barely makes noise."),
        ]

    def request_holdout(self, posture: str = "public") -> dict:
        """Leverage's real Indispensability holdout (§6.5): they either pay a raise, recast the
        part out from under you (the project doesn't happen this year, and you lose the
        franchise), or call your bluff and proceed at the original terms. posture (see
        holdout_posture_options()) is the real ask behind that same roll — see leverage.
        indispensability.resolve_holdout's own docstring for exactly what it trades.

        Raises if there is nothing to hold out for — check holdout_available() first, the same way
        audition() asks a caller to check can_audition. Without this the two failure modes were a
        bare KeyError (a role with no franchise) and an AttributeError (no role at all), neither of
        which names the check that was skipped."""
        if not self.holdout_available():
            raise ValueError("nothing to hold out for on this role — check holdout_available() first")
        f = self.state.franchises[self._role.franchise_id]
        outcome = resolve_holdout(f.indispensability, f.prior_holdouts, self.rng, studio_protectiveness(f), posture)

        franchises = dict(self.state.franchises)
        franchises[f.franchise_id] = replace(f, prior_holdouts=f.prior_holdouts + 1)

        proceeds = True
        applied_notoriety_delta = 0.0
        exit_type = None
        merchandising_deals = self.state.merchandising_deals
        if outcome.they_paid:
            self._role = replace(self._role, budget_for_role=self._role.budget_for_role * outcome.raise_multiplier)
        elif outcome.recast:
            proceeds = False
            # The franchise doesn't end here — it continues without you (simulation._franchises.
            # apply_exit/advance_franchises_without_you), the same "the studio owns the property"
            # logic a declined sequel resolves through too. apply_exit itself rolls which of the two
            # real outcomes this becomes (recast vs written out) off the character's own identity —
            # this branch just knows the part isn't yours anymore, not which shape that takes. Any
            # royalty stream tied to it ends here either way — a merchandising deal was negotiated
            # off your own likeness/portrayal, not the character in the abstract.
            exited = apply_exit(f, self.age(), self.rng, is_animation=self._role.is_animation)
            franchises[f.franchise_id] = exited
            merchandising_deals = tuple(d for d in merchandising_deals if d.franchise_id != f.franchise_id)
            standing = self.state.actor.standing.copy()
            # resolve_holdout's own notoriety_delta reads as "the failed negotiation became public"
            # — real regardless of outcome, but a quiet write-out generates far less of a stir than
            # a visible recast, so it's discounted rather than dropped.
            exit_type = exited.exit_type
            applied_notoriety_delta = (
                outcome.notoriety_delta if exited.exit_type == "recast"
                else outcome.notoriety_delta * WRITEOUT_HOLDOUT_NOTORIETY_DISCOUNT
            )
            standing.add("notoriety", applied_notoriety_delta)
            self.state = replace(self.state, actor=replace(self.state.actor, standing=standing))

        self.state = replace(self.state, franchises=franchises, merchandising_deals=merchandising_deals)
        if not proceeds:
            self._role = None  # no project this year — the year still advances via end_year()
            self._project_in_progress = False

        return {
            "paid": outcome.they_paid,
            "recast": outcome.recast,
            "raise_multiplier": round(outcome.raise_multiplier, 2),
            "proceeds": proceeds,
            # applied_notoriety_delta was computed and applied to Standing on every recast (real,
            # regardless of the message's tone) but had no way to reach the player until now.
            "notoriety_delta": round(applied_notoriety_delta, 1),
            "exit_type": exit_type,
        }

    # ---- spin-offs — a franchise character indispensable enough earns its own new property ----
    def spinoff_options(self) -> list[dict]:
        """Franchises real enough to spin off — indispensability alone gates it (see genre.
        franchise/leverage.indispensability): a character the audience can't imagine the franchise
        without is exactly the one a studio will bankroll a new property around."""
        return [
            {
                "franchise_id": fid,
                "genre": f.genre,
                "studio_name": STUDIOS[f.studio_id].name,
                "indispensability": round(f.indispensability, 1),
            }
            for fid, f in self.state.franchises.items() if _spinoff_available(f)
        ]

    def launch_spinoff(self, franchise_id: str) -> str:
        """Creates the new franchise immediately (seeded with a real head-start audience bonus off
        the parent's own indispensability — see simulation._franchises.create_spinoff_entry) and
        guarantees its first installment shows up on next year's offer_board()."""
        parent = self.state.franchises[franchise_id]
        new_id = f"fr_spinoff_{self.rng.randrange(10**6):06d}"
        entry = create_spinoff_entry(parent, new_id, current_year=self.age())
        self.state = replace(self.state, franchises={**self.state.franchises, new_id: entry})
        self._pending_spinoff_franchise_id = new_id
        return f"You pitch a spin-off out of {parent.genre} — {STUDIOS[parent.studio_id].name} bites."

    # ---- multi-picture deals — future terms, not just this project's --------------------------
    def multi_picture_deal_available(self) -> bool:
        """Only offerable right after accepting a role — the deal is with that role's own
        financing studio — and only once, not stacked on top of an already-signed deal."""
        if self._role is None or self.state.multi_picture_deal is not None:
            return False
        return standing_score(self.state.actor.standing) >= MULTI_PICTURE_MIN_STANDING

    def multi_picture_deal_terms(self, film_count: int) -> dict:
        """A preview, not a commitment — call sign_multi_picture_deal() to actually take it."""
        film_count = max(MULTI_PICTURE_MIN_FILMS, min(film_count, MULTI_PICTURE_MAX_FILMS))
        quote_value = self.state.actor.quote_value()
        per_film, total = deal_terms(quote_value, film_count)
        return {
            "studio_name": STUDIOS[self._role.studio].name,
            "films": film_count,
            "per_film_budget_millions": round(per_film, 2),
            "total_value_millions": round(total, 2),
        }

    def sign_multi_picture_deal(self, film_count: int) -> dict:
        """Locks in a guaranteed floor budget across film_count future films with this role's own
        studio — trading the freedom to negotiate project-by-project for real security. Each film
        appears as a guaranteed listing on a future offer_board() until the deal is worked off (see
        _guaranteed_listing()); walking away early costs real notoriety (break_multi_picture_deal
        ())."""
        film_count = max(MULTI_PICTURE_MIN_FILMS, min(film_count, MULTI_PICTURE_MAX_FILMS))
        quote_value = self.state.actor.quote_value()
        deal = sign_deal(self._role.studio, quote_value, film_count, current_year=self.age())
        self.state = replace(self.state, multi_picture_deal=deal)
        return {
            "studio_name": STUDIOS[deal.studio_id].name,
            "films": deal.films_remaining,
            "per_film_budget_millions": round(deal.guaranteed_budget_millions, 2),
        }

    def multi_picture_deal_status(self) -> dict | None:
        deal = self.state.multi_picture_deal
        if deal is None:
            return None
        return {
            "studio_name": STUDIOS[deal.studio_id].name,
            "films_remaining": deal.films_remaining,
            "guaranteed_budget_millions": round(deal.guaranteed_budget_millions, 2),
        }

    def break_multi_picture_deal(self) -> str:
        """A real exit, not a free one — the studio remembers, the same asymmetric-trust read
        simulation._relationships.py already applies elsewhere."""
        deal = self.state.multi_picture_deal
        if deal is None:
            return "No deal to break."
        standing = self.state.actor.standing.copy()
        standing.add("notoriety", BREAK_NOTORIETY_PENALTY)
        self.state = replace(self.state, multi_picture_deal=None, actor=replace(self.state.actor, standing=standing))
        # BREAK_NOTORIETY_PENALTY was always applied to Standing here — the message just never
        # said so, leaving the player to feel the hit with no idea where it came from.
        return (f"You walk away from {STUDIOS[deal.studio_id].name}'s deal early — word gets "
                f"around (Notoriety +{BREAK_NOTORIETY_PENALTY:.0f}).")

    # ---- the deal -----------------------------------------------------------------------------
    def approvals_available(self) -> bool:
        sc = self.state.actor.standing.weighted_score(STANDING_WEIGHTS)
        return can_negotiate_approvals(sc)

    def box_office_bonus_available(self, bonus_type: str = "net_points") -> bool:
        """§6.5 v21 — two real deal shapes, two real bars. "net_points" (the default — nothing
        pays out until the studio's recouped its own break-even, then a real share of the actual
        profit) needs the same Standing this always asked for; "first_dollar_gross" (paid on raw
        gross from dollar one, whether the film ever turns a profit or not — real risk the studio
        eats) is the rarer ask and needs a real Standing far above it."""
        sc = self.state.actor.standing.weighted_score(STANDING_WEIGHTS)
        return can_negotiate_box_office_bonus(sc, bonus_type)

    @staticmethod
    def box_office_bonus_type_options() -> list[tuple[str, str]]:
        return [
            ("net_points", "Net points — a real share of actual profit, but only once the studio's been made whole"),
            ("first_dollar_gross", "First-dollar gross — paid from dollar one regardless of profit, a rarer ask"),
        ]

    def merchandising_available(self) -> bool:
        """leverage/merchandising.py — only ever on the table for an animated franchise role
        (real toy-shelf merchandising, not live action's own rarer licensing shape) with the
        Standing to ask for a real cut of it."""
        if self._role is None or not self._role.is_animation or not self._role.franchise_id:
            return False
        sc = self.state.actor.standing.weighted_score(STANDING_WEIGHTS)
        return can_negotiate_merchandising(sc)

    def choose_deal(
        self, want_approvals: bool, want_box_office_bonus: bool = False, bonus_type: str = "net_points",
        want_merchandising: bool = False,
    ) -> float | None:
        bonus_type = bonus_type if bonus_type in BOX_OFFICE_BONUS_TYPES else "net_points"
        # A box-office bonus is a first-dollar-gross/net-points deal against theatrical/streaming
        # receipts — neither exists for a season (see _choose_release_series's own docstring), so
        # it's never actually on the table here regardless of Standing.
        self._box_office_bonus_negotiated = want_box_office_bonus and not self.is_series() and self.box_office_bonus_available(bonus_type)
        self._box_office_bonus_type = bonus_type
        if self._box_office_bonus_negotiated:
            # The real percentage is negotiated once, right now — never re-rolled at payout time.
            # Two separate axes: box_office_bonus_available() already gated whether this deal
            # shape is on the table at all; this is what share you actually land within it.
            leverage = standing_score(self.state.actor.standing) / 100.0
            self._box_office_bonus_share = negotiated_bonus_share(bonus_type, leverage, self.rng)
        else:
            self._box_office_bonus_share = 0.0

        self._merch_negotiated = want_merchandising and self.merchandising_available()
        if self._merch_negotiated:
            leverage = standing_score(self.state.actor.standing) / 100.0
            existing = self.state.franchises.get(self._role.franchise_id)
            protectiveness = studio_protectiveness(existing) if existing is not None else 0.0
            self._merch_share = negotiated_merch_share(leverage, protectiveness, self.rng)
        else:
            self._merch_share = 0.0

        if want_approvals and self.approvals_available():
            self._approvals = frozenset({"script", "costar"})
            return round(fee_after_approvals(self._role.budget_for_role, self._approvals), 2)
        self._approvals = frozenset()
        return None
