# PART 9 — GENRES, FRANCHISES, AND THE TIE-IN ECONOMY

Everything in this Part is about one idea: **a film is not the product. A film is the thing that creates the product.** Star Wars has taken $10.3B at the box office and $32B in merchandise — the movies are 22% of the franchise. Any simulation that stops at the box office is missing three quarters of the business.

## 9.1 Genres are economies, not labels

Right now the doc treats genre as a modifier on a critic score. It should be a different game per genre. Each one has its own budget norms, profit shape, award ceiling, and effect on your career.

| Genre | Typical budget | Profit shape | Critics | Award ceiling | What it does to a career |
|---|---|---|---|---|---|
| **Horror** | $3–20M | **Best in the game.** ~173% average ROI; 16 of the 50 most profitable films ever | −5 | Very low | Builds a fanbase that never leaves. Hard to escape. |
| **Comedy** | $20–50M | Reliable, rarely huge | −4 | Low | Highest Affection gains; critics never respect you |
| **Drama** | $10–40M | Poor | +4 | **Highest** | Prestige-dense, money-poor |
| **Action** | $80–200M | High variance | −3 | Low | Physicality gate; ages out hardest |
| **Thriller** | $20–60M | Solid middle | +1 | Medium | The safest lane for a working actor |
| **Sci-fi** | $60–200M | Very high variance | 0 | Medium | Big merchandise upside |
| **Romance** | $15–40M | Moderate | −2 | Low | Affection engine; brutal age curve |
| **Animation** | $80–180M | Good, and **the biggest merchandise multiplier in the game** | +2 | Separate category | Voice work — no Look gate, no age cliff |
| **Musical** | $50–150M | Boom and bust | +3 | High | Hard Voice gate; era-dependent |
| **Period / war** | $40–120M | Poor to moderate | +5 | High | Prestige machine, expensive to make |
| **Family** | $50–150M | Good | −2 | Low | Merchandise engine; content restrictions |

