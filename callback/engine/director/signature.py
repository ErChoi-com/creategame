"""design/part-07-the-director.md §7.8 — Signature, the auteur's Legibility problem. "Same engine
as the actor's Persona (§4.2), different vectors" — this module is that reuse, made real: the exact
concentration/update/reset shape actor/persona.py already implements, run over three vectors
(Visual/Tonal/Thematic) instead of two (Genre/Archetype), because §7.8 names three.

The stakes invert, though, and that inversion is the whole point of the section, not an
implementation detail: an actor's high Legibility is a trap (staleness penalty, narrowed offers,
§4.2's own table). A director's high Legibility is the goal — critics reward a recognizable voice
(director_legibility_critic_bonus, below, feeds actor.reception.resolve_reception directly, no
staleness curve, no consecutive-lane gate) — but the studio-access side narrows "much harder" than
the actor's ever does (§7.8's own table), and festival access opens instead of closing. Nothing
here duplicates Persona's own formulas; it calls the same shape with different inputs, the same way
director/casting.py's evaluate_candidate() is a named, discoverable wrapper around actor.offers.
utility() rather than a second Utility.
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace

from callback.engine.core.util import clamp

VISUAL_STYLES = ("naturalist", "expressionist", "formalist", "kinetic", "static", "maximalist", "minimalist")
TONAL_REGISTERS = ("bleak", "ironic", "sincere", "comic", "operatic", "cool")
THEMATIC_FOCI = ("family", "violence", "faith", "class", "memory", "obsession", "institutions", "the_west", "the_city")

# §4.2's own update-rule constants, reused verbatim rather than a second, director-specific tuning
# pass — "same engine" means the same numbers too, until real play says otherwise.
AFFINITY_GAIN = 6.0
AFFINITY_BLEED = 0.8
BILLING_WEIGHT_DIRECTOR = 1.0  # a director has no "billing" of their own on their own film — always
# the whole show, same "billing_weight = 1.0" convention simulation._director's own delta_heat/
# delta_prestige calls already use for a directed project.

LEGIBILITY_LOW_MAX = 35
LEGIBILITY_MID_MAX = 70

LEGIBILITY_RESET_PULL = 0.5  # §4.2's own reset-toward-middle pull, reused unchanged.


def reception_factor(audience_score: float) -> float:
    """Identical to actor.persona.reception_factor — not imported from there because a director's
    own Signature module should stay readable standalone (director/ imports actor/ elsewhere in
    this codebase already, e.g. director/casting.py's utility() reuse, so the import isn't the
    constraint; keeping the one-line formula local avoids a dependency on actor/persona.py for a
    single clamp expression it would otherwise need to re-export)."""
    return clamp(0.4 + audience_score / 100.0, 0.4, 1.6)


@dataclass(frozen=True)
class DirectorSignature:
    visual_affinity: dict[str, float] = field(default_factory=lambda: {v: 20.0 for v in VISUAL_STYLES})
    tonal_affinity: dict[str, float] = field(default_factory=lambda: {t: 20.0 for t in TONAL_REGISTERS})
    thematic_affinity: dict[str, float] = field(default_factory=lambda: {t: 20.0 for t in THEMATIC_FOCI})

    def legibility(self) -> float:
        """§4.2's own concentration formula, averaged across THREE vectors instead of two — §7.8
        names three, so the average has three terms, not a different formula."""
        def concentration(v: dict[str, float]) -> float:
            values = list(v.values())
            peak = max(values)
            if peak <= 0:
                return 0.0
            return 100.0 * (peak - (sum(values) / len(values))) / peak

        return (concentration(self.visual_affinity) + concentration(self.tonal_affinity) + concentration(self.thematic_affinity)) / 3.0

    def legibility_band(self) -> str:
        leg = self.legibility()
        if leg <= LEGIBILITY_LOW_MAX:
            return "low"
        if leg <= LEGIBILITY_MID_MAX:
            return "mid"
        return "high"

    def top_visual(self) -> str:
        return max(self.visual_affinity, key=self.visual_affinity.get)

    def top_tonal(self) -> str:
        return max(self.tonal_affinity, key=self.tonal_affinity.get)

    def top_thematic(self) -> str:
        return max(self.thematic_affinity, key=self.thematic_affinity.get)

    def reset_toward_middle(self, pull: float = LEGIBILITY_RESET_PULL) -> "DirectorSignature":
        def pulled(v: dict[str, float]) -> dict[str, float]:
            mean = sum(v.values()) / len(v)
            return {k: val + pull * (mean - val) for k, val in v.items()}

        return replace(self, visual_affinity=pulled(self.visual_affinity), tonal_affinity=pulled(self.tonal_affinity),
                        thematic_affinity=pulled(self.thematic_affinity))

    def update(self, visual: str, tonal: str, thematic: str, audience_score: float) -> "DirectorSignature":
        """§4.2's post-project update rule — a director has no billing of their own (always the
        whole show, BILLING_WEIGHT_DIRECTOR=1.0), so this only ever varies with reception, not
        billing tier the way Persona.update's bw does."""
        rf = reception_factor(audience_score)
        gain = AFFINITY_GAIN * BILLING_WEIGHT_DIRECTOR * rf
        bleed = AFFINITY_BLEED * BILLING_WEIGHT_DIRECTOR

        def bump(v: dict[str, float], hit: str) -> dict[str, float]:
            return {k: clamp(val + gain if k == hit else val - bleed, 0.0, 100.0) for k, val in v.items()}

        return replace(
            self, visual_affinity=bump(self.visual_affinity, visual), tonal_affinity=bump(self.tonal_affinity, tonal),
            thematic_affinity=bump(self.thematic_affinity, thematic),
        )


