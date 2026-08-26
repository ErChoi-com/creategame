"""callback/tools/gen_api_schemas.py — the engine/web-client binding.

Guards the bug a live playthrough exposed: "Keep looking" on the casting board was a dead button.
JSON has no `undefined`, so an omitted optional TypeScript argument serialised as `null` and
overrode the Python default outright — generate_more_listings() reached `range(None)` and 400'd on
every click. Twenty generated methods carry default-valued parameters; all of them were affected.
"""
from __future__ import annotations

import re
import unittest

from callback.tools.gen_api_schemas import generate


class TestOptionalArgsKeepTheirDefaults(unittest.TestCase):
    def setUp(self) -> None:
        self.src = generate()

    def test_the_trim_helper_is_emitted(self):
        self.assertIn("function trim(args: unknown[]): unknown[]", self.src)

    def test_methods_with_optional_params_trim_their_args(self):
        # The exact call that was crashing.
        self.assertIn(
            "call(zGenerateMoreListings, 'generate_more_listings', trim([count]));", self.src)

    def test_methods_without_optional_params_do_not_trim(self):
        # No default to protect, so no wrapper — a required argument is never absent.
        self.assertIn("call(zAuditionRead, 'audition_read', [index]);", self.src)

    def test_every_emitted_optional_signature_trims(self):
        # Whole-surface sweep rather than a spot check: any `?:` in a generated signature means a
        # Python default exists behind it, and that call must not send null in its place.
        missing = []
        for sig, body in re.findall(r"export const \w+ = \(([^)]*)\) =>\n  (call\([^;]*\);)", self.src):
            if "?:" in sig and "trim(" not in body:
                missing.append(sig)
        self.assertEqual(missing, [], f"optional args reaching Python as null: {missing}")


if __name__ == "__main__":
    unittest.main()
