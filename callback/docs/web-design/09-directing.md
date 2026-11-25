# 09 — DIRECTING

The second career, and the deepest system in the engine — ~45 `Session` methods plus four modules
the client has never touched. This document was previously a sketch; it is now specified to the
same depth as [04](04-casting.md), including the capabilities [Appendix B](B-engine-module-audit.md)
found dead.

---

## 1. The loop

**Never written down before.** This is the shape everything else hangs off.

```
BECOME A DIRECTOR   (always available — no gate, ever)
      │
      ▼
  THE PITCH ───────────► a project enters DEVELOPMENT
      │                        │
      │                  ┌─────┴─────────────────────────┐
      │                  │  each quarter: pick ONE       │
      │                  │  project, take ONE action     │  ◄── the game
      │                  └─────┬─────────────────────────┘
      │                        │  momentum builds… or decays to death
      │                        ▼
      │                  TAKE IT TO MARKET  → greenlight roll
      │                        │
      ▼                        ▼
  up to 4 projects        THE SHOOT   (own calendar, 1 at a time)
  in the slate at once         │
                               ▼
                          THE EDIT  ── final cut: yours or theirs
                               │
                               ▼
                          THE SCORE  ── who writes the music
                               │
                               ▼
                     RELEASE → wraps at end_year()
```

Four project states, all visible on the card: **in development** → **shooting**
(`quarters_remaining_in_shoot`) → **resolved**, plus two exits — **frozen** (drawered, no further
decay) and **dead** (momentum fell below `MOMENTUM_DEATH_FLOOR = 0.22`).

`MAX_PROJECTS = 4` in the slate. `MAX_CONCURRENT_SHOOTS = 1` — only one production can be shooting
at a time, which is the real constraint behind the whole triage problem.

## 2. Position in the design

`directing_unlocked()` returns `True` unconditionally, by deliberate design. What gates you is
competence: `DirectorAttributes` (vision / command / craft / taste / efficiency) is an independent
stat block that **never reads your acting Standing**.

The client's job is to make that door visible without pushing you through it. Directing reads as
something that was always available.

---

## 3. The Pitch

`start_directing_project()` takes **eight parameters**. That is a multi-step flow, not a form.

| Step | Parameter(s) | Choice |
|---|---|---|
| 1 — What is it? | `franchise_id`, `new_franchise` | An original · a new property you intend to build · the next installment of a franchise you're in |
| 2 — What kind? | `genre`, `secondary_genre`, `is_animation` | Primary genre, optional hybrid, live-action or animated |
| 3 — How big? | `budget_tier` | Tier → a **real sampled range**, not a fixed number. Show the range |
| 4 — Who pays? | `self_financed` | The studio, or you |
| 5 — Returning cast? | `cast_decision` | Only on a sequel: keep them · recast · write them out |

**Step 4 is the dangerous one and must read as such.** `self_financed=True` means the entire budget
leaves your net worth the moment the film is made, affordable or not, **and the very next action
resolves the film outright** — no runway to attach anyone or rewrite. Both halves stated plainly
before the choice.

**The franchise buyout**, if you self-finance a property a studio owns: a real cost priced off the
property's trailing earnings, **plus** a protectiveness-scaled chance they simply refuse. A refusal
costs nothing but the attempt — say so, so it reads as a repeatable long shot rather than a wall.

Two silent failure modes the client must pre-empt, because `start_directing_project()` returns
`False` with no reason: slate full, and **a franchise already has an un-resolved pitch in flight**.
Show both as gates before the button, never as a dead click.

---

## 4. The Slate — the triage screen

**This is the directing game.** Several projects, one action per quarter, momentum decaying on
everything you don't touch. The client's whole job is making that decision legible.

Each project card carries, as reads:

| Field | Renders as |
|---|---|
| `momentum_band` | dead · fading · building · real heat · can't-miss |
| `script_quality_read` | A **Read**-grade signal (01) — your *perception*, honestly fallible. Attribute it: "you think it's good" |
| `bankability` | Your recent ROI against this ask. **`None` for self-financed or hire projects** — say "not applicable," never blank |
| `attachments` | Who's on, and **how long they've been waiting** — talent walks |
| `quarters_in_dev` | How long this has been sitting |
| `shooting` + `quarters_remaining_in_shoot` | Runs on its own calendar regardless of what you work on |
| `frozen` / `dead` | Drawered, or gone |

