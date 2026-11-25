"""design/part-04-the-actor.md §4.7 — the shoot & the Performance roll.

Performance is private: the caller may report a qualitative, confidence-graded estimate of it to
a player, but the number itself is never revealed within a run. This module just resolves it.

Condition (§11.1 — health, burnout debt, substance load, Resilience) is part of the Life layer,
out of this pass's scope; resolve_performance takes `condition` as a direct 0-100 input rather
than computing it, with a documented healthy-baseline default for callers that don't have a Life
layer yet.
"""
from __future__ import annotations

import random
from dataclasses import dataclass

from callback.engine.actor.attributes import Attributes
from callback.engine.core.util import clamp

BASE_CRAFT = 0.28
BASE_INSTINCT = 0.18
BASE_PRESENCE = 0.16
BASE_FIT = 0.16
BASE_PREP = 0.12
BASE_CHEMISTRY = 0.10
BASE_DIRECTOR_COMMAND = 0.06
DIRECTOR_COMMAND_CENTRE = 50.0

DIRECTION_MULT_BASE = 0.86
DIRECTION_MULT_COEF = 0.0028

CONDITION_MULT_BASE = 0.80
CONDITION_MULT_COEF = 0.0020
DEFAULT_CONDITION = 78.0  # a healthy baseline, absent a Life-layer Condition model

ROLL_SIGMA_BASE = 16.0
ROLL_SIGMA_CRAFT_COEF = 0.09  # craft = consistency

TRANSCENDENCE_INSTINCT_DIVISOR = 320.0
TRANSCENDENCE_LO = 9.0
TRANSCENDENCE_HI = 26.0

# web-design/A-engine-change-specs.md §A.5 (E5) — transcendence was `rng.random() < instinct /
# DIVISOR`, a one-factor roll: the single best thing that can happen in a performance ignored
# whether you were rested, whether you had prepared, who you were playing against, and whether you
# had taken any risk at all. The coefficients are centred so an actor at Condition 50 / prep 50 /
# chemistry 50 who took a risk gets exactly the pre-change probability.
TRANSCEND_CONDITION_COEF = 0.006  # per Condition point above 50
TRANSCEND_PREP_COEF = 0.004
TRANSCEND_CHEMISTRY_COEF = 0.003
TRANSCEND_REQUIRES_RISK = True  # a scene played entirely safe cannot transcend — 15 §1a

# §A.5 (E5) — takes. The only change in this pass that adds player power, and the only one gated
# on statistical balance verification (simulation/verify.py against design/part-14). Asking for
# another take is granted on the room's real conditions, not on request: a lead on a patient
# director's set gets one; a bit player on a lean shoot does not.
TAKE_BASE_GRANT = 0.45
TAKE_COMMAND_COEF = 0.006  # per Command point above 50 — a director in control can afford to indulge
TAKE_EFFICIENCY_COEF = -0.005  # per Efficiency point above 50 — lean shoots don't
TAKE_RELATIONSHIP_COEF = 0.004  # per relationship point above neutral
TAKE_BILLING = {"lead": 1.25, "supporting": 1.00, "bit": 0.60, "extra": 0.20}
TAKE_FATIGUE_MULT = 0.55  # compounding, per take already granted this scene
TAKE_GRANT_BOUNDS = (0.05, 0.90)
TAKE_MAX_PER_SCENE = 3  # a hard ceiling regardless of rolls

TAKE_SIGMA_NARROWING = 0.70  # each retake's variance, against the previous roll
TAKE_CONDITION_COST = 1.5  # per take — the cost that should bind if E5 proves too strong
TAKE_PATIENCE_COST = 1.0  # director relationship, per take


def transcendence_probability(
    instinct: float,
    condition: float = 50.0,
    prep: float = 50.0,
    chemistry: float = 50.0,
    took_risk: bool = True,
) -> float:
    """§A.5 (E5) — the chance a performance becomes more than the sum of its inputs.

    TRANSCEND_REQUIRES_RISK is the load-bearing clause: a scene played entirely at the note cannot
    transcend at all. Without it, safe play owned both the reliable outcome and the best one, which
    is what left BEYOND and AGAINST with no identity (15 §1a). Neutral: Condition/prep/chemistry at
    50 with a risk taken returns instinct / TRANSCENDENCE_INSTINCT_DIVISOR — the pre-E5 value."""
    if TRANSCEND_REQUIRES_RISK and not took_risk:
        return 0.0
    p = max(0.0, instinct) / TRANSCENDENCE_INSTINCT_DIVISOR
    p *= 1.0 + TRANSCEND_CONDITION_COEF * (condition - 50.0)
    p *= 1.0 + TRANSCEND_PREP_COEF * (prep - 50.0)
    p *= 1.0 + TRANSCEND_CHEMISTRY_COEF * (chemistry - 50.0)
    return clamp(p, 0.0, 1.0)


