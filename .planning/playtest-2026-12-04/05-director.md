# Playtest 05: director life, Ritya Patesh

Game: `games/2026-12-04-ritya-patesh-105-2` (played as g2, then reloaded as g1 after a server restart).
Stopped at age 90 (Q1 2086). Game is still open, not closed. Obituary says "still working", so the life did not end by death.

## Goal and result

- Goal: direct own films and win a directing award.
- Directing award: none. Honours stayed at 1 nomination, 1 win (the win is an acting award, The Innocent Bagman of Light, 2040).
- Festival prizes for directed films: Xia's Sermon (2065), The Gambit of Sleep (2065), Rare Rampage (2075).
- The Prize ambition reads "4 of 4" from age 64 onward and the obituary says "They got everything they came for." See the 4th-step section below.

## Films directed (26 films from 2061 to 2085; 54 total per obituary)

- Studio hits: Hyperdrive and Restraint (a hit, 2068). The Iron Postcard of Innocence ($185M gross, profitable, 2065).
- Most other films were losses or close to even.
- Warm or raves reviews were common. Box office lagged. The studio said "missed expectations" on most releases.
- Edits: I locked the director's cut on every film I was offered. The edit line said "buried it" on several films anyway.
- Shoot style: heavy coverage on most films, long takes on six.

## Money and standing

- Money: $17M in 2060, peak $19M, $19M at the end. Comfortable all along.
- Standing: "in demand" or "sought after" most of the last 25 years. Heat fell from 18 to 2.
- I refused every agent offer (10% cut). I turned down most acting offers to keep directing time free.

## Inbox pattern

- Each cycle: studio directing offer, 2-3 acting offers, a shoot style, a script note, a release date, an edit cut.
- Final-cut trade (2% salary) was taken on every studio offer. No offer was refused.

## Friction and bugs (exact calls)

1. Casting refused: `cast` on Smoke Datacore (film 3894) for Alessio Soto (2036) and Sloane Hoffmanov (2107) both returned "They are not working." Switching to June Marchetti (2406) worked.
2. Cast did not stick: after `cast` on House of Glory (film 3464) returned success, a later `my_projects` showed a different lead (Leif Vanderbilt, 1691). Same with The False Hive of Eastgate. The casting director or studio seems to replace names. No message said so.
3. Server restart: after a restart, `cast` returned "no game g2; active: none". `load_game` on the same folder gave game id g1. Directing tools (cast, my_projects, set_shoot_style) had to be turned back on with `enable_tools {"group":"directing"}`.
4. Acting offers "clash" with a directed film and show as blocked. You cannot take them. This is clear, but it means you lose offers during long shoots.

## The 4th Prize step

- Obituary lists The Prize as: "Your first honour. Your first nomination. Your first win. A lifetime honour." That is 4 steps, and the lifetime honour is the 4th.
- I could not see when it happened. No news line in any reply named it. My `look` at age 64 already showed "4 of 4" with honours at 1 nomination, 1 win.
- So the lifetime honour came before 2060 (age 64), and I never got an event for it.
- Check: `history` view "ambitions" showed prize 1 (full). That does not name the step.
- Result: the Prize ambition completes without a directing award, and the step is not visible in the live replies.

## Broken or unfair (summary)

- Hidden lead replacement (friction 2) makes casting unreliable. A reply should say when a name is swapped.
- "They are not working" gives no reason and no list of who is free.
- Tools drop after a restart with no notice. The game id also changes on reload.
- An ambition step can complete with no event line (4th step above).

## Obituary summary

Ritya Patesh, born 1996, died not yet. Age 90 in the saved game. Standing "in demand". Money $19M. 54 films directed, critics averaging 60. Three collaborators stayed: Rhea Blandley (7 films), Khaled Shadlett (6), Tendai Farrow (3).
