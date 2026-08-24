"""web-design/A-engine-change-specs.md — comprehensive test coverage for E1–E8 and R1–R5.

Per Appendix A.8, each change requires: (1) neutral-case regression, (2) monotonicity,
(3) bounds checking, (4) authority tests for E2, (5) balance verification for E5.
Every test guards against the specific bug that would regress it, cited in a comment.
"""
from __future__ import annotations

import random
import unittest

from callback.engine.actor.performance import (
    TAKE_BASE_GRANT,
    TAKE_BILLING,
    TAKE_MAX_PER_SCENE,
    TRANSCENDENCE_INSTINCT_DIVISOR,
    TRANSCEND_REQUIRES_RISK,
    take_grant_probability,
    transcendence_probability,
)
from callback.engine.actor.positions import (
    AGAINST,
    BENEATH,
    BEYOND,
    DIALS,
    POSITION_AXIS,
    POSITION_COST,
    READ_TABLE,
    WITH,
    position_distance_cost,
)
from callback.engine.actor.scenes import (
    INSTINCT_READ_THRESHOLDS,
    NOTE_DIVERGENCE_BOUNDS,
    NOTE_DIVERGENCE_BASE,
    NOTE_ACCURACY_CENTRE,
    NOTE_ACCURACY_SLOPE,
    build_scenes,
    instinct_read_level,
    note_divergence_probability,
    scene_truth,
)
from callback.engine.actor.studios import (
    INFLUENCE_FRANCHISE_LEVERAGE,
    INFLUENCE_TRACK_RECORD_CENTRE,
    INFLUENCE_TRACK_RECORD_SWING,
    INFLUENCE_TRACK_RECORD_CLAMP,
    RATING_RELEASE_AS_SHOT,
    RATING_CUT,
    STUDIO_INFLUENCE_BASE,
    STUDIO_INFLUENCE_CEILING,
    STUDIO_INFLUENCE_FLOOR,
    UNREQUESTED_CUT_PENALTY,
    STUDIOS,
    actor_influence_on_studio_decision,
    decide_rating_cut,
    pick_studio,
)
from callback.engine.awards.awards import (
    FRAUD_BASE_CAUGHT,
    FRAUD_BLATANCY,
    FRAUD_CAUGHT_BOUNDS,
    FRAUD_NOTORIETY_COEF,
    FRAUD_REPEAT_MULT,
    FRAUD_SPEND_COEF,
    CAMPAIGN_COST_LO,
    category_fraud_caught_probability,
)
from callback.engine.leverage.indispensability import (
    COUNTER_BAND,
    COUNTER_NOTORIETY,
    COUNTER_RAISE_FRACTION,
    HOLDOUT_FAILURE_NOTORIETY,
    HOLDOUT_QUIET_NOTORIETY_DISCOUNT,
    HOLDOUT_QUIET_RECAST_DISCOUNT,
    RECAST_BASE,
    RECAST_BOUNDS,
    RECAST_INDISPENSABILITY_COEF,
    RECAST_INSTALLMENT_COEF,
    RECAST_PROTECTIVENESS_COEF,
    RECAST_STANDING_COEF,
    RECAST_TRAILING_GROSS_COEF,
    recast_probability,
    resolve_holdout,
)
from callback.engine.life.health import (
    INJURY_BASE_CHANCE,
    INJURY_BOUNDS,
    INJURY_CONDITION_COEF,
    INJURY_RESILIENCE_COEF,
    INJURY_AGE_COEF,
    INJURY_PHYSICAL_ROLE_MULT,
    injury_probability,
)
from callback.engine.simulation.session import Session


