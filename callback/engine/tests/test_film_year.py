"""When a film came out — the one datum §9.9's long tail needs, and part-10 §Filmography already did.

`ProjectResult` recorded everything about a film except *when*. Directed films have carried a year
since they existed; acted ones never did. Two consequences:

  · part-10 §Filmography asks for a career "presented as a career, not a table… grouped by era",
    and the client's era grouping could only ever apply to the directing half.
  · Nothing could ask how long ago a film was, which every long-tail mechanic in part-09 §9.9
    (residuals, reappraisal, the cult film) is defined in terms of.

This is data plumbing with no balance decision in it, which is why it lands ahead of the mechanics
that will use it.
"""
from __future__ import annotations

import unittest

from callback.engine.simulation.session import Session

ATTRS = {"craft": 88, "instinct": 88, "presence": 88, "resilience": 88}


def _make_films(seed: int, years: int) -> Session:
    s = Session(seed=seed)
    s.start("conservatory", "work", ATTRS)
    for _ in range(years):
        try:
            for o in s.offer_board():
                if o["available"] or (o["can_audition"] and s.audition(o["index"])):
                    s.accept(o["index"])
                    s.choose_prep("table_work")
                    while True:
                        st = s.project_status()
                        if st is None or st["scenes_played"] >= st["scenes_total"]:
                            break
                        s.play_scene({})
                    s.choose_release("wide")
                    break
        except Exception:
            pass
        s.end_year()
    return s


class EveryFilmKnowsWhenItCameOut(unittest.TestCase):
    def test_a_film_records_the_year_it_resolved(self):
        s = _make_films(11, 6)
        self.assertTrue(s.state.filmography, "fixture made no films")
        for r in s.state.filmography:
            self.assertGreater(r.year, 0)

    def test_years_never_run_backwards(self):
        s = _make_films(11, 8)
        years = [r.year for r in s.state.filmography]
        self.assertEqual(years, sorted(years))

    def test_the_year_is_the_age_the_film_resolved_at(self):
        s = Session(seed=11)
        s.start("conservatory", "work", ATTRS)
        for _ in range(4):
            for o in s.offer_board():
                if o["available"] or (o["can_audition"] and s.audition(o["index"])):
                    age_at_release = s.age()
                    s.accept(o["index"])
                    s.choose_prep("table_work")
                    while True:
                        st = s.project_status()
                        if st is None or st["scenes_played"] >= st["scenes_total"]:
                            break
                        s.play_scene({})
                    s.choose_release("wide")
                    self.assertEqual(s.state.filmography[-1].year, age_at_release)
                    return
        self.skipTest("no role landed in four boards")

    def test_it_crosses_the_seam_to_the_client(self):
        # The client's era grouping reads this; without it the acted half of a career cannot group.
        s = _make_films(11, 5)
        rows = s.filmography_status()
        self.assertTrue(rows)
        for row in rows:
            self.assertIn("year", row)
            self.assertIsInstance(row["year"], int)


class TheLandmarkReachesThePlayer(unittest.TestCase):
    """§5.4 / §A.7 (R4) — career.py has computed is_landmark since landmarks existed, and
    choose_release()'s summary dropped it, so the one rare NAMED outcome never reached anyone."""

    def test_the_release_summary_reports_it(self):
        s = Session(seed=11)
        s.start("conservatory", "work", ATTRS)
        for _ in range(4):
            for o in s.offer_board():
                if o["available"] or (o["can_audition"] and s.audition(o["index"])):
                    s.accept(o["index"])
                    s.choose_prep("table_work")
                    while True:
                        st = s.project_status()
                        if st is None or st["scenes_played"] >= st["scenes_total"]:
                            break
                        s.play_scene({})
                    summary = s.choose_release("wide")
                    self.assertIn("is_landmark", summary)
                    self.assertIsInstance(summary["is_landmark"], bool)
                    return
        self.skipTest("no role landed in four boards")


if __name__ == "__main__":
    unittest.main()
