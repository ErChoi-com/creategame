"""Session-level orchestration of design/part-09's sequel-value curve (genre/franchise.py) and
design/part-06's Indispensability holdout (leverage/indispensability.py) — composing both, plus a
returning director's own continuity across installments, into the actor's regular game loop.

Kept alongside full_career.py's other simulation-layer state (Rolodex/Leverage/Life) rather than
inside actor/ itself: "is this offer a sequel to a franchise you're already in" needs the
FullState's franchise history, not just a single Role, so the orchestration belongs here.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, replace

from callback.engine.actor.offers import Role
from callback.engine.actor.standing import star_power
from callback.engine.core.meters import StandingModel
from callback.engine.core.util import clamp, sigmoid
from callback.engine.director.skill import ENGAGEMENT_PASSION_PROJECT
from callback.engine.genre.franchise import (
    SEQUEL_BONUS_AUDIENCE_CENTRE, FranchiseTraits, sequel_bonus, spacing_modifier, traits_for,
)
from callback.engine.leverage.indispensability import character_identification, decay_dormant, indispensability

NEW_FRANCHISE_CHANCE = 0.05  # a fresh franchise starting from an original role, per offer rolled
SEQUEL_ELIGIBLE_MAX_DORMANT_YEARS = 4  # the TYPICAL window a franchise can sit idle before the studio
# loses interest — each franchise scales it by its own staying_power, and the edge is a fade
# (dormancy_fade below), not a wall.
DORMANCY_FADE_WIDTH_YEARS = 2.5  # how long the fade from "still on the studio's mind" to "forgotten" runs


def dormancy_fade(years_dormant: float, staying_power: float = 1.0) -> float:
    """1.0 while a franchise is still on the studio's mind, sliding to 0.0 as it sits idle. The
    slide starts at the franchise's own window (SEQUEL_ELIGIBLE_MAX_DORMANT_YEARS scaled by its
    staying_power) and runs DORMANCY_FADE_WIDTH_YEARS — so a typical franchise is at full strength
    through four idle years, about half strength at five, and gone by seven."""
    window = SEQUEL_ELIGIBLE_MAX_DORMANT_YEARS * max(staying_power, 0.1)
    return clamp((window + 1.5 - years_dormant) / DORMANCY_FADE_WIDTH_YEARS, 0.0, 1.0)

# A studio doesn't roll one flat number for "is this a sequel year" regardless of how the last
# installment actually did — sequel_probability() reads the same prior_audience_score the sequel-
# value curve (genre/franchise.py) already tracks, plus how indispensable the lead has become.
# SEQUEL_CHANCE_BASE is what a franchise gets at exactly-average reception (audience score at
# SEQUEL_BONUS_AUDIENCE_CENTRE) with no built-up indispensability — the same 0.35 this used to be
# unconditionally, now a baseline rather than the whole story.
SEQUEL_CHANCE_BASE = 0.35
SEQUEL_AUDIENCE_SLOPE = 0.045  # how hard reception swings the odds around that baseline
SEQUEL_INDISPENSABILITY_COEF = 0.006  # a beloved, hard-to-recast lead keeps a studio coming back
SEQUEL_CHANCE_CEILING = 0.75  # even a beloved hit franchise isn't greenlit on autopilot every year


def sequel_probability(prior_audience_score: float, franchise_indispensability: float) -> float:
    """How likely a studio is to greenlight the next installment this year, given an eligible,
    non-dormant franchise. sigmoid(...) * 2 centres on 1.0 at exactly-average reception (so
    SEQUEL_CHANCE_BASE is unchanged at that point), climbing for a franchise that actually landed
    with audiences and falling for one that didn't — a $3M flop's sequel is a real long shot, not
    the same coin flip as a $200M runaway hit's. Indispensability layers a second, independent
    reason on top: a character audiences have identified with keeps a studio coming back even if
    the numbers alone wouldn't justify it."""
    reception_multiplier = sigmoid(SEQUEL_AUDIENCE_SLOPE * (prior_audience_score - SEQUEL_BONUS_AUDIENCE_CENTRE)) * 2.0
    indispensability_multiplier = 1.0 + SEQUEL_INDISPENSABILITY_COEF * max(franchise_indispensability, 0.0)
    return clamp(SEQUEL_CHANCE_BASE * reception_multiplier * indispensability_multiplier, 0.0, SEQUEL_CHANCE_CEILING)
FRANCHISE_INDISPENSABILITY_HOLDOUT_THRESHOLD = 30.0
DEFAULT_CONTRACTUAL_HOLD = 50.0  # §6.4 names this as a real input; not otherwise modeled this pass
DEFAULT_CAST_AVERAGE_STAR_POWER = 50.0  # same — the rest of the cast's own star power isn't tracked per-NPC

# A spin-off is a real player-initiated action, not a passive roll like maybe_attach_franchise:
# once a character has become genuinely indispensable to its franchise, the actor can pitch a new
# property built off that same standing (the same studio, usually the same genre, seeded with a
# starting audience bonus off the parent's own indispensability instead of starting cold).
SPINOFF_INDISPENSABILITY_THRESHOLD = 55.0
SPINOFF_AUDIENCE_BONUS_COEF = 0.35  # how much of the parent's indispensability carries over as a head start


