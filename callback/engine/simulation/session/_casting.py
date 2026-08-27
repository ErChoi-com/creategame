"""design/part-04-the-actor.md §4.4-4.5 — the Offer Board, casting, auditions, and the Deal.

A mixin of the Session façade (see session/__init__.py). Same contract as the whole
façade: plain method calls in, plain data out — no engine dataclass crosses it.
"""
from __future__ import annotations

from dataclasses import replace

from callback.engine.actor.offers import (
    Role,
    in_lane,
    is_breaking_type,
    median_by_stature,
    negotiate_fee_outcome,
    offer_probability,
    quarters_for_role,
    resolve_casting_path,
    sample_budget_millions,
    sample_role,
    type_break_difficulty_tax,
)
from callback.engine.actor.rating import RATING_RELEASE_AS_SHOT
from callback.engine.actor.standing import standing_score
from callback.engine.actor.studios import STUDIOS
from callback.engine.core.util import clamp
from callback.engine.leverage.catalogue import (
    PACKAGE_CANDIDATE_POOL,
    PACKAGE_OFFER_FEE_SHARE,
    agent_application_boost,
    application_fatigue_tax,
    can_package,
    fatigue_band,
    scarcity_return_bonus,
)
from callback.engine.leverage.multi_picture_deal import fulfill_one
from callback.engine.simulation._backgrounds import BACKGROUND_TABLE, REGIONAL_STAGE_START_AGE
from callback.engine.simulation._relationships import (
    NEGOTIATION_ACCEPT_TRUST_BONUS,
    bump_trust,
    trust_band,
    trust_of,
    utility_bonus_from_trust,
)
from callback.engine.simulation.bands import (
    band,
    buzz_band,
    critic_band,
    demand_band,
    franchise_scale_band,
    relationship_band,
    roi_band,
    standing_band,
)
from callback.engine.simulation.career import generate_palette
from callback.engine.simulation.full_career import (
    decline_and_resolve,
    new_full_state,
    offer_this_year,
    utility_for,
)
from callback.engine.world.genre_cycle import genre_demand as world_genre_demand
from callback.engine.world.guild import scale_fee

