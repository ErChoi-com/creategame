# Playtest 03 — Fortune (rich), internet-famous actor

Game: Ira Dutta, born 2009, died at 90 (2099). Ended by age.
Game folder: `games/2026-12-04-ira-dutta-103-2`. Note: after a server restart, `load_game` gave the same folder a new id (g2 became g1).

## What I chased
Get rich. Top-decile wealth. Acting for fees, directing for salary and backend.

## Result
- Peak money $24.7M. Final $25M.
- The Fortune: "Two million", "Ten million", "Seventy, and still rich" reached. "Forty million" never reached.
- Obituary verdict: "They got most of what they came for."
- Credits: about 61 working years. 17 films directed. 0 honours.

## Money over time
| Decade | Money |
|---|---|
| 20s | $5.0M |
| 30s | $7.3M |
| 40s | $9.1M |
| 50s | $8.6M |
| 60s | $9.1M |
| 70s | $12M |
| 80s | $25M |

Money stayed flat for about 40 years ($7–9M). Most growth came after age 70, when I took more paid small parts and directed.

## Key films
- Breakout years 2032–2035 (supporting parts). Silent Duet (2041) was the first lead.
- Ancient Detective (2042): my own pick for best work, still flopped at the box office.
- The Obedient Changeling of Savannah (2088) and The Ivory Counterfeiter III (2091, a hit) were the best money in the late game.
- Most films lost money for the studio. My fee was paid on release either way.

## How hard the goal was
- Early money was easy to reach. $10M came by about 2082.
- The second target ($40M) was out of reach. Earnings per film fell as heat and prestige fell.
- Prestige fell to 0–3 around 2083–2099. Offers shrank to small parts ($8K–$200K).
- Best payouts came from offers I did not control: $1.2M (Rusted Margrave, 2090s), $788K (Perfect Infestation), $720K (Clubhouse).
- Directing offers had large salaries ($2M+ late), but the films opened badly, so the directing income did not last.

## Where I got stuck or bored
- Late game, I answered mostly "pass" or "as written". Few choices changed anything.
- "Scene that isn't working" was dead every time I played it as written. Nobody blamed me, so there was no cost either way.
- Several offers clashed with directing jobs. I had to pass on good pay while a film was in production (e.g. Uncertain Lantern, Soft Bachelor, Julian's Compass).

## Things that look broken, unfair or unrealistic
1. **Gross payout no-op (Cold Standoff, 2035):** gross points did not seem to pay out. Not verified in code.
2. **Ledger mismatch (bank drop, 2059):** the bank total dropped and the ledger did not explain it. Not resolved.
3. **Self-finance lost money (one test):** preview gave no odds for the self-finance pitch, so the choice was blind.
4. **Agent left the business (Q4 2083):** Madhav Keane left. Nobody replaced them and no new agent offer came. Heat and prestige then fell fast.
5. **Directing blocks acting:** any directing project locks my acting calendar. Acting offers that clash are shown as "blocked", so the tradeoff is never clear.
6. **Good films, no money:** The Slow Viscount grossed $360M and my fee was $561K. The Perfect Infestation was savaged and still paid $788K. Pay looks tied to the offer, not to results.
7. **Reload id changes:** after restart, the same save loaded under a new game id. Scripts that cache ids will break.

## Tool calls worth noting
- `answer(i230, take:25760)` — a $321K TV offer. Took it. Result: "You're in The Marble Confession of Larkspur."
- `answer(i241, take:26503)` — rejected with "Clashes with Riku's Probe". I passed instead.
- `answer(i297, ...)` after an advance — "no such inbox item: i297". It had vanished with no notice.
- `answer(i302, direct:counter:6219)` — "no game g2; active: none". Server restart; loaded as g1.

## Obituary summary
Ira Dutta, 90. Forty-one years as a real lead or supporting part, seventeen films directed (average critic score 50). No awards. Peak money $24.7M. Ambition: Fortune 3 of 4. Key collaborators: Vera Subramanian (4 films), Tian Hadley (5), Fang Tang (4).

## Verdict
The rich path works until about age 70, then falls to small parts and a shrinking studio career. The last $10M came from a few big-paying offers, not from the director choices I made. "Forty million" looks out of reach for a plain acting-and-directing career. The agent loss and the directing/acting lock are the two things I would look at first.
