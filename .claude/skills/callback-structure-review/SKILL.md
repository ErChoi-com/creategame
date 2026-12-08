---
name: callback-structure-review
description: How to review the structure of Callback engine code and propose refactors. Use when asked to review a module or folder's design, when the `layering` or `design` family of `npm run quality` reports something, or before a refactor that moves, splits or merges engine code.
---

# Structure review

Review with measured evidence, then propose small, scoped fixes. Report; do not rewrite unless the user asks. For the user's own reasons about structure, read the `callback-architecture` skill.

## 1. Measure
From `engine/`:
- `npm run quality -- --only layering,design --report` for the findings, file:line.
- `npm run dep-graph` for who imports whom.
- callback-dev MCP tools: `repo_map` for the areas, `outline` for a file's shape, `imports` for its imports and importers, `tests_for` for what covers it. Grep only when they cannot answer.

## 2. Read before judging
Read the code behind each number with `read_lines`. A long flat table of data is not the same problem as a function that branches on many unrelated concerns. A big file can be big for a good reason.

## 3. What matters most here
In order:
1. **The fix belongs in the shared rule.** Look for the same logic copied in several places, or a special case added for one caller. The fix goes in the one shared function, once.
2. **Imports go one way.** `core` -> `actor`/`director` -> the other packages -> `game` (the simulation). The order is the `RANK` in `engine/test/layering.test.ts`. A lower package importing a higher one is a zero-tolerance `layering.up` finding.
3. **Engine state stops at the session.** Engine classes and state types never reach the web client or the MCP replies. Plain data crosses that seam. A new player feature means a new session method.
4. **It holds for a full world and a whole career.** Look for work that grows with every person or film: scans of the whole world each turn, lists that only grow, repeated lookups that should be an index.
5. **Each area owns its own rules.** Actor code does not decide world events or film quality.
6. **State does not change in place.** Each step makes a new copy.

Other signals, such as long functions, too many exports, and growing `if kind ===` ladders, matter only where they block change.

## 4. Report
For each finding worth acting on: file and line, the evidence, which rule above it breaks, and the smallest fix. Rank by how often the code changes and how much it gets in the way, not by raw counts. Say what to leave alone and why.

## Limits
- Propose; refactor only when asked. One responsibility per change, with `npm run handoff` passing before and after.
- Do not rename public functions, change signatures others use, or move files as a side effect.
- Do not change thresholds in `engine/scripts/code_quality.ts` to make a file pass.
- Every module keeps its header citing the design-doc section.
- Commit only when asked.