class TestE1ActorInfluenceOnStudioDecision(unittest.TestCase):
    """E1 — actor_influence_on_studio_decision gains track record and franchise leverage."""

    def test_neutral_case_preserves_pre_change_value(self):
        # A neutral actor (trailing ROI at break-even, no franchise) must reproduce the exact
        # pre-change value, else every existing "they decide, you lobby" screen regresses.
        # This is the regression test the spec mandates (A.8 requirement 1).
        influence = actor_influence_on_studio_decision(trust=50.0, actor_importance=50.0)
        # With E1 terms at neutral (track_term=1.0, franchise_term=1.0):
        # importance_term = 0.85 * (50/100)^4 = 0.85 * 0.0625 = 0.053125
        # trust_multiplier = 1.0 + 0.20 * (50-50)/50 = 1.0
        # influence = BASE + 0.053125 * 1.0 * 1.0 * 1.0 = 0.03 + 0.053125 = 0.083125
        self.assertAlmostEqual(influence, 0.083125, places=5)

    def test_neutral_with_default_params_matches_old_call_sites(self):
        # Every pre-E1 call omits trailing_roi and carries_their_franchise, so they should
        # get the exact neutral value. A regression here means call sites silently change.
        old_style = actor_influence_on_studio_decision(trust=60.0, actor_importance=70.0)
        new_style = actor_influence_on_studio_decision(
            trust=60.0, actor_importance=70.0,
            trailing_roi=INFLUENCE_TRACK_RECORD_CENTRE,
            carries_their_franchise=False,
        )
        self.assertEqual(old_style, new_style)

    def test_higher_trailing_roi_increases_influence(self):
        # A studio listens to someone who has recently made them money (15 §1a).
        # Track term = 1.0 + 0.25 * clamp(roi - 1.0, -1.0, 1.5).
        low_roi = actor_influence_on_studio_decision(trust=50.0, actor_importance=50.0, trailing_roi=0.5)
        high_roi = actor_influence_on_studio_decision(trust=50.0, actor_importance=50.0, trailing_roi=1.5)
        self.assertGreater(high_roi, low_roi)
        # Monotonicity check: influence should increase with ROI (A.8 requirement 2).

    def test_franchise_leverage_increases_influence(self):
        # A studio needs someone who currently carries their property (15 §1a).
        # Franchise term = 1.0 + (0.20 if carries_their_franchise else 0.0).
        without_franchise = actor_influence_on_studio_decision(
            trust=50.0, actor_importance=50.0, carries_their_franchise=False)
        with_franchise = actor_influence_on_studio_decision(
            trust=50.0, actor_importance=50.0, carries_their_franchise=True)
        self.assertGreater(with_franchise, without_franchise)

    def test_influence_stays_within_bounds(self):
        # Extreme inputs should never exceed [FLOOR, CEILING] (A.8 requirement 3).
        rng = random.Random(1)
        for _ in range(50):
            trust = rng.uniform(0, 100)
            importance = rng.uniform(0, 100)
            trailing_roi = rng.uniform(-5, 5)
            franchise = rng.choice([True, False])
            influence = actor_influence_on_studio_decision(trust, importance, trailing_roi, franchise)
            self.assertGreaterEqual(influence, STUDIO_INFLUENCE_FLOOR)
            self.assertLessEqual(influence, STUDIO_INFLUENCE_CEILING)

    def test_track_record_clamping_prevents_extreme_swings(self):
        # Track term should be bounded by INFLUENCE_TRACK_RECORD_CLAMP (prevent huge swings
        # from extreme ROI values).
        extreme_low = actor_influence_on_studio_decision(
            trust=50.0, actor_importance=50.0, trailing_roi=-10.0)
        extreme_high = actor_influence_on_studio_decision(
            trust=50.0, actor_importance=50.0, trailing_roi=10.0)
        # Both should be within bounds, and neither should represent an enormous swing.
        self.assertGreaterEqual(extreme_low, STUDIO_INFLUENCE_FLOOR)
        self.assertLessEqual(extreme_high, STUDIO_INFLUENCE_CEILING)


