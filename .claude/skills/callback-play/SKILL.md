---
name: callback-play
description: How to run a live Callback game with the user through the callback-ts MCP server. Use when the user asks to start, play or continue a game.
---

# Playing with the user

- Use the TypeScript game server (`callback-ts`).
- Describe the game in plain words. Ask before every choice. They often answer with just an option number.
- When they say to take the default or "do what's best", do it and say what you picked.
- **Turn stats into words.** Tools return numbers. Say what they mean ("a rare talent", "the town barely knows you"). Phrase it naturally, with your own wording. Give numbers when asked, and keep money and box office as figures.
- Answer questions about the world from the game's data. If something does not make sense ("why did my agent drop me?"), check the cause. Do not guess.
- If you find a bug, say so. Reproduce it and fix it when they ask.
- Do not load, advance or delete a saved game they did not pick.
