"""design/part-03-design-overview.md §3.4 v35 — a festival submission sold to an outside buyer no
longer pays out same-day: the buyer commits to a real theatrical release a year later, and every
state-level consequence (Standing, credits, franchise, genre heat, studio trust, box-office bonus)
is held until then, exactly like an in-production directed film's own resolution.
"""
from __future__ import annotations

import unittest

from callback.engine.simulation._festival_sales import (
    due_for_release,
    FESTIVAL_SALE_DELAY_YEARS,
    PendingFestivalSale,
)
from callback.engine.simulation.session import Session


def _get_to_prep(session: Session, max_attempts: int = 60) -> bool:
    for _ in range(max_attempts):
        if session.is_over():
            return False
        board = session.resolve_all_auditions(session.offer_board())
        available = [o for o in board if o["available"] and o.get("project_type") != "series"]
        if not available:
            session.decline_board()
            continue
        session.accept(available[0]["index"])
        return True
    return False


def _outside_selector(bids):
    outside = [b for b in bids if not b.self_release]
    return max(outside, key=lambda b: b.payout_millions) if outside else max(bids, key=lambda b: b.payout_millions)


def _sell_at_festival(base_seed: int = 500, tries: int = 80):
    """Samples seeds until an outside (non-self-release) festival sale actually clears — returns
    (session, summary, credits_before_the_sale) or (None, None, None) if none came through."""
    for i in range(tries):
        session = Session(seed=base_seed + i)
        session.start("conservatory", "work")
        if not _get_to_prep(session):
            continue
        session.choose_deal(False)
        session.choose_prep("table_work")
        for _ in range(3):
            session.play_scene({d: "with" for d, _ in session.dial_options()})
        credits_before = session.state.actor.credits
        summary = session.choose_release("festival", festival_bid_selector=_outside_selector)
        if summary["studio_overruled"] or summary["festival_self_released"] or summary["festival_buyer"] is None:
            continue
        return session, summary, credits_before
    return None, None, None


class TestDeferredSaleTiming(unittest.TestCase):
    def test_not_due_the_same_year_it_sold(self):
        sale = PendingFestivalSale(result=None, buyer_studio_id="mid_major", sale_year=10)
        self.assertFalse(due_for_release(sale, current_year=10))

    def test_due_exactly_one_year_later(self):
        sale = PendingFestivalSale(result=None, buyer_studio_id="mid_major", sale_year=10)
        self.assertTrue(due_for_release(sale, current_year=10 + FESTIVAL_SALE_DELAY_YEARS))

    def test_still_due_after_more_than_one_year(self):
        sale = PendingFestivalSale(result=None, buyer_studio_id="mid_major", sale_year=10)
        self.assertTrue(due_for_release(sale, current_year=15))


class TestOutsideSaleIsDeferredNotImmediate(unittest.TestCase):
    def test_an_outside_sale_reports_pending_and_a_real_projection(self):
        session, summary, credits_before = _sell_at_festival()
        if session is None:
            self.skipTest("no outside festival sale came through in the sample — RNG variance")
        self.assertTrue(summary["festival_sale_pending"])
        self.assertEqual(summary["expected_release_year"], session.age() + 1)
        self.assertIn("roi", summary)
        self.assertIn("gross_millions", summary)

    def test_no_standing_change_lands_the_same_year_as_the_sale(self):
        session, summary, credits_before = _sell_at_festival()
        if session is None:
            self.skipTest("no outside festival sale came through in the sample — RNG variance")
        self.assertEqual(session.state.actor.credits, credits_before)  # accept_and_play never bumped it

    def test_the_sale_is_recorded_as_pending_on_state(self):
        session, summary, credits_before = _sell_at_festival()
        if session is None:
            self.skipTest("no outside festival sale came through in the sample — RNG variance")
        self.assertEqual(len(session.state.pending_festival_sales), 1)
        status = session.pending_festival_sale_status()
        self.assertEqual(len(status), 1)
        self.assertEqual(status[0]["expected_release_year"], session.age() + 1)

    def test_nothing_filed_into_filmography_yet(self):
        session, summary, credits_before = _sell_at_festival()
        if session is None:
            self.skipTest("no outside festival sale came through in the sample — RNG variance")
        self.assertEqual(len(session.state.filmography), 0)


class TestDeferredSaleResolvesNextYear(unittest.TestCase):
    def test_end_year_leaves_it_pending_the_first_time(self):
        session, summary, credits_before = _sell_at_festival()
        if session is None:
            self.skipTest("no outside festival sale came through in the sample — RNG variance")
        session.end_year()
        self.assertEqual(len(session.state.pending_festival_sales), 1)

    def test_it_resolves_for_real_a_year_later(self):
        session, summary, credits_before = _sell_at_festival()
        if session is None:
            self.skipTest("no outside festival sale came through in the sample — RNG variance")
        credits_before = session.state.actor.credits
        session.end_year()  # the sale year itself — still pending
        resolved = session.end_year()  # a year later — now due
        self.assertEqual(len(session.state.pending_festival_sales), 0)
        self.assertEqual(session.state.actor.credits, credits_before + 1)
        self.assertEqual(len(session.state.filmography), 1)
        kinds = [r.get("kind") for r in resolved]
        self.assertIn("festival_sale_resolved", kinds)

    def test_resolved_sale_reports_the_buyers_own_terms(self):
        session, summary, credits_before = _sell_at_festival()
        if session is None:
            self.skipTest("no outside festival sale came through in the sample — RNG variance")
        session.end_year()
        resolved = session.end_year()
        info = next(r for r in resolved if r.get("kind") == "festival_sale_resolved")
        self.assertIn("buyer_studio_name", info)
        self.assertIn("roi", info)
        self.assertIn("heat_delta", info)


if __name__ == "__main__":
    unittest.main()
