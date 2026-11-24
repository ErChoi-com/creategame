"""design/part-06-leverage.md §6.4-6.5 — Indispensability, RecastCost, and the holdout.

The v9 fix this module must not regress: Indispensability has to be able to fall all the way to
zero (decay runs at every level once a property is live, not gated behind "still above 30") or a
finished franchise stays open forever, silently blocking every franchise after it.
"""
from __future__ import annotations

import random
from dataclasses import dataclass

from callback.engine.core.util import clamp, sigmoid

CHARACTER_ID_WEIGHT = 0.35
INSTALLMENTS_WEIGHT = 0.25
INSTALLMENTS_COEF = 22.0
STAR_POWER_WEIGHT = 0.20
CONTRACTUAL_HOLD_WEIGHT = 0.20

RECAST_COST_COEF = 0.55

# §6.4's v9 fix — decay always runs, not gated behind a "still above 30" threshold.
INDISPENSABILITY_DECAY = 0.92  # per year the property is dormant (no installment)
INDISPENSABILITY_FLOOR_RELEASE = 8.0  # below this, the property releases you entirely

# The holdout (§6.5).
HOLDOUT_PAY_CAP = 0.85
HOLDOUT_PAY_SLOPE = 0.085
HOLDOUT_PAY_CENTRE = 58.0
HOLDOUT_RECAST_CHANCE = 0.65
HOLDOUT_RAISE_BASE = 1.35
HOLDOUT_RAISE_COEF = 0.013
HOLDOUT_RAISE_CENTRE = 50.0
HOLDOUT_RAISE_CAP = 2.40
HOLDOUT_FAILURE_NOTORIETY = 15.0
HOLDOUT_REPEAT_PENALTY = -8.0

# §16.8's own "fee negotiation stance" idea, applied to the holdout: how you actually make the
# ask, not just whether you make it — resolve_holdout() used to have exactly one shape regardless.
# "public" is that original shape, unchanged (the default, so every existing caller/regression
# test that never passes posture keeps its exact old numbers). "quiet" is the new, real tradeoff:
# a private ask through the agent rather than a threat to the trades — a smaller shot at real
# money (both p_pay and the eventual raise ceiling take a real cut), but a failed one barely
# becomes public knowledge — much less notoriety, and the studio is less inclined to make a
# visible example out of a quiet no.
HOLDOUT_POSTURES = ("public", "quiet")
HOLDOUT_QUIET_INDISPENSABILITY_PENALTY = -10.0
HOLDOUT_QUIET_RAISE_CAP = 1.65
HOLDOUT_QUIET_NOTORIETY_DISCOUNT = 0.35
HOLDOUT_QUIET_RECAST_DISCOUNT = -0.15

# web-design/A-engine-change-specs.md §A.4 (E3) — whether a studio replaces you after a failed
# holdout was a flat 65%, which made the single highest-stakes gamble in the leverage system read
# the same whether you were the third lead of a first film or the face of a five-picture property.
# Indispensability especially: the meter the whole mechanic is named for had no effect on the
# outcome it exists to govern. Multiplicative and centred so the neutral case (indispensability 50,
# no protectiveness, first installment, no trailing gross, Standing 50) is still exactly 0.65.
RECAST_BASE = HOLDOUT_RECAST_CHANCE
RECAST_INDISPENSABILITY_COEF = 0.011  # per point below 50 — the whole point of the mechanic
RECAST_PROTECTIVENESS_COEF = 0.30  # a studio that guards a property recasts to keep it
RECAST_INSTALLMENT_COEF = 0.06  # per installment past the first — later = harder to replace
RECAST_TRAILING_GROSS_COEF = 0.0008  # per $M — a huge property survives anyone
RECAST_STANDING_COEF = 0.004  # per Standing point above 50
RECAST_BOUNDS = (0.10, 0.95)

# §A.4 (E8) — the third outcome. A holdout used to resolve as win-or-be-replaced; a real
# negotiation more often ends with the other side meeting you partway. Occupies the probability
# band immediately below the pay threshold, so it takes territory from "they refused", not from
# "they paid" — the ask does not become safer, it becomes less binary.
COUNTER_BAND = 0.18
COUNTER_RAISE_FRACTION = 0.45  # of the raise a full win would have given
COUNTER_NOTORIETY = 4.0  # vs HOLDOUT_FAILURE_NOTORIETY — a quiet compromise, not a public loss

# simulation._franchises.studio_protectiveness's pull on this same holdout — independent of, and
# subtracted after, the actor's own indispensability. A studio confident in the property itself
# doesn't need to keep paying up to keep any one person on it; the stronger the franchise, the less
# real leverage its own star holds over it. Default 0.0 (a standalone project, or a franchise with
# no real track record yet) leaves every existing call site's behavior exactly unchanged.
PROTECTIVENESS_RECAST_COEF = 0.35


def character_identification(prior: float, spotlight_this_installment: float, memorability: float) -> float:
    """Grows with installments, with Spotlight in the role, and with the character's memorability.
    design/ doesn't publish an exact growth formula beyond "grows with" these three; this pass's
    documented reading is an additive nudge, capped 0-100."""
    growth = 0.15 * max(0.0, spotlight_this_installment - 50.0) + 0.10 * memorability
    return clamp(prior + growth, 0.0, 100.0)