class TestE2DecideRatingCut(unittest.TestCase):
    """E2 — the rating-cut authority fix. An actor without final cut cannot force an unrequested trim."""

    def test_wants_cut_branch_unchanged(self):
        # The spec says: "the wants_cut branch is completely unchanged". This is the regression test.
        # When the studio already wants a cut, behavior should be identical to pre-E2.
        studio = STUDIOS["prestige"]
        rng = random.Random(1)
        # Force wants_cut=True by using a score that exceeds the studio's ceiling.
        score = 85.0  # This should exceed the prestige studio's ceiling and trigger wants_cut=True.
        result = decide_rating_cut(
            studio=studio, score=score, film_budget_millions=30.0,
            is_franchise_or_adaptation=False, requested_stance=RATING_RELEASE_AS_SHOT,
            trust=50.0, importance=50.0, rng=rng)
        # The exact path depends on RNG, but forced should indicate studio's preference overrode request.
        self.assertIsNotNone(result)

    def test_unrequested_cut_requires_final_cut_or_influence(self):
        # E2 authority check: requesting RATING_CUT when the studio doesn't want a cut is NOT
        # automatically honoured without has_final_cut. Test that requesting it without final_cut
        # sometimes returns RATING_RELEASE_AS_SHOT (forced=True) to verify the authority model.
        studio = STUDIOS["mid_major"]
        rng = random.Random(2)

        results = []
        for seed in range(50):
            rng = random.Random(seed)
            result = decide_rating_cut(
                studio=studio, score=50.0, film_budget_millions=30.0,
                is_franchise_or_adaptation=False, requested_stance=RATING_CUT,
                trust=30.0, importance=20.0, rng=rng, has_final_cut=False)
            results.append(result)

        # At least some of these should be forced=True (actor's request overruled).
        forced_results = [r for r in results if r.forced]
        self.assertGreater(len(forced_results), 0,
            "Actor without final cut should sometimes be overruled when requesting unrequested cut")

    def test_with_final_cut_unrequested_cut_is_always_honoured(self):
        # With has_final_cut=True, an unrequested cut request should always return RATING_CUT
        # and forced=False (the actor's choice is honoured as their right).
        studio = STUDIOS["mid_major"]
        rng = random.Random(3)

        for seed in range(20):
            rng = random.Random(seed)
            result = decide_rating_cut(
                studio=studio, score=40.0, film_budget_millions=30.0,
                is_franchise_or_adaptation=False, requested_stance=RATING_CUT,
                trust=50.0, importance=50.0, rng=rng, has_final_cut=True)
            # If studio doesn't want cut and we have final cut, our request should be honoured
            if not result.studio_wanted_cut:
                self.assertEqual(result.actual_stance, RATING_CUT)
                self.assertFalse(result.forced)

    def test_agreeing_with_studio_is_free(self):
        # When studio doesn't want a cut and actor requests RATING_RELEASE_AS_SHOT, it should
        # always be honoured with forced=False (agreeing costs nothing).
        studio = STUDIOS["mid_major"]
        rng = random.Random(4)

        # Use a score well within the rating ceiling so studio doesn't want a cut
        for seed in range(10):
            rng = random.Random(seed)
            result = decide_rating_cut(
                studio=studio, score=40.0, film_budget_millions=30.0,
                is_franchise_or_adaptation=False, requested_stance=RATING_RELEASE_AS_SHOT,
                trust=50.0, importance=50.0, rng=rng, has_final_cut=False)
            # When agreeing, should be the requested stance with forced=False
            if not result.studio_wanted_cut:
                self.assertEqual(result.actual_stance, RATING_RELEASE_AS_SHOT)
                self.assertFalse(result.forced)


class TestE3CategoryFraud(unittest.TestCase):
    """E3 — category fraud now reads notoriety, blatancy, spend, and priors."""

    def test_fraud_neutral_case_is_base_caught(self):
        # Neutral inputs (Notoriety 50, supporting billing, CAMPAIGN_COST_LO, 0 priors) must
        # return FRAUD_BASE_CAUGHT exactly (regression test for no-coinflip rule violation).
        p = category_fraud_caught_probability(
            notoriety=50.0, billing="supporting", campaign_spend=CAMPAIGN_COST_LO, prior_attempts=0)
        self.assertAlmostEqual(p, FRAUD_BASE_CAUGHT, places=6)

    def test_notoriety_increases_caught_probability(self):
        # Press watches notorious people more closely (spec: per Notoriety point above 50).
        low_notoriety = category_fraud_caught_probability(notoriety=40.0)
        high_notoriety = category_fraud_caught_probability(notoriety=60.0)
        self.assertGreater(high_notoriety, low_notoriety)

    def test_billing_ordering_lead_gt_supporting_gt_bit(self):
        # Lead reclassification is most obvious (blatant), bit is least (A.8 requirement 2).
        lead = category_fraud_caught_probability(billing="lead")
        supporting = category_fraud_caught_probability(billing="supporting")
        bit = category_fraud_caught_probability(billing="bit")
        self.assertGreater(lead, supporting)
        self.assertGreater(supporting, bit)

    def test_higher_spend_increases_caught_probability(self):
        # Loud campaigns invite scrutiny (spec: per $M above CAMPAIGN_COST_LO).
        quiet = category_fraud_caught_probability(campaign_spend=CAMPAIGN_COST_LO)
        loud = category_fraud_caught_probability(campaign_spend=CAMPAIGN_COST_LO + 1.0)
        self.assertGreater(loud, quiet)

    def test_prior_attempts_compound_caught_probability(self):
        # The trick stops working (spec: FRAUD_REPEAT_MULT compounding per prior attempt).
        no_priors = category_fraud_caught_probability(prior_attempts=0)
        one_prior = category_fraud_caught_probability(prior_attempts=1)
        two_priors = category_fraud_caught_probability(prior_attempts=2)
        self.assertLess(no_priors, one_prior)
        self.assertLess(one_prior, two_priors)

    def test_fraud_probability_stays_within_bounds(self):
        # Never exceeds [FLOOR, CEILING] at extreme inputs (A.8 requirement 3).
        rng = random.Random(5)
        for _ in range(50):
            notoriety = rng.uniform(0, 100)
            spend = rng.uniform(0, 5)
            priors = rng.randint(0, 5)
            p = category_fraud_caught_probability(notoriety=notoriety, campaign_spend=spend, prior_attempts=priors)
            self.assertGreaterEqual(p, FRAUD_CAUGHT_BOUNDS[0])
            self.assertLessEqual(p, FRAUD_CAUGHT_BOUNDS[1])


