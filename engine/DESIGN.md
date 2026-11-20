# Callback engine — what is stored, and why

Sources: `callback/docs/design/open-calendar-redesign.md` (§2–§5, §8, §11), part-00 (Decision
Test, budget, rules, ambitions), part-03 (pillars), part-04, world-sim-plan (§2–§6).

**Rule for this file:** every stored value names the choice it creates or the read it drives.
A value that does neither is cut. Values marked *derived* are computed, never stored.

## Per person (player and NPC alike, one row in the store)

| Value | Range | The player sees | Why it exists |
|---|---|---|---|
| `role` | actor / director / agent / producer / critic (bitset) | "actor-director" | Who can be cast, hired, or sign clients. One shared type (world-sim §2.2). |
| `born`, `alive`, `retired` | year, flags | age | The age cliff (§4.9) and the 90-year end. |
| **`ambition[6]`** | Work, Prize, Fortune, Run, Franchise, Voice; sum 1 | the main one, in words; progress in words | **The whole personality** (§11.1). Weights the offer mix, NPC choices, drive, and the obituary. |
| **`drive`** | 0–100 | a Reckoning sentence, never a number | How far the career serves what the person wants (§11.1). Low drive feeds trouble, burnout and early retirement; high drive carries a dry spell. |
| `craft` | 0–100 | no number; the director's read gets surer as it rises | The reliable career: raises the performance floor and narrows its spread (§4.1, §4.7). Grows with work. |
| `spark` | 0–100 | none | The lottery ticket: raises the ceiling and the chance of a transcendent take (§4.1 Instinct). |
| `presence` | 0–100 | none | The floor on your Notices; star power with audiences (§4.1). Fades a little after 55. |
| `heat`, `prestige`, `affection`, `notoriety` | 0–100 | Standing band in words, plus "rising/fading" | Standing (§4.3). Different gatekeepers weight them differently: a scandal reroutes a career instead of ending it. |
| `genre[10]`, `type[6]` | 0–100 | "the town sees you as: a thriller villain", and how sharply | Persona (§4.2). Typecasting: offers in lane, the cost of breaking type, staleness with critics. |
| `sameLane` | count | "fourth thriller in a row" | Critics' staleness penalty (§4.2). |
| `credits`, `leadYears`, `noms`, `wins` | counts | filmography, honours | Discovery bonus for new faces (§4.3); the Run and Prize measures. |
| `noticesSum`, `noticesN` | sums | "your work is well regarded" | The Work measure (lifetime average Notices). |
| `cash`, `floor`, `peakIncome` | $M | money in words and $ | The going-broke ratchet (§11.6): the floor is stickier than the career. |
| `health` | 0–100 | only once it matters ("your back is going") | Condition in the performance roll (§11.1); illness costs quarters; death. |
| `trouble` | none / using / dependent / crisis / recovering | only once it shows | Addiction as an arc (§11.2). Fed by low drive and money pressure. |
| `agent` | none / boutique / big | "repped by a boutique" | Reach into rooms vs attention (§11.3). Both take a cut. |
| `bookedUntil` | quarter index | the calendar | Every yes is a no (pillar 4): one booking per quarter, enforced. |

*Derived, not stored:* Standing score and band (§4.3 StarPower net of scandal), quote, legibility
(§4.2 concentration), temperament (§11.1: Prize+Voice − Run−Fortune = risk; Work = craft lean;
Franchise+Fortune = money lean), the ambition measure, age.

*Cache, not a stat:* `heatLastYear` — only to say "rising" or "fading" inside a band (§11.4).

## Per film

| Value | Why |
|---|---|
| `studio`, `director`, `genre`, `kind` (indie, studio, tentpole, sequel, prestige, TV, short) | What the film is; who it suits (§11.1's offer-mix table reads `kind`). |
| `budget` | Reach, quarters, fee ceiling, box office (§4.3, §4.8, §4.10). |
| `script` (hidden) | The project half of pillar 1: you don't control whether the movie is good. Read only through noise. |
| `cast[]` (person, billing, archetype) | Credits, Persona updates, relationships formed on set. |
| `franchise`, `installment` | Sequels, holdouts, the Franchise measure. |
| stage, start quarter, quarters, release quarter | The calendar and the reveal two quarters after wrap (§3.3). |
| results: quality, critic, audience, gross, ROI | The reveal and every Standing change (§4.10). |
| per cast member: Notices | You and the film are reviewed separately (pillar 1). |

## Per studio (100)

`kind` (indie house, mid-major, prestige house, blockbuster machine, streamer) and `cash`. Kind
sets the slate mix and the budgets; cash rises and falls with the slate, so a studio can shrink.

## Per relationship (sparse edge, at most 24 per NPC; the player's are uncapped)

`other`, `affinity` (−100..100), `shared` films, `last` year worked together. A director or producer
at Familiar or closer sends offers and calls back (§3.4, §11.6). Rivals are edges from the same
cohort with competing ambitions.

## Per franchise

`studio`, `genre`, `installments`, `lead` (person), `indispensability`, `lastYear`, `priorAudience`.
Sequels, the holdout (money vs goodwill), recasts.

## World

`year`, `quarter`, `era` (turns every 10–15 years and moves genre demand), `genreHeat[10]` (boom
and bust, §9.3), the trades log.

## The player only (full grain, world-sim §3.2 L0)

Inbox items and booking beats; a full record per credit (performance kept hidden until the
obituary, Notices, causes for the reveal); roles passed on and who took them; milestones reached;
whether the ambition was refocused; prompts counted per year.

## Ambition measures and milestones (§0.4, §11.1)

| Ambition | Measure | Milestones |
|---|---|---|
| Work | lifetime average Notices | Notices 70+; five well-reviewed roles; a showcase for a great director; average 68+ over 15 credits |
| Prize | awards, weighted by category | first nomination; first win; second win; a lifetime honour |
| Fortune | peak net worth, and what survived | $1M; $10M; $50M; still $20M+ at 70 |
| Run | years at lead or director level | first lead; 5 years; 15 years; a lead after 50 |
| Franchise | peak strength of a property you lead | a sequel; the third installment; holdout power; five installments |
| Voice | auteur legibility 70+ with critics behind you | direct a film; a film critics loved; a signature (legibility 70+ and critics 65+); three of your own films |

Each milestone is an inbox event with a real effect (a Heat or Prestige bump, or an offer).

## Cut from the Python engine, and why

| Cut | Why |
|---|---|
| Voice, Physicality, Look, Resilience, Instinct-as-separate-from-Spark | Gates collapse into age fit and the persona; Resilience folds into health and drive. |
| Recognition meter | Small work feeds the casting market's notice of you directly (bottom rungs, §11.2). |
| Palette, dials, positions, per-scene reads | §11.5: the dial reads moved critics by two points. The shoot is three on-set moments (§5.12). |
| 15 genres × 10 archetypes | 10 genres and 6 types carry the typecasting idea. |
| Seven agendas, temperament roll, eight archetype policies | The ambition vector is the personality (§11.1, merged). |
| Release strategies and bid menus as prompts | Shown only when your influence changes the studio's choice (§11.5). |
| Guild pension, strikes, territories, ratings bands | Not in this engine yet: listed in the README as weaker than Python. |
