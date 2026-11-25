"""Combines health/addiction/family/money into one LifeState with a yearly advance step —
the life-layer analogue of simulation/career.py's simulate_year().
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field, replace

from callback.engine.life.addiction import AddictionState, advance as advance_addiction, advance_recovery
from callback.engine.life.family import FamilyState, maybe_generate_caretaking
from callback.engine.life.health import (
    INJURY_FLAGS,
    HealthState,
    after_idle_year,
    after_project,
    apply_injury,
    condition,
    injury_probability,
)
from callback.engine.life.money import MoneyState, apply_year as apply_money_year


@dataclass(frozen=True)
class LifeState:
    health: HealthState = field(default_factory=HealthState)
    addiction: AddictionState = field(default_factory=AddictionState)
    family: FamilyState = field(default_factory=FamilyState)
    money: MoneyState = field(default_factory=MoneyState)

    def condition(self, resilience: float) -> float:
        return condition(self.health, resilience, self.addiction.substance_load())

    def is_insurable(self) -> bool:
        return self.addiction.insurable


def advance_year(
    state: LifeState, rng: random.Random, gross_income_millions: float, worked_this_year: bool, age: int = 30,
    windfall_income_millions: float = 0.0, resilience: float = 50.0, role_is_physical: bool = False,
) -> tuple[LifeState, dict[str, float]]:
    """One year of the life layer. Returns (new_state, standing_deltas) — deltas from addiction
    progression (resilience/notoriety/affection) that the caller applies to the actor's own
    Standing/attributes, since LifeState doesn't hold those itself.

    windfall_income_millions: a one-time payout (a box-office bonus) — see money.apply_year's own
    docstring for why this is kept separate from gross_income_millions rather than pre-summed.

    resilience/role_is_physical (§A.7, R3) feed the injury roll on a worked year. Both default to
    the neutral case, so a caller that doesn't model them still gets the base rate rather than no
    risk at all — working is never free, which is the whole point of restoring this."""
    # §A.7 (R3) — a worked year now actually costs something. This line used to read
    # `state.health if worked_this_year else ...`, i.e. working was free forever.
    if worked_this_year:
        health = after_project(state.health)
        p_injury = injury_probability(
            role_is_physical, age, resilience,
            condition(health, resilience, state.addiction.substance_load()),
        )
        if rng.random() < p_injury:
            health = apply_injury(health, rng.choice(INJURY_FLAGS))
    else:
        health = after_idle_year(state.health)

    if state.addiction.stage == "recovery":
        addiction = advance_recovery(state.addiction, rng)
        deltas: dict[str, float] = {}
    else:
        addiction, deltas = advance_addiction(state.addiction, rng)

    money = apply_money_year(state.money, gross_income_millions, rng, windfall_income_millions=windfall_income_millions)
    family = maybe_generate_caretaking(state.family, age, rng)

    return replace(state, health=health, addiction=addiction, money=money, family=family), deltas