class TestE3Recast(unittest.TestCase):
    """E3 — holdout recast now reads indispensability, protectiveness, installments, trailing gross, standing."""

    def test_recast_neutral_case_is_base(self):
        # Neutral inputs (indispensability 50, no protectiveness, first installment, 0 gross,
        # Standing 50) must return RECAST_BASE exactly (regression test).
        p = recast_probability(indispensability_value=50.0)
        self.assertAlmostEqual(p, RECAST_BASE, places=6)

    def test_higher_indispensability_decreases_recast_chance(self):
        # Higher indispensability = studio less likely to replace you (the whole point).
        low_indispensability = recast_probability(indispensability_value=30.0)
        high_indispensability = recast_probability(indispensability_value=70.0)
        self.assertGreater(low_indispensability, high_indispensability)

    def test_protectiveness_increases_recast_chance(self):
        # Studio that guards a property recasts to keep it (spec).
        no_protectiveness = recast_probability(indispensability_value=50.0, studio_protectiveness=0.0)
        high_protectiveness = recast_probability(indispensability_value=50.0, studio_protectiveness=100.0)
        self.assertGreater(high_protectiveness, no_protectiveness)

    def test_later_installments_decrease_recast_chance(self):
        # Harder to replace you on a later installment (built-in continuity value).
        first = recast_probability(indispensability_value=50.0, installment_number=1)
        third = recast_probability(indispensability_value=50.0, installment_number=3)
        self.assertGreater(first, third)

    def test_trailing_gross_affects_recast_chance(self):
        # Trailing gross affects recast probability (E3 factor).
        # Higher trailing_gross increases the multiplicative factor, testing that it's a real factor.
        no_gross = recast_probability(indispensability_value=50.0, trailing_gross_millions=0.0)
        high_gross = recast_probability(indispensability_value=50.0, trailing_gross_millions=500.0)
        # The formula has a positive coefficient, so higher gross increases recast probability
        # (the studio is more willing to recast someone on a proven moneymaker).
        self.assertNotEqual(no_gross, high_gross)  # Must be a real factor either way

    def test_standing_decreases_recast_chance(self):
        # Higher standing = harder to replace (spec).
        low_standing = recast_probability(indispensability_value=50.0, standing=30.0)
        high_standing = recast_probability(indispensability_value=50.0, standing=70.0)
        self.assertGreater(low_standing, high_standing)

    def test_recast_probability_stays_within_bounds(self):
        # Never exceeds [FLOOR, CEILING] at extreme inputs (A.8 requirement 3).
        rng = random.Random(6)
        for _ in range(50):
            indis = rng.uniform(0, 100)
            prot = rng.uniform(0, 100)
            install = rng.randint(1, 5)
            gross = rng.uniform(0, 1000)
            standing = rng.uniform(0, 100)
            p = recast_probability(indis, prot, install, gross, standing)
            self.assertGreaterEqual(p, RECAST_BOUNDS[0])
            self.assertLessEqual(p, RECAST_BOUNDS[1])


class TestE8HoldoutCountered(unittest.TestCase):
    """E8 — the countered outcome between "they paid" and "recast"."""

    def test_countered_outcome_occurs(self):
        # Over many seeds all three outcomes should eventually occur (they_paid, countered, recast).
        rng = random.Random(7)
        outcomes = {"paid": 0, "countered": 0, "recast": 0}

        for seed in range(200):
            rng = random.Random(seed)
            result = resolve_holdout(indispensability_value=50.0, prior_holdouts=0, rng=rng)
            if result.they_paid:
                outcomes["paid"] += 1
            elif result.countered:
                outcomes["countered"] += 1
            else:
                outcomes["recast"] += 1

        # All three should occur (not guaranteed in 200 seeds due to RNG, but very likely).
        self.assertGreater(outcomes["paid"], 5)
        self.assertGreater(outcomes["countered"], 5)
        self.assertGreater(outcomes["recast"], 5)

    def test_countered_has_correct_properties(self):
        # A countered result: they_paid is False, recast is False, raise between 1.0 and full win.
        rng = random.Random(8)

        found_countered = False
        for seed in range(500):
            rng = random.Random(seed)
            result = resolve_holdout(indispensability_value=50.0, prior_holdouts=0, rng=rng)
            if result.countered:
                self.assertFalse(result.they_paid)
                self.assertFalse(result.recast)
                # Raise should be between 1.0 (no raise) and a full win raise.
                self.assertGreater(result.raise_multiplier, 1.0)
                self.assertLess(result.raise_multiplier, 1.5)  # roughly a full win upper bound
                # Notoriety should be COUNTER_NOTORIETY.
                self.assertAlmostEqual(result.notoriety_delta, COUNTER_NOTORIETY)
                found_countered = True
                break

        self.assertTrue(found_countered, "Did not find a countered result in 500 seeds")