def take_grant_probability(
    director_command: float = 50.0,
    director_efficiency: float = 50.0,
    director_relationship: float = 50.0,
    billing: str = "supporting",
    takes_already_granted: int = 0,
) -> float:
    """§A.5 (E5) — whether the director gives you another one. Not a request the player can spend
    their way out of: it reads the room. A patient director with time and a good opinion of you
    says yes; a lean shoot with a bit player asking for a fourth take does not.

    Neutral: Command/Efficiency/relationship at 50, supporting billing, no takes yet →
    TAKE_BASE_GRANT exactly."""
    if takes_already_granted >= TAKE_MAX_PER_SCENE:
        return 0.0
    p = TAKE_BASE_GRANT
    p += TAKE_COMMAND_COEF * (director_command - 50.0)
    p += TAKE_EFFICIENCY_COEF * (director_efficiency - 50.0)
    p += TAKE_RELATIONSHIP_COEF * (director_relationship - 50.0)
    p *= TAKE_BILLING.get(billing, 1.0)
    p *= TAKE_FATIGUE_MULT ** max(0, takes_already_granted)
    return clamp(p, *TAKE_GRANT_BOUNDS)


def request_take(
    rng: random.Random,
    director_command: float = 50.0,
    director_efficiency: float = 50.0,
    director_relationship: float = 50.0,
    billing: str = "supporting",
    takes_already_granted: int = 0,
) -> bool:
    """The ask. Returns whether it was granted; the caller pays TAKE_CONDITION_COST and
    TAKE_PATIENCE_COST for a granted take, and nothing for a refused one."""
    return rng.random() < take_grant_probability(
        director_command, director_efficiency, director_relationship, billing, takes_already_granted)


def take_sigma_scale(takes_already_granted: int) -> float:
    """§A.5 (E5) — each retake rolls again with narrowed variance and the better result is kept.
    Narrowing rather than re-rolling flat is what stops takes from being a pure upside lever: a
    fourth take on a performance that is already going well can only tighten around it."""
    return TAKE_SIGMA_NARROWING ** max(0, takes_already_granted)


@dataclass(frozen=True)
class PerformanceResult:
    performance: float
    base: float
    direction_mult: float
    condition_mult: float
    roll: float
    transcendent: bool


def resolve_performance(
    attrs: Attributes,
    fit: float,
    prep: float,
    chemistry: float,
    director_command: float,
    director_skill: float,
    rng: random.Random,
    condition: float = DEFAULT_CONDITION,
    took_risk: bool = True,
    sigma_scale: float = 1.0,
) -> PerformanceResult:
    """took_risk/sigma_scale (§A.5, E5) come from the scene: whether any dial was played BEYOND or
    AGAINST, and how much the variance has already been narrowed by earlier takes. Both default to
    the pre-E5 behaviour — a caller with no scene context rolls at full sigma and is allowed to
    transcend, exactly as before."""
    base = (
        BASE_CRAFT * attrs.craft
        + BASE_INSTINCT * attrs.instinct
        + BASE_PRESENCE * attrs.presence
        + BASE_FIT * fit
        + BASE_PREP * prep
        + BASE_CHEMISTRY * chemistry
        + BASE_DIRECTOR_COMMAND * (director_command - DIRECTOR_COMMAND_CENTRE)
    )
    direction_mult = DIRECTION_MULT_BASE + DIRECTION_MULT_COEF * director_skill
    condition_mult = CONDITION_MULT_BASE + CONDITION_MULT_COEF * condition

    sigma = max(0.1, ROLL_SIGMA_BASE - ROLL_SIGMA_CRAFT_COEF * attrs.craft) * max(0.0, sigma_scale)
    roll = rng.gauss(0.0, sigma)

    performance = base * direction_mult * condition_mult + roll

    transcendent = rng.random() < transcendence_probability(
        attrs.instinct, condition, prep, chemistry, took_risk)
    if transcendent:
        performance += rng.uniform(TRANSCENDENCE_LO, TRANSCENDENCE_HI)

    performance = clamp(performance, 0.0, 100.0)

    return PerformanceResult(
        performance=performance,
        base=base,
        direction_mult=direction_mult,
        condition_mult=condition_mult,
        roll=roll,
        transcendent=transcendent,
    )
