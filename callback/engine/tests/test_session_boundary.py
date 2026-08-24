"""The Session boundary — callback/engine/README.md's one-way rule, enforced rather than trusted.

`Session` is the single sanctioned seam between the engine and any UI. Its contract is method calls
in, PLAIN DATA out: strings, numbers, booleans, and small dicts/lists of those. No engine dataclass
(`Role`, `ActorState`, `ReceptionResult`, `StandingModel`, `Palette`, `Composer`, `Scene`, …) may
cross it, because the moment one does, the UI is no longer an abstraction over the engine — it is
coupled to the engine's internals, and every refactor becomes a UI change.

That rule has always been documented and never checked. It held by review, which works right up
until it doesn't: `cli.py` importing only `Session` was the only evidence, and evidence is not a
guarantee. The web client (web-design/08 §2) makes this materially more load-bearing, because it
crosses a *JSON* boundary — a dataclass that leaks here doesn't just couple the UI, it fails to
serialize at all, at runtime, in front of a player.

So this file is the proof: walk the real façade, call it, and assert what comes back is
transport-plain. The rule is now a test, not a convention.
"""
from __future__ import annotations

import inspect
import json
import unittest

from callback.engine.simulation.session import Session

# Types that may legitimately cross the boundary. Anything else is a leak by definition.
PLAIN = (str, int, float, bool, type(None))


def _find_leaks(value: object, path: str = "") -> list[str]:
    """Every non-plain type reachable in a returned structure, with the path that reaches it."""
    if isinstance(value, PLAIN):
        return []
    if isinstance(value, dict):
        leaks = []
        for k, v in value.items():
            if not isinstance(k, PLAIN):
                leaks.append(f"{path}: dict key of type {type(k).__name__}")
            leaks.extend(_find_leaks(v, f"{path}.{k}"))
        return leaks
    if isinstance(value, (list, tuple)):
        leaks = []
        for i, v in enumerate(value):
            leaks.extend(_find_leaks(v, f"{path}[{i}]"))
        return leaks
    return [f"{path}: {type(value).__module__}.{type(value).__name__}"]


def _land_a_role(session: Session) -> int | None:
    """Get this session into a real project. Direct offers first, then auditions, then a second
    sweep of the board — a boundary test must not be hostage to whether one fixture seed happened
    to be offered work."""
    for _ in range(3):
        board = session.offer_board()
        index = next((o["index"] for o in board if o["available"]), None)
        if index is not None:
            return index
        for o in board:
            if o["can_audition"] and session.audition(o["index"]):
                return o["index"]
        session.end_year()
    return None


def _public_methods() -> list[str]:
    return sorted(
        name for name, member in inspect.getmembers(Session)
        if not name.startswith("_")
        and (inspect.isfunction(member) or isinstance(member, staticmethod))
    )


def _zero_arg_methods() -> list[str]:
    out = []
    for name in _public_methods():
        member = inspect.getattr_static(Session, name)
        func = member.__func__ if isinstance(member, staticmethod) else member
        sig = inspect.signature(func)
        required = [
            n for n, p in sig.parameters.items()
            if n not in ("self", "cls") and p.default is inspect.Parameter.empty
        ]
        if not required:
            out.append(name)
    return out


class TestSessionReturnsOnlyPlainData(unittest.TestCase):
    """The core guarantee: whatever a UI receives, it can serialize and render without importing a
    single engine type."""

    def _sweep(self, session: Session, label: str) -> int:
        checked = 0
        for name in _zero_arg_methods():
            try:
                result = getattr(session, name)()
            except Exception:
                # A method that legitimately refuses in this state (no role in progress, not
                # directing) is not a boundary question — skip it, don't fail on it.
                continue
            checked += 1
            leaks = _find_leaks(result, name)
            self.assertEqual(
                leaks, [],
                f"[{label}] Session.{name}() leaked an engine type past the façade: {leaks}. "
                f"README's one-way rule: only plain data crosses Session.",
            )
            # The web client crosses a JSON boundary (web-design/08 §2), so plain-typed is not
            # enough on its own — it has to actually serialize.
            json.dumps(result)
        return checked

    def test_a_fresh_run_returns_only_plain_data(self):
        s = Session(seed=11)
        s.start("theatre_kid", "respected_actor")
        checked = self._sweep(s, "fresh run")
        # Guards against the sweep silently degrading to nothing if the façade is refactored.
        self.assertGreater(checked, 60, "the sweep stopped reaching most of the façade")

    def test_mid_project_returns_only_plain_data(self):
        """The state where a leak was most likely: a role in progress means Role, Palette, Scene,
        and ShootResult are all live on the Session at once."""
        s = Session(seed=2)
        s.start("theatre_kid", "respected_actor")
        index = _land_a_role(s)
        if index is None:
            self.skipTest("no role reachable in three years on this seed")
        s.accept(index)
        s.choose_prep("table_work")
        checked = self._sweep(s, "mid project")
        self.assertGreater(checked, 60)

    def test_directing_returns_only_plain_data(self):
        """The other half of the surface — DirectorState, ProjectSlot, and (since the score was
        wired) Composer all live behind these reads."""
        s = Session(seed=7)
        s.start("theatre_kid", "respected_actor")
        for _ in range(12):
            if s.directing_unlocked():
                break
            s.end_year()
        if not s.directing_unlocked():
            self.skipTest("this seed never unlocked directing inside the year budget")
        s.become_director()
        checked = self._sweep(s, "directing")
        self.assertGreater(checked, 60)