@dataclass(frozen=True)
class FranchiseEntry:
    franchise_id: str
    genre: str
    studio_id: str  # a franchise stays with the studio that made it — real continuity, not flavor
    installments_starred: int = 0
    character_id: float = 20.0
    indispensability: float = 0.0
    prior_audience_score: float = SEQUEL_BONUS_AUDIENCE_CENTRE
    last_installment_year: int = -999
    prior_holdouts: int = 0
    last_director_npc_id: str | None = None
    peak_indispensability: float = 0.0  # the character's own career-best — tracked continuously,
    # not just at retirement, since it's the real "how beloved did this ever get" read a reboot
    # roll needs (current indispensability is nearly always near the release floor by the time a
    # franchise actually retires, so it can't answer that question on its own).
    retired_year: int | None = None  # set only once this entry moves into the retired archive
    # (simulation._franchises.decay_dormant_franchises) — None for anything still active.
    you_are_current_lead: bool = True  # flips False on an exit (apply_exit below); a franchise
    # doesn't end just because the player leaves it — the studio owns the property, not the actor
    # (the same "protects the property, not the individual" framing studio_protectiveness already
    # names), so it keeps being cast, sequeled, and rebooted without them.
    exit_type: str | None = None  # "recast" or "written_out" — None while still active. See
    # resolve_exit_type below: which one happens isn't a single mechanic, it's two genuinely
    # different outcomes with different consequences.
    exit_year: int | None = None  # None unless you_are_current_lead is False
    audience_score_at_exit: float | None = None  # a frozen snapshot of prior_audience_score the
    # moment you left — franchise_status() diffs this against the live prior_audience_score so the
    # player can see, in real numbers, whether it did better or worse without them.
    owned_by_studio: bool = True  # a real playtesting finding: nothing previously stopped a
    # director from privately self-financing the next installment of a franchise a studio actually
    # financed and built — self_financed was a plain, unchecked bool at every call site, so a
    # director could just walk off with a hit property once they could afford to. True (the
    # overwhelming common case — every actor-side franchise and every director-side one that's ever
    # had a real studio attached) preserves every existing test/call site's behavior unchanged.
    # simulation.session.Session.start_directing_project is the one real gate that reads this: self-
    # financing a sequel to a studio-owned franchise now costs a real buyout (franchise_buyout_cost,
    # below — priced off the property's own real earning power, not a flat personnel-recast number)
    # and flips this to False permanently once paid, same "you bought your way out" one-way shape a
    # self-financed mid-development buyout (director.development.attempt_self_finance) already uses
    # for an individual project. False only when a founding installment was ITSELF self-financed
    # from day one (see update_franchise_after_project's own self_financed read below) — nothing to
    # buy out of if a studio never held it.
    trailing_gross: float = 0.0  # v34 — a second playtesting finding on top of the first: pricing
    # the buyout off leverage.indispensability.recast_cost (0.55 × Indispensability, capped ~$55M
    # since Indispensability itself never exceeds 100) meant an 18-installment, real box-office hit
    # priced the SAME as a brand-new franchise with an equally beloved lead — that formula measures
    # "how hard is this ACTOR to replace," a personnel cost, not "what is this PROPERTY worth," and
    # has no way to see the franchise's own real earnings at all. This is the fix: a recency-
    # weighted read of the franchise's own real per-installment gross — same decay shape (and same
    # "this installment counts for 30% of the new read, not a lifetime average that never reflects a
    # cooling-off IP") as simulation._director.DirectorState.trailing_roi/trailing_overage already
    # use. 0.0 (every pre-v34 FranchiseEntry, and any franchise with no resolved installment yet)
    # is the honest "no real track record" floor, not a neutral non-zero stand-in — matching
    # trailing_overage's own zero-default, not trailing_roi's 1.0 one (ROI has a meaningful neutral
    # point at breakeven; gross does not).
    # v41 — this franchise's own personality (genre.franchise.FranchiseTraits), flat so every one is
    # a plain number. Defaults are the typical franchise, so an older entry or a hand-built test
    # one behaves exactly as before; a franchise born in play gets its own via traits_for().
    sequel_vigor: float = 1.0
    curve_decay: float = 1.0
    ideal_gap: float = 2.0
    gap_tolerance: float = 1.0
    fatigue_bite: float = 1.0
    staying_power: float = 1.0
    reboot_appeal: float = 1.0
    spinoff_bar: float = 55.0

    @property
    def traits(self) -> FranchiseTraits:
        return FranchiseTraits(
            self.sequel_vigor, self.curve_decay, self.ideal_gap, self.gap_tolerance,
            self.fatigue_bite, self.staying_power, self.reboot_appeal, self.spinoff_bar,
        )


