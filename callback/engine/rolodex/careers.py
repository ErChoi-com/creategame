"""design/part-10-the-world.md §10.0 — the careers of the people you know, running without you.

    "A director you haven't worked with in fifteen years has not been standing still. Their
    DirectorSkill, their Prestige, their Signature — all evolving off-screen from the films *they*
    made, the overwhelming majority of which you were never cast in… when you finally work with
    them again, the person you're working with is not the person you remember."

That is the doc. The engine had a snapshot: `NPC.standing` was generated once and updated only for
the single NPC who took a role the player personally declined, `NPC.active` was documented as
"False once retired/dead" and nothing ever set it False, and the yearly Rolodex pass only re-ranked
who was being tracked. Nobody in the game aged, rose, fell, retired or died.

That absence had a visible consequence: §10.0's own "Loyal/Ally + their career ends → **Legacy**"
transition could never fire, because no career ever ended — which is half of why
`obituary_summary()["kept"]` was structurally always empty and the obituary always reported
"Nobody from the work is still in your life".

NOTHING HERE IS A NEW MODEL. The cast decays through the same `StandingModel.decay()` the player
does, with the player's own constants (`actor/standing.py`'s HEAT_KEEP / PRESTIGE_DECAY /
AFFECTION_DECAY / NOTORIETY_DECAY), and retires on the same age horizon the player's own run ends
at (`MAX_AGE`). The only genuinely new numbers are the retirement curve's two endpoints, which are
stated below rather than buried.
"""
from __future__ import annotations

import random
from dataclasses import replace

from callback.engine.actor.standing import (
    AFFECTION_DECAY,
    HEAT_KEEP,
    NOTORIETY_DECAY,
    PRESTIGE_DECAY,
)
from callback.engine.core.util import clamp
from callback.engine.rolodex.npc import ALLY, LEGACY_STATE, LOYAL, NPC, generate_npc
from callback.engine.rolodex.rolodex import Rolodex

# The cast is a working population, not a cohort: a run meets agents in their thirties and
# character actors in their seventies at the same party. Drawn once, at generation.
NPC_START_AGE_MEAN = 42.0
NPC_START_AGE_SD = 12.0
NPC_MIN_START_AGE = 24
NPC_MAX_START_AGE = 74

# Careers end on the same horizon the player's own does — `simulation/session/_base.MAX_AGE` is 90,
# and a run that reaches it is over. Nobody works forever; the curve runs from "people start going"
# to "everyone is gone", and it is the one genuinely new pair of numbers in this module.
RETIREMENT_START_AGE = 62
RETIREMENT_CERTAIN_AGE = 90

# An NPC the player never worked with is, from the game's point of view, idle — the same tier the
# player's own Heat decays at in a year with no work. The ones the background industry actually
# casts are credited separately (rolodex/casting.py), which is what produces rises against this
# baseline drift rather than a uniform slide.
NPC_IDLE_HEAT_KEEP = HEAT_KEEP["idle"]

# Who comes up when someone goes. The intake is young — that is the point of an intake, and it is
# what makes a late career feel like a room full of strangers rather than the same forty faces.
NEWCOMER_AGE_MEAN = 29.0
NEWCOMER_AGE_SD = 5.0
NEWCOMER_MAX_AGE = 42


def sample_start_age(npc_id: str) -> int:
    """A plausible working age, derived from the NPC's own id.

    Deliberately NOT drawn from the caller's `rng`. Adding a draw inside generate_npc() shifts the
    shared stream, and every seeded outcome in the engine moves with it — the same trap
    composer_options() already avoids by deriving its own seed ("browsing it never perturbs the
    main stream, and the same project offers the same names every time"). This is that technique:
    a local Random keyed on the id, so ages are stable and nothing downstream of NPC generation
    changes at all.
    """
    return int(
        clamp(
            random.Random(f"age:{npc_id}").gauss(NPC_START_AGE_MEAN, NPC_START_AGE_SD),
            NPC_MIN_START_AGE,
            NPC_MAX_START_AGE,
        )
    )


