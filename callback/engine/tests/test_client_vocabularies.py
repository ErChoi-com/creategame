"""The option vocabularies the web client keys its copy tables by.

callback/web/client/src/copy/keys.test.ts asserts that every copy table has an entry for each of
these keys and invents none of its own — but it does that against a hand-written mirror of the
engine's lists. That mirror closes one gap and opens another: nothing made the ENGINE side fail
when a key changed here.

This is the other half. Between the two, a renamed option key breaks a test on whichever side
moved instead of silently costing a screen its copy — which is exactly how the two bugs that
file documents got shipped:

  · rating stances mapped by list position, so "Keep it as shot" called choose_rating_stance("cut")
  · the strike posture keyed `hold` when world/strikes.py calls it `hold_the_line`

Both were silent: valid-but-wrong, or undefined-and-blank. If you rename a key below, update
copy/keys.test.ts's ENGINE_KEYS in the same commit.
"""
from __future__ import annotations

import unittest

from callback.engine.simulation.session import Session

# Mirrors copy/keys.test.ts ENGINE_KEYS exactly. Kept in the same order for diffability.
CLIENT_KEYS = {
    "strike_choice_options": ["hold_the_line", "interim", "cross"],
    "rating_cut_options": ["cut", "release_as_shot"],
    "negotiation_stance_options": ["accept", "counter", "push"],
    "prep_options": ["table_work", "research", "dialect", "physical_transformation", "live_it"],
    "director_dev_action_options": [
        "rewrite", "attach_star", "cut_budget", "new_financier", "take_to_market",
        "self_finance", "drawer", "call_in_favour", "option_adaptation", "reassure_talent",
    ],
}

# Not option-list methods, but the same contract: the client keys copy tables off these.
DIALS = ["energy", "volume", "warmth", "speed"]
POSITIONS = ["with", "beneath", "beyond", "against"]
INTERACTIONS = ["check_in", "show_up", "read_agenda", "vouch"]


def _keys(options) -> list[str]:
    """Option lists are (key, label) pairs or bare keys depending on the method."""
    return [o[0] if isinstance(o, (list, tuple)) else o for o in options]


class TestClientVocabularies(unittest.TestCase):
    def setUp(self) -> None:
        self.session = Session(seed=1)
        self.session.start("conservatory", "work")

    def test_option_methods_return_exactly_the_keys_the_client_has_copy_for(self):
        for method_name, expected in CLIENT_KEYS.items():
            with self.subTest(method=method_name):
                got = _keys(getattr(self.session, method_name)())
                self.assertEqual(got, expected)

    def test_the_shoot_vocabulary_matches(self):
        from callback.engine.actor.positions import DIALS as ENGINE_DIALS, POSITIONS as ENGINE_POSITIONS
        self.assertEqual(sorted(ENGINE_DIALS), sorted(DIALS))
        self.assertEqual(sorted(ENGINE_POSITIONS), sorted(POSITIONS))

    def test_every_interaction_the_client_offers_is_accepted(self):
        # A bad action key here would be a dead card on the Rolodex, not an error.
        person = self.session.rolodex_summary()[0]["id"]
        for action in INTERACTIONS:
            with self.subTest(action=action):
                self.session.interact(person, action)


if __name__ == "__main__":
    unittest.main()