def describe_personality(f: "FranchiseEntry") -> list[str]:
    """Plain-words read of a franchise's traits for the player — the unremarkable middle of every
    range says nothing, only what stands out. A trait the player can't see is just hidden balance."""
    notes: list[str] = []
    for value, low_cut, high_cut, low_text, high_text in (
        (f.sequel_vigor, 0.90, 1.12, "modest pull at the box office", "strong pull at the box office"),
        (f.curve_decay, 0.92, 1.12, "holds its glow across sequels", "glow fades fast after the early films"),
        (f.ideal_gap, 1.8, 2.8, "can be turned out quickly", "wants long gaps between films"),
        (f.fatigue_bite, 0.8, 1.2, "audiences forgive a rushed release", "audiences tire of a rushed release"),
        (f.staying_power, 0.85, 1.15, "the studio forgets it quickly", "stays on the studio's mind for years"),
        (f.reboot_appeal, 0.8, 1.3, "hard to bring back once retired", "easy to bring back once retired"),
        (f.spinoff_bar, 49.0, 62.0, "its characters spin off easily", "its characters rarely spin off"),
    ):
        if value < low_cut:
            notes.append(low_text)
        elif value > high_cut:
            notes.append(high_text)
    return notes


def _trait_fields(franchise_id: str) -> dict:
    t = traits_for(franchise_id)
    return dict(
        sequel_vigor=t.sequel_vigor, curve_decay=t.curve_decay, ideal_gap=t.ideal_gap,
        gap_tolerance=t.gap_tolerance, fatigue_bite=t.fatigue_bite, staying_power=t.staying_power,
        reboot_appeal=t.reboot_appeal, spinoff_bar=t.spinoff_bar,
    )


def maybe_attach_franchise(role: Role, franchises: dict, current_year: int, rng: random.Random) -> Role:
    """Called on a freshly-sampled Role before it's ever shown on the board: with some chance,
    turns it into either the next installment of an existing open franchise (same genre/studio,
    continuity intact) or the first installment of a brand-new one."""
    # A franchise's pull on the studio fades as it sits idle (dormancy_fade) rather than dropping off
    # a cliff, and how fast depends on the franchise itself (staying_power).
    fades = {
        f.franchise_id: dormancy_fade(current_year - f.last_installment_year, f.staying_power)
        for f in franchises.values()
    }
    eligible = [
        f for f in franchises.values()
        if fades[f.franchise_id] > 0.0
        and f.you_are_current_lead  # recast franchises keep going (advance_franchises_without_you
        # below), just never as a role offered back to the person who was replaced.
    ]
    # Each eligible franchise gets its own independent roll, in shuffled order (so with several
    # open franchises it isn't always the same one checked first) — a beloved hit and a franchise
    # nobody liked are no longer competing for the same flat chance, each stands on its own
    # reception. First one to clear its own bar wins the slot.
    for f in rng.sample(eligible, len(eligible)):
        if rng.random() < sequel_probability(f.prior_audience_score, f.indispensability) * fades[f.franchise_id]:
            return replace(role, genre=f.genre, studio=f.studio_id, franchise_id=f.franchise_id,
                            installment_number=f.installments_starred + 1)
    if rng.random() < NEW_FRANCHISE_CHANCE:
        franchise_id = f"fr_{rng.randrange(10**6):06d}"
        return replace(role, franchise_id=franchise_id, installment_number=1)
    return role


def franchise_audience_bonus(role: Role, franchises: dict, current_year: int, rng: random.Random | None = None) -> float:
    """§9.5's sequel-value curve — a real box-office bonus, applied straight onto AudienceScore,
    scaled by how well the last installment actually landed (not just "it's a sequel") — plus a
    spacing modifier (genre.franchise.spacing_modifier): a rushed sequel reads as oversaturated,
    a well-spaced one benefits from real anticipation. The franchise's own traits shape both, and
    with an rng the film also gets its own wobble — call this ONCE per film and keep the number;
    without an rng it returns the franchise's centre value (what a preview should show)."""
    if not role.franchise_id:
        return 0.0
    f = franchises.get(role.franchise_id)
    prior_audience = f.prior_audience_score if f else SEQUEL_BONUS_AUDIENCE_CENTRE
    years_since_last = current_year - f.last_installment_year if f else 999
    traits = f.traits if f else FranchiseTraits()
    return (
        sequel_bonus(role.installment_number, prior_audience, rng, traits)
        + spacing_modifier(role.installment_number, years_since_last, rng, traits)
    )


def director_continuity_bonus(role: Role, franchises: dict, requested_director_npc_id: str | None) -> float:
    """A director returning to their own franchise gets the same passion-project engagement bump
    director/skill.py already defines for a genuinely personal project — continuity is rewarded
    mechanically, not just described in flavor text."""
    if not role.franchise_id or requested_director_npc_id is None:
        return 0.0
    f = franchises.get(role.franchise_id)
    if f and f.last_director_npc_id == requested_director_npc_id:
        return ENGAGEMENT_PASSION_PROJECT
    return 0.0


