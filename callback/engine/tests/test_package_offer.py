"""design/part-06 §6.6 — "Ask your agency to package | Powerhouse agent | Guaranteed offer, no
audition, 15% forever".

The row was in the design from the start and PACKAGE_OFFER_FEE_SHARE sat in leverage/catalogue.py
with nothing reading it, so the agent-tier ladder topped out at "your own cold submissions land
better" — the reward for reaching the top rung was more of what you were already doing.

The packaged part is the MEDIAN of what you could get: not a favour, not a punishment, the middle
of your own range. These tests pin that it really is the middle (not the best, not the worst, and
not a fresh roll), that the gate holds, and that the 15% is actually charged forever.
"""
from __future__ import annotations

import random
import unittest
from dataclasses import replace

from callback.engine.actor.offers import median_by_stature, role_stature, sample_role
from callback.engine.leverage.catalogue import (
    PACKAGE_CANDIDATE_POOL,
    PACKAGE_OFFER_FEE_SHARE,
    LeverageState,
    can_package,
)
from callback.engine.simulation.session import Session


def _powerhouse(seed: int = 5) -> Session:
    s = Session(seed=seed)
    s.start("conservatory", "work")
    s.state = replace(s.state, leverage=replace(s.state.leverage, agent_tier="powerhouse"))
    s.offer_board()
    return s


class TestMedianByStature(unittest.TestCase):
    def test_it_returns_the_middle_role_not_the_best_or_the_worst(self):
        rng = random.Random(11)
        pool = [sample_role(rng, actor_leverage=0.5) for _ in range(9)]
        ordered = sorted(pool, key=role_stature)
        self.assertIs(median_by_stature(pool), ordered[4])
        self.assertIsNot(median_by_stature(pool), ordered[-1])
        self.assertIsNot(median_by_stature(pool), ordered[0])

    def test_ordering_puts_billing_ahead_of_fee(self):
        # A bit part on a tentpole can out-earn a lead on an indie and still be the smaller job.
        rng = random.Random(2)
        base = sample_role(rng)
        rich_bit = replace(base, billing="bit", budget_for_role=9.0)
        poor_lead = replace(base, billing="lead", budget_for_role=0.05)
        self.assertLess(role_stature(rich_bit), role_stature(poor_lead))

    def test_the_order_is_independent_of_the_pool_order(self):
        rng = random.Random(7)
        pool = [sample_role(rng, actor_leverage=0.4) for _ in range(9)]
        shuffled = list(pool)
        random.Random(99).shuffle(shuffled)
        self.assertEqual(role_stature(median_by_stature(pool)), role_stature(median_by_stature(shuffled)))

    def test_an_empty_pool_is_a_domain_error(self):
        with self.assertRaises(ValueError):
            median_by_stature([])

    def test_a_single_candidate_is_its_own_median(self):
        role = sample_role(random.Random(1))
        self.assertIs(median_by_stature([role]), role)

    def test_an_even_pool_takes_the_lower_middle(self):
        # The agency does not round up for you.
        rng = random.Random(4)
        pool = [sample_role(rng, actor_leverage=0.5) for _ in range(4)]
        self.assertIs(median_by_stature(pool), sorted(pool, key=role_stature)[1])


class TestTheGate(unittest.TestCase):
    def test_only_a_powerhouse_agency_packages(self):
        self.assertTrue(can_package("powerhouse"))
        for tier in ("unrepresented", "regional", "boutique", "major"):
            self.assertFalse(can_package(tier))

    def test_a_locked_verb_reports_its_reason(self):
        # 01 rule 2 — never merely absent.
        s = Session(seed=3)
        s.start("conservatory", "work")
        status = s.package_offer_status()
        self.assertFalse(status["available"])
        self.assertIn("powerhouse", status["reason"])

    def test_requesting_it_while_locked_raises(self):
        s = Session(seed=3)
        s.start("conservatory", "work")
        with self.assertRaises(ValueError):
            s.request_package_offer()

    def test_only_once_a_year(self):
        s = _powerhouse()
        s.request_package_offer()
        self.assertFalse(s.package_offer_status()["available"])
        with self.assertRaises(ValueError):
            s.request_package_offer()

    def test_the_next_year_opens_it_again(self):
        s = _powerhouse()
        s.request_package_offer()
        s.end_year()
        s.offer_board()
        self.assertTrue(s.package_offer_status()["available"])

    def test_a_fresh_board_mid_year_does_not_reopen_it(self):
        # offer_board() is documented as once a year but nothing enforces it, and the once-a-year
        # flag deliberately lives on the Session rather than the board for exactly this reason.
        s = _powerhouse()
        s.request_package_offer()
        s.offer_board()
        self.assertFalse(s.package_offer_status()["available"])