*(v9 — Animation sits oddly in this table, and it's worth saying why rather than leaving it unexplained: §4.2's `GenreAffinity` — the vector Persona and typecasting actually track — has ten entries, and animation isn't one of them, because it isn't a genre in that sense. You can make an animated comedy, an animated family film, an animated period piece. It's the production medium, and §10.5 treats it that way — "Voice / animation," a lane defined by what gate it removes (no Look, no age cliff), not by what story it tells. This table keeps its own Animation row because the economics genuinely are distinct — the merchandise multiplier and budget norms don't belong to any one of the ten genres — but a role's `archetype`/`genre` tags underneath an animated film are still whichever of the ten actually fit it, and Persona updates against those, not against "animation" as its own affinity.)*

### Why horror matters more than it looks

Horror's numbers are real and extreme, and they create the design's most important on-ramp: **it is the one genre where a nobody with no Standing can make a film that actually works.** Budgets are small enough to self-finance, the audience doesn't care about stars, and critical failure barely dents the returns.

So horror should be where struggling actors and first-time directors go, and it should genuinely work — while also being the hardest lane to leave. A horror star at 40 with high Legibility and low Prestige is a real, common, and interesting place to be stuck.

## 9.2 Subgenres and hybrids

Each genre holds 4–6 subgenres with their own demand cycles — horror splits into slasher, supernatural, folk, body, found-footage, elevated. Subgenres boom and die faster than genres do.

**Hybrids** average the demand of both parents, take a −8 marketing penalty (harder to sell in one sentence), and get a +6 critic bonus if `ProjectQuality > 70`. So a horror-comedy is harder to open and easier to love — which is why they're rare and why they become cult films (§9.9).

## 9.3 Genre cycles — the boom and the bust

The most important addition in this Part. Genres are not stable; they surge after a hit, flood with imitators, and crash. *(The formula below reads "every film in g that returned ROI > 2.5" as though a whole population of films is resolving every quarter whether or not the player is in any of them — because it is: §10.0 is where that population actually comes from.)*

```
Every quarter, for each genre g:

    GenreHeat[g] ×= 0.88
    GenreHeat[g] += 30   for every film in g that returned ROI > 2.5

    greenlit[g] = 1.0 + 1.2 × (GenreHeat[g] / 25)
        → those films release 8 QUARTERS LATER        ← the lag is the mechanic

    GenreDemand[g] += 0.30 × GenreHeat[g] / 4        // appetite grows
                    − 2.00 × (released[g] − 1.0)     // saturation
                    + 0.045 × (58 − GenreDemand[g])  // appetite recovers in absence
    GenreDemand[g] clamped to [15, 95]
```

*TypeScript engine:* demand moves once a year. It drifts back toward 50 with noise, takes the era's
turns, and follows the year's films. Each genre's films are scored by how far they earned above or
below cost, then measured against the average genre that year. A genre rises only by doing better
than the others, so average demand doesn't climb when the whole market does well. How hard it drifts back
(0.025–0.07 a year), how much it wanders and how hard it follows hits are drawn per world from ranges
(`genres.ts` DEMAND_RANGES), so one world's booms run ten years and another's twenty-five. Each era lasts
6–20 years and lifts one genre and sinks another by 8–22 points, drawn per era (`ERA_RANGES`).

**Verified over 400 genre-histories of 60 years each:**

| Metric | Result |
|---|---|
| Time spent in boom (demand > 70) | **5%** |
| Boom years per 60 | median 3 |
| Bust years per 60 (demand < 48) | median 14 |
| Demand standard deviation | 10.0 |
| Genres booming at any given moment (of 11) | **~0.5** |

So a genre boom is a notable event that happens every few years somewhere in the industry, and a *bust* is the ordinary condition — most genres spend most of their time below their own baseline, recovering. Sample 60-year traces:

```
++++++++++++***+========++*#*+==--======++*++***+=-----=+==-
++++++++++++***#**+=------=++==++====+==-=+++**+---==------=
++++++++++++***++++===========++++++++**++=======+**+**##%#+
```

**Two failure modes to avoid**, both of which I hit while tuning. A weak saturation term sends demand into a death spiral — it collapses to the floor and never recovers, because nothing restores appetite. A weak greenlight response makes demand ratchet upward forever and never crash. **You only get real busts when the imitator flood genuinely overshoots**, which needs both a strong saturation coefficient and a strong greenlight response. The recovery term is what stops the spiral.

**The lag is the mechanic.** A film takes roughly two years from greenlight to release. So the imitators that a hit inspires arrive exactly when the audience has moved on. Chasing a boom is almost always wrong and always tempting — and the studios who read the cycle correctly buy in *during* the bust, when the genre is cheap and nobody wants it.

This is not theoretical. In 2000, one of the top ten films was a franchise sequel. By 2022 it was all eleven of the top eleven. Then the same trend reversed. A player should be able to live through a full cycle and feel it.

## 9.4 Where scripts come from — the adaptation market

Original screenplays are one source among many, and the others come with an audience attached.

| Source | Rights cost | Built-in audience | Catch |
|---|---|---|---|
| **Original screenplay** | Cheap | None | You're selling an idea, not a name |
| **Novel** | Moderate | Small, loyal | Author has opinions and sometimes approval |
| **Comic / graphic novel** | High | Large, vocal | Fidelity pressure is severe |
| **Video game** | High | Large, young | Historically a graveyard; the market is currently reversing |
| **True story** | Life rights (see below) | Moderate | The real person is an NPC |
| **Stage play** | Moderate | Prestige audience | "Stagey" critic risk |
| **Foreign remake** | Low–moderate | None domestically | The original's fans will compare, loudly |
| **Toy line / brand** | Very high, or free with strings | Enormous | See §9.7 — the toy company gets creative input |
| **Public domain** | Free | Everyone knows it | So does every rival studio |

### Fidelity: pick your approach

```
faithful      → +12 fan goodwill, −4 critic ("inert", "reverent")
loose         → +6 critic upside, 40% chance of fan backlash
in-name-only  → no fan bonus, no backlash, and you paid for a title
```

**Fan backlash** is its own event: `Notoriety +10`, and a review-bombing effect that knocks `AudienceScore` down by 6–14 *without any relationship to how good the film is.* That's a useful wedge — it lets a genuinely good film be publicly hated for reasons outside quality, which happens constantly and which no reception model usually captures.

### Life rights

For true stories you must acquire rights from the real person or their estate. They're an NPC with opinions about their own portrayal, approval over the script, and the ability to walk mid-production and take the rights with them. Playing a living person who is watching you play them is a great source of scenes and a real production risk.

### TS note (2026-12-10, re-applied from the 2026-12-07 build)

What the engine has, in `src/genre/adaptation.ts`: the five source types in the table above except foreign remakes, toy lines and public domain (novel, comic, true story, video game, stage); popularity tiers obscure / known / beloved at 0.45 / 0.40 / 0.15, scaling both effects ×0.4 / ×1.0 / ×2.0; 12% of fresh slate originals (non-franchise, non-TV) are adaptations; reception carries a built-in audience of +10 and a critic / fidelity risk of −5, both scaled by popularity; the player can option a source for a film of theirs in development (`develop:option:<film>`, naming the source), paying the rights ceiling from personal cash (3% of budget for novel / stage, 3.5% for true story, 7% for comic / video game) for 0.2 × the source's pull in momentum. What it does not have, deliberately: cross-medium animated / live-action pairs, the fidelity dial and fan backlash, life rights as an NPC, the marketing discount, and haggling.

## 9.5 The shapes a franchise can take

The v1 sequel curve was wrong. Real data shows the **first two installments usually out-earn the third**, and audience reception bottoms out around the fifth or sixth. Corrected:

```
SequelBonus(n) = base[n] × (priorAudienceScore / 65)

base = { 1st sequel: +32,  2nd: +30,  3rd: +20,
         4th: +12,  5th: +6,  6th: +2,  7th+: 0 }
```

So the first sequel is usually the most profitable film in a franchise, the well runs dry around six, and quality-of-the-last-one gates everything.

*(v41 — the table above is the **centre line** for a typical franchise, not a lookup. No two properties follow it exactly.)*

**Each franchise has a personality**, drawn once when it is born and fixed for life: how strong its sequel pull is, how fast its glow fades across installments, what gap between films suits it, how hard audiences punish a rushed release, how long it stays on the studio's mind while idle, how readily it comes back from retirement, and how easily its characters spin off. These are ranges, so one franchise is a fast-fading hit that reboots easily and another a slow burn nobody remembers. The player sees what stands out in plain words (`franchise_status()["personality"]`).

**Each film then wobbles around its own franchise's line.** The wobble is drawn once, when the installment is locked in, and never re-rolled.

**The edges are fades, not walls.** A rushed sequel is punished more the more it is rushed, and a long gap earns anticipation gradually (the spacing curve is smooth around the franchise's own ideal gap). A franchise idle for years loses the studio's interest gradually instead of at a fixed year. A reboot's chance eases in over the years after the minimum wait, and a revival returns a varying share of the old glow. A character's spin-off bar differs per franchise.

| Type | How it works |
|---|---|
| **Straight sequel** | The curve above |
| **Prequel** | Younger cast — either recast (fan risk) or de-age (only in later tech eras, expensive) |
| **Legacy sequel** | Bring the original cast back decades later. Large nostalgia bonus (+25), **but you need those actors**, and they now know exactly what they're worth |
| **Reboot** | After 8+ years dormant, restores the counter at 60% |
| **Spin-off** | A supporting character gets their own film |
| **Crossover** | Two franchises meet. Demand adds, then both decay faster afterward |
| **Anthology** | Same world, new cast each time. No actor leverage — which is precisely why studios love it |

*(v9 — "recast" in the Prequel row, and the recast that follows when Legacy sequel talent prices itself out, both resolve through §10.0's `CastingResolution` — the same `Utility`-weighted pipeline that fills any role you decline, not a separate unspecified process for franchise roles.)*

> **TS note.** A spin-off is a sequel with its own name. It takes the next number in the series and follows every sequel rule: odds, budget, lead, holdout, ownership and sales. Only the title differs, so the next numbered sequel skips the number the spin-off took. When a studio makes a sequel, the chance it is a spin-off comes from the best-reviewed supporting part of the last main film: sigmoid(0.09 × (their notices − 70) + 0.06 × (that film's audience − 60)), the formula below without memorability, which the engine has no stat for. With nobody in a supporting part there is no spin-off. A player who owns a series can make either. A sequel keeps its characters: the last main-line film's lead and supporting parts return with the same type, older by the years between, and whoever played each is asked first. A studio looks at the returning lead's calendar first and pushes the dates to fit them: up to 2 quarters, plus 1 for every 25 points of Indispensability (part-06 §6.4). A spin-off's lead gets 2. A no, a clash with the director or a calendar that still doesn't fit means a recast. A spin-off puts the best-reviewed supporting character in the lead, and releasing one leaves the series' own lead and cast as they were.

> **TS note: how a series earns and who makes the next one** (built 2026-11; research in `franchise-events-research.md`). The numbers are the engine's own choices. One function, `expectedOpening`, serves the release, the studio's forecast and the news.
>
> **The opening and its forecast.** What the budget reaches is the old formula. A sequel blends it with what the series has shown: opening = reach^(1−w) × record^w. The real opening is that × a miss drawn on its own stream, exp(σz − σ²/2), which averages 1. σ = 0.34 − 0.05 × clamp(log10(budget ÷ 10), 0, 1.5), kept between 0.15 and 0.36. A series gets no extra certainty. Every film can now miss low.
>
> **Open fault:** sequels lose badly far less often than fresh films, mainly because their higher expected opening (about 1.2×) costs nothing. Originals still scale with budget. The studio's screening of a cut is wrong by about 6 points (one standard deviation).
>
> **The record** = the last main film's opening × step × exp(0.018 × (its audience score − the world's typical one, + the universe's trust, − any wear, both in §9.6 and below)) × size.
> - *Step* = (1 + pull(n)) ÷ (1 + pull(n−1)). The table above, with this series' strength and fade, plus this film's wobble, measures each number against a fresh film, so the step is a ratio and the glow never stacks. The spacing curve (−8% rushed to +5% well spaced at typical traits) adds to pull(n). The table takes the place of `(priorAudienceScore / 65)`: the exp term above carries how much the audience liked it.
> - *Size* = min(1, budget ÷ last budget)^0.7. A much cheaper film is a smaller film.
> - *w* = 0.6 × a fade on years idle (centre 7 × staying power, width 2) × face. Face is 1 with the series lead, 0.6 for a spin-off, and 1 − Indispensability ÷ 200 for a recast.
>
> **Personality** is drawn from the world seed and the series, never saved: pull strength 0.75–1.3, fade 0.8–1.3, ideal gap 1.2–3.4 years, fussiness 0.6–1.6, rush bite 0.6–1.6, staying power 0.7–1.5.
>
> **The studio's decision**, once a year. Budget = the last main film's on-screen budget × *backing* × a small spread. Chance = 0.55 × risk × fade(edge, 1, 0.08) × fade(return, 1 − protectiveness ÷ 1000, 0.15) × what its cash can bear (0.15–1). *Edge* is the forecast opening against a fresh film of the same budget. **Studios see an old series as risky:** risk = 1 ÷ (1 + ((years since the last film − 1) ÷ 5)²), half at six years and never zero. A player who owns a series may make the next one at any time.
>
> **The margin trend** (research: the MCU notes in `franchise-events-research.md`). *Backing* = trend ^ (0.5 × size ÷ (1 + size)).
> - *Trend* = the last main film's return ÷ the return of the main film before it, kept between 0.25 and 4. A first film is compared with the studio's usual return.
> - *Size* = the last film's profit or loss ÷ the size the studio's films usually show. A small result barely counts. A huge one counts up to the square root of the trend. There is no pass mark.
> - A studio's two usual figures move a tenth of the way at each release it pays for, so they lean on about its last twenty films. A film stores what its payer made or lost.
> - The trend alone sets the budget. The forecast alone decides whether the film is made. A bigger budget needs a bigger audience, and the forecast already charges for that.
> - A cheaper sequel can raise its margin, but its profit is small, so the trend backs it only a little.
> - Spin-offs do not move the trend. With nothing to compare (no earlier film, no studio record, or a save from before) backing is 1.
> - A studio often plans a film while the one before is still in production. It then reads the last result it has.
> - Backing a rise that still lost money is possible and rare: 1 case in each of two 30-year test worlds.
>
> **The lead's ask.** A series lead who signs on again asks the usual fee × backing ^ (Indispensability ÷ 100). After a rise they ask more, by how much the series needs them. After a fall they take less; this half is inferred, with no source. The difference is cost, not scale: it goes on the budget off screen, so it lowers the margin and adds nothing to the opening. It applies to NPCs and the player alike. It does not apply to a salary already named, to a lead on a film they pay for, or to supporting players, who have no measure of how much the series needs them. A player's holdout is a negotiation on top (1.6 × the ask-adjusted fee). Its extra is now also a cost to the film. The studio does not price the ask when it forecasts.
>
> **Audience fatigue** (built 2026-11-27). One weak film acts as above. A weak run also builds up:
> - Each series keeps one memory of the films before its latest: how each was liked against what was typical, in audience points. Each newer film shrinks the older ones to 0.8 of their weight.
> - Only a shortfall counts. Liked films pay it down over time, and a good record adds no lift. One liked film does not erase a long weak run.
> - A film enters the memory when a newer main film replaces it, measured against the typical score at that moment. A spin-off that stays in its series enters at once.
> - The wear goes into the same exponent as the audience score. Releases, forecasts and sale prices all read it, so a tired series is greenlit less often. It fades from the opening with idle years, as the whole record does.
> - Wear alone never ends a series. The old ending (audience under 40 from the third film) is gone. A tired series can come back with films people like.
> - **A flop ends a studio's series** (built 2026-12-03). An installment that draws less than a typical film this year *and* loses money past what the studio forgives it (return under 1 − protectiveness ÷ 1000, the same line the studio's yearly decision reads) ends the series. A long, loved series is forgiven a little more. Films already being made still come out. The lead hears of it. A series the player owns ends only when the player stops making it. Before this, no series ever ended, so the number of live series grew every year without limit.
> - **A series with no face ends** (built 2026-12-04). When the studio passes on a series in its yearly decision and the series' lead has died or retired, the series is over: only a new film could have recast it. Every face leaves in time, so no series lies dormant for ever, while one whose lead is still around can come back after any gap. Over 200 years the live count had climbed in a straight line and slowed each simulated year.
> - An owner is told when the audience of their series is tiring. The franchise search shows the figure.
> - 0.8 is theory. The research supports the shape (slow to build, slow to repair), not the number.
>
> **What the player sees.** A release shows its opening beside what the town expected. A series' lead is told once when the studio lets it rest, and why.
>
> **Not built:** a change of director or tone after a fall (every sequel already gets a new director, so there is no continuity to break); one studio decision for losing a lead (pay, recast, rewrite, pause or end) and holdouts for every lead; reboots; the legacy sequel bonus; an expectation bar; any measure of sameness.

### The spin-off is the supporting actor's lottery ticket

If your supporting character tests well with audiences, the studio may spin them off. For a supporting player this is the single best thing that can happen: your billing jumps to lead, your Quote roughly triples, and you skip the entire climb.

```
P(spin-off) = sigmoid(0.09·(YourNotices − 70) + 0.06·(AudienceScore − 60)
                      + characterMemorability)
```

It also traps you. The character becomes most of your Persona, and Legibility spikes.

*(v33 — a director-side gap found in playtesting, not an original v1 mechanic: a franchise a studio actually financed stays theirs, the same "protects the property, not the individual" principle §10.0's `studio_protectiveness` already names for who gets recast. A director who's crossed into directing their own installments (§7.11) can't simply switch to self-financing the next one for free — that's the studio's franchise, not a blank slate. Buying it outright is a one-way trade, the same shape a mid-development self-finance buyout (§7.4) already uses: pay once, own it going forward. A franchise that was privately self-financed from its very first installment was never a studio's to begin with, so nothing is owed. Meeting the price isn't automatically a yes, either: the studio's own `studio_protectiveness` scales a real, capped chance they simply refuse the sale regardless — a beloved, decade-long hit is genuinely harder to pry loose than a franchise nobody much noticed, but never impossible, matching this design's own repeated shape for "hard, never certain" (§9.5's own `SequelChance` ceiling, §7.4's limbo odds). A refusal costs the asking director nothing but the attempt — they can simply try again later. This has no bearing on the ordinary CastingResolution recast flow above — that's still about who plays the part, not who's paying for the picture.)*

*(v34 — a second playtesting finding, on the price itself: the v33 draft above priced this buyout with `RecastCost(Indispensability)`, §6.4's own actor-recast formula. Reused for speed, it turned out to be the wrong number — `RecastCost` answers "what does it cost to replace THIS ACTOR," a personnel expense capped at a flat ~$55M no matter what (Indispensability itself never exceeds 100), completely blind to whether the property behind them is a two-picture footnote or an eighteen-installment billion-dollar machine. The real price now tracks the franchise's own recent earning power directly: a fresh `FranchiseEntry.trailing_gross` — the same recency-weighted read §7.4's own `trailing_roi`/`trailing_overage` already use for a director's track record, so a franchise that's cooled off isn't still priced at its best-ever year — multiplied by a real acquisition premium (`FRANCHISE_VALUE_GROSS_MULTIPLE`, roughly "a few more installments' worth of what it's making right now," the way entertainment M&A actually reasons about a property) and then marked up further by `studio_protectiveness` — the SAME number the refusal roll above reads, a second, independent use of one real signal rather than a second formula. Indispensability keeps its own, narrower job: §6.4's original recast economics, still shown alongside the new buyout price in `franchise_status()` as two different numbers answering two different questions.)*

## 9.6 Shared universes

Several series sharing one world, like the studios' big linked lines. A universe is not planned. It grows from a spin-off that works.

- **Birth.** A spin-off that lands like a hit of its own becomes a series under the first one. The odds are the same any film has of starting a series (audience and return). That film is the new series' first, and the old series takes no credit for it. A spin-off of a sub-series joins the same head, so a universe is one head and the series under it.
- **One owner.** A universe changes hands as one, through its head. A bid made on any of its series buys them all. Its value is the sum of the living series' values (§9.12a), and its owner holds it as hard as its most prized living series. A dead head does not lock the rest in. Anyone who has directed any of its series may bid.
- **Team-up.** The head's next film may bring in the leads of the other living series. Each year the studio adds them one at a time, strongest first, while each raises the money it expects to make, and picks the team-up over a solo film on that figure. The ordinary greenlight chance then applies, and its cash test counts the visitors' fees. A visitor is a lead past the usual cast: a full fee, priced by their own series' margin trend and need for them, plus the rewrite, the chaos and the acting lift any added star brings (§14.11). A visitor who is booked, clashes with the director or says no stays away, and their series' audience stays away with them. If nobody comes, it is the head's ordinary sequel. A team-up goes out under its own name. The head keeps its own lead, and visitors do not return in its next solo film.
- **What a team-up opens on.** The records (§9.5) of the series in it, biggest first: the first counts whole, and each next one half as much as the one before, because their audiences overlap. A series not seen for years counts as far as it is still remembered.
- **One audience.** Another series' recent film in the same universe crowds the next release: the series feels half the rushed-release penalty it would feel for its own. How that sibling film was liked moves the next opening by 0.3 of the effect the series' own last film has. A weak run (§9.5) also tires the whole universe: each series feels its own wear in full and 0.3 of each other series' wear, so the weak series is hit hardest. Each series' shortfall counts on its own, so another's good run cannot cancel it. A series nobody has seen in years passes on less. In a made-up two-series universe, four weak films in the sub-series took its next opening from $142M to $107M and the liked head's to $131M.
- **Your own universe.** An owner can make a solo sequel, a spin-off or a team-up.

**Theory, not data.** The research found no study that measures how fans add up across series, how much a sibling release crowds, or how much goodwill carries over. The three figures (0.5, 0.3 and the halving) are design choices. The 0.3 does two jobs: it scales the latest sibling film and each sibling's wear. What the research does support is the shape: universes grow from characters audiences took to; a team-up can open above any member's latest film yet below their sum (The Avengers, 2012); and it can open below an earlier member's film (Justice League, 2017).

**Replaced.** The earlier rules here (each entry speeds decay by 4%; two entries below ROI 0.7 halve demand) were a flat rate and a pass mark. Crowding, shared goodwill and the series' own fades now do that work with no wall.

**Not built:** multi-picture deals (the actor signs for several films at today's price), calendar blocks held years ahead, and a studio announcing a universe before its first film works.

**Open faults.** Team-ups return more than the same series' solo films, and lose money less often. Paired test (2026-11-27, 82 pairs from six small worlds, three runs per series, so not independent): the same series, budget and random streams made solo and as a team-up, about one visitor each. The team-up lost money 4% of the time against 30%, opened about 23% higher (median) for about 15% more cost, and scored about 3 points more with audiences through star power. Where a studio's forecast would choose it (68 pairs) it never lost, against 32% solo; in the other 14 both lost 21%. So the gap is in the film's own maths, and no downside offsets it. Fatigue makes this bigger: a visitor's following hides a tired head (made-up case: tired head $107M alone, $153M in a team-up with a liked sub-series), and studios in four test worlds made more team-ups (299 to 371 in all, up in three of the four). On a universe you own, other series' stars often join your tiny self-financed budget for very little, because casting barely punishes low pay for a lead.

*(v9 — a shared universe you're not part of still runs on these rules. §10.0 resolves its off-screen entries the same way it resolves any background film, and you find out from the trades.)*

## 9.7 Merchandise — where the money actually is

The headline: **Star Wars has grossed $10.3B in theatres and $32B in merchandise.** Films are 22% of franchise revenue. Lucas famously traded his $500K directing fee for the merchandising rights, which is arguably the best financial decision anyone has made in the industry.

```
MerchRevenue = Gross × MerchMultiplier × BrandStrength

MerchMultiplier by property type:
    Toy-driven family / animation      1.5 – 3.2 ×
    Sci-fi / superhero                 0.4 – 1.1 ×
    Action                             0.2 – 0.5 ×
    Horror (apparel, collectibles)     0.05 – 0.2 ×  but a very long tail
    Drama / romance                    ~0
```

**Who owns the merchandising is a negotiable deal term**, and it should sit in §4.5 next to backend points. Trading fee for merchandising points is available to any actor or director on any film. Almost nobody takes it, because it looks like giving up certain money for a lottery ticket. On a toy-driven family film it is not a lottery ticket.

### The tie-in stack

| Tie-in | Effect |
|---|---|
| **Toys** | The big one. Requires toyable characters — which shapes the film itself |
| **Apparel / collectibles** | Small but permanent; horror over-indexes here |
| **Video game** | A rushed licensed game damages the brand (−8 demand). A good one made by a real studio *raises* it (+10) |
| **Novelizations / comics** | Cheap, and **they extend a franchise's life without burning a sequel slot** |
| **Soundtrack** | Modest income; a hit song raises AudienceScore for the whole film |
| **Theme park attraction** | Unlocked at high franchise strength. An enormous permanent annuity that changes what the studio will greenlight forever |

The novelization line deserves attention: **you can keep a franchise culturally alive in comics and books during its 8-year dormancy so the reboot lands harder.** That's a real strategy, it's cheap, and it rewards long-term thinking in a system that otherwise punishes it.

### Toy-driven development

A toy company offers to finance your film. The catch is creative input: mandatory characters designed to be sold as toys, a vehicle in act two, a colour-coded team.

```
Financing: up to 60% of budget, free
ScriptQuality: −12
MerchMultiplier: +1.4
```

That trade is the honest engine behind a lot of films, and putting it in the model explains a certain kind of movie better than any amount of commentary about creative bankruptcy. **Not implemented yet** — the built engine (see the note below §9.7) only has the fee-vs-points trade, not this financing-for-creative-control shape; a real, bounded follow-up.

### §9.7 build note — what's actually implemented, and what's still just this section

The fee-vs-merchandising-points trade this section always specified is built, in `leverage/merchandising.py` — deliberately its own small, self-contained module (no `Role`/`FranchiseEntry`/`Session` imports; every function takes plain numbers) rather than folded into the approvals/box-office-bonus deal code, so it can be reasoned about, tested, and extended on its own. It's the first genuinely *ongoing* income stream in the engine — every other deal (a fee, a box-office bonus, a director's cut) pays once, at resolution; a merchandising royalty pays every year afterward, read fresh off the character's own current Indispensability (`leverage/indispensability.py`) — so it fades as the franchise goes dormant and, new this pass, spikes back to life on a reboot, with no separate decay/revival logic needed at all.

**Gated to animation for now** (`actor/offers.py`'s `Role.is_animation`, itself new this pass — see Part 4/5's own note on why Animation stopped being modeled as a genre) — real merchandise-driven franchise money is dominantly a toy-shelf, animation-driven thing; a live-action franchise's own (rarer, differently-shaped) licensing deals are a real, separate follow-up, not this mechanic reused blind.

**The 8-year-dormancy "reboot lands harder" idea this section already named is built too** — `simulation._franchises.py`'s `resolve_reboots()`. A franchise that crosses the Indispensability release floor no longer just vanishes from tracking; it moves into a retired archive (`FullState.retired_franchises`) carrying its own career-best `peak_indispensability`, and rolls a small, real per-year chance of revival — higher for a franchise that peaked bigger, and never before `REBOOT_MIN_DORMANT_YEARS`. A revival re-seeds a real partial indispensability (not full peak — a genuine second life, not a free reset) and is immediately eligible for a real sequel offer next time a role is sampled, exactly the "they're bringing your old franchise back" moment the dormancy strategy above was always describing.

**Deliberately not built this pass — documented here instead**, in roughly the order they'd matter most:
- **A studio buyout on the royalty stream.** The same shape director development's own self-finance buyout already has, pointed at a merchandising deal instead of a project: the studio offers a lump sum to buy back your ongoing claim. The real tension is information asymmetry — you don't know if they're offering because the property's fading, or because they know a reboot's coming and want you out before it pays off.
- **Renegotiating a royalty share that's grown stale.** A share signed on installment 1, before anyone knew the character would carry a trilogy, stays locked at those terms even as `update_franchise_after_project` grows the real value of the property out from under it — the same quote-lock trap §9.6/§5.18 already name elsewhere. The natural fix is a holdout-shaped renegotiation attempt, a new target for the existing `resolve_holdout()` machinery, contested by the same `studio_protectiveness()` that already resists giving up value on a proven property — reusing the holdout, not inventing a second one.
- **A morals-clause suspension.** §9.8's own Endorsements-for-actors row already names a morals clause that terminates on a Notoriety spike; merchandising royalties currently have no equivalent, despite Notoriety/the addiction arc (§4.13, `life/addiction.py`) being a fully built, currently under-used system. Tying a bad enough spike to a frozen or cancelled royalty check would give that system a real financial consequence it doesn't have anywhere else yet.
- **A lifetime-royalty line in the obituary.** Low cost, real payoff — `life/obituary.py`'s retrospective already names declined roles and hidden performances as "the whole shape of a career, told at the end"; total lifetime merchandising income, and which characters kept paying decades later, belongs in exactly that list.

**As built (mogul-features step 4).** The table above is retail sales; a studio earns a licence share of them. A film's merchandise money is its gross times this world's merchandise scale, times its genre's toy appeal (a range per genre, drawn per world: `genre/traits.ts`), times a curve of how much people care about the story: its audience score times its installments, rising steeply for a loved series and levelling off (`studio/books.ts merchShare`). It is a line in the film's one profit, so studios see that toy-friendly series pay through the rules they already use. On a franchise film in a genre whose toy appeal in this world is above the middle, the deal fork adds **merchandising points**: half the fee for a drawn share of the merchandise money. The release news names the toy money.

Measured (one small world, 20 years): merchandise is 9–15% of what studios spend making films, mostly from series.

## 9.8 Brands, placement, and co-promotion

Real figures: a comprehensive placement program runs **$60K–$250K** for a brand; international brands competing for slots in blockbusters pay **high six to low seven figures**; and studios prioritise partners bringing **co-promotions worth $5M+**.

```
PlacementIncome = f(budget tier, genre fit, audience demographics)
ScriptQuality penalty scales with how intrusive the integration is (−1 to −9)
Brands refuse: violent, sexual, politically charged, or downbeat content
```

**Co-promotion is the important one.** A fast-food chain spends $20M advertising your film for you. That's free marketing budget — but they need a film their customers' children can see.

So brand money mechanically pushes films toward the middle. This is the actual force that makes tentpoles bland, and having it in the model means the game can *show* that rather than assert it.

### Endorsements, for actors

Your Affection converts directly into income. But an endorsement contract carries a morals clause: cross a Notoriety threshold and it terminates, sometimes with a public statement. Some brands also bar you from certain roles for the contract's duration — a soft drink company would rather you didn't play the villain in something ugly.

A high-Affection, low-Prestige actor can out-earn a prestige star by a wide margin without ever being in a good film. That should be a viable, slightly hollow way to play.

## 9.9 The long tail, and the cult film

Films don't stop earning. Theatrical → premium home → streaming → broadcast → library, with each window's value set by the technology era (§10.6). Residuals flow to actors from all of them, which is what makes a deep filmography an income source in old age.

**A film that flopped theatrically can become profitable in the library**, and the actor keeps getting cheques for something everyone agreed was a disaster.

### Cult status

```
If AudienceScore < 45 at release AND FilmCriticScore > 62 (or a strong genre signature),
    accrue cultScore over the following 10–25 years.
At cultScore > 70:
    the film is reappraised. Everyone attached gains Prestige, retroactively.
```

The film that damaged your career at 31 makes you a legend at 58. It's real, it happens constantly, and it gives long careers a shape that short ones can't have.

## 9.10 What each genre buys you

The summary a player actually needs — and the reason genre choice is a career strategy rather than a flavour preference.

| Genre | Money | Prestige | Affection | Career longevity |
|---|---|---|---|---|
| Horror | ●●●● (per dollar) | ○ | ●●● (devoted) | ●●●● |
| Comedy | ●●● | ○ | ●●●●● | ●● |
| Drama | ● | ●●●●● | ●● | ●●●● |
| Action | ●●●● | ● | ●●● | ● |
| Sci-fi | ●●●● | ●● | ●●● | ●●● |
| Animation / voice | ●●● | ●● | ●● | ●●●●● |
| Period / war | ●● | ●●●●● | ● | ●●●● |
| Family | ●●●●● (merch) | ○ | ●●●● | ●●● |

Note the two outliers. **Animation and voice work has the best longevity in the game** because there's no Look gate and no age cliff. **Action has the worst** because Physicality declines from 45 and injuries are permanent. An actor who reads that table at 25 and plans accordingly will have a very different life from one who doesn't — which is exactly the kind of decision this game should be made of.

---


## 9.12 Who owns the IP (engine note)

*(Implementation note, not a new rule. It records the defaults chosen in the 2026-11 pass.)*

- **Owner at birth.** A franchise belongs to whoever financed its first installment. A self-financed first film gives the player the IP; any other gives the studio.
- **Who makes sequels.** Only the owner. A studio never makes a sequel to IP it does not own, and a player-owned franchise gets a self-financed sequel action instead.
- **Start chance.** Ownership does not change how often a franchise starts (§9.5 fades, budget ignored).
- **Buyout (v33–v34, priced again 2026-12-11).** A studio-owned franchise can be bought only by a director who has directed one of its installments. A universe is bought whole (§9.6). The price is what the universe is worth to its holder (§9.12a) × a protectiveness premium of up to +50%. Protectiveness is 9 per installment (capped at 8 installments) plus 0.7 per audience point above 50, capped at 100. The studio may refuse, with chance 0.007 × protectiveness, capped at 0.70. A refusal costs only the attempt. The sale is one-way.
- **Not yet decided.** Selling a player-owned franchise back to a studio is not allowed. Reboots keep the same owner, but the engine has no reboot path in this build.

### 9.12a The sale formula (engine note, 2026-11; priced again 2026-12-11)

*(Implementation note. The constants are the engine's own choices, not doc rules.)*

v34 priced a series at 2.5 × its recent gross. That paid for gross, not profit, and ignored that most series end
after a film or two, so nine series sales in ten lost money (seed 2112: one show sold for $3.85B, made one film and
died). The price is now what the series is expected to earn, the way a buyer of a film library or a franchise reasons.

- **Worth** (game/series_worth.ts) = the sum, film by film down the line, of: the chance the series gets that far ×
  the chance that film is made × what money that far off is worth today × what the film would make its holder.
  - *What one film makes* = the forecast profit for the holder (`forecastSequel`: its share of the gross less
    production and marketing) + the merchandise that gross sells (the same formula a released film uses) + the
    library it leaves (the same library rules a released film adds to its studio). Never below 0.
  - *Whether it is made* = the holder's own sequel call: a film series' yearly chance (`sequelChance`) taken over every
    year it could wait, starting from where it stands for the next film; a show's one renewal call, a season a year.
  - *Whether the series lasts* = a film ends it as it comes out when the audience likes it less than a typical film and
    it earns less than its bar (§9.5, seriesFailed). The chance of both comes from how widely this world's films land:
    the spread of audience scores and of the log of returns, and how they move together, measured each year like the
    other norms.
  - *Later films* are forecast one at a time, each from the one before it as that one is expected to land: it opens
    partly on its own money and partly on that film's expected opening, keeps only part of how it was liked, and every
    film the audience has had pulls a little less (sequelPull), so a long run ends by itself. (A first draft priced every
    later film like the next one; a second read every later film from the last real one, skipping those between, so a
    hit's pull never faded. Real series open about a fifth lower with each film from the third on.)
  - *The forecast itself* (`forecastSequel`, which the sequel call reads too) expects what the world measures each year:
    the series' star back as often as sequels' stars come back while they still work (films and shows apart); the share
    of the audience a typical release gets against its season and the films out with it; a run averaged over how widely
    talk swings it (a breakout runs longer than a dud runs short); and only the part of how far the last film was liked
    from typical that sequels really keep (seed 2112: about an eighth for films, a third for shows, where the forecast
    had assumed half). These are running sums, each year's added to the faded earlier ones, so a year of few sequels
    moves them little. (Read from one small year alone, a world once measured a carry above 1, and the chain's audience
    ran past the scale.) A sequel's series pull weighs its size against the last film's on the budgets of both.
  - *Discount* = the world's interest rate; a sequel greenlit now comes out about six quarters later.
  - Worked out for every living series each winter before rivals bid, and after each of its releases. A series whose
    studio has closed keeps the worth it had.
- **Asking price** = the universe's worth (its living series' worths) × (1 + 0.5 × protectiveness ÷ 100): a loved,
  long-running series is part of who the studio is, so its owner wants up to half as much again.
- **Player bid** = the asking price. The player needs the cash, and must have directed an installment.
- **Rival studio bid** = what the universe would earn in its own hands: the same worth worked out with its own
  marketing, distribution and tech, capped at its cash. A media group makes no films and bids nothing. The rival it is
  worth most to wins and pays the asking price, or the next rival's bid if that is higher, never its whole worth: a
  sale that is good for the buyer stays good. (This replaces "V × fit ratio", where fit was a taste ratio that never
  showed up in a studio's films, and the winner paid all of it.)
- **Owner's answer.** An offer below the asking price is declined. One at or above it faces the refusal roll,
  0.007 × protectiveness, capped at 0.70.
- **One path.** `transferFranchise` in `franchise_sale.ts` is the only code that changes ownership. Rival studios get
  one bid per universe per year (`bestBid`, series_worth.ts), and a closing studio's series go the same way.
