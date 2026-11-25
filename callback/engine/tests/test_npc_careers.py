"""§10.0 — "NPCs have careers, not appearances".

    "A director you haven't worked with in fifteen years has not been standing still… when you
    finally work with them again, the person you're working with is not the person you remember."

Before `rolodex/careers.py`, the engine had a snapshot rather than a world: `NPC.standing` was
generated once and moved only for the single NPC who took a role the player personally declined,
and `NPC.active` — documented as "False once retired/dead" — was never set False by anything, so
nobody ever aged out. That is why §10.0's own "Loyal/Ally + their career ends → Legacy" transition
could not fire, and half of why `obituary_summary()["kept"]` was structurally always empty.

These tests pin the world moving, the transition firing, and — the part that is easy to get wrong —
the industry REPLENISHING, because a fixed cast retiring out from under a sixty-eight-year career
empties the second half of every run.
"""
from __future__ import annotations

import random
import unittest
from dataclasses import replace

from callback.engine.rolodex.careers import (
    NEWCOMER_MAX_AGE,
    RETIREMENT_CERTAIN_AGE,
    RETIREMENT_START_AGE,
    advance_careers,
    advance_npc,
    retirement_probability,
)
from callback.engine.rolodex.npc import ALLY, LEGACY_STATE, LOYAL, STRANGER, generate_npc
from callback.engine.rolodex.rolodex import new_rolodex
from callback.engine.simulation.session import Session


def _npc(rng, **over):
    n = generate_npc(rng, "n_001", "director")
    return replace(n, **over) if over else n


class TheRetirementCurve(unittest.TestCase):
    def test_nobody_retires_before_it_starts(self):
        for age in range(20, RETIREMENT_START_AGE):
            self.assertEqual(retirement_probability(age), 0.0)

    def test_everybody_is_gone_by_the_end(self):
        for age in (RETIREMENT_CERTAIN_AGE, RETIREMENT_CERTAIN_AGE + 20):
            self.assertEqual(retirement_probability(age), 1.0)

    def test_it_rises_monotonically_in_between(self):
        probs = [retirement_probability(a) for a in range(RETIREMENT_START_AGE, RETIREMENT_CERTAIN_AGE)]
        self.assertEqual(probs, sorted(probs))


class AYearOfSomeoneElsesCareer(unittest.TestCase):
    def test_they_get_a_year_older(self):
        rng = random.Random(3)
        n = _npc(rng, age=40)
        self.assertEqual(advance_npc(n, rng).age, 41)

    def test_visibility_is_not_free_for_them_either(self):
        rng = random.Random(3)
        n = _npc(rng, age=40)
        self.assertIsNotNone(n.standing, "fixture needs a standing model")
        before = n.standing["heat"]
        after = advance_npc(n, rng).standing["heat"]
        self.assertLess(after, before)

    def test_a_career_ends_once(self):
        rng = random.Random(3)
        gone = _npc(rng, age=95)
        gone = advance_npc(gone, rng)
        self.assertFalse(gone.active)
        # Advancing again must not age or re-retire someone who has already gone.
        self.assertEqual(advance_npc(gone, rng), gone)

    def test_certain_retirement_actually_retires(self):
        rng = random.Random(3)
        self.assertFalse(advance_npc(_npc(rng, age=RETIREMENT_CERTAIN_AGE), rng).active)


class TheLegacyTransition(unittest.TestCase):
    """§10.0 — "when a Loyal or Ally NPC's own simulated career ends… the edge converts to Legacy"."""

    def test_a_loyal_npc_becomes_legacy(self):
        rng = random.Random(3)
        n = _npc(rng, age=RETIREMENT_CERTAIN_AGE, relationship_state=LOYAL)
        self.assertEqual(advance_npc(n, rng).relationship_state, LEGACY_STATE)

    def test_an_ally_becomes_legacy(self):
        rng = random.Random(3)
        n = _npc(rng, age=RETIREMENT_CERTAIN_AGE, relationship_state=ALLY)
        self.assertEqual(advance_npc(n, rng).relationship_state, LEGACY_STATE)

    def test_a_stranger_just_goes_quiet(self):
        # A stranger retiring is not a relationship you had, and making it one would cheapen the
        # entry the obituary reads back.
        rng = random.Random(3)
        n = _npc(rng, age=RETIREMENT_CERTAIN_AGE, relationship_state=STRANGER)
        advanced = advance_npc(n, rng)
        self.assertFalse(advanced.active)
        self.assertEqual(advanced.relationship_state, STRANGER)

    def test_the_year_it_happened_is_recorded(self):
        rng = random.Random(3)
        n = _npc(rng, age=RETIREMENT_CERTAIN_AGE)
        self.assertEqual(advance_npc(n, rng, current_year=57).retired_year, 57)