**The escalation the player needs:** a project at `fading` with attachments ageing is the one the
screen should make you feel. Momentum decay is the clock, and it currently ticks invisibly.

**Quarters remaining is persistent chrome**, same as the acting side (07). Two separate budgets when
both careers are live.

---

## 5. The dev action screen

Ten actions, six of which carry a **modifier set first**. Presented as *modifier-then-action in one
screen*, so the choice and its shape arrive together.

| Action | Modifier | The trade |
|---|---|---|
| **Rewrite** | polish · overhaul | Safe narrow gain vs. a wider gamble both ways |
| **Attach a star** | who (real Rolodex, their actual Heat as bankability) × type (bankable · good fit · studio favourite) | Fame vs. fit vs. reliability |
| **Option an adaptation** | source type (×10) × how much of the going rate you pay | Rights cost against built-in audience. **Sets `is_adaptation`** — a real marketing and rating-ceiling difference |
| **Self-finance** | negotiate · pay upfront · push hard | How you make the ask, and what a refusal costs |
| **Call in a favour** | small · real · everything | Momentum against a Rolodex relationship |
| **Reassure talent** | — | **No momentum.** Buys down the chance attachments walk |
| **Cut the budget** | — | Easier greenlight, less film |
| **New financier** | — | Reset the studio relationship on this project |
| **Take it to market** | — | **The greenlight roll** |
| **Put it in the drawer** | — | Freeze. No decay, no cost |

**"Reassure talent" is the one to frame carefully** — it is the only action that buys nothing
visible. Its value is entirely a risk that *doesn't* happen, which is exactly the kind of thing a
player never picks unless the screen tells them the risk is real. Show attachment age.

**The greenlight roll is already compliant** with the no-coinflip rule — package strength,
difficulty, momentum, bankability, and signature fit. Attribute the outcome across all five.