# v34 — same recency-weighted shape simulation._director.DirectorState.trailing_roi/
# trailing_overage already use: this installment's own real gross counts for 30% of the new
# trailing_gross read, not a lifetime average that would keep pricing a franchise off its best-ever
# year long after it's cooled off.
FRANCHISE_TRAILING_GROSS_DECAY = 0.7


def update_franchise_after_project(
    franchises: dict,
    role: Role,
    spotlight: float,
    audience_score: float,
    standing_model: StandingModel,
    current_year: int,
    requested_director_npc_id: str | None,
    gross: float = 0.0,
) -> dict:
    """gross: this installment's own real box-office gross (millions) — the actor-side caller
    (simulation.full_career) has this on its own ProjectResult.gross; the director-side caller
    (simulation.session._apply_resolved_directed_film) has it on its own resolved info["gross_
    millions"]. Feeds trailing_gross (FranchiseEntry's own real earning-power read, priced by
    franchise_buyout_cost below) — 0.0 (every pre-v34 call site) leaves a franchise's trailing_
    gross at its own honest zero-track-record default rather than inventing a number."""
    if not role.franchise_id:
        return franchises
    prior = franchises.get(role.franchise_id) or FranchiseEntry(
        franchise_id=role.franchise_id, genre=role.genre, studio_id=role.studio,
        # getattr, not role.self_financed: the actor-side Role never carries this field (an actor
        # accepting a role never self-finances anything) — only simulation._director's own role_like
        # stand-in does. A founding installment that was self-financed from day one never had a
        # studio's money in it at all, so there's nothing to buy out later.
        owned_by_studio=not getattr(role, "self_financed", False),
        **_trait_fields(role.franchise_id),
    )
    new_character_id = character_identification(prior.character_id, spotlight, memorability=audience_score)
    new_installments = prior.installments_starred + 1
    new_indispensability = indispensability(
        new_character_id, new_installments, star_power(standing_model),
        DEFAULT_CAST_AVERAGE_STAR_POWER, DEFAULT_CONTRACTUAL_HOLD,
    )
    new_trailing_gross = FRANCHISE_TRAILING_GROSS_DECAY * prior.trailing_gross + (1.0 - FRANCHISE_TRAILING_GROSS_DECAY) * gross
    updated = replace(
        prior, installments_starred=new_installments, character_id=new_character_id,
        indispensability=new_indispensability, prior_audience_score=audience_score,
        last_installment_year=current_year, last_director_npc_id=requested_director_npc_id,
        peak_indispensability=max(prior.peak_indispensability, new_indispensability),
        trailing_gross=new_trailing_gross,
    )
    return {**franchises, role.franchise_id: updated}


def decay_dormant_franchises(franchises: dict, current_year: int) -> tuple[dict, dict]:
    """§6.4's v9 fix, honored here too: decay runs unconditionally every dormant year. A property
    that crosses the release floor no longer just vanishes, though — it moves into a second
    returned dict (newly retired this year) rather than being discarded outright, so reboot_
    probability() below has something real to roll against later. Returns (active, newly_retired)."""
    active = {}
    newly_retired = {}
    for franchise_id, f in franchises.items():
        if f.last_installment_year == current_year:
            active[franchise_id] = f  # touched this year — already fresh, nothing to decay
            continue
        new_value, released = decay_dormant(f.indispensability)
        if released:
            newly_retired[franchise_id] = replace(f, indispensability=new_value, retired_year=current_year)
            continue
        active[franchise_id] = replace(f, indispensability=new_value)
    return active, newly_retired


# The positive mirror of decay_dormant_franchises's own one-way "fades to nothing" arc — a
# retired property doesn't just vanish from the industry's memory. A real, small, per-year chance
# of a reboot: an anniversary re-release, a streaming-era revival, a straight remake — the same
# real-world shape actual dormant IP coming back has. Nobody reboots something that only just
# ended (REBOOT_MIN_DORMANT_YEARS), and a franchise that peaked higher is more likely to come back
# than one that was always a footnote.
REBOOT_MIN_DORMANT_YEARS = 5
REBOOT_CHANCE_BASE = 0.02
REBOOT_PEAK_COEF = 0.0025
REBOOT_CHANCE_CEILING = 0.20
# A reboot doesn't hand back full peak value — a real, partial second life, the same "seeded off
# the parent's own real number, not starting cold" logic create_spinoff_entry already uses.
REBOOT_REVIVAL_INDISPENSABILITY_SHARE = 0.55  # the centre of the range below (and what a
# plain preview shows)
REBOOT_REVIVAL_SHARE_RANGE = (0.35, 0.80)  # a revival can be a faint echo or nearly the old glow


def revival_share(rng: random.Random) -> float:
    return rng.uniform(*REBOOT_REVIVAL_SHARE_RANGE)


REBOOT_RAMP_START_SHARE = 0.5  # share of the full chance on the first eligible year...
REBOOT_RAMP_YEARS = 2.0  # ...climbing to the full chance over this many more years


