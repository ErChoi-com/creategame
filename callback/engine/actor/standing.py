"""design/part-04-the-actor.md §4.3 — Standing.

Four meters (Heat/Prestige/Affection/Notoriety), built on core.meters.StandingModel, plus the
derived scalars (StarPower, Standing, Bankability, Quote) and the gatekeeper weight table §4.4
reads to compute an offer's StandingScore.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from callback.engine.core.meters import Meter, StandingModel
from callback.engine.core.util import clamp

METER_NAMES = ("heat", "prestige", "affection", "notoriety")

# §4.3 baseline yearly decay — Prestige/Affection/Notoriety are fixed; Heat's is billing-aware
# (HEAT_KEEP below) so it isn't listed here.
# v11 (Playtest & Balance Pass, Phase 4, round 2) — 0.985 -> 0.992. The coefficient bump above
# (round 1) raised per-worked-year gain but a 60-year sweep showed even prestige_chaser's measured
# equilibrium gain (g, empirically ~0.40/worked-year post-round-1) implies, via the decay-
# equilibrium identity P* = w*g/(1-decay) with a realistic work rate w~0.37, that closing the
# remaining gap to the design doc's elite-tier gates would need an ~5x further coefficient jump —
# too large a swing to justify on this pass's evidence (see 03-FINDINGS.md, 04-CHANGELOG.md).
# Softening decay instead scales the SAME equilibrium linearly and predictably, without touching
# the shape of what makes a project actually earn Prestige. Still real, non-trivial decay (0.8%/yr
# instead of 1.5%/yr) — "still needs tending," not free, per the comment below.
PRESTIGE_DECAY = 0.992
# Affection had no billing-aware keep rate the way Heat does, and no base gain per film the way
# Heat's HEAT_BASE gives it either — delta_affection is pure signed audience-score-vs-centre with
# nothing to offset a "steady" (average) film, so 0.96 (4%/yr) meant it could barely ever
# outrun its own decay even for a genuinely well-liked star, decaying back to near-zero within a
# few years of anything less than a sustained hit streak. A first pass moved this to 0.975; still
# not quite reasonable — Affection is the one meter with no per-film floor at all, so it should
# decay no faster than Prestige's own rate, not just "less fast than before." Matched to
# PRESTIGE_DECAY directly: still real decay, still needs tending, just no longer the one meter
# structurally harder to hold onto than every other.
AFFECTION_DECAY = PRESTIGE_DECAY
NOTORIETY_DECAY = 0.84

# §4.3 — "the tier you can reach has to be able to outrun the decay on that tier."
# v11 (Playtest & Balance Pass, bug-hunting follow-up) — idle 0.80 -> 0.87. A 20-seed sweep showed
# 6 of 8 scripted archetypes only work ~30-70% of years (17-41 credits across 60 years); every
# uncast year hit the old 20%/yr idle decay with zero offsetting gain, holding most archetypes'
# Heat equilibrium in the single digits regardless of strategy. Softening idle decay to 13%/yr
# (still real, still the reason "the tier you can reach has to outrun the decay") measurably raised
# it — before/after sweep on the same seeds: franchise_maximizer 7.3->18.2, family_first
# 11.7->18.5, burnout_avoider 3.0->6.4, prestige_chaser 5.3->8.3. This is a genuine improvement to
# Heat's own dynamics, kept for that reason, but it did NOT meaningfully move net worth (still
# near-zero across the board on the same sweep) — quote()'s absolute dollar scale at these Heat
# magnitudes is the actual constraint on the net-worth low-variance clustering finding
# (05-REPORT.md #8), not Heat's rate of decay. That's a bigger lever (quote()'s base/exponent
# constants, or the fee-share/tax stack in life/money.py) than this pass's evidence justifies
# pulling — documented, not force-tuned further.
HEAT_KEEP = {"idle": 0.87, "bit": 0.865, "supporting": 0.888, "lead": 0.925}

# ΔHeat constants.
# v11 (Playtest & Balance Pass, Phase 4) — HEAT_BASE nudged 7.9 -> 8.6. A maximally-engaged naive
# policy (accept every available lead/supporting offer, every year) peaked at Heat 79.5 across a
# 59-seed sweep, landing 0/59 above the design doc's own §14.9 validated target ("careers reaching
# Heat > 80 at any point": ~18%, n=3,000). This is the minimal nudge that puts the achievable
# ceiling back above 80 without materially changing the shape of the curve below it — see
# design/part-14-tuning-targets.md §14.9 and .planning/milestones/v1.0-phases/03-balance-analysis/03-FINDINGS.md.
HEAT_BASE = 8.6  # working at all is worth something
HEAT_ROI_COEF = 9.0
HEAT_ROI_CENTRE = 0.90  # below the median outcome
HEAT_AUD_COEF = 0.20
HEAT_AUD_CENTRE = 52.0

# ΔPrestige / ΔAffection constants.
# v11 (Playtest & Balance Pass, Phase 4) — PRESTIGE_CRITIC_COEF/PRESTIGE_SPOTLIGHT_COEF/
# AFFECTION_AUD_COEF raised ~35-40%. The *_CENTRE constants sit almost exactly at the engine's own
# population-mean critic/spotlight/audience scores (measured: critic mean 55.3 vs CENTRE 57,
# spotlight mean 56.7 vs CENTRE 54), so average, non-optimizing play nets each delta to
# approximately zero by construction — correct, that's the design intent (§4.3: earned, not free).
# The bug this fixes is downstream: even Phase 1's `prestige_chaser` archetype, built specifically
# to maximize critic score and spotlight, only reached a mean *ending* Prestige of ~11-15 across a
# 20-seed sweep at years=60 — far short of ever mattering to Approvals/first-dollar-gross gates.
# The original coefficients made *deliberately optimized* play grow so slowly that a genuinely
# above-average career still couldn't climb meaningfully within a realistic career length. Raising
# the coefficients (not the centres) keeps average play flat while making the reward for real
# quality-chasing actually compound — see 03-FINDINGS.md.
PRESTIGE_CRITIC_COEF = 0.15
PRESTIGE_CRITIC_CENTRE = 57.0
PRESTIGE_SPOTLIGHT_COEF = 0.35
PRESTIGE_SPOTLIGHT_CENTRE = 54.0
AFFECTION_AUD_COEF = 0.14
AFFECTION_AUD_CENTRE = 55.0

# Recognition — the bridge out of bit parts, deliberately not Standing (§4.3).
RECOGNITION_COEF = 0.42
RECOGNITION_SPOTLIGHT_CENTRE = 51.0
RECOGNITION_DECAY = 0.90
RECOGNITION_DECAY_FAST = 0.80  # once Standing clears 45, it's done its job

# Derived-scalar weights.
STARPOWER_HEAT = 0.45
STARPOWER_AFFECTION = 0.30
STARPOWER_PRESTIGE = 0.25
NOTORIETY_PENALTY_THRESHOLD = 55.0
NOTORIETY_PENALTY_COEF = 0.20

BANKABILITY_HEAT = 0.60
BANKABILITY_ROI = 0.25
BANKABILITY_AFFECTION = 0.15
BANKABILITY_NOTORIETY_COEF = 0.20

QUOTE_BASE = 0.05
QUOTE_EXP_COEF = 0.070

# §4.4 gatekeeper weight table (also lives here, next to the meters it weighs).
GATEKEEPER_WEIGHTS: dict[str, dict[str, float]] = {
    "studio_tentpole": {"heat": 0.55, "prestige": 0.05, "affection": 0.30, "notoriety": -0.40},
    "prestige_auteur": {"heat": 0.10, "prestige": 0.65, "affection": 0.05, "notoriety": 0.05},
    "indie_first_timer": {"heat": 0.15, "prestige": 0.40, "affection": 0.10, "notoriety": 0.00},
    "streamer_volume": {"heat": 0.35, "prestige": 0.15, "affection": 0.30, "notoriety": 0.15},
    "network_tv": {"heat": 0.30, "prestige": 0.10, "affection": 0.45, "notoriety": -0.55},
    "franchise_reboot": {"heat": 0.45, "prestige": 0.10, "affection": 0.35, "notoriety": -0.30},
}


def new_standing_model(heat=20.0, prestige=20.0, affection=20.0, notoriety=5.0) -> StandingModel:
    return StandingModel(meters={
        "heat": Meter("heat", heat),
        "prestige": Meter("prestige", prestige),
        "affection": Meter("affection", affection),
        "notoriety": Meter("notoriety", notoriety),
    })


def discovery(credits: int) -> float:
    """Up to 2.4x across the first 9 credits, tapering to 1x. §4.3 gives the endpoints, not an
    exact curve between them; linear taper is this pass's documented interpretation."""
    if credits >= 9:
        return 1.0
    return 2.4 - (1.4 * credits / 9.0)