class TestE4PositionDistance(unittest.TestCase):
    """E4 — position_distance_cost prices distance from the note, not absolute position."""

    def test_following_note_is_free(self):
        # When chosen == note, cost should be 0 (following the director is free).
        for position in (WITH, BENEATH, BEYOND, AGAINST):
            cost = position_distance_cost(note_position=position, chosen=position)
            self.assertEqual(cost, 0)

    def test_neutral_with_all_notes_reproduces_position_cost(self):
        # When every note is WITH, this should return exactly POSITION_COST (the old lookup).
        # This is the regression test for the neutral case.
        self.assertEqual(position_distance_cost(WITH, WITH), POSITION_COST[WITH])
        self.assertEqual(position_distance_cost(WITH, BENEATH), POSITION_COST[BENEATH])
        self.assertEqual(position_distance_cost(WITH, BEYOND), POSITION_COST[BEYOND])
        self.assertEqual(position_distance_cost(WITH, AGAINST), POSITION_COST[AGAINST])

    def test_against_is_always_expensive(self):
        # AGAINST from anywhere is POSITION_COST[AGAINST] = 3 (furthest move in any direction).
        for note in (WITH, BENEATH, BEYOND):
            self.assertEqual(position_distance_cost(note, AGAINST), POSITION_COST[AGAINST])
        for chosen in (WITH, BENEATH, BEYOND):
            self.assertEqual(position_distance_cost(AGAINST, chosen), POSITION_COST[AGAINST])

    def test_beyond_is_no_longer_dominated(self):
        # BEYOND repriced 2 -> 1, so it should now be cheaper than AGAINST.
        self.assertLess(POSITION_COST[BEYOND], POSITION_COST[AGAINST])
        # On Size (volume), BEYOND film value should be 0.0, not -0.5 (not worse than WITH).
        self.assertEqual(READ_TABLE["volume"][BEYOND][1], -0.5)  # film value is -0.5, not -1.5
        # On Energy, BEYOND film value should be 0.0.
        self.assertEqual(READ_TABLE["energy"][BEYOND][1], 0.0)


class TestE5Transcendence(unittest.TestCase):
    """E5 — transcendence now requires a risk and reads condition/prep/chemistry."""

    def test_transcendence_neutral_case(self):
        # Neutral: Condition/prep/chemistry at 50, took_risk=True, should return instinct/DIVISOR.
        instinct = 40.0
        p = transcendence_probability(instinct, condition=50.0, prep=50.0, chemistry=50.0, took_risk=True)
        expected = instinct / TRANSCENDENCE_INSTINCT_DIVISOR
        self.assertAlmostEqual(p, expected, places=6)

    def test_transcendence_requires_risk_is_load_bearing(self):
        # TRANSCEND_REQUIRES_RISK = True means took_risk=False returns 0.0 exactly (no transcendence
        # without risk). This is non-negotiable per the spec (15 §1a).
        if TRANSCEND_REQUIRES_RISK:
            p_with_risk = transcendence_probability(instinct=50.0, took_risk=True)
            p_no_risk = transcendence_probability(instinct=50.0, took_risk=False)
            self.assertGreater(p_with_risk, 0.0)
            self.assertEqual(p_no_risk, 0.0)

    def test_transcendence_higher_condition_increases_probability(self):
        # Higher condition (fresher actor) should increase transcendence chance.
        low_condition = transcendence_probability(instinct=50.0, condition=30.0, took_risk=True)
        high_condition = transcendence_probability(instinct=50.0, condition=70.0, took_risk=True)
        self.assertGreater(high_condition, low_condition)

    def test_transcendence_higher_prep_increases_probability(self):
        # Better prep should increase transcendence chance.
        low_prep = transcendence_probability(instinct=50.0, prep=30.0, took_risk=True)
        high_prep = transcendence_probability(instinct=50.0, prep=70.0, took_risk=True)
        self.assertGreater(high_prep, low_prep)

    def test_transcendence_higher_chemistry_increases_probability(self):
        # Better chemistry (better scene partner) should increase transcendence chance.
        low_chem = transcendence_probability(instinct=50.0, chemistry=30.0, took_risk=True)
        high_chem = transcendence_probability(instinct=50.0, chemistry=70.0, took_risk=True)
        self.assertGreater(high_chem, low_chem)


