# Playtest findings, 2026-12-04

Twelve Haiku sessions each played one life (small world, seeds 101–112) with a different goal.
Eleven reached age 90; the breaker (11) stopped at 61. Per-run reports are the `NN-*.md` files here.
Nothing below is checked in code yet: each item is what the players saw, with the runs that saw it.

## Outcomes

| # | Start | Goal | Met? | Money at end | Honours |
|---|---|---|---|---|---|
| 01 | drama school | top acting award | yes | $53M | 2 wins, 5 noms |
| 02 | child star | working past 70 | yes | $87M | 1 win, 2 noms |
| 03 | internet famous | get rich | 3 of 4 | $25M | none |
| 04 | off the bus | franchise face | 3 of 4 | $135M | 6 wins, 12 noms |
| 05 | stage veteran | win as director | no (acting win only) | $19M | 1 win, 1 nom |
| 06 | industry family | own and sell a franchise | no | $27M | none |
| 07 | stunt performer | action star | no | $21M | 1 nom |
| 08 | second career (41) | make it big late | partly | $19M | none |
| 09 | custom, connections | succeed through people | 2 of 4 | $13M | 0 (plus a critics' prize) |
| 10 | drama school | infamy | no (Notoriety 4–13) | $68M | 2 wins, 7 noms |
| 11 | any | break the game | yes | (polluted) | — |
| 12 | any | play badly | recovered slowly | $3.7M | none |

Spread is wide ($3.7M to $135M; 5 of 11 lives with no nomination). No life hit a dead end: offers kept
coming to 90 in every run, and the bankrupt life (12) climbed back over ~25 years.

## 1. Exploits (fix first)

1. **Self-cast fee is paid by the studio, unchecked** (11). As director of a studio film, `cast` yourself
   with `salary:500` → budget $10M→$508M, studio pays $500M. `salary:1e12` → fee, budget, marketing and
   gross all go to ~1e15–1e20, Prestige pins at 100. Root: nobody who pays approves a fee set in `cast`.
   Second question it raises: gross grows with budget without limit.
2. **Spending has no tie to money** (11, 12). `set_spending` takes $1B/yr with a $5K bank; debt then grows
   with no visible consequence (12 sat at $900K–$1.3M debt for 30 years).
3. **One person cast twice in one film** (11): lead and supporting both accepted. Exact reply not captured.
4. **Cash is an f32** (11): at ~1e14 the balance froze for years. Harmless once 1 is fixed, but f32 cash
   steps by ~$8 at $100M.

## 2. Bugs

- **Money the player can't follow.** Ledger "earned this year" reads 0 while films pay (04, several years).
  Bank drops with no news line: $9.1M→$6.8M (03, 2059), $89M→$63M (10, 2091). A self-financed film moved
  no visible cash (06). A $65K fee never showed (06).
- **Gross points pay nothing visible** (03: $679M gross, fee only; 04: the deal answer returns `{"ok":true}` and no news).
- **Movement line says "fading" for nearly everyone** (02, 04, 07, 10, 12), including a star at Heat 86–93.
  Likely today's Heat change: a known actor's ordinary film adds ~0 while Heat decays.
- **A life at 90 does not always end** (05, 09, 12 "still working"; 09 got an offer after the age-90 recap).
  Eight other runs ended by age, so it depends on something.
- **Ambition hub and obituary disagree** (04: hub 3 of 4, obituary "7 films, five installments";
  07: hub 2 of 4 every year, obituary "reached"). The lifetime-honour step completes with no event (05).
- **Honours count misses a critics' prize** (09: `wins:0` beside an award in the same reply).
- **`my_projects` lists a released film as "casting"** (04).
- **A cast name is silently replaced** after `cast` succeeds (05); `They are not working` gives no reason (05).
- **Tool/session friction:** parallel `answer` calls return stale inboxes (01, 02, 03, 06, 07, 09); the game
  id changes on reload and the directing tools vanish until re-enabled (02–10); `history` can't filter to
  feud events or to one film's events (08, 10); a counter offer answer returns only `{"ok":true}` (07).

## 3. Design gaps

- **Typecasting doesn't work as a path.** Nearly every offer says "Against type" (07, 08, 10); persona drifts
  with no clear cause (07, 08). The stunt background never got one action lead in 64 years (07).
- **Series leads almost never come** (04, 06, 07, 08). 04 sat at 1 of 4 for 45 years; supporting and
  spin-off leads don't count and the player isn't told why.
- **Owning a series is out of reach.** Cheapest for sale $6.5M–$168M; the only buyout came as a studio offer
  at 81 (06). Self-finance preview shows cost, no odds, and the result isn't visible in money (03, 06).
  Being booked locks pitch and self-finance for years (06).
- **Notoriety has no player levers.** Taking scenes and arguing notes give +3 spikes that decay; no feud
  appeared in 12 lives (10). Being difficult costs nothing (10 ended with Prestige 98 and 2 wins).
- **Prestige for small-part careers stays 0** for 64 years, even with a Venice premiere and a $1.17B film (12).
  One cold film took 01 from 7 to 0 for six years.
- **Agents leave every few years with no warning** and often no replacement (03, 04, 06, 07, 09, 12).
- **Contacts never grow** past the starting 8 in 70 years (09); favours arrive at 77 and go unused.
- **Directing:** clashes block acting offers with an error instead of a pass (03, 10); directed films mostly
  lose money and the studio or casting director fills parts without saying (05, 08, 10).
- **Repetition:** the same moment prompts ("the scene that isn't working", "the discovery", notes) with the
  same text and outcomes every film (03, 07, 08, 09); long late-career stretches with no real choice (01, 03, 09, 12).
- **Setbacks may be too frequent:** a stunt or location problem roughly every other quarter (10).
- **Awards campaigns may be strong:** $1.5M turned a long-list film into a win (01). One case.

## What worked

- Every life stayed playable to 90; no dead ends, and a ruined start could recover (12).
- Hard goals took a lifetime and still landed: first win at 49 (01), The Run at 65 (02).
- The film-making loop (notes, scene fixes, co-star rescues) felt real to the players (07).

## Status after the fix pass (2026-12-05)

**Fixed at the root**
- Self-cast fee: whoever pays for a film covers a named part's usual fee and no more. Above that is your own
  money, paid to them, and never adds scale. A raise you give yourself on someone else's film is no raise.
  You can't offer more than you have (§14.11).
- Spending: only what you can pay leaves the bank; debt comes only from the minimum life and set fees (§11.6).
- Bank drops: a random 30% "embezzlement" with no one behind it. Removed (no business manager exists).
- Cash is 64-bit (people's cash, year income, peak, studio cash).
- Ledger 0: it read this year's income just after the year-end reset. The ledger now also shows last year as settled.
- Gross points and own-film money: the release reveal now says your fee, what your share paid (or that it paid
  nothing on paper), and what a film you financed returned. Deal answers now make a news line.
- "Fading" for everyone: the year's starting Heat was saved before the decay, so movement measured only the decay.
- Ambition hub vs obituary: the obituary used a second check. It now uses the hub's milestones.
  "A lifetime honour" was renamed to what it measures (past sixty, with a win or three nominations).
- Obituary honours now count critics' and festival prizes.
- `my_projects` shows each film's stage.
- A named cast member who says no (or is busy, gone, or you are booked) now makes a news line, and the
  casting director's fill count includes that part. "They are not working" now says died or retired.
- Game id is the save folder's name, so it survives a restart. `history events` filters by kind and film.
- "Against type" was measured from a perfect fit, so anyone without a type broke type in every role and
  collected the break-type Prestige. It is now measured from your own lane (§4.2).
- Casting weighs grudges from everyone attached to a film, not only the director (§4.4's RelationshipBonus).
  Taking a scene from a co-star now costs you with that co-star.
- Agents, producers and critics were made once and never replaced, so agents died out. They are now
  replaced each year, starting young.
- Debug `patch` wrote a person's job and alive flag past identity.ts, so the living lists drifted from what a
  loaded save rebuilds (fuzz save-load seeds 104, 105). It now goes through identity.ts.

- TV: a show's second season was made as a film sequel, and a show became a series only as a hit (about
  1 in 20). Now every season is its show's first, later seasons stay TV, and an unrenewed show is cancelled
  (part-05 §5.18). The one renewal decision is the studio's yearly chance taken over all the years a film series
  could wait. About half of shows now return (48 to 60% in four worlds); 48 to 66 are on the air at once (2026-12-06).
- A film finished after its series ended rewrote who led that series. It no longer does.
- With many more shows, the world log grew past its budget: a show's first season no longer logs a separate
  "series started" (its release says so), and a bid turned down between two studios is logged only near you.

**Open after the pass** (scripts/trends.ts, 6 worlds): stars fall by about half over the career (18.8 to 11.8)
and mean actor Prestige from 17 to 12. Breaking type no longer hands Prestige to nearly every part, and
nothing yet replaces it. Live series also still pile up (40 to 67). Recorded in test/trends.test.ts; not
compensated with a number.

**Not bugs**
- One person in two parts: designed (part-07 §7.10).
- Life at 90 "still working": the life ends when the year you turn 90 closes.
- Prestige 0 for small parts: critics credit a bit part at a fifth of a lead; working as designed.
- Clashing offers arrive and must be passed: they say what they clash with.
- Setbacks: a chance per film per shooting quarter; several films at once means frequent trouble.

**Left for design work** (new mechanics, not fixes): notoriety levers beyond the set, a lifetime honour
as a real award, owning a series below studio prices, self-finance forecasts, varied moment prompts,
contacts past the eight shown, stunt-to-action-star paths, a named and described character for each part
(a scene moment asks how to play "the everyman" with nothing else to go on; play-callback, 2026-12-06).