def indispensability(
    character_id: float,
    installments_starred: int,
    your_star_power: float,
    cast_average_star_power: float,
    contractual_hold: float,
) -> float:
    star_power_term = clamp(50.0 * (your_star_power / max(1.0, cast_average_star_power)), 0.0, 100.0)
    return clamp(
        CHARACTER_ID_WEIGHT * character_id
        + INSTALLMENTS_WEIGHT * min(100.0, INSTALLMENTS_COEF * installments_starred)
        + STAR_POWER_WEIGHT * star_power_term
        + CONTRACTUAL_HOLD_WEIGHT * contractual_hold,
        0.0, 100.0,
    )


def recast_cost(indispensability_value: float) -> float:
    return RECAST_COST_COEF * indispensability_value


def decay_dormant(indispensability_value: float) -> tuple[float, bool]:
    """One year of a property sitting dormant. Returns (new_value, released) — released is True
    once the value crosses the floor, at which point the franchise lets the actor go entirely
    (the v9 fix: this must run unconditionally, never gated on the value already being high)."""
    new_value = indispensability_value * INDISPENSABILITY_DECAY
    return new_value, new_value < INDISPENSABILITY_FLOOR_RELEASE


@dataclass(frozen=True)
class HoldoutResult:
    they_paid: bool
    recast: bool  # only meaningful if they_paid is False
    raise_multiplier: float
    notoriety_delta: float
    countered: bool = False  # §A.4 (E8) — they met you partway; they_paid is False, recast is False


def recast_probability(
    indispensability_value: float,
    studio_protectiveness: float = 0.0,
    installment_number: int = 1,
    trailing_gross_millions: float = 0.0,
    standing: float = 50.0,
    posture: str = "public",
) -> float:
    """§A.4 (E3) — the probability the studio replaces you outright once the holdout has failed,
    read off the five facts that decide it. Every argument defaults to its neutral value, so
    calling this with indispensability 50 and nothing else returns RECAST_BASE exactly."""
    p = RECAST_BASE
    p *= 1.0 - RECAST_INDISPENSABILITY_COEF * (indispensability_value - 50.0)
    p *= 1.0 + RECAST_PROTECTIVENESS_COEF * (studio_protectiveness / 100.0)
    p *= 1.0 - RECAST_INSTALLMENT_COEF * max(0, installment_number - 1)
    p *= 1.0 + RECAST_TRAILING_GROSS_COEF * max(0.0, trailing_gross_millions)
    p *= 1.0 - RECAST_STANDING_COEF * (standing - 50.0)
    p += HOLDOUT_QUIET_RECAST_DISCOUNT if posture == "quiet" else 0.0
    return clamp(p, *RECAST_BOUNDS)


def resolve_holdout(
    indispensability_value: float, prior_holdouts: int, rng: random.Random, studio_protectiveness: float = 0.0,
    posture: str = "public", installment_number: int = 1, trailing_gross_millions: float = 0.0,
    standing: float = 50.0,
) -> HoldoutResult:
    """posture ("public", the default, or "quiet" — see HOLDOUT_POSTURES above) changes the real
    inputs to this same formula, not a second formula: "public" reproduces this function's
    original, unparameterized behavior exactly, so every existing caller that never passes posture
    is untouched.

    installment_number/trailing_gross_millions/standing (§A.4, E3) feed the recast roll only — the
    pay roll's inputs are unchanged. All three default to their neutral value, so a pre-E3 caller
    sees RECAST_BASE, the flat number this used before."""
    if posture not in HOLDOUT_POSTURES:
        raise ValueError(f"unknown holdout posture: {posture}")
    effective_indispensability = (
        indispensability_value + HOLDOUT_REPEAT_PENALTY * prior_holdouts
        - PROTECTIVENESS_RECAST_COEF * studio_protectiveness
    )
    if posture == "quiet":
        effective_indispensability += HOLDOUT_QUIET_INDISPENSABILITY_PENALTY
    p_pay = HOLDOUT_PAY_CAP * sigmoid(HOLDOUT_PAY_SLOPE * (effective_indispensability - HOLDOUT_PAY_CENTRE))
    # One draw decides between the three outcomes, so the counter band sits immediately below the
    # pay threshold and takes its territory from "they refused" rather than from "they paid".
    roll = rng.random()
    they_paid = roll < p_pay

    raise_cap = HOLDOUT_QUIET_RAISE_CAP if posture == "quiet" else HOLDOUT_RAISE_CAP
    full_raise = min(
        HOLDOUT_RAISE_BASE + HOLDOUT_RAISE_COEF * (effective_indispensability - HOLDOUT_RAISE_CENTRE),
        raise_cap,
    )
    if they_paid:
        return HoldoutResult(they_paid=True, recast=False, raise_multiplier=full_raise, notoriety_delta=0.0)

    if roll < p_pay + COUNTER_BAND:
        # They didn't meet the ask, but they didn't walk either — a smaller raise, and the quiet
        # cost of having pushed. Not a recast: you are still in the picture.
        countered_raise = 1.0 + COUNTER_RAISE_FRACTION * (full_raise - 1.0)
        notoriety = COUNTER_NOTORIETY * (HOLDOUT_QUIET_NOTORIETY_DISCOUNT if posture == "quiet" else 1.0)
        return HoldoutResult(they_paid=False, recast=False, raise_multiplier=countered_raise,
                             notoriety_delta=notoriety, countered=True)

    recast_chance = recast_probability(
        indispensability_value, studio_protectiveness, installment_number,
        trailing_gross_millions, standing, posture)
    recast = rng.random() < recast_chance
    notoriety = HOLDOUT_FAILURE_NOTORIETY if recast else 0.0
    if posture == "quiet":
        notoriety *= HOLDOUT_QUIET_NOTORIETY_DISCOUNT
    return HoldoutResult(they_paid=False, recast=recast, raise_multiplier=1.0, notoriety_delta=notoriety)