def reboot_probability(years_dormant: int, peak_indispensability: float, reboot_appeal: float = 1.0) -> float:
    """Nobody reboots something that only just ended (REBOOT_MIN_DORMANT_YEARS), but the chance
    eases in over the next couple of years instead of switching on at full strength, and each
    property's own reboot_appeal (a nostalgic cult hit vs. a forgotten footnote) scales it."""
    if years_dormant < REBOOT_MIN_DORMANT_YEARS:
        return 0.0
    ramp = clamp(
        REBOOT_RAMP_START_SHARE + (1.0 - REBOOT_RAMP_START_SHARE) * (years_dormant - REBOOT_MIN_DORMANT_YEARS) / REBOOT_RAMP_YEARS,
        REBOOT_RAMP_START_SHARE, 1.0,
    )
    chance = (REBOOT_CHANCE_BASE + REBOOT_PEAK_COEF * peak_indispensability) * ramp * max(reboot_appeal, 0.0)
    return clamp(chance, 0.0, REBOOT_CHANCE_CEILING)


def resolve_reboots(retired: dict, current_year: int, rng: random.Random) -> tuple[dict, dict]:
    """Rolls each retired franchise's own independent reboot chance. Returns (still_retired,
    revived) — the caller merges revived back into the active franchises dict; a revived entry's
    last_installment_year is stamped to now, so it's immediately eligible for maybe_attach_
    franchise's own sequel roll next time a role is sampled — a real "they're bringing your old
    franchise back" offer, not just a number moving in the background.

    A reboot always sets you_are_current_lead back to True, whether or not you were still the lead
    when it retired — the real-world "legacy sequel" shape (the original cast returning for an
    anniversary/reunion installment after years of someone else carrying it, or nobody at all) is
    exactly the same event as an ordinary reboot here, not a second mechanic. exit_type/exit_year/
    audience_score_at_exit clear along with it — the comparison was against the years you were
    gone; now that you're back, there's nothing left to compare."""
    still_retired = {}
    revived = {}
    for franchise_id, f in retired.items():
        years_dormant = current_year - (f.retired_year if f.retired_year is not None else current_year)
        if rng.random() < reboot_probability(years_dormant, f.peak_indispensability, f.reboot_appeal):
            revived[franchise_id] = replace(
                f,
                indispensability=f.peak_indispensability * revival_share(rng),
                last_installment_year=current_year,
                retired_year=None,
                you_are_current_lead=True,
                exit_type=None,
                exit_year=None,
                audience_score_at_exit=None,
            )
        else:
            still_retired[franchise_id] = f
    return still_retired, revived


# The recast-continuation mechanic: losing a role (a lost holdout, or the studio proceeding on a
# sequel you declined) doesn't delete the franchise — it keeps existing, keeps getting sequeled,
# and can keep being rebooted (including, per resolve_reboots above, back to you) exactly like any
# other property. Only the front door — maybe_attach_franchise, gated on you_are_current_lead above
# — actually changes for the player: you stop being offered a part in it.
#
# "Losing the part" isn't one outcome, though — a franchise can either recast the character (someone
# else plays you) or write the character out and lean on the rest of the ensemble instead, and those
# are genuinely different beats, not two names for the same thing. character_id (character_
# identification) is already exactly the right signal for which is plausible: it's the one number
# this engine tracks that measures how much the audience treats THIS character as inseparable from
# the franchise, independent of the property's overall indispensability (installments/star power/
# contractual hold) — a Bond-shaped character has to be recast to continue; a more replaceable one
# inside a real ensemble can just be quietly written around.
WRITEOUT_BASE = 0.55
WRITEOUT_CHARACTER_ID_COEF = 0.008
WRITEOUT_CHARACTER_ID_NOISE_SD = 8.0  # cast chemistry, timing, tone of the exit — real variance a
# single character_id reading can't capture; the same character never resolves identically twice.


def written_out_probability(character_id: float, rng: random.Random) -> float:
    jittered = character_id + rng.gauss(0.0, WRITEOUT_CHARACTER_ID_NOISE_SD)
    return clamp(WRITEOUT_BASE - WRITEOUT_CHARACTER_ID_COEF * max(0.0, jittered), 0.0, 1.0)


def resolve_exit_type(franchise: "FranchiseEntry", rng: random.Random) -> str:
    return "written_out" if rng.random() < written_out_probability(franchise.character_id, rng) else "recast"


# Recast: a fresh face reads as a real, if modest, dip in reception — audiences notice a recast even
# in a well-loved franchise, just less so than in a fragile one. Never a fixed number off protective-
# ness alone — real per-event noise on top, the same "never lands on the same number twice" shape
# leverage.merchandising.negotiated_merch_share already uses for a negotiated position.
RECAST_AUDIENCE_PENALTY_BASE = 8.0
RECAST_PROTECTIVENESS_SHIELD_COEF = 0.06  # studio_protectiveness() shields against it — the same
# "the property is bigger than any one performer" reading that makes a brand-driven franchise barely
# notice a recast, while an actor-driven one takes the fuller hit.
RECAST_AUDIENCE_PENALTY_FLOOR = 1.0  # even the most brand-proof franchise feels something
RECAST_AUDIENCE_PENALTY_CEILING = 14.0
RECAST_AUDIENCE_PENALTY_NOISE_SD = 2.5

