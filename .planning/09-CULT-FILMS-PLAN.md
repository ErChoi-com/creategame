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

## Sequencing

Wants to come **after** Phase E's era system, not before. Home Video is the single most important
input to accrual, and building cult status first means tuning it against a world that has no eras
and then re-tuning it once eras exist. The cheap parts that can land early and independently:
recording a film's **year**, and consuming `cult_chance_bonus` so the ambiguity note stops lying.
