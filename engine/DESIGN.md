# Callback engine — what is stored, and why

Sources: `callback/docs/design/open-calendar-redesign.md` (§2–§5, §8, §11), part-00 (Decision
Test, budget, rules, ambitions), part-03 (pillars), part-04, part-06, world-sim-plan (§2–§6).

**Rule for this file:** every stored value names the choice it creates or the read it drives.
A value that does neither is cut. *Derived* values are computed, never stored.

## Per person (player and NPC alike: one row in the store)

| Value | Range | The player sees | Why it exists |
|---|---|---|---|
| `role` | actor, director, agent, producer, critic (bits) | "actor-director" | Who can be cast, hired or sign clients. One person type (world-sim §2.2). |
| `born`, `alive`, `retired` | year, flags | age | The age cliff (§4.9) and the end at 90. |
| **`ambition[6]`** | Work, Prize, Fortune, Run, Franchise, Voice; sum 1 | the main one; progress in words | **The whole personality** (§11.1). Weights the offer mix, every NPC choice, drive, and the obituary. |
| **`drive`** | 0–100 | one Reckoning sentence, never a number | How far the career serves what the person wants (§11.1). Low drive feeds trouble and early retirement, always named as the cause; high drive carries a dry spell. |
| `craft` | 0–100 | the director's read of your work, which gets surer as you work | Learned. Raises the performance floor and narrows its spread: the reliable career (§4.1, §4.7). Grows with work, theatre and prep. |
| `gift` | 0–100 | a read in words after a few credits ("the camera loves you" / "you have to work for every frame") | Innate presence and instinct, merged. Raises the ceiling and the chance of a transcendent take: the lottery-ticket career. Fades a little after 55. |
| `heat`, `prestige`, `affection`, `notoriety` | 0–100 | Standing band, plus "rising / holding / fading" | Standing (§4.3). Each gatekeeper weights them differently, so a scandal reroutes a career instead of ending it. Heat jumps on a hit and fades fast (§11.4). |
| `recognition` | 0–100 | "people are starting to know your face" | The way in from small work (§4.3 v9, §11.2). Small work and good notices in small parts raise it; it puts you in front of casting for supporting parts. Fades once Standing takes over. |
| `genre[10]`, `type[6]` | 0–100 | "the town sees you as: a thriller villain", and how sharply | Persona (§4.2): typecasting, the cost of breaking type, staleness with critics. |
| `sameLane` | count | "your fourth thriller in a row" | Critics' staleness penalty (§4.2). |
| `strain` | 0–100 | only once it shows ("you're running on fumes") | Burnout (§4.8): back-to-back bookings raise it; *Lie low* lowers it. Feeds health and trouble. |
| `health` | 0–100 | only once it matters | Condition in the performance roll (§11.1); illness costs quarters; death. |
| `trouble` | none, using, dependent, crisis, recovering | only once it shows | Addiction as an arc (§11.2), fed by strain, low drive and money pressure. |
| `cash`, `floor`, `peakIncome` | $M | money in words and $ | The going-broke ratchet (§11.6): the floor is stickier than the career. |
| `agent` | a person id, or none | "repped by Dana Reyes at a boutique" | The agent is a real person (§11.3). Their own ambition decides which packages they push; their Standing is their reach. Both kinds take a cut. |
| `booked` | 16-bit mask of the next 16 quarters | the calendar row | Every yes is a no (pillar 4). Offers name a future start quarter; a clash is shown in words; one booking per quarter is enforced. |
| counters: `credits`, `workYears`, `leadYears`, `noms`, `wins`, `honours`, `noticesBest`, `dirCredits`, `dirCriticSum` | counts and sums | filmography, honours | Discovery bonus for new faces (§4.3), and the inputs of the six ambition measures. |

