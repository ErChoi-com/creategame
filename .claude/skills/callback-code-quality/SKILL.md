---
name: callback-code-quality
description: How to run and act on Callback's code-quality ratchet. Use before handing off any engine change, when `npm run quality` or `npm run handoff` fails or reports, when asked to check code quality, lock in a lower baseline, waive a finding, or test changed code with mutation or property tests.
---

# Code-quality ratchet

`engine/quality_baseline.json` holds a ceiling for every (file, rule) count. A change may lower a count, never raise one. A file the baseline has never seen starts at zero. The rules and the reasons for them are in `engine/docs/CODING_STANDARDS.md`. Root-cause fixes and no shortcuts are in `.claude/CLAUDE.md`; they apply here too.

## Run it
All commands run from `engine/`.

| Command | Does |
|---|---|
| `npm run quality` | Check against the baseline. |
| `npm run quality -- --report` | List every finding as file:line, not only what rose. |
| `npm run quality -- --only dead,names` | Check only those families. |
| `npm run quality -- src/actor` | Check only those paths. |
| `npm run quality -- --list-rules` | List every rule and its family. |
| `npm run handoff` | Ratchet plus the tests for the files you changed. Run it before saying a change is done. |

Families: `hygiene`, `layering`, `invariants`, `names`, `dead`, `design`.

## Read the result
| Exit | Means | Do |
|---|---|---|
| 0 | Nothing rose. | Say which counts fell, if any. Locking them in is the user's call. |
| 1 | A count rose. | Fix the code you changed until it is back under the ceiling. |
| 2 | A checker could not run. | Its family was skipped. Do not call the code clean. Say which one and why. |

Zero-tolerance rules (such as `layering.up`) can never rise, even with `--allow-increase`. A rise there is a bug, not a trade-off.

## Fix a rise
- Fix only what your change introduced. Do not clean up other findings on the side.
- Fix the cause, the way `.claude/CLAUDE.md` asks. Do not split a function or rename a thing just to drop a count.
- A waiver is for one finding you believe is wrong: `// quality: allow RULE (reason)` on that line. The reason is required. Never use a waiver to hide a rise.
- A rule that is wrong everywhere is a question for the user, not a waiver.
- Dead-code findings: use the `callback-dead-code` skill. Design and layering findings: use `callback-structure-review`.

## The baseline
- Run `--update` only when the user asks. It lowers ceilings to today's counts and never raises one.
- Run `--update --allow-increase` only when the user asks, and say why each count rose in the commit.
- Never edit or delete `quality_baseline.json` by hand.
- A tool or TypeScript upgrade can shift counts. Mention it; do not chase it.

## Test the changed code
- `npm run mutate -- <file> --tests <test> [--lines a-b] [--max-mutants N]` mutates the code and runs the tests. Read each surviving mutant: is it a missing test, or a change that makes no difference? Do not write a test only to kill a mutant.
- Where a rule should hold for every input (money never goes negative, a meter stays in range), use the templates in `engine/test/properties.ts`.
- Find the tests for a file with the callback-dev `tests_for` tool.

## Limits
- The checks report. They never edit code. Do not add autofix, git hooks or pre-commit installs unless the user asks.
- Commit only when asked.
