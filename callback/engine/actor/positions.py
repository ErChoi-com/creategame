"""design/part-05-the-work.md §5.5, §5.7 — the four positions, the contrast budget, and the two
named modifiers (Generosity, Upstaging) that consume/produce Spotlight and CraftContribution around a scene.
"""
from __future__ import annotations

from dataclasses import dataclass

WITH, BENEATH, BEYOND, AGAINST = "with", "beneath", "beyond", "against"
POSITIONS = (WITH, BENEATH, BEYOND, AGAINST)

# §5.5 — internal vocabulary -> what the player actually clicks. Not used by any formula below;
# kept here because it's the canonical mapping and this is where a UI layer should read it from.
PLAYER_LABELS = {WITH: "Match it", BENEATH: "Hold back", BEYOND: "Go big", AGAINST: "Play against it"}

# web-design/15-the-shoot.md §1a — BEYOND was priced at 2 while paying less than BENEATH at 1 on
# every dial, and on Size it was strictly worse than the free WITH. Two dominations, so a player
# reading the table correctly never picked it: the "go big" position was decoration. Repriced to 1
# alongside the READ_TABLE corrections below, which is what gives it an identity (the cheap risk)
# distinct from AGAINST (the expensive one).
POSITION_COST = {WITH: 0, BENEATH: 1, BEYOND: 1, AGAINST: 3}

# §A.4 (E4) — where each position sits relative to the note, so cost can be *distance travelled*
# rather than an absolute lookup. AGAINST is off-axis: it is the furthest move from anywhere.
POSITION_AXIS = {WITH: 0, BENEATH: -1, BEYOND: 1, AGAINST: 2}


def position_distance_cost(note_position: str, chosen: str) -> int:
    """§A.4 (E4) — the contrast budget now prices *deviation from the director's note*, not
    deviation from a fixed neutral. Following the note is free whatever the note asks for; the
    expensive thing is disagreeing with it, which is the decision the shoot is actually about.

    Neutral: when every note is WITH, this returns exactly POSITION_COST above, so a caller with
    no note to hand is unchanged."""
    if chosen == note_position:
        return 0
    if AGAINST in (note_position, chosen):
        return POSITION_COST[AGAINST]
    return abs(POSITION_AXIS[chosen] - POSITION_AXIS[note_position])

DIALS = ("energy", "volume", "warmth", "speed")
# §5.5 — internal dial name -> player-facing label (Energy and Warmth are shown unchanged).
DIAL_LABELS = {"energy": "Energy", "volume": "Size", "warmth": "Warmth", "speed": "Tempo"}

# (whatItDoesForYou, whatItDoesForTheFilm) per dial per position — §5.5's READ table.
# 15 §1a — the two BEYOND film-values marked below were the other half of the domination: at
# -0.5 on Energy and -1.5 on Size, going big cost the film more than it ever returned to you.
# Raised to 0.0 / -0.5 so BEYOND is a genuine trade (good for you, mildly costly to the film)
# rather than a strictly worse BENEATH.
READ_TABLE: dict[str, dict[str, tuple[float, float]]] = {
    "energy": {WITH: (0.5, 1.5), BENEATH: (2.5, 1.0), BEYOND: (1.0, 0.0), AGAINST: (4.5, 0.5)},
    "volume": {WITH: (0.5, 1.5), BENEATH: (3.0, 1.5), BEYOND: (0.5, -0.5), AGAINST: (3.5, 0.0)},
    "warmth": {WITH: (0.5, 1.5), BENEATH: (1.5, 0.5), BEYOND: (2.0, 0.5), AGAINST: (4.0, -0.5)},
    "speed": {WITH: (0.5, 1.5), BENEATH: (2.0, 1.0), BEYOND: (2.5, 0.0), AGAINST: (3.0, 0.5)},
}

# §5.5's own worked examples of genre reweighting: "stillness worth 1.5x in horror, 0.7x in
# action" (read as the Beneath position specifically — the position that embodies stillness);
# "speed worth 1.6x in comedy, 0.8x in drama" (read as the Speed dial, any position on it). Genres
# not listed default to 1.0 (unweighted) — these four are the only pairs design/ states explicitly.
GENRE_POSITION_REWEIGHT: dict[tuple[str, str], float] = {
    ("horror", BENEATH): 1.5,
    ("action", BENEATH): 0.7,
}
GENRE_DIAL_REWEIGHT: dict[tuple[str, str], float] = {
    ("comedy", "speed"): 1.6,
    ("drama", "speed"): 0.8,
}

