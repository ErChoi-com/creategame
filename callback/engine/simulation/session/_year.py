"""design/part-04-the-actor.md §4.8 and part-10-the-world.md §10.1-10.2 — the year boundary,
guilds and strikes, and the closing record.

A mixin of the Session façade (see session/__init__.py). Same contract as the whole
façade: plain method calls in, plain data out — no engine dataclass crosses it.
"""
from __future__ import annotations

from dataclasses import replace

from callback.engine.simulation._director import advance_shoots_and_resolve
from callback.engine.simulation._festival_sales import resolve_due_festival_sales
from callback.engine.simulation.bands import (
    audience_band,
    band,
    critic_band,
    performance_band,
    roi_band,
    standing_band,
)
from callback.engine.simulation.full_career import advance_between_years, decline_and_resolve, obituary
from callback.engine.world.strikes import CROSS, HOLD, INTERIM, resolve_strike_choice

from callback.engine.simulation.session._base import BILLING_RANK, MAX_AGE, STANDING_WEIGHTS
class YearMixin:
    """design/part-04-the-actor.md §4.8 and part-10-the-world.md §10.1-10.2 — the year boundary,"""

    # ---- the hub ------------------------------------------------------------------------------
    def age(self) -> int:
        return self.state.actor.age

    def is_over(self) -> bool:
        return self.state.actor.age >= MAX_AGE

    def standing_summary(self) -> str:
        sc = self.state.actor.standing.weighted_score(STANDING_WEIGHTS)
        return standing_band(sc)

    # ---- the calendar — advances exactly once per year, however much you did in it -----------
    def end_year(self) -> list[dict]:
        """The one point the shared calendar actually moves: aging, Standing decay, Life, the
        Guild, Rolodex re-ranking, franchise dormancy. Call this once per year after resolving
        whatever combination of acting and/or directing you did — choose_release()/decline_board()/
        request_holdout()/disappear() all resolve their own outcome (Standing deltas, money)
        immediately, but none of them touch the calendar anymore, so acting and directing are free
        to both happen in the same year.

        v12 — a directed film no longer resolves the instant it's greenlit (see advance_directing's
        own docstring); a live shoot runs on its own real calendar instead, advanced right here
        (simulation._director.advance_shoots_and_resolve) before anything else this year moves.
        Returns whatever directed films actually wrapped this year (almost always 0 or 1 — only one
        production can ever be shooting at a time) — each a real, fully resolved result exactly
        shaped like advance_directing() used to return inline."""
        resolved_films: list[dict] = []
        if self.state.director is not None:
            new_director, wrapped = advance_shoots_and_resolve(
                self.state.director, self.state.genre_heat, self.rng, current_year=self.age(),
                actor_attrs=self.state.actor.attrs, actor_standing=self.state.actor.standing,
            )
            self.state = replace(self.state, director=new_director)
            for info in wrapped:
                resolved_films.append(self._apply_resolved_directed_film(info))

        # §3.4 v35 — any festival sale to an outside buyer that's now a year old actually opens
        # this year: the same real, full resolution an immediate sale would have applied (Standing,
        # credits, franchise, genre heat, studio trust, box-office bonus), just landing against
        # whatever the actor's state is TODAY rather than back when the deal was struck.
        self.state, festival_sales_resolved = resolve_due_festival_sales(self.state, self.age())
        resolved_films.extend(festival_sales_resolved)

        # v29 — every board listing never accepted this year still quietly resolves through the
        # background industry (§10.0), same as before — but that sweep now happens here rather
        # than inside accept(), since accept() can no longer tell whether it's the last role this
        # year (a second, smaller one might still be coming). A no-op if decline_board() already
        # ran this year (it clears self._board itself once it's swept everything remaining).
        for i, role in enumerate(self._board):
            if i not in self._accepted_indices_this_year:
                self.state = decline_and_resolve(self.state, role, self.rng)
        self._board = []
        self._board_would_offer = []
        self._board_utility = []
        self._board_difficulty = []
        self._negotiated = []
        self._callback_used = []

        # Best billing tier of everything actually worked this year, not just whichever role
        # happened to resolve last — a lead role's Heat-decay resistance shouldn't get downgraded
        # because a smaller bit part also got made the same year.
        billing_this_year = (
            max(self._billings_this_year, key=lambda b: BILLING_RANK.get(b, 0))
            if self._billings_this_year else None
        )

        was_strike_active = self.state.strikes.active
        self.state = advance_between_years(
            self.state, self.rng, worked_this_year=self._acting_worked_this_year,
            billing=billing_this_year, bonus_income=self._pending_bonus_income,
        )
        if self.state.strikes.active and not was_strike_active:
            self._pending_strike = True
        self._acting_worked_this_year = False
        self._pending_bonus_income = 0.0
        self._roles_accepted_this_year = 0
        self._role_is_extra_this_year = False
        self._accepted_indices_this_year = []
        self._billings_this_year = []
        self._director_quarters_this_year = 0
        self._actor_quarters_this_year = 0
        return resolved_films

    # ---- strikes (§10.2) — accumulated industry grievance, checked once per end_year() ---------
    @staticmethod
    def strike_choice_options() -> list[tuple[str, str]]:
        return [
            (HOLD, "Hold the line — stand with the guild"),
            (INTERIM, "Sign an interim deal — stay neutral, no lasting mark either way"),
            (CROSS, "Cross the line — keep working"),
        ]

    def strike_status(self) -> dict | None:
        """None outside a freshly-triggered strike this year (or once this one's already been
        answered) — world.strikes.advance_grievance() runs unconditionally every end_year(), so
        the grievance clock is always real even while this returns None."""
        if not self._pending_strike:
            return None
        return {"quarters_remaining": self.state.strikes.quarters_remaining}

    def resolve_strike(self, choice: str) -> None:
        """Real, lasting Rolodex consequences (world.strikes.resolve_strike_choice) across every
        director/producer/casting-director you've built a relationship with — a no-op if there's
        no pending strike to answer."""
        if not self._pending_strike:
            return
        self.state = replace(self.state, rolodex=resolve_strike_choice(self.state.rolodex, choice, self.rng))
        self._pending_strike = False

    # ---- filmography — reachable any time, not just at the obituary -------------------------
    def filmography_status(self) -> list[dict]:
        """Every acted role resolved so far, most recent first — a real answer to "what have I
        actually done," reachable any time rather than only surfacing at the very end of a run
        via obituary_summary()'s bare count."""
        return [
            {
                "genre": r.role.genre, "billing": r.role.billing, "studio_id": r.studio_id,
                "critic_band": critic_band(r.film_critic_score), "audience_band": audience_band(r.audience_score),
                "roi_band": roi_band(r.roi), "gross_millions": round(r.gross, 1),
                "franchise_id": r.role.franchise_id, "installment_number": r.role.installment_number,
                "is_animation": r.role.is_animation,
            }
            for r in reversed(self.state.filmography)
        ]

    def directed_filmography_status(self) -> list[dict]:
        """Every directed film that's actually wrapped so far, most recent first — DirectorState
        itself only tracks a running credits count (see director_status()); this is Session's own
        record of each individual result, kept for exactly this purpose."""
        return [
            {
                "year": f["year"], "genre": f["genre"], "critic_band": f["critic_band"],
                "audience_band": f["audience_band"], "roi_band": f["roi_band"],
                "gross_millions": f["gross_millions"], "franchise_id": f["franchise_id"],
                "is_animation": f["is_animation"], "self_financed": f["self_financed"],
            }
            for f in reversed(self._directed_filmography)
        ]

    # ---- the obituary -----------------------------------------------------------------------
    def obituary_summary(self) -> dict:
        ob = obituary(self.state)
        return {
            "credits": len(ob.filmography),
            "declined": [
                {"genre": d.role_genre, "roi_band": roi_band(d.result.reception.roi),
                 "critic_band": critic_band(d.result.reception.film_critic_score)}
                for d in ob.declined
            ],
            "kept": len(ob.kept),
            "lost": len(ob.lost),
            # life.obituary.generate_obituary's own most-frequent-collaborator ranking — computed
            # every run, never once exposed past this method until now.
            "collaborators": [{"id": npc_id, "shared_projects": n} for npc_id, n in ob.collaborators[:5]],
            "best_hidden_performance": (
                {"genre": ob.best_hidden_performance.role.genre, "band": performance_band(ob.best_hidden_performance.performance)}
                if ob.best_hidden_performance else None
            ),
        }
