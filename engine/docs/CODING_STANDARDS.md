# Coding standards: the quality ratchet

`scripts/code_quality.ts` checks the engine's code against the rules below. It runs with `npm run quality`
(in `engine/`) and in CI. It reports; it never edits code.

## How the ratchet works

`quality_baseline.json` holds a ceiling for every (file, rule) pair: how many findings that file may have for that
rule. A change may lower a count or keep it the same. It may never raise one. A file the baseline has never seen
has a ceiling of zero, so new code starts clean.

There are two kinds of rule:

- **Zero tolerance.** The count can fall but never rise, even with `--allow-increase`. Today every
  zero-tolerance rule sits at zero, so any hit fails the check.
- **Ratchet.** Old code may keep what it has; nothing may grow. Fix one and lower the ceiling with `--update`.

**Moved code keeps its ceiling.** Splitting or renaming a file moves its findings to a path the baseline has
never seen. On a whole-repo run (no paths, no `--only`, every family ran), a new path may take up to what the same
rule freed elsewhere in that run, so a rule's total still cannot rise. The run prints
`MOVED n RULE to path (from ...)`, and `--update` writes the moved ceiling into the baseline. Zero-tolerance rules
never move: they have no ceiling to move.

Exit codes: `0` nothing rose, `1` a count rose (each printed as `ROSE file rule was -> now`), `2` a family could not
run (it is skipped, never reported clean) or the arguments were wrong.

## Commands

Run in `engine/`:

| Command | What it does |
|---|---|
| `npm run quality` | Check every family against the baseline. |
| `npm run quality -- --report` | Also list every finding as `file:line rule note`. |
| `npm run quality -- --list-rules` | Print every rule: id, zero tolerance or ratchet, what it checks. |
| `npm run quality -- --only hygiene,design` | Run only these families. |
| `npm run quality -- src/game scripts/fuzz.ts` | Judge only these paths (files or folders, relative to `engine/`). |
| `npm run quality -- --update` | Lower the baseline to today's counts. Never raises a ceiling. |
| `npm run quality -- --update --allow-increase` | Also raise ratchet ceilings. Say why in the commit message. |

A narrowed run (`--only` or paths) compares and updates only what it covers; the rest of the baseline is left
alone. With no baseline at all, record one with `--update` on a whole run.

Scanned: tracked and untracked (not ignored) files under `src`, `mcp`, `scripts`, `test` and `tools`, with the
extensions `.ts .mts .mjs .js .json .md .sql`. This doc (`docs/`) is not scanned.

## The rules

### hygiene: every scanned file, zero tolerance

| Rule | Checks | Why here |
|---|---|---|
| `hygiene.bom` | The file starts with a UTF-8 byte-order mark. | Node, git diffs and JSON parsers treat the mark as a stray character. |
| `hygiene.eol` | One file mixes line endings. | A mixed file makes noisy diffs and breaks line-based tools. Judged on the committed copy: `core.autocrlf` rewrites working copies on Windows, and git normalizes them back on add (see `.gitattributes`). An untracked file is judged on its working copy. |
| `hygiene.invisible` | A zero-width or direction-control character: U+200B to U+200F, U+202A to U+202E, U+2066 to U+2069, or U+FEFF past the first character. | These hide text or reorder how code reads on screen ("Trojan Source"), so what a reviewer sees is not what runs. |
| `hygiene.mojibake` | Text decoded in the wrong encoding (UTF-8 read as cp1252 or latin-1, such as `\u00c3\u00a9` for an e-acute) or invalid UTF-8 (U+FFFD). | Names, reviews and trade news are player-facing text; a bad save or paste shows up in the game. |

Write such characters as escapes (`'\u202e'`) when code needs them, never as the raw character.

### names: code files, zero tolerance

| Rule | Checks | Why here |
|---|---|---|
| `names.path` | A home-folder path (`C:\Users\...`, `/home/...`, `/Users/...`) or a scratch sim kept outside the repo (`../sim-*.ts`). | It only works on one machine and leaks who wrote it. |

