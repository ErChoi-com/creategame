"""web-design/08 §3 — every registered screen is reachable, and every screen has a way out.

Nothing checked this. A screen can be registered, render correctly, be covered by its own tests,
and simply have nothing that routes to it — or route nowhere itself. Two shipped examples:

  · legacy/obituary was a hard lock. "Again" routed to origin/where and main.tsx's isOver guard
    bounced it straight back, so a finished career could only be escaped by reloading the page.
  · The Origin was a one-way five-step wizard: every step used replace(), the screens are bare,
    and nothing rendered a way back.

Both are graph properties, so they get asserted as graph properties. See
callback/tools/trace_screens.py for how the edges are derived (it over-approximates on purpose —
a missed edge would invent a failure, a false edge only hides one).
"""
from __future__ import annotations

import unittest

from callback.tools.trace_screens import ENTRY, SRC, analyse


class TestScreenGraph(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.a = analyse()

    def test_there_are_screens_to_check(self):
        # Guards the trace itself: a parser that silently stops finding screens would pass
        # every other assertion in this file.
        self.assertGreater(len(self.a["ids"]), 60)

    def test_every_screen_is_reachable_from_the_origin(self):
        self.assertEqual(self.a["unreachable"], [], f"no navigation path leads to these from {ENTRY}")

    def test_every_screen_has_a_way_out(self):
        self.assertEqual(self.a["dead_ends"], [], "these screens have no exit of any kind")

    def test_no_bare_screen_is_stranded_once_the_run_is_over(self):
        # legacy/* loses the nav bar and the home control when the career ends, so its own
        # buttons are the only exits it has. This is where the obituary lock lived.
        self.assertEqual(self.a["stranded_when_over"], [])

    def test_the_obituary_can_start_another_run(self):
        self.assertIn("origin/where", self.a["over"]["legacy/obituary"])

    def test_every_origin_step_after_the_first_can_go_back(self):
        # The Origin is bare, so a step with no backward edge cannot be undone at all.
        for sid in sorted(s for s in self.a["ids"] if s.startswith("origin/") and s != ENTRY):
            with self.subTest(screen=sid):
                self.assertTrue(
                    self.a["own"][sid] & {s for s in self.a["ids"] if s.startswith("origin/")},
                    f"{sid} cannot reach any other Origin step",
                )


class TestTheRunIsOverGuard(unittest.TestCase):
    """main.tsx force-routes a finished run to the obituary. The graph cannot see a forced
    redirect, so the exemption list gets asserted against the source directly — removing
    `origin/` from it is precisely the edit that made the obituary a hard lock, and it leaves
    every navigation edge in the graph untouched."""

    def test_the_guard_exempts_both_legacy_and_the_origin(self):
        src = (SRC / "main.tsx").read_text(encoding="utf-8")
        guard = [l for l in src.splitlines() if "chrome.isOver" in l and "startsWith" in l]
        self.assertTrue(guard, "the is-over redirect guard is gone from main.tsx")
        line = guard[0]
        self.assertIn('!screen.id.startsWith("legacy/")', line)
        self.assertIn('!screen.id.startsWith("origin/")', line,
                      "without this a finished run cannot reach the Origin: the obituary locks")


if __name__ == "__main__":
    unittest.main()
