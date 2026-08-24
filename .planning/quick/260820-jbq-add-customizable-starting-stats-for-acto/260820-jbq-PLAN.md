---
task: 260820-jbq
type: quick
autonomous: true
files_modified:
  - callback/engine/simulation/session.py
  - callback/engine/simulation/_director.py
  - callback/engine/tests/test_session.py
  - callback/engine/tests/test_director_mode.py
---

<objective>
Let a caller optionally override starting Attributes (actor track) at `Session.start()` and
starting DirectorAttributes (director track) at `Session.become_director()`, so a hand-built test
character's exact starting stats can be reproduced across runs for balance analysis.

Purpose: today both tracks' starting stats are fully fixed — the actor's `Attributes` come only
from `BACKGROUND_TABLE` (`callback/engine/simulation/_backgrounds.py`) keyed on the chosen
background, and the director's `DirectorAttributes` are always `DirectorAttributes()`'s bare
defaults (all 50.0) via `new_director_state()`. There is no override path for either.

Output: `Session.start()` gains an optional `actor_attrs: dict[str, float] | None = None` kwarg;
`Session.become_director()` gains an optional `director_attrs: dict[str, float] | None = None`
kwarg. Both accept plain dicts of field-name -> value (never an engine dataclass) per CLAUDE.md's
"no engine dataclass may leak past Session" rule, are reused through the existing `.clamped()`
bound-checking path (no second, unbounded stat path), and are fully backward compatible — omitting
the kwarg reproduces today's behavior exactly.
</objective>

<context>
This is a playtesting/balance-tooling addition, not a feature specified anywhere in
`callback/docs/design/`. Do not fabricate a design-doc section reference in any new docstring —
follow the existing "Not a design-doc-spec implementer" phrasing already used in
`callback/engine/simulation/_decision_coverage.py` and `callback/engine/simulation/_balance_analysis.py`.

Current construction paths (already confirmed by reading the source):
- `callback/engine/actor/attributes.py` — `Attributes` is `@dataclass(frozen=True)` with fields
  craft/instinct/presence/voice/physicality/look/resilience (all default 50.0) and a `.clamped()`
  method that clamps every field to `[0.0, 100.0]` via `core.util.clamp`.
- `callback/engine/simulation/_backgrounds.py` — `BACKGROUND_TABLE` maps a background key to
  `(name, tagline, Attributes(...), MoneyState | None)`.
- `callback/engine/simulation/session.py:308` — `Session.start(self, background_key, ambition_key)`
  pulls `attrs` from `BACKGROUND_TABLE`, builds `state` via `new_full_state(...)`, then does
  `state = replace(state, actor=replace(state.actor, attrs=attrs.clamped()))`.
- `callback/engine/director/attributes.py` — `DirectorAttributes` is `@dataclass(frozen=True)`
  with fields vision/command/craft/taste/efficiency (all default 50.0) and its own `.clamped()`.
- `callback/engine/simulation/_director.py:361` — `new_director_state() -> DirectorState: return
  DirectorState(standing=new_standing_model())`, relying on `DirectorState.attrs`'s own dataclass
  default (`DirectorAttributes()`). `DirectorAttributes` is already imported at the top of this
  module (alongside `perceived_script_quality`).
- `callback/engine/simulation/session.py:1611` — `Session.become_director(self)` guards against
  double-entry, then does `self.state = replace(self.state, director=new_director_state())`.

Existing test conventions confirmed by reading `callback/engine/tests/test_session.py` and
`callback/engine/tests/test_director_mode.py`: both files already reach directly into
`session.state.actor.*` / `session.state.director.*` for whitebox assertions and setup (this is
established practice, not a boundary violation — the restriction is on `cli.py`, not test code).
`Session.start()` calls live in `TestCharacterCreation`; `Session.become_director()` calls live in
`TestSessionDirectorIntegration` in `test_director_mode.py`.
</context>

<tasks>

<task type="auto">
  <name>Task 1: Add `_with_attr_overrides` helper and wire actor overrides into `Session.start()`</name>
  <files>callback/engine/simulation/session.py</files>
  <action>
Change the dataclasses import at the top of the file from `from dataclasses import replace` to
`from dataclasses import fields, replace`.

