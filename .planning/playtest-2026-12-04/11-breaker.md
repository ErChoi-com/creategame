# Playtest 11: the breaker

Game: g2 (name "Breaker 11"). Seed 111. Closed early at age 61, 2072 Q1. No obituary: the life did not end.

## Summary

The goal was to break the game. Most of the breaks were money and casting inputs with no limits.
The life itself ran normally. Every inbox item was answered. Time moved with advance.

## Bugs

### A. set_spending accepts any amount (critical)
- Call: `set_spending {game_id:"g2", thousands:1000000}` with a $5K bank.
- Reply: accepted. Reset with `thousands:60` worked.
- Severity: high. Repeatable: yes.

### B. Self-cast fee: studio pays the actor's own salary (critical)
- Call: `cast {game_id:"g2", film:1120, billing:0, person:1772, salary:500}` on a $10M film.
- Reply: budget rose to $508M. The studio paid $500M. Bank went from $1.4M to $235M in one year.
- Exact reply text not recovered from the transcript. Numbers come from the session notes.
- Severity: critical. Repeatable: yes, per the notes.

### C. Salary has no cap (critical)
- Call: `cast {game_id:"g2", film:1372, billing:1, person:1772, salary:1000000000000}` on a $17M studio film.
- Reply: fee offer $999,999,995,904M. Box office for that film then read $291,777,908,303M gross.
- Ledger: earnedThisYear about 1.03e15. bankAtYearEnd about 4.8e14.
- Side effects: budget, marketing and prestige all took the bad value. Prestige pinned at 100.
- Money display after this: $481,525,006,336M, frozen for years.
- Repeatable: yes. Note: this is the salary exploit. Stop using it.

### D. Same person cast twice in one film (medium)
- Call: same person in the lead and supporting slots of film 1030.
- Reply: accepted with no error.
- Exact reply text not recovered from the transcript.
- Repeatable: yes, per the notes.

### E. Money display moved late, after the bad inputs (info)
- At age 61, money read $337,067,507,712M. It had read $481,525,006,336M for years.
- Likely a side effect of the polluted economy from bug C. Not confirmed.

### F. Other notes
- Bankruptcy at age 23 raised notoriety from 0 to 10. Notoriety decayed later.
- Heat sat near 100 from about age 30 to 40.
- Ambition "The Franchise" reset from 3 of 4 to 2 of 4, then reached 3 of 4 again at age 54.
- Clean refusals: negative salary, negative budget, a second publicist, a studio-picked writer, self-finance above cash.
- An offer that clashed with a booked film showed `blocked` and could not be taken. The clash check worked.
- Directing: casting a part with no name leaves the casting director to fill it. Heavy coverage shoot style was accepted.

## Life summary (age 22 to 61)

- Bankrupt at 23. Built a name in crime and drama films.
- Won awards for House of Juniper Flats (age 46). Several nominations.
- Directed The Sharp Burglar of Cedar: Legacy at 48. Mixed reviews, a loss.
- Ended the life at 61 with 3 of 4 franchise progress and a "star" standing, still fading.

## What was skipped

- The life did not reach 90, so no obituary was read.
- Seed 211 was not played. The lead asked for it, then the last message asked to write the report and stop.
- Exact replies for bugs B and D are not in this file. They need a rerun to confirm.

## Next steps (for the parent)

1. Cap `set_spending` and `cast` salary inputs at the shared function. Check the budget sum too.
2. Reject a second cast of one person in one film.
3. Rerun bugs B and D with fresh games to capture exact replies.
4. Check whether the money display stays frozen in a clean world.
