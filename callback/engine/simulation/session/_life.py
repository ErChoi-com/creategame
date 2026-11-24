"""design/part-04-the-actor.md §4.12 and part-11-the-life.md §11.6 — the Rolodex, money,
and the moves made outside the work.

A mixin of the Session façade (see session/__init__.py). Same contract as the whole
façade: plain method calls in, plain data out — no engine dataclass crosses it.
"""
from __future__ import annotations

from dataclasses import replace

from callback.engine.actor.persona import GENRES
from callback.engine.actor.standing import standing_score
from callback.engine.actor.studios import STUDIOS
from callback.engine.leverage.catalogue import (
    accumulate_scarcity,
    advance_agent_tier,
    blacklist as leverage_blacklist,
    can_advance_agent_tier,
    fatigue_band,
    next_agent_tier,
    recommend as leverage_recommend,
    theatre_season as roll_theatre_season,
)
from callback.engine.life.money import CUT_THE_FLOOR_AFFECTION_COST, cut_the_floor
from callback.engine.rolodex import interactions as rolodex_interactions
from callback.engine.simulation._director import (
    DIRECTOR_STUDIO_TRUST,
    accept_hire_offer,
    can_start_new_project,
    expansion_available,
    resolve_expansion,
    roll_hire_offer,
)
from callback.engine.simulation.bands import demand_band, relationship_band, standing_band
from callback.engine.studio.slate import TIER_BUDGETS
from callback.engine.world.genre_cycle import genre_demand as world_genre_demand