*Derived, not stored:* Standing score and band (§4.3 StarPower net of scandal), quote, legibility
(§4.2), age, director skill (from the director's own craft, gift and Prestige), temperament
(§11.1: Prize + Voice − Run − Fortune = risk appetite; Work = craft lean; Franchise + Fortune =
money lean).

*Cache, not a stat:* `heatLast` (last year's Heat), only to say "rising" or "fading" (§11.4).

## Per relationship (sparse: 24 slots per person, lowest-scoring evicted)

| Value | Why |
|---|---|
| `other`, `affinity` (−100..100), `shared` films, `last` year | Most relationships form on set. A director or producer at *Familiar* or closer sends offers and calls back (§3.4, §11.6). |
| `owed` (favours, −3..3) | *Call in a favour* (§3.1, part-06 §6.2) exists only when a favour exists. |
| `clash` (count) | Rivals come from real contention: losing a role or an award to each other (world-sim §5.2). |

## Per studio (100)

`kind` (indie house, mid-major, prestige house, blockbuster machine, streamer), `cash` (a studio
can shrink), and the player's `goodwill` with each studio (player detail): the holdout is money
against goodwill (§11.5).

## Per film

| Value | Why |
|---|---|
| `studio`, `director`, `genre`, `kind` (indie, studio, tentpole, sequel, prestige, TV season) | What the film is and who it suits; §11.1's offer-mix table reads `kind`. |
| `budget` | Reach, quarters, fee ceiling, box office (§4.3, §4.8, §4.10). |
| `script` (hidden) | Pillar 1's project half. The player reads it through noise that narrows with craft and with knowing the director (§4.7's sharpening read). |
| cast rows (person, billing, type, performance (hidden), notices, fee) | Credits, Persona, relationships; you and the film are reviewed separately (pillar 1). |
| `franchise`, `installment` | Sequels, holdouts, the Franchise measure. |
| start, quarters, release quarter | The calendar, and the reveal two quarters after the wrap (§3.3). |
| results: quality, critic, audience, gross, ROI, awards | The reveal and every Standing change (§4.10). |

## Per franchise

`studio`, `genre`, `installments`, `lead`, `indispensability` (the lead's hold on it), `lastYear`.
**Franchise strength** = installments × the last film's audience score / 100.

## World

Quarter index, `era` (turns every 10–15 years and moves genre demand), `genreHeat[10]` (boom and
bust, §9.3), the trades log.

## Small work (bottom rungs, §11.2)

Not films in the market: actions that are always open. *Background work*, *a commercial*, *a
theatre run*, *a student film*, *make your own short*. Each costs a quarter (a short also costs
money), pays little, raises Recognition, and meets someone (a new edge) who may matter later.
The side-work stance takes one automatically in each free quarter, and **halves your audition
reach**: it is a real trade, not "auditioning plus money".

## Ambition measures and milestones (§0.4, §11.1)

The scored ambition is the one picked at the start (or at the one refocus, which the obituary
notes). The weights can drift with age and fortune; the player is told in words when they do.

| Ambition | Measure | Milestones (each is a news item with a real effect) |
|---|---|---|
| Work | average of your best 10 billing-weighted Notices | a performance people talk about (Notices 68+ in a supporting part or bigger); five such; a showcase for a great director; best-10 average 70+ |
| Prize | honours: festival or critics' prize 1, nomination 3, win 10 | a first honour of any kind; a first nomination; a first win; a lifetime honour (60+, with 3+ nominations or a win) |
| Fortune | peak net worth, and what survived | $5M; $25M; $100M; still $20M+ at 70 |
| Run | years with a credit | 5 working years; 15; 30; still working after 65 |
| Franchise | peak strength of a franchise you lead or co-lead | a sequel; a third installment; holdout power (indispensability 60+); five installments |
| Voice | your directed films and how critics took them | direct a feature (a short does not count); a film you directed that critics loved (70+); three features of your own; a signature (three features, average critics 65+) |

## Drive (§11.1)

Each year: `progress_k` in −1..1 for each ambition (Work: this year's best Notices; Prize: honours;
Fortune: income vs floor; Run: worked or not; Franchise: a franchise film; Voice: directing or an
auteur film). Drive moves by 8 × Σ w_k · progress_k toward a resting point of 55.

## How the vector is used (so each ambition plays differently)

- **Offer mix, 2:1 at full weight.** Casting includes you as a candidate with weight
  `1 + 1.5 × (w_more − w_less)` for the film's kind (§11.1's table).
- **Signature decision per ambition.** Prize: the campaign item. Franchise: the holdout. Voice: the
  pitch. Fortune: the backend-or-fee fork and endorsements. Run: series renewals and steady parts.
  Work: theatre and the demanding-director prep beat.
- **NPC choices** are `Σ w_k · f_k(option) + τ · Gumbel`, with τ from the derived risk appetite.
- **Agents push their own ambition.** A big agency's Fortune/Franchise lean shows up as offers
  you didn't ask for; a boutique agent tends to share yours.

## Prompt budget (≤ 8 in a normal year)

A prompt is an inbox item that needs an answer; `Game` counts them. Offers arrive **batched, one
item per quarter** ("pick one or none"). A booking has at most one prep beat (only when the role
makes prep matter) and two on-set moments for a newcomer, one for a veteran (§5.12's narrowing).
The deal fork, the awards invitation and the release request appear only when live. Reveals,
milestones, the Reckoning and the trades are news: they never wait for an answer.

## Cut from the Python engine, and why

| Cut | Why |
|---|---|
| Voice, Physicality, Look, Resilience; Instinct and Presence as two values | Gates collapse into age fit and the persona; Instinct + Presence become `gift`; Resilience folds into strain and drive. |
| Palette, dials, positions, per-scene reads | §11.5: the dial reads moved critics by two points. The shoot is on-set moments (§5.12). |
| 15 genres × 10 archetypes | 10 genres and 6 types carry the typecasting idea. |
| Seven agendas, temperament roll, eight archetype policies | The ambition vector is the personality (§11.1, merged). |
| Release strategies and bid menus as prompts | Shown only when your influence changes the studio's choice (§11.5). |
| Guild pensions, strikes, territories, rating bands, merchandising | Not built: listed in the README as weaker than Python. |

## Critic review of the first draft, and what changed

The critic's points and the answers: real calendar storage (`booked` mask, future start quarters,
offers batched per quarter); spark/presence had no read (merged into `gift`, read in words);
burnout missing (`strain`); favours, goodwill, rivals missing (`owed`, studio goodwill, `clash`);
the agent was an enum (now a person); no director quality (derived from the director's talents);
Recognition restored as the bridge out of small work; Run measured years working, not leads;
Prize gained a first rung and a defined lifetime honour; Work uses best 10, billing-weighted;
Fortune's first rung raised to $5M; franchise strength defined; a short is not a feature;
offers batched; side work halves audition reach; the scored ambition is frozen at the pick.
