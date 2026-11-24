"""design/part-07-the-director.md §7.1/§7.5 — "Casting is a gate you try to pass (actor) -> You
operate the gate (director): you run the utility function in §4.4 from the other side," and the
five real, in-project choices §7.5 builds on top of that reuse — each a genuine trade on the
eventual film's cast_star_power/fit/chaos, and for a bankable pick, the budget tier itself (§7.5's
own maxBudget formula) — not a blind sample the way an NPC-directed project still is.

§7.11 adds four more: "playing both" — the director casts themselves — isn't one flat choice, it's
the SAME billing-tier trade actor.offers.BILLINGS already models (a lead role is the whole show; an
extra is barely in the film at all), just picked by the director instead of landed by an actor's
own casting reads. SELF_CAST_BILLING_WEIGHT scales how much of that trade you're actually taking:
a lead self-cast is §7.11's full, "deliberately dangerous" case; a bit or extra part is a real but
much smaller version of the same risk. This module only carries the box-office side of it
(cast_star_power reads the player's own star_power, weighted by billing tier, not an NPC's
bankability; no fit penalty — you always fit your own vision — and no extra chaos). The real weight
of §7.11 (the Condition penalty, the Performance roll compounding PostLuck's own variance, the
vanity penalty) lives in simulation._director._resolve_directed_film/_finish_directed_film, which
are the ones that actually have the player's own Attributes/Standing in hand, scaled by the same
SELF_CAST_BILLING_WEIGHT this module defines.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass

from callback.engine.actor.attributes import Attributes
from callback.engine.actor.offers import Role, utility
from callback.engine.actor.persona import Persona
from callback.engine.core.meters import StandingModel
from callback.engine.core.util import clamp


def evaluate_candidate(
    candidate_attrs: Attributes,
    candidate_persona: Persona,
    candidate_standing: StandingModel,
    role: Role,
    candidate_age: int,
    candidate_quote: float,
) -> float:
    """The director's read on a candidate actor for a role — literally actor.offers.utility(),
    run with the candidate as the subject rather than the player. No new formula: this is a thin,
    discoverable wrapper naming that reuse, not a second Utility."""
    return utility(candidate_attrs, candidate_persona, candidate_standing, role, candidate_age, candidate_quote)


BANKABLE_WRONG_FIT = "bankable_wrong_fit"
RIGHT_ACTOR_NO_HEAT = "right_actor_no_heat"
DISCOVERY = "discovery"
YOUR_ROSTER = "your_roster"
DIFFICULT_GENIUS = "difficult_genius"

# §7.11 — "playing both," one choice per billing tier actor.offers.BILLINGS already names (lead/
# supporting/bit/extra — "extra" added here since a director casting themselves in their own
# background isn't gated the way a real casting director's non-union floor is).
SELF_CAST_LEAD = "self_cast_lead"
SELF_CAST_SUPPORTING = "self_cast_supporting"
SELF_CAST_BIT = "self_cast_bit"
SELF_CAST_EXTRA = "self_cast_extra"
SELF_CAST_CHOICES = (SELF_CAST_LEAD, SELF_CAST_SUPPORTING, SELF_CAST_BIT, SELF_CAST_EXTRA)

CASTING_CHOICES = (
    BANKABLE_WRONG_FIT, RIGHT_ACTOR_NO_HEAT, DISCOVERY, YOUR_ROSTER, DIFFICULT_GENIUS, *SELF_CAST_CHOICES,
)

# How much of §7.11's full "playing both" trade a given billing tier actually carries — 1.0 (lead)
# is the design doc's own literal case; the other three are real but proportionally smaller versions
# of the same Condition/Performance/vanity trade, not a separate mechanic. Chosen to roughly track
# each tier's own real screen presence, not BILLING_FEE_SHARE's money bands (a supporting part pays
# far less than half a lead's fee, but is genuinely more than half "in the film" for this purpose).
SELF_CAST_BILLING_WEIGHT = {
    SELF_CAST_LEAD: 1.00,
    SELF_CAST_SUPPORTING: 0.55,
    SELF_CAST_BIT: 0.25,
    SELF_CAST_EXTRA: 0.08,
}

# §7.5's own budget-unlock formula — bankability is literally how films get financed.
MAX_BUDGET_COEF = 3.0
MAX_BUDGET_EXP_COEF = 0.041


def max_budget_from_bankability(bankability: float) -> float:
    return MAX_BUDGET_COEF * math.exp(MAX_BUDGET_EXP_COEF * clamp(bankability, 0.0, 100.0))


FIT_PENALTY_WRONG_FIT = 18.0
DISCOVERY_MEAN = 35.0
DISCOVERY_VARIANCE_SD = 22.0
DIFFICULT_GENIUS_CHAOS = 0.15


@dataclass(frozen=True)
class CastingOutcome:
    choice: str
    cast_star_power: float
    fit_penalty: float
    chaos_delta: float
    reliable: bool  # "your roster" — a real Chemistry bonus, below-quote cost


def resolve_casting(choice: str, candidate_bankability: float, rng: random.Random) -> CastingOutcome:
    """candidate_bankability: the attached/considered actor's own Bankability (0-100) — for
    "discovery", this is ignored in favour of real, high-variance sampling instead (nobody knows
    what an unknown will do). For a SELF_CAST_* choice, the caller passes the player's own
    star_power (actor.standing.star_power) in this slot instead of an NPC's bankability — there's
    no "candidate" being evaluated, it's just the honest re-use of the same 0-100 box-office input,
    scaled down here by SELF_CAST_BILLING_WEIGHT (a background cameo doesn't sell tickets the way
    a top-billed star does, even when the cameo and the star are the same person)."""
    b = clamp(candidate_bankability, 0.0, 100.0)
    if choice == BANKABLE_WRONG_FIT:
        return CastingOutcome(choice, cast_star_power=b, fit_penalty=FIT_PENALTY_WRONG_FIT, chaos_delta=0.0, reliable=False)
    if choice == RIGHT_ACTOR_NO_HEAT:
        return CastingOutcome(choice, cast_star_power=clamp(b * 0.4, 0.0, 100.0), fit_penalty=0.0, chaos_delta=0.0, reliable=False)
    if choice == DISCOVERY:
        star_power = clamp(rng.gauss(DISCOVERY_MEAN, DISCOVERY_VARIANCE_SD), 0.0, 100.0)
        return CastingOutcome(choice, cast_star_power=star_power, fit_penalty=0.0, chaos_delta=0.0, reliable=False)
    if choice == YOUR_ROSTER:
        return CastingOutcome(choice, cast_star_power=b, fit_penalty=0.0, chaos_delta=0.0, reliable=True)
    if choice == DIFFICULT_GENIUS:
        return CastingOutcome(choice, cast_star_power=b, fit_penalty=0.0, chaos_delta=DIFFICULT_GENIUS_CHAOS, reliable=False)
    if choice in SELF_CAST_CHOICES:
        return CastingOutcome(choice, cast_star_power=b * SELF_CAST_BILLING_WEIGHT[choice], fit_penalty=0.0, chaos_delta=0.0, reliable=True)
    raise ValueError(f"unknown casting choice: {choice}")
