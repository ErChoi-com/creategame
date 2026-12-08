---
name: callback-dead-code
description: How to check whether Callback code is really unused before removing it. Use when `npm run audit:orphans` or the `dead` family of `npm run quality` reports something, when asked to find or remove dead code, or before deleting a function, export, table entry or MCP tool.
---

# Dead-code triage

A dead-code finding is a lead, not a verdict. Code can be reached by things a plain search misses. Prove it is unused before proposing to remove it.

## 1. List the leads
From `engine/`:
- `npm run quality -- --only dead --report` lists `dead.orphan` findings as file:line.
- `npm run audit:orphans -- --list` gives the same audit with more detail.

The audit does not count tests or comments as callers. A function only its own test calls is still a lead.

## 2. Check each lead
Use the callback-dev MCP tools first: `find_symbol` for the definition, `search_text` for the bare name across every file type, `imports` for who imports the file, `git_log` for recent history. Grep only when they cannot answer.

It is alive if any of these reach it:
- **An MCP tool handler** in `engine/mcp` (play, dev or core servers), including handlers looked up by tool name.
- **The web client.** It calls the engine through the session seam, often by method name.
- **A re-export** for the web or session seam. Check what imports the barrel, not only the file.
- **A string dispatch table**: a map from an id, action name or kind to a function. The name may appear only as a string.
- **A script or tool** in `engine/scripts` or `engine/tools`, or an `npm run` entry in `engine/package.json`.
- **A test helper** in `engine/test` (`helpers.ts`, `properties.ts`) that other tests import.

## 3. Decide
| Finding | Do |
|---|---|
| Nothing reaches it, history shows no recent work on it | Propose deleting it. Delete only when the user asks. |
| Reached only by a name the audit cannot see (tool handler, dispatch table, seam export) | Leave it. Add `// orphan-ok: <reason>` above it, with the user's approval. The reason is required. |
| A whole pattern the audit misreads | Propose teaching the audit that pattern, once, in `engine/tools/audit_orphans.ts`. Do not excuse each case. |
| Not sure | Report it as unconfirmed and list what you searched. |

Check `git_log` before proposing a deletion. Code recently cut off from its caller may be half of a change still in progress.

## Limits
- Never delete code as a side effect of another task, and never in bulk.
- A found feature that nothing calls may be a feature the player cannot reach. Ask whether it should be wired up before calling it dead.
- Locking in a lower `dead` count with `--update` is the user's call (see `callback-code-quality`).
