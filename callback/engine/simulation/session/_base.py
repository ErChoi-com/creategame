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
# which project gets a given quarter is the actual triage decision, split across the slate.

MAX_AGE = 90

# design/part-14 §14.9 — the gate on whether a finished role can campaign at all.
#
# Was 68.0, which sat ABOVE THE ENTIRE SPOTLIGHT DISTRIBUTION: sampling 716 films played on the
# strongest line available (agent worked every year, `live_it` prep, the pivot shaped rather than
# matched) gave median 36.8, p99 55.7, max 62.0 — and the engine's own verify harness independently
# reports allocation means of 30.5 / 44.3 / 40.2. Nothing could reach 68, so
# awards_campaign_available() returned True zero times in 24 full careers and the entire awards
# pillar — six categories, campaign spend, category fraud, the narrative bonus, the win-bonus
# meters — was unreachable. §14.9 states the intent as "careers with zero award nominations ~55%",
# which is not a thing 100% can be an approximation of.
#
# Measured, n=90 careers to 60, campaigning on every eligible role (an upper bound on opportunity):
#   threshold  52.0 -> 70% zero-nomination | 51.0 -> 67% | 50.0 -> 61% | 49.0 -> 54%
# 50.0 sits inside the band that reproduces §14.9's figure. It governs ELIGIBILITY only; how often
# a campaign then WINS is awards/ own resolution and is deliberately untouched here (the same runs
# put wins/100 well above §14.9's 21, but an always-campaign harness is not evidence about a real
# player's rate — see .planning/06-SANDBOX-FINDINGS.md).
AWARDS_SPOTLIGHT_THRESHOLD = 50.0

FAVOUR_GAIN_ON_SERVED_AGENDA = 1

OFFER_BOARD_MIN_LISTINGS = 20

OFFER_BOARD_MAX_LISTINGS = 30

OFFER_BOARD_GENERATE_MORE_BATCH = 10

STANDING_WEIGHTS = {"heat": 0.4, "prestige": 0.3, "affection": 0.3}  # a general-purpose read, not a gatekeeper profile

# web-design/04-casting.md — the read, Beat 2. Affinity above which the client may say you know
# someone in the room by name; below it the relationship is real but not worth walking in on.
AFFINITY_KNOWN_THRESHOLD = 55.0

# web-design/09 §7.3 — how many composers a project has to choose between, and where each tier's
# Skill sits. A shortlist, not a catalogue: four names is a decision, twenty is a spreadsheet.
COMPOSER_CANDIDATES = 4

COMPOSER_SKILL_CENTRE = {"indie": 46.0, "mainstream": 62.0, "superstar": 80.0, "legacy": 74.0}

_COMPOSER_FIRST = ("Mira", "Yusuf", "Delia", "Anton", "Rae", "Josip", "Nadia", "Emeka",
                   "Vera", "Tomas", "Ines", "Kwame", "Solveig", "Bruno", "Aiko", "Ravi")

_COMPOSER_LAST = ("Lindqvist", "Abara", "Novak", "Ferreira", "Okonkwo", "Haas", "Duval",
                  "Sarkis", "Bellini", "Marsh", "Ivanova", "Tanaka", "Reyes", "Volkov")

def _composer_name(rng: random.Random) -> str:
    return f"{rng.choice(_COMPOSER_FIRST)} {rng.choice(_COMPOSER_LAST)}"

# The odds below which a missed audition is a cold pass rather than a near miss. A callback is the
# room's own second thought, not a retry token — a read that was never close doesn't earn one.
CALLBACK_MIN_PROBABILITY = 0.28

# How hard the part is to get, in the vocabulary of a casting bar rather than of audience demand —
# difficulty is not the same axis as GenreDemand and must not borrow its words.
AUDITION_BAR_BANDS = [
    (0.0, "an ordinary read"),
    (35.0, "a real room"),
    (55.0, "a competitive part"),
    (72.0, "half the town wants this"),
]

# The neutral fallback for any scene a caller didn't actually play — every dial resolved at "with"
# (the same real, valid position resolve_scene_positions requires on every dial; an empty {} pad
# used to crash with a KeyError the moment a caller under-supplied scenes rather than degrading).
_NEUTRAL_SCENE = {d: WITH for d in DIALS}

# actor.offers.gatekeeper_legibility_multiplier's own lean, read back as real flavor text instead
# of a silent probability shift — a "mid" or "low" legible actor reads the same to every gatekeeper
# (the multiplier only actually bites once you're genuinely typecast), so only "high" gets a note.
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

# §4.4 v19 — the offer board's own new signals. BUZZ_NOISE_SD was 12.0 against latent_quality's
# own SD of 14 — nearly 1:1 noise-to-signal, which meant even a strict "real buzz or better" filter
# barely outperformed picking blind (verified empirically: raising the bar from "some heat" to
# "real buzz" only moved average accepted-film critic score 53.9 -> 56.1, still under the neutral
# centre). Lowered so buzz is still a real, imperfect read — never the number itself — but one
# that actually earns the name: a genuinely great project should usually read as buzzy, not
# routinely get lost in the noise the way a near-1:1 ratio guarantees.
BUZZ_NOISE_SD = 7.0

DIRECTOR_ATTACH_CHANCE = 0.35  # how often a listing already has a tracked Rolodex director on it

# rather than an unfamiliar one — high enough that a real relationship history is a genuine,
# recurring factor in offer quality, not a rare curiosity.
# v29 — same billing hierarchy already used by simulation/_full_data_report.py, _quality_report.py,
# and _smart_report.py; matched here rather than reinvented so end_year()'s "best billing this
# year" read (see its own note) uses the one convention this package already has for ranking
# billing tiers, not a second one.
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
