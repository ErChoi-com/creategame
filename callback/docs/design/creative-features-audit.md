# Making a film: audit of the creative-feature research

Status: **audit only, 2026-12-03. No code changed.** It checks 43 researcher ideas against the
TypeScript engine (`engine/src`) and the rules in `.claude/skills/callback-mechanics`. Ideas that
fit the mogul plan (`mogul-features-plan.md`, steps 1–6) are folded into it, not proposed again.
Round 2 (33 more ideas: music and VFX, the actor's craft, TV) has its own section below, with
findings F13–F21. Round 3 (30 ideas: financing, eras, industry relationships) adds findings F22–F33
and shortlist items #11–#15.

Verdicts: **EXISTS** (already built), **EXTEND** (grow an existing function or field), **NEW**
(needs new state), **FOLD** (belongs to a mogul step), **REJECT**.

## 1. What the code check found

These come from reading the code. Several matter more than any single idea.

| # | Found | Where | Rule it breaks |
|---|---|---|---|
| F1 | The edit choice does nothing to the film. `ChooseEditCut` runs `resolveEdit` and stores only an event. Release draws post luck again as `52 + 14·z[0]`. | `game/beats.ts` ChooseEditCut; `actor/reception.ts` resolveReception | Real agency (14); cause and effect (18) |
| F2 | Two test screenings. Release already screens the film (`screened`, `Purpose.screening`) to set marketing. The edit's `testScore` is a second, unrelated draw. | `game/production.ts` release | One rule per outcome (9) |
| F3 | `resolveEdit` gets the player's craft twice (as craft and efficiency) and an editor of skill 50. Editors are not people. `director/crew.ts` is orphaned. | `beats.ts` ChooseEditCut | Film roles are people |
| F4 | Only the player picks a shoot style. NPC films keep style 0. `overageTilt` and `goodwillDelta` are never read (`chaosTilt` still reaches overage through chaos). | `beats.ts` beats(); `production.ts` shoot | NPCs follow the same rules (15) |
| F5 | A pitch or develop always uses the director's favourite genre. The player cannot choose what film to make. | `playeractions.ts` favouriteGenre, PitchFilm, DevelopProject | Real agency; total freedom |
| F6 | The director sees the exact script number ("draft: 72/100"). Actors see it through noise that narrows with craft. | `PolishScript.describe` vs `offerFacts` | Perception principle (part-05 §5.1) |
| F7 | A new draft overwrites `films.writer`. Earlier writers lose the release credit, the prestige and the contact. The events (`writer_hired`, `script_rewrite`) still exist. | `market.ts` commissionDraft; release writer block | Film roles are people |
| F8 | Creative input appears on a flat `chance(0.35)`. Every option gives drive +2. `character_arc` is a fixed gain for −2 script. | `beats.ts` beats(), ChooseCreativeInput | No coin flips; every upside has a downside |
| F9 | Flat moment odds: costar 0.35, stunt 0.5. | `beats.ts` momentOdds | No fixed numbers |
| F10 | Festival premieres run only for films the player is on. Acquisition is `chance(0.65)`. Thresholds are absolute (critic ≥ 64), not measured from the world. | `production.ts` release | Rules 1, 15 |
| F11 | Script-note drift. Code `clarity` gives script +5, goodwill and momentum, so it is nearly dominant. Part-05 §5.15 says Audience up, Critic down. `noteSeverity` is unused. | `director/notes.ts`; `studio/tendencies.ts` | Doc drift; dominant option (5) |
| F12 | On-set moments run for the player only. NPC sets get chaos and chemistry from `setChaos` and `chemistryOf`, but never record what happened on set. | `beats.ts` beats() | Rule 15 |
| F13 | NPCs never choose a prep. `shoot()` gives them a number from `w0` (Work) and craft. Only `ChoosePrep` sets the transformation cast flag (bit 1), which the awards narrative reads (`yearly.ts` contention). Only the player's `live_it` costs co-stars goodwill. | `production.ts` shoot; `beats.ts` ChoosePrep | Rule 15 |
| F14 | The gift gain from immersion tests `prepVal === 85 \|\| prepVal === 75`. That is an exact match on two table values. Research on a period film (80) and every NPC prep miss it. | `production.ts` release, "Pathway 3" | Cause and effect (18) |
| F15 | NPC series leads never hold out. `TakeRole` multiplies their fee by `leadAsk`, and the studio always pays. `holdout()` (paid, recast or firm) runs only for the player. | `market.ts` TakeRole; `beats.ts` HoldOut | Rule 15 |
| F16 | Ad-lib has two doors: the `discovery` moment's "keep it for the take", and `ChooseCreativeInput`'s `adlib_take`. The second has a fixed bar of 60. | `onset.ts` MOMENTS; `beats.ts` ChooseCreativeInput | One door (10) |
| F17 | Script approval (cast bit 8) only decides whether the creative-input prompt appears. It cannot touch the script, and NPC stars never hold it. | `beats.ts` TradeFeeForCreativeApproval | Real agency (14); rule 15 |
| F18 | The player cannot make TV. `featureKind` strips `tv` ("never a TV season"). A season is one film of kind `tv`. A returning show is a franchise, and its next season is a sequel through `planSequel`. | `playeractions.ts` featureKind; `market.ts` planSequel | Total freedom (3) |
| F19 | Part-05 §5.18 gives TV renewal its own formula, `P(renewed)`, with fixed 0.94 and 0.20. Built, it would be a second rule for what `planSequel` / `sequelChance` already decide. | part-05 §5.18 vs `genre/franchise.ts` | One rule per outcome (9); no fixed numbers (1) |
| F20 | No health, injury or burnout is stored (open-calendar §12.3, cut by the user 2026-11-20). Condition is `condition(drive)` alone. Any "health cost" idea must cost drive or booked quarters. | `life/mortality.ts` | Doc constraint |
| F21 | Breaking type at release sets cast bit 2, which is `CAST_FLAGS.direct` ("they came to you"). Transformation uses the unnamed literal bit 1. Bit 128 is `vacant`, so no cast bit is free. | `production.ts` release; `game/world.ts` CAST_FLAGS | One owner per value |

## 2. Verdict on each idea

### From other games (G)

| Idea | Verdict | Where / why |
|---|---|---|
| G1 focus sliders | REJECT | A solvable spreadsheet (Mogul players' main complaint). It duplicates prep, shoot style and polish. |
| G2 genre/type fit preview | EXTEND → shortlist #4 | `fitScore`, `breaksType` and `typecastingPenalty` exist. Show them when you name cast. |
| G3 payoff by crew skill | FOLD | No crew people yet (F3). Comes with editors in #1. |
| G4 moments tagged by ambition | EXTEND (in #6) | Options already trade director, costar, notoriety and drive. Name the trade in words, not the ambition. |
| G5 odds in words | EXTEND (in #6) | `chanceWords` exists. Pitches use it, moments do not. |
| G6 chained consequences | EXTEND → #6 | `nudge`, `changeOwed` and trades for `take_scene` exist. Missing: moments never call `clashed()` or move chaos. |
| G7 deck shaped by chaos | EXISTS | `momentOdds` reads chaos, script, affinity and genre. Fix F9. |
| G8 pitch from element cards | EXTEND → #2 | Add genre (the missing element) to the pitch. `AttachStar` and the attached person's `roleAppeal` are the pushback. |
| G9 talent demands | EXTEND (in #4) | `roleAppeal` already decides. Say why someone declined, from their top ambition. |
| G10 paid shady shortcuts | REJECT / FOLD | Dirty awards campaigns already exist (`Campaign`, `caught`). Release-window games belong to step 3. |
| G11 per-scene camera/dialogue | REJECT | Click fatigue. `creative-revamp-plan` §11–12 already cut per-scene picks. Shoot style is the merged axis (#3). |
| G12 script built from parts | REJECT | An authoring treadmill. The scene-grammar v1 scrapped it. |
| G13 department morale | REJECT | Chaos already is set morale. Revisit when crew are people. |
| G14 genre-mix surprises | NEW, later | Part-09 §9.2 hybrids need a second genre column. Add it after #2. |

### Development and pre-production (D)

| Idea | Verdict | Where / why |
|---|---|---|
| D1 table read | EXTEND → #5 | Merged with rehearsal. First fix F6. |
| D2 studio vs director notes | EXISTS | `ChooseScriptNote`. Fix F11. The cut half merges into #1. |
| D3 credit arbitration | EXTEND → #7 | Fix F7 in release's writer block. No new table: the draft events exist. |
| D4 uncredited polish | EXTEND (in #7) | `PolishScript` and `HireWriter` exist. A polish under the threshold earns no credit. |
| D5 "X meets Y" comps | EXTEND (in #2) | Story layer: the pitch names the genre's latest hit and flop from the world. |
| D6 chemistry read | EXTEND → #4 | Words over `affinity` and `edgeWord`. |
| D7 casting against type | EXISTS | `breaksType` in offers, the breaking-type payoff at release, the persona reset. |
| D8 studio recasts mid-shoot | FOLD step 2 | `fillPart` and vacant parts. |
| D9 repeat collaborators | EXISTS | Affinity feeds chemistry, `setChaos`, note odds, `selfRead` and the script read. |
| D10 editor rescues the cut | FOLD into #1 | `resolveEdit(editorSkill)` exists; editors need to be hired people. |
| D11 look/camera test | REJECT | Paid information with no person behind it. |
| D12 IMAX | REJECT | One right answer for tentpoles. `productionValue(budget)` covers it. Era-gated. |
| D13 stage / location / LED volume | REJECT for now | §7.6: "Location is not modelled yet". Could later feed step 2 setbacks. |
| D14 tax incentives | REJECT | Money with no person or trade-off. Always take it. |
| D15 rehearsal | NEW (small) → #5 | Moves only contact edges. Not the actor's `prep` (`PREP.table` already exists). |

### Production, post and release (P)

| Idea | Verdict | Where / why |
|---|---|---|
| P1 test screening → keep / reshoot / recut | EXTEND → #1 | `resolveEdit` has a reshoot path. Wire it in (F1, F2). Reshoots use step 2's `extendShoot`. |
| P2 studio cut vs director's cut | EXISTS, inert → #1 | The `ChooseEditCut` options exist. Fix F1. |
| P3 later director's-cut re-release | FOLD into #8 | A reappraisal event, not a second release. |
| P4 cult afterlife | NEW → #8 | Part-09 §9.9 is designed and not built. |
| P5 studio absorbs overrun as debt | FOLD step 4 | Debt with interest is in studio-economy phase 1. |
| P6 coverage vs long take | EXISTS | Shoot styles. See #3. |
| P7 improvisation moments | EXISTS | The improvisation style, the `discovery` moment and `adlib_take`. Not merged with D15. |
| P8 fire / replace mid-shoot | FOLD step 2 | Same vacant-part path. |
| P9 weather; second unit | FOLD step 2 | Setbacks. A second-unit director would be a hired person who saves a quarter. |
| P10 trailer: reveal vs mystery | REJECT | Reception has nothing for "mystery" to act on, so it would be flavour. |
| P11 festival vs wide | FOLD step 3 | Release dates pick the festival. Fix F10 there. |
| P12 date move, sunk marketing | FOLD step 3 | Already in the plan. |
| P13 ratings | NEW, later | Part-05 §5.19 needs an intensity value with a cause. Nothing produces one yet. |
| P14 short window, chains refuse | REJECT | A distribution-era fact, not a filmmaking choice. Part-10. |

### Researcher claims that look wrong

- **Heaven's Gate (P5).** The overrun was not quietly absorbed. It helped sink United Artists, which was then sold to MGM.
- **WGA arbitration (D3).** Credit is not split by share. A later writer on an original script needs more than 50% of the final script; on an adaptation, 33%.
- **Uncredited polish (D4).** It earns no credit by definition, so it cannot dilute credit. It only costs the original writer if it pushes another writer over the threshold.
- **LED volume (D13) and IMAX cameras (D12)** are era-gated (about 2019 and 2008). NC-17 (P13) dates from 1990; before that the rating was X.
- **G7 and G5 are presented as new**, but chaos-driven moments and odds in words already exist.
- **G1.** Game Dev Tycoon's sliders split the work by design area in each phase. The script/casting/marketing mapping is the researcher's own.

## Round 2: music and VFX, the actor's craft, TV

This round adds one test: every idea must reach the world, not only the player's film. Each kept idea
names who acts on it, how NPCs make the same choice from their own stats and weights, what it writes
back, and how it shows in NPC careers. An idea that only the player could ever meet is rejected or
reworked. Verdicts are the same as above. EXISTS means already built.

Three facts decide most verdicts:
- **No health stat (F20).** The toll of a transformation, method acting or a stunt is drive (and so
  condition), booked recovery quarters, and contact edges.
- **TV is a film of kind `tv`, and its sequels are seasons (F18).** (Fixed 2026-12-06: a show's later seasons are now kind `tv`, not `sequel`; every season starts a series and an unrenewed show is cancelled, part-05 §5.18.) Renewal, spin-offs and franchise
  sales already work for it. Episodes are not modelled, so any per-episode idea has nothing to act on.
- **Crew are not people yet.** People hold six `ROLE` bits (actor, director, agent, producer, critic,
  writer). Bits 64 and 128 are free, enough for editor and composer. A cinematographer would need the
  column widened. `director/crew.ts` (`calculateEditorSynergy`, `calculateSoundSynergy`) is orphaned.

### Music and VFX (M)

| Idea | Verdict | Where / why |
|---|---|---|
| M1 composer as a hired person; temp track vs original | FOLD into #1 | The architecture rule adds roles like composers "only when needed". Here they are needed: the composer joins the editor in the post value that #1 creates, through `calculateSoundSynergy`. One `ROLE` bit, one `films.composer` column (credits by role), a population count (a few per hundred writers). The temp-track flag is rejected: it is the director keeping no composer, so it is the same hire with nobody in it. |
| M2 needle drops, song catalogue | REJECT | The most new data, and a song is not a person. A licence fee is money with no trade-off in the world, like D14's tax incentives. |
| M3 soundtrack album | FOLD step 4 | It is one more source in step 4's merchandise line (audience × genre appetite × franchise strength), not a separate system. |
| M4 original song and its award | REJECT for now | Awards have acting categories only (`awards/awards.ts`). It needs M1's composers first, then a category. Revisit after #1. |
| M5 practical vs CGI set piece | REJECT / FOLD | It would be a second axis beside shoot style. Its effects (overrun, incident risk, critics' premium) are already shoot style's chaos tilt (#3) and step 2's setbacks for effects-heavy genres. |
| M6 VFX vendor tiers; vendor collapse | REJECT | Vendors are neither people nor studios. A new entity type for one choice, and the choice is "spend more", which `productionValue(budget)` already models. |
| M7 late VFX fix or ship | FOLD into #1 and step 3 | It is #1's keep, recut or reshoot after a hostile screening. The delay is step 3's date move, which costs the marketing already spent. |
| M8 de-aging | REJECT | Era-gated (about 2019 on), done by no person in the world, and it would let budget buy around the age rule. `charAge` against real age stays the cause. |
| M9 effects that date badly | REJECT | Nothing in the world stores how much of a film is effects, so the decay has no cause. Reappraisal in either direction belongs to #8. |

### The actor's craft (A)

| Idea | Verdict | Where / why |
|---|---|---|
| A1 transformation tiers with a health cost | EXISTS → #9 | `PREP.transform`: prep 75, the awards narrative, a booked recovery quarter (`game.ts` marks it on the calendar). More tiers are click creep. The gap is F13: no NPC ever transforms. |
| A2 immersion stance | EXISTS → #9 | It is `PREP.live_it`: prep 85, drive −3, cast −8, director −8/3. A separate stance would be a second door. |
| A3 research with a real person through a favour | REJECT | Biopic subjects are not people in the world. `PREP.research` (+15 on period and crime) is the cause that exists. |
| A4 rewrite demand as a deal term | EXTEND → #7 | Give script approval teeth (F17). A holder may order one draft through `commissionDraft`, paid by the film. The writer's edge with the actor drops, and with the director if the director wrote it. NPC stars ask for the clause in `fillPart` by their Voice weight (`w5`) against `calculateNegotiationLeverage`, the same rule the player's fork uses. |
| A5 ad-lib gated by craft and the director's trust | EXTEND → #6 | Merge the two doors (F16) into the `discovery` moment. Its check reads craft plus director affinity, so trust is the cause. |
| A6 scene protection in the deal | REJECT | Unverified, and the cut belongs to the director (#1). "Give them both takes" already covers wanting your version kept. |
| A7 actor–director trust from past films | EXISTS | Affinity feeds chemistry, `selfRead` (`knowsDirector`), the `note` moment's odds and `setChaos`. Fold the visible half into #6's odds in words. |
| A8 against type to reset the image | EXISTS | `breaksType` in offers, the payoff at release (+prestige, `resetTowardMiddle`; it writes cast bit 2, which collides with `direct`, F21). Any dry spell comes from the reset legibility, not a timer. |
| A9 passion project, optioned early | EXISTS / FOLD #2 | `DevelopProject`, `HireWriter`, `AttachStar` and self-finance are the door, open to an actor who directs. NPC directors never develop, which #2 already addresses. |
| A10 voice and accent | REJECT | Story layer. Dialect already folds into research prep (`onset.ts`). "Intelligibility" has no stat and would only be flavour. |
| A11 your own stunts, with injury | EXTEND → #6 and step 2 | The `stunt` moment exists, with a flat 0.5 on action films only (F9). Odds should come from genre and budget. A failed `do_it` is a step 2 setback: `extendShoot` adds a quarter, and the actor loses drive. No injury stat. NPC leads choose by drive and their Prize weight (`w1`): a stunt reads on camera. Their Run weight (`w3`, to keep working) weighs against it. Their failures feed step 2's setback rate. Age raises the odds of failing, not the number of parts. |
| A12 immersion's toll on relationships | EXISTS → #9 | `live_it` already nudges every co-star's and the director's edges. #6's wrap rule turns a big drop into `clashed()`. |

### TV (T)

| Idea | Verdict | Where / why |
|---|---|---|
| T1 order size, pilot, cancellation | EXISTS (renewal) / REJECT (order size) | Renewal is `planSequel` → `sequelChance` from the audience edge, ROI and `studioProtectiveness`. It is the same for every studio. Do not build §5.18's separate formula (F19). Order size and pilots act on episodes, which do not exist. |
| T2 renegotiation on a hit | EXTEND → #10 | `holdout()` and `leadAsk` exist for one lead. Run them for NPC leads (F15). Per-episode pay is rejected: `leadAsk` already multiplies the season's fee. A group negotiation (Friends) is rejected for now: each lead decides alone. |
| T3 a planned write-out | EXISTS | Passing the returning offer is the exit. `fillPart` recasts the character, or the series rests. The exit beat is story layer. |
| T4 killing a regular | REJECT | Characters are cast rows, not state. Its effect is not bringing someone back, which `pickTeam` and recasting already do. The shock is story layer. |
| T5 bottle episode | REJECT | No episodes. The budget valve is the budget named at the pitch. |
| T6 ending type | REJECT | A flag with no cause, made to be gamed. An ambiguous cut and later reappraisal are #1 and #8. A series ends when `planSequel` stops, or when its owner stops making it. |
| T7 weekly vs binge | REJECT until episodes | A release choice belongs to step 3. A streamer drop has no episodes to space out. |
| T8 a spin-off from a supporting character | EXISTS | `spinoffOdds` reads the standout's notices (`standoutRow`), `FILM_FLAGS.spinoff`, `startSeries` under a head, and `SelfFinanceSequel('spinoff')`. Kind `tv` takes the same path. |
| T9 showrunner burnout and handover | EXISTS / REJECT | Burnout was cut (F20). The showrunner is the director. A drained director retires (`retireChance`), and the next season's `pickTeam` hires another. |
| T10 limited vs open run | NEW, later | Part-05 §5.18 is designed. A limited series is a `tv` film that cannot start a series. It needs the player's TV door (F18) and TV awards first. |
| T11 guest stars through favours | EXISTS | `CallInFavour`, `AttachStar` with `owed`, and named parts in `fillPart`. A guest spot is a bit part. |
| T12 room size, mini-rooms | FOLD into #7 | With credits by contribution, a season can carry several writers through `commissionDraft`. Room size is not a choice, and the claim is unverified. |

**The player's TV door (F18).** Most TV ideas need the player to be able to make a season. That is
one change to `featureKind`: offer `tv` when the studio makes it. It goes with #2 (choose the film you
pitch), not a separate system. The showrunner is the director of a `tv` film. Seasons, renewal,
spin-offs and sales then run on the rules every series uses. A TV series sells as a franchise like any
other, since `franchise_sale.ts` reads genre and studio fit, not kind.

### Research claims that look wrong (round 2)

- **Jaws (M1)** had John Williams' original score. The temp track the director kept is *2001*: Kubrick dropped Alex North's score for his classical temp track.
- **Hieroglyph (T1)** was cancelled before it aired, so it does not show "cancel after weak airings".
- **Dallas Buyers Club (A9).** McConaughey did not hold the rights. The script went round for about twenty years, and he came aboard late.
- **Lost (T9).** Lindelof's answer was a fixed end date, agreed in 2007, not a handover.
- **Top Gun: Maverick (M5)** is sold as practical, but it also used heavy VFX. "Practical vs CGI" is a mix, not a switch.
- **The INFORMS 2025 study (T7)** was not checked here. Treat it as unverified.
- **A2 and A12 are one idea.** Method acting's cost to relationships is the same `live_it` prep.

## Round 3: the connected world (relationships, financing, eras)

This round is the connective tissue. Each idea is judged by how far it lets NPC careers, studios and
the world's history come out of rules the player also lives under. The round-2 test still applies:
who acts, how NPCs choose, what is written back.

The research numbered its financing ideas F1–F9, which clash with the code findings above. Here they
are **B1–B9** (backing). Eras stay E1–E10 and relationships R1–R11. Code findings continue from F22.

Three facts frame the round:
- **The world starts in 2026 and runs forward** (`START_YEAR`). `ERA_NAMES` are all future eras. Dates
  like 1948, 1975 and 1984 are evidence for a mechanism, not a schedule to replay.
- **Edges are 24 slots per person** (`contacts/edges.ts`: `aff`, `shared`, `last`, `owed`, `clash`).
  `ensure` evicts the weakest by `keepScore`, on both sides. Every idea here fits in the five fields.
  None needs a new edge field or more slots, and each says how it holds its slot.
- **Studios live by `sizeShift`, a stored drift that fades.** It is the pattern for every
  "the industry changes" idea: a studio's own results move one stored value, and the world's shape
  comes out of many studios moving.

### What the code check found (round 3)

| # | Found | Where | Rule it breaks |
|---|---|---|---|
| F22 | About 1,000 people hold `ROLE.producer` (400 producers and 600 "execs", which get the same bit) and nothing gives them work. `population()` refills only actors, writers and directors, so producers, agents and critics die out over a career. | `game/population.ts` createWorld; `game/yearly.ts` population | Film roles are people; rule 15 |
| F23 | The era turns on a timer (`nextEraYear` += `r.int(10, 15)`), and `turnEra` picks the rising and falling genre with `r.int`, then shifts them ±15. The era's name is the next one in a fixed list. A genre with no films gets a hit score of 0, and `nextHeat` pulls every genre toward 50, so no genre can die and a dead one comes back by itself. | `world/genres.ts`; `yearly.ts` worldTurn | Cause and effect (18); no fixed numbers (1) |
| F24 | A studio's `riskAppetite` and `genreTaste` are hashed from the seed and never move. Each kind's film `mix` is a constant. No studio is ever founded, sold or closed. A loss at release can push cash below zero, but `× 0.9 + 30` pulls every studio back toward $300M (already found in the mogul plan). | `studio/tendencies.ts`; `studio/studios.ts`; worldTurn | Rule 15 ("studios rise and fall") |
| F25 | `quote()` is always called with `recentRoiNormalized = 50`, and `eraMultiplier` is never passed. A star's price never reads what their films earned. | `actor/standing.ts` quote; its callers in `market.ts`, `yearly.ts`, `playeractions.ts`, `search.ts` | Cause and effect |
| F26 | A director's warm contacts (`knownBy`: affinity ≥ 25, no clash) enter a part's candidates through a flat `r.chance(0.35)`. | `market.ts` fillPart | No coin flips |
| F27 | NPCs earn favours and never spend them. Release gives an NPC director a debt to a cast member (`changeOwed`), but only the player's actions (`CallInFavour`, `AttachStar`) spend `owed`. `fillPart` and `pickDirector` never read it. | `production.ts` release; `playeractions.ts` | Rule 15 |
| F28 | `clashed()` fires only between awards co-nominees. `clash` never fades, and `hasClash` bars a pair from `fillPart` and `inviteTeam` for good. Only eviction ends it, which is forgetting, not making up. | `yearly.ts` awards; `market.ts` | Slopes, not walls (2) |
| F29 | `pickWriter` scans every person for every new film and picks uniformly: no craft, contacts or genre. It runs inside `newFilm`, before the film has a director, which is correct, since `directorScore` reads the script. | `market.ts` pickWriter, newFilm | Scale (people × films); film roles are people |
| F30 | Player-only relationship paths. A director at affinity 70 puts only the player's name up (`directOnly`). Only the player can start with a parent (`connectStart`). `CallInFavour` makes its film at a random studio, indie or prestige on `chance(0.5)`. | `market.ts` fillPart; `game/start.ts`; `playeractions.ts` | Rule 15; no coin flips |
| F31 | Festival acquisition (round-1 F10) has no buyer. `acquired` is a word in an event, and no studio takes the film. | `production.ts` release | Rule 15; entities act on each other |
| F32 | `cohort` is the year a person entered the world. Everyone in the starting population has cohort 2026. | `population.ts` addPerson | — (limits R10) |
| F33 | `worldTurn` loops over every film ever made, each year, to find that year's releases. The cost grows with history. No round-3 feature may add another pass like it. | `yearly.ts` worldTurn | Scale |

### Financing and producers (B)

| Idea | Verdict | Where / why |
|---|---|---|
| B1 presales against a star | FOLD step 4 | An attached star already lifts the greenlight through `packageStrength(starBankability)`. The territory buyers are not entities (part-10 §10.4's five blocs are a separate project). In step 4, what a studio or a self-financing player may borrow against a film reads its package. `maxBudgetForStar` (orphaned, §14.2) is that designed form. No presale state. |
| B2 gap loan and completion bond | FOLD steps 2 and 4 | The gap loan is step 4's debt. A bond company is not a person, and its fee is money with no trade-off (like D14). Its takeover is the payer losing patience: when step 2's overrun passes what the payer can cover, the director is replaced through the vacant-part path (P8). |
| B3 negative pickup | FOLD step 3 (with E4, F31) | The half that matters is a finished film with no distributor. That is the player's self-financed film, or a producer's film (#11), sold at its festival to the studio that bids most. Reuse `bidFor`'s shape: a buyer's forecast against its cash. The buyer becomes `films.studio`. The pre-shoot contract half is rejected: a contract state with no later choice. |
| B4 turnaround | FOLD step 6 | Today a project whose momentum falls below `MOMENTUM_DEATH_FLOOR` just dies. Instead, a dropped project stays the property of the studio that paid for its drafts, and rivals bid for it through `bidFor` → `transferFranchise`, the one door for rights. The seller's floor is what it spent (`extraPay`), so "pay back the costs" comes out of the price. It matters for NPCs only once they develop (#11). |
| B5 first-look and overall deals | NEW (small) → #14 | Part-08 §8.7. One `deal` column on people (the studio + 1; 0 = none) and `dealEnd`. Round-2 #10 rejected a per-pair studio memory, which would be studios × people. This is one value per person. A studio offers a deal to a director or producer whose films beat its kind's median, by the same test as `moveStudioSizes`. The retainer is an overhead line in step 4. The holder's projects go to that studio first. A pass sends them into turnaround (B4). The player gets the offer in the inbox. |
| B6 producer roles; credit as currency | EXTEND → #11 | F22: the people exist and do nothing. Give each film a producer (`films.producer`, credited by role). Producers put together packages: a writer from their own contacts, a director and a star from their own edges (`pitchParts` already reads slots). They do not add films. `slate()` chooses among the packages on offer in place of making a film from nothing, so films per year stays tied to slate size (one door). This is the NPC pipeline round-1 #2 lacked. The producer's fee goes into the budget the way `writerFee` does. On the player's own or self-financed film there is a producer only if the player hires one. Their craft is the line producer's cost control and enters `calculateOverage`. Their contacts are the creative producer's half. That is one person, not two kinds. |
| B7 slate financing by funds | REJECT | A fund is not a person. It is step 4's debt under another lender's name. The Elliott/Universal figures are unverified. |
| B8 mini-major rise and collapse | FOLD step 4 + NEW → #15 | After step 4, a studio whose debt passes what its library is worth folds or is sold. Its franchises go through `transferFranchise`, its projects into turnaround (B4), and its deal holders go free. A new studio is founded by a person (a producer or director with the cash and the record), so the count does not only shrink. Needs an `alive` flag on studios, and every studio loop skips closed ones. |
| B9 crowdfunding | REJECT | Era-gated (about 2012), and a second door to self-finance. Backers are not people in the world. Fans (`affection`, a series' audience) already pay through the gross. |

### Eras and genre cycles (E)

| Idea | Verdict | Where / why |
|---|---|---|
| E1 contract power from owned distribution | REJECT | History before the game's start. |
| E2 auteur window from studio risk appetite | EXTEND → #13 | F24. Store a `riskShift` on studios, beside `sizeShift`, and move it in `moveStudioSizes` by how the studio's prestige and indie films did against their kind's median. `studioTendencies` returns the hashed base times `exp(riskShift)`. Everything that reads `riskAppetite` follows: `projectDifficulty`, `evaluateDirectorFriction`, round-1 #1's cut and #3's styles. One studio's prestige bomb shrinks one studio. A run of them across the town closes the window. |
| E3 tentpole economics emerge | EXISTS | `moveStudioSizes`: a studio whose films beat its kind's median makes bigger ones. A kind's `mix` could move by the same tally later. That is not proposed now. |
| E4 indie window; festival buyers | FOLD step 3 (with B3) | An indie house's slate already grows with its cash (`slate`: `health`). Real festival buyers are B3. |
| E5 franchise fatigue | EXISTS | Measured against the series' own run: `goodwill` (shortfall only), the margin trend from `prev` to `last`, `seriesBacking` and `sequelPull`. |
| E6 genre saturation and death | FOLD step 3 + EXTEND → #13 | Step 3 has same-genre releases split demand. The lower returns reach heat through `relativeHits`, so there is no second rule. For death (F23), the pull toward the middle in `nextHeat` should scale with the genre's share of that year's releases (a share, so world sizes do not matter). With no films, there is no pull: a dead genre stays down until somebody's hit revives it. Blum's "12–15 a year" must come out of the world, not be set. It is unverified. |
| E7 streaming buyer paying flat fees | FOLD step 4 | The `streamer` kind exists, and §8.3 designs the buyout. What a streamer film earns is a line in step 4's one profit formula. The evidence is weak. |
| E8 star pay as a share of expected gross | EXTEND → #13 | F25. Add a `usualRoi` column on people, blended at release like the studio's (`USUAL_BLEND`). Read it against the world's typical return (a new `norms` value, measured like the others), never against a fixed number. Two places take it. `quote` takes it in place of the fixed 50. That price only decides who says yes (`utility`, `appeal`). The pay itself is `fee()`, whose leverage today is `standingScore / 100`. The same reading must enter that leverage, or pay will not follow returns. Delete `eraMultiplier`, a fixed number. Fees are already shares of the budget (`FEE_SHARE`), and budgets follow `sizeShift`, so the $20M peaks come from budgets. B5 reads the same column. |
| E9 technology as a cost curve | REJECT | Nothing in the world produces the curve. Same reasoning as D12 and M6. |
| E10 rating bands | REJECT | P13 already waits for an intensity value with a cause. |

**The era is read, not rolled (F23).** Once #13 lands, heat, studio sizes and risk appetite move from
results. The era turn's timer and the ±15 shock then go. A new era is named when the measured shape of
the year (the leading genre by heat, the sequel share from `installmentsYear`, the median budget) has
moved further from the one the last era was named for than the world's own year-to-year spread. The trades still say "the industry has
turned", now with a cause behind it. Risk: without the shock, heat may settle. The trends harness must
show heat still moving between genres.

### Industry relationships (R)

| Idea | Verdict | Where / why |
|---|---|---|
| R1 protégé lineage | EXTEND → #12 | No new column. At release, `workedTogether` with the director reads whether this was the person's first credit (`credits` was 0). The director who took the chance gets more warmth and a favour owed back (part-06 §6.2). The mentor's later films then pull them in through `knownBy` (fixed by F26). The lineage lives in the `released` events for the story. **Slot:** high affinity keeps it through `keepScore`. A busy star may still evict an old mentor, which is believable. |
| R2 director–actor stock companies | EXISTS | `knownBy`, `rel = 0.3 · affinity` in `fillPart`, chemistry, `setChaos`. Fix F26: the pull reads affinity and `shared` instead of 0.35. Fading is `last` in `keepScore`, which is enough. |
| R3 vouching | EXTEND (bounded) → #12 | In `fillPart`, for lead and supporting parts only, the director's top three allies (affinity ≥ 70) add their own warm contacts. The vouched person enters with a share of the voucher's warmth as `rel`. A hire writes the new director edge. The voucher spends a favour the director owes them, if there is one. Cost: 3 × 24 slot reads per part. Part-06 §6.6's "Recommend someone" (designed, not built) is the player's door to the same term. **Slot:** each hire writes one new edge on both sides. |
| R4 agency packaging | EXTEND (small) → #12 | `agentsTurn` signs only actors, and `agentBlend` blends wants: neither packages. Minimal: in `fillPart`, a candidate with the same agent as a lead already cast gets `agentReach` added to `rel`. Agents for directors and writers are not proposed. "The studio takes all or none" is rejected as a wall. First fix F22: agents die out. Packaging fees for writers ended in the 2019–20 WGA–agency fight, which the research leaves out. |
| R5 feuds that avoid, settle and fade | EXISTS / EXTEND → #12 | F28. The clash weighs less with the years since `last`, computed from the stored year, with no new data. That is part-10 §10.0's "enough silent years". `hasClash`'s bar becomes a negative weight in `fillPart`'s `rel` (rule 2). Clashes also come from sets (round-1 #6). A favour settles one: part-06 §6.6's "Broker a reconciliation" is the door. The Lucas/Coppola feud is unverified; they fell out over money and stayed friends. |
| R6 reputation spreads along edges | REJECT | Notoriety already weighs in hiring (`gatekeeperScore`, `bankability`'s penalty above 55, `quote`). A leak along edges punishes people for who they know, with no act of their own. The story layer can tell it. Blacklists are an era rule (part-10 §10.7). |
| R7 comebacks | EXISTS, with F26 and F30 fixed | Notoriety fades (`NOTORIETY_DECAY`) and recognition stays. A director's warmth brings them back through `knownBy`. The affinity-70 direct offer is player-only (F30). Make it the same term for every candidate. Travolta's case was lost heat, not notoriety; Downey Jr is the notoriety case. |
| R8 word-of-mouth crew hiring | EXISTS for cast; FOLD #1 for editors and composers; EXTEND for writers → #11 | F29. The writer must still come before the director, because `directorScore` reads the script, and `newFilm` sets the script from the writer's craft. So the first writer is picked by whoever originates the film: the producer from their own contacts (#11), or the studio from a bounded sample of free writers by craft against fee and genre familiarity. That also removes the people × films scan. A director's own writer contacts enter later, at `commissionDraft` (rewrites). The Nadler figure is unverified. |
| R9 dynasties | EXTEND (small) → #12 | Make `connectStart`'s parent link a shared rule. In `population()`, a debut may be the child of an established person drawn from a bounded sample, weighted by standing. The link is a `connected` event plus an edge, exactly as for the player, so there is no parent column. The child also gets a discounted copy of the parent's top three allies. The share of children among debuts comes from how many prominent people there are, not a set rate. Giggster's 46% ("two industry parents") is unverified and probably misread. **Slot:** each inherited edge writes on the ally's side too. Keep it to three. |
| R10 cliques by cohort | REJECT | Seeded affinity with no cause. Everyone at the start shares cohort 2026 (F32). Cheap early films together (`workedTogether`) and R1 already make a Movie Brats generation. |
| R11 stars as producers hiring friends | FOLD #11 + #12 | A star who produces takes `ROLE.producer` the way an actor becomes a director (`addRole`, `became_director`). Hiring friends is `fillPart` reading `owed` (F27). Unverified. |

### Research claims that look wrong (round 3)

- **The Paramount decree (E1)** forced the studios to sell their theatres. The contract system broke
  for several reasons together: the 1944 de Havilland ruling, television, and the loss of guaranteed
  screens.
- **Baron Munchausen (B2).** The bond company took control of the money. Gilliam kept directing.
- **E.T. (B4).** Columbia kept a share of the profits. It was not just a refund of costs.
- **Travolta (R7)** was out of fashion, not in disgrace.
- **Unverified:** the 2.3× presale figure, Elliott/Universal, Blum's 12–15, Nadler's "about half",
  Giggster's 46%, the Lucas/Coppola feud, and R11.

## 3. The shortlist, ranked

Rank = (creative engagement × reuse) ÷ cost. Each item says what the player does, the chain of
cause and effect, what NPCs do, the doc section and the main risk.

Round 2 adds #9 and #10, and round 3 adds #11–#15. The numbers are kept as names. The build order after round 2 is in §5.

### 1. The cut decides (P1 + P2 + D2's cut half + D10; round 2: M1, M7)

- **The player decides and sees.** The same edit choices as today: lock or test, accept, contest, disown. The test score is now the studio's own screening, told in words ("the room went quiet at the end"). After a hostile screening, a director with a say chooses: keep the cut, recut (studio bias), or reshoot once.
- **Chain.** The choice sets one new film column, the film's post value. It replaces `52 + 14·z[0]` in `resolveReception`. Inputs: who holds the cut (`FILM_FLAGS.finalCut`), the studio roll (`studioPostLuck`), and the editor's skill and affinity with the director (`calculateEditorSynergy`). Director craft already reaches quality through `directorSkill`, so the post value does not read craft again. `screened` becomes the edit's test score, so marketing reacts to the cut. A reshoot goes through step 2's `extendShoot`.
- **NPCs.** Every film resolves its edit at wrap by the same rule. The final-cut flag or `hasFinalCut(prestige)` decides who rolls. An NPC director contests by their Voice weight against their studio trust. Studios bias by `riskAppetite`.
- **The post team are people (M1).** The editor and the composer are hired people, credited by role (`films.editor`, `films.composer`, and two free `ROLE` bits). The studio fills them when it holds the job (`studioPicks`, two more `JOBS` bits). Otherwise the director picks: skill against quote, plus affinity, so director–composer partnerships form on their own. `calculateSoundSynergy` adds to the post value beside the editor's term, which is still one value and one rule. Composers earn credits, prestige from the critic score, and edges, so they have careers, retire and die like writers.
- **Doc.** part-07 §7.7, part-05 §5.14.
- **Risk.** Final cut could become dominant. The studio's 0.55 share must stay a real alternative. Watch average quality in the trends harness: post luck must stay centred on the world's own norm.

### 2. Choose the film you pitch (G8 + G2 + D5)

- **The player decides and sees.** Pitch, develop and self-finance take a genre as well as a budget. The answer comes in words: which backers like the genre (`genreTaste`), how hot it is (`genreHeat`), your own familiarity with it (`g0..g9`), and comps from the world ("the last one, *X*, doubled its money").
- **Chain.** Genre feeds backers (`backersFor`), difficulty and demand at release, the fit of every actor cast, the director's persona update, and the genre cycle (part-09 §9.3).
- **NPCs.** Studios already choose genre in `slate()` by heat and taste. NPC directors never pitch. They are picked by `directorScore`. Extend `directorScore` to read the director's genre familiarity, so NPC directors drift to their own genres through the same fit rule.
- **Round 2 (F18).** The same choice takes the kind: a TV season when the backing studio makes TV (`featureKind` stops removing `tv`). The player then runs a show as its director. Renewal, spin-offs and sales come from the series rules every studio already uses.
- **Doc.** part-07 §7.4, part-08 §8.4.
- **Risk.** Chasing the hottest genre. Crowding (step 3) and the cycle's bust answer it.

### 3. Shoot style for every director, with its real costs (G11 / P6 folded in)

- **The player decides and sees.** The same five styles. The detail text now says what each costs: drive, cast goodwill, overrun.
- **Chain.** `overageTilt` enters `calculateOverage`. `goodwillDelta` nudges director–cast edges at wrap. `many_takes` drains cast drive (condition). A flat `perfMod` becomes a trade of ceiling against spread, so no style simply lifts acting.
- **NPCs.** At `q === start`, an NPC director picks a style from craft, drive, Voice weight and the studio's `riskAppetite`. It is the same `SelectShootStyle` apply.
- **Doc.** part-07 §7.6.
- **Risk.** Styles that change world acting levels. `norms.perf` is measured, so check that no style dominates.

### 4. Casting reads (G2 + D6 + D7 + D9 + G9)

- **The player decides and sees.** When naming someone, the casting director's note in words: fit for the part, against type, history with you and the leads, and so the likely chemistry. If they decline, why ("wants a lead", "won't do a sequel").
- **Chain.** Read-only over `fitScore`, `breaksType`, `edgeWord`, `chemistry` and `roleAppeal`. The read is noisy, using the same spread formula as the script read: sharper with craft and familiarity.
- **NPCs.** `castFilm` already decides by the same fit and appeal. This only makes the shared rule visible.
- **Doc.** part-07 §7.5.
- **Risk.** Too legible means solved casting. Keep the noise.

### 5. Rehearsal and table read (D15 + D1)

- **The player decides and sees.** On your film in casting: add a rehearsal quarter before the shoot. You learn the script read (fixing F6) and how the leads get on.
- **Chain.** Everyone billed books one more quarter through the calendar door. Director and leads `nudge` affinity: warm pairs warm, a pair with a clash flag sours. `chemistryOf` and `setChaos` read the edges at the start. The cost is real: the start slips a quarter and the cast lose other work.
- **NPCs.** Directors with a high Work weight and craft rehearse more. A cash-short studio refuses.
- **Doc.** part-07 §7.6, part-04 §4.7.
- **Risk.** Always rehearsing. A clash surfacing in rehearsal is the downside.

### 6. The set remembers (G6 + G7 + G4 + G5)

- **The player decides and sees.** Moment options state their odds in words (`chanceWords` of craft against `craftCheck`) and who they cost.
- **Chain.** A lost argument or a taken scene calls `clashed()`. Hot choices raise this film's chaos, which raises later moment odds and the overrun. Fix F8 and F9: odds come from craft, script and genre.
- **NPCs (F12).** At wrap, any billed pair whose affinity fell during the shoot, or who were cold on a hot set, record `clashed()`. NPC co-stars play the costar moment against you by their own weights.
- **Round 2 (A5, A7, A11, A12).** One ad-lib door (F16): `adlib_take` goes, and the `discovery` moment's check reads craft plus director affinity, so trust earned on past films is the cause. The stunt's odds come from genre and budget. A failed `do_it` costs the actor drive and is a step 2 setback through `extendShoot`. NPC leads decide by drive and Prize against Run, so a daredevil's films run over more often. A big edge drop from `live_it` counts at wrap like any other.
- **Doc.** part-05 §5.12.
- **Risk.** A spiral: chaos → moments → clashes. The existing limits (chaos clamp, two moments a quarter, one of each kind) hold it.

### 7. Writing credits by contribution (D3 + D4)

- **The player decides and sees.** Rewriting someone's script, or being rewritten. The release says who shares credit.
- **Chain.** Release's writer block reads the drafts from the `writer_hired` and `script_rewrite` events, not just `films.writer`. A later writer whose draft moved the script past a share of it (the WGA-style threshold) shares the credit, the prestige and the contact. A small polish stays uncredited.
- **NPCs.** Studio rewrites go through the same `commissionDraft` door.
- **Round 2 (A4, T12).** Script approval gets teeth (F17). An actor who holds it may order one draft through `commissionDraft`. The film pays, and the writer's edge with the actor drops, so it costs a relationship. NPC stars ask for the clause by their Voice weight, using the leverage rule the player's fork already uses. A TV season can carry several credited writers by the same rule.
- **Doc.** part-07 §7.4.
- **Risk.** Cost per release grows with drafts. They are capped at one a year.

### 8. Cult afterlife (P4 + P3)

- **The player decides and sees.** No new prompt. The ambiguous cut, the contested edit and the brave genre pick pay off decades later in the news.
- **Chain.** At release, a film whose critic score beats its audience score by more than the world's usual gap enters a small candidate list. It accrues `cultScore` yearly. At reappraisal, everyone credited gains prestige and the film's library income rises (step 4).
- **NPCs.** It applies to every film.
- **Doc.** part-09 §9.9.
- **Risk.** Cost. Keep a bounded candidate list, never a pass over all films.

### 9. Everyone prepares (A1 + A2 + A12; fixes F13, F14) — round 2

- **The player decides and sees.** The same five preps. Each detail now says what it costs in words: a quarter to come back from, the cast's patience, your appetite for it.
- **Chain.** Prep feeds `resolvePerformance`. A transformation sets cast flag 1, which the awards narrative reads. `live_it` nudges the co-stars' and director's edges. The drive cost lowers condition, which lowers the next performance, and feeds `retireChance`. Fix F14: the immersion gift gain reads the transformation flag and the prep, not `=== 85 || 75`.
- **NPCs.** Move `ChoosePrep.apply` into one function that takes a person. In `shoot()`, at the start, each billed NPC on a film where `prepMatters` picks a `PREP` key by their own weights. Work (`w0`) leans to table and research. Prize (`w1`) leans to transform on prestige films. Low drive weighs against `live_it`. A high gift makes wing-it viable. A transform's recovery quarter must pass the same calendar check as `ChoosePrep.blocked`, or the pick weighs against it. Their derived prep number goes. Name the transformation bit in `CAST_FLAGS` (F21). The cost is one pick per billed lead on those films.
- **Doc.** part-04 §4.6, part-05 §5.12.
- **Risk.** Log growth: emit `prep` only for billed leads. Average acting must not drift: `norms.perf` is measured, so check it in the trends harness.

### 10. Series leads negotiate (T2 + T3; fixes F15) — round 2

- **The player decides and sees.** The same holdout question. New: the trades and your own show's news when an NPC co-lead holds out, is paid, or is recast. Their part may then be offered to you.
- **Chain.** `holdout(indisp, goodwill, u)` decides: paid (the raise goes through `payOffScreen` into the film's cost, so studio profit and `usualRoi` fall), recast (`fillPart` refills the row, and `setSeriesLead` moves the lead), or firm.
- **NPCs.** In `TakeRole`, an NPC lead whose `leadAsk` is above 1 and whose indispensability passes `HOLDOUT_MIN_INDISPENSABILITY` holds out by their Fortune weight (`w2`) against their Franchise weight (`w4`). No NPC–studio goodwill is stored. Instead, the lead's affinity with the series' director stands in, and a recast records `clashed()` on that edge. A per-studio memory for NPCs is not worth a table.
- **Doc.** part-06 §6.4–6.6, part-09 §9.5. Build with mogul step 5: a signed sequel option suspends the holdout.
- **Risk.** Runaway asks. `holdOn` and the margin trend in `sequelChance` already make a costly series rest. Watch the franchise count in the trends harness.

### 11. Producers make films (B6 + R8 + R11; fixes F22, F29) — round 3

- **The player decides and sees.** Producers bring you projects. As a director you get a package
  ("a producer has a script and wants you"). As an actor you hear who is producing. A star who
  produces does it through the same door as an actor who directs.
- **Chain.** A producer builds a package: a writer from their own contacts (so the script exists
  before any director reads it), then a director and a star from their edges. Each slate slot, a
  studio picks among the packages that fit its size and taste in place of making a film from
  nothing. A package nobody takes ages and lapses. The producer's fee is in the budget, like
  `writerFee`. Producer craft enters `calculateOverage`. At release the producer gets credits,
  prestige and edges, like a writer. `pickWriter` stops scanning everyone (bounded sample).
- **NPCs.** This is the NPC pipeline round-1 #2 lacked. Which producer builds what, and in which
  genre, follows their weights, their genre familiarity and `genreHeat`. `population()` refills
  producers (and agents) like writers. The player's own film has a producer only if they hire one.
- **Doc.** part-07 §7.4, part-08 §8.3–8.4.
- **Risk.** A second door for films. There isn't one: the slate's size still sets how many films
  are made, and the packages only decide which. Watch films per year in the trends harness.

### 12. Relationships cast the films (R1 + R2 + R3 + R4 + R5 + R7 + R9; fixes F26, F27, F28, F30) — round 3

- **The player decides and sees.** The same favours, recommendations and reconciliations. NPCs now use
  them too: the trades report the director who cast his old mentor, the feud that ended, the star's
  daughter's first part.
- **Chain.** In `fillPart`, a relationship decides both whether someone comes to mind (the entry gate,
  today a flat 0.35) and how they score (`rel`). Both read affinity and shared films, favours the director owes (spent on hire), a
  fading clash (in place of the bar), a same-agent lead, and an ally's word. A first credit warms the
  edge to the director. A debut may be someone's child.
- **NPCs.** It is the same term for everyone. The player's affinity-70 offer becomes that term too.
- **Doc.** part-04 §4.12, part-06 §6.2 and §6.6, part-10 §10.0.
- **Risk.** Closed circles: the same people cast forever. The bounded searches and the noise in `utility`
  keep outsiders in. Track the share of first-time hires in the trends harness.

### 13. Studios and eras that move (E2 + E6 + E8; fixes F23, F24, F25) — round 3

- **The player decides and sees.** The trades name an era when the town has changed, and say why. A
  studio that took risks and won is easier to pitch. Your price follows what your films earned.
- **Chain.** `riskShift` and `usualRoi` (people) are each one stored, fading value, like `sizeShift`.
  Heat for a genre with no films stops coming back. The era's timer and dice go.
- **NPCs.** Every studio and every person runs the same rule.
- **Doc.** part-08 §8.2, part-09 §9.3, part-10 §10.6.
- **Risk.** A world that settles flat. Watch heat spread and studio sizes in the trends harness.

### 14. Overall deals (B5) — round 3, after mogul step 4

- **The player decides and sees.** An offer from a studio: steady money and a first home for your
  projects, for a few years.
- **Chain.** `people.deal` and `dealEnd`. The retainer is step 4 overhead. A pass from the studio sends
  the project into turnaround (B4, step 6).
- **NPCs.** Studios offer deals by the median test on `usualRoi`. Rival studios can poach at renewal.
- **Doc.** part-08 §8.7.
- **Risk.** Deals that lock talent away. Deals end, and a holder may pitch elsewhere after a pass.

### 15. Studios rise and fall (B8) — round 3, after mogul step 4

- **The player decides and sees.** Your studio folding mid-project, a new house founded by a director
  you know, a franchise sold off in a fire sale.
- **Chain.** Step 4's debt against library value decides it. Everything moves through existing doors:
  `transferFranchise`, turnaround (B4), `pickDirector` and `fillPart` for orphaned films.
- **NPCs.** Founders are producers or directors with the cash and the record.
- **Doc.** part-08 §8.5, §8.8–8.9.
- **Risk.** A town that empties or floods. Founding must follow the kind's measured returns.

## 4. How it ties into the world

Each feature is one shared rule that every film runs, not a player mini-game. The player sees it and
chooses; NPCs make the same choice through their own stats and weights.

| # | Who acts | NPC choice by | Writes back to the world | Yearly systems it reaches |
|---|---|---|---|---|
| 1 Cut | director, studio, editor, composer | prestige, Voice weight, studio trust and `riskAppetite`; crew picked by skill, quote and affinity | `films.quality`, `critic`, `audience`; studio cash and `usualRoi`; studio goodwill; edges director–editor and director–composer; editor and composer credits and prestige; `edit_cut` event and the Smithee credit | contention and awards (critic); worldTurn studio cash; population (crew careers, retirement, death); trades |
| 2 Pitch genre | director, studios, writers | `slate()` heat × `genreTaste`; `directorScore` with `g0..g9` | film genre → persona (`g` vectors), `genreHeat` cycle, studio `usualRoi` | worldTurn (heat); population (who works); trades `pitched` |
| 3 Shoot style | director, cast | craft, drive, Voice, studio `riskAppetite` | chaos, budget overrun, cast drive, director–cast edges, director craft gain | life (drive); worldTurn cash |
| 4 Casting reads | casting director, actors | `castFilm` fit and `roleAppeal` (already shared) | none new: it shows the existing rule | agents (who is pitched) |
| 5 Rehearsal | director, billed cast, studio | Work weight, craft, studio cash | affinity and clashes; calendar `booked`; chemistry → performance → notices | contention (performances); agents (lost bookings) |
| 6 Set remembers | cast, director | wrap rule on affinity change and chaos; stunts by drive, Prize and Run | `clash`, `aff`, `owed`; notoriety; condition (drive); a step 2 setback quarter and overrun; `moment` events and trades | awards (notices); life (notoriety); worldTurn cash (overruns) |
| 7 Credits | writers, director, actors with script approval | `commissionDraft` for everyone; the approval clause by Voice weight and leverage | writer prestige, credits, `lastCredit`, writer–director and writer–actor edges; film cost | population (writer careers); obituary credits |
| 8 Cult | everyone credited | the same rule for every film | prestige later; library income; reappraisal event | worldTurn; obituary and history |
| 9 Prep | billed actors, co-stars, director | `PREP` key by Work, Prize, drive and gift | `cast.prep`, transformation flag, condition (drive), craft, `booked` recovery quarter, edges (aff, clash at wrap), gift; `prep` events | contention (the transformation narrative); ambitions (drive); retirement |
| 10 Series leads | series lead, studio, series director, replacement | Fortune against Franchise weight; `holdout()` from indispensability | film cost → studio cash and `usualRoi`; `franchises.lead` and `indisp`; director–lead edge and clash; `holdout` events and trades | franchise sequel plans and sales (the margin); population (who rises in a recast) |
| 11 Producers | producer, writer, director, star, studio | weights, genre familiarity, `genreHeat`, own edges | which films the slate makes; `films.producer` and the producer's fee; producer credits and prestige; producer–director, producer–writer edges; overrun | slate and development; population (producer careers); worldTurn cash |
| 12 Relationships | directors, cast, agents, allies, parents | one `rel` term in `fillPart`: affinity, shared films, owed, fading clash, agent, an ally's word | edges (`aff`, `owed` spent, new edges from vouching and inheritance); `connected` events | casting every quarter; population (debuts with family); trades and obituary lineage |
| 13 Studios and eras | studios, everyone paid | results against the kind's median; a person's own returns | `studios.riskShift`, `people.usualRoi`, `genreHeat`; `era` events with a cause | worldTurn; pitches (`backersFor`); fees and quotes |
| 14 Deals | studio, director or producer | median test on `usualRoi` | `people.deal`, `dealEnd`; overhead | development; step 4 books |
| 15 Rise and fall | studios, founders | debt against library value; founder cash and record | studio `alive`; franchise owners; films' studio | slate; franchise sales; everyone's employer |

**Shared rules reused.** `resolveReception`, `resolveEdit`, `calculateOverage`, `setChaos`,
`chemistry`, `fitScore`, `roleAppeal`, `commissionDraft`, `nudge`, `clashed` and `changeOwed`
(contacts/edges), `studioTendencies`, `evaluateDirectorFriction`.

**Tables.** people (`craft`, `gift`, `drive`, `prestige`, `notoriety`, `g*`, `t*`, ambition weights),
films (`chaos`, `script`, `shootStyle`, `writer`, `honours`, plus the one new post value), cast
(`perf`, `mod`, `flags`), edges, studios (`cash`, `usualRoi`), franchises (through quality and
audience into `franchiseAfter`).

**When the player is not involved,** these still reach NPC careers and stories:

- a director's disowned film, and the director's cut that became a cult classic, in the trades and the obituary;
- a feud from a hot set raising the next shoot's chaos;
- a writer losing or sharing a credit;
- a genre boom started by one studio's hit;
- a method actor whom co-stars stop wanting to work with, and an NPC's transformation that wins the prize;
- a series star who priced themselves out, and the supporting player who took over the series;
- a composer who scores every film of one director, and outlives the director.

**Round-2 shared rules reused.** `PREP` and `ChoosePrep`, `prepMatters`, `holdout`, `leadAsk`,
`fillPart`, `setSeriesLead`, `payOffScreen`, `calculateSoundSynergy`, `calculateNegotiationLeverage`,
`planSequel`, `spinoffOdds`, `condition(drive)`, and step 2's `extendShoot`. New data: two `ROLE`
bits, two `JOBS` bits, `films.editor` and `films.composer` (each with an `OWNERS` line in
`layering.test.ts`), plus their population entries: a spec function like `writerSpec`, `WorldSize`
counts and population `targets`.

**Round-3 shared rules reused.** `fillPart`'s `rel`, `knownBy`, `workedTogether`, `changeOwed`,
`keepScore`, `connectStart`'s parent link, `agentReach`, `stepDevelopment`, `backersFor`,
`pitchParts`, `commissionDraft`, `moveStudioSizes`, `studioTendencies`, `nextHeat`, `relativeHits`,
`quote`, `bidFor`, `transferFranchise`. New data: `films.producer`; `studios.riskShift` and, with
#15, `studios.alive`; `people.usualRoi`, and with #14 `people.deal` and `dealEnd`. Each gets an
`OWNERS` line. Producer and agent population `targets`. There are no new edge fields and no new
tables.

**Round-3 stories with no player in them:**
- a director's first discovery, cast again twenty years later;
- a feud that cools until a film brings the two back;
- the producer whose company folded, who founds a new house with her old director;
- a prestige bomb that closes the studios' doors to auteurs for a decade;
- a genre nobody makes any more, until one cheap hit;
- a star whose price fell when his films stopped paying.

## 5. Order

Fix F1–F3 together with #1, and F4 with #3. Both are small and make choices that exist today
actually matter. #2 and #4 are small and independent. #5 needs the calendar door from step 2. #7
is a release-block change. #8 waits for step 4's library income. Check each with the trends
harness, `npm run accept` and `npm run fuzz`.

**After round 2:** 1, 2 (with the player's TV door), 3, **9**, 4, 5, 6, **10**, 7, 8.
- **#9 enters fourth.** It is a cheap rule-15 fix like F4 and F12: existing options and one shared apply. It also makes awards narratives and set feuds come from NPCs.
- **#10 goes after #6.** It is small, but it should land with mogul step 5's sequel options so the holdout and the option are designed together.
- The order of round-1 items is unchanged. The composer rides with #1, because the editor already needs the post team to be people.

**After round 3:** 1, **12**, 2, **11**, 3, 9, **13**, 4, 5, 6, 10, 7, 8, then **14** and **15** after mogul step 4.
- **#12 goes second.** It is the cheapest and most connective item: one term in `fillPart`, with no new
  data. It fixes four rule breaks (F26–F28, F30), and every later item's NPC half leans on relationships
  that actually cast films.
- **#11 joins #2.** Producers are #2's missing NPC half: #2 lets the player choose a genre, #11 lets NPCs
  originate films. Build them together. The `pickWriter` fix (F29: the bounded sample only) is a scale
  fix and should land first, on its own.
- **#13 after #9.** It needs nothing new, but changes the world's shape, so the trends harness must be
  trusted first. The era rewrite comes last within it.
- **#14 and #15 wait for step 4**, which supplies overhead, debt and library value. B4 turnaround waits
  for step 6.
- Fix F22 (refill producers and agents) before #11 and R4.
