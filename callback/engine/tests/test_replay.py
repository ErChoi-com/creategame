"""design/open-calendar-redesign.md §7 S0 — golden replays that every behaviour-preserving slice
(S1–S3) must keep identical. A failure here means the order of random draws changed: fix the code
order. Never re-record the fixtures to make this pass (see simulation/_replay.py)."""
from __future__ import annotations

import random
import unittest
from dataclasses import dataclass
from unittest import mock

from callback.engine.simulation import _replay
from callback.engine.simulation.session import Session


def _end_year_with_an_extra_draw():
    """A stand-in for a refactor that moved one random draw: the real end_year, then one more."""
    real = Session.end_year

    def drifted(self):
        out = real(self)
        self.rng.random()
        return out
    return mock.patch.object(Session, "end_year", drifted)


class TestCanonicalSerialisation(unittest.TestCase):
    def test_unknown_types_raise_instead_of_falling_back_to_repr(self):
        # Regression lock: a repr() fallback would put "at 0x…" in the hash and make it differ
        # on every run.
        with self.assertRaises(TypeError):
            _replay.canonical(object())

    def test_dataclasses_serialise_by_field_name_only(self):
        # Moving a class to another module (S2/S3) must not change the hash.
        @dataclass(frozen=True)
        class A:
            x: int

        @dataclass(frozen=True)
        class B:
            x: int

        self.assertEqual(_replay.canonical(A(1)), _replay.canonical(B(1)))

    def test_digest_cache_matches_a_fresh_recompute(self):
        @dataclass(frozen=True)
        class R:
            v: tuple

        value = (R((1, 2.5)), R(("a", None)))
        cached = _replay.FrozenDigests()
        self.assertEqual(_replay.canonical(value, cached), _replay.canonical(value, cached))
        self.assertEqual(_replay.canonical(value, cached), _replay.canonical(value, _replay.FrozenDigests(cached=False)))

    def test_sets_sort_and_rng_hashes_its_state(self):
        self.assertEqual(_replay.canonical({"b", "a"}), {"__set__": ["a", "b"]})
        self.assertEqual(_replay.canonical(random.Random(3)), _replay.canonical(random.Random(3)))
        self.assertNotEqual(_replay.canonical(random.Random(3)), _replay.canonical(random.Random(4)))


class TestCliReplays(unittest.TestCase):
    """cli.run(auto=True) for seeds 1–30 against tests/fixtures/replay/cli_replays.txt."""

    @classmethod
    def setUpClass(cls):
        cls.expected = _replay.parse_cli_fixture(_replay.CLI_FIXTURE.read_text(encoding="utf-8"))

    def test_fixture_covers_every_seed(self):
        self.assertEqual(sorted(self.expected), list(_replay.CLI_SEEDS))

    def test_every_seed_replays_identically(self):
        for seed in _replay.CLI_SEEDS:
            with self.subTest(seed=seed):
                self.assertIsNone(_replay.compare_cli(seed, self.expected[seed]))


class TestFuzzReplays(unittest.TestCase):
    """Random-policy Session call logs, a state hash after every call."""

    def test_every_seed_replays_identically(self):
        for seed in _replay.FUZZ_SEEDS:
            with self.subTest(seed=seed):
                lines = _replay.fuzz_fixture_path(seed).read_text(encoding="utf-8").splitlines()
                self.assertIsNone(_replay.compare_fuzz(seed, lines))

    def test_known_bugs_are_reached_on_purpose(self):
        # ux/06-playtest-critique.md §E6 — kept until a slice that is allowed to change outcomes.
        # The driver observes each one through public return values (quarter_refund: quarters
        # remaining after accept() exceed what was left minus the role's cost).
        driver = _replay.FuzzDriver(202, max_years=9)
        log = driver.play()
        self.assertEqual(driver.bugs_reached, _replay.KEPT_BUGS)  # full careers: checked in compare_fuzz
        self.assertIn("__reload__", [line.split()[1] for line in log])

    def test_reload_changes_nothing(self):
        # The mid-year deep-copy reload must be invisible: the same career with the reload skipped
        # (its policy draw kept, so both runs stay aligned) makes exactly the same calls and states.
        seed = _replay.FUZZ_SEEDS[1]
        recorded = _replay.fuzz_fixture_path(seed).read_text(encoding="utf-8").splitlines()
        skipped = _replay.FuzzDriver(seed, skip_reload=True).play()

        def strip(lines):
            rows = [line.split()[1:] for line in lines if line and not line.startswith("#")]
            return [row for row in rows if row[0] != "__reload__"]
        self.assertEqual(strip(skipped), strip(recorded))


class TestHarnessCatchesDrift(unittest.TestCase):
    """The harness's own failure path: one extra random draw must be caught and located."""

    def test_fuzz_names_the_first_diverging_call(self):
        lines = _replay.FuzzDriver(202, max_years=3).play()
        first_end_year = next(line for line in lines if line.split()[1] == "end_year").split()[0]
        with _end_year_with_an_extra_draw():
            message = _replay.compare_fuzz(202, lines, max_years=3)
        self.assertIsNotNone(message)
        self.assertIn(f"call {first_end_year} (end_year) — state differs", message)

    def test_cli_names_the_diverging_year(self):
        expected = _replay.run_cli(3)
        with _end_year_with_an_extra_draw():
            message = _replay.compare_cli(3, expected)
        self.assertIsNotNone(message)
        self.assertRegex(message, r"^seed 3: (year \d+ digest differs|transcript sha differs)")


if __name__ == "__main__":
    unittest.main()
