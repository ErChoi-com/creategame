# Playtest 01: The Prize, drama school, seed 101

Tester: playtester 01. Game: Shan Pennington (game id g1, saved in `games/2026-12-04-shan-pennington-101-2`).
Setup: drama school, seed 101, small world, ambition "The Prize" (honours).
Result: the life ended at age 90 (end reason: age). Ambition met. Money peaked at $53.3M.

## What I chased

I played for honours first, money second. I took supporting, character and "against type" parts.
I used "carry your costar" on most costar moments. I used "take the note" on most notes.
I offered most discoveries to the director.
I gave stunts to the double.

## Key films

- 2031 *Khaled's Balcony*: small part. My first credit, mixed reviews.
- 2032 *The Living Potluck of Stillwell IV*: small part, a hit. First real money.
- 2040 *Forger and Cedar*: lead, mixed reviews. My first lead, a breakout.
- 2043 *The Thin Lantern of Ashby Close*: my only directing credit. A loss.
- 2049 *Jealous Apology*: supporting. First nomination.
- 2057 *Jealous Apology II*: supporting. First win. The obituary calls it my best work so far.
- 2059 *Gemma's Bagman*: supporting, a runaway hit, a breakout.
- 2063 *Map of Waiting*: supporting. The obituary names it my best hidden performance.
- 2064 *The Pleasant Kingpin*: lead, a hit, a breakout.
- 2068 *Proud Encounter II*: supporting. Nominated.
- 2074 *Revenant of Shame*: supporting. Nominated.
- 2083 *Charter and Tides*: supporting. Second win.
- 2084 *The Backroom of Weather*: lead, a hit.
- 2093 *Plain Syndicate*: supporting, a runaway hit.

## Awards

- Nominations: 5 (2049, 2068, 2074, and the two wins).
- Wins: 2 (2057, 2083).
- The Prize reached all four steps: first honour, first nomination, first win, a lifetime honour.
- The obituary verdict: "They got everything they came for."

## Money and standing over time

| Era | Standing | Money |
|---|---|---|
| 20s | working | $950K |
| 30s | a star | $18M |
| 40s | sought after | $24M |
| 50s | a star | $30M |
| 60s | a star | $36M |
| 70s | a star | $41M |
| 80s | sought after | $53M |

Money was tight early. Debt reached about $100K in 2031. Commercials and supporting parts fixed it.
Most films lost money or broke even. Real money came from the few hits and runaway hits.

## How hard the goal was

- The first nomination came after a long campaign. The campaign cost about $1.5M on a long-list film.
- The first win took until 2057, about 35 years into the life.
- Campaigns were the main lever. After the honours came, campaigns were cheap or quiet.
- Verdict: reachable, but slow. The middle of the life (2035 to 2050) had few honour chances.

## Where I got stuck or bored

- The 2040s and 2050s were long runs of small and supporting parts. Each one felt much like the last.
- I declined every directing offer after the 2043 loss. I did not try directing again.
- I never used Refocus. The Prize was done before I needed to change it.
- I passed on 12 offers across the life. Five of them flopped. The choice to pass felt safe and a bit flat.
- Standing dropped to "working" in the 20s, then climbed. It was steady after the 30s.

## Anything broken or unfair

1. Parallel answers. When I sent several `answer` calls in one batch, the inbox sometimes still showed the item I had answered. A repeat `answer` then returned "no such inbox item". No harm was done, but it is confusing. Send answers one at a time.
2. Closed game. After the session closed, `advance` on `g2` returned `no game "g2"; active: none`. Fix: `list_games`, then `load_game` with the folder name. The game came back as `g1`.
3. `find` with `where: {status: ...}` failed with "a film has no field status". Valid fields include stage, budget, gross and critic. Use `find` with `fields:true` to check the fields first.
4. Parent updates. I missed the update due at 2078. I sent 2068 and 2080 instead.
5. The `plugin:pdf-viewer:pdf` MCP server failed to connect (CONNECT_TIMEOUT). It is unrelated to this playtest and I ignored it.

Exact call text and replies are in the session transcript: `C:\Users\warfr\.claude\projects\C--Users-warfr-callbackgame\36b30d53-c1a1-49e6-b94d-43dceee16365.jsonl`.

## Obituary summary

Shan Pennington, born 2008, died at 90 in 2099. Working years: 55.
Honours: 2 wins, 5 nominations. Peak money: $53.3M. Final money: $53M.
Longest run with a real part: 38 years.
Best hidden performance: *Map of Waiting* (2063).
Main collaborator: Saul Lehmann, 7 films together.
Final credits: *Right Infestation* (2098) and *The Grand Serenade of the Old Quarter* (2098, a loss).
Final status at death: heat about 22, prestige about 94, affection about 15, notoriety 0, credits 99.
