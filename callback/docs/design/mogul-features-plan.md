# What to take from Hollywood Mogul — plan for approval (revision 2)

Status: **plan only. Nothing here is built until the user approves it.** Revision 2, 2026-12-03:
every step traced through the engine code and fitted to the mechanics that already exist.

Sources: four research passes on Hollywood Mogul (1993 DOS, 1997 Windows, Mogul 2 and 3, Mogul 4 on
Steam, 2025): Wikipedia, MobyGames, Film Stories, Henry Jenkins' 2006 post on Mogul 3, Retro Replay,
MyAbandonware, Gamicus, the Steam store page and discussions, the Hollywood Mogul ProBoards forum and
the Grey Dog forum. We take **ideas for systems only**, never Mogul's names, text, numbers or look.

## 1. Mogul in short

You run a studio: buy a script or a novel's rights, hire writers, actors and a director, set budgets,
run several films at once. Shoots run over, difficult talent causes trouble, random setbacks hit. You
pick a release date; genre and timing drive the box office. Players loved the depth, the production
trouble, the risk-versus-reward choices, buying hot books, franchises, and test screenings. They
disliked the clicking, "playing a spreadsheet", hunting for a magic formula, talent fields that did
nothing, and scrolling long lists.

## 2. What tracing the code found

Each Mogul idea was followed through the engine. Six things that already exist break Callback's own
rules, and the Mogul features are the natural way to fix them:

| Found | Where | Rule it breaks |
|---|---|---|
| A film's `chaos` is a random number at creation | `game/market.ts:245` | Cause and effect (rule 18) |
| On-set `chemistry` is random noise per actor | `game/production.ts:144` | Cause and effect |
| Only a film with a player-chosen shoot style can run over budget; studio films never do | `game/production.ts:158` | NPCs follow the player's rules (rule 15) |
| A person who dies or retires stays cast in films that have not shot | `game/yearly.ts:174`, `castFilm` only runs in the casting stage | A bug |
| Studio profit has two formulas: rentals − marketing − budget − back end (cash), and 0.62 × gross − budget (the trades report) | `game/production.ts:464`, `game/yearly.ts:346` | One rule per outcome (rule 9) |
| Every studio's cash moves `× 0.9 + 30` a year, the same $30M for a tiny indie and a giant | `game/yearly.ts:378` | Cause and effect; already named in `studio-economy-plan.md` |

Also found and used below: `norms` (`game/yearly.ts:365`) is the world's own measure of "typical"
and is where new typical values go; `castFilm` builds every cast row from scratch, so one part can't
be refilled without pulling the per-part logic out; the player's deal fork already has five options,
so new terms must only appear where they matter.

## 3. The steps

### Step 0. A green test baseline first

The suite has 13 failures from the uncommitted work of earlier sessions (debugger, MCP stdio, dev
MCP, spin-off, stress, trends). The trends test is the whole-game health check every step below
needs. These are fixed or explained first, or no later result can be trusted.

### Step 1. Trouble on set comes from the people on it

*Mogul: a cast and director who clash cause conflicts and overruns.*

- **Chaos.** `newFilm` stops drawing chaos at random. It starts from how far the film stretches its
  studio (`sizeStretch` in `studio/studios.ts`: a film bigger than the studio usually makes is
  harder to run) plus a little noise. When shooting starts (`shoot()`, `q === start`), the people
  are added once: the director's command against the world's typical command (a new `norms` value,
  measured like `voice`), and how many pairs among the director and the billed leads have clashed or
  dislike each other (`contacts/edges.ts`: `aff`, `clash`). Added parts (`ensembleChaos`) and the
  shoot style's tilt still add on top, as today.
- **Chemistry.** Each actor's chemistry reads their affinity with the director and the other billed
  leads. Strangers sit where everyone sits today, so nothing rises on average; friends lift it,
  rivals sink it. A small noise term stays.
- **Overruns for every film.** `calculateOverage` runs for every film from chaos, the director's
  drive and craft, not only for films with a chosen shoot style. The studio pays through the
  budget (its profit falls at release); a self-financed film already bills the player (`own_money`).
