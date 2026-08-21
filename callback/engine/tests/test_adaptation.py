"""genre/adaptation.py + simulation/_adaptations.py — a film adapted from an existing property
carries a built-in audience bonus and a critical-fidelity risk, and only rolls onto original
(non-franchise) roles.
"""
from __future__ import annotations

import random
import unittest

from callback.engine.actor.offers import Role
from callback.engine.genre.adaptation import (
    ANIMATED_ORIGINAL, LIVE_ACTION_ORIGINAL, adaptation_audience_bonus, adaptation_critic_risk,
)
from callback.engine.simulation._adaptations import maybe_attach_adaptation


def _role(**overrides) -> Role:
    base = dict(
        project_id="p_000001", genre="action", archetype="everyman", billing="supporting",
        char_age=35, type_strictness=0.5, difficulty=50.0, budget_for_role=10.0, gatekeeper="studio_tentpole",
    )
    base.update(overrides)
    return Role(**base)


class TestAdaptationBonusAndRisk(unittest.TestCase):
    def test_no_source_material_means_no_bonus_or_risk(self):
        self.assertEqual(adaptation_audience_bonus(None), 0.0)
        self.assertEqual(adaptation_critic_risk(None), 0.0)

    def test_an_adaptation_gets_a_real_audience_bonus_and_a_real_critic_risk(self):
        self.assertGreater(adaptation_audience_bonus("novel"), 0.0)
        self.assertLess(adaptation_critic_risk("novel"), 0.0)

    def test_popularity_scales_both_the_bonus_and_the_risk(self):
        obscure_bonus = adaptation_audience_bonus("novel", "obscure")
        beloved_bonus = adaptation_audience_bonus("novel", "beloved")
        self.assertLess(obscure_bonus, beloved_bonus)
        obscure_risk = adaptation_critic_risk("novel", "obscure")
        beloved_risk = adaptation_critic_risk("novel", "beloved")
        self.assertGreater(obscure_risk, beloved_risk)  # risk is negative — beloved is more negative

    def test_unknown_popularity_falls_back_to_the_original_flat_value(self):
        self.assertEqual(adaptation_audience_bonus("novel", None), adaptation_audience_bonus("novel"))
        self.assertEqual(adaptation_critic_risk("novel", None), adaptation_critic_risk("novel"))


class TestCrossMediumAdaptation(unittest.TestCase):
    """v31 — a live-action remake of a cartoon and an animated expansion of a live-action property
    are real, asymmetric Hollywood patterns, not a symmetric reskin of the same numbers twice."""

    def test_animated_original_is_bigger_bonus_and_bigger_risk_than_an_ordinary_source(self):
        self.assertGreater(adaptation_audience_bonus(ANIMATED_ORIGINAL, "known"), adaptation_audience_bonus("novel", "known"))
        self.assertLess(adaptation_critic_risk(ANIMATED_ORIGINAL, "known"), adaptation_critic_risk("novel", "known"))

    def test_live_action_original_is_smaller_bonus_and_smaller_risk_than_an_ordinary_source(self):
        self.assertLess(adaptation_audience_bonus(LIVE_ACTION_ORIGINAL, "known"), adaptation_audience_bonus("novel", "known"))
        self.assertGreater(adaptation_critic_risk(LIVE_ACTION_ORIGINAL, "known"), adaptation_critic_risk("novel", "known"))

    def test_animated_original_beats_live_action_original_on_both_axes(self):
        """The whole point of the asymmetry: a live-action remake of a cartoon swings harder in
        both directions (bigger nostalgia payoff, bigger fidelity risk) than an animated expansion
        of a live-action property does."""
        self.assertGreater(
            adaptation_audience_bonus(ANIMATED_ORIGINAL, "known"), adaptation_audience_bonus(LIVE_ACTION_ORIGINAL, "known"),
        )
        self.assertLess(
            adaptation_critic_risk(ANIMATED_ORIGINAL, "known"), adaptation_critic_risk(LIVE_ACTION_ORIGINAL, "known"),
        )

    def test_an_animated_role_only_ever_rolls_live_action_original_never_animated_original(self):
        rng = random.Random(5)
        seen_cross_medium = False
        for _ in range(500):
            role = maybe_attach_adaptation(_role(is_animation=True), rng)
            if role.source_material in (ANIMATED_ORIGINAL, LIVE_ACTION_ORIGINAL):
                self.assertEqual(role.source_material, LIVE_ACTION_ORIGINAL)
                seen_cross_medium = True
        self.assertTrue(seen_cross_medium)

    def test_a_live_action_role_only_ever_rolls_animated_original_never_live_action_original(self):
        rng = random.Random(6)
        seen_cross_medium = False
        for _ in range(500):
            role = maybe_attach_adaptation(_role(is_animation=False), rng)
            if role.source_material in (ANIMATED_ORIGINAL, LIVE_ACTION_ORIGINAL):
                self.assertEqual(role.source_material, ANIMATED_ORIGINAL)
                seen_cross_medium = True
        self.assertTrue(seen_cross_medium)


class TestMaybeAttachAdaptation(unittest.TestCase):
    def test_can_attach_to_an_original_role(self):
        rng = random.Random(1)
        attached_any = False
        for _ in range(200):
            role = maybe_attach_adaptation(_role(), rng)
            if role.source_material is not None:
                attached_any = True
        self.assertTrue(attached_any)

    def test_never_attaches_to_a_franchise_role(self):
        rng = random.Random(2)
        for _ in range(200):
            role = maybe_attach_adaptation(_role(franchise_id="fr_001", installment_number=2), rng)
            self.assertIsNone(role.source_material)

    def test_never_double_attaches(self):
        rng = random.Random(3)
        already = _role(source_material="comic")
        role = maybe_attach_adaptation(already, rng)
        self.assertEqual(role.source_material, "comic")

    def test_attaching_always_sets_a_real_popularity_tier(self):
        from callback.engine.genre.adaptation import SOURCE_POPULARITY_TIERS
        rng = random.Random(4)
        for _ in range(200):
            role = maybe_attach_adaptation(_role(), rng)
            if role.source_material is not None:
                self.assertIn(role.source_material_popularity, SOURCE_POPULARITY_TIERS)


if __name__ == "__main__":
    unittest.main()