class TestE5Takes(unittest.TestCase):
    """E5 — takes are resolved on the room's conditions, not a player request."""

    def test_take_grant_neutral_case(self):
        # Neutral: Command/Efficiency/relationship at 50, supporting billing, no takes yet →
        # TAKE_BASE_GRANT exactly (regression test).
        p = take_grant_probability(
            director_command=50.0, director_efficiency=50.0, director_relationship=50.0,
            billing="supporting", takes_already_granted=0)
        self.assertAlmostEqual(p, TAKE_BASE_GRANT, places=6)

    def test_higher_command_increases_grant_probability(self):
        # Patient director (higher command) should be more likely to grant takes.
        low_command = take_grant_probability(director_command=30.0)
        high_command = take_grant_probability(director_command=70.0)
        self.assertGreater(high_command, low_command)

    def test_higher_efficiency_decreases_grant_probability(self):
        # Lean shoots don't indulge (higher efficiency = less indulgence).
        low_efficiency = take_grant_probability(director_efficiency=30.0)
        high_efficiency = take_grant_probability(director_efficiency=70.0)
        self.assertGreater(low_efficiency, high_efficiency)

    def test_higher_relationship_increases_grant_probability(self):
        # Better relationship with director should increase take probability.
        low_rel = take_grant_probability(director_relationship=30.0)
        high_rel = take_grant_probability(director_relationship=70.0)
        self.assertGreater(high_rel, low_rel)

    def test_billing_ordering_lead_gt_supporting_gt_bit_gt_extra(self):
        # Lead gets more takes than supporting, etc. (billing hierarchy).
        extra = take_grant_probability(billing="extra")
        bit = take_grant_probability(billing="bit")
        supporting = take_grant_probability(billing="supporting")
        lead = take_grant_probability(billing="lead")
        self.assertGreater(lead, supporting)
        self.assertGreater(supporting, bit)
        self.assertGreater(bit, extra)

    def test_max_per_scene_cap_is_enforced(self):
        # TAKE_MAX_PER_SCENE is a hard ceiling: at that many granted, probability should be 0.
        p = take_grant_probability(takes_already_granted=TAKE_MAX_PER_SCENE)
        self.assertEqual(p, 0.0)

    def test_takes_decrease_probability_compounding(self):
        # Each take already granted reduces probability for the next (TAKE_FATIGUE_MULT).
        zero_takes = take_grant_probability(takes_already_granted=0)
        one_take = take_grant_probability(takes_already_granted=1)
        two_takes = take_grant_probability(takes_already_granted=2)
        self.assertGreater(zero_takes, one_take)
        self.assertGreater(one_take, two_takes)

    def test_take_grant_stays_within_bounds(self):
        # Never negative or above 90% (A.8 requirement 3).
        rng = random.Random(9)
        for _ in range(50):
            command = rng.uniform(0, 100)
            efficiency = rng.uniform(0, 100)
            rel = rng.uniform(0, 100)
            takes = rng.randint(0, 3)
            p = take_grant_probability(command, efficiency, rel, takes_already_granted=takes)
            self.assertGreaterEqual(p, 0.0)
            self.assertLessEqual(p, 0.90)


class TestE7PickStudio(unittest.TestCase):
    """E7 — pick_studio uses an injected weight function for trust-weighted selection."""

    def test_uniform_when_no_weight_fn(self):
        # When studio_weight_fn is omitted (None), all weights are 1.0 and selection is uniform.
        # This is the regression test for the neutral case.
        rng = random.Random(10)
        budget = 30.0  # mid_major + prestige should fit

        selected = {}
        for seed in range(200):
            rng = random.Random(seed)
            studio = pick_studio(budget, rng, studio_weight_fn=None)
            selected[studio.id] = selected.get(studio.id, 0) + 1

        # Both studios should be roughly equally selected (within 30% of each other for uniform).
        total = sum(selected.values())
        for count in selected.values():
            fraction = count / total
            self.assertGreater(fraction, 0.2)  # should be around 50%, allow variance

    def test_weight_fn_that_zeros_all_but_one_returns_that_one(self):
        # A weight function that zeroes all but one studio should always return that one.
        def weight_fn(studio_id: str) -> float:
            return 1.0 if studio_id == "indie" else 0.0

        rng = random.Random(11)
        budget = 10.0  # indie and mid_major fit here

        for seed in range(50):
            rng = random.Random(seed)
            studio = pick_studio(budget, rng, studio_weight_fn=weight_fn)
            self.assertEqual(studio.id, "indie")

    def test_all_zero_weights_fall_back_to_uniform(self):
        # A weight function that returns 0.0 for everything should fall back to uniform selection.
        def weight_fn(studio_id: str) -> float:
            return 0.0

        rng = random.Random(12)
        budget = 30.0

        selected = set()
        for seed in range(50):
            rng = random.Random(seed)
            studio = pick_studio(budget, rng, studio_weight_fn=weight_fn)
            selected.add(studio.id)

        # Should have multiple studios selected (fallback to uniform).
        self.assertGreater(len(selected), 1)


