"""design/part-09-genres-franchises-and-tie-ins.md §9.5 — the sequel-value curve, fitted to real
box-office data: the first two installments usually out-earn the third, reception bottoms around
the fifth or sixth. Franchise leverage itself (recast cost, the holdout) lives in leverage/
indispensability.py; this is just the box-office bonus a given installment number carries.

v41 — the curve is a centre line, not a lookup. Two layers of variability sit on top of it:
  * per-franchise personality (FranchiseTraits, drawn once when a franchise is born): how long its
    first-sequel glow lasts, how much rushing hurts it, how long a gap it wants between films;
  * per-film noise (drawn once when an installment is locked in, via a passed random.Random).
Every function takes the rng and the traits as OPTIONAL arguments: leave both off and you get the
centre line exactly, so a preview or a legacy caller sees the typical franchise, not a made-up one.
"""
from __future__ import annotations

import random
from dataclasses import dataclass

from callback.engine.core.util import clamp

# The centre line: what a typical franchise earns per installment at average reception.
SEQUEL_BASE_BONUS = {1: 32.0, 2: 30.0, 3: 20.0, 4: 12.0, 5: 6.0, 6: 2.0}
SEQUEL_BONUS_AUDIENCE_CENTRE = 65.0

# How far one film's bonus can wander from its franchise's own line, as a share of the line.
SEQUEL_BONUS_FILM_SPREAD = 0.30
# Past the sixth installment the centre line is flat zero, but a long run isn't a guaranteed dud:
# with an rng, a late film can land a little above or below nothing (a surprise revival of
# interest, or a plain tired one). Kept small so no path leans on it.
SEQUEL_LATE_TAIL = (-3.0, 2.5)


@dataclass(frozen=True)
class FranchiseTraits:
    """One franchise's own personality. 1.0 / the centre value everywhere means 'typical'."""
    sequel_vigor: float = 1.0       # scales the whole sequel bonus: a hot property vs. a modest one
    curve_decay: float = 1.0        # >1 front-loads the curve (glow fades fast); <1 stretches it
    ideal_gap: float = 2.0          # years between films that feels right for this property
    gap_tolerance: float = 1.0      # how wide "feels right" is; small = fussy about spacing
    fatigue_bite: float = 1.0       # how hard a rushed or over-served audience punishes it
    staying_power: float = 1.0      # scales how long it can sit idle before the studio forgets it
    reboot_appeal: float = 1.0      # how readily it gets brought back from retirement
    spinoff_bar: float = 55.0       # indispensability the character needs before a spin-off is real


TYPICAL_TRAITS = FranchiseTraits()

# (low, high) draw ranges for each trait. Centres match the typical values above.
_TRAIT_RANGES = {
    "sequel_vigor": (0.75, 1.30),
    "curve_decay": (0.80, 1.30),
    "ideal_gap": (1.2, 3.4),
    "gap_tolerance": (0.6, 1.6),
    "fatigue_bite": (0.6, 1.6),
    "staying_power": (0.7, 1.5),
    "reboot_appeal": (0.5, 1.8),
    "spinoff_bar": (42.0, 70.0),
}


def draw_traits(rng: random.Random) -> FranchiseTraits:
    """Rolls a new franchise's personality. Each trait is drawn independently, so a property can be
    a fast-fading hit that reboots easily, or a slow burn that nobody much remembers."""
    return FranchiseTraits(**{name: rng.uniform(lo, hi) for name, (lo, hi) in _TRAIT_RANGES.items()})


def traits_for(franchise_id: str) -> FranchiseTraits:
    """A franchise's personality, the same every time for the same id — drawn from a Random seeded
    by the id itself, so no call site has to carry an rng just to give a new entry its traits and
    a reloaded game sees the same franchise."""
    return draw_traits(random.Random(f"franchise-traits:{franchise_id}"))


def sequel_bonus(
    installment_number: int,
    prior_audience_score: float,
    rng: random.Random | None = None,
    traits: FranchiseTraits = TYPICAL_TRAITS,
) -> float:
    reception_scale = prior_audience_score / SEQUEL_BONUS_AUDIENCE_CENTRE
    base = SEQUEL_BASE_BONUS.get(installment_number)
    if base is None:
        # Past the written curve: flat zero on the centre line, a small spread when rolling a film.
        if rng is None:
            return 0.0
        return rng.uniform(*SEQUEL_LATE_TAIL) * reception_scale * traits.sequel_vigor
    # curve_decay bends the later installments without moving the first: the first sequel is the
    # one real data says is reliably strong, it's the long tail that differs between properties.
    steps_in = max(0, installment_number - 1)
    shaped = base * traits.sequel_vigor / (traits.curve_decay ** (0.3 * steps_in))
    if rng is not None:
        shaped *= 1.0 + rng.uniform(-SEQUEL_BONUS_FILM_SPREAD, SEQUEL_BONUS_FILM_SPREAD)
    return shaped * reception_scale


# Not in design/ under this name, but a direct read of the same sequel-value curve's own logic:
# rushing installments out reads as cynical/oversaturated (a real audience penalty, not just
# flavor), while a well-spaced sequel benefits from real anticipation building in the gap.
# Neither applies to installment 1 — there's no "since last time" yet.
#
# v41 — a smooth curve around the franchise's own ideal gap, not two cliffs. At the typical
# traits (ideal gap 2 years, tolerance 1) this lands exactly on the old values at whole-year gaps:
# the rushed end tops out near the old penalty, the patient end near the old anticipation bonus.
FATIGUE_PENALTY = -8.0        # centre of the rushed-end size
ANTICIPATION_BONUS = 5.0      # centre of the patient-end size
SPACING_FILM_SPREAD = 0.25    # per-film wobble on whichever end applies


def spacing_modifier(
    installment_number: int,
    years_since_last_installment: float,
    rng: random.Random | None = None,
    traits: FranchiseTraits = TYPICAL_TRAITS,
) -> float:
    if installment_number <= 1:
        return 0.0
    # Where this gap sits relative to the franchise's own sweet spot, -1 (badly rushed) to +1
    # (long enough that anticipation has built), with a smooth run between.
    offset = clamp((years_since_last_installment - traits.ideal_gap) / max(traits.gap_tolerance, 0.1), -1.0, 1.0)
    if offset < 0.0:
        size = FATIGUE_PENALTY * traits.fatigue_bite
    else:
        size = ANTICIPATION_BONUS
    if rng is not None:
        size *= 1.0 + rng.uniform(-SPACING_FILM_SPREAD, SPACING_FILM_SPREAD)
    return abs(offset) * size
