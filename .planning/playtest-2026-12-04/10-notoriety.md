# Playtest 10: Notoriety life (drama school, seed 110, small)

Goal: highest Notoriety, feuds, scandal, burned bridges.
Game: folder `games/2026-12-04-louisa-sengupta-110-2` (loaded as `g1`). Life ended at age 90 (2098 Q4 to 2099), `endReason: age`.
Result: Louisa Sengupta, born 2008, died at 90 (2098).

## Obituary summary

- The Voice: 4 of 4. 29 films directed, critics averaging 66. Verdict: "They got everything they came for."
- The Work: best notices averaging 73.
- The Prize: 2 wins, 7 nominations (Stone Harrowing won, Cold Kingpin won).
- The Fortune: peak $88.6M, $68.1M at the end.
- The Run: 52 years with a real part.
- The Franchise: led a franchise to 8 films.
- Star standing for most of the life. Movement ended "fading fast".

## Film list (123 credits, summarised)

- 2031–2037: small and supporting parts. Breakout: The Long Sweetheart (2036), Abbess and Mercy (2037).
- 2038: first lead (Scarlet Raccoon, nominated). First directing: The Desperate Corsair of Elk Hollow.
- 2039–2050: mixed. Celia's Fortress (critics' prize), Gloom at the Valley (runaway hit), many directed films (Hallowed Switch series).
- 2065–2079: a steady run of directed films and small parts. Storybook of Havana was a hit.
- 2084: Stone Harrowing (won), Cover-Up of Gannet Rock (lead).
- 2086–2098: heavy directing run. Clean Window, Torn Promotion, Kindly Contract, Siege and Pride, Banished Blackmail, Dangerous Ransom, Strange Surveillance (a hit, $1.5B gross), Barren Fugitive (festival prize), Mild Bridesmaid, Gentle Gamble, Toymaker, Nemesis, plus acting parts in between.

Directed films were mostly losses. Acting parts carried most of the money.

## Notoriety over time

Approximate values from the hub.

- 2061–2071: peak 11 (noted in earlier session). Fell to 7–8 in the 2070s.
- 2084: 8. 2085: 6. 2087: 7. 2088: 5. 2089: 6.
- 2090: 11–13 (new peak 13 in Q3 2090 after taking the scene and arguing notes).
- 2091: 9. 2094: 10. 2095: 12 (after taking the scene).
- 2098: 8 at the end.

Notoriety rose only when I took scenes, argued notes, or pushed back on pages. It drifted down about 1 per year otherwise.

## Feuds

No feud events appeared in the history. The feud view does not filter events by "feud" (see below). Burned bridges showed only as "you owe X one now" lines, and those came from favours, not feuds.

## Money

- 2083: peak $88.6M. 2090: $89M. 2091: $63M (unexplained drop, see odd call below). 2097: $68M. End: $68M.
- Money came from fee films and commercials early. Directing final-cut films lost money.

## Standing

- Star for almost the whole life. Heat peaked at 78 (2085). Prestige 98–100 most of the time.
- Movement went from "rising fast" (2087) to "fading fast" (2091) and stayed there.

## What was broken or boring

1. **Casting tool gone after server restart.** `cast` and `my_projects` disappeared. `enable_tools` only offered debug or all. The casting director filled the open parts (many times). Directing without casting is weak.
2. **Feed query.** The feud view does not filter by "feud". No feud event kind shows in history.
3. **Clashes block offers.** Two offers in 2095 were blocked by a directed film ("Clashes with Nemesis of the West End", "Clashes with Polite Lobster"). The answer call returned an error, not a pass.
4. **Directing money.** Final-cut directing paid less than acting and lost money on most films. The choice stays open, but the reward is low.
5. **Stunts and locations.** "A stunt goes wrong" and "loses its location" appeared roughly every other quarter. Costly and frequent.
6. **Offers.** Almost every acting offer said "Against type", even when the role matched the actor's type.
7. **Notoriety is hard to hold.** Only scene-taking and note-arguing raised it. Nothing else moved it.

## Exact tool calls for odd results

- Money drop: `advance(game_id "g1", steps 8)`, returned recap year 2091 with `money: "$63M. Real money."`. The previous recap for 2090 said `$89M`. No news line explains the $26M drop.
- Clash error: `answer(game_id "g1", item_id "i534", option_id "take:36920")` returned `Clashes with Nemesis of the West End`. Passing on both was needed.

## Verdict

Infamy was not the main path. The notoriety meter stayed between 4 and 13 for the whole life, and the life ended as a respected actor and director with two awards. The Voice ambition was met. The notoriety play worked for short spikes only.
