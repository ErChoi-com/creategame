"""A scene played with dials left out — which `play_scene()` has always accepted.

`Session.play_scene()` takes a dict and stores it without complaint, and `scene_cost_preview()`
already prices a missing dial as "whatever was asked for" (`choices.get(d, note[d])`). But
`resolve_scene_positions()` indexed `choices[d]` directly, so a partial scene did not fail at the
call that was incomplete — it failed with a bare KeyError at `choose_release()`, a whole shoot
later, on a line that mentions neither scenes nor dials.

The web client never hit it because it merges over the note before committing. Every other caller
was one omission away.
"""
from __future__ import annotations

import unittest

from callback.engine.actor.positions import (
    AGAINST,
    BEYOND,
    DIALS,
    WITH,
    resolve_scene_positions,
)

BUDGET = 5.0


class APartialSceneDefaults(unittest.TestCase):
    def test_an_empty_scene_reads_exactly_as_playing_it_as_asked(self):
        asked = {d: WITH for d in DIALS}
        self.assertEqual(
            resolve_scene_positions({}, "drama", BUDGET),
            resolve_scene_positions(asked, "drama", BUDGET),
        )

    def test_an_empty_scene_against_a_real_note_reads_as_taking_that_note(self):
        note = {d: WITH for d in DIALS}
        note[DIALS[0]] = BEYOND
        self.assertEqual(
            resolve_scene_positions({}, "drama", BUDGET, note),
            resolve_scene_positions(dict(note), "drama", BUDGET, note),
        )

    def test_a_partial_scene_costs_only_the_dials_actually_moved(self):
        note = {d: WITH for d in DIALS}
        moved = resolve_scene_positions({DIALS[1]: AGAINST}, "drama", BUDGET, note)
        both = resolve_scene_positions(
            {DIALS[1]: AGAINST, DIALS[2]: AGAINST}, "drama", BUDGET, note
        )
        self.assertGreater(moved.cost, 0)
        self.assertGreater(both.cost, moved.cost)

    def test_every_subset_of_dials_resolves_without_raising(self):
        note = {d: WITH for d in DIALS}
        for i in range(1 << len(DIALS)):
            choices = {d: BEYOND for j, d in enumerate(DIALS) if i >> j & 1}
            resolve_scene_positions(choices, "drama", BUDGET, note)

    def test_an_unknown_dial_in_the_dict_is_ignored_rather_than_fatal(self):
        # Defensive: a caller passing a stale key should not take the shoot down with it.
        resolve_scene_positions({"not_a_dial": BEYOND}, "drama", BUDGET)


class ItSurvivesAWholeProject(unittest.TestCase):
    def test_a_project_shot_entirely_with_empty_scenes_still_resolves(self):
        # This is the path that used to raise, and it raised at choose_release() rather than here.
        from callback.engine.simulation.session import Session

        s = Session(seed=11)
        s.start("conservatory", "work", {"craft": 88, "instinct": 88, "presence": 88, "resilience": 88})
        landed = None
        for _ in range(4):
            for o in s.offer_board():
                if o["available"] or (o["can_audition"] and s.audition(o["index"])):
                    landed = o["index"]
                    break
            if landed is not None:
                break
        self.assertIsNotNone(landed, "fixture could not land a role")
        s.accept(landed)
        s.choose_prep("table_work")
        while True:
            st = s.project_status()
            if st is None or st["scenes_played"] >= st["scenes_total"]:
                break
            s.play_scene({})
        summary = s.choose_release("wide")
        self.assertIn("critic_band", summary)


if __name__ == "__main__":
    unittest.main()