### layering: `src/`, zero tolerance

| Rule | Checks | Why here |
|---|---|---|
| `layering.up` | An import that points up or across the layer ranks of `test/layering.test.ts` (from `tools/dependency_graph.ts`). | Dependencies run one way; a lower layer that reaches up makes a cycle and hides who owns a rule. |
| `layering.node` | A `node:` import or `require(` in `src/`. | The simulation runs in the browser as well as in Node. |

### invariants: `src/`, zero tolerance

Found in the parsed code, so comments and strings never count.

| Rule | Checks | Why here |
|---|---|---|
| `invariants.random` | `Math.random`. | All randomness goes through the `Rng` passed in. One seed must replay the same career, and a save must reload to the same world. |
| `invariants.clock` | `Date.now`, `new Date`, `performance.now`. | The wall clock differs on every run, so it breaks replays and saves the same way. Game time is the game's own calendar. |
| `invariants.console` | Any `console.` call. | The engine reports through its return values; the CLI, MCP servers and web client decide what to print. |

### dead: ratchet

| Rule | Checks | Why here |
|---|---|---|
| `dead.orphan` | An export nothing uses (`tools/audit_orphans.ts`). | Unused code still has to be read and kept working. Check with the `callback-dead-code` skill before removing one. |

### design: code outside `test/`, ratchet

| Rule | Checks | Why here |
|---|---|---|
| `design.file-length` | A file over 800 lines counts 1, and 1 more for each further 400. | Each area owns its own rules in its own compartment; one huge file holds too many. |
| `design.function-length` | A function over 80 lines. | Long functions hide several jobs; split them where the jobs part. |
| `design.exports` | Each export past the 25th in one file. | A file with that many exports is really several modules. |
| `design.complexity` | A function whose cyclomatic complexity is over 15. Counted as 1, plus one for each `if`, `?:`, `for`, `for-in`, `for-of`, `while`, `do`, `case`, `catch`, `&&`, `\|\|`, `??` and their `=` forms. A nested function is counted on its own. Optional chaining and default values do not count. | Each branch is a path to test; past 15 a function is hard to read and to cover. |
| `design.params` | A function with more than 8 parameters. | Pass an options object or a state value instead; long positional lists get swapped by mistake. |
| `design.module-state` | In `src/` only: each top-level `let` or `var`, and each top-level `const` array, object, `Map` or `Set` (not `as const`) that a function mutates (`set`, `add`, `delete`, `push`, `sort`, an assignment to a member, `++`, the `delete` operator, and similar). | State is frozen and passed along. Hidden module state survives between games, is missed by saves and makes two runs of one seed differ. A cache keyed by its inputs is the usual honest exception: waive it with the reason. |

## Waivers

A line that is right as written can waive a rule with a comment on that same line:

```ts
const started = Date.now(); // quality: allow invariants.clock (timing a debug dump, never saved)
```

- The waiver names the rule id; it waives only the rules it names (`quality: allow design.complexity, design.params (reason)`).
- The reason in parentheses is required. A waiver with no reason, or `()`, waives nothing.
- It must be on the line the finding reports (`--report` shows it). For a function rule that is the function's first line.

Waive only what is deliberate. If the code can be fixed, fix it.

## Changing the rules

- Every rule lives in `RULES` in `scripts/code_quality.ts`: its id (`family.name`), whether it is zero tolerance,
  and one line saying what it checks. `--list-rules` prints that table. A new family also needs a runner in
  `RUNNERS`.
- Add a test to `test/code_quality.test.ts` that plants a sample and sees the rule fire.
- Add the rule to this file, with why it matters for this repo.
- Record its current counts: `npm run quality -- --update --allow-increase`, and say in the commit what the new
  ceilings are. A new zero-tolerance rule must start at zero; fix or waive the hits first.
- Renaming a rule id drops its old ceilings: re-record the baseline in the same commit.
- Changing a threshold changes what counts; re-record the same way and say why.
