"""web-design/15-the-shoot.md §2 — the scene, the director's note, and the gap between them.

design/part-05-the-work.md §5.5 gives the shoot its four dials and four positions, but nothing in
it describes *the scene you are shooting*. The player therefore set four abstract dials against no
fiction at all, which is why the shoot read as a stat allocation rather than as work: there was no
text to have an opinion about, and no one in the room with an opinion of their own.

This module supplies both halves of that missing context.

- SCENE_DESCRIPTORS gives every scene a shape (what kind of beat it is) and, per genre, the
  position each dial *actually* rewards — the scene's own truth.
- director_note_for_scene() is what you are told to do, which is not always the same thing.

The divergence is the point. A director with real Vision usually reads the scene correctly and the
note is worth following; a weak one is frequently wrong, and following them costs you. Because the
contrast budget now prices distance from the note (actor/positions.position_distance_cost), that
disagreement has a real price attached — which is what makes it a decision rather than a reading
comprehension exercise.

Instinct is the *read* on all of this and never a second power stat: INSTINCT_READ_THRESHOLDS
governs how much of the truth the client may disclose, never what the truth is.
"""
from __future__ import annotations

import random
from dataclasses import dataclass

from callback.engine.actor.positions import AGAINST, BENEATH, BEYOND, DIALS, WITH
from callback.engine.core.util import clamp

# §15 §2 — the eight scene shapes a project draws from. Each names a kind of beat, and carries the
# dial the beat lives or dies on (its `pivot`), which is the dial where getting the position wrong
# is most visible. Ordered loosely from quietest to loudest.
SCENE_SHAPES = (
    "confession", "argument", "seduction", "refusal",
    "reunion", "threat", "collapse", "arrival",
)

SCENE_DESCRIPTIONS: dict[str, str] = {
    "confession": "A room with one door. You tell them the thing you have not told anyone.",
    "argument": "It has been going for an hour before the camera finds you. Neither of you is wrong.",
    "seduction": "Nobody says what this is. Everybody in the room knows what this is.",
    "refusal": "They ask. You have already decided. You let them finish anyway.",
    "reunion": "You knew this was coming and you still have not decided how to stand.",
    "threat": "No voice is raised. Something is being promised.",
    "collapse": "The thing you were holding together stops being held together.",
    "arrival": "You walk in and the room reorganizes itself around you.",
}

SCENE_PIVOT: dict[str, str] = {
    "confession": "volume", "argument": "energy", "seduction": "warmth", "refusal": "speed",
    "reunion": "warmth", "threat": "volume", "collapse": "energy", "arrival": "energy",
}

# What each shape's pivot dial actually wants, before genre bends it. The three non-pivot dials
# default to WITH — a scene has one thing it is about, not four.
SCENE_PIVOT_TRUTH: dict[str, str] = {
    "confession": BENEATH, "argument": BEYOND, "seduction": BENEATH, "refusal": BENEATH,
    "reunion": AGAINST, "threat": BENEATH, "collapse": BEYOND, "arrival": BEYOND,
}

# §15 §2 — genre reads the same beat differently: a horror confession wants less than a musical
# one does. Only the pairs where the genre genuinely overrides the shape's default are listed;
# everything else takes SCENE_PIVOT_TRUTH unchanged.
GENRE_PIVOT_OVERRIDE: dict[tuple[str, str], str] = {
    ("horror", "confession"): BENEATH,
    ("horror", "arrival"): BENEATH,
    ("comedy", "confession"): BEYOND,
    ("comedy", "collapse"): BEYOND,
    ("comedy", "threat"): BEYOND,
    ("musical", "confession"): BEYOND,
    ("musical", "reunion"): BEYOND,
    ("drama", "argument"): BENEATH,
    ("drama", "collapse"): BENEATH,
    ("action", "confession"): WITH,
    ("action", "threat"): BEYOND,
    ("superhero", "arrival"): BEYOND,
    ("war", "collapse"): BENEATH,
    ("crime", "threat"): BENEATH,
    ("western", "threat"): BENEATH,
    ("romance", "reunion"): BEYOND,
}

# §A.4 (E4) — how often the note misreads the scene, as a function of the director's Vision.
# Bounded at both ends on purpose: even a great director is sometimes wrong about a scene, and a
# bad one is sometimes right, so "who is directing" is a strong read and never a certainty.
NOTE_ACCURACY_CENTRE = 55.0  # Vision at which the note usually matches the scene
NOTE_ACCURACY_SLOPE = 0.030  # per Vision point
NOTE_DIVERGENCE_BASE = 0.35
NOTE_DIVERGENCE_BOUNDS = (0.05, 0.70)
NOTE_DIVERGENCE_DIALS = (1, 2)  # how many dials diverge when it happens