CONTRAST_BUDGET_DIVISOR = 28.0
OVERSPEND_SPOTLIGHT_COEF = 5.0
OVERSPEND_CRAFT_CONTRIBUTION_COEF = 3.0

GENEROSITY_YOU_SPOTLIGHT = -1.5
GENEROSITY_THEM_SPOTLIGHT = 2.5
GENEROSITY_FILM_CRAFT_CONTRIBUTION = 1.5
GENEROSITY_FAVOUR = 1

UPSTAGING_YOU_SPOTLIGHT = 2.0
UPSTAGING_THEM_SPOTLIGHT = -2.0
UPSTAGING_FILM_CRAFT_CONTRIBUTION = -1.5


def contrast_budget(craft: float, director_command: float) -> float:
    return (craft + director_command) / CONTRAST_BUDGET_DIVISOR


def _reweight(genre: str, dial: str, position: str) -> float:
    return GENRE_POSITION_REWEIGHT.get((genre, position), 1.0) * GENRE_DIAL_REWEIGHT.get((genre, dial), 1.0)


@dataclass(frozen=True)
class SceneRead:
    for_you: float
    for_film: float
    cost: float
    overspend: float


def resolve_scene_positions(
    choices: dict[str, str], genre: str, budget: float, note: dict[str, str] | None = None,
) -> SceneRead:
    """choices maps each of DIALS to one of POSITIONS. Returns the combined read plus any
    overspend against `budget` (already computed via contrast_budget()).

    note (§A.4, E4) is the director's note for this scene — the same dial->position mapping.
    Given, cost is each dial's distance from what the note asked for; omitted, every dial prices
    from WITH, which position_distance_cost() reproduces exactly as POSITION_COST. So a caller
    with no note is unchanged, and a caller whose director asked for WITH everywhere gets the
    same numbers either way."""
    # A dial the caller left out is one they did not answer, and an unanswered dial is a real
    # answer: it means "whatever was asked for". `note` is already read that way one line down, and
    # Session.play_scene() accepts a partial dict without complaint — so indexing `choices[d]`
    # directly turned a partial scene into a KeyError at choose_release(), a whole shoot later,
    # rather than a defaulted position at the call that was actually incomplete.
    def _chosen(dial: str) -> str:
        return choices.get(dial, (note or {}).get(dial, WITH))

    total_cost = sum(
        position_distance_cost((note or {}).get(d, WITH), _chosen(d)) for d in DIALS
    )
    overspend = max(0.0, total_cost - budget)

    for_you = 0.0
    for_film = 0.0
    for d in DIALS:
        position = _chosen(d)
        base_you, base_film = READ_TABLE[d][position]
        w = _reweight(genre, d, position)
        for_you += base_you * w
        for_film += base_film * w

    return SceneRead(for_you=for_you, for_film=for_film, cost=total_cost, overspend=overspend)


def overspend_penalty(overspend: float) -> tuple[float, float]:
    """Returns (spotlight_penalty, craft_contribution_penalty) — both already negative-signed deltas."""
    if overspend <= 0:
        return 0.0, 0.0
    return -OVERSPEND_SPOTLIGHT_COEF * overspend, -OVERSPEND_CRAFT_CONTRIBUTION_COEF * overspend


@dataclass(frozen=True)
class ModifierResult:
    you_spotlight: float
    them_spotlight: float
    film_craft_contribution: float
    you_favour: float = 0.0
    affinity_delta: float = 0.0


def generosity(their_affinity_gain: float = 0.0) -> ModifierResult:
    """Playing Beneath on a dial where your scene partner plays Beyond or Against."""
    return ModifierResult(
        you_spotlight=GENEROSITY_YOU_SPOTLIGHT,
        them_spotlight=GENEROSITY_THEM_SPOTLIGHT,
        film_craft_contribution=GENEROSITY_FILM_CRAFT_CONTRIBUTION,
        you_favour=GENEROSITY_FAVOUR,
        affinity_delta=their_affinity_gain,
    )


def upstaging(affinity_loss: float = -1.0) -> ModifierResult:
    """Playing Beyond in a scene partner's moment."""
    return ModifierResult(
        you_spotlight=UPSTAGING_YOU_SPOTLIGHT,
        them_spotlight=UPSTAGING_THEM_SPOTLIGHT,
        film_craft_contribution=UPSTAGING_FILM_CRAFT_CONTRIBUTION,
        affinity_delta=affinity_loss,
    )
