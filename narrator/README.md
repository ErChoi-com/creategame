# Callback narrator

Narrative mode for Callback. After each year of a career, the engine can hand over a **story brief**
(`game.storyBrief(year)`, from `engine/src/story/brief.ts`): the year's events in order, its films with their
numbers and the game's words for them, the people in it, the shapes the year gave the career (a breakout, a
comeback, a slump, a flop rediscovered), what the trades printed, and the career so far. The narrator sends that
brief to Claude and gets back a chapter of a novel: prose and dialogue built on the simulation's facts.

The engine stays the author of what happened. The narrator decides how it is told, and a second editor pass holds
the chapter to the brief. `CRAFT.md` explains the research behind the prompts and voices.

## Voices

| Voice | What it reads like |
|---|---|
| `close` (default) | Close third person, past tense, the narration leaning into the protagonist's own way of thinking. |
| `lean` | Scenes carried by talk: fast, funny, euphemistic, never explained. |
| `cool` | Short numbered fragments, hard things stated flatly, a lot of white space. |
| `oral` | The year told afterwards by the people who were there, in their own words, disagreeing. |
| `clippings` | The year as documents: trade stories, memos, a voicemail, a text thread. |
| `second` | Second person, present tense, the game's own "you". |

## Setup

```sh
cd narrator
npm install
ant auth login   # or set ANTHROPIC_API_KEY
```

The key is read from the environment by the Anthropic SDK and is never written to the repository, the page or a
chapter. Each chapter is two requests to `claude-opus-5-5` (draft and editor), at high effort with adaptive
thinking, so it costs real money: try `--dry-run` first to see exactly what would be sent. Requests opt into
server-side fallbacks, so if a safety check declines a chapter the request is retried on a suitable model.

## Command line

```sh
npm run narrate -- --save ../my-career.json                     # the last finished year
npm run narrate -- --save ../my-career.json --all --voice oral  # every year, each chapter picking up from the last
npm run narrate -- --seed 7 --years 10 --year 2033              # auto-play a new career, then narrate one year
npm run narrate -- --save ../my-career.json --dry-run           # print the prompts and brief, send nothing
npm run narrate -- --voices                                     # list the voices
```

Other flags: `--out dir` (default `chapters/`), `--no-edit` (skip the editor pass), `--effort low|medium|high|xhigh|max`,
`--words N` (target length, default 1800). A save file is what the web client exports from its menu.

## In the web client

The Career screen's **The story** tab writes any finished year as a chapter, streaming as it goes. Chapters come
from the narrator's small local server, which holds the key:

```sh
cd narrator && npm run serve     # listens on 127.0.0.1:8787 only
cd web && npm run dev            # forwards /api/narrate to it (npm run preview does too)
```

Without the server (or in the static build) the tab still works: **Copy the prompt** puts the whole system prompt
and brief on the clipboard, ready to paste into any Claude conversation. Written chapters are kept in the
browser, and each new chapter picks up from the end of the last one.

## With Claude directly

The MCP play server (`engine/mcp/play`) has a `story_brief` tool. A Claude session playing the game can call it
after a year and write the chapter itself, following `CRAFT.md`.

## Tests

`npm test` checks the prompts against a real brief from the engine (no API calls), and `npm run typecheck` checks
the whole package against the engine's types.