def retirement_probability(age: int) -> float:
    """Rises from nothing at RETIREMENT_START_AGE to certainty at RETIREMENT_CERTAIN_AGE.

    Linear on purpose. A career ending is not a cliff the player should be able to time, and a
    curve with more shape than this would imply a precision the rest of the model does not have.
    """
    if age < RETIREMENT_START_AGE:
        return 0.0
    if age >= RETIREMENT_CERTAIN_AGE:
        return 1.0
    span = RETIREMENT_CERTAIN_AGE - RETIREMENT_START_AGE
    return (age - RETIREMENT_START_AGE) / span


def advance_npc(npc: NPC, rng: random.Random, current_year: int = 0) -> NPC:
    """One year of someone else's career.

    They get a year older, their public standing drifts the way anyone's does when they are not
    working, and eventually they stop. An NPC who has already gone is left alone — a career ends
    once.
    """
    if not npc.active:
        return npc

    aged = replace(npc, age=npc.age + 1)

    if aged.standing is not None:
        standing = aged.standing.copy()
        standing.decay({
            "heat": NPC_IDLE_HEAT_KEEP,
            "prestige": PRESTIGE_DECAY,
            "affection": AFFECTION_DECAY,
            "notoriety": NOTORIETY_DECAY,
        })
        aged = replace(aged, standing=standing)

    if rng.random() < retirement_probability(aged.age):
        # §10.0 §Losing them — "when a Loyal or Ally NPC's own simulated career ends… the edge
        # converts to Legacy: no more interactions, but a permanent entry, read back by the
        # obituary." Everyone else simply goes quiet; a stranger retiring is not a relationship
        # you had, and turning it into one would cheapen the entry.
        state = LEGACY_STATE if aged.relationship_state in (LOYAL, ALLY) else aged.relationship_state
        aged = replace(aged, active=False, relationship_state=state, retired_year=current_year)

    return aged


def advance_careers(
    rolodex: Rolodex, rng: random.Random, current_year: int = 0,
) -> tuple[Rolodex, tuple[str, ...]]:
    """A year passing for everyone the player knows.

    Returns the updated Rolodex and the ids of anyone whose career ended this year, so the caller
    can surface it — §10.0 lists "a retirement" among the things the trades exist to report, and a
    world that changes invisibly is indistinguishable from noise (07's third rule).

    THE INDUSTRY REPLENISHES. Retiring the cast without replacing it empties the world: a career
    runs from twenty-two to ninety, and a fixed pool retires out from under it entirely by the
    halfway mark, leaving the second half of every run with nobody in it. New people come up
    instead, which is both what actually happens and the more interesting rule — the room you knew
    at twenty-five is gone by sixty, and the people in it now do not know you. That gives the
    Rolodex a clock it did not have.
    """
    npcs = dict(rolodex.npcs)
    retired: list[str] = []
    for npc_id, npc in rolodex.npcs.items():
        advanced = advance_npc(npc, rng, current_year)
        if npc.active and not advanced.active:
            retired.append(npc_id)
        npcs[npc_id] = advanced

    for _ in retired:
        newcomer_id = f"n_{len(npcs):03d}"
        # Newcomers start at the young end: this is the industry's intake, not a random draw from
        # the same working population the run began with.
        newcomer = generate_npc(rng, newcomer_id)
        npcs[newcomer_id] = replace(
            newcomer,
            age=int(
                clamp(
                    random.Random(f"newcomer:{newcomer_id}").gauss(NEWCOMER_AGE_MEAN, NEWCOMER_AGE_SD),
                    NPC_MIN_START_AGE,
                    NEWCOMER_MAX_AGE,
                )
            ),
        )

    return replace(rolodex, npcs=npcs), tuple(retired)
