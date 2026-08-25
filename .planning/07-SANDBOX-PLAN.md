# 07 — A PLAN FOR MAKING IT A SANDBOX

Follows [06-SANDBOX-FINDINGS.md](06-SANDBOX-FINDINGS.md), which measured what is actually there.
This is what to build, in what order, and — as importantly — what not to.

## The diagnosis, in one line

**Callback is a wide simulation with narrow couplings.**

There are ~160 player-facing `Session` methods across fifteen subsystems, and almost all of them
work. What is missing is not systems. It is systems *reaching each other*. A sandbox is not "many
things you can do"; it is "things you do that change what other things do". Right now most of
Callback's subsystems run in parallel and settle independently, which is why six distinct
playstyles measured nearly identical (06 §3–4) despite every one of them being fully implemented.

That reframes the work. The highest-value moves are not new features — they are **couplings**, and
several are one connection away from existing.

## The test any addition has to pass

Before building anything, it has to answer: **what does this change about a decision somewhere
else?** A feature that only adds a screen is a text-RPG feature. A feature that changes what a
different screen is worth is a sandbox feature.

Two supporting rules, both from things already measured:

- **No new dominant line.** Working the agent already doubles a career for free (06 §3). Adding
  anything with that shape makes the problem worse, not richer.
- **Couplings must be legible.** 01's Connection rule already demands the game name its causes. A
  coupling the player cannot see is indistinguishable from noise, and noise is what makes a
  simulation feel like a slot machine.

---

## Phase A — close the loops that are one connection from existing

Cheapest, highest value. Each of these is a coupling where both ends are already built.

### A1. ~~Generosity → favours → the chair → the film~~ — MEASURED, AND IT DOES NOT CLOSE

*Superseded by measurement. Left in with its correction, because the correction is the finding.*

The plan claimed: be generous in scenes → people owe you → spend that to get your director → a
bigger contrast budget → your choices matter more. Every piece is built, so it looked like one
connection away.

**It is not, and it cannot be as designed.** Favours are held PER PERSON:

| | who |
|---|---|
| generosity credits `you_favour` to… | the **co-star** you played toward (`full_career.py:253`) |
| `request_director()` spends favours with… | **that director** (`_project.py:115`) |
| `call_in_favour` spends favours with… | a **financier** (`_directing.py:898`) |

Being generous to a co-star earns favours with the co-star, and **nothing in the game spends
co-star favours**. Measured over 8 careers: playing straight ends with 0 favours held, playing
generous ends with 9.1 — and **0.0 directors affordable either way**.

So co-star favours are a currency with no sink: earnable, never spendable. That is a dead end of
exactly the kind part-00's core value forbids, and it is a *design* decision to fix, not a wiring
one. Three honest options, in ascending cost:

1. **Give co-star favours a sink.** The obvious one: a co-star who owes you can be asked to join
   your directing project (`attach_star` already takes a target and already has a favour-size
   modifier). That connects the acting career's relationships to the directing career's slate,
   which is the single best cross-career coupling available.
2. **Let favours be general rather than per-person** — cheapest, and much weaker: it turns a
   relationship into a points balance and throws away the thing that makes the Rolodex a Rolodex.
3. **Let generosity credit whoever is in the chair**, not the co-star. Small change, but it makes
   generosity toward a scene partner mean something about a *third* person, which is incoherent.

Option 1 is the recommendation. It is the one that makes another decision worth more.

**What did land:** `choose_scene_orientation()` now takes the partner. Generosity's favour is
gated on a named co-star, so the per-scene interface was setting a stance and dropping the favour
entirely — naming the partner roughly TRIPLES favour accrual (3.1 → 9.1 over 8 careers). The
favours still have nowhere to go, but they are at least earned now.

### A2. Relationships that survive a career — DIAGNOSED AND HALF FIXED

`obituary_summary()["kept"]` was **0 in every run measured**, so the obituary always said "Nobody
from the work is still in your life". That was not a theme. It was structurally impossible:

- `kept` = NPCs ending **Loyal** or **Legacy**.
- **Loyal** required `on_loyalty_roster`, a stored bool that **nothing in the engine ever wrote** —
  False for every NPC for the whole life of every run.
- **Legacy** is only ever *read*, never assigned to anyone.

Both routes dead, so the field could only ever be empty.

**Fixed:** `on_loyalty_roster` is now DERIVED from the history two other fields already record,
exactly as part-04 §4.12 specifies — *"affinity > 70, achieved through 2+ good collaborations …
an enormous, earnable, losable asset"* — and §10.0's transition table names the same rule. It is a
property rather than a stored flag, because a stored copy is a third thing to keep in step and it
was never kept in step at all.

Measured over 8 careers to 60: a career that works AND checks in on people now ends with **1.0
kept** and 1.0 on the roster. It was 0.0.

**Still open, and it is the half §4.12 actually asks for.** A career that only *works* still ends
with 0.0 kept — even with **37 shared projects with the same person**. Affinity never reaches 70
through collaboration, because the only thing that moves a co-star's affinity during a shoot is
orientation, and:

