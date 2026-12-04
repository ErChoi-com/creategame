---
name: callback-workflow
description: How the user wants requests on Callback handled. Use when taking any request in this repo to plan, build, fix, research or use subagents.
---

# How to take a request

Root-cause fixes, no shortcuts, using existing tools and working only on `main` are in `.claude/CLAUDE.md`. Follow them.

## Read which mode they asked for
| They say | Do |
|---|---|
| "plan", "don't start yet" | Plan only. Keep fleshing it out. |
| "store that", "note it for later" | Save it. Do nothing else. |
| "do it", "just edit it" | Build now. No extra process and no planning framework. |
| "that and only that" | Make only that change. |
| "revert", "undo" | Undo it. |
| "is it good?", "u sure?" | Judge your own work critically. Do not defend it by default. |
| "why is X happening?" | Find the real cause in the code or data. Say if it comes from your own tuning. |
| a yes-or-no question | Answer yes or no first. |

## Usual build loop
1. Read how the current code works.
2. Research real examples online when designing something new.
3. Plan. Say how it connects to existing mechanics. When they ask for it in the design docs, write it there, and mark what is only theory and what matters.
4. Review the plan critically and revise it. Large plans often get a second pass.
5. Build all of the approved plan. Skip parts that are not fully worked out, and say which.
6. Test it by running it: careers, playtests and repeated checks. Fix what shows up.
7. Report in simple, normal English.

## Doing what was asked
- Build the idea the way they described it. Do not push it further than asked (a requested range does not license a harsher one).
- If your reading could be wrong and the change is risky, check it first.
- When fixing, keep the change targeted and leave other behaviour alone. Redesign broadly only when asked.
- Fix real bugs at their root, including others with the same cause.
- Commit only when asked.

## Technical work
For code structure, scale, storage, MCP tools and naming, use the `callback-architecture` skill. It holds their principles and reasons. Work on the TypeScript engine in `engine/`.

## Subagents
- Use them when the user asks. Then use Haiku for scouting and playtesting.
- When they ask for a critic (for example, a game-designer subagent), have it review your work.
- Limit each one's scope and how much it returns.