# §A.4 (E4) — purely a client-facing disclosure level. It changes what the player is *shown* about
# the gap between note and scene, never the outcome of anything. This is the line that keeps
# Instinct a perception stat instead of a second power stat.
INSTINCT_READ_THRESHOLDS = ((0, "note_only"), (45, "something_off"), (70, "full_read"))


def instinct_read_level(instinct: float) -> str:
    """Which of INSTINCT_READ_THRESHOLDS' disclosure levels this actor has earned."""
    level = INSTINCT_READ_THRESHOLDS[0][1]
    for threshold, name in INSTINCT_READ_THRESHOLDS:
        if instinct >= threshold:
            level = name
    return level


def note_divergence_probability(director_vision: float) -> float:
    """§A.4 (E4) — how likely this director's note is to be wrong about this scene.
    Vision 90 -> ~0.24; Vision 20 -> ~0.70 (bounded). Following a bad director is a real risk,
    and it is one the player can read before agreeing to the picture."""
    return clamp(
        NOTE_DIVERGENCE_BASE - NOTE_ACCURACY_SLOPE * (director_vision - NOTE_ACCURACY_CENTRE),
        *NOTE_DIVERGENCE_BOUNDS,
    )


@dataclass(frozen=True)
class Scene:
    """One beat of the shoot. `truth` is what the scene actually rewards; `note` is what the
    director asked for. They agree unless this director misread it."""
    index: int
    shape: str
    description: str
    pivot: str
    truth: dict[str, str]
    note: dict[str, str]

    @property
    def note_diverges(self) -> bool:
        return self.note != self.truth

    def diverging_dials(self) -> tuple[str, ...]:
        return tuple(d for d in DIALS if self.note[d] != self.truth[d])


def scene_truth(shape: str, genre: str) -> dict[str, str]:
    """The positions this scene actually rewards — the pivot dial per SCENE_PIVOT_TRUTH (bent by
    genre where GENRE_PIVOT_OVERRIDE says so), every other dial WITH."""
    pivot = SCENE_PIVOT[shape]
    wanted = GENRE_PIVOT_OVERRIDE.get((genre, shape), SCENE_PIVOT_TRUTH[shape])
    return {d: (wanted if d == pivot else WITH) for d in DIALS}


def director_note_for_scene(
    shape: str, genre: str, director_vision: float, rng: random.Random,
) -> dict[str, str]:
    """What you are told to do. Usually the scene's own truth; sometimes, at a rate set by this
    director's Vision, a confident misreading of it on one or two dials."""
    truth = scene_truth(shape, genre)
    if rng.random() >= note_divergence_probability(director_vision):
        return truth
    lo, hi = NOTE_DIVERGENCE_DIALS
    count = rng.randint(lo, hi)
    note = dict(truth)
    for dial in rng.sample(list(DIALS), count):
        alternatives = [p for p in (WITH, BENEATH, BEYOND, AGAINST) if p != truth[dial]]
        note[dial] = rng.choice(alternatives)
    return note


def build_scene(
    index: int, genre: str, director_vision: float, rng: random.Random, shape: str | None = None,
) -> Scene:
    """One scene, ready to play. `shape` may be pinned by a caller that wants a specific beat
    (a series episode's own structure, a test); left None it is drawn for this project."""
    shape = shape or rng.choice(list(SCENE_SHAPES))
    return Scene(
        index=index,
        shape=shape,
        description=SCENE_DESCRIPTIONS[shape],
        pivot=SCENE_PIVOT[shape],
        truth=scene_truth(shape, genre),
        note=director_note_for_scene(shape, genre, director_vision, rng),
    )


def build_scenes(
    count: int, genre: str, director_vision: float, rng: random.Random,
) -> tuple[Scene, ...]:
    """`count` distinct beats where possible — a project that repeats the same shape three times
    reads as one scene shot three ways, which is exactly the flatness 15 exists to fix."""
    shapes = list(SCENE_SHAPES)
    rng.shuffle(shapes)
    chosen = [shapes[i % len(shapes)] for i in range(count)]
    return tuple(build_scene(i, genre, director_vision, rng, shape) for i, shape in enumerate(chosen))
