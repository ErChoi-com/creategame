"""The world's own line about itself — and the day-one lie it used to tell.

`trades()` opens every run with a line about what the town wants. `busting_genres()` read
`heat.get(g, 0.0) <= BUST_THRESHOLD`, and `genre_heat` starts EMPTY and only accumulates when a
film in that genre actually resolves — so on a brand-new run every genre was "busting" and the
digest told a twenty-two-year-old with no credits that "Drama scripts are dead on arrival this
year". Absence is not coldness.

The rest of the module already agreed: booming_genres() iterates heat.items() and never fires on a
genre it knows nothing about, and genre_demand() reads an absent genre as the neutral 50.0
baseline. This is the third place, brought in line.
"""
from __future__ import annotations

import unittest

from callback.engine.actor.persona import GENRES
from callback.engine.simulation.session import Session
from callback.engine.world.genre_cycle import BUST_THRESHOLD, booming_genres, busting_genres


class AbsenceIsNotColdness(unittest.TestCase):
    def test_an_empty_market_busts_nothing(self):
        self.assertEqual(busting_genres({}, GENRES), [])

    def test_a_genre_with_real_low_heat_still_busts(self):
        self.assertEqual(busting_genres({"drama": BUST_THRESHOLD - 1}, GENRES), ["drama"])

    def test_a_genre_with_real_heat_does_not(self):
        self.assertEqual(busting_genres({"drama": 40.0}, GENRES), [])

    def test_only_genres_the_market_has_an_opinion_on_are_considered(self):
        # horror has history and is cold; everything else is simply unknown.
        self.assertEqual(busting_genres({"horror": 0.0}, GENRES), ["horror"])

    def test_booming_and_busting_agree_about_absence(self):
        # The asymmetry that produced the bug: booming ignored absent genres, busting counted them.
        for heat in ({}, {"drama": 30.0}):
            for g in busting_genres(heat, GENRES):
                self.assertIn(g, heat)
            for g in booming_genres(heat):
                self.assertIn(g, heat)

    def test_a_brand_new_run_does_not_declare_anything_dead(self):
        s = Session(seed=11)
        s.start("conservatory", "work")
        for line in s.trades():
            self.assertNotIn("dead on arrival", line)


class GenreDemandStatus(unittest.TestCase):
    """The read the pitch needed: what the town wants, per genre, before you choose one."""

    def test_reports_every_genre(self):
        s = Session(seed=11)
        s.start("conservatory", "work")
        rows = s.genre_demand_status()
        self.assertEqual({r["genre"] for r in rows}, set(GENRES))

    def test_is_banded_never_numeric(self):
        # 00 pillar 2 — the game states reads, not internals.
        s = Session(seed=11)
        s.start("conservatory", "work")
        for r in s.genre_demand_status():
            self.assertIsInstance(r["demand_band"], str)
            self.assertNotIn("demand", {k for k in r if k != "demand_band"})

    def test_an_untouched_market_reads_neutral_rather_than_cold(self):
        # The same rule as busting_genres: nothing has happened yet, so nothing is cold yet.
        s = Session(seed=11)
        s.start("conservatory", "work")
        self.assertTrue(all(r["demand_band"] == "steady" for r in s.genre_demand_status()))

    def test_crosses_the_boundary_as_plain_data(self):
        s = Session(seed=11)
        s.start("conservatory", "work")
        for r in s.genre_demand_status():
            for v in r.values():
                self.assertIsInstance(v, (str, int, float, bool))


if __name__ == "__main__":
    unittest.main()
