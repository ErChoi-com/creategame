---
name: callback-sim-report
description: How to run and report a Callback career sim, build or playtest. Use when the user asks to simulate a career, make a build (including one based on a real person), show a filmography, or playtest the game.
---

# Career sims and playtests

## Running one
- Run the real engine. Never invent numbers.
- Use the TypeScript engine (`callback-ts` tools or `engine/scripts`). The older Python `callback` server is reference only.
- For a real person, research them first, then build toward what they are known for.
- Match the requested goal and use every option that helps it. Avoid maxed stats unless asked.
- If a build cannot reach its goal, find out why. It may be a bug or an exploit.
- A new run should differ. Identical results suggest the seed or randomness is broken.

## Reporting
- Put the tables **in the chat**, not only in a file.
- Give the **full filmography**, one row per film or season, with as much as the engine records: year, role, genre, kind, budget, release plan, opening, legs, gross, domestic and international, ROI, critic and audience scores, fee, awards. Include directed work too.
- TV shows get TV measures (ratings, licensing), not box office.
- Show the build's stats at start and end.
- Then tell the story of the career in plain words.
- Point out anything odd or unrealistic. Explain its cause in plain English.

## Playtesting with agents (when asked)
- Haiku players act like real players. They want to be immersed and have a goal.
- Vary them: actor, director, franchise chaser, someone who tries everything, a debug-menu tester.
- A fresh player knows only the MCP tools and a short summary of the game.
- Ask them for bugs, dead ends, missing features, things they could not reach, and what they want more of.
- Then fix real bugs at the root.
- To judge the world over time, use measures from a full run, and graphs for your own checks.