def reach(budget_millions: float) -> float:
    """clamp(0.46 + 0.50 * log10(budget), 0.3, 1.7)."""
    return clamp(0.46 + 0.50 * math.log10(max(budget_millions, 0.01)), 0.3, 1.7)


def delta_heat(billing_weight: float, credits: int, budget_millions: float, roi: float, audience_score: float) -> float:
    # Working at all is news only while you are new (§4.3): the base fades with the discovery bonus (TS engine news()).
    result = HEAT_ROI_COEF * clamp(roi - HEAT_ROI_CENTRE, -0.6, 2.2) + HEAT_AUD_COEF * (audience_score - HEAT_AUD_CENTRE)
    news = discovery(0) * (discovery(credits) - 1) / (discovery(0) - 1)
    return billing_weight * reach(budget_millions) * (HEAT_BASE * news + discovery(credits) * result)


def delta_prestige(billing_weight: float, credits: int, film_critic_score: float, your_spotlight: float) -> float:
    return billing_weight * discovery(credits) * (
        PRESTIGE_CRITIC_COEF * (film_critic_score - PRESTIGE_CRITIC_CENTRE)
        + PRESTIGE_SPOTLIGHT_COEF * (your_spotlight - PRESTIGE_SPOTLIGHT_CENTRE)
    )