class TestThePackagedOffer(unittest.TestCase):
    def test_it_lands_on_the_board_as_a_guaranteed_offer(self):
        # "Guaranteed offer, no audition" — accept() must go straight through with no roll and no
        # audition() call in between, which is the one thing that makes this verb worth 15%.
        s = _powerhouse()
        out = s.request_package_offer()
        s.accept(out["index"])
        self.assertEqual(s.project_status()["genre"], out["genre"])

    def test_the_median_tracks_who_you_are(self):
        """"An average role for who you are" — so the average has to move with you.

        A career with real Standing must be handed a better middle than one with none. This is the
        property that makes the verb a payoff for the top agent tier rather than a fixed handout.
        """
        def packaged_stature(prestige: float, heat: float, seed: int):
            s = Session(seed=seed)
            s.start("conservatory", "work")
            standing = s.state.actor.standing.copy()
            standing.meters["prestige"].set(prestige)
            standing.meters["heat"].set(heat)
            s.state = replace(
                s.state,
                actor=replace(s.state.actor, standing=standing),
                leverage=replace(s.state.leverage, agent_tier="powerhouse"),
            )
            s.offer_board()
            out = s.request_package_offer()
            return out["fee_millions"]

        # Averaged over several seeds: one packaged offer is a median of a sampled pool, so it
        # carries real variance and a single pair would be a coin flip dressed up as a test.
        big = sum(packaged_stature(90.0, 90.0, seed) for seed in range(12))
        small = sum(packaged_stature(2.0, 2.0, seed) for seed in range(12))
        self.assertGreater(big, small)

    def test_it_reports_how_many_roles_the_agency_read(self):
        s = _powerhouse()
        self.assertEqual(s.request_package_offer()["candidates_read"], PACKAGE_CANDIDATE_POOL)

    def test_the_offer_is_plain_data(self):
        # CLAUDE.md constraint 2 — no engine dataclass may cross this seam.
        s = _powerhouse()
        for value in s.request_package_offer().values():
            self.assertIsInstance(value, (str, int, float, bool, type(None), list, dict))


class TestFifteenPercentForever(unittest.TestCase):
    def test_a_career_that_never_packages_pays_nothing(self):
        s = Session(seed=8)
        s.start("conservatory", "work")
        self.assertEqual(s.leverage_status()["package_commission"], 0.0)

    def test_the_first_package_starts_the_commission(self):
        s = _powerhouse()
        out = s.request_package_offer()
        self.assertTrue(out["commission_started"])
        self.assertAlmostEqual(s.leverage_status()["package_commission"], PACKAGE_OFFER_FEE_SHARE)

    def test_a_second_package_does_not_stack_it(self):
        s = _powerhouse()
        s.request_package_offer()
        s.end_year()
        s.offer_board()
        again = s.request_package_offer()
        self.assertFalse(again["commission_started"])
        self.assertAlmostEqual(s.leverage_status()["package_commission"], PACKAGE_OFFER_FEE_SHARE)

    def test_it_survives_the_year_boundary(self):
        # "Forever" — nothing in end_year() may clear it.
        s = _powerhouse()
        s.request_package_offer()
        for _ in range(5):
            s.end_year()
        self.assertAlmostEqual(s.state.leverage.package_commission, PACKAGE_OFFER_FEE_SHARE)

    def test_the_commission_actually_reduces_income(self):
        def net_worth_after(commission: float) -> float:
            s = Session(seed=21)
            s.start("conservatory", "work")
            s.state = replace(
                s.state, leverage=replace(s.state.leverage, package_commission=commission))
            s._acting_worked_this_year = True
            s.end_year()
            return s.state.life.money.net_worth

        self.assertLess(net_worth_after(PACKAGE_OFFER_FEE_SHARE), net_worth_after(0.0))


if __name__ == "__main__":
    unittest.main()