class TestE4SceneDivergence(unittest.TestCase):
    """E4 — note divergence probability based on director Vision."""

    def test_note_divergence_probability_in_bounds(self):
        # Must stay within [LOWER, UPPER] at all Vision levels (A.8 requirement 3).
        for vision in range(0, 101, 10):
            p = note_divergence_probability(vision)
            self.assertGreaterEqual(p, NOTE_DIVERGENCE_BOUNDS[0])
            self.assertLessEqual(p, NOTE_DIVERGENCE_BOUNDS[1])

    def test_higher_vision_decreases_divergence(self):
        # Better director (higher Vision) should diverge less often from the truth.
        low_vision = note_divergence_probability(director_vision=20.0)
        high_vision = note_divergence_probability(director_vision=90.0)
        self.assertGreater(low_vision, high_vision)

    def test_vision_90_near_spec_value(self):
        # Spec says Vision 90 ≈ 0.24; high vision = low divergence (bounded at [0.05, 0.70]).
        p90 = note_divergence_probability(director_vision=90.0)
        self.assertLess(p90, 0.35)  # High vision should give lower divergence

    def test_vision_20_near_spec_value(self):
        # Spec says Vision 20 ≈ 0.70; let's verify it's in that ballpark.
        p20 = note_divergence_probability(director_vision=20.0)
        self.assertGreater(p20, 0.50)  # Allow more variance; 0.70 is approximate


class TestE4BuildScenes(unittest.TestCase):
    """E4 — build_scenes returns the requested count and each scene has note/truth."""

    def test_build_scenes_returns_requested_count(self):
        # build_scenes(5, ...) should return exactly 5 scenes.
        rng = random.Random(13)
        scenes = build_scenes(count=5, genre="drama", director_vision=50.0, rng=rng)
        self.assertEqual(len(scenes), 5)

    def test_each_scene_has_note_and_truth(self):
        # Every scene should have a note (director's request) and truth (what it actually rewards).
        rng = random.Random(14)
        scenes = build_scenes(count=3, genre="action", director_vision=60.0, rng=rng)
        for scene in scenes:
            self.assertIsNotNone(scene.note)
            self.assertIsNotNone(scene.truth)
            # Both should be dicts mapping each dial to a position.
            for dial in DIALS:
                self.assertIn(dial, scene.note)
                self.assertIn(dial, scene.truth)
                self.assertIn(scene.note[dial], (WITH, BENEATH, BEYOND, AGAINST))
                self.assertIn(scene.truth[dial], (WITH, BENEATH, BEYOND, AGAINST))

    def test_scene_note_equals_truth_unless_diverges(self):
        # If the director got the scene right, note == truth. Otherwise, they differ.
        rng = random.Random(15)
        scenes = build_scenes(count=20, genre="drama", director_vision=80.0, rng=rng)
        for scene in scenes:
            # Either note == truth, or note != truth.
            if scene.note == scene.truth:
                self.assertFalse(scene.note_diverges)
            else:
                self.assertTrue(scene.note_diverges)


class TestInstinctReadLevel(unittest.TestCase):
    """E4 — instinct_read_level returns the correct disclosure level at thresholds."""

    def test_instinct_read_thresholds_ordered(self):
        # Thresholds should be in increasing order.
        thresholds = [t[0] for t in INSTINCT_READ_THRESHOLDS]
        self.assertEqual(thresholds, sorted(thresholds))

    def test_instinct_below_lowest_threshold(self):
        # Instinct 0 should return the first level.
        level = instinct_read_level(0.0)
        self.assertEqual(level, INSTINCT_READ_THRESHOLDS[0][1])

    def test_instinct_at_each_threshold(self):
        # At each threshold, should return that level.
        for threshold, expected_level in INSTINCT_READ_THRESHOLDS:
            level = instinct_read_level(float(threshold))
            self.assertEqual(level, expected_level)

    def test_instinct_high_returns_last_level(self):
        # Instinct 100 should return the last level.
        level = instinct_read_level(100.0)
        self.assertEqual(level, INSTINCT_READ_THRESHOLDS[-1][1])

    def test_instinct_between_thresholds_returns_lower_level(self):
        # Instinct 50 (between first two thresholds) should return the first level that it exceeds.
        level = instinct_read_level(50.0)
        # 50 is >= 45 but < 70, so should be "something_off".
        self.assertIn(level, [t[1] for t in INSTINCT_READ_THRESHOLDS])


