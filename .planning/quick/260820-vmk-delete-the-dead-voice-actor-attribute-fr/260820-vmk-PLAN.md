---
task: 260820-vmk
type: quick
autonomous: true
files_modified:
  - callback/engine/actor/attributes.py
  - callback/engine/actor/offers.py
  - callback/engine/simulation/session.py
  - callback/engine/simulation/verify.py
  - callback/engine/simulation/_full_data_report.py
  - callback/engine/tests/test_formulas.py
---

<objective>
Delete the dead `voice` field from the actor `Attributes` dataclass
(`callback/engine/actor/attributes.py`) and remove every reference to it elsewhere in the engine.

Purpose: live playtesting via `Session` found `voice` is dead code. It's grouped in
`GATE_ATTRS = ("voice", "physicality", "look")`, meant to gate casting through
`hard_gate_penalty()` (`callback/engine/actor/offers.py`) against a `Role.requirements` dict, but
neither role generator ever populates `requirements` — `actor/offers.py:sample_role()` and
`simulation/full_career.py:offer_this_year()` (the one `Session` actually uses) both construct
every `Role` without setting `requirements`, so it defaults to `{}` and the gate penalty is always
0. This is a mechanical field deletion, not a design change — no other formula, default, or
behavior changes.

Output: `Attributes` has six fields (craft/instinct/presence/physicality/look/resilience), zero
remaining `voice`/`.voice` references to the `Attributes` field anywhere in `callback/engine/`, and
the full test suite passes with no regressions.
</objective>

<context>
Confirmed by reading the source and grepping `callback/engine/` for `voice` (case-insensitive)
before writing this plan — every touch point below is exhaustive; no other file constructs
`Attributes(voice=...)` or reads `.voice` off an `Attributes` instance.

**Explicitly OUT OF SCOPE — do not touch these, they only share the word "voice":**
- `simulation/session.py:334` — `ambition_options()`'s `("voice", "The Voice")` tuple. A distinct
  ambition key, unrelated to the `Attributes.voice` field.
- `awards/awards.py` — `VOICE_PERFORMANCE` award category (animation voice-acting Oscar-circuit
  equivalent). Unrelated subsystem.
- `actor/prep.py` — `PrepResult.removes_voice_gate` field and `resolve_prep()`'s
  `removes_voice = choice == DIALECT` local. This is dead in its own right (never read anywhere
  outside `prep.py` — confirmed by grep), but it never constructs or reads an `Attributes.voice`
  value; it's a separate boolean flag. Leave it alone — renaming/removing it is a separate
  decision, not part of this task.