Add a new private module-level helper function `_with_attr_overrides(base, overrides)` placed
immediately before `class Session:` (after the existing `DIRECTOR_ATTACH_CHANCE` constant and its
comment, following the same "private helper before the class" pattern already used by
`_typecasting_note` earlier in the file). Give it a docstring stating this is a playtesting/
balance-tooling addition — not a design-doc-spec feature — matching the "Not a design-doc-spec
implementer" phrasing already used in `simulation/_decision_coverage.py` and
`simulation/_balance_analysis.py`. Behavior: if `overrides` is falsy (`None` or an empty dict),
return `base.clamped()` unchanged — today's exact behavior, no override applied. Otherwise compute
`valid = {f.name for f in fields(base)}`, compute `unknown = sorted(set(overrides) - valid)`, and
if `unknown` is non-empty raise `ValueError(f"unknown attribute override key(s): {unknown}")` per
CLAUDE.md's convention of raising `ValueError` with an f-string identifying the bad value at API
boundaries. Otherwise return `replace(base, **overrides).clamped()` — reusing the dataclass's own
existing `.clamped()` so overrides go through the exact same `[0.0, 100.0]` bound as
background-driven construction, never a second unbounded path.

Modify `Session.start(self, background_key: str, ambition_key: str)` (line ~308) to
`Session.start(self, background_key: str, ambition_key: str, actor_attrs: dict[str, float] | None
= None) -> str:`. Add a short docstring noting `actor_attrs` is an optional playtesting/
balance-tooling override — a dict of `Attributes` field names (craft/instinct/presence/voice/
physicality/look/resilience) to override — layered onto the chosen background's own starting
`Attributes`; `None` (the default) is exactly today's background-driven behavior. Replace the
existing line `state = replace(state, actor=replace(state.actor, attrs=attrs.clamped()))` with two
lines: `attrs = _with_attr_overrides(attrs, actor_attrs)` followed by `state = replace(state,
actor=replace(state.actor, attrs=attrs))`. Leave the `money` handling below it untouched.
  </action>
  <verify>
    <automated>python3 -m unittest discover callback/engine/tests -p "test_session.py" 2>&1 | tail -5</automated>
  </verify>
  <done>All pre-existing tests in `test_session.py` still pass unchanged (no `actor_attrs` argument means byte-identical behavior to before); `Session.start()` accepts an optional `actor_attrs` dict and applies it via `_with_attr_overrides` when provided.</done>
</task>

<task type="auto">
  <name>Task 2: Wire director attribute overrides into `new_director_state()` and `Session.become_director()`</name>
  <files>callback/engine/simulation/_director.py, callback/engine/simulation/session.py</files>
  <action>
In `callback/engine/simulation/_director.py`, change `new_director_state()` (currently `def
new_director_state() -> DirectorState: return DirectorState(standing=new_standing_model())`) to
accept an optional parameter: `def new_director_state(attrs: DirectorAttributes | None = None) ->
DirectorState:`. `DirectorAttributes` is already imported at the top of this module — no new
import needed here. Change the body to `return DirectorState(standing=new_standing_model(),
attrs=attrs if attrs is not None else DirectorAttributes())`, so a caller passing nothing (every
existing call site, including direct calls from `test_director_mode.py`) gets exactly today's
behavior. Add a short docstring noting this optional `attrs` param is
`Session.become_director()`'s playtesting/balance-tooling hook, not a design-doc-spec feature,
echoing the "Not a design-doc-spec implementer" phrasing used elsewhere in `simulation/`.