from callback.engine.simulation.session._base import (
    FAVOUR_GAIN_ON_SERVED_AGENDA,
    QUARTERS_PER_YEAR,
    STANDING_WEIGHTS,
)
class LifeMixin:
    """design/part-04-the-actor.md §4.12 and part-11-the-life.md §11.6 — the Rolodex, money,"""

    # ---- the pull menu: Rolodex, Leverage, Trades -----------------------------------------
    def trades(self) -> list[str]:
        from callback.engine.world.trades import generate_digest
        return generate_digest(self.state.genre_heat, self.state.rolodex, GENRES, self.age())

    def genre_demand_status(self) -> list[dict]:
        """web-design/07 §The hub — what the town currently wants, per genre.

        `trades()` has always SAID this ("drama scripts are dead on arrival this year") and the
        genre cycle behind it is real, but the only place the number surfaced was `demand_band` on
        an individual board listing — i.e. after you had already picked something to look at. A
        director choosing what to pitch had no read on it at all, because the pitch's genre step
        lists bare genre names and `advance_directing()` computes the demand privately.

        Banded, never numeric (00 pillar 2), and ordered hottest first so the shape of the market
        is the first thing the ordering says.
        """
        rows = [
            {"genre": g, "demand_band": demand_band(world_genre_demand(self.state.genre_heat, g))}
            for g in GENRES
        ]
        return sorted(
            rows,
            key=lambda r: (-world_genre_demand(self.state.genre_heat, r["genre"]), r["genre"]),
        )

    def rolodex_summary(self) -> list[dict]:
        return [
            {
                "id": n.npc_id, "type": n.npc_type, "relationship": relationship_band(n.relationship_state),
                # rolodex.npc.NPC already carries all three — real relationship history that was
                # never surfaced past the banded relationship state. standing_band reuses the same
                # StandingModel machinery configured for the player/director elsewhere (design/
                # part-03 §3.3's "one Standing model" rule) rather than a second read; grudge and
                # Agenda itself stay unshown — grudge already speaks through relationship_state's
                # own "estranged" transition, and Agenda is a deliberate, never-confirmed guess
                # (see interact()'s "read_agenda" — even a successful read never tells the player
                # what the guess actually was).
                "shared_projects": n.shared_projects,
                "on_loyalty_roster": n.on_loyalty_roster,
                # §10.0 — careers end now (rolodex/careers.py), so "are they still working" is a
                # real question about a person rather than a constant True. A relationship you can
                # lose to time is the clock the Rolodex never had.
                "active": n.active,
                "age": n.age,
                "standing_band": standing_band(n.standing.weighted_score(STANDING_WEIGHTS)) if n.standing is not None else None,
            }
            for n in self.state.rolodex.tracked()
        ]

    def interact(self, npc_id: str, action: str) -> str:
        """action: "check_in" | "show_up" | "read_agenda" | "vouch". Returns a short result line.
        Costs one of this year's actor quarters (see actor_quarters_remaining_this_year()) — a real
        choice about where your attention goes when you're not tied up on a production, not a free
        unlimited menu."""
        if self.actor_quarters_remaining_this_year() <= 0:
            return "No time left this year — every quarter's already spoken for."
        npc = self.state.rolodex.npcs.get(npc_id)
        if npc is None:
            return "You don't know them well enough for that yet."

        year = self.age()
        before = npc.relationship_state
        favour_earned = False
        if action == "check_in":
            updated = rolodex_interactions.check_in(npc, year)
        elif action == "show_up":
            updated = rolodex_interactions.show_up_for_them(npc, year)
        elif action == "read_agenda":
            served = self.rng.random() < 0.5  # the player is genuinely guessing, same as a real read
            updated = rolodex_interactions.read_agenda_and_act(npc, served, year)
            if served:
                leverage = replace(self.state.leverage, favours=self.state.leverage.favours.credit(npc_id, FAVOUR_GAIN_ON_SERVED_AGENDA))
                self.state = replace(self.state, leverage=leverage)
                favour_earned = True
        elif action == "vouch":
            updated = rolodex_interactions.vouch_for_them(npc, year)
        else:
            return "Not sure how to do that."

        npcs = dict(self.state.rolodex.npcs)
        npcs[npc_id] = updated
        self.state = replace(self.state, rolodex=replace(self.state.rolodex, npcs=npcs))
        self._actor_quarters_this_year += 1

        # FAVOUR_GAIN_ON_SERVED_AGENDA was always credited here on a successful read — real
        # leverage the player earned but was never told they'd banked, without leaking what the
        # Agenda itself actually was (that stays a deliberate, never-confirmed guess).
        favour_tag = " A favour banked." if favour_earned else ""
        if updated.relationship_state != before:
            return f"Now: {relationship_band(updated.relationship_state)}.{favour_tag}"
        return f"Noted. Nothing's changed yet.{favour_tag}"

    def persona_status(self) -> dict:
        """actor.persona.Persona's own Legibility, made visible for the first time — the whole
        typecasting system (offer-board flavor text, the in-lane audience bonus, the type-break
        difficulty tax, the transformation payoff) reads off this same profile, so the player needs
        a real way to see it, not just feel its effects as unexplained variance."""
        persona = self.state.actor.persona
        return {
            "legibility": round(persona.legibility(), 1),
            "legibility_band": persona.legibility_band(),
            "top_genre": persona.top_genre(),
            "top_archetype": persona.top_archetype(),
            "consecutive_same_lane": persona.consecutive_same_lane,
            # Persona's own full genre_affinity/archetype_affinity vectors (15 genres, 10
            # archetypes) drive every typecasting effect above but used to get reduced all the way
            # down to a single "top" of each before reaching here — the runner-up lanes (a real,
            # secondary identity) had no way to surface at all.
            "top_genres": sorted(persona.genre_affinity, key=persona.genre_affinity.get, reverse=True)[:3],
            "top_archetypes": sorted(persona.archetype_affinity, key=persona.archetype_affinity.get, reverse=True)[:3],
        }

    def application_status(self) -> dict:
        """leverage.catalogue's agent boost/fatigue, made visible — the same "never a silently
        moving number" rule persona_status() already follows. applications_this_year resets with
        every offer_board() (a new year, a clean slate); the band is agent-tier-relative (the same
        application count reads completely differently depending on who's actually making the
        calls), not a flat count."""
        agent_tier = self.state.leverage.agent_tier
        return {
            "agent_tier": agent_tier,
            "applications_this_year": self._applications_this_year,
            "fatigue_band": fatigue_band(agent_tier, self._applications_this_year),
        }

    def leverage_status(self) -> dict:
        lev = self.state.leverage
        return {
            "agent_tier": lev.agent_tier,
            "scarcity": round(lev.scarcity, 1),
            "next_tier": next_agent_tier(lev.agent_tier),
            # §6.6 — a permanent cut of everything you earn, taken the moment you first let the
            # agency package you. It is charged forever, so it is reported forever: a cost you
            # cannot see is a cost the player will decide the game invented later.
            "package_commission": round(lev.package_commission, 2),
        }

    def money_status(self) -> dict:
        """life.money.net_worth is spent and earned constantly (self-financing a film, a buyout,
        a director's fee, a windfall) but was never actually surfaced to a player through either
        UI — real money moving with nothing showing the balance it's moving against."""
        money = self.state.life.money
        return {
            "net_worth_millions": round(money.net_worth, 2),
            "lifestyle_floor_millions": round(money.lifestyle_floor, 2),
        }

    def try_advance_agent_tier(self) -> str:
        if self.actor_quarters_remaining_this_year() <= 0:
            return "No time left this year — every quarter's already spoken for."
        sc = self.state.actor.standing.weighted_score(STANDING_WEIGHTS)
        lev = self.state.leverage
        if not can_advance_agent_tier(lev.agent_tier, sc):
            nxt = next_agent_tier(lev.agent_tier)
            return f"Not yet — {nxt} wants more Standing than you're carrying." if nxt else "You're already at the top."
        new_tier = advance_agent_tier(lev.agent_tier, sc)
        self.state = replace(self.state, leverage=replace(lev, agent_tier=new_tier))
        self._actor_quarters_this_year += 1
        return f"Signed with a {new_tier} agency."

    def disappear(self) -> str:
        """§6.6 — a real pull action: skip the next offer on purpose, banking Scarcity for a
        better one when you come back. Doesn't advance the year itself (see end_year()). Spends the
        rest of this year's actor quarters at once — going quiet is a real, deliberate withdrawal of
        your whole year's attention, not a one-quarter errand."""
        if self.actor_quarters_remaining_this_year() <= 0:
            return "No time left this year — every quarter's already spoken for."
        self._actor_quarters_this_year = QUARTERS_PER_YEAR
        lev = self.state.leverage
        self.state = replace(self.state, leverage=replace(lev, scarcity=accumulate_scarcity(lev.scarcity)))
        return "You go quiet for a year. People notice, eventually, when you come back."

    def theatre_season_available(self) -> bool:
        """§6.6 — "a season of theatre" costs 2 blocks, not the whole year (contrast disappear()'s
        full-year withdrawal): needs two clear quarters still open."""
        return self.actor_quarters_remaining_this_year() >= 2

    def theatre_season(self) -> str:
        """§6.6 — "A season of theatre": 2 blocks, no fee, for Prestige ++ / Craft + / Heat − — the
        classic "stepped away from film for a play" move. Distinct from disappear(): this builds
        real Prestige/Craft right now instead of banking Scarcity for a later return."""
        if self.actor_quarters_remaining_this_year() < 2:
            return "Not enough of the year left — a season of theatre needs two clear quarters."
        self._actor_quarters_this_year += 2
        effect = roll_theatre_season()
        standing = self.state.actor.standing.copy()
        standing.add("prestige", effect.prestige_delta)
        standing.decay({"heat": effect.heat_decay_extra})
        actor = replace(
            self.state.actor, standing=standing,
            attrs=self.state.actor.attrs.with_deltas(craft=effect.craft_delta),
        )
        self.state = replace(self.state, actor=actor)
        return "You spend a season doing theatre. Different rooms, different muscles — it shows."

    def blacklist(self, npc_id: str) -> str:
        """§6.6 — burn a bridge on purpose: this NPC is never who gets cast instead of you on a
        role you decline (decline_and_resolve's own recast honors this). A real, permanent-feeling
        leverage play, not flavor text — there's no un-blacklist."""
        self.state = replace(self.state, leverage=leverage_blacklist(self.state.leverage, npc_id))
        return f"Word gets around: you don't want {npc_id} anywhere near your leftovers."

    def recommend(self, npc_id: str, boost: float = 0.5) -> str:
        """§6.6 — vouch for someone with the people who actually cast: a real casting-odds boost
        for this NPC the next time a role you decline gets recast (same recast path blacklist()
        feeds)."""
        self.state = replace(self.state, leverage=leverage_recommend(self.state.leverage, npc_id, boost))
        return f"You put in a word for {npc_id}."

    # ---- lifestyle floor (§11.6) — the correct move almost nobody makes in time -----------------
    def cut_lifestyle_floor(self, new_floor_millions: float) -> dict:
        """Available any time, not gated behind a bad year — deliberately drops your own spending
        floor below where the going-broke ratchet would otherwise hold it. Costs real Affection
        with your own entourage (life.money.CUT_THE_FLOOR_AFFECTION_COST), same felt-cost shape as
        multi_picture_deal's early-break notoriety penalty."""
        old_floor = self.state.life.money.lifestyle_floor
        money = cut_the_floor(self.state.life.money, new_floor_millions)
        standing = self.state.actor.standing.copy()
        standing.add("affection", -CUT_THE_FLOOR_AFFECTION_COST)
        self.state = replace(
            self.state, life=replace(self.state.life, money=money),
            actor=replace(self.state.actor, standing=standing),
        )
        return {
            "old_floor_millions": round(old_floor, 2),
            "new_floor_millions": round(money.lifestyle_floor, 2),
            "affection_cost": CUT_THE_FLOOR_AFFECTION_COST,
        }

    # ---- platform expansion (§7.12 v10) — a director's Limited/Festival hit can earn wider -----
    def platform_expansion_available(self) -> bool:
        return expansion_available(self._last_directed_release)

    def request_platform_expansion(self) -> dict:
        snapshot = self._last_directed_release
        importance = standing_score(self.state.director.standing)
        outcome = resolve_expansion(snapshot, DIRECTOR_STUDIO_TRUST, importance, self.rng)
        self._last_directed_release = replace(snapshot, expansion_used=True)
        if outcome.granted:
            net_gain = outcome.extra_gross_millions - outcome.extra_marketing_millions
            life = replace(self.state.life, money=replace(self.state.life.money, net_worth=self.state.life.money.net_worth + net_gain))
            self.state = replace(self.state, life=life)
        return {
            "granted": outcome.granted,
            "studio_name": STUDIOS[outcome.studio_id].name,
            "extra_gross_millions": round(outcome.extra_gross_millions, 1),
            "extra_marketing_millions": round(outcome.extra_marketing_millions, 1),
        }

    # ---- director-for-hire (§7.13 v10) — the studio comes to you, rarely, by construction -------
    def check_for_hire_offer(self) -> dict | None:
        """Call once per year, before the normal directing menu — a real, pushed notification only
        when the roll actually lands (rare by construction), never a forced yearly prompt. None if
        the slate's already full (§7.4 v16 — MAX_PROJECTS, not Standing-gated) or not yet a
        director at all."""
        if self.state.director is None or not can_start_new_project(self.state.director):
            return None
        genre = self.rng.choice(GENRES)
        heat_signal = world_genre_demand(self.state.genre_heat, genre)
        offer = roll_hire_offer(
            standing_score(self.state.director.standing), genre, heat_signal, TIER_BUDGETS, self.rng,
            signature_legibility=self.state.director.signature.legibility(),
        )
        self._pending_hire_offer = offer
        if offer is None:
            return None
        return {"genre": offer.genre, "budget_millions": round(offer.budget_millions, 1), "studio_name": STUDIOS[offer.studio_id].name}

    def accept_hire_offer(self) -> dict:
        """Skips development hell outright — greenlit this same quarter, no dev-action prompt
        needed. Appends as a new slate slot (§7.4 v16 — a hire never displaces anything already in
        development). v12 — greenlit no longer means resolved: this starts the shoot (subject to
        the same MAX_CONCURRENT_SHOOTS gate as anything else); the real result comes back from
        end_year() once it actually wraps."""
        offer = self._pending_hire_offer
        self.state = replace(self.state, director=accept_hire_offer(self.state.director, offer, self.rng))
        self._pending_hire_offer = None
        new_index = len(self.state.director.projects) - 1
        return self.advance_directing(new_index, "rewrite")  # inert here — guaranteed_greenlight skips the roll

    def decline_hire_offer(self) -> None:
        self._pending_hire_offer = None
