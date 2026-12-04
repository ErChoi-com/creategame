# Callback engine — what is stored, and why

Sources: `callback/docs/design/open-calendar-redesign.md` (§2–§5, §8, §11, §12), part-00 (Decision
Test, budget, rules, ambitions), part-03 (pillars), part-04, part-06, world-sim-plan (§2–§6).

**Rules for this file.** Every stored value names the choice it creates or the read it drives; a
value that does neither is cut. *Derived* values are computed, never stored. **The engine
simulates and records facts; it never scripts meaning** (§12): breakouts, comebacks, rivals,
typecasting and milestones are readings made by the story layer, not engine events.

## Three layers (§12.1)

| Layer | Where | Owns | Never does |
|---|---|---|---|
| Simulation | `src/core`, `actor`, `director`, the domain packages, `game` | State, systems, actions, people, RNG | Write prose; trigger anything "for the story" |
| World event log | `World.log`, schema in `schema/events.schema.json` | Every fact in order, with actors and causes | Hold opinions |
| Story layer | `src/story` (may import only `core` and `actor`; a test enforces it) | Checks over the log and every sentence the player reads | Change or read simulation state |

Events carry no text: §4.1's `Event.text()` became story-layer templates. `Action.describe()`
stays, because it presents a choice; it does not interpret what happened.

## Per person (player and NPC alike: one row in the store)

| Value | Range | The player sees | Why it exists |
|---|---|---|---|
| `role` | actor, director, agent, producer, critic, writer (bits) | "actor-director" | Who can be cast, hired or sign clients. One person type (world-sim §2.2). |
| `born`, `alive`, `retired` | year, flags | age | The age cliff (§4.9) and the end at 90. |
| **`ambition[6]`** | Work, Prize, Fortune, Run, Franchise, Voice; sum 1 | the main one; progress in words | **The whole personality** (§11.1). It weights what the person wants from every option: which parts they go for and accept, whom agents sign, whether to campaign. Never read by the people offering. |
| **`drive`** | 0–100 | one Reckoning sentence, never a number | How far the career serves what the person wants (§11.1). It is the Condition input of the performance roll (55 + 0.45 × drive: wanting it shows on camera). Low drive makes NPCs drift and retire early. *Lie low* restores it. |
| `craft` | 0–100 | your read of your own work gets surer as you work | Learned. Raises the performance floor and narrows its spread: the reliable career (§4.1, §4.7). Grows with work, theatre and prep. |
| `gift` | 0–100 | a read in words after a few credits ("the camera loves you") | Innate presence and instinct, merged. Raises the ceiling and the chance of a transcendent take: the lottery-ticket career. Fades a little after 55. |
| `heat`, `prestige`, `affection`, `notoriety` | 0–100 | Standing band, plus "rising / holding / fading" | Standing (§4.3). Each gatekeeper weights them differently, so a scandal reroutes a career instead of ending it. Heat jumps on a hit and fades fast (§11.4). |
| `recognition` | 0–100 | "people are starting to know your face" | The way in from small work (§4.3 v9, §11.2): it raises your exposure to casting and counts for supporting parts. |
| `genre[10]`, `type[6]` | 0–100 | "the town sees you as a thriller villain", and how sharply | Persona (§4.2): typecasting, the cost of breaking type, staleness with critics. |
| `kind[6]` | 0–100 | "they think you mostly do tentpoles" | Persona's third vector: **what kinds of film you say yes to**, learned from every acceptance and every pass (yours and NPCs'). Casting reads it as how likely you are to accept (§12.3). It replaces the fixed per-ambition offer table. |
| `sameLane` | count | "your fourth thriller in a row" | Critics' staleness penalty (§4.2). |
| `cash`, `floor`, `peakIncome`, `peakCash` | $M | money in words and $ | The player's `floor` is the yearly spending they set, from $60K to $1M, and it stays fixed until they change it. Each year it buys a small bonus to heat, prestige and notoriety (0 at $60K, +1 at $150K, +2 at $300K). Other people keep the income ratchet (§11.6): the floor follows the peak. The player's money is gross, less team costs (each agent or publicist: a share of gross, or a set fee in $M a year; §13.1), then 45% tax on what is left. A set fee is paid even with no income, so a year can go negative. With nobody hired there are no costs at all. You cannot take a set fee while in debt. A broke life halves its spending, never below $60K. |
| `agent` | a person id, or none | "repped by Dana Reyes, a boutique" | The agent is a real person (§11.3). |
| `booked` | 16-bit mask of the next 16 quarters | the calendar row | Every yes is a no (pillar 4). Offers name a future start quarter; a clash is shown in words; one booking per quarter is enforced. |
| counters: `credits`, `workYears`, `leadYears`, `noms`, `wins`, `honours`, `noticesSum/N`, `dirCredits`, `dirCriticSum`, `bestFranchise` | counts and sums | filmography, honours | Discovery bonus for new faces (§4.3); director record for pitching (§7). |