```python
def generosity(their_affinity_gain: float = 0.0) -> ModifierResult:
```

There are four `GENEROSITY_*` constants and **no `GENEROSITY_AFFINITY_GAIN`**. No caller ever
supplies the parameter, so being generous to a scene partner gives them spotlight, gives the film
craft, gives you a favour, and gives them **zero** warmth toward you — while upstaging costs them
1.0. Asymmetric by omission.

Supplying it means inventing a balance constant that does not exist anywhere in the codebase, so
it is left as a decision rather than guessed at. It is a small one, and it is what would make
§4.12's "earned through 2+ good collaborations" true.

### A3. Genre heat you can act on — DONE, and it was lying

The plan said "the world talks and nothing listens". Half right. `demand_band` was already on every
board listing — but only visible on the LISTING DETAIL, i.e. after you had picked something to look
at, and a director choosing what to pitch had no read at all because the pitch lists bare genre
names and `advance_directing()` computes demand privately.

Worse, the one line the world does say was **false on day one**. `busting_genres()` read
`heat.get(g, 0.0) <= BUST_THRESHOLD`, and `genre_heat` starts EMPTY and only accumulates when a
film in that genre resolves — so every genre was "busting" on a brand-new run and the trades opened
every game by telling a twenty-two-year-old with no credits that "Drama scripts are dead on arrival
this year".

The asymmetry that produced it: `booming_genres()` iterates `heat.items()` and so never fires on a
genre it knows nothing about, and `genre_demand()` reads an absent genre as the neutral 50.0
baseline. Only `busting` treated absence as coldness.

**Done:**

- `busting_genres()` now requires the market to have an opinion. A fresh run's trades read "A quiet
  year. Nothing much moved." — the digest's own fallback, and the truthful line.
- New `Session.genre_demand_status()` — what the town wants per genre, banded, hottest first. The
  read the pitch needed and nothing exposed.
- The directing pitch's genre step carries it ("Drama — The town: steady."), and the board card
  carries the demand chip it was already computing.
- Trades prose now goes through the naming layer: the digest bakes `NPC-n_014` into a finished
  sentence, so `nameInText()` recovers the id from the engine's own stub format and substitutes.

Verified across a real 22-year career: demand diverges properly (4 genres "on fire", 1 "hot", 10
"steady") and the trades say something earned — "Scifi is booming", "Horror scripts are dead on
arrival" — rather than something structural.

### A4. The Ambition you chose is never mentioned again — DONE

It was worse than "never mentioned". `Session.ambition` was a display string set once by `start()`,
used in that method's own return sentence, and **read by nothing else in the engine**. Six choices
at the Origin that changed nothing and were never referred to again.

`Session.ambition_status()` makes it live: the ambition, plus the two or three facts that speak to
THAT ambition, chosen by the engine rather than the client. The Work counts films the critics went
for; The Prize reads prestige and how many campaigns you could actually run; The Fortune sets what
you have against what a year costs; The Run counts years in (from the background's own start age —
regional stage begins at thirty-three, so age and career length are different questions); The
Franchise counts things with your name on a number; The Voice reads legibility and what they think
you are.

**A mirror, not a score,** and that is enforced rather than intended: tests assert no verdict words
appear in any fact, and that no fact implies a target or progress toward one (no `/`, no `%`). 01's
rule is that the game reports and the player decides how to feel — a player chasing The Work who
ended up with money and no reviews should be able to read that as a betrayal or as a happy
accident, and the game does not get a say.

On the hub as *"You said you wanted The Prize."* above its own two facts.

---

## Phase B — expose what is built and unreachable

25 `Session` methods the client never calls. These are not new features; they are features the
engine already paid for.

| Batch | What it adds | Sandbox value |
|---|---|---|
| **B1. Directing spin-offs + reboots** (`directing_spinoff_options`, `launch_directing_spinoff`, `directing_reboot_options`, `pitch_reboot`) | Build on your own franchises instead of only continuing them | High — franchise-building is the classic sandbox verb, and it makes your own back catalogue an input |
| **B2. Director release + marketing** (`director_release_options`, `request_director_release_strategy`, `request_director_marketing_push_action`) | The director gets the release control the actor already has | Medium-high — completes the second career; a film you financed and cannot position is half a career |
| **B3. Director script notes** (`director_script_note_options`, `choose_director_script_note_action`) | Shape the script you're developing | Medium |
| **B4. Engine truth over client hardcodes** (`campaign_spend_options`, `episode_labels`, `box_office_bonus_type_options`, `merchandising_available`) | Replace values the client invented with the engine's own | Low value, but it removes four places the client can silently disagree with the engine |

Deliberately **not** worth exposing: `dial_options`, `position_options`, `scene_names`,
`rating_cut_available` — all are either already carried by the copy tables or duplicated by a
richer method. Exposing them would add call sites, not choices.

---

## Phase C — the structural changes, in order of how much they'd change the game

These are real engine work. Listed with honest costs.

