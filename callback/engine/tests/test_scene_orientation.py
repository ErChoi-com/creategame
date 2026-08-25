"""§A.4 (E6) — per-scene orientation, which was stored and never read.

E6 moved orientation from a single project-level stance to a per-scene one, and
`Session.choose_scene_orientation()` has recorded those choices since. Nothing consulted them:
only the project-level `_orientation_effect` reached `career.resolve_shoot()`, so a caller playing
scene by scene — the interface E6 exists to provide — got no effect whatsoever.

`_resolved_orientation_effect()` closes that. These tests pin the two properties that make the fix
safe: it is balance-NEUTRAL at the extremes (every scene generous is exactly project-level
generous, because positions.generosity() was tuned as one application and summing would have
tripled a constant under cover of a UI change), and it leaves a caller that never plays scene by
scene completely unchanged.
"""
from __future__ import annotations

import unittest

from callback.engine.actor.positions import generosity, upstaging
from callback.engine.simulation.session import Session

ATTRS = {"craft": 88, "instinct": 88, "presence": 88, "resilience": 88}


def _in_project(seed: int = 11) -> Session:
    s = Session(seed=seed)
    s.start("conservatory", "work", ATTRS)
    for _ in range(4):
        for o in s.offer_board():
            if o["available"] or (o["can_audition"] and s.audition(o["index"])):
                s.accept(o["index"])
                return s
    raise AssertionError("fixture could not land a role")


class PerSceneOrientationNamesAPartner(unittest.TestCase):
    """Generosity's `you_favour` is credited to a NAMED co-star — simulation.full_career gates the
    credit on `costar_id is not None`, which reads orientation_npc_id. Before
    choose_scene_orientation() took an npc_id, the per-scene interface could set a generous stance
    and silently drop the favour it was supposed to buy."""

    def test_no_partner_named_falls_back_to_the_project_level_choice(self):
        s = _in_project()
        s.choose_orientation("n_002", "generous")
        s.choose_scene_orientation(0, "generous")
        self.assertEqual(s._resolved_orientation_npc_id(), "n_002")

    def test_a_named_partner_is_what_the_project_centres_on(self):
        s = _in_project()
        s.choose_scene_orientation(0, "generous", "n_004")
        self.assertEqual(s._resolved_orientation_npc_id(), "n_004")

    def test_the_partner_played_toward_most_often_wins(self):
        # A film credits ONE co-star, so scenes naming different people have to resolve to whoever
        # the project actually centred on.
        s = _in_project()
        s.choose_scene_orientation(0, "generous", "n_004")
        s.choose_scene_orientation(1, "generous", "n_002")
        s.choose_scene_orientation(2, "generous", "n_002")
        self.assertEqual(s._resolved_orientation_npc_id(), "n_002")

    def test_a_neutral_scene_does_not_get_a_vote(self):
        # Playing straight toward someone is not centring the film on them.
        s = _in_project()
        s.choose_scene_orientation(0, "neutral", "n_004")
        s.choose_scene_orientation(1, "generous", "n_002")
        self.assertEqual(s._resolved_orientation_npc_id(), "n_002")

    def test_nobody_named_anywhere_is_None(self):
        s = _in_project()
        s.choose_scene_orientation(0, "generous")
        self.assertIsNone(s._resolved_orientation_npc_id())


class PerSceneOrientationResolves(unittest.TestCase):
    def test_nothing_chosen_is_no_effect(self):
        s = _in_project()
        self.assertIsNone(s._resolved_orientation_effect())

    def test_a_caller_that_never_plays_scene_by_scene_is_unchanged(self):
        # The project-level verb still applies, exactly as before E6's interface existed.
        s = _in_project()
        s.choose_orientation(None, "generous")
        self.assertEqual(s._resolved_orientation_effect().you_spotlight, generosity().you_spotlight)

    def test_every_scene_generous_equals_project_level_generous(self):
        # The balance-neutrality property. If this drifts, a UI change has moved a tuned constant.
        s = _in_project()
        for i in range(3):
            s.choose_scene_orientation(i, "generous")
        got, want = s._resolved_orientation_effect(), generosity()
        self.assertAlmostEqual(got.you_spotlight, want.you_spotlight)
        self.assertAlmostEqual(got.film_craft_contribution, want.film_craft_contribution)
        self.assertAlmostEqual(got.you_favour, want.you_favour)

    def test_every_scene_upstaging_equals_project_level_upstaging(self):
        s = _in_project()
        for i in range(3):
            s.choose_scene_orientation(i, "upstage")
        got, want = s._resolved_orientation_effect(), upstaging()
        self.assertAlmostEqual(got.you_spotlight, want.you_spotlight)
        self.assertAlmostEqual(got.affinity_delta, want.affinity_delta)

    def test_one_scene_of_three_lands_proportionally_between(self):
        s = _in_project()
        s.choose_scene_orientation(0, "generous")
        s.choose_scene_orientation(1, "neutral")
        s.choose_scene_orientation(2, "neutral")
        got = s._resolved_orientation_effect()
        self.assertAlmostEqual(got.you_spotlight, generosity().you_spotlight / 3)

    def test_mixed_stances_partly_cancel(self):
        # Giving one scene away and taking another back should net out near neutral, which is the
        # whole reason to make the decision per scene rather than once.
        s = _in_project()
        s.choose_scene_orientation(0, "generous")
        s.choose_scene_orientation(1, "upstage")
        s.choose_scene_orientation(2, "neutral")
        got = s._resolved_orientation_effect()
        expected = (generosity().you_spotlight + upstaging().you_spotlight) / 3
        self.assertAlmostEqual(got.you_spotlight, expected)

    def test_an_unknown_stance_is_rejected(self):
        s = _in_project()
        with self.assertRaises(ValueError):
            s.choose_scene_orientation(0, "sabotage")

    def test_it_survives_a_whole_shoot_and_release(self):
        # The end-to-end path: the effect has to reach resolution without raising.
        s = _in_project()
        s.choose_prep("table_work")
        for i in range(3):
            s.choose_scene_orientation(i, "generous")
            s.play_scene(dict(s.scene_brief(i)["note_keys"]))
        summary = s.choose_release("wide")
        self.assertIn("critic_band", summary)


if __name__ == "__main__":
    unittest.main()