In `callback/engine/simulation/session.py`, add `from callback.engine.director.attributes import
DirectorAttributes` directly below the existing `from callback.engine.director.development import
DEV_ACTIONS, attach_star_favour_cost, momentum_band as director_momentum_band` import line. Modify
`Session.become_director(self)` (line ~1611) to `Session.become_director(self, director_attrs:
dict[str, float] | None = None) -> str:`, adding a short docstring noting `director_attrs` is an
optional playtesting/balance-tooling override — a dict of `DirectorAttributes` field names
(vision/command/craft/taste/efficiency) — layered onto `DirectorAttributes()`'s own defaults;
`None` (the default) is exactly today's behavior. Inside the method, after the existing "already
directing" early-return guard, compute `attrs = _with_attr_overrides(DirectorAttributes(),
director_attrs)` (reusing the helper added in Task 1) and change `self.state = replace(self.state,
director=new_director_state())` to `self.state = replace(self.state,
director=new_director_state(attrs=attrs))`.
  </action>
  <verify>
    <automated>python3 -m unittest discover callback/engine/tests -p "test_director_mode.py" 2>&1 | tail -5</automated>
  </verify>
  <done>`new_director_state()` still returns default `DirectorAttributes()` (all 50.0) when called with no arguments — every existing direct caller in `test_director_mode.py` and `test_director_v10.py` continues to pass unchanged; `Session.become_director()` accepts an optional `director_attrs` dict and applies it via `_with_attr_overrides`.</done>
</task>

<task type="auto" tdd="false">
  <name>Task 3: Add tests for default behavior, override application, and clamping on both tracks</name>
  <files>callback/engine/tests/test_session.py, callback/engine/tests/test_director_mode.py</files>
  <behavior>
    - Test: `session.start(bg, amb)` with no `actor_attrs` leaves `session.state.actor.attrs` equal to the background's own clamped `Attributes` (unchanged default).
    - Test: `session.start(bg, amb, actor_attrs={...})` applies overridden fields, clamps out-of-range values to `[0.0, 100.0]`, and leaves non-overridden fields at the background's own values.
    - Test: `session.start(bg, amb, actor_attrs={"not_a_real_attr": 1.0})` raises `ValueError`.
    - Test: `session.become_director(director_attrs={...})` applies overridden fields, clamps out-of-range values, and leaves non-overridden fields at `DirectorAttributes()`'s own default of 50.0.
    - Test: `session.become_director(director_attrs={"not_a_real_attr": 1.0})` raises `ValueError`.
  </behavior>
  <action>
In `callback/engine/tests/test_session.py`'s `TestCharacterCreation` class, add three tests.
`test_start_without_actor_attrs_keeps_background_driven_stats`: import `BACKGROUND_TABLE` from
`callback.engine.simulation._backgrounds`, call `session.start("conservatory", "work")` with no
`actor_attrs`, and assert `session.state.actor.attrs == BACKGROUND_TABLE["conservatory"][2].clamped()`,
proving the default path is byte-identical to before. `test_start_applies_and_clamps_actor_attrs_override`:
call `session.start("conservatory", "work", actor_attrs={"craft": 150.0, "presence": 10.0})`, then
assert `session.state.actor.attrs.craft == 100.0` (clamped) and `session.state.actor.attrs.presence
== 10.0`, and that a non-overridden field (`instinct`) still equals the background's own clamped
value, proving overrides layer onto the background rather than replacing it wholesale.
`test_start_rejects_unknown_actor_attr_key`: inside `self.assertRaises(ValueError)`, call
`session.start("conservatory", "work", actor_attrs={"not_a_real_attr": 1.0})`.

In `callback/engine/tests/test_director_mode.py`'s `TestSessionDirectorIntegration` class, add two
tests. `test_become_director_applies_and_clamps_director_attrs_override`: call
`session.become_director(director_attrs={"vision": 150.0, "craft": 5.0})`, then assert
`session.state.director.attrs.vision == 100.0` (clamped) and `session.state.director.attrs.craft
== 5.0`, and that a non-overridden field (`command`) still equals `DirectorAttributes()`'s own
default of 50.0. `test_become_director_rejects_unknown_director_attr_key`: inside
`self.assertRaises(ValueError)`, call `session.become_director(director_attrs={"not_a_real_attr":
1.0})`.
  </action>
  <verify>
    <automated>python3 -m unittest discover callback/engine/tests 2>&1 | tail -10</automated>
  </verify>
  <done>All 5 new tests pass; the full suite (previously 117 tests) passes with zero regressions, confirming default (no-override) behavior for both `Session.start()` and `Session.become_director()` is unchanged from before this plan.</done>
</task>

</tasks>

<verification>
Run `python3 -m unittest discover callback/engine/tests` from the repository root and confirm the
full suite passes (117 pre-existing tests + 5 new tests, zero failures/errors). Manually confirm no
engine dataclass (`Attributes`, `DirectorAttributes`) is ever accepted from or returned to a caller
of `Session` — both new kwargs (`actor_attrs`, `director_attrs`) are plain `dict[str, float]`, and
`Session` constructs the real frozen dataclasses internally via `_with_attr_overrides`.
</verification>

<success_criteria>
- `Session.start()` accepts an optional `actor_attrs: dict[str, float] | None = None` kwarg that
  overrides the chosen background's starting `Attributes`, clamped to `[0.0, 100.0]`.
- `Session.become_director()` accepts an optional `director_attrs: dict[str, float] | None = None`
  kwarg that overrides `DirectorAttributes()`'s defaults, clamped to `[0.0, 100.0]`.
- Omitting either kwarg reproduces today's exact behavior (background table / bare defaults).
- An unknown override key raises `ValueError` naming the bad key(s) rather than silently ignoring
  it or raising a bare `TypeError`.
- No engine dataclass (`Attributes`, `DirectorAttributes`, `DirectorState`) crosses the `Session`
  boundary to/from a caller — only plain dicts of primitive values.
- New docstrings on `_with_attr_overrides`, `new_director_state`, `start()`, and `become_director()`
  are honest about this being playtesting/balance tooling, not a design-doc-spec feature, and do
  not fabricate a `design/part-NN` section reference.
- Full test suite passes (117 pre-existing + 5 new = 122 tests, zero failures).
</success_criteria>

<output>
Create `.planning/quick/260820-jbq-add-customizable-starting-stats-for-acto/260820-jbq-SUMMARY.md` when done.
</output>