- **What it feeds that already exists:** on-set moment odds (`game/beats.ts:186`: the "pages" and
  "note" moments already read chaos and affinity), performance (`actor/performance.ts`), overruns.
- **For the player:** casting people who get on is now a real choice for a director, and an actor
  hears it in the offer ("the director and the lead have history"). No new prompt.
- **Exploit check:** an all-friends cast is calm but draws from a small pool; noise stays.
- **Risk:** every studio film can now run over, so studio money drops. Measured with the trends
  harness before step 4 builds on it.
- **Doc:** part-05 §5.12, part-07 shoot styles.

### Step 2. A shoot that runs long: deaths, departures and setbacks

*Mogul: "what happens when your lead star dies?"; weather, fire and insects stop shoots.*

One rule, `extendShoot(film, quarters, cause)`, is the only way a shoot gets longer. Three causes
use it.

- **Refilling one part.** The per-part casting in `castFilm` (`game/market.ts:1395–1500`) moves
  into `fillPart`, and the director pick into `pickDirector`. `castFilm` calls them, with a fixed-
  seed test proving casting is unchanged. A part marked vacant on a booked film is refilled by the
  same code in the next casting step, so the player can be offered it like any part.
- **Deaths and retirements** (`game/yearly.ts`). Once a year, one index of who is on which live
  film (cost: the cast rows of live films only). Not yet shooting: the part goes vacant and is
  recast; a lost director is re-picked. Mid-shoot, a lead or the director: the film stops,
  `extendShoot` adds a quarter, the scenes already shot are paid for again, and the part is recast.
  Anyone else mid-shoot: the film is finished around them and they keep a posthumous credit. Shot
  already: the film comes out as normal, with a trades story.
- **Setbacks** (new, silent). Each shooting quarter, a chance of a setback from causes that exist:
  one curve of the set's chaos (step 1), which already holds a film bigger than its studio usually
  makes and a director with little command. No genre list: the user ruled out genre-specific
  constants (2026-12-03). Most cost money (the overrun). A bad one
  adds a quarter through `extendShoot`.
- **When the longer shoot hits another booking.** Everyone free is booked for the extra quarter
  (`game/calendar.ts`). Someone booked elsewhere chooses: NPCs by their own weights (their tie to
  this director against the other part); the player gets one question: *stay and finish* (the
  other production may recast you, through the vacant-part path) or *leave on schedule* (your part
  is finished without you: a weaker performance, and the director remembers).
- **Doc:** part-05 §5.12 (moments stay; setbacks are facts, not prompts), part-11 for deaths.

### Step 3. Release dates, seasons, competition, and awards memory

*Mogul: release month and genre drive a film's box office.* Designed in part-08 §8.6; never built.

- **The date.** Today a film comes out a fixed two quarters after it wraps (`game/market.ts:242`).
  Instead, when it wraps, its studio picks a quarter in a short window, reading a shared calendar of
  films already dated. It weighs the season, the crowding, and its own need for cash (a short
  studio dates sooner, by `affords`).
- **Seasons.** More people go to the movies in the summer and year-end holidays. Nothing in the
  simulation can produce that, so it is a fact about each world: one smooth yearly curve of
  moviegoing (its height and where its peaks fall drawn per world from a realistic range, drifting
  slowly by era). The same curve for every film: no genre has its own season.
- **Competition.** At release, films in the same quarter compete in two ways that come from the
  films themselves: wide releases share screens (each film's expected opening against the quarter's
  total), and films in one genre split that genre's demand (`genreHeat`). A small drama opposite a
  tentpole loses little: counter-programming falls out, with no table of genre overlaps.
- **Awards memory.** Nominee buzz (`game/yearly.ts:44`) fades with the quarters between release and
  the year's end: voters forget. Studios that want awards (`studio_expectation` already has an
  "awards" expectation) then date late in the year, and the late-year crowd is emergent.