- `actor/offers.py` comments at lines 36-39, 166, 188, 271 ("Animation — voice work, not a
  genre...", "a single animated film/voice gig...") — these describe animation/voice-*acting*
  project mechanics, not the `Attributes.voice` field.
- `actor/reception.py:45`, `leverage/merchandising.py:4`, `simulation/_franchises.py:283-289`,
  `simulation/_director.py:471`, `director/development.py:543`, `README.md:470`,
  `simulation/cli.py:435` — all unrelated prose/label uses of the word "voice".
- `tests/test_awards.py` — tests `VOICE_PERFORMANCE`, unrelated.

`callback/engine/simulation/_backgrounds.py` (`BACKGROUND_TABLE`) was checked and does **not**
construct `Attributes` with a `voice=` kwarg at all (only `craft`/`instinct`/`presence`/
`resilience` are set there, so `voice` — and now the removed field — was already implicitly
defaulted). No edit needed there.

`GATE_ATTRS` itself is declared in `attributes.py` and not referenced anywhere else in the
codebase (confirmed by grep) — dropping `"voice"` from the tuple is a self-contained edit.
</context>

<tasks>

<task type="auto">
  <name>Task 1: Remove the `voice` field from `Attributes` and its docstring/comment mentions</name>
  <files>callback/engine/actor/attributes.py, callback/engine/actor/offers.py, callback/engine/simulation/session.py</files>
  <action>
In `callback/engine/actor/attributes.py`:
- Module docstring (top of file): change "the actor's seven 0-100 attributes" to "the actor's six
  0-100 attributes", and change the line "Voice, Physicality, Look are \"gates\": they decide what
  roles are reachable at all and never" to "Physicality and Look are \"gates\": they decide what
  roles are reachable at all and never" (drop "Voice," and fix the resulting grammar).
- `GATE_ATTRS = ("voice", "physicality", "look")` becomes `GATE_ATTRS = ("physicality", "look")`.
- Remove the `voice: float = 50.0` field from the `Attributes` dataclass body entirely (keep
  craft/instinct/presence/physicality/look/resilience in their existing order).
- In `age_decay()`, remove the line `voice=self.voice - (1.0 if age > 60 else 0.0),` entirely,
  keeping the `presence=...` and `physicality=...` lines as they are. The docstring above
  `age_decay()` ("Craft, Instinct, and Resilience have no stated decay curve and are left
  untouched.") needs no change — it never mentioned Voice.

In `callback/engine/actor/offers.py`, on the `Role.requirements` field (currently `requirements:
dict[str, float] = field(default_factory=dict)  # subset of voice/physicality/look`), change the
trailing comment to `# subset of physicality/look`.

In `callback/engine/simulation/session.py`, in `Session.start()`'s docstring, change "a dict of
`Attributes` field names (craft/instinct/presence/voice/physicality/look/resilience) to override"
to "a dict of `Attributes` field names (craft/instinct/presence/physicality/look/resilience) to
override" (drop `voice/`).

Do not touch `ambition_options()`'s `("voice", "The Voice")` tuple in this same file — see
`<context>` above.
  </action>
  <verify>
    <automated>python3 -m unittest discover callback/engine/tests -p "test_formulas.py" 2>&1 | tail -15</automated>
  </verify>
  <done>`Attributes` has exactly six fields (craft/instinct/presence/physicality/look/resilience), `GATE_ATTRS == ("physicality", "look")`, `age_decay()` no longer references `.voice`, and `test_formulas.py` still imports/runs cleanly (its one `voice=`-using test is fixed in Task 3, so this run may still show that one pre-existing failure until Task 3 lands — confirm no *new* failures beyond that single expected one).</done>
</task>

<task type="auto">
  <name>Task 2: Remove `voice=` kwargs and comment mentions from balance-tooling modules</name>
  <files>callback/engine/simulation/verify.py, callback/engine/simulation/_full_data_report.py</files>
  <action>
In `callback/engine/simulation/verify.py`'s `_sample_actor()`, remove the line
`voice=clamp(rng.gauss(58, 20), 0, 100),` from the `Attributes(...)` construction, leaving
craft/instinct/presence/physicality/look/resilience as the remaining six kwargs in their existing
order.

In `callback/engine/simulation/_full_data_report.py`'s `run()`, inside the `if max_stats:` block:
remove `voice/` from the comment "Attributes (craft/instinct/presence/voice/" so it reads
"Attributes (craft/instinct/presence/" (the comment continues onto the next line with
"physicality/look/resilience) and DirectorAttributes..." unchanged). In the `Attributes(...)`
construction on the next line, remove `voice=100.0, ` so it reads `craft=100.0, instinct=100.0,
presence=100.0, physicality=100.0, look=100.0, resilience=100.0,`.
  </action>
  <verify>
    <automated>python3 -c "import ast; [ast.parse(open(f, encoding='utf-8').read()) for f in ['callback/engine/simulation/verify.py', 'callback/engine/simulation/_full_data_report.py']]; print('OK')"</automated>
  </verify>
  <done>Neither file constructs `Attributes(voice=...)` or mentions `voice` in a comment describing `Attributes`' fields; both files still parse as valid Python.</done>
</task>

<task type="auto">
  <name>Task 3: Fix the one test using `voice`, then confirm the full suite is clean</name>
  <files>callback/engine/tests/test_formulas.py</files>
  <action>
In `callback/engine/tests/test_formulas.py`'s `test_fit_score_never_negative` (in the fit-score
test class alongside `test_perfect_persona_match_scores_higher_than_mismatch` etc.), read the test
in full first to confirm its intent: it constructs an `Attributes` with all gate attributes at 0,
a `Role` with matching `requirements` demanding 80 on those same gates plus a large age mismatch
(`char_age=90`, `your_age=20`), and asserts `fit_score(...)` still clamps to `>= 0.0` despite the
combined penalty being far larger than 100. Change `attrs = Attributes(voice=0, physicality=0,
look=0)` to `attrs = Attributes(physicality=0, look=0)`, and change `role = self._role(char_age=90,
requirements={"voice": 80, "physicality": 80})` to `role = self._role(char_age=90,
requirements={"physicality": 80, "look": 80})`. This keeps the test exercising
`hard_gate_penalty()` across both remaining `GATE_ATTRS` entries (physicality and look) at their
full combined weight, preserving the real gate behavior the test covers — do not simply drop an
assertion.

Then grep the whole `callback/engine/` tree once more for a case-insensitive whole-word `voice` to
confirm every remaining hit is one of the out-of-scope items listed in `<context>` (ambition key,
`VOICE_PERFORMANCE`, `removes_voice_gate`, or unrelated prose) and not a leftover `Attributes.voice`
reference.

Finally run the full test suite from the repo root to confirm zero regressions.
  </action>
  <verify>
    <automated>python3 -m unittest discover callback/engine/tests 2>&1 | tail -15</automated>
  </verify>
  <done>Full suite passes with zero failures/errors; `test_fit_score_never_negative` still meaningfully exercises `hard_gate_penalty()` across physicality and look; a repo-wide grep for `voice` under `callback/engine/` turns up only the out-of-scope items documented in `<context>` — no remaining `.voice`, `voice=`, or `"voice"` reference tied to the `Attributes` field.</done>
</task>

</tasks>

<verification>
Run `python3 -m unittest discover callback/engine/tests` (or `python -m unittest discover
callback/engine/tests` if `python3` isn't on PATH) from the repository root
(`C:/Users/warfr/callbackgame`) and confirm the full suite passes with zero failures/errors. If
`PYTHONPATH` is needed for module resolution, set it to the repo root. Manually confirm
`Attributes` now has exactly six fields and that `dataclasses.fields(Attributes())` no longer
includes `voice`.
</verification>

<success_criteria>
- `Attributes` (`callback/engine/actor/attributes.py`) has six fields: craft, instinct, presence,
  physicality, look, resilience — no `voice`.
- `GATE_ATTRS == ("physicality", "look")`.
- `Attributes.age_decay()` no longer references `.voice`.
- No file under `callback/engine/` constructs `Attributes(voice=...)` or reads `attrs.voice`.
- `Role.requirements`' comment, `Session.start()`'s docstring, and the `_full_data_report.py`
  max-stats comment no longer list "voice" among `Attributes` fields.
- `test_formulas.py`'s `test_fit_score_never_negative` still meaningfully tests
  `hard_gate_penalty()` (now across physicality/look only), not weakened or deleted.
- Ambition key `"voice"`/"The Voice", `awards.VOICE_PERFORMANCE`, and `prep.py`'s
  `removes_voice_gate` are untouched — confirmed still present and unmodified.
- Full `callback/engine/tests` suite passes with zero failures/errors.
</success_criteria>

<output>
Create `.planning/quick/260820-vmk-delete-the-dead-voice-actor-attribute-fr/260820-vmk-SUMMARY.md` when done.
</output>