### C1. Let a project be a thing you're doing, not a mode you enter *(biggest single win)*

Accepting a role enters a ~12-screen corridor. `_role` is singular, so you cannot develop one
thing while shooting another, and the client has to lock the board while a film is open.

The minimum version is not concurrency — it is **stepping out**: every project screen gets a "leave
it for now" that returns to the hub, with `project_status()` (already built) bringing you back.
Cheap, and it converts a corridor into a place you visit.

The full version is a second project slot. Expensive: `_role`, `_scenes`, `_prep_choice`,
`_project_scenes`, `_takes_this_scene` and six more fields all assume one project. Worth scoping
separately, and worth it — "what do I work on this quarter" is the sandbox question, and the
directing slate already proves the shape works.

### C2. Money that is a decision rather than an outcome

Every acting line ends insolvent (−1.1M to −2.4M, 06 §5). There is nothing to *do* with money:
no buying a script, no financing someone else's film, no funding your own development. The
lifestyle floor is the only money decision and it is a ratchet you lose to.

An actor who can put their own money into a project is an actor with a strategy. The directing
side already has self-financing; the actor side has nothing.

### C3. Make the shoot reach the career layer

Scene play moves the meters correctly and never enough to change a band (06 §4). Either the
per-scene effects are too small relative to a career's noise, or `standing_band` is too coarse to
show them. Diagnose before tuning — and note that per-scene orientation (just added) may already
have changed this, which is itself worth re-measuring before touching anything.

### C4. A reason to play again differently

No saves, no branches, no run history. A sandbox is played repeatedly, and nothing carries between
runs or invites a different approach next time. Even a run archive — "the six careers you have
lived" — would make the fourth run mean something.

---

## What not to build

- **More screens for existing data.** The client already renders everything the engine reports.
  Another readout is a text-RPG feature.
- **A bigger board.** More listings is more menu, not more sandbox. The board is already ~25 wide
  and the measured problem is that choosing differently within it does not diverge.
- **Generated narration** (13). It is plan-only, it has three open questions, and it would make
  the prose layer heavier while the simulation layer is the one not reaching the player.
- **Balance tuning without a measurement.** Every number changed so far traces to a stated target
  in part-14. Keep that; it is the only reason any of this is checkable.

## Phase A exit measurement — do the playstyles diverge yet?

The plan's own test, run: the six playstyles from
[06-SANDBOX-FINDINGS.md](06-SANDBOX-FINDINGS.md) §3-4, same seeds, to age 60. Two harness bugs of
its own were fixed first (it indexed scene briefs across a season's two passes, and its directing
line never opened a project), and it now runs an awards campaign whenever one is available — the
original never did, which is exactly why it could not see that the awards pillar was unreachable.

| strategy | credits | leads | hits | raves | noms | $M | kept | standing |
|---|---|---|---|---|---|---|---|---|
| grinder | 16 | 3 | 0 | 2 | 0 | −1.6 | 0 | unknown |
| picky | 14 | 4 | 0 | 1 | 0 | −2.5 | 0 | unknown |
| **networker** | 16 | 4 | 0 | 2 | 0 | −1.9 | **1** | unknown |
| **artist** | 14 | 3 | 1 | 2 | **1** | **−3.0** | 0 | unknown |
| **agent_first** | 32 | 6 | 4 | 5 | 0 | −0.3 | 0 | **working** |
| director | 0 | 2 | 0 | 0 | 0 | 0.6 | 0 | unknown |

**Three lines now buy something no other line gets**, where 06 measured six that were identical:

- **artist** (a theatre season every third year) is the ONLY line that is ever nominated — and pays
  the worst money in the table for it. That is a real trade, and it is the first one the game has
  had.
- **networker** is the only line that keeps a relationship to the obituary.
- **agent_first** is the only line that escapes "unknown" standing, on volume alone.

**What has NOT moved, and should be said plainly:**

- **`agent_first` is still strictly dominant on raw output** — 32 credits against 12–17, the most
  leads, hits and raves, AND the least-bad money. Phase A did not touch it, and "no new dominant
  line" was this plan's own rule; this one predates the plan and is still standing. It is the
  single biggest remaining threat to the core value.
- **Every acting line still ends the career insolvent** (−0.3 to −3.0). Phase C2.
- **Standing still reads "unknown" for five of six styles** after 38 years.

So the honest scoring of Phase A: five genuinely dead systems now work (awards unreachable, the
loyalty roster never written, per-scene orientation never read, the Ambition never referenced, the
trades lying on day one), and *three of the six styles now diverge on axes they did not before*.
That is real progress and it is not the finish line — "a dead system now works" and "playstyles
produce distinct career arcs" are different claims, and only the first is fully proven.

## Order

**A1 → A2 → B1 → B2 → A3 → A4 → B3 → B4**, then re-measure the six playstyles from 06 before
starting Phase C. If Phase A and B do their job, those six careers should stop looking alike — and
that measurement, not a feature count, is what says whether this is a sandbox yet.
