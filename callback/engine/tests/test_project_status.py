"""`Session.project_status()` — where the player is inside the project they're actually working.

web-design/17 §1.6. The web client holds its screen stack in memory, so a browser reload drops it
back at the year hub with a half-shot film still open in the engine. Before this method there was
no way to ask "is there a project in progress, and how far in?": `_role` deliberately outlives its
own project (choose_release() keeps it for the franchise and billing reads that run after
resolution), so it cannot answer the question, and the client could not tell a finished career from
a film waiting on its third scene.

The consequence was worse than a lost position: nothing stopped the client accepting a SECOND role
on top of the first.

These tests pin the lifecycle — None before, a real dict during, None again after — for both the
film and the season path, and for the holdout that loses the part.
"""
from __future__ import annotations

import unittest

from callback.engine.simulation.session import Session


def _land_a_role(session: Session) -> int | None:
    """Get a session into a real project. Direct offers first, then auditions, sweeping the board
    more than once — a lifecycle test must not be hostage to one seed's luck."""
    for _ in range(4):
        board = session.offer_board()
        index = next((o["index"] for o in board if o["available"]), None)
        if index is not None:
            return index
        for offer in board:
            if offer["can_audition"] and session.audition(offer["index"]):
                return offer["index"]
    return None


def _play_a_scene(session: Session) -> None:
    """Play the scene exactly as it was asked for. NOTE the full four dials: play_scene() accepts a
    partial dict, but career.resolve_scene_positions() indexes choices[d] directly and raises at
    choose_release() — so a partial scene is a delayed KeyError, not a defaulted one. Every real
    caller merges over the note first (the web client's resolvedDials does), and so does this."""
    brief = session.scene_brief(len(session._scenes))
    session.play_scene(dict(brief["note_keys"]))


def _session_in_project(seed: int = 11) -> tuple[Session, int]:
    session = Session(seed=seed)
    session.start("conservatory", "work", {"craft": 88, "instinct": 88, "presence": 88, "resilience": 88})
    index = _land_a_role(session)
    assert index is not None, "fixture could not land a role in four boards"
    session.accept(index)
    return session, index


class ProjectStatusLifecycle(unittest.TestCase):
    def test_none_before_any_role_is_accepted(self):
        session = Session(seed=3)
        session.start("conservatory", "work")
        self.assertIsNone(session.project_status())

    def test_none_on_a_session_that_never_started(self):
        # The client asks this on boot, before it knows whether a run exists at all.
        self.assertIsNone(Session(seed=3).project_status())

    def test_reports_the_project_once_a_role_is_accepted(self):
        session, _ = _session_in_project()
        status = session.project_status()
        self.assertIsNotNone(status)
        self.assertTrue(status["genre"])
        self.assertTrue(status["billing"])
        self.assertFalse(status["prep_chosen"])
        self.assertEqual(status["scenes_played"], 0)
        self.assertEqual(status["scenes_total"], len(session.scene_names()))

    def test_prep_is_reported_once_chosen(self):
        session, _ = _session_in_project()
        session.choose_prep("table_work")
        self.assertTrue(session.project_status()["prep_chosen"])

    def test_scenes_played_advances_with_the_shoot(self):
        session, _ = _session_in_project()
        total = session.project_status()["scenes_total"]
        for played in range(total):
            self.assertEqual(session.project_status()["scenes_played"], played)
            _play_a_scene(session)
        self.assertEqual(session.project_status()["scenes_played"], total)

    def test_none_again_once_the_project_resolves(self):
        # The whole point: a released film is not a project in progress, even though `_role` is
        # still set and still being read by the franchise and billing paths.
        session, _ = _session_in_project()
        for _ in range(session.project_status()["scenes_total"]):
            _play_a_scene(session)
        session.choose_release("wide")
        self.assertIsNone(session.project_status())
        self.assertIsNotNone(session._role, "choose_release() is still expected to keep _role")

    def test_a_second_year_does_not_resurrect_a_finished_project(self):
        session, _ = _session_in_project()
        for _ in range(session.project_status()["scenes_total"]):
            _play_a_scene(session)
        session.choose_release("wide")
        session.end_year()
        self.assertIsNone(session.project_status())


class ProjectStatusSeries(unittest.TestCase):
    def test_a_season_reports_both_passes(self):
        """§5.18 — a film is one pass through scene_names(), a season is two (premiere, finale).
        A resume that only knew about three scenes would strand a season halfway."""
        for seed in range(40):
            session = Session(seed=seed)
            session.start("conservatory", "work", {"craft": 88, "instinct": 88, "presence": 88, "resilience": 88})
            index = _land_a_role(session)
            if index is None:
                continue
            session.accept(index)
            if not session.is_series():
                continue
            status = session.project_status()
            self.assertTrue(status["is_series"])
            self.assertEqual(
                status["scenes_total"],
                len(session.scene_names()) * len(session.episode_labels()),
            )
            return
        self.skipTest("no series role landed in 40 seeds")


class ProjectStatusHoldout(unittest.TestCase):
    def test_losing_the_part_to_a_holdout_ends_the_project(self):
        """request_holdout() can have the part recast out from under you. That clears `_role`, and
        it has to clear the project too — otherwise the client offers to resume a film that no
        longer exists."""
        for seed in range(60):
            session = Session(seed=seed)
            session.start("conservatory", "work", {"craft": 88, "instinct": 88, "presence": 88, "resilience": 88})
            index = _land_a_role(session)
            if index is None:
                continue
            session.accept(index)
            if not session.holdout_available():
                continue
            result = session.request_holdout()
            if result.get("proceeds", True):
                continue
            self.assertIsNone(session.project_status())
            return
        self.skipTest("no lost holdout in 60 seeds")


class ProjectStatusIsPlainData(unittest.TestCase):
    def test_every_field_crosses_the_boundary_as_plain_data(self):
        # The same rule test_session_boundary.py enforces across the façade, asserted at the point
        # a new method is added rather than only in the sweep.
        session, _ = _session_in_project()
        for key, value in session.project_status().items():
            self.assertIsInstance(value, (str, int, float, bool), f"{key} is not plain data")


if __name__ == "__main__":
    unittest.main()
