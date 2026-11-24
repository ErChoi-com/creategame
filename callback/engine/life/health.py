"""design/part-11-the-life.md §11.1 — health. Condition (the multiplier actor/performance.py's
resolve_performance() reads) is derived from Health, burnout debt, substance load, and Resilience.
"""
from __future__ import annotations

from dataclasses import dataclass, replace

from callback.engine.core.util import clamp

CONDITION_BASE = 70.0
CONDITION_HEALTH_COEF = 0.20
CONDITION_HEALTH_CENTRE = 50.0
CONDITION_RESILIENCE_COEF = 0.10
CONDITION_RESILIENCE_CENTRE = 50.0

BURNOUT_GAIN_PER_PROJECT = 4.0
BURNOUT_RECOVERY_PER_IDLE_YEAR = 6.0
INJURY_HEALTH_COST = 15.0
INJURY_PHYSICALITY_CAP_CHANCE = 0.30  # of an injury event, the chance it permanently caps Physicality

# web-design/A-engine-change-specs.md §A.7 (R3) — after_project() and apply_injury() were written,
# tested, and never called: life/state.advance_year() left Health untouched on a worked year, so a
# career could work every year of its length at no physical cost and nothing ever pushed back.
# Restoring the call restores the brake design/part-11 §11.1 always specified.
#
# Injury is a real event rather than a certainty, and per the no-coinflip rule it reads the body it
# is happening to: an old, brittle, exhausted actor on a stunt-heavy shoot is in real danger; a
# rested young one on a chamber drama is close to safe.
INJURY_BASE_CHANCE = 0.06  # per worked year
INJURY_PHYSICAL_ROLE_MULT = 2.10  # an action/stunt-heavy shoot
INJURY_AGE_COEF = 0.015  # per year above 40
INJURY_RESILIENCE_COEF = 0.008  # per Resilience point above 50 (reduces)
INJURY_CONDITION_COEF = 0.006  # per Condition point above 50 (reduces)
INJURY_BOUNDS = (0.01, 0.35)

INJURY_FLAGS = ("back_injury", "knee_reconstruction", "shoulder_damage", "chronic_pain", "hearing_loss")


@dataclass(frozen=True)
class HealthState:
    health: float = 75.0
    burnout_debt: float = 0.0
    conditions: tuple[str, ...] = ()  # permanent flags, e.g. "knee_reconstruction"

    def clamped(self) -> "HealthState":
        return replace(self, health=clamp(self.health, 0.0, 100.0), burnout_debt=clamp(self.burnout_debt, 0.0, 60.0))


def condition(health_state: HealthState, resilience: float, substance_load: float) -> float:
    return clamp(
        CONDITION_BASE
        + CONDITION_HEALTH_COEF * (health_state.health - CONDITION_HEALTH_CENTRE)
        - health_state.burnout_debt
        - substance_load
        + CONDITION_RESILIENCE_COEF * (resilience - CONDITION_RESILIENCE_CENTRE),
        0.0, 100.0,
    )


def after_project(health_state: HealthState) -> HealthState:
    return replace(health_state, burnout_debt=health_state.burnout_debt + BURNOUT_GAIN_PER_PROJECT).clamped()


def after_idle_year(health_state: HealthState) -> HealthState:
    return replace(health_state, burnout_debt=max(0.0, health_state.burnout_debt - BURNOUT_RECOVERY_PER_IDLE_YEAR)).clamped()


def injury_probability(
    role_is_physical: bool = False,
    age: int = 30,
    resilience: float = 50.0,
    condition_value: float = 50.0,
) -> float:
    """§A.7 (R3) — the chance a worked year costs you something that does not heal. Neutral (a
    non-physical role, under 40, Resilience and Condition at 50) is INJURY_BASE_CHANCE."""
    p = INJURY_BASE_CHANCE
    p *= INJURY_PHYSICAL_ROLE_MULT if role_is_physical else 1.0
    p *= 1.0 + INJURY_AGE_COEF * max(0, age - 40)
    p *= 1.0 - INJURY_RESILIENCE_COEF * (resilience - 50.0)
    p *= 1.0 - INJURY_CONDITION_COEF * (condition_value - 50.0)
    return clamp(p, *INJURY_BOUNDS)


def apply_injury(health_state: HealthState, flag: str) -> HealthState:
    return replace(
        health_state,
        health=health_state.health - INJURY_HEALTH_COST,
        conditions=(*health_state.conditions, flag),
    ).clamped()
