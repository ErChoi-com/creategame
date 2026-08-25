"""design/part-03's Ambition, read back against the career that happened.

The Ambition is the one explicit "what do you want" the game asks. It was answered once at the
Origin, echoed in a single sentence from start(), and never referenced again — `Session.ambition`
was a display string that nothing read, so six distinct choices changed nothing and were never
mentioned.

`ambition_status()` is that choice made live. It is deliberately NOT a score: 10's rule about the
obituary applies here too, and 01's is broader — the game reports and the player decides how to
feel. So these tests pin the facts each ambition surfaces, and pin the absence of a verdict.
"""
from __future__ import annotations

import unittest

from callback.engine.simulation.session import Session

AMBITIONS = ("work", "prize", "fortune", "run", "franchise", "voice")


def _started(ambition: str, background: str = "conservatory") -> Session:
    s = Session(seed=11)
    s.start(background, ambition)
    return s


class AmbitionIsCarriedAtAll(unittest.TestCase):
    def test_every_ambition_option_round_trips(self):
        for key in AMBITIONS:
            s = _started(key)
            self.assertEqual(s.ambition_status()["key"], key)

    def test_an_unknown_ambition_falls_back_rather_than_raising(self):
        # start() has always been forgiving about its inputs; keep it that way.
        s = Session(seed=11)
        s.start("conservatory", "not_an_ambition")
        self.assertEqual(s.ambition_status()["key"], "work")

    def test_the_label_matches_the_option_list(self):
        for key, label in Session.ambition_options():
            self.assertEqual(_started(key).ambition_status()["ambition"], label)


class EveryAmbitionSaysSomething(unittest.TestCase):
    def test_each_one_surfaces_facts(self):
        for key in AMBITIONS:
            facts = _started(key).ambition_status()["facts"]
            self.assertTrue(facts, f"{key} surfaced nothing")
            for f in facts:
                self.assertTrue(f["label"])
                self.assertTrue(f["value"])

    def test_different_ambitions_ask_different_questions(self):
        # If two ambitions read the same facts, the choice is decorative again.
        seen = {key: tuple(f["label"] for f in _started(key).ambition_status()["facts"])
                for key in AMBITIONS}
        self.assertEqual(len(set(seen.values())), len(AMBITIONS))

    def test_it_is_plain_data_across_the_boundary(self):
        status = _started("work").ambition_status()
        self.assertIsInstance(status["ambition"], str)
        self.assertIsInstance(status["key"], str)
        for f in status["facts"]:
            for v in f.values():
                self.assertIsInstance(v, str)


class ItReportsRatherThanJudges(unittest.TestCase):
    def test_no_verdict_words_anywhere(self):
        # 01/10 — the game does not tell you how to feel about your own career.
        banned = ("good", "bad", "well", "poorly", "success", "failure", "behind", "ahead",
                  "should", "sadly", "unfortunately", "at least")
        for key in AMBITIONS:
            for f in _started(key).ambition_status()["facts"]:
                text = f"{f['label']} {f['value']}".lower()
                for word in banned:
                    self.assertNotIn(word, text.split(), f"{key} editorialises: {text!r}")

    def test_no_target_or_progress_is_implied(self):
        # A mirror, not a quest log: nothing here says how far along anything is.
        for key in AMBITIONS:
            for f in _started(key).ambition_status()["facts"]:
                self.assertNotIn("/", f["value"])
                self.assertNotIn("%", f["value"])


class ItTracksTheCareer(unittest.TestCase):
    def test_years_in_counts_from_the_background_s_own_start_age(self):
        # regional_stage starts at thirty-three, so age and career length are different questions.
        s = _started("run", background="regional_stage")
        self.assertEqual(s.ambition_status()["facts"][0]["value"], "0")
        for _ in range(3):
            s.end_year()
        self.assertEqual(s.ambition_status()["facts"][0]["value"], "3")


if __name__ == "__main__":
    unittest.main()