# §4.2's own typecasting_penalty shape (actor/offers.py) — how far a project's chosen register sits
# from the director's own established Signature. TYPECASTING_PENALTY_COEF isn't imported (actor.
# offers scales by role.type_strictness too, which has no director-side equivalent — a director's
# own project has no "how strict is this part" gate the way an acted role does), so this uses its
# own coefficient, sized to land in the same rough 0-90 range typecasting_penalty's own two 0-45
# halves produce, just across three thirds instead of two halves.
REGISTER_PENALTY_COEF = 0.20


def register_break_penalty(signature: DirectorSignature, visual: str | None, tonal: str | None, thematic: str | None) -> float:
    """The raw read of how much this project's chosen register fights the director's own
    Signature — independent of who's financing it, same "raw, actor-only reading" framing
    typecasting_penalty's own docstring uses.

    A brand-new, perfectly flat Signature (every affinity at its 20.0 starting value — nobody has
    an established lane yet) would otherwise score EVERY register, including the director's own
    default top pick, as a big stretch against the flat-100 ceiling below — actor.offers.
    typecasting_penalty gets away with that same 100-anchored shape because a Role's genre/
    archetype is picked externally, off a listing, with no promise attached to it; a director's
    own pending_visual_style/tonal_register/thematic_focus is different — start_development's own
    default IS the director's current top pick, specifically so leaving it untouched never counts
    as a break. Matching a vector's own current top affinity is therefore always exempt from that
    vector's own term, regardless of how undefined the rest of the Signature still is — "staying in
    your established lane" costs nothing even when that lane is barely established yet."""
    def term(v: dict[str, float], key: str | None, top_key: str) -> float:
        # None: a caller that never set this pending_* field at all (any ProjectSlot built
        # directly rather than through start_development — most of this codebase's own director
        # test suite, and any future headless caller) — reads as "no real choice made," not as the
        # single worst-scoring key in the vector.
        if key is None or key == top_key:
            return 0.0
        return REGISTER_PENALTY_COEF * (100.0 - v.get(key, 20.0))

    return (
        term(signature.visual_affinity, visual, signature.top_visual())
        + term(signature.tonal_affinity, tonal, signature.top_tonal())
        + term(signature.thematic_affinity, thematic, signature.top_thematic())
    )


# actor.offers.BREAKING_TYPE_THRESHOLD=40.0 gates a single 0-90 typecasting_penalty (two 0-45
# terms). register_break_penalty sums THREE REGISTER_PENALTY_COEF=0.20 terms, each 0-16, for a
# 0-48 range — proportionally the same "well above what an ordinary mixed-register project
# produces" bar, scaled down to match this smaller per-term ceiling.
REGISTER_BREAK_THRESHOLD = 21.0


