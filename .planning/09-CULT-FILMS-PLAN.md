# 09 — THE CULT FILM

A plan for part-09 §9.9, which is fully specified in the design and entirely absent from the
engine. Planning only — nothing here is built yet.

## Why this one is worth doing

§9.9 makes the case better than I can:

> **A film that flopped theatrically can become profitable in the library**, and the actor keeps
> getting cheques for something everyone agreed was a disaster… The film that damaged your career
> at 31 makes you a legend at 58. It's real, it happens constantly, and it gives long careers a
> shape that short ones can't have.

That last clause is the reason this belongs in a sandbox pass rather than a content pass. Callback
is a game about *decades*, and it currently has almost nothing that pays off across them — every
mechanic resolves inside a year or two. A cult film is the one that cannot.

It also answers 06's sharpest finding directly. 06 §4 measured that scene- and note-level choices
never reach the career layer: the shoot is legible and mechanically inert. Cult status is a route
from a single creative decision — push the script toward ambiguity, take the harder rating, play
against the note — to a career outcome twenty years later. Not a bigger number: a *different shape*.

## What already exists

More than I expected, which is why this is cheap.

| piece | state |
|---|---|
| `AMBIGUITY_CULT_CHANCE_BONUS = 0.05` | defined in `core/script_notes.py` |
| `ScriptNoteEffect.cult_chance_bonus` | a real field, correctly weighted per-author and summed across notes |
| a test asserting it combines correctly | exists |
| **anything that reads it** | **nothing — it reaches resolution and is dropped** |
| `state.filmography` | a persistent tuple of `ProjectResult`, one per film, never revisited after the year it resolved |
| `ProjectResult` | already carries `audience_score`, `film_critic_score`, `roi`, `role` (genre, franchise_id, is_animation), `studio_id` — every input §9.9's trigger needs |
| `add_residual_stream(guild, roi, budget)` | fires on every resolved film, so the long-tail *income* half is real |
| the yearly pass | now has somewhere to hang a decades-long accrual (`rolodex/careers.py`, plan 08) |

`callback/engine/README.md:123` claims the ambiguity note buys "a shot at a cult-classic bonus".
**That claim is currently false**, and it is the cleanest possible statement of the gap.

The one genuinely missing datum is **when a film came out** — `ProjectResult` has no year, and
"ten to twenty-five years later" needs one. Directed films already record `year`; acted ones don't.

## The shape

### 1. Accrual — the world decides, not the player

§9.9's own trigger, unchanged:

```
eligible if audience_score < 45 at release AND (film_critic_score > 62 OR a strong genre signature)
accrue cult_score over the following 10–25 years
at cult_score > 70 → reappraised
```

**The player cannot aim at this, and that is the design.** Eligibility requires a genuine flop —
audience under 45 is real damage to a real career, taken now, against a payoff that is decades away
and may never arrive. Anything that let a player reliably farm cult status would make *failing on
purpose* a strategy, which is the exact failure mode 07's rule 2 forbids.

What the player can do is make the kind of film that *could* get there. That is the whole
difference, and it is the honest one.

### 2. Reactive to the world — the part that makes it interesting

This is where it stops being a timer and becomes a simulation. Accrual per year should be a
function of what the world is *doing*, not a fixed drip:

| world state | effect on accrual | why it is right |
|---|---|---|
| **Genre heat rising for its genre** | accrues faster | The sci-fi flop of your thirties becomes essential when sci-fi booms. Genre cycles already exist and are now visible (plan 07 A3) — this makes them retroactive. |
| **Technology era** (§10.6, Phase E) | Home Video onward accrues much faster; pre-Home-Video barely at all | Historically true: **home video invented the cult film**. A film that flopped theatrically had almost no way to find an audience before it. This is the single best coupling available, and it makes an *era* something the player feels through their own back catalogue. |
| **A strong genre signature** | eligible even without the critic score | §9.9 says so explicitly. Ties to the Signature/legibility system that already exists. |
| **Its studio still exists / still likes you** | small nudge | Somebody has to put it back in circulation. |
| **A collaborator's later fame** | nudge | The director who was nobody is now important, so their early work gets revisited. Now possible because NPC careers run (plan 08 D1). |

The point: **two identical flops in the same career can end up completely different**, because the
world they aged in was different. That is reactivity, as opposed to a delayed reward.

### 3. Reappraisal — what actually happens

§9.9: *"Everyone attached gains Prestige, retroactively."* Concretely, on crossing the threshold:

- **Prestige to the player**, sized to the film — the mechanic the user asked about, and §9.9's own
  wording. Note this is currently the *only* meaningful prestige route besides theatre (06 §2
  measured baseline prestige at 0.4/100 after 38 years), so it directly widens a bottleneck the
  measurements already flagged.
