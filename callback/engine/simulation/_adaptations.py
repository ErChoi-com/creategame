"""Session-level orchestration of genre/adaptation.py's built-in-audience curve — deciding
*whether* a freshly-sampled role turns out to be an adaptation needs an rng draw and a role to
mutate, which is simulation/'s job (same split as simulation/_franchises.py: the pure curve lives
in genre/, the "does this happen" call lives here).
"""
from __future__ import annotations

import random
from dataclasses import replace

from callback.engine.actor.offers import Role
from callback.engine.genre.adaptation import (
    ADAPTATION_CHANCE, ANIMATED_ORIGINAL, LIVE_ACTION_ORIGINAL, SOURCE_MATERIAL_TYPES,
    SOURCE_POPULARITY_TIERS, SOURCE_POPULARITY_WEIGHTS,
)


def maybe_attach_adaptation(role: Role, rng: random.Random) -> Role:
    """Only original (non-franchise) roles roll for this — a franchise sequel's audience is
    already accounted for by genre/franchise.py's own sequel curve, and a role can't be both at
    once without double-counting the same "people already know this" bonus.

    v31 — the roll pool now includes exactly one cross-medium option alongside the five ordinary
    ones (novel/comic/true_story/video_game/stage), chosen by the role's OWN medium: an animated
    role can land `LIVE_ACTION_ORIGINAL` (it's an animated adaptation of a live-action property);
    a live-action role can land `ANIMATED_ORIGINAL` (a live-action adaptation of a cartoon). The
    opposite pairing never rolls — a role adapting a source made in its own medium isn't the new,
    real distinction genre/adaptation.py's own SOURCE_TYPE_*_MULTIPLIER dicts are keyed on."""
    if role.franchise_id or role.source_material:
        return role
    if rng.random() < ADAPTATION_CHANCE:
        popularity = rng.choices(SOURCE_POPULARITY_TIERS, weights=SOURCE_POPULARITY_WEIGHTS)[0]
        cross_medium = LIVE_ACTION_ORIGINAL if role.is_animation else ANIMATED_ORIGINAL
        source = rng.choice(SOURCE_MATERIAL_TYPES + (cross_medium,))
        return replace(role, source_material=source, source_material_popularity=popularity)
    return role