def is_register_break(signature: DirectorSignature, visual: str | None, tonal: str | None, thematic: str | None) -> bool:
    return register_break_penalty(signature, visual, tonal, thematic) >= REGISTER_BREAK_THRESHOLD


# §7.8's own table: "Critics reward high Legibility? Yes — a recognizable voice is the point.
# +0.08·Legibility to FilmCriticScore." Unlike actor.persona.staleness_penalty, this is unconditional
# on Legibility itself — no consecutive-lane gate, no staleness curve; a director's whole point is
# that repetition IS the voice.
LEGIBILITY_CRITIC_BONUS_COEF = 0.08


def director_legibility_critic_bonus(legibility: float) -> float:
    return LEGIBILITY_CRITIC_BONUS_COEF * clamp(legibility, 0.0, 100.0)


# §7.8's own table: "Studio board at high Legibility: narrows much harder [than the actor's own
# gatekeeper_legibility_multiplier]." Reuses actor.studios.Studio.festival_tier_bonus as the lean —
# already a real, existing per-studio number spanning indie/prestige-friendly (positive) to
# blockbuster-averse (negative) — rather than inventing a second studio-identity table alongside
# GATEKEEPER_WEIGHTS. A bigger coefficient than offers.LEGIBILITY_GATEKEEPER_COEF (0.9) is the
# literal "much harder" the design doc calls for.
LEGIBILITY_STUDIO_COEF = 1.6


def studio_legibility_multiplier(festival_tier_bonus: float, legibility: float) -> float:
    """A blockbuster machine (festival_tier_bonus deeply negative) fears a legible auteur — real
    odds narrowing as Legibility climbs. A prestige house (festival_tier_bonus positive) reads the
    same Legibility as a selling point instead — this can lift greenlight odds, not just cut them,
    matching the design's own "studios fear auteurs" framing being studio-specific, not universal."""
    base = 1.0 + LEGIBILITY_STUDIO_COEF * festival_tier_bonus
    return max(0.05, 1.0 + (base - 1.0) * clamp(legibility, 0.0, 100.0) / 100.0)


# §7.8's own table: "Festival access at high Legibility: opens dramatically." The director-side
# mirror of actor.offers.in_lane_audience_bonus, but gating real ACCESS (a probability multiplier
# on the festival branch of a release-strategy request) rather than adding audience score — a
# legible auteur doesn't play better with festival crowds, they simply get invited more.
FESTIVAL_ACCESS_LEGIBILITY_COEF = 0.012  # at Legibility 100, a real +1.2x multiplier on festival access odds


def festival_access_multiplier(legibility: float) -> float:
    return 1.0 + FESTIVAL_ACCESS_LEGIBILITY_COEF * clamp(legibility, 0.0, 100.0)


# §7.8's own late-style clause: "After 25+ years at Legibility > 70, unlock the late style flag:
# FilmCriticScore variance doubles." A duration, not a per-project counter — DirectorState tracks
# the calendar year Legibility first crossed this bar (signature_established_year) separately from
# Signature itself, the same way simulation._director.DirectorState already tracks
# last_release_year/consecutive_release_years as calendar state alongside (not inside) the
# project-level data those numbers are read against.
LATE_STYLE_LEGIBILITY_FLOOR = 70.0
LATE_STYLE_YEARS_REQUIRED = 25
LATE_STYLE_CRITIC_NOISE_MULTIPLIER = 2.0


def late_style_unlocked(signature_established_year: int | None, current_legibility: float, current_year: int) -> bool:
    """Both conditions are real and independent: the 25-year clock only ever started once
    Legibility first crossed the floor (signature_established_year is None until then — see
    simulation._director's own yearly upkeep for where that gets stamped), AND Legibility has to
    still be above the floor NOW — a director who broke register and cooled back down loses the
    flag's own precondition even if the 25 years have technically passed, the same "still above 70"
    reading §7.8's own "at Legibility > 70" phrasing states as a standing condition, not a one-time
    trigger."""
    if signature_established_year is None or current_legibility <= LATE_STYLE_LEGIBILITY_FLOOR:
        return False
    return (current_year - signature_established_year) >= LATE_STYLE_YEARS_REQUIRED