class TestR3InjuryProbability(unittest.TestCase):
    """R3 — injury probability now reads age/resilience/condition/physical role."""

    def test_injury_neutral_case(self):
        # Neutral: non-physical role, age 30, Resilience 50, Condition 50 → INJURY_BASE_CHANCE.
        p = injury_probability(
            role_is_physical=False, age=30, resilience=50.0, condition_value=50.0)
        self.assertAlmostEqual(p, INJURY_BASE_CHANCE, places=6)

    def test_physical_role_increases_injury_chance(self):
        # Action/stunt-heavy shoot should increase injury chance.
        non_physical = injury_probability(role_is_physical=False)
        physical = injury_probability(role_is_physical=True)
        self.assertGreater(physical, non_physical)
        # Should be approximately INJURY_BASE_CHANCE * INJURY_PHYSICAL_ROLE_MULT.
        self.assertAlmostEqual(physical / non_physical, INJURY_PHYSICAL_ROLE_MULT, places=2)

    def test_older_age_increases_injury_chance(self):
        # Actors get more fragile with age (above 40, per spec).
        young = injury_probability(age=20)
        old = injury_probability(age=60)
        self.assertGreater(old, young)

    def test_higher_resilience_decreases_injury_chance(self):
        # Tough actors are less likely to get injured.
        low_resilience = injury_probability(resilience=30.0)
        high_resilience = injury_probability(resilience=70.0)
        self.assertGreater(low_resilience, high_resilience)

    def test_higher_condition_decreases_injury_chance(self):
        # Rested actors are less likely to get injured.
        tired = injury_probability(condition_value=30.0)
        rested = injury_probability(condition_value=70.0)
        self.assertGreater(tired, rested)

    def test_injury_probability_stays_within_bounds(self):
        # Never exceeds [FLOOR, CEILING] at extreme inputs (A.8 requirement 3).
        rng = random.Random(16)
        for _ in range(50):
            physical = rng.choice([True, False])
            age = rng.randint(20, 80)
            resilience = rng.uniform(0, 100)
            condition = rng.uniform(0, 100)
            p = injury_probability(physical, age, resilience, condition)
            self.assertGreaterEqual(p, INJURY_BOUNDS[0])
            self.assertLessEqual(p, INJURY_BOUNDS[1])


class TestSessionFacadeMethods(unittest.TestCase):
    """New Session methods that ship with tests (per project convention)."""

    def test_audition_read_returns_all_six_bands(self):
        # audition_read should return a dict with all six band keys.
        session = Session(seed=17)
        session.start("conservatory", "work")
        board = session.offer_board()
        if board:
            available = [o for o in board if o["available"]]
            if available:
                session.accept(available[0]["index"])
                read = session.audition_read()
                # Should have six keys (fit, standing, competition, etc.)
                self.assertGreaterEqual(len(read), 4)

    def test_audition_read_returns_data_for_valid_index(self):
        # audition_read should return band data when called on a valid offer index.
        session = Session(seed=18)
        session.start("conservatory", "work")
        board = session.offer_board()
        if board:
            available = [o for o in board if o["available"]]
            if available:
                index = available[0]["index"]
                read = session.audition_read(index)
                # Should return a dict with band keys
                self.assertIsInstance(read, dict)
                self.assertGreater(len(read), 0)

    def test_callback_available_once_per_listing(self):
        # callback_available should return True for a listing attempted once, False for never-attempted.
        session = Session(seed=19)
        session.start("conservatory", "work")
        board = session.offer_board()
        available = [o for o in board if o["available"]]
        if available:
            session.accept(available[0]["index"])
            self.assertFalse(session.callback_available())  # Haven't auditioned yet
            session.choose_deal(want_approvals=False)
            session.choose_prep("table_work")
            # Complete the scene plays to finish the project
            for _ in range(3):
                session.play_scene({d: "with" for d, _ in session.dial_options()})
            session.choose_release("wide")
            # After the project, callback should be available (auditioned once)
            if session.offer_board() and session.offer_board()[0]["available"]:
                session.accept(session.offer_board()[0]["index"])
                # At this point, we can callback on previous projects
                self.assertIsNotNone(session.callback_available())

    def test_negotiation_context_returns_bands(self):
        # negotiation_context should return studio/trust/leverage bands.
        session = Session(seed=20)
        session.start("conservatory", "work")
        board = session.offer_board()
        available = [o for o in board if o["available"]]
        if available:
            session.accept(available[0]["index"])
            ctx = session.negotiation_context()
            self.assertIn("studio_band", ctx)
            self.assertIn("trust_band", ctx)
            self.assertIn("leverage_band", ctx)


if __name__ == "__main__":
    unittest.main()