from callback.engine.simulation.session._base import (
    AFFINITY_KNOWN_THRESHOLD,
    AUDITION_BAR_BANDS,
    BUZZ_NOISE_SD,
    CALLBACK_MIN_PROBABILITY,
    DIRECTOR_ATTACH_CHANCE,
    OFFER_BOARD_GENERATE_MORE_BATCH,
    OFFER_BOARD_MAX_LISTINGS,
    OFFER_BOARD_MIN_LISTINGS,
    QUARTERS_PER_YEAR,
    STANDING_WEIGHTS,
    _typecasting_note,
    _with_attr_overrides,
)
class CastingMixin:
    """design/part-04-the-actor.md §4.4-4.5 — the Offer Board, casting, auditions, and the Deal."""

    # ---- character creation ----------------------------------------------------------------
    @staticmethod
    def background_options() -> list[tuple[str, str, str]]:
        """(key, name, tagline)."""
        return [(k, v[0], v[1]) for k, v in BACKGROUND_TABLE.items()]

    @staticmethod
    def ambition_options() -> list[tuple[str, str]]:
        return [
            ("work", "The Work"), ("prize", "The Prize"), ("fortune", "The Fortune"),
            ("run", "The Run"), ("franchise", "The Franchise"), ("voice", "The Voice"),
        ]

    def start(self, background_key: str, ambition_key: str, actor_attrs: dict[str, float] | None = None) -> str:
        """`actor_attrs` is an optional playtesting/balance-tooling override — a dict of
        `Attributes` field names (craft/instinct/presence/physicality/look/resilience) to
        override — layered onto the chosen background's own starting `Attributes`. `None` (the
        default) is exactly today's background-driven behavior."""
        name, _, attrs, money = BACKGROUND_TABLE.get(background_key, BACKGROUND_TABLE["conservatory"])
        start_age = REGIONAL_STAGE_START_AGE if background_key == "regional_stage" else 22
        # Kept because a career's LENGTH is not derivable from age alone: regional stage starts at
        # thirty-three, so "years in" and "how old are you" are different questions.
        self._start_age = start_age

        state = new_full_state(self.rng, start_age=start_age)
        attrs = _with_attr_overrides(attrs, actor_attrs)
        state = replace(state, actor=replace(state.actor, attrs=attrs))
        if money is not None:
            state = replace(state, life=replace(state.life, money=money))
        self.state = state
        # The key as well as the label: design/part-03's Ambition is the one explicit "what do you
        # want" the game asks, and ambition_status() reads a career back against it. A display
        # string alone cannot be keyed on.
        self.ambition_key = ambition_key if ambition_key in dict(self.ambition_options()) else "work"
        self.ambition = dict(self.ambition_options())[self.ambition_key]
        return f"You are, at heart, {name}. You're chasing {self.ambition}."

    # ---- the offer board ------------------------------------------------------------------
    def offer_board(self, size: int | None = None) -> list[dict]:
        """A real multi-listing board (§4.4's own vision) rather than a single yearly roll — the
        engine's role generator (actor/offers.sample_role) isn't Standing-aware yet, so procedurally
        generating a lot of listings per year is this pass's mitigation: more looks at the dice, not
        a smarter die. size=None picks a procedurally varying board (at least
        OFFER_BOARD_MIN_LISTINGS) each year. Resets the board — call this once per year, then
        generate_more_listings() if that isn't enough."""
        n = size if size is not None else self.rng.randint(OFFER_BOARD_MIN_LISTINGS, OFFER_BOARD_MAX_LISTINGS)
        # leverage.catalogue.scarcity_return_bonus — the payoff for having gone quiet: a real
        # quality/fee bump on the first board generated since, spent the instant this board is
        # built rather than lingering (scarcity is a "the town missed you" spike, not a standing
        # buff you'd want banked indefinitely).
        lev = self.state.leverage
        self._scarcity_bonus = scarcity_return_bonus(lev.scarcity) if lev.scarcity > 0 else (0.0, 1.0)
        if lev.scarcity > 0:
            self.state = replace(self.state, leverage=replace(lev, scarcity=0.0))
        self._board = []
        self._board_would_offer = []
        self._board_utility = []
        self._board_difficulty = []
        self._negotiated = []
        self._callback_used = []
        self._applications_this_year = 0
        self._guaranteed_index = None
        self._guaranteed_source = None
        # v29 — offer_board() is documented as "call this once per year," so it's the other valid
        # reset point for the same per-year role-acceptance tracking end_year() resets (accept()'s
        # own note) — a caller that calls it again without an intervening end_year() (some tests
        # do, to simulate several quick projects without modeling the calendar) still gets a fresh
        # acceptance context rather than an accumulating quarters count that was never really spent
        # across real, separate years.
        self._actor_quarters_this_year = 0
        self._roles_accepted_this_year = 0
        self._role_is_extra_this_year = False
        self._accepted_indices_this_year = []
        self._billings_this_year = []
        listings = []
        guaranteed = self._guaranteed_listing()
        if guaranteed is not None:
            listings.append(guaranteed)
            n = max(n - 1, 0)
        listings.extend(self._generate_listings(n))
        return listings

    # ---- §6.6 "Ask your agency to package" ------------------------------------------------------
    def package_offer_status(self) -> dict:
        """Whether the agency will make the call, and if not, why not.

        01 rule 2 — a locked action is shown WITH its reason, never merely absent, so this always
        returns a real sentence rather than the caller having to invent one from a bare False."""
        tier = self.state.leverage.agent_tier
        commission = self.state.leverage.package_commission
        if not can_package(tier):
            reason = ("Packaging is something only a powerhouse agency does. "
                      f"Yours is {tier.replace('_', ' ')}.")
        elif self._packaged_this_year:
            reason = "You've already had them make that call this year."
        elif self._project_in_progress:
            reason = "You're on a picture. Finish it."
        else:
            reason = ""
        return {
            "available": reason == "",
            "reason": reason,
            "agent_tier": tier,
            "fee_share": PACKAGE_OFFER_FEE_SHARE,
            "commission_active": commission > 0.0,
            "commission": commission,
        }

    def request_package_offer(self) -> dict:
        """Have your agency package you into a part: a guaranteed offer, no audition, 15% forever.

        The part is the MEDIAN of what you could get — actor.offers.median_by_stature over a pool
        of PACKAGE_CANDIDATE_POOL roles drawn from the same generator the offer board uses, so the
        pool is already scaled to your Standing (offer_this_year passes actor_leverage). It is not
        a favour and it is not a punishment: it is the middle of your own range, which is exactly
        what an agency that knows your quote would actually send you. Chasing the top of that range
        is still the audition game; this is the one that always answers.

        The 15% is permanent and it is the whole price — see leverage.catalogue.LeverageState.
        package_commission. It is charged once, on the first package: an agency that already takes
        a cut of everything does not take a second one for the next call.
        """
        status = self.package_offer_status()
        if not status["available"]:
            raise ValueError(status["reason"])

        pool = [offer_this_year(self.state, self.rng) for _ in range(PACKAGE_CANDIDATE_POOL)]
        role = self._maybe_attach_director(median_by_stature(pool))

        index = len(self._board)
        self._board.append(role)
        self._board_would_offer.append(True)   # guaranteed: there is no roll to make
        self._board_utility.append(None)
        self._board_difficulty.append(None)
        self._negotiated.append(False)         # the fee is still yours to argue; the JOB is the gift
        self._callback_used.append(True)       # nothing to be called back for
        self._packaged_this_year = True

        first_time = self.state.leverage.package_commission <= 0.0
        if first_time:
            self.state = replace(
                self.state,
                leverage=replace(self.state.leverage, package_commission=PACKAGE_OFFER_FEE_SHARE),
            )
        studio = STUDIOS[role.studio]
        return {
            "index": index,
            "genre": role.genre,
            "billing": role.billing,
            "budget_millions": round(role.film_budget_millions, 2),
            "fee_millions": round(role.budget_for_role, 2),
            "studio_name": studio.name,
            "studio_tagline": studio.tagline,
            "union": role.union,
            "candidates_read": PACKAGE_CANDIDATE_POOL,
            "commission_started": first_time,
            "commission": self.state.leverage.package_commission,
            **self._listing_extra_fields(role),
        }

    def generate_more_listings(self, count: int = OFFER_BOARD_GENERATE_MORE_BATCH) -> list[dict]:
        """Appends more listings to the current board rather than replacing it — the offer board
        isn't capped; there's always another audition to generate if the player wants to keep
        looking. Returns only the newly generated listings (their index continues the board's)."""
        return self._generate_listings(count)

    def _maybe_attach_director(self, role: Role) -> Role:
        """§4.4 v17 — with real, not-guaranteed odds, a listing already has a tracked Rolodex
        director on it rather than an unfamiliar one. Doesn't invent new NPC-director modeling —
        the "info" a player gets on a known director is exactly the same relationship/trust data
        director_relationship_status() already tracks; an unfamiliar one stays genuinely unknown."""
        directors = [n for n in self.state.rolodex.tracked() if n.npc_type == "director"]
        if not directors or self.rng.random() >= DIRECTOR_ATTACH_CHANCE:
            return role
        pick = self.rng.choice(directors)
        return replace(role, director_npc_id=pick.npc_id)

    def _director_tag(self, role: Role) -> dict:
        if role.director_npc_id is None:
            return {"id": None, "known": False, "relationship": None}
        npc = self.state.rolodex.npcs.get(role.director_npc_id)
        return {
            "id": role.director_npc_id, "known": True,
            "relationship": relationship_band(npc.relationship_state) if npc is not None else None,
        }

    def _listing_extra_fields(self, role: Role) -> dict:
        """The fields shared by both _generate_listings and _guaranteed_listing — every real
        signal now available before a player has to decide, all bands, never a raw number."""
        persona = self.state.actor.persona
        return {
            "secondary_genre": role.secondary_genre,  # design/part-09 §9.2 — None for a normal
            # single-genre listing; set, this is a hybrid ("sci-fi horror") and the player should
            # see both genre tags together, not just the primary one.
            "demand_band": demand_band(world_genre_demand(self.state.genre_heat, role.genre)),
            "buzz_band": buzz_band(clamp(role.latent_quality + self.rng.gauss(0.0, BUZZ_NOISE_SD), 0.0, 100.0)),
            "source_material_popularity": role.source_material_popularity,
            "franchise_scale": franchise_scale_band(role.installment_number),
            "director": self._director_tag(role),
            "project_type": role.project_type,
            "n_episodes": role.n_episodes,
            "series_renewable": role.series_renewable,
            "is_animation": role.is_animation,
            # Typecasting, made legible instead of a hidden number moving the odds underneath —
            # actor.persona/actor.offers's own real mechanics, surfaced so the player can read why
            # one listing is easier or harder than another before deciding.
            "in_your_lane": in_lane(persona, role),
            "breaking_type": is_breaking_type(persona, role),
            "typecasting_note": _typecasting_note(role.gatekeeper, persona.legibility_band()),
            # actor.offers.quarters_for_role — how much of the year this listing actually costs,
            # visible before accepting rather than discovered after. A player choosing between a
            # quick animation gig and a slow tentpole shoot needs to see that trade up front.
            "quarters_required": quarters_for_role(role),
        }

    def director_info(self, npc_id: str) -> dict:
        """§4.4 v17 — the "click on a director" action: real relationship/trust/track-record data
        for someone you've actually worked with or tracked before. Nothing invented for a stranger
        — the same honest uncertainty every other unfamiliar NPC in this design carries."""
        npc = self.state.rolodex.npcs.get(npc_id)
        if npc is None:
            return {"known": False}
        rel = self.state.director_relations.get(npc_id)
        return {
            "known": True, "id": npc_id, "relationship": relationship_band(npc.relationship_state),
            "projects_together": rel.projects_together if rel is not None else 0,
            "trust_band": trust_band(rel.trust) if rel is not None else "no history yet",
            "net_profit_millions": round(rel.net_profit_millions, 1) if rel is not None else 0.0,
        }

    def _guaranteed_listing(self) -> dict | None:
        """A signed multi-picture deal or a launched spin-off owes you a real, always-available
        listing this year — not a roll of the dice like everything else on the board. Only one
        guaranteed slot per board: a deal and a spin-off never compete for it in the same year,
        the deal takes priority since it's the actor's standing commitment of the two."""
        deal = self.state.multi_picture_deal
        if deal is not None and deal.films_remaining > 0:
            # The deal's guaranteed_budget_millions is a fee floor (built off quote_value), not a
            # film budget — sample a real film budget plausible for this studio's own range so
            # reception/marketing/ROI still resolve against a sane production budget, distinct
            # from the fixed fee the deal actually guarantees.
            deal_studio = STUDIOS[deal.studio_id]
            film_budget = clamp(sample_budget_millions(self.rng), *deal_studio.budget_range)
            role = replace(
                sample_role(self.rng), studio=deal.studio_id,
                budget_for_role=deal.guaranteed_budget_millions, film_budget_millions=film_budget,
            )
            source = "deal"
        elif self._pending_renewed_series is not None:
            # Locked at the original Role, unchanged — the whole point of the trap: no fresh
            # negotiation, same fee, same terms, unless the player calls a holdout on it.
            role = self._pending_renewed_series
            source = "renewed_series"
        elif self._pending_spinoff_franchise_id is not None:
            f = self.state.franchises.get(self._pending_spinoff_franchise_id)
            if f is None:
                # A signed multi-picture deal can take the guaranteed slot the same year a spin-off
                # was launched, leaving the spin-off's own listing un-fulfilled that year — untouched,
                # it's exactly what decay_dormant_franchises() prunes at year's end. The pointer here
                # would otherwise dangle into a KeyError next time the board is built; treat a pruned
                # spin-off the same as one that was never launched rather than crashing on it.
                self._pending_spinoff_franchise_id = None
                return None
            role = replace(
                sample_role(self.rng), studio=f.studio_id, genre=f.genre,
                franchise_id=self._pending_spinoff_franchise_id, installment_number=1,
            )
            source = "spinoff"
        else:
            return None

        role = self._maybe_attach_director(role)
        index = len(self._board)
        self._board.append(role)
        self._board_would_offer.append(True)
        self._board_utility.append(None)
        self._board_difficulty.append(None)
        self._negotiated.append(True)  # a guaranteed slot's fee is a locked term, not a fresh ask
        self._callback_used.append(True)  # nor is there anything to call back for
        self._guaranteed_index = index
        self._guaranteed_source = source
        studio = STUDIOS[role.studio]
        return {
            "index": index,
            "genre": role.genre,
            "billing": role.billing,
            "budget_millions": round(role.film_budget_millions, 2),
            "fee_millions": round(role.budget_for_role, 2),
            "available": True,
            "can_audition": False,
            "union": role.union,
            "studio_name": studio.name,
            "studio_tagline": studio.tagline,
            "franchise_id": role.franchise_id,
            "installment_number": role.installment_number,
            "source_material": role.source_material,
            **self._listing_extra_fields(role),
            "guaranteed": True,
        }

    def _generate_listings(self, count: int) -> list[dict]:
        listings = []
        for _ in range(count):
            role = offer_this_year(self.state, self.rng)
            role = self._maybe_attach_director(role)
            # A studio that's made money with you before wants you back; one you burned is
            # warier — a real memory, not just flavor text on the tagline.
            quality_bonus, fee_multiplier = self._scarcity_bonus
            if fee_multiplier != 1.0:
                role = replace(role, budget_for_role=role.budget_for_role * fee_multiplier)
            utility = (
                utility_for(self.state, role) + utility_bonus_from_trust(self.state.studio_relations, role.studio)
                + quality_bonus
            )
            path = resolve_casting_path(utility, role)
            agent_tier = self.state.leverage.agent_tier
            # type_break_difficulty_tax — the one added friction a genuine type-break carries,
            # separate from (not stacked on top of a second economic penalty against) the Fit
            # penalty already inside utility. See actor.offers's own docstring. The board itself
            # stays unlimited to scan and apply to — what actually gates volume is leverage.
            # catalogue's own agent boost (real representation, felt on every single application)
            # against its own fatigue tax (repeated asking within the same year gets harder, at a
            # rate that depends entirely on who's making the calls).
            difficulty = (
                role.difficulty + type_break_difficulty_tax(self.state.actor.persona, role)
                - agent_application_boost(agent_tier, self.rng)
                + application_fatigue_tax(agent_tier, self._applications_this_year, self.rng)
            )
            self._applications_this_year += 1
            index = len(self._board)
            self._board.append(role)
            self._negotiated.append(False)
            self._callback_used.append(False)
            # design/ux/03-the-season-loop.md §1 — "Audition leads to a short resolved beat," a
            # real player action, not a die already rolled before the card is shown. A direct
            # offer needs no roll at all (would_offer=True immediately, same as always); an
            # audition-path listing holds its real Utility/Difficulty (not a pre-baked
            # probability) but leaves the roll itself for audition() to make later, at the moment
            # the player actually chooses to try and however they choose to approach it — see
            # audition()'s own docstring — would_offer stays None (not yet attempted) until then.
            if path == "direct_offer":
                self._board_would_offer.append(True)
                self._board_utility.append(None)
                self._board_difficulty.append(None)
                would_offer, can_audition = True, False
            else:
                self._board_would_offer.append(None)
                self._board_utility.append(utility)
                self._board_difficulty.append(difficulty)
                would_offer, can_audition = False, True
            studio = STUDIOS[role.studio]
            listings.append({
                "index": index,
                "genre": role.genre,
                "billing": role.billing,
                "budget_millions": round(role.film_budget_millions, 2),
                "fee_millions": round(role.budget_for_role, 2),
                "available": would_offer,
                "can_audition": can_audition,
                "union": role.union,
                "studio_name": studio.name,
                "studio_tagline": studio.tagline,
                "franchise_id": role.franchise_id,
                "installment_number": role.installment_number,
                "source_material": role.source_material,
                **self._listing_extra_fields(role),
                "guaranteed": False,
            })
        return listings

    def actor_quarters_remaining_this_year(self) -> int:
        """§4/§6 v16 — the same real cadence directing now runs on (QUARTERS_PER_YEAR), applied to
        everything an actor does *between* roles: Rolodex check-ins, working Leverage, going quiet
        on purpose. Accepting a role consumes actor.offers.quarters_for_role(role) quarters, not
        automatically the whole year — a real production ties up as much of your calendar as its
        own real scale actually costs, and whatever's left over is the real budget for how you
        spend your own attention instead of an unlimited free menu."""
        return max(0, QUARTERS_PER_YEAR - self._actor_quarters_this_year)

    def accept(self, index: int) -> None:
        if not (0 <= index < len(self._board)):
            raise ValueError("no such listing on this year's offer_board()")
        if not self._board_would_offer[index]:
            raise ValueError("this offer never came through — check offer_board()[index]['available'] first")
        role = self._board[index]
        # v29 — playtesting/balance-tooling note, not a design-doc-spec change: a second role this
        # same year is allowed once actor_quarters_remaining_this_year() genuinely has room for it
        # (quarters_for_role() already models a role's own real time cost — a $2-4M indie costs
        # ~1 of the year's 4 quarters, so 2-3 small roles can legitimately fit), but only bit/
        # supporting billing — a cheap lead role repeatedly restacked in one year would be the one
        # real exploit shape this opens, since lead carries the highest billing_weight in every
        # Standing formula. The year's FIRST role can still be any billing, exactly as before.
        self._role_is_extra_this_year = self._roles_accepted_this_year > 0
        if self._role_is_extra_this_year:
            if role.billing not in ("bit", "supporting"):
                raise ValueError("a second (or later) role this year must be bit or supporting billing")
            if quarters_for_role(role) > self.actor_quarters_remaining_this_year():
                raise ValueError("not enough of this year's calendar left for this role")
        # §A.7 (R5) — union scale as a floor on the fee that actually gets signed, not just on a
        # negotiated one. A career that never wins an ask still eats, because there's a guild.
        # Every fee already above scale (all but the smallest indie parts) is untouched.
        if role.union and role.budget_for_role < scale_fee(role.budget_for_role):
            role = replace(role, budget_for_role=scale_fee(role.budget_for_role))
            self._board[index] = role
        self._role = role
        self._project_in_progress = True
        # actor.offers.quarters_for_role — a role's own real scale (animation, budget, episode
        # count) decides how much of the year it actually costs, not a flat "the whole year" every
        # time. Accumulates across every role accepted this year rather than overwriting, so a
        # second, smaller role's cost stacks honestly against whatever the first one already spent.
        self._actor_quarters_this_year += quarters_for_role(self._role)
        self._roles_accepted_this_year += 1
        self._accepted_indices_this_year.append(index)
        # Generated once, here — the film's palette (and so its §5.19 RatingScore) is fixed the
        # moment casting happens, untouched by prep/the shoot/script notes, so a rating preview is
        # knowable and stable for the whole project rather than a surprise sprung at release time.
        self._palette = generate_palette(self._role.genre, self.rng)
        self._requested_rating_stance = RATING_RELEASE_AS_SHOT
        if index == self._guaranteed_index:
            if self._guaranteed_source == "deal":
                self.state = replace(self.state, multi_picture_deal=fulfill_one(self.state.multi_picture_deal))
            elif self._guaranteed_source == "spinoff":
                self._pending_spinoff_franchise_id = None
            elif self._guaranteed_source == "renewed_series":
                self._pending_renewed_series = None
            self._guaranteed_index = None
            self._guaranteed_source = None
        # Every listing never accepted this year still quietly resolves through the background
        # industry (§10.0) — but that sweep now waits until end_year(), since accept() itself can
        # no longer tell whether it's the last role this year (a second, smaller one might still
        # be coming).
        self._script_note = None
        self._orientation_npc_id = None
        self._orientation_effect = None
        self._requested_director_npc_id = None
        self._requested_marketing_push = False
        self._box_office_bonus_negotiated = False
        self._box_office_bonus_type = "net_points"
        self._box_office_bonus_share = 0.0

    def audition_read(self, index: int) -> dict:
        """web-design/04-casting.md Beat 2 — the read, before the room.

        Every input to an audition (fit, the bar, how this studio feels about you, how much of the
        bid your name is carrying, how oversaturated you look, whether you know anyone) was already
        computed and then discarded into a single yes/no. This surfaces all six as bands, so the
        player walks into audition() with an opinion instead of a coin.

        Bands only, never numbers (00 pillar 2) — and the internals this reads (_board_utility,
        _board_difficulty, persona) are exactly why it must live here rather than on the client.

        `your_name` is the signal that makes Beat 3 a real choice: it compares the bid with
        Standing against the bid without it, which is precisely what the "screen_test" approach
        throws away. When your name isn't the argument, the screen test is genuinely better, and
        the recommendation says so with its reason attached."""
        if not (0 <= index < len(self._board)):
            raise ValueError("no such listing on this year's offer_board()")
        if self._board_would_offer[index] is not None:
            raise ValueError("this listing doesn't need an audition — check offer_board()[index]['can_audition'] first")
        role = self._board[index]
        persona = self.state.actor.persona
        utility = self._board_utility[index]
        difficulty = self._board_difficulty[index]

        without_standing = (
            utility_for(self.state, role, bypass_standing=True)
            + utility_bonus_from_trust(self.state.studio_relations, role.studio)
        )
        name_share = utility - without_standing
        # A third of the whole bid is the line between "your reputation got you in the room" and
        # "the work has to do this". Both sides of it are playable; that's the point.
        if name_share >= max(6.0, 0.33 * max(utility, 1.0)):
            your_name = "carrying it"
        elif name_share <= 1.5:
            your_name = "not the argument"
        else:
            your_name = "part of it"

        if in_lane(persona, role):
            fit = "exactly your lane"
        elif is_breaking_type(persona, role):
            fit = "against your type"
        else:
            fit = "nobody thinks of you for this"

        director_npc_id = self._listing_extra_fields(role).get("director_npc_id")
        room = None
        if director_npc_id is not None:
            npc = self.state.rolodex.people.get(director_npc_id)
            if npc is not None and npc.affinity > AFFINITY_KNOWN_THRESHOLD:
                room = npc.name

        recommendation = None
        if your_name == "not the argument":
            recommendation = {
                "approach": "screen_test",
                "reason": "Your name isn't the argument here. Let the work be it.",
            }
        elif room is not None:
            recommendation = {
                "approach": "read",
                "reason": f"{room} already knows what you do. Walk in as yourself.",
            }

        return {
            "index": index,
            "fit_band": fit,
            "bar_band": band(clamp(difficulty, 0.0, 100.0), AUDITION_BAR_BANDS),
            "studio_standing_band": trust_band(trust_of(self.state.studio_relations, role.studio)),
            "your_name_band": your_name,
            "saturation_band": fatigue_band(self.state.leverage.agent_tier, self._applications_this_year),
            "room": room,
            "recommendation": recommendation,
        }

    def callback_available(self, index: int) -> bool:
        """web-design/04-casting.md — the second look, and the rule that keeps it from being a
        retry button. Offered only when the audition was actually missed, only when the read was
        strong enough that another go is credible (a cold pass is a cold pass), only once per
        listing ever, and only if there is a quarter left to spend on it."""
        if not (0 <= index < len(self._board)):
            raise ValueError("no such listing on this year's offer_board()")
        if self._board_would_offer[index] is not False:
            return False  # never attempted, or it landed — nothing to call back for
        if self._callback_used[index]:
            return False
        if self.actor_quarters_remaining_this_year() <= 0:
            return False
        utility = self._board_utility[index]
        difficulty = self._board_difficulty[index]
        if utility is None or difficulty is None:
            return False
        return offer_probability(utility, difficulty) >= CALLBACK_MIN_PROBABILITY

    def request_callback(self, index: int, approach: str = "read") -> bool:
        """Spend the quarter and go back in. Same room, same math — this buys another attempt,
        not better odds."""
        if not self.callback_available(index):
            raise ValueError("no callback available on this listing — check callback_available(index) first")
        self._callback_used[index] = True
        self._actor_quarters_this_year += 1
        self._board_would_offer[index] = None  # re-open the roll audition() is about to make
        return self.audition(index, approach)

    def negotiation_context(self, index: int) -> dict:
        """web-design/05-negotiation.md — who is on the other side of the table, and what they
        care about. The deal used to be four toggles against invisible Standing gates; this is the
        information that makes it a negotiation instead: their posture, their memory of you, and
        an honest read on how much of this you are actually driving."""
        if not (0 <= index < len(self._board)):
            raise ValueError("no such listing on this year's offer_board()")
        role = self._board[index]
        studio = STUDIOS[role.studio]
        trust = trust_of(self.state.studio_relations, role.studio)
        standing_score = self.state.actor.standing.weighted_score(STANDING_WEIGHTS)
        if standing_score >= 62.0:
            leverage = "you are a name they want"
        elif standing_score >= 38.0:
            leverage = "you are one of several options"
        else:
            leverage = "you need this more than they do"
        return {
            "index": index,
            "studio_name": studio.name,
            "studio_tagline": studio.tagline,
            "trust_band": trust_band(trust),
            "leverage_band": leverage,
            "fee_millions": round(role.budget_for_role, 2),
            "already_negotiated": self._negotiated[index],
            "is_franchise": role.franchise_id is not None,
            "installment_number": role.installment_number,
        }

    def deal_issue_options(self) -> list[dict]:
        """web-design/05-negotiation.md — the legal-moves list for the current role's deal.

        Composes the four existing *_available() gates into one list so the client can render a
        locked issue *with its unlock condition* (01's Ability rule) rather than hiding it or
        showing a dead toggle. `met` is the gate; `blocked_reason` is what to say when it isn't."""
        if self._role is None:
            raise ValueError("no role in progress — accept() a listing first")
        sc = self.state.actor.standing.weighted_score(STANDING_WEIGHTS)
        issues = [
            {
                "key": "approvals",
                "label": "Approvals",
                "detail": "Say over director, co-star, and the cut.",
                "met": self.approvals_available(),
                "blocked_reason": "They don't hand approvals to someone at your level yet.",
            },
            {
                "key": "box_office_bonus",
                "label": "Box-office bonus",
                "detail": "A share of what the film actually makes.",
                "met": self.box_office_bonus_available("net_points"),
                "blocked_reason": "Backend is for people who open a picture. Not yet.",
                "sub_options": [
                    {"key": k, "label": lbl, "met": self.box_office_bonus_available(k)}
                    for k, lbl in self.box_office_bonus_type_options()
                ],
            },
            {
                "key": "merchandising",
                "label": "Merchandising",
                "detail": "A cut of the shelf.",
                "met": self.merchandising_available(),
                "blocked_reason": (
                    "There's no toy line on this one."
                    if not (self._role.is_animation and self._role.franchise_id)
                    else "They keep the shelf until you're worth sharing it with."
                ),
            },
        ]
        return [{**i, "standing_score_band": standing_band(sc)} for i in issues]

    @staticmethod
    def audition_approach_options() -> list[tuple[str, str]]:
        return [
            ("read", "Read it straight — your usual self, reputation and all"),
            ("screen_test", "Ask for a screen-test instead — no name attached, just the work"),
            ("agent", "Have your agent make the call — costs an extra ask against this year's fatigue"),
        ]

    def audition(self, index: int, approach: str = "read") -> bool:
        """design/ux/03-the-season-loop.md §1 — the real player action behind a listing whose
        casting path needed one (actor.offers.resolve_casting_path's "audition" branch, as
        opposed to a direct offer): a real, once-only attempt, at real odds never shown to the
        player as a number — the game states the outcome, not the internals.

        approach (audition_approach_options()) — three genuinely different reads on the same
        Utility/Difficulty math offer_board() already computed, not three flavors of the same
        roll:
          "read" (default) — the baseline: full Utility (Standing, Fit, attributes, relationship
            bonus) against the role's real Difficulty, exactly as it was when the listing first
            generated.
          "screen_test" — design/part-06 §6.6's own "Screen-test for free" leverage verb, reused
            here rather than reinvented (actor.offers.utility()'s own bypass_standing param):
            Standing's contribution to Utility is zeroed, leaning entirely on Fit/attributes/
            relationships instead. A real, two-sided trade — an actor still building a reputation
            can genuinely out-audition their own Standing this way; an established star gets
            nothing extra from it, since Standing WAS their edge.
          "agent" — leverage.catalogue's own real agent-tier boost (agent_application_boost),
            leaned on a second time for this one attempt, at a real cost: counts as an extra
            application against this year's fatigue budget (application_fatigue_tax's own real
            mechanic already governs every other listing generated this year), the same felt cost
            asking twice in a row already carries.

        Returns whether it landed. A landed audition becomes a normal acceptable listing
        (offer_board()[index]['available'] flips True, acceptable via accept() exactly like any
        other offer). A missed one is gone for the year, same as a direct offer that was simply
        never extended. Raises if this index doesn't need an audition at all — check
        offer_board()[index]['can_audition'] first."""
        if not (0 <= index < len(self._board)):
            raise ValueError("no such listing on this year's offer_board()")
        if self._board_would_offer[index] is not None:
            raise ValueError("this listing doesn't need an audition — check offer_board()[index]['can_audition'] first")
        role = self._board[index]
        difficulty = self._board_difficulty[index]
        if approach == "screen_test":
            utility = utility_for(self.state, role, bypass_standing=True) + utility_bonus_from_trust(self.state.studio_relations, role.studio)
        else:
            utility = self._board_utility[index]
        if approach == "agent":
            self._applications_this_year += 1
            difficulty = difficulty - agent_application_boost(self.state.leverage.agent_tier, self.rng)
        landed = self.rng.random() < offer_probability(utility, difficulty)
        self._board_would_offer[index] = landed
        return landed

    def resolve_all_auditions(self, listings: list[dict], approach: str = "read") -> list[dict]:
        """Convenience for a caller that isn't giving the player an interactive per-listing
        choice (report/policy tooling, test helpers that just want "did anything land this
        year"): attempts every can_audition listing in the given board snapshot with the same
        approach, returning updated dicts with available/can_audition brought current, so plain
        `[o for o in listings if o["available"]]` filtering keeps meaning what it always meant.
        The CLI doesn't use this — it lets the player decide per listing whether and how to try."""
        resolved = []
        for o in listings:
            if o["can_audition"]:
                landed = self.audition(o["index"], approach)
                o = {**o, "available": landed, "can_audition": False}
            resolved.append(o)
        return resolved

    @staticmethod
    def negotiation_stance_options() -> list[tuple[str, str]]:
        return [
            ("accept", "Take the number on the table — no risk, no upside."),
            ("counter", "Ask for a bit more — a normal counter, always granted."),
            ("push", "Push hard for real money — the biggest upside, but they can walk if your leverage doesn't back it up."),
        ]

    def negotiate_fee(self, index: int, stance: str = "accept") -> dict:
        """§4.4/§16.8 — the real, player-facing lever behind negotiated_fee_share()'s own
        automatic roll: a once-only ask, made on a listing whose fee is already on the table
        (offer_board()[index]['fee_millions']) but before accept() locks it in. See actor.offers.
        negotiate_fee_outcome's own docstring for what each stance actually risks — only "push"
        can lose the offer outright. Not available on a guaranteed slot (a signed deal's fee is
        already a locked term, not a fresh ask) or on a listing already negotiated once."""
        if not (0 <= index < len(self._board)):
            raise ValueError("no such listing on this year's offer_board()")
        if not self._board_would_offer[index]:
            raise ValueError("this listing isn't a real offer yet — check offer_board()[index]['available'] first")
        if self._negotiated[index]:
            raise ValueError("you've already negotiated this offer")
        role = self._board[index]
        leverage = clamp(self.state.actor.standing.weighted_score(STANDING_WEIGHTS) / 100.0, 0.0, 1.0)
        multiplier, withdrawn = negotiate_fee_outcome(stance, leverage, self.rng)
        self._negotiated[index] = True
        studio_name = STUDIOS[role.studio].name
        if withdrawn:
            self._board_would_offer[index] = False
            return {"landed": False, "fee_millions": 0.0, "message": f"{studio_name} pulls the offer rather than pay it."}
        # web-design/A-engine-change-specs.md §A.7 (R5) — world/guild.scale_fee() existed and was
        # never applied anywhere, so a stalled career could be negotiated below union scale. There
        # is a union: a career that loses every ask still has a floor under it. Above scale (every
        # real negotiation) this is the identity, so nothing else changes.
        new_fee = scale_fee(role.budget_for_role * multiplier)
        self._board[index] = replace(role, budget_for_role=new_fee)
        if stance == "accept":
            # Taking the fee as offered is its own small, immediate trust signal, separate from
            # whatever the eventual film's own P&L does to studio trust later.
            self.state = replace(
                self.state,
                studio_relations=bump_trust(self.state.studio_relations, role.studio, NEGOTIATION_ACCEPT_TRUST_BONUS),
            )
        message = {
            "accept": "You take the deal as offered.",
            "counter": f"{studio_name} meets you partway.",
            "push": f"{studio_name} pays up.",
        }[stance]
        return {"landed": True, "fee_millions": round(new_fee, 2), "message": message}

    def request_marketing_push(self) -> None:
        """Lobby the studio for a bigger campaign — real input, not a guarantee: the studio honors
        it with the same steeply fame-gated influence curve as a release-strategy request (studios.
        actor_influence_on_studio_decision). Callable any time between accept() and choose_release()."""
        self._requested_marketing_push = True

    def decline_board(self) -> list[dict]:
        """Passes on every listing on the board not already accepted this year, resolves each
        through the background industry. Does not advance the year itself — you might still work
        on directing this year (see end_year()); call that once you're done with everything this
        year's turn covers.

        v29 — a role already accepted this year (see accept()'s own note on a second, smaller
        role) is skipped here rather than declined out from under itself; end_year() no longer
        needs its own separate sweep once this has run, since every remaining index is covered
        either way."""
        results = []
        for i, role in enumerate(self._board):
            if i in self._accepted_indices_this_year:
                continue
            self.state = decline_and_resolve(self.state, role, self.rng)
            record = self.state.declined[-1]
            results.append({
                "genre": record.role_genre,
                "roi_band": roi_band(record.result.reception.roi),
                "critic_band": critic_band(record.result.reception.film_critic_score),
            })
        self._board = []
        self._board_would_offer = []
        self._board_utility = []
        self._board_difficulty = []
        self._negotiated = []
        self._callback_used = []
        return results
