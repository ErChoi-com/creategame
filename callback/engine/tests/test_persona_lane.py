"""design/part-04-the-actor.md §4.2 — staleness is for *repetition*, not for working steadily.

Guards the bug a 54-film playthrough exposed: `consecutive_same_lane` reached 35 for an actor
whose Legibility never left the 'mid' band, because update() incremented on any billing >= 0.55
without ever comparing the lane. Varied careers were paying the full -12 staleness penalty.
"""
from __future__ import annotations

import unittest

from callback.engine.actor.persona import STALENESS_CAP, Persona


class TestConsecutiveSameLane(unittest.TestCase):
    def test_repeating_the_same_lane_accumulates(self):
        p = Persona()
        for _ in range(5):
            p = p.update("war", "villain", "lead", 60.0)
        self.assertEqual(p.consecutive_same_lane, 5)

    def test_switching_both_axes_restarts_the_run(self):
        p = Persona()
        for _ in range(5):
            p = p.update("war", "villain", "lead", 60.0)
        p = p.update("comedy", "comic_relief", "lead", 60.0)
        self.assertEqual(p.consecutive_same_lane, 1)
        self.assertEqual(p.staleness_penalty(), 0.0)

    def test_same_archetype_across_genres_still_counts_as_a_lane(self):
        # "He's doing that bit again" — the archetype carries the repetition on its own.
        p = Persona()
        for genre in ("war", "comedy", "drama", "crime"):
            p = p.update(genre, "comic_relief", "lead", 60.0)
        self.assertEqual(p.consecutive_same_lane, 4)

    def test_same_genre_across_archetypes_still_counts_as_a_lane(self):
        p = Persona()
        for arch in ("villain", "mentor", "everyman", "narrator"):
            p = p.update("horror", arch, "lead", 60.0)
        self.assertEqual(p.consecutive_same_lane, 4)

    def test_a_bit_part_still_breaks_the_run(self):
        p = Persona()
        for _ in range(4):
            p = p.update("war", "villain", "lead", 60.0)
        p = p.update("war", "villain", "bit", 60.0)
        self.assertEqual(p.consecutive_same_lane, 0)

    def test_a_varied_career_never_reaches_the_staleness_cap(self):
        # The playthrough's actual shape: many credits, alternating lanes, penalized as if it were
        # one part played over and over.
        p = Persona()
        lanes = [("war", "villain"), ("comedy", "ingenue"), ("horror", "everyman"), ("scifi", "mentor")]
        for i in range(40):
            genre, arch = lanes[i % len(lanes)]
            p = p.update(genre, arch, "lead", 60.0)
        self.assertEqual(p.consecutive_same_lane, 1)
        self.assertLess(p.staleness_penalty(), STALENESS_CAP)

    def test_a_genuinely_repetitive_career_still_hits_the_cap(self):
        p = Persona()
        for _ in range(40):
            p = p.update("war", "villain", "lead", 60.0)
        self.assertEqual(p.staleness_penalty(), STALENESS_CAP)


if __name__ == "__main__":
    unittest.main()
