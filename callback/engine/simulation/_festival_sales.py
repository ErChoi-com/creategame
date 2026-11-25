"""design/part-03-design-overview.md §3.4 v35 — a real festival distribution deal doesn't pay out
and open the film same-day: an outside buyer commits to a genuine theatrical release the following
year. simulation.career.simulate_project defers this project's entire state-level consequence
(Standing, Persona, credits, franchise ledger, genre heat, studio trust, box-office bonus) into a
PendingFestivalSale the moment that outside sale happens; this module is where it actually lands,
one year later, against whatever the actor's real state is by then — the exact same shape
simulation._director's own in-production-film resolution already uses (nothing happens at pitch
time, everything happens at wrap).
"""
from __future__ import annotations

from dataclasses import dataclass, replace

from callback.engine.actor.reception import RIGHTS_SHARE
from callback.engine.actor.studios import STUDIOS
from callback.engine.leverage.approvals import box_office_bonus_earned
from callback.engine.simulation.career import ProjectResult, resolve_standing_update
from callback.engine.simulation._franchises import FRANCHISE_TRAILING_GROSS_DECAY
from callback.engine.simulation._relationships import update_relationship
from callback.engine.world.genre_cycle import accumulate_heat


@dataclass(frozen=True)
class PendingFestivalSale:
    result: ProjectResult  # quality-locked (critic/audience/opening/legs already fixed, .shoot
    # populated) — only gross/marketing/roi are recomputed below, under the BUYER's own real terms.
    buyer_studio_id: str
    sale_year: int
    box_office_bonus_type: str | None = None
    box_office_bonus_share: float = 0.0


FESTIVAL_SALE_DELAY_YEARS = 1  # a real distribution deal takes time to reach screens


def due_for_release(sale: PendingFestivalSale, current_year: int) -> bool:
    return current_year >= sale.sale_year + FESTIVAL_SALE_DELAY_YEARS


def _buyer_terms_result(result: ProjectResult, buyer) -> ProjectResult:
    """The quality-locked audience turnout (gross's own real driver) doesn't change based on who's
    distributing it — only whose marketing money is spent and whose rights-share cut applies does.
    Same two-line formula actor/release.py's own _marketing/_roi use, reapplied under the new
    buyer's terms instead of re-simulating an entirely new theatrical run."""
    marketing = buyer.marketing_share * result.budget
    rights_share = RIGHTS_SHARE + buyer.rights_share_delta
    denom = result.budget + marketing
    roi = (rights_share * result.gross) / denom if denom > 0 else 0.0
    return replace(result, marketing=marketing, roi=roi)


def resolve_due_festival_sales(state, current_year: int):
    """Returns (new_state, list[info dict]) — one info dict per sale that resolved this call, in
    the same player-facing shape a same-day festival sale would have reported. Sales not yet due
    are carried forward on state.pending_festival_sales untouched."""
    due = [s for s in state.pending_festival_sales if due_for_release(s, current_year)]
    still_pending = tuple(s for s in state.pending_festival_sales if not due_for_release(s, current_year))
    if not due:
        return state, []

    infos = []
    new_state = replace(state, pending_festival_sales=still_pending)
    for sale in due:
        buyer = STUDIOS.get(sale.buyer_studio_id)
        if buyer is None:
            continue  # a studio roster change shouldn't be possible, but never crash a career over it
        role = sale.result.role
        released = _buyer_terms_result(sale.result, buyer)
        bonus = (
            box_office_bonus_earned(released.gross, released.break_even, sale.box_office_bonus_share, sale.box_office_bonus_type)
            if sale.box_office_bonus_type else 0.0
        )

        update = resolve_standing_update(new_state.actor, role, released, sale.result.shoot)
        franchises = new_state.franchises
        if role.franchise_id and role.franchise_id in franchises:
            entry = franchises[role.franchise_id]
            new_trailing = FRANCHISE_TRAILING_GROSS_DECAY * entry.trailing_gross + (1.0 - FRANCHISE_TRAILING_GROSS_DECAY) * released.gross
            franchises = {**franchises, role.franchise_id: replace(entry, trailing_gross=new_trailing)}
        genre_heat = accumulate_heat(new_state.genre_heat, role.genre, released.roi)
        studio_relations = update_relationship(
            new_state.studio_relations, sale.buyer_studio_id, role.film_budget_millions, released.roi, released.gross,
        )
        money = replace(new_state.life.money, net_worth=new_state.life.money.net_worth + bonus)

        filed = replace(
            released, heat_delta=update.heat_delta, prestige_delta=update.prestige_delta,
            affection_delta=update.affection_delta, transformation=update.transformation,
            festival_sale_pending=False, festival_sale_buyer_studio_id=sale.buyer_studio_id, shoot=None,
        )
        new_state = replace(
            new_state, actor=update.state, franchises=franchises, genre_heat=genre_heat,
            studio_relations=studio_relations, life=replace(new_state.life, money=money),
            filmography=(*new_state.filmography, filed),
        )
        infos.append({
            "kind": "festival_sale_resolved",
            "genre": role.genre,
            "billing": role.billing,
            "buyer_studio_id": sale.buyer_studio_id,
            "buyer_studio_name": buyer.name,
            "sale_year": sale.sale_year,
            "release_year": current_year,
            "franchise_id": role.franchise_id,
            "film_critic_score": released.film_critic_score,
            "audience_score": released.audience_score,
            "budget_millions": round(released.budget, 1),
            "gross_millions": round(released.gross, 1),
            "marketing_millions": round(released.marketing, 1),
            "roi": round(released.roi, 2),
            "box_office_bonus_millions": round(bonus, 2),
            "heat_delta": round(update.heat_delta, 2),
            "prestige_delta": round(update.prestige_delta, 2),
            "affection_delta": round(update.affection_delta, 2),
            "transformation": update.transformation,
        })

    return new_state, infos