**A conditional yes** ([14 A.3](14-determinism-agency-and-the-shoot.md#a3--binary-outcomes-are-also-coinflips)):
greenlit at a lower budget, or contingent on holding an attachment — between yes and no.

---

## 6. Signature

`../design/part-07` §7.8. Three axes set per project — **visual style (7) × tonal register (6) ×
thematic focus (9)** — feeding a legibility score with **inverted stakes** versus an actor's
Persona: critics reward a legible signature, studios narrow around it, festivals open for it.

Each axis defaults to your current top affinity, so **never engaging keeps making the same film.**
That default is the mechanic: drift happens by not choosing.

The client shows:
- Current top affinities, legibility band, and what the band *does* (three different consequences).
- **`is_register_break` live** — before committing, whether these choices fight your signature. The
  gamble is visible at the moment you take it.
- `late_style` when it arrives.

---

## 7. The Shoot and the Edit

### 7.1 — Casting and shoot style

`director_casting_options()` — including four **self-cast** tiers (lead / supporting / bit /
cameo), each with a real Condition and Performance trade, and real vanity risk if a self-cast lead
flops on your own hype. `director_shoot_style_options()` — five styles, several keyed to your own
attributes (many takes rewards real Craft and punishes weak Craft).

### 7.2 — The Edit: final cut becomes a real screen

**New. Currently the most consequential thing a director has, and it is a hidden derived boolean.**

`has_final_cut(prestige, consecutive_profitable_films, took_fee_cut)` — three routes, OR'd:

1. **Prestige** above a threshold — earned passively.
2. **A profitable streak** — earned passively.
3. **`took_fee_cut`** — *chosen*. And `request_final_cut_fee_cut()` is **never called by anything**
   ([B.2](B-engine-module-audit.md)), so the only route the player controls is unreachable.

Worse: even having earned it, **schedule overage strips it back off**
(`OVERAGE_FINAL_CUT_THRESHOLD`) — and a high-Prestige director who *lacks* cut enters a `contested`
edit rather than simply losing.

The client makes this a real beat, before the shoot:

> **Final cut.**
> *Your Prestige doesn't carry it. Two more profitable films might.*
> - **Take a fee cut for it** — you give up real money; the film is yours.
> - **Shoot without it** — keep the fee; the studio holds the scissors.
> *Either way, running long takes it back.*

And at the edit, three outcomes instead of a silent resolution: **you had it** · **you fought for it**
(`contested`) · **they took it** — each attributed.

This is a pure restoration: the function exists, the field exists, and `_director.py:914` already
reads it. It needs one `Session` method.

### 7.3 — The Score

**New. An entire module ([B.1](B-engine-module-audit.md)) no player has ever reached.**

After the shoot, before release: **who scores your film.**

- **Score genre** — 6 options (orchestral, pop, electronic, country, rock, hip-hop).
- **The composer** — 4 scene tiers (indie → mainstream → superstar → legacy) with salary
  multipliers up to 5×, and a skill-scaled fee with real negotiation noise.
- **Style fit** — the composer's own style against the genre you chose. Fit is worth real audience
  **and** critic points; a mismatch costs critics.
- **Needle drops** — licensed-music slots, available only on pop/hip-hop/rock/country scores, and a
  second slot only above a real marketing budget.

A genuine three-way decision — money, fit, and prestige — that composes cleanly with Signature: a
director whose tonal register is `cool` and who keeps hiring the same electronic composer is
building an identity the world can read.

`simulation/career.py` already accepts `composer=` and `score_genre=` and resolves them. This is
wiring, not new math.

---

## 8. Release, awards, and after

All **KEEP**, rendered with the actor-side patterns:

- `request_director_release_strategy()` / `request_director_marketing_push_action()` — **lobbies**,
  weighted by the director curve (stronger than an actor's: it's your picture). Report the ask and
  the outcome separately.
- `request_platform_expansion()` — a Limited/Festival film that over-performs earns wider.
- `run_director_awards_campaign()` — same six categories, judged on director inputs.
- Reboots, spin-offs, franchise installments — dormancy and indispensability gates.

## 9. Director-for-hire

`check_for_hire_offer()` — rare by construction, skips development hell entirely. One of the few
genuinely **pushed** directing events: the studio came to you. It lands as a real notification, and
it is the moment the career flips from asking to being asked.

Note it is `guaranteed_greenlight` but **not** `self_financed` — the studio still finances it and
**still holds final cut by default.** Say so; the two flags are independent and the distinction
matters at §7.2.

---

## 10. New `Session` surface

| Method | For |
|---|---|
| `final_cut_status(project_index)` | Which of the three routes you have, or how far off |
| `take_fee_cut_for_final_cut(project_index)` | Wires `request_final_cut_fee_cut` (B.2) |
| `score_genre_options()` | The 6 score genres |
| `composer_options(project_index)` | Candidate composers — tier, style, fee, and fit as a **read** |
| `hire_composer(project_index, composer_id, score_genre)` | Wires the whole module (B.1) |
| `needle_drop_status(project_index)` | Slots available, and why |
| `edit_outcome_detail()` | had it / contested / lost it, attributed |

Seven methods. All of them views or wirings over machinery that already exists and is already
tested — none require new simulation math.

## 11. What's shared with acting

Per `../design/part-03` §3.3's one-spine rule, the client reuses screens, not just formulas. A
player who learned to act already knows how to direct.

| Acting | Directing |
|---|---|
| Offer board | The slate |
| The Read ([04](04-casting.md)) | Script quality read + momentum band |
| Negotiation ([05](05-negotiation.md)) | `negotiate_director_fee`, `push_director_deal_for_backend` — identical stance model |
| The shoot ([15](15-the-shoot.md)) | Casting, shoot style, Signature |
| Release lobbying ([06](06-the-project.md)) | Same, director curve |
| Persona | Signature — same engine, inverted stakes |

## 12. Engine impact

| Change | Type | Source |
|---|---|---|
| Wire `request_final_cut_fee_cut` | **Restoration** — function exists, read side already live | B.2 |
| Wire composer / score genre | **Restoration** — `career.py` already accepts both | B.1 |
| Conditional greenlight outcome | New outcome on an existing roll | 14 A.3 |
| `negotiate_director_fee` | Adopts the actor's multi-issue model | 05 |

Both restorations cite their own design-doc section in their own docstrings (§7.7, §13/§13.1), so
under [14 Part D](14-determinism-agency-and-the-shoot.md#part-d--the-engine-modification-protocol)
they need no new traceability argument — the spec already exists and the code drifted from it.
