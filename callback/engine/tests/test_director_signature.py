"""design/part-07-the-director.md §7.8 — Signature, the auteur's Legibility problem. "Same engine
as the actor's Persona (§4.2), different vectors" — director/signature.py is that reuse, run over
three vectors (Visual/Tonal/Thematic) with the stakes inverted (critics reward high Legibility,
studios narrow around it, festivals open up for it).
"""
from __future__ import annotations

import unittest

from callback.engine.director.signature import (
    DirectorSignature,
    FESTIVAL_ACCESS_LEGIBILITY_COEF,
    LATE_STYLE_LEGIBILITY_FLOOR,
    LATE_STYLE_YEARS_REQUIRED,
    LEGIBILITY_CRITIC_BONUS_COEF,
    REGISTER_BREAK_THRESHOLD,
    TONAL_REGISTERS,
    THEMATIC_FOCI,
    VISUAL_STYLES,
    director_legibility_critic_bonus,
    festival_access_multiplier,
    is_register_break,
    late_style_unlocked,
    register_break_penalty,
    studio_legibility_multiplier,
)


class TestDirectorSignatureBasics(unittest.TestCase):
    def test_starts_flat_and_illegible(self):
        s = DirectorSignature()
        self.assertEqual(s.legibility(), 0.0)
        self.assertEqual(s.legibility_band(), "low")

    def test_all_vectors_have_their_own_named_options(self):
        s = DirectorSignature()
        self.assertEqual(set(s.visual_affinity), set(VISUAL_STYLES))
        self.assertEqual(set(s.tonal_affinity), set(TONAL_REGISTERS))
        self.assertEqual(set(s.thematic_affinity), set(THEMATIC_FOCI))

    def test_update_raises_the_chosen_lane_and_bleeds_everything_else(self):
        s = DirectorSignature()
        updated = s.update("naturalist", "bleak", "family", audience_score=70.0)
        self.assertGreater(updated.visual_affinity["naturalist"], s.visual_affinity["naturalist"])
        self.assertLess(updated.visual_affinity["expressionist"], s.visual_affinity["expressionist"])
        self.assertGreater(updated.tonal_affinity["bleak"], s.tonal_affinity["bleak"])
        self.assertGreater(updated.thematic_affinity["family"], s.thematic_affinity["family"])

    def test_repeated_same_register_raises_legibility(self):
        s = DirectorSignature()
        for _ in range(10):
            s = s.update("naturalist", "bleak", "family", audience_score=65.0)
        self.assertGreater(s.legibility(), 40.0)
        self.assertEqual(s.top_visual(), "naturalist")
        self.assertEqual(s.top_tonal(), "bleak")
        self.assertEqual(s.top_thematic(), "family")

    def test_reset_toward_middle_pulls_concentration_down(self):
        s = DirectorSignature()
        for _ in range(10):
            s = s.update("naturalist", "bleak", "family", audience_score=65.0)
        before = s.legibility()
        after = s.reset_toward_middle().legibility()
        self.assertLess(after, before)
        self.assertGreater(after, 0.0)  # a real loosening, not erased entirely


class TestRegisterBreakPenalty(unittest.TestCase):
    """The core bug caught in review: a brand-new, perfectly flat Signature must never read its
    own default top pick (or an unset None field) as a register break."""

    def test_a_fresh_signatures_own_top_pick_is_never_a_break(self):
        s = DirectorSignature()
        self.assertEqual(register_break_penalty(s, s.top_visual(), s.top_tonal(), s.top_thematic()), 0.0)
        self.assertFalse(is_register_break(s, s.top_visual(), s.top_tonal(), s.top_thematic()))

    def test_an_established_signatures_own_top_pick_is_never_a_break(self):
        s = DirectorSignature()
        for _ in range(15):
            s = s.update("kinetic", "operatic", "violence", audience_score=70.0)
        self.assertEqual(register_break_penalty(s, "kinetic", "operatic", "violence"), 0.0)

    def test_none_fields_read_as_no_real_choice_made_not_a_break(self):
        s = DirectorSignature()
        for _ in range(15):
            s = s.update("kinetic", "operatic", "violence", audience_score=70.0)
        self.assertEqual(register_break_penalty(s, None, None, None), 0.0)
        self.assertFalse(is_register_break(s, None, None, None))

    def test_a_genuine_departure_from_an_established_lane_is_a_real_break(self):
        s = DirectorSignature()
        for _ in range(15):
            s = s.update("kinetic", "operatic", "violence", audience_score=70.0)
        self.assertGreater(register_break_penalty(s, "static", "bleak", "faith"), 0.0)
        self.assertTrue(is_register_break(s, "static", "bleak", "faith"))

    def test_partial_departure_in_just_one_vector_is_smaller_than_all_three(self):
        s = DirectorSignature()
        for _ in range(15):
            s = s.update("kinetic", "operatic", "violence", audience_score=70.0)
        one_vector = register_break_penalty(s, "static", "operatic", "violence")
        all_three = register_break_penalty(s, "static", "bleak", "faith")
        self.assertGreater(one_vector, 0.0)
        self.assertLess(one_vector, all_three)

    def test_threshold_is_a_real_bar_not_zero(self):
        self.assertGreater(REGISTER_BREAK_THRESHOLD, 0.0)


