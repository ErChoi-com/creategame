# Playtest 04: Franchise Face

**Tester:** playtester 04 (off the bus, franchise ambition)
**Game:** seed 104, small size, folder `games/2026-12-04-shreya-banerjee-104-2` (loaded as g1 after a restart)
**Result:** Shreya Banerjee, born 2011, died of age at 90 (2101 Q4). Money $135M at the end, peak $136.5M. 6 wins, 12 nominations.

## Ambition: The Franchise

- Obituary verdict: "They got most of what they came for." Text says "led a franchise to 7 films" and lists "Five installments."
- `history ambitions` score at the end: **0.75 (3 of 4)**. The obituary and the score disagree. Report both.
- Score sat at 1 of 4 for about 45 years.
- It moved to 3 of 4 only after **The Gentle Sniper: Second Wind** (2082, lead, sequel, runaway hit).
- Earlier lead roles in spin-offs did not move it. Examples: The Gentle Sniper (2075, lead), Babajide's Convoy (2078, lead), Retaliation of Caution (2099, lead, spin-off).
- Working guess: the counter needs a lead in a numbered sequel of an original franchise. Not checked in code.

## What I did

- Took leads when offered. Took supporting parts when they paid well or had good scripts.
- Declined almost every directing offer to stay on acting. Notable declines: Haunting and Doubt, The Lunar Asset VII.
- Took the full fee on nearly every deal. Never took points.
- Campaigned for awards on the big films. Won Mortal Frontline and Shadi's Arsenal.
- Took "as written" on the dead-scene prompts. Gave discoveries to the director for credit.

## Observed issues (for balance and bug review)

1. **Franchise counter ignores most sequel credit.** Lead-less sequel appearances did not count. Spin-off leads did not count.
2. **Counter did not move after a $1.78B hit (Strange Operative: The Second Act, 2060).** It was a small part, so no franchise credit. Expected by the guess above, but the player sees no reason why.
3. **Obituary and ambition score disagree.** "Five installments" and "7 films" versus 0.75 (3 of 4).
4. **Ledger reading "earnedThisYear" showed 0 for several years** while films paid me.
5. **Agents dropped me without warning** (Navid 2069, Tobian 2075, Radha 2078). No notice in the inbox.
6. **gross_points deal returned only `{"ok":true}`**, with no news. Earlier, one answer on i232 was taken blind (see below).
7. **Casting director filled six open slots on The Firestorm at the Narrows** without my input.
8. **Caper and Luck still listed in `my_projects` after release.**
9. **Studio refused The Gentle Sniper: The Return again** after audience cooled. No clear reason shown.
10. **Lead franchise offers were rare** (2070s to 2090s). Most sequel offers were supporting parts.
11. **Directing offers came every few years** and were the only frequent large offer type late in life. Declining them had no visible cost.
12. **Cast billing 2 on a supporting slot did not fill it.** I had to cast a second billing-1 person.
13. **Age-70 parent update was missed.** I did not send it on time.
14. **Retaliation of Caution** (lead, $510M gross, hit) gave no franchise credit. It was a spin-off.
15. **Mortal Frontline** won an award but the reveal line said "polite buzz" at Sundance. Mixed signals.

## Blind answer

- On i232 I answered `direct:no:3984` before reading the item. Result: "You turned down The Final Séance III." This was an unread decline.

## Stuck points

- Early money was tight. Debt reached about $84K by 2033 with no recorded income. I did not file for bankruptcy. Income recovered from about 2035.
- Directing clashes: one directing offer (i243) was blocked with "Clashes with Caper and Luck." I chose pass.
- Server restart: answer on g2 failed with "no game 'g2'; active: none." Fixed with list_games and load_game. Game returned as g1.

## Verdict for this build

The Franchise is reachable for this tester, but slow. It took about 70 years to reach 3 of 4. The only confirmed push was one numbered sequel with a lead. Fix the counter rule or make it visible, and fix the obituary text.

## Not done

- Did not play with other ambitions.
- Did not verify the franchise rule in code (read-only task).
- Game g1 left open (not closed, not told to close).
