## Project

**Callback — Playtest & Balance Pass**

Callback is a Hollywood career-simulation game: a Python engine (`callback/engine/`) driven by
design docs in `callback/docs/design/part-00` … `part-16`, plus a CLI prototype and a Vite/React
web client (`callback/web/client/`). The engine exists and is covered by ~900 tests. This project
is a playtesting and balance-tuning pass, not a feature build: exercise every gameplay option,
find where builds are weak/boring/dominant/dead-ended, and tune values until many playstyles
produce distinct, engaging career arcs.

**Core value:** no path strictly best, no path a dead end.

## Hard constraints

1. **Dependency direction is one-way**: `core` → `actor`/`director` → other packages → `simulation`.
   `core` imports nothing from the package; `actor` imports only `core`; `simulation` composes
   public functions only, never another package's internals.
2. **No engine dataclasses past `Session`**: `Role`, `ActorState`, `ReceptionResult`,
   `StandingModel` etc. must never reach `cli.py` or the web client. Plain data across that seam —
   strings, numbers, small dicts/tuples. New player-facing feature ⇒ new `Session` method.
3. **Frozen dataclasses + `dataclasses.replace`**: state is immutable; never mutate fields.
   `Meter`/`StandingModel` are the exception — `.copy()` first for functional updates.
4. **Design-doc traceability**: every module docstring cites its design-doc section, and every
   tuning change traces to one — either the code drifted from the doc, or the doc gets updated.

Also: stdlib only (no third-party Python deps), all randomness through an explicitly passed
`random.Random`, no new logging or exception frameworks, `from __future__ import annotations` at
the top of every module.

**Guiding priority when tuning:** an immersive, believable Hollywood career beats a flat stat curve.

## Commands

```bash
python -m unittest discover callback/engine/tests   # ~900 tests, ~4.5 min
python -m callback.engine.simulation.cli --auto --seed=7
python -m callback.engine.simulation.verify         # stats vs design/part-14 targets
```

## Where things are

`callback/engine/README.md` is the full architecture reference — read it when you need the map.
Short version: `core/` (Meter, StandingModel, Stage protocol), `actor/` and `director/` (the two
careers), `rolodex`/`leverage`/`life`/`world`/`genre`/`studio`/`awards` (subsystems),
`simulation/` (wiring: `career.py`, `full_career.py`, `session/`, `cli.py`, `_*.py` glue).

`simulation/session/` is the player-facing façade — a thin `Session` composed of seven domain
mixins (`_casting`, `_project`, `_release`, `_leverage`, `_directing`, `_life`, `_year`), with
shared constants in `_base.py`. Add a player-facing method to the mixin that owns the domain.
`callback/tools/gen_api_schemas.py` regenerates the web client's typed binding from that surface —
rerun it after changing any public method signature.

## Conventions

`snake_case` modules named for the domain concept; `_`-prefixed for internal glue.
`UPPER_SNAKE_CASE` constants tied to a design-doc section. `PascalCase` classes; state objects
suffixed `State`. Fully-qualified imports (`from callback.engine.actor.offers import Role`) — no
relative imports anywhere. Tests are `tests/test_<behavior>.py`, grouped by behavior under test,
with comments naming the bug each regression test guards.

Errors: `ValueError` for invalid domain input at API boundaries; otherwise prefer defensive math
(`core.util.clamp`, guard branches) over raising. No custom exception hierarchy.

## Not part of this system

`main.js` / `index.html` at the repo root are an unrelated Three.js scaffold. Ignore them.

## GSD Workflow Enforcement

Route work through a GSD command so planning artifacts stay in sync: `/gsd-quick` for small fixes
and docs, `/gsd-debug` for investigation, `/gsd-execute-phase` for planned phase work. Do not make
direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.

## Developer Profile

> Not yet configured. Run `/gsd-profile-user`.
> Managed by `generate-claude-profile` — do not edit manually.