# v31 — audiences are famously more tolerant of a new voice than a new face: a recast animated
# franchise draws real backlash nowhere near what a live-action recast does (a new Elsa's voice
# barely registers next to a new James Bond's face). Same shape as ANIMATION_AGE_MISMATCH_MULT in
# actor/offers.py — a flat multiplier on the finished number, not a second curve.
ANIMATED_RECAST_AUDIENCE_PENALTY_DISCOUNT = 0.4
ANIMATED_EXIT_NOTORIETY_DISCOUNT = 0.35  # same softening on "how big a public story is this" —
# a new voice actor is a trivia footnote next to a new lead's face on every poster

# Written out: no jarring replacement to react to, so the range sits near zero rather than being
# pulled one direction by a shield term — some send-offs land as a bold, well-received swerve, most
# land flat, a few land badly. Wider than the recast range, not narrower: there's no protectiveness-
# style force keeping it in a lane.
WRITEOUT_AUDIENCE_DELTA_LOW = -4.0
WRITEOUT_AUDIENCE_DELTA_HIGH = 3.0


def recast_audience_penalty(protectiveness: float, rng: random.Random, is_animation: bool = False) -> float:
    penalty = clamp(
        RECAST_AUDIENCE_PENALTY_BASE + rng.gauss(0.0, RECAST_AUDIENCE_PENALTY_NOISE_SD)
        - RECAST_PROTECTIVENESS_SHIELD_COEF * protectiveness,
        RECAST_AUDIENCE_PENALTY_FLOOR, RECAST_AUDIENCE_PENALTY_CEILING,
    )
    return penalty * ANIMATED_RECAST_AUDIENCE_PENALTY_DISCOUNT if is_animation else penalty


def writeout_audience_delta(rng: random.Random) -> float:
    return rng.uniform(WRITEOUT_AUDIENCE_DELTA_LOW, WRITEOUT_AUDIENCE_DELTA_HIGH)


def apply_exit(franchise: "FranchiseEntry", current_year: int, rng: random.Random, is_animation: bool = False) -> FranchiseEntry:
    """The single place a franchise actually loses its player-lead — called from both trigger
    points (a lost Indispensability holdout, and the studio proceeding on a declined sequel without
    you). Rolls which of the two real outcomes happens (resolve_exit_type) and snapshots the
    audience score at the moment of the split, so franchise_status() has a real before/after to
    show either way.

    is_animation: v31 — softens the recast penalty (ANIMATED_RECAST_AUDIENCE_PENALTY_DISCOUNT), not
    the written-out delta — a written-out exit already has no protectiveness-style shield term to
    soften (its own docstring: "no jarring replacement to react to"), so there's no backlash there
    to discount in the first place."""
    exit_type = resolve_exit_type(franchise, rng)
    if exit_type == "recast":
        delta = -recast_audience_penalty(studio_protectiveness(franchise), rng, is_animation)
    else:
        delta = writeout_audience_delta(rng)
    return replace(
        franchise,
        you_are_current_lead=False,
        exit_type=exit_type,
        exit_year=current_year,
        audience_score_at_exit=franchise.prior_audience_score,
        prior_audience_score=clamp(franchise.prior_audience_score + delta, 0.0, 100.0),
    )


# Once you're gone, the franchise keeps moving off-screen either way — the studio doesn't need your
# participation to greenlight, shoot, and release its own sequels. Reuses sequel_probability (the
# same greenlight odds any installment rolls against) rather than a second gate, and a mild random
# walk in place of a full off-screen shoot resolution: no new actor or storyline is modeled, just
# whether audiences kept showing up. The two exit types get their own drift width, not a shared one
# — a recast continuation is genuinely noisier (audiences adjusting to someone new in the part) than
# a written-out one (the property's own trend was never disrupted, just redirected).
WITHOUT_YOU_AUDIENCE_DRIFT_SD_RECAST = 6.0
WITHOUT_YOU_AUDIENCE_DRIFT_SD_WRITTEN_OUT = 3.0
WITHOUT_YOU_AUDIENCE_PULL_TO_CENTRE = 0.10  # a small regression toward average each installment —
# absent whatever made the original casting work, an off-screen franchise drifts toward ordinary
# rather than sustaining a hit's own momentum indefinitely.
WITHOUT_YOU_INDISPENSABILITY_FADE = 0.95  # neither outcome quite recaptures what the original had