class ItDoesNotPerturbTheSharedStream(unittest.TestCase):
    """The trap this module walked into once, and the reason ages are derived from the id.

    Adding a draw to the caller's `rng` inside generate_npc() shifts the shared random stream, and
    every seeded outcome in the engine moves with it — three unrelated tests failed on fixtures
    that had nothing to do with NPC ages. composer_options() already avoids exactly this by
    deriving its own seed; this is the same technique, and this test is what keeps it that way.
    """

    def test_generating_a_rolodex_leaves_the_rng_where_it_found_it(self):
        rng_a = random.Random(11)
        new_rolodex(rng_a)
        after_a = rng_a.random()

        rng_b = random.Random(11)
        new_rolodex(rng_b)
        self.assertEqual(after_a, rng_b.random())

    def test_ages_are_stable_across_runs(self):
        a = new_rolodex(random.Random(11))
        b = new_rolodex(random.Random(99))
        # Same ids, same ages, regardless of the seed the run was built with.
        self.assertEqual(
            {i: n.age for i, n in a.npcs.items()},
            {i: n.age for i, n in b.npcs.items()},
        )

    def test_ages_are_still_varied(self):
        ages = {n.age for n in new_rolodex(random.Random(11)).npcs.values()}
        self.assertGreater(len(ages), 10, "a derived age must not collapse the population")


class TheIndustryReplenishes(unittest.TestCase):
    def test_the_working_population_does_not_drain_away(self):
        # The bug this guards: a fixed cast retires out from under a 68-year career entirely by the
        # halfway mark, leaving the second half of every run with nobody in it.
        rng = random.Random(11)
        rolodex = new_rolodex(rng)
        start_active = sum(1 for n in rolodex.npcs.values() if n.active)
        for year in range(70):
            rolodex, _ = advance_careers(rolodex, rng, year)
        end_active = sum(1 for n in rolodex.npcs.values() if n.active)
        self.assertEqual(end_active, start_active)

    def test_people_really_do_age_out_along_the_way(self):
        rng = random.Random(11)
        rolodex = new_rolodex(rng)
        for year in range(70):
            rolodex, _ = advance_careers(rolodex, rng, year)
        gone = [n for n in rolodex.npcs.values() if not n.active]
        self.assertGreater(len(gone), 20, "a lifetime should outlast a lot of people")

    def test_newcomers_come_up_young(self):
        rng = random.Random(11)
        rolodex = new_rolodex(rng)
        known = set(rolodex.npcs)
        for year in range(40):
            rolodex, _ = advance_careers(rolodex, rng, year)
        newcomers = [n for i, n in rolodex.npcs.items() if i not in known]
        self.assertTrue(newcomers, "nobody new came up in forty years")
        # Checked at intake: they age afterwards like everyone else, so only the young end matters.
        self.assertLess(min(n.age for n in newcomers), NEWCOMER_MAX_AGE)

    def test_retirements_are_reported_so_the_caller_can_surface_them(self):
        rng = random.Random(11)
        rolodex = new_rolodex(rng)
        seen = 0
        for year in range(40):
            rolodex, retired = advance_careers(rolodex, rng, year)
            seen += len(retired)
            for npc_id in retired:
                self.assertFalse(rolodex.npcs[npc_id].active)
        self.assertGreater(seen, 0)


class ItReachesTheRun(unittest.TestCase):
    def test_a_real_run_ages_its_cast(self):
        s = Session(seed=11)
        s.start("conservatory", "work")
        before = sum(n.age for n in s.state.rolodex.npcs.values())
        for _ in range(10):
            s.end_year()
        after_active = [n for n in s.state.rolodex.npcs.values() if n.active]
        self.assertGreater(sum(n.age for n in s.state.rolodex.npcs.values()), before)
        self.assertTrue(after_active)

    def test_the_trades_report_a_retirement(self):
        # §10.0 lists "a retirement" among the things the digest exists to say. It had nothing to
        # report before careers could end.
        s = Session(seed=11)
        s.start("conservatory", "work")
        for _ in range(40):
            s.end_year()
            if any("retired" in line for line in s.trades()):
                return
        self.fail("no retirement reached the trades in forty years")


if __name__ == "__main__":
    unittest.main()