class TestLegibilityCriticBonus(unittest.TestCase):
    def test_zero_legibility_is_no_bonus(self):
        self.assertEqual(director_legibility_critic_bonus(0.0), 0.0)

    def test_scales_linearly_with_legibility(self):
        self.assertAlmostEqual(director_legibility_critic_bonus(100.0), LEGIBILITY_CRITIC_BONUS_COEF * 100.0, places=6)

    def test_unconditional_no_staleness_style_gate(self):
        # Unlike actor.persona.staleness_penalty, this never requires a "consecutive lane" streak —
        # it's a pure, direct read of Legibility itself.
        self.assertGreater(director_legibility_critic_bonus(50.0), 0.0)


class TestStudioLegibilityMultiplier(unittest.TestCase):
    def test_zero_legibility_is_always_neutral_regardless_of_studio_lean(self):
        self.assertEqual(studio_legibility_multiplier(0.55, 0.0), 1.0)
        self.assertEqual(studio_legibility_multiplier(-0.20, 0.0), 1.0)

    def test_a_prestige_leaning_studio_rewards_high_legibility(self):
        self.assertGreater(studio_legibility_multiplier(0.55, 100.0), 1.0)

    def test_a_blockbuster_leaning_studio_narrows_hard_at_high_legibility(self):
        self.assertLess(studio_legibility_multiplier(-0.20, 100.0), 1.0)

    def test_narrows_harder_than_it_ever_helps_a_symmetric_actor_read_would(self):
        # §7.8's own "narrows much harder" — the multiplier never goes negative or to zero even at
        # the most extreme, hostile lean.
        self.assertGreater(studio_legibility_multiplier(-0.90, 100.0), 0.0)

    def test_a_neutral_studio_stays_near_one_at_any_legibility(self):
        self.assertAlmostEqual(studio_legibility_multiplier(0.0, 100.0), 1.0, places=6)


class TestFestivalAccessMultiplier(unittest.TestCase):
    def test_zero_legibility_no_boost(self):
        self.assertEqual(festival_access_multiplier(0.0), 1.0)

    def test_high_legibility_opens_access(self):
        self.assertGreater(festival_access_multiplier(100.0), 1.0)
        self.assertAlmostEqual(festival_access_multiplier(100.0), 1.0 + FESTIVAL_ACCESS_LEGIBILITY_COEF * 100.0, places=6)


class TestLateStyle(unittest.TestCase):
    def test_never_unlocked_with_no_established_year(self):
        self.assertFalse(late_style_unlocked(None, current_legibility=90.0, current_year=100))

    def test_never_unlocked_below_the_legibility_floor_even_after_enough_years(self):
        self.assertFalse(late_style_unlocked(0, current_legibility=LATE_STYLE_LEGIBILITY_FLOOR - 1, current_year=100))

    def test_not_yet_unlocked_before_the_full_duration_passes(self):
        self.assertFalse(late_style_unlocked(0, current_legibility=90.0, current_year=LATE_STYLE_YEARS_REQUIRED - 1))

    def test_unlocked_once_both_conditions_hold(self):
        self.assertTrue(late_style_unlocked(0, current_legibility=90.0, current_year=LATE_STYLE_YEARS_REQUIRED))

    def test_a_cooled_off_director_loses_live_eligibility_even_after_enough_years(self):
        # The 25-year clock passed, but Legibility itself has since fallen back under the floor —
        # late_style_unlocked's own "still above 70 NOW" reading fails even though years cleared.
        self.assertFalse(late_style_unlocked(0, current_legibility=50.0, current_year=LATE_STYLE_YEARS_REQUIRED + 5))


if __name__ == "__main__":
    unittest.main()
