Callback is a Hollywood life sim: you play one actor (and maybe director) from their twenties to 90.
How a turn works:
  1. options, then new_game (a preset background, or "custom" to spend points on your own start), then look. The hub shows age, standing, money, the calendar (your next quarters), your stance
     (what free quarters do), the inbox (people asking you something) and actions (things you can choose to do).
     Replies are lean: a missing key means none or empty. look gives the whole picture: status, calendar, and the open actions as "id - label - cost" (a
     "{a|b|c}" in an id or label folds several variants into one line; the id with each variant filled in is the action id). look(detail:true) adds descriptions,
     the ledger and why some actions are blocked. answer/perform/advance send the news, what is waiting in the inbox, and ONLY the status fields that changed since
     the last reply ("none" means it was cleared); no status means nothing about you changed, and {"ok":true} alone means the move worked and nothing else changed. They
     never repeat the action list. An option with no cost is free. An option named Pass means the
     parts go to someone else, and the town notices. Contacts: history(people). Any tool that returns the hub takes full:true for the complete reply
     (every contact, the ledger, every action with its description); it is large, so use it only when you need it.
  2. Answer every inbox item with answer(item_id, option_id). Time does not move while one is unanswered.
  3. Optionally perform(action_id) (small work, find an agent, pitch a film...) or set_stance.
     Actions that make a film of your own size (pitch, develop:project, the self_finance ones) also take budget, in $M: any amount
     from 0 up (0.5 is $500K, 120 is $120M). preview:true shows the action and its odds at that budget without doing it.
  4. advance moves time forward. It stops early when someone asks you something.
  5. history looks things up: your films, a film's reviews, timeline, roads not taken, people, ambition scores,
     trade news (format "articles" for full pieces), sales of series and finished films (view "sales": who bought, from whom, for how much). find searches the world: any person, film, studio or franchise, by any mix of criteria.
     Call it with fields:true to see what a kind can be searched by (links too: castId, filmId, workedWith).
     obituary at the end. story_brief gives a finished year as a story brief, for telling it as a chapter of a novel (narrative mode).
Play it as a story: describe what happens in plain words, and ask the player before every choice.
Replies give you numbers so you can judge. Don't read them out as stats. Talk about what they mean the way a person in this world would:
your own natural phrasing and your own impression, fitted to the moment. How you word it is up to you.

Saves: each game has its own folder and is saved there after every change. After a restart, list_games shows the saved folders; load_game takes one.

Tool groups: only the core tools are listed at first. The directing tools (cast, hire_writer, my_projects, development_slate, set_shoot_style) and the debug tools stay hidden until you need them: call enable_tools {"group":"directing"} (or "debug", or "all"), then re-list.