- **Prestige to the surviving cast and director.** With NPC careers now running, this can revive a
  *retired* collaborator's standing — the character actor who quit at 60 is suddenly important
  again at 78. That is an emergent story the game did not write.
- **Residuals resume.** `add_residual_stream` already exists; a reappraised film re-enters the
  library at a better rate. §9.9's "cheques for something everyone agreed was a disaster".
- **The trades say so.** Non-negotiable — plan 07's rule 3 is that a coupling the player cannot see
  is indistinguishable from noise. *"They're showing it at midnight now."*

### 4. The studio wants it back — the user's second idea, and the best one

A reappraised film is suddenly **IP that somebody owns and nobody has exploited.** This is where it
stops being a number and becomes a decision:

- **A legacy sequel offer.** Decades later, a studio offers you the part you played at 31. The
  franchise machinery for this already exists — `pitch_reboot`, `directing_reboot_options`,
  `_guaranteed_listing` — and a cult film is a *better* reboot candidate than a dormant franchise,
  because the reappraisal is the reason anyone wants it.
- **It becomes a franchise retroactively.** A film with no `franchise_id` acquires one. The engine
  already models "a franchise occasionally becomes a bigger deal than expected (a cult favorite)"
  in `_franchises.py` — this is that comment made real.
- **And the decision is genuinely uncomfortable**, which is what makes it good: you are being
  offered money and visibility to go back to the thing that hurt you, and the film's reputation now
  rests on whether the sequel is any good. Declining is a real choice with a real cost. Taking it
  risks the one unambiguously good thing in your filmography.

That last property is worth protecting in implementation. A legacy sequel that is purely upside is
a reward; one that can damage the original is a *decision*.

### 5. Where the player sees it

- **The filmography** (10) — a reappraised film reads differently than it did. This is the payoff
  screen: the flop you scrolled past for twenty years now has a line on it.
