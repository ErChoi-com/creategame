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

### A1. Generosity → favours → the chair → the film *(the flagship loop)*

Per-scene orientation now grants `you_favour` when you play generous, and `request_director()`
already spends favours to put a chosen director behind the camera — and a director's `command`
feeds `contrast_budget()`, which is how much room you get to shape a performance at all.

So the loop is: **be generous in scenes → people owe you → spend that to get your director →
a bigger contrast budget → your choices in the next shoot matter more.**

Every piece exists. Nothing verifies it closes. **Measure the loop end-to-end first**, then make
the client show the favour being earned (the shoot currently never mentions it) and show the
contrast budget as something a director gives you rather than a number that appears.

This is the single best sandbox loop available, because it makes the Rolodex — measured as inert —
the input to the shoot.

### A2. Relationships that survive a career

`obituary_summary()["kept"]` was **0 in every run measured**. The obituary always says "Nobody from
the work is still in your life", which is a bug wearing the costume of a theme. Find out whether
relationships decay too fast, whether `shared_projects` never accumulates because you rarely work
with the same person twice, or whether `kept` reads a field nothing writes.

Until this works, every relationship verb in the game is a dead end by definition.

### A3. Genre heat you can act on

`trades()` says "drama is dead on arrival this year" and the world's genre cycle is real. But the
only way to act on it is to notice a listing's genre. Put the heat **on the board and on the
directing slate**, next to the thing it prices. A sandbox rewards reading the world; right now the
world talks and nothing listens.

### A4. The Ambition you chose is never mentioned again

Six Ambitions are picked at the Origin (03) and referenced nowhere afterward. That is the game's
one explicit "what do you want", and it is inert. Make it a live read: *you wanted The Work; here
is what that has looked like.* Not a score — a mirror. This is the cheapest possible way to support
player-set goals, which is the thing a sandbox most needs and this game currently has none of.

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

## Order

**A1 → A2 → B1 → B2 → A3 → A4 → B3 → B4**, then re-measure the six playstyles from 06 before
starting Phase C. If Phase A and B do their job, those six careers should stop looking alike — and
that measurement, not a feature count, is what says whether this is a sandbox yet.