def advance_franchises_without_you(franchises: dict, current_year: int, rng: random.Random) -> dict:
    """Called once a year (simulation.full_career.advance_between_years) against whatever's still
    active after this year's decay/reboot pass. Only touches entries with you_are_current_lead
    False; every franchise the player still leads is entirely unaffected — those already advance
    through the player's own accept_and_play."""
    updated = dict(franchises)
    for franchise_id, f in franchises.items():
        if f.you_are_current_lead:
            continue
        fade = dormancy_fade(current_year - f.last_installment_year, f.staying_power)
        if fade <= 0.0:
            continue  # too stale for a quiet off-screen sequel — decay_dormant_franchises and a
            # real reboot roll are what bring a franchise back from here, not this function
        if rng.random() >= sequel_probability(f.prior_audience_score, f.indispensability) * fade:
            continue
        drift_sd = (
            WITHOUT_YOU_AUDIENCE_DRIFT_SD_WRITTEN_OUT if f.exit_type == "written_out"
            else WITHOUT_YOU_AUDIENCE_DRIFT_SD_RECAST
        )
        drifted = f.prior_audience_score + rng.gauss(0.0, drift_sd)
        new_audience = clamp(
            drifted + WITHOUT_YOU_AUDIENCE_PULL_TO_CENTRE * (SEQUEL_BONUS_AUDIENCE_CENTRE - drifted),
            0.0, 100.0,
        )
        updated[franchise_id] = replace(
            f, installments_starred=f.installments_starred + 1, prior_audience_score=new_audience,
            indispensability=f.indispensability * WITHOUT_YOU_INDISPENSABILITY_FADE,
            last_installment_year=current_year,
        )
    return updated


# The studio proceeding on a sequel you declined, rather than just letting the franchise go
# dormant — reuses studio_protectiveness the same way the holdout's own recast pull already does:
# a franchise the studio has built real, sustained protectiveness around is one they're more
# willing to carry on without you, not less. This only decides WHETHER they proceed; apply_exit's
# own resolve_exit_type decides the separate question of HOW (recast vs written out).
DECLINE_CONTINUATION_CHANCE_BASE = 0.5
DECLINE_CONTINUATION_PROTECTIVENESS_COEF = 0.005

# How big a public story losing the part becomes — scaled by franchise size (min(installments, 8)),
# but the per-installment weight itself is drawn from a range, not fixed: an exit from a small
# franchise occasionally becomes a bigger deal than expected (a cult favorite), and a big one
# occasionally passes quietly. A written-out exit reads as a story choice, not a public replacement,
# so it draws from a much smaller range — some grumbling is still possible, just rarely real news.
EXIT_NOTORIETY_COEF_RANGE_RECAST = (0.3, 0.8)
EXIT_NOTORIETY_COEF_RANGE_WRITTEN_OUT = (0.0, 0.15)


def decline_continuation_probability(protectiveness: float) -> float:
    return clamp(
        DECLINE_CONTINUATION_CHANCE_BASE + DECLINE_CONTINUATION_PROTECTIVENESS_COEF * protectiveness, 0.0, 1.0,
    )


def exit_notoriety_delta(exit_type: str, installments_starred: int, rng: random.Random, is_animation: bool = False) -> float:
    lo, hi = EXIT_NOTORIETY_COEF_RANGE_RECAST if exit_type == "recast" else EXIT_NOTORIETY_COEF_RANGE_WRITTEN_OUT
    delta = rng.uniform(lo, hi) * min(installments_starred, 8)
    return delta * ANIMATED_EXIT_NOTORIETY_DISCOUNT if is_animation else delta


# The same written-out discount applied to a lost holdout's own notoriety hit (leverage.
# indispensability.resolve_holdout's HOLDOUT_FAILURE_NOTORIETY) — that number is about the failed
# negotiation itself, not franchise size, so it isn't rebuilt here, just softened when the studio's
# actual response turns out to be a quiet write-out rather than a visible recast.
WRITEOUT_HOLDOUT_NOTORIETY_DISCOUNT = 0.2


# A studio protecting a proven property, not a modeled character — deliberately independent of
# Indispensability (leverage/indispensability.py), which answers "how hard is *this actor* to
# replace." This answers "how much does the studio value *the property itself*, regardless of who's
# in it" — built entirely off track record already tracked here (installments_starred, prior_
# audience_score), no per-actor read at all. A single hit installment doesn't max this out; it
# takes a real, sustained run to earn full protectiveness, same as an actual long-running franchise.
PROTECTIVENESS_INSTALLMENT_COEF = 9.0
PROTECTIVENESS_INSTALLMENT_CAP = 8
PROTECTIVENESS_AUDIENCE_COEF = 0.7


def studio_protectiveness(franchise: "FranchiseEntry") -> float:
    """How hard the studio holds onto this property once it's proven itself — pulls two real
    levers, both scaled from this one number: it makes the studio LESS willing to give up
    ownership of the property to anyone (leverage.indispensability's streaming-buyout floor), and
    MORE willing to let go of any one person attached to it, including its own star
    (leverage.indispensability.resolve_holdout's recast pull) — the studio protects the property,
    not the individual."""
    installment_term = PROTECTIVENESS_INSTALLMENT_COEF * min(franchise.installments_starred, PROTECTIVENESS_INSTALLMENT_CAP)
    audience_term = PROTECTIVENESS_AUDIENCE_COEF * max(0.0, franchise.prior_audience_score - 50.0)
    return clamp(installment_term + audience_term, 0.0, 100.0)