*Derived, not stored:* Standing score and band, quote, legibility, age, director skill and
command (open-calendar §14.6: craft, gift, the Voice weight against the world's typical one, and films directed; never Prestige), temperament (§11.1), what a role
offers each ambition (from its facts: script read, director, fee, franchise, budget).

*Caches, not stats:* `heatLast` (last year's Heat, for "rising/fading"); `clients` (an agent's
client count, recomputed yearly); the year scratch (`yIncome`, `yNotices`, `yBilling`, `yFlags`,
`yHonours`) that feeds drive and Heat decay and is cleared each year.

## Per relationship (sparse: 24 slots per person, lowest-scoring evicted)

| Value | Why |
|---|---|
| `other`, `affinity` (−100..100), `shared` films, `last` year | Most relationships form on set. A director who knows you puts you up for parts (§3.4). |
| `owed` (favours, −3..3) | *Call in a favour* (part-06 §6.2) exists only when a favour exists. Earned by making a director look good, or carrying a co-star. |
| `clash` (count) | Contention: competing for the same award. Rivals are a story-layer reading over these facts. |

## Per studio (100), per film, per franchise, the world

- **Studio:** `kind` (indie house, mid-major, prestige house, blockbuster machine, streamer) and
  `cash` (a studio can shrink). The player's `goodwill` per studio: the holdout is money against
  goodwill (§11.5).
- **Film:** studio, director, genre, kind, budget, hidden `script`, cast rows (person, billing,
  type, hidden performance, notices, fee, prep, on-set shift), franchise and installment, start,
  quarters and release, results. `ev` is the id of its release event (for causes).
- **Franchise:** studio, genre, installments, lead, indispensability, last year, last audience.
- **World:** quarter, Era, genre heat, the event log.

## The event log (§12.2)

Every record is `{v, id, t, kind, actors, data, causes}` (`id` added to §12.2's shape so causes
can point at it). 38 kinds, listed with their fields in `schema/events.schema.json`; a test checks
every event of a played career against it. **Levelled detail:** offers, prep, on-set moments,
deals, answers and the yearly summary exist only for the player; favours, agent signings and
retirements are logged for the player and anyone within two steps of them; releases (with the
cast list), awards, deaths, debuts and the Era are logged for everyone. A person's history is the
log filtered by their id. The player's credits, roles passed on, news and year cards are not kept
anywhere else.

## Small work (bottom rungs, §11.2)

Always open: *background work*, *a commercial*, *a theatre run*, *a student film*, *make your own
short*. Each costs a quarter (a short also costs money), pays little, raises Recognition, and meets
someone. The side-work stance takes one in each free quarter. A quarter you are working in, booked or
under side work, **halves your applications**: some still go out, fewer than when you are only
looking (the user's rule, 2026-11-27). Only parts that fit your calendar count, so a long booking can
leave none, and with a single open part both send one. A person holds at most one part on a film, and a pending offer
counts. The one exception is a part you name yourself for.

## Ambition measures and milestones (story-layer checks, §0.4, §12.3)

The scored ambition is the one picked at the start, or at the one refocus. A milestone has no
mechanical effect of its own: the award, the money or the film already moved the simulation.

| Ambition | Measure | Milestones |
|---|---|---|
| Work | average of your best 10 billing-weighted Notices | Notices 68+ in a real part; five such; Notices 70+ in a film critics loved; best-10 average 70+ |
| Prize | wins, nominations, other honours | a first honour (critics' or festival prize, or a festival short); a first nomination; a first win; a lifetime honour (60+, with 3+ nominations or a win) |
| Fortune | peak net worth, and what survived | $5M; $25M; $100M; still $20M+ at 70 |
| Run | years with a credit | 5 working years; 15; 30; still working after 65 |
| Franchise | how far you led a franchise | a sequel; leading a third installment; being asked whether to hold out (the studio can't replace you); five installments |
| Voice | your directed films and their reviews | direct a feature (a short does not count); one critics loved (70+); three features; three features averaging 65+ |

## How the vector is used (so each ambition plays differently, §12.3)

- **Your own choices:** the parts you apply for (and a big agency submits you for, blended with
  its own wants), the offers you take, what NPCs accept, whom agents sign, who campaigns. Each is
  `Σ w_k · f_k(option)` over facts the person can see.
- **The town reads what you do, not what you want:** the `kind[6]` vector, learned from yes and no.
- **Drive:** each year `progress_k` in −1..1 per ambition (best Notices, honours, income against
  the floor, worked or not, a franchise film, directing). Drive moves by 8 × Σ w_k · progress_k
  toward 55. Weights drift: what you got quiets, money trouble raises Fortune, age raises Run and
  Voice. The player is told in words when a want grows.

## Prompt budget (≤ 8 in a normal year)

A prompt is an `asked` event in the log. Offers arrive **batched, one item per quarter**. Prep is
asked only when the role makes it matter. On-set moments happen when the set's state makes them
likely (a weak script, a director you don't get on with, a struggling co-star, an action film, a
chaotic production), at most two a quarter. The deal fork, the holdout and the awards invitation
appear only when live. Reveals, milestones, the Reckoning and the trades never wait for an answer.

## Known simplifications (rules that bypass another rule)

- A greenlit film that finds no lead through the offer roll settles for the best available lead
  who says yes (§5.2's cascade): the one place the offer odds are bypassed.
- The player applies to specific parts each quarter (full grain); NPCs reach casting through the
  coarse exposure sample. Both use the same exposure rule, including the agent's reach.

## Cut from the Python engine, and why

| Cut | Why |
|---|---|
| Voice, Physicality, Look, Resilience; Instinct and Presence as two values | Gates collapse into age fit and the persona; Instinct + Presence become `gift`; Resilience folds into drive. |
| Health, strain (burnout) and addiction (user cut, §12.3) | NPCs retire and die by an age hazard; the player's career ends at 90. Prep's body costs became calendar and relationship costs. |
| The fixed per-ambition offer table, milestone rewards, scripted agent approaches (§12.3) | Offers come from the production's utility and what it learned about you; milestones are readings; agents sign by their own utility. |
| Palette, dials, positions, per-scene reads | §11.5: the dial reads moved critics by two points. The shoot is on-set moments (§5.12). |
| 15 genres × 10 archetypes | 10 genres and 6 types carry the typecasting idea. |
| Seven agendas, temperament roll, eight archetype policies | The ambition vector is the personality (§11.1, merged). |
| Release strategies and bid menus as prompts | Shown only when your influence changes the studio's choice (§11.5); not built yet. |
| Guild pensions, strikes, territories, rating bands, merchandising | Not built: listed in the README as weaker than Python. |

## Critic review of the first draft, and what changed

Real calendar storage (`booked` mask, future start quarters, offers batched per quarter);
spark/presence had no read (merged into `gift`, read in words); burnout (`strain`, later cut with
health by the user); favours, goodwill, rivals (`owed`, studio goodwill, `clash`); the agent became
a person; director quality is derived from the director's talents; Recognition restored as the
bridge out of small work; Run measures years working; Prize gained a first rung and a defined
lifetime honour; Work uses best 10, billing-weighted; Fortune's first rung is $5M; a short is not
a feature; side work and booked quarters halve applications; the scored ambition is frozen at the pick.

## Release money display (display-only)

A release's money lines are derived when a history is read (`story/history.ts`, `financeLines`):
budget, gross, marketing, studio profit, the player's pay and back-end bonus, all in `money()`
format (thousands below $1M). Events log these to $1K resolution.

Revenue is split for display, in two ways that do not touch the math:

- **Home and abroad.** Every theatrical release shows a domestic and an international figure that
  add up to its total. TV shows no home-and-abroad split. The domestic share is a placeholder by
  film kind, tilted by genre, with seeded noise (`SPLIT` in `story/history.ts`). Nothing in the
  design sources gives these shares.
- **TV.** A TV season's total is shown as licensing plus advertising. Licensing is anchored to
  Python's streaming result (`session.py`, `license_value_millions`, which is the revenue figure).
  Advertising is the rest. The licensing share is a placeholder with seeded noise. The total still
  comes from the same reception formula as theatrical, so the split does not add a new revenue source.

Randomness uses its own stream (`Purpose.split`, keyed by world seed and film id), so one world
always splits a film the same way, and the shoot and release streams are unchanged.

Gross, ROI, profit and studio cash are not changed by any of this. This is not the territory
system: the five-bloc market in part-10 §10.4 is still not built and stays in the Cut table.
