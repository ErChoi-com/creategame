# Playtest 09: Connections build, one full life

**Result:** Lorenzo Hartley reached age 90 (2098). The game still reports "still working". No death was recorded.
**Game folder:** `games/2026-12-04-lorenzo-hartley-109-2` (an earlier attempt, `-109`, was closed and is not part of this report).

## Build
- `new_game` with `background: "custom"`, `ambition: "work"`, `seed: 109`, `size: "small"`.
- Points: connections 4, fame 3, money 3, training 0, talent 0. Age 22.
- Idea: use all points on people. Spend nothing on craft.

## What I chased
- Ambition "The Work". Stayed at 0 of 4 for about 30 years. Reached 1 of 4 at age 61. Reached 2 of 4 at age 81.
- Used offers that came to me, favours, and carrying scene partners.
- Offered discoveries to directors every time they came up.

## Key films
- The Missing Refund (2076), The Graceful Sleepwalker of Fever (2076): small parts, unsolicited.
- Golden Firestorm (2078): $228M gross, a runaway hit.
- Gauntlet and Ink (2079): $359M gross, warm reviews.
- The Bare Poolroom of Gilead (2093): raves, $336M gross. This film moved the work ambition.
- The Underboss of the Lowlands (2056): critics' prize.

## Contacts
- Agents: Matta Ivanov (left the business at age 74, 2082); Norder Ellington (signed at 77, 2085).
- Contacts stayed at 8 from about age 69 to age 89. Affection stayed near 12 the whole time.
- Favours: Chike Mahlangu (from 2085) and Diego Crosby (from 2089). I never called either in.

## Money
- $6.9M in the 20s. $12.8M peak. $13M at 90. Money was never a constraint.

## Standing and movement over time
- Standing: sought after (20s, 30s), in demand (40s), working (50s), unknown (60s to 90).
- Movement: mostly holding. Fading in 2082 and 2085. Rising only once, briefly.
- Heat between 3 and 12. Prestige between 0 and 10.

## How hard the goal was
- Early years were easy. Offers came without auditions and agents came to me.
- From about age 60 on, nearly every offer was a small part. Quality of scripts was mixed.
- Connections alone kept work coming. They did not lift the work ambition. That took about 80 years.
- Verdict: possible, but slow. The ambition only moved with one strong film.

## Where I got stuck or bored
- Long "auditions, nothing landed" quarters with no choice to make.
- The same creative, note and costar prompts came back with near-identical text and outcomes.
- "They trust you more" appeared after every note. Affection did not change.

## Broken, unfair, or unclear
1. **Honours do not match credits.** `obituary g1` shows `"honours":{"nominations":0,"wins":0}`. The same reply lists The Underboss of the Lowlands with `"awards":["a critics' prize"]`.
2. **Life does not end at 90.** After the age-90 recap, `advance g1 steps:8` returned an offer (`i352`). `obituary g1` still says `"ended":"still working"`. This is against the commit note "a life that reaches 90 records its death".
3. **Parallel answers.** Two `answer` calls sent together, one for `i252` and one for `i253`, returned `i252` still open. It later disappeared with no reply saying it was used. I could not confirm whether it was answered.
4. **Discoveries show no lasting effect.** `answer i244` (offer it) replied "They put it in the film and remembered where it came from." No meter or contact changed.
5. **Standing "unknown" for 30 years.** The hub never explains what "unknown" means or how to raise it.
6. **Game id changes on reload.** After `load_game` the id was `g1`, not `g2`. Old ids fail with "no game ... active: none".

## Obituary summary
- Lorenzo Hartley, born 2008, age 90 at the end of the record.
- Work: 2 of 4 (a performance people talk about; a showcase for a great director). Verdict: "They got some of what they wanted, and made peace with the rest."
- Fortune: peak $12.8M, $13M at the end. Run: 23 years with a real part.
- Credits: over 100. Wins 0, nominations 0 (see item 1 above).
- Passed on 12 offers. Best hidden performance: The Open Oracle of Money (2079).

## Not done
- Offer `i352` (Open Tail, 2098) is still open. I did not answer it because the life was already at 90.
- Favours from Chike Mahlangu and Diego Crosby were never used.