def delta_affection(billing_weight: float, credits: int, budget_millions: float, audience_score: float) -> float:
    return billing_weight * discovery(credits) * reach(budget_millions) * AFFECTION_AUD_COEF * (audience_score - AFFECTION_AUD_CENTRE)


def delta_recognition(your_spotlight: float) -> float:
    return RECOGNITION_COEF * max(0.0, your_spotlight - RECOGNITION_SPOTLIGHT_CENTRE)


def star_power(standing_model: StandingModel) -> float:
    return (
        STARPOWER_HEAT * standing_model["heat"]
        + STARPOWER_AFFECTION * standing_model["affection"]
        + STARPOWER_PRESTIGE * standing_model["prestige"]
    )


def standing_score(standing_model: StandingModel) -> float:
    """StarPower net of scandal — the scalar every gatekeeper weighting and leverage system in
    design/ gates on, computed once, here."""
    sp = star_power(standing_model)
    notoriety_penalty = NOTORIETY_PENALTY_COEF * max(0.0, standing_model["notoriety"] - NOTORIETY_PENALTY_THRESHOLD)
    return clamp(sp - notoriety_penalty, 0.0, 100.0)


def bankability(standing_model: StandingModel, recent_roi_normalized: float) -> float:
    """recent_roi_normalized is a 0-100 read of recent box-office ROI; design/ names the input
    without specifying its normalization, so the caller (simulation/career.py) is responsible for
    turning a raw ROI history into this scale."""
    notoriety_penalty = BANKABILITY_NOTORIETY_COEF * max(0.0, standing_model["notoriety"] - NOTORIETY_PENALTY_THRESHOLD)
    return (
        BANKABILITY_HEAT * standing_model["heat"]
        + BANKABILITY_ROI * recent_roi_normalized
        + BANKABILITY_AFFECTION * standing_model["affection"]
        - notoriety_penalty
    )


def quote(standing_model: StandingModel, recent_roi_normalized: float, era_multiplier: float = 1.0) -> float:
    """Asking price, in $M."""
    return QUOTE_BASE * math.exp(QUOTE_EXP_COEF * bankability(standing_model, recent_roi_normalized)) * era_multiplier


@dataclass(frozen=True)
class RecognitionMeter:
    """The way-in for supporting/bit roles (§4.3) — deliberately separate from Standing itself,
    only ever read by offers.py for non-lead casting paths."""

    value: float = 0.0

    def add(self, your_spotlight: float) -> "RecognitionMeter":
        return RecognitionMeter(clamp(self.value + delta_recognition(your_spotlight), 0.0, 100.0))

    def decay(self, standing: float) -> "RecognitionMeter":
        factor = RECOGNITION_DECAY_FAST if standing >= 45.0 else RECOGNITION_DECAY
        return RecognitionMeter(clamp(self.value * factor, 0.0, 100.0))