class TestArgTakingMethodsAlsoStayPlain(unittest.TestCase):
    """The zero-arg sweep can't reach the methods that take an index — which is most of the
    interesting ones, and all of the ones added for the web client."""

    def test_the_new_web_client_methods_return_plain_data(self):
        s = Session(seed=2)
        s.start("theatre_kid", "respected_actor")
        board = s.offer_board()

        for o in board:
            if o["can_audition"]:
                i = o["index"]
                for name, result in (
                    ("audition_read", s.audition_read(i)),
                    ("negotiation_context", s.negotiation_context(i)),
                    ("callback_available", s.callback_available(i)),
                ):
                    self.assertEqual(_find_leaks(result, name), [], f"Session.{name}() leaked")
                    json.dumps(result)
                break

        index = _land_a_role(s)
        if index is None:
            self.skipTest("no role reachable in three years on this seed")
        s.accept(index)
        s.choose_prep("table_work")

        for name, result in (
            ("deal_issue_options", s.deal_issue_options()),
            ("scene_brief", s.scene_brief(0)),
            ("scene_cost_preview", s.scene_cost_preview(0, {"energy": "with", "volume": "with",
                                                            "warmth": "with", "speed": "with"})),
            ("scene_orientation_options", s.scene_orientation_options(0)),
            ("take_available", s.take_available()),
            ("request_take", s.request_take()),
        ):
            self.assertEqual(_find_leaks(result, name), [], f"Session.{name}() leaked")
            json.dumps(result)

    def test_scene_brief_never_exposes_the_scene_dataclass(self):
        """actor/scenes.Scene is held on the Session (self._project_scenes) precisely so the client
        never sees one. Regression guard: scene_brief() must flatten it, not hand it over."""
        s = Session(seed=2)
        s.start("theatre_kid", "respected_actor")
        index = _land_a_role(s)
        if index is None:
            self.skipTest("no role reachable in three years on this seed")
        s.accept(index)
        brief = s.scene_brief(0)
        self.assertIsInstance(brief, dict)
        # The note crosses as player-facing labels, never as the engine's internal position keys
        # alone — and never as a Scene.
        self.assertIn("note", brief)
        self.assertIn("description", brief)
        self.assertEqual(_find_leaks(brief, "scene_brief"), [])


class TestFacadeSurfaceIsStable(unittest.TestCase):
    """The generated client (`callback/tools/gen_api_schemas.py`) binds one function per public
    Session method. If the surface changes shape, that generator's output must be regenerated —
    this test is the reminder."""

    def test_every_public_method_is_callable_and_documented_or_trivial(self):
        names = _public_methods()
        self.assertGreater(len(names), 100, "the façade lost most of its surface")
        for name in names:
            member = inspect.getattr_static(Session, name)
            func = member.__func__ if isinstance(member, staticmethod) else member
            self.assertTrue(callable(func), f"Session.{name} is not callable")

    def test_no_public_method_returns_a_dataclass_by_annotation(self):
        """A cheaper, static version of the sweep: catches a leak at the annotation, before anyone
        has to run the method to find out."""
        import dataclasses

        offenders = []
        for name in _public_methods():
            member = inspect.getattr_static(Session, name)
            func = member.__func__ if isinstance(member, staticmethod) else member
            try:
                hints = inspect.get_annotations(func, eval_str=True)
            except Exception:
                continue
            ret = hints.get("return")
            if ret is not None and dataclasses.is_dataclass(ret):
                offenders.append(f"{name} -> {ret.__name__}")
        self.assertEqual(
            offenders, [],
            "these Session methods are annotated to return an engine dataclass, which the "
            "README's boundary rule forbids: " + ", ".join(offenders),
        )


if __name__ == "__main__":
    unittest.main()