- **Festivals** already follow the release quarter (Sundance Q1, Cannes Q2, Venice Q3), so the date
  also picks the festival.
- **For the player:** an actor reads it in the release news and the trades ("opened against two
  other action films"). A director with final cut, or a self-financed film, chooses the date: one
  question, with the calendar in words. Moving a date costs the marketing already spent.
- **Cost:** a 16-quarter tally of dated films, updated as films are dated.
- **Doc:** part-08 §8.6, rewritten for quarters; part-10 for awards memory.

### Step 4. Studio books, with Mogul's money lines

*Mogul: overhead grows with the studio; loans; merchandise.* This is `studio-economy-plan.md`
phase 1 ("real books", next on that plan), with two Mogul additions. Built as one change.

- **One profit formula.** The yearly report reads each film's stored profit; `0.62 × gross − budget`
  goes.
- **Replace `0.9 × cash + 30`** with overhead (by studio kind and the size of its slate), library
  income (one decaying value per studio, never a pass over every film), and debt with interest
  (borrowing limited by what the library is worth), as that plan says.
- **Merchandise.** A film earns merchandise money on one curve of its audience and its franchise's
  strength (`genre/franchise.ts: strength`): little for a one-off, rising steeply for a series people
  keep coming back to. No genre table. It is a line in the one profit formula, so studios learn that
  strong franchises pay (through the slate rules they already use).
- **Merchandising points.** A new option in the existing deal fork (`game/beats.ts:161`), shown
  only on films the studio expects to sell toys from, so the fork does not grow everywhere.
- **For the player:** the history and obituary show merchandise as its own money line; a Fortune or
  Franchise build gets a long bet.
- **Doc:** part-09 §9.7; studio-economy-plan phase 1.

### Step 5. Sequel options at today's fee

*Mogul: sequel contracts with set terms.* The Python engine had multi-picture deals; part-05 names the trap.

- When a studio casts a lead on a film it hopes will become a franchise, the deal fork may offer
  "sign for the sequels": the next film's fee is fixed now, a step above today's.
- **Signed:** the holdout (`genre/franchise.ts: holdout`) does not apply while the option runs; the
  studio counts on you. **Not signed:** you can hold out later at your new price, and the studio
  can recast. Walking away from a signed option costs goodwill with that studio.
- NPC leads decide by their own weights, so studios with cheap returning leads make sequels more
  readily. Watched in the trends harness for runaway sequels.
- Stored on the franchise row (`game/world.ts: FRANCHISES`): until which installment, at what fee.
- **Doc:** part-05, part-06 §6.4–6.6.

### Step 6. The rights market — separate approval

*Mogul: buying a novel's rights is the heart of the game; players asked for bidding on hot books.*

- An unmade book, comic or true story is a **franchise with no films yet**, written by a real writer
  (film roles are people) and held by its author. Studios and the player bid through the existing
  `bidFor` and `transferFranchise` (`game/franchise_sale.ts`, the one door for sales). Its
  readership rises and falls each year and feeds the same series pull a sequel reads. The first film
  is installment 1.
- A player who directs gets a develop action, "option a book" (part-07 already designs it); §9.4's
  fidelity choice applies.
- Needs an author column and titles for properties with no film yet. Largest step; built last.

## 4. Dropped after tracing

| Idea | Why |
|---|---|
| Pay-or-play | After casting, a Callback film almost never collapses (collapse happens at casting or in development), so there is nothing to protect. |
| Who the campaign sells | Billing already decides who the release credits, and the opening already reads the top names. It would be a second rule for one outcome. |
| About 100 talent fields | No new attribute when one fits; drive, ambition and the contact graph cover them. Mogul players said they did little. |
| A special-effects budget slider | One right answer per genre; budget size and shoot style carry it. |
| 19 foreign markets | Busywork; part-10 §10.4 already chose five blocs, a separate project. |
| Studio perks (jets, real estate) | The player's lifestyle spending already does this. |
| Hot-seat multiplayer; TV episode lengths; a fixed game length | Out of scope, no real choice, or already better. |

## 5. Lessons from what Mogul players disliked

- **Clicking:** every new step has a default that someone in the world takes. Only three new
  questions are added (stay or leave a long shoot; pick a date when you hold final cut; sign for
  sequels), and each appears only when it matters.
- **"Playing a spreadsheet":** every effect is told in words with its reason, through people.
- **Magic formulas:** every new effect keeps noise and reads the world, so it can't be solved.

## 6. How each step is checked

- Unit tests per rule, named for the behaviour, with the bug each guards.
- Fixed-seed test that the `fillPart` refactor leaves casting unchanged.
- The trends harness (`scripts/trends.ts`, `test/trends.test.ts`) after every step: no runaway, no
  collapse, no creep. New lines for overrun rate, release crowding by quarter, merchandise share,
  sequel share.
- `npm run accept` and `npm run fuzz`; full-size playthroughs on the restarted `callback-ts` server
  as an actor, a director and a franchise chaser.

## 7. Order and size

| Step | Size | Needs |
|---|---|---|
| 0 green baseline | unknown until looked at | — |
| 1 people cause trouble on set | small | 0 |
| 2 shoots that run long (deaths, setbacks, clashes) | medium (the `castFilm` refactor) | 1 |
| 3 release dates, seasons, competition, awards memory | medium | 0 |
| 4 studio books with merchandise | large (studio-economy phase 1) | 1, 3 |
| 5 sequel options | medium | 4 |
| 6 rights market | large | separate approval |

## 8. Decisions (user, 2026-12-03)

1. Seasons are drawn per world from a realistic range, drifting slowly by era. Revised the same
   day: nothing genre-specific is hard-coded; seasons, setbacks and merchandise are each one curve
   of things the film already has.
2. Step 4 is built as studio-economy phase 1 together with merchandise.
3. The rights market comes after steps 0–5.
4. Steps 0–5 approved, to be built in order.

## 9. Progress

- Step 0: done. The baseline tests pass except the trends harness (studio cash runaway, fixed in step 4).
- Step 1: built. Chaos starts from budget pressure (`sizePressure`: where the budget sits in the studio's range; `sizeStretch` read 1 for almost every film, so it could not separate them). The people add to it once at the start of the shoot, measured against a new `norms.command`. Chemistry follows affinity. Every film can run over. Measured on two small worlds over 15 years: chaos median 0.30, 90th percentile 0.50, about 10% of films above 0.5 (the old uniform draw put 50% there). Doc: part-07 §7.6.
- Step 2: built. Deaths and retirements leave the films people are booked on (`leaveFilm`), and casting refills the empty part (`recast`, the same `fillPart` as first casting). A death mid-shoot stops the film a quarter (`extendShoot`). Setbacks come from chaos and genre. An overrun that runs into a later part is chosen by the person's own weights (`roleAppeal` plus their tie to each director); you get one question. Extended shoots: 0.4–0.7% of released films. No dead person is left cast on a booked film. Docs: part-05 §5.12, part-11 §11.7.
- Genre traits (user, 2026-12-03): no fixed genre numbers. A genre may have a feature, as a range each world draws its own value inside (`genre/traits.ts`); setbacks are a curve of chaos plus that drawn genre risk. The MCP debug world view lists every draw.
- Step 3: built. Seasons, competition, studio dating at the wrap, your date question, release news, awards memory (`world/seasons.ts`, `norms.crowd`). Not built: studios dating late for awards (no money reason yet), moving a date after it is set. Docs: part-08 §8.6, part-10 §10.3.
- Step 4: built. Studio books (studio-economy-plan phase 1, with an owner payout as the sink the old drift hid), merchandise as a line in each film's profit, merchandising points in the deal fork, toy money in the release news. Event weight kept down: `studio_year` drops `cashDelta` (derivable), zero fields and quiet years. Open: mid and blockbuster cash grows with the franchise runaway. Docs: part-09 §9.7, studio-economy-plan Progress.