- **The trades** — the year it happens.
- **The obituary** — 10 already surfaces `best_hidden_performance` ("your best work that nobody
  noticed"). A cult film is the public counterpart: the work nobody noticed *until they did*. The
  two next to each other is a genuinely affecting pair.
- **The hub**, only while something is actually happening. No permanent cult-score readout — a
  number ticking toward 70 would turn a slow rediscovery into a progress bar, which is 16's one
  prohibition.

## The full systems map

Every subsystem in the engine, and what cult status has to do with it. Most of these are *inputs*
the trigger should already be reading; a few are payoffs; several are places the mechanic would be
wrong if it did nothing.

### The inputs — what makes a film a cult candidate

The design's own answer is broader than §9.9's two thresholds, and it is scattered across parts
that already name it:

| system | signal | trace |
|---|---|---|
| `genre/hybrids.py` | **Hybrids are an explicit cult route.** part-09 §9.2: *"a horror-comedy is harder to open and easier to love — which is why they're rare and why they become cult films (§9.9)"* | stated in the doc, verbatim |
| `core/script_notes.py` | `AMBIGUITY_CULT_CHANCE_BONUS` — already computed, already summed, **already dropped** | part-05 §5: *"ambiguous → FilmCritic +5, AudienceScore −7, cult chance ×2"* |
| `actor/persona.py` | "a strong genre signature" is §9.9's own alternative to the critic threshold | §9.9 |
| `actor/palette.py` | **Coherence.** A low-coherence film is ambitious and divergent — precisely the cult shape. `landmark_probability()` already reads coherence for the *other* long-tail outcome | §5.4 |
| `actor/rating.py` | The film that **refused the trim**. `release_as_shot` against studio pressure is the harder, stranger cut — the one that gets rediscovered. The stance is already recorded on the result | §5.19 |
| `actor/release.py` | **The film the studio dumped.** `shelved` / `limited` / `festival` releases are the classic cult origin: it flopped because nobody saw it, not because it was bad. Strategy is already on the record | §8.x |
| `actor/positions.py` | Playing **against the note**, repeatedly — the performance nobody understood at the time | §A.4 |
| `actor/performance.py` | A **transcendent scene inside a flop**. The engine already computes transcendence and already knows the film failed | §A.5 |
| `director/edit.py` | **The film taken away from you.** `contested`, `overage_stripped_it`, `had_final_cut` are all recorded — and "the studio recut it, the original was better, the director's cut is the one people love" is the single most famous cult narrative there is | §7.x |
| `actor/series.py` | **The show cancelled too soon.** `renewal_probability`, `final_retention` exist. A one-season show with a devoted finale audience is the canonical cult television story and needs no new machinery | §5.18 |
| `world/genre_cycle.py` | Its genre booming *later* — retroactive vindication | §9.3 |
| §10.6 eras | Home video, and everything after it | §10.6 |

The important property of that list: **none of these are things a player does to farm cult status.**
They are things a player does because they wanted the harder film — refusing the trim, pushing for
ambiguity, playing against the note, taking the hybrid nobody can sell. The mechanic rewards a
disposition, not a strategy, which is the only version of it that survives guardrail 1.

### The payoffs — what a reappraisal touches

| system | what happens | why it belongs |
|---|---|---|
| `actor/standing.py` | Retroactive **Prestige**, to the player | §9.9's own wording. Also widens a real bottleneck: 06 §2 measured baseline prestige at 0.4/100 after 38 years |
| `rolodex/npc.py` + `careers.py` | Prestige to the **surviving** cast and director — and, with careers now running, this can revive a **retired** collaborator | §10.0 |
| `rolodex/npc.py` Agendas | **A Legacy-agenda NPC exists to be remembered.** A reappraisal *fulfils* that agenda, and §10.0 §Losing them already specifies a one-time bounded bonus for an agenda fulfilled before they went. This is the mechanic that gives Agendas something to actually resolve into | §10.0, unbuilt |
| `world/guild.py` | `add_residual_stream()` — the library pays again. §9.9's *"cheques for something everyone agreed was a disaster"* | §9.9 |
| `leverage/merchandising.py` | The engine's **only ongoing multi-year income stream**, and a cult film is exactly what sells posters for thirty years | §9.x |
| `life/money.py` | Late-career income against the lifestyle floor. 06 §5 measured **every** acting line ending insolvent (−1.1M to −2.4M); a reappraised back catalogue is a doc-specified answer to that, not an invented one | §11 |
| `actor/aging.py` | A reappraisal is one of the very few things that could lift an actor back over §4.9's age cliff — the late-career second act the design keeps describing | §4.9 |
| `genre/franchise.py` | The film **acquires a `franchise_id` retroactively.** `_franchises.py:442` already comments that "a franchise occasionally becomes a bigger deal than expected (a cult favorite)" — this is that comment made real | §9.x |
| `studio/slate.py` + `actor/offers.py` | The **legacy sequel** as a guaranteed listing; `_guaranteed_listing()` already exists for exactly this shape | §8.8 |
| `leverage/indispensability.py` | A cult sequel hands you **holdout leverage** on a part you had none on at 31 | §6.5 |
| `director/signature.py` | If you *directed* it, the reappraisal feeds your own Signature legibility — you turn out to have had a register all along | §7.8 |
| `life/obituary.py` | The public counterpart to `best_hidden_performance`. The two side by side — "your best work nobody saw" and "the work nobody saw until they did" — is the most affecting pair the obituary could carry | §11.8 |
| `world/trades.py` | *"They're showing it at midnight now."* Non-negotiable under rule 3 | §10.0 |
| `awards/awards.py` | `narrative_bonus` already reads career history; a reappraised film is part of the story a later campaign tells | §6.x |

### The one that hurts, and should

`rolodex/casting.py` resolves every role you **declined** in the background, and the obituary reads
them back — 06 measured 1,685 of them in a 68-year run. If a declined role can become a cult film,
the obituary's most affecting field gets its sharpest possible entry: *the film you turned down at
thirty-one is the one they still show.*

That costs nothing to build — the machinery is already resolving those films — and it is the single
line most likely to make a player start a new run.

### Where it must NOT reach

Worth stating, because a mechanic that touches everything usually touches too much:

- **`life/health.py` / `addiction.py`** — a reappraisal must not heal anything. Prestige is not
  wellbeing, and part-11's arcs are not a scoreboard to be bought off.
- **`actor/reception.py`** — the film's own quality numbers are fixed at resolution and must stay
  fixed. Reappraisal changes what the film is *worth*, never what it *was*. Rewriting history
  would break every downstream read that has already been taken.
- **`world/strikes.py`, `leverage/approvals.py`, `leverage/multi_picture_deal.py`** — no
  interaction. Not everything needs to connect to everything.

## What this must not become

Guardrails, from the rules plans 07 and 08 already run on:

1. **Flopping must not become good.** Cult status makes a flop *survivable and occasionally
   meaningful*. It must never make the expected value of a bad film exceed a good one. The test is
   measurable: a playstyle that deliberately courts flops must not beat one that doesn't, on the
   same six-playstyle comparison 06 uses.
2. **No progress bar.** The player should be surprised by a reappraisal, not counting down to it.
3. **It cannot be the new dominant line.** `agent_first` already beats every other playstyle 2:1
   (06 §3) — adding a second dominant strategy would make the problem worse, not richer.
4. **Numbers trace to the doc.** §9.9 supplies the thresholds (45, 62, 70) and the window (10–25
   years). The accrual *rate* and the reappraisal's prestige size do not exist anywhere and will
   have to be derived from a target — most likely "what fraction of careers should ever have one",
   measured, rather than picked.

## Open questions worth deciding before building

- **How often should this happen?** §9.9 says "it happens constantly" of the real world, which is
  not a number. My instinct is *rare enough to be an event, common enough that a long career
  expects one* — but that is a design call, and it is the number everything else scales off.
- **Does the player know a film is eligible?** I lean no. The surprise is most of the value, and
  01's disclosure rules already say the game shows reads, not internals.
- **Does it interact with `is_landmark`?** `career.py` computes a landmark flag and
  `choose_release()` drops it (still open from an earlier chip). Landmark is "the film became
  great"; cult is "the film became loved, late". They are different and both should exist — but the
  overlap needs a rule so one film isn't announced twice.

## What a cult film is worth, in one number

Everything above needs a single scalar to hang off, and it should be the film's own **cult_score**
rather than a flag — because "reappraised or not" is a cliff and a career should be able to have a
film that is *half* remembered.

That gives three bands, which is the same shape every other read in the game uses:

| band | what it means | what it does |
|---|---|---|
| **under the threshold** | it flopped and stayed flopped | nothing — most flops are just flops, and that has to remain true |
| **rediscovered** | people are finding it | residuals resume; the trades notice; the filmography line changes |
| **reappraised** | it is now the thing they show | prestige to everyone attached; the studio wants the IP; the legacy sequel becomes possible |

Only the top band should produce the *decision* (the sequel). The middle band is the one that makes
the world feel like it is paying attention without handing the player anything to act on — which is
most of what "reactive" means.

## Failure modes I can see from here

Worth writing down before building, because each one has a cheap guard:

- **Every flop becomes a cult film.** The mechanic is only meaningful if most flops stay flops.
  Guard: measure the fraction of eligible films that ever reappraise, and treat it as the tuning
  target rather than the accrual rate.
- **It becomes a late-career prestige faucet.** With prestige otherwise pinned near zero (06 §2),
  a generous reappraisal could trivially become the best prestige route in the game and flip
  "theatre is the only serious-actor path" into "flops are". Guard: size the prestige against the
  theatre line specifically, and re-run 06's six-playstyle comparison.
- **The legacy sequel becomes free money.** Guard: it has to be able to damage the original, and
  the player has to know that before accepting.
- **The trades drown in it.** With NPC retirements now also reporting, the digest has a finite line
  budget. Guard: a reappraisal is rare enough to be worth a line, and the digest already caps.
- **It rewrites history.** Reappraisal must never touch the film's own `film_critic_score` or
  `audience_score` — those were read by downstream systems the year it resolved, and changing them
  retroactively would make the past inconsistent with everything computed off it.
- **Two announcements for one film.** `is_landmark` (computed, dropped — still an open chip) is
  "the film became great"; cult is "the film became loved, late". A film that is both needs a rule
  about which the trades say, and probably should not say both.

## Build order, if it goes ahead

Small, independently useful pieces first — each one is worth landing even if the next never does:

1. **Record a film's year** on `ProjectResult`. Needed by everything here; useful on its own (the
   filmography can finally group by era, which 10 already asks for).
2. **Consume `cult_chance_bonus`** so the ambiguity note stops lying, and fix README.md:123.
3. **`cult_score` accrual** in the yearly pass, reading genre heat and the film's own record.
   Nothing visible yet — this is the substrate.
4. **The rediscovered band**: residuals resume, the filmography line changes, the trades notice.
5. **The reappraised band**: prestige to everyone attached, including retired collaborators, and
   the Legacy-agenda fulfilment §10.0 already specifies.
6. **The declined-role cult film** — the obituary's sharpest possible entry, and nearly free once
   3 exists.
7. **The legacy sequel** as a guaranteed listing, with its real downside.
8. **Era-sensitivity** once Phase E lands, and a re-tune of the accrual rate against it.

Steps 1–2 are worth doing regardless of whether the rest is ever built.

## Sequencing

Wants to come **after** Phase E's era system, not before. Home Video is the single most important
input to accrual, and building cult status first means tuning it against a world that has no eras
and then re-tuning it once eras exist. The cheap parts that can land early and independently:
recording a film's **year**, and consuming `cult_chance_bonus` so the ambiguity note stops lying.
