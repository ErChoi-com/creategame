"""Module-level constants and helpers shared by every Session mixin.

The seam itself is described in callback/engine/README.md, not in a design part: these are the
façade's own tuning constants and formatting helpers, split out of the former single-file
session.py so each domain mixin imports exactly what it uses instead of the whole façade.
"""
from __future__ import annotations

from dataclasses import fields, replace
import random

from callback.engine.actor.positions import DIALS, WITH
QUARTERS_PER_YEAR = 4  # §7.4 v16 — directing spends its one real action per quarter, not per year;

MAX_AGE = 90

AWARDS_SPOTLIGHT_THRESHOLD = 68.0  # a project has to be genuinely well-received to be buzz-worthy

FAVOUR_GAIN_ON_SERVED_AGENDA = 1

OFFER_BOARD_MIN_LISTINGS = 20

OFFER_BOARD_MAX_LISTINGS = 30

OFFER_BOARD_GENERATE_MORE_BATCH = 10

STANDING_WEIGHTS = {"heat": 0.4, "prestige": 0.3, "affection": 0.3}  # a general-purpose read, not a gatekeeper profile

AFFINITY_KNOWN_THRESHOLD = 55.0

COMPOSER_CANDIDATES = 4

COMPOSER_SKILL_CENTRE = {"indie": 46.0, "mainstream": 62.0, "superstar": 80.0, "legacy": 74.0}

_COMPOSER_FIRST = ("Mira", "Yusuf", "Delia", "Anton", "Rae", "Josip", "Nadia", "Emeka",
                   "Vera", "Tomas", "Ines", "Kwame", "Solveig", "Bruno", "Aiko", "Ravi")

_COMPOSER_LAST = ("Lindqvist", "Abara", "Novak", "Ferreira", "Okonkwo", "Haas", "Duval",
                  "Sarkis", "Bellini", "Marsh", "Ivanova", "Tanaka", "Reyes", "Volkov")

def _composer_name(rng: random.Random) -> str:
    return f"{rng.choice(_COMPOSER_FIRST)} {rng.choice(_COMPOSER_LAST)}"

CALLBACK_MIN_PROBABILITY = 0.28

AUDITION_BAR_BANDS = [
    (0.0, "an ordinary read"),
    (35.0, "a real room"),
    (55.0, "a competitive part"),
    (72.0, "half the town wants this"),
]

_NEUTRAL_SCENE = {d: WITH for d in DIALS}

_TYPECASTING_GATEKEEPER_NOTES = {
    "studio_tentpole": "A studio tentpole — they like knowing exactly what they're getting from you.",
    "franchise_reboot": "A franchise — a known quantity is exactly what they're buying.",
    "network_tv": "Network TV — being 'the one who plays X' has never hurt here.",
    "streamer_volume": None,
    "indie_first_timer": "An indie — a known type reads as a little less interesting to them.",
    "prestige_auteur": "A prestige auteur — they want range, not a known quantity.",
}

def _typecasting_note(gatekeeper: str, legibility_band: str) -> str | None:
    if legibility_band != "high":
        return None
    return _TYPECASTING_GATEKEEPER_NOTES.get(gatekeeper)

BUZZ_NOISE_SD = 7.0

DIRECTOR_ATTACH_CHANCE = 0.35  # how often a listing already has a tracked Rolodex director on it

BILLING_RANK = {"lead": 3, "supporting": 2, "bit": 1, "extra": 0}

def _with_attr_overrides(base, overrides: dict[str, float] | None):
    """Not a design-doc-spec feature — a playtesting/balance-tooling hook so a hand-built test
    character's exact starting stats (Attributes or DirectorAttributes) can be reproduced across
    runs. Layers `overrides` onto `base` (an already-constructed frozen dataclass instance) and
    reuses the dataclass's own `.clamped()` so overridden values go through the exact same
    [0.0, 100.0] bound as any other construction path — never a second, unbounded stat path."""
    if not overrides:
        return base.clamped()
    valid = {f.name for f in fields(base)}
    unknown = sorted(set(overrides) - valid)
    if unknown:
        raise ValueError(f"unknown attribute override key(s): {unknown}")
    return replace(base, **overrides).clamped()