# v33 — "the studio protects the property" (studio_protectiveness's own docstring, above) can't
# just mean a bigger price tag: money alone buying out ANY property, no matter how big a hit,
# reads as the studio having no real attachment to it at all. A third real lever off the same
# number, not a second formula: how willing they are to sell at any price. Capped well short of
# 1.0, matching this design's own repeated shape for "hard, never impossible" (sequel_probability's
# own SEQUEL_CHANCE_CEILING=0.75, limbo_probabilities' combined 0.9 cap) — even a beloved,
# decade-long hit can eventually be pried loose, just not reliably and not on the first ask.
BUYOUT_REFUSAL_COEF = 0.007
BUYOUT_REFUSAL_CEILING = 0.70


def franchise_buyout_refusal_probability(protectiveness: float) -> float:
    """simulation.session.Session.start_directing_project's own self-financed buyout gate rolls
    this once per attempt, AFTER confirming the asking director can actually afford franchise_
    buyout_cost (below) — being turned down costs nothing but the attempt itself (no deduction, no
    ownership change), so a determined-enough director can keep coming back; nothing here tracks a
    repeat-ask penalty the way leverage.indispensability.resolve_holdout's own HOLDOUT_REPEAT_
    PENALTY does for a holdout, since protectiveness itself already falls if the franchise goes
    quiet in the meantime."""
    return clamp(BUYOUT_REFUSAL_COEF * clamp(protectiveness, 0.0, 100.0), 0.0, BUYOUT_REFUSAL_CEILING)


# v34 — a real playtesting finding on top of v33's own gate: pricing the buyout off leverage.
# indispensability.recast_cost (0.55 × Indispensability, capped at 100 → a hard $55M ceiling no
# matter what) priced an 18-installment real box-office hit the same as a brand-new franchise with
# an equally beloved lead — that formula answers "how hard is this ACTOR to replace" (a personnel
# cost), not "what is this PROPERTY worth" (a real valuation), and has no way to see the franchise's
# own actual earnings at all. FRANCHISE_VALUE_GROSS_MULTIPLE prices it the way entertainment M&A
# actually reasons about a franchise: a real multiple of its own recent per-installment earning
# power (FranchiseEntry.trailing_gross — "you're buying roughly N more films' worth of what this
# property is worth right now"), not a flat, capped personnel number. A separate protectiveness
# premium (studio_protectiveness — the SAME number the refusal roll above already reads, an
# independent "how attached are they" signal, not a second read of trailing_gross) prices in that a
# beloved, decade-long hit costs more to pry loose than raw box-office math alone would say — real
# leverage, on top of real earnings, answering two genuinely different questions the way this design
# repeatedly keeps its two-factor formulas honest (e.g. delta_prestige's own film_critic_score vs.
# your_spotlight split).
FRANCHISE_VALUE_GROSS_MULTIPLE = 2.5
FRANCHISE_VALUE_PROTECTIVENESS_COEF = 0.5  # up to +50% on top of the raw multiple at full (100) protectiveness


def franchise_buyout_cost(trailing_gross: float, protectiveness: float) -> float:
    """The real buyout price simulation.session.Session.start_directing_project's own self-
    financed gate charges — see the module-level v34 note just above for why this replaced
    leverage.indispensability.recast_cost (still used, unchanged, for its own original job: the
    cost of recasting one actor off a franchise — franchise_status() surfaces both numbers,
    answering two different questions). trailing_gross=0.0 (no resolved installment yet) prices at
    0.0 — nothing to buy from a franchise with no real track record."""
    base = FRANCHISE_VALUE_GROSS_MULTIPLE * max(0.0, trailing_gross)
    protectiveness_premium = 1.0 + FRANCHISE_VALUE_PROTECTIVENESS_COEF * (clamp(protectiveness, 0.0, 100.0) / 100.0)
    return base * protectiveness_premium


def spinoff_available(franchise: "FranchiseEntry") -> bool:
    # A character you've been recast out of isn't yours to pitch a new property off of anymore —
    # that standing belongs to whoever's playing the part now (nobody, mechanically), not you.
    return franchise.you_are_current_lead and franchise.indispensability >= franchise.spinoff_bar


def create_spinoff_entry(parent: "FranchiseEntry", new_franchise_id: str, current_year: int) -> FranchiseEntry:
    """A spin-off starts as its own franchise (installment 1 next time it's cast) rather than
    continuing the parent's own installment count — but it isn't starting cold: prior_audience_
    score is seeded off the parent's real indispensability, a genuine head start sequel_bonus()
    reads the same way it reads a real prior installment's own audience_score. last_installment_
    year is stamped to now, not left dormant — a brand-new entry's indispensability starts at 0,
    and decay_dormant_franchises() releases anything at 0 the moment it isn't "touched this year";
    without this it would vanish before ever actually being cast."""
    seeded_audience = SEQUEL_BONUS_AUDIENCE_CENTRE + SPINOFF_AUDIENCE_BONUS_COEF * parent.indispensability
    return FranchiseEntry(
        franchise_id=new_franchise_id, genre=parent.genre, studio_id=parent.studio_id,
        prior_audience_score=seeded_audience, last_installment_year=current_year,
        **_trait_fields(new_franchise_id),
    )
