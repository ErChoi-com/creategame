# CALLBACK WEB — DESIGN DOCUMENTS
### The web client, redesigned around player experience and player agency

## What this document set is

`../design/part-00` … `part-16` specify **the engine**: the formulas, meters, and simulation truths.
`../ux/` specifies **the original UX pass**, written for a portrait, one-hand, BitLife-shaped client
and largely realized as the terminal CLI.

This set specifies **the web client as its own designed thing** — not a port of the CLI, not a
skin over `Session`. It supersedes `../ux/` for the web target and leaves `../ux/` standing as the
CLI's own record.

### The boundary

> **The client is being redesigned. The engine changes only where it is wrong.**

Three tiers of change, in increasing cost. Anything in a lower tier is preferred.

1. **Presentation** — the same data, better shown. The overwhelming majority of this document set.
   No engine involvement at all.
2. **Façade extension** — a new `Session` method returning a **new view of existing state** (a
   banded read, a composed summary, a legal-moves list). Allowed freely. Every one this redesign
   requires is listed in `02-engine-surface-ledger.md`, so the cost is visible up front.
3. **Engine modification** — changing what a formula computes. **Permitted only under
   `14-determinism-agency-and-the-shoot.md`**, and only for one of two reasons:
   - a roll resolves on a probability that ignores the state around it (the **no-coinflip rule**), or
   - a choice is offered to someone whose job wouldn't let them make it (the **authority model**).

   Everything outside those two reasons stays frozen. 14 Part D is the protocol: design-doc
   traceability, neutral-case preservation, convention match, tests, and balance verification.

**If a redesign appears to need an engine change for any other reason, that is a signal the
redesign is wrong** — rework the client, not the engine.

Tier 3 is why `../design/part-XX` may be edited by this work: the project's own traceability rule
requires that every tuning change either restores something the design docs already state, or the
design docs are updated to state the new intent.

## Why redesign at all

The current web app is functionally complete and mechanically honest — it reaches essentially every
system the engine models. Its problems are *experiential*, and they concentrate in three places:

1. **The origin is a form.** Two dropdowns (background, ambition) and you're playing. The engine
   supports far more (`start()` accepts a full attribute override that nothing has ever used), and
   the player arrives with no sense of who they are.
2. **The audition is a coin flip with the odds hidden.** The client shows a fee, the player clicks
   once, and a boolean comes back. Every real input — fit, standing, relationships, competition,
   how oversaturated you look — is computed and then discarded into a single yes/no with no read,
   no read-back, and no way to play it differently on purpose.
3. **The deal is a checklist.** Approvals, box-office bonus, merchandising, and fee are four
   independent yes/no toggles, each silently gated on Standing. They are presented as *permissions
   you either have or don't* rather than as *things you are negotiating for against someone with
   their own interests*.

Everything else in the client is competent. These three are where the game stops being a game.

## Design pillars

Every decision in these documents resolves against these four, in this order. When two conflict,
the higher one wins.

**1. A choice must be a real choice.**
Tested with the standard agency four:
- **Foreseeability** — can the player anticipate roughly what this does before choosing?
- **Ability** — do they have the resources to act on the choice meaningfully?
- **Desirability** — is more than one option genuinely attractive?
- **Connection** — do they see the consequence land, and recognize it as *theirs*?
A control failing any of the four is either fixed or cut. No exceptions for "the engine supports it."

**2. Show the read, never the number.**
The player sees what a professional in the room would perceive: bands, tells, opinions, and
partial information. They never see a probability, a utility score, or a difficulty value. This is
inherited from `../design/part-00` §0.3 and is non-negotiable — but it obliges the client to
actually *surface a read*, not to surface nothing.

**3. Information asymmetry is content.**
The other side of the table wants things and knows things you don't. Uncertainty the player can
*reduce through play* (by knowing people, by asking around, by spending a block) is a system.
Uncertainty they can only suffer is a slot machine.

**4. Immersion over instrumentation.**
This is a Hollywood career, not a spreadsheet. Where a stat and a scene disagree about how to
present something, the scene wins — provided the stat underneath is still honestly driving it.

## Software principles

The rebuild is judged on maintainability as much as on feel.

- **Typed *and validated* at the boundary.** The client is TypeScript, and its `Session` schemas are
  *generated* from the engine, not hand-written. Types are inferred from those schemas, and the
  real payload is checked at runtime — because TypeScript's guarantees stop at the JSON boundary.
  Engine/client drift fails the build.
- **One-way data flow.** `Session` (server) → view model → render. No screen mutates game state
  except by calling an action and re-reading.
- **Screens are pure functions of a view model.** A screen receives plain data and returns DOM. It
  does not fetch. This makes every screen independently testable and previewable.
- **The API layer is the only thing that knows about the network.** Swapping the transport (local
  in-process, HTTP, worker) must not touch a single screen.
- **Feature folders, not layer folders.** `casting/`, `project/`, `directing/` — each owning its
  screens, view models, and copy. A feature is deletable in one `rm -r`.
- **Nothing unbounded, nothing that never returns.** Every async call has a timeout and an abort;
  every collection has a stated ceiling; every listener and timer has a cleanup. See
  `08-frontend-architecture.md` §4 — this is the section to check first when something feels stuck.
- **Copy is data, not markup.** All player-facing text lives in per-feature copy modules so tone
  can be revised without touching logic.
- **No screen may exceed one responsibility.** If a screen both negotiates and resolves, it's two
  screens.
- **Every new façade method ships with a test** in `engine/tests/test_session.py`, same as the
  engine's own convention.

`08-frontend-architecture.md` is the standing architecture plan — stack, structure, lifecycle
rules, testing, and the slice-by-slice build order. It is maintained, not read once.

## Contents

| # | Document | Covers |
|---|---|---|
| 00 | This index | Scope, boundary, pillars, methodology |
| 01 | [Principles and the agency test](01-principles-and-agency.md) | How pillars become concrete rules; the review checklist every screen passes |
| 02 | [Engine surface ledger](02-engine-surface-ledger.md) | **Completeness artifact** — every `Session` method, where it surfaces, what's new |
| 03 | [The Origin](03-the-origin.md) | Redesigned character creation |
| 04 | [Casting: the board, the read, the room](04-casting.md) | Offer board, redesigned audition |
| 05 | [The Negotiation](05-negotiation.md) | Redesigned multi-issue deal-making |
| 06 | [The Project](06-the-project.md) | Prep → shoot → rating → release → aftermath |
| 07 | [The Year](07-the-year.md) | Hub, calendar, pull systems, quarters as a real budget |
| 08 | [Architecture and build plan](08-frontend-architecture.md) | **Standing plan** — stack, structure, lifecycle discipline, testing, slice order |
| 09 | [Directing](09-directing.md) | The second career, same patterns |
| 10 | [Legacy](10-legacy.md) | Filmography, obituary, what a run leaves behind |
| 11 | [Implementation references](11-implementation-references.md) | Libraries evaluated, prior art, rejected options and why |
| 12 | [Coverage and accessibility](12-coverage-and-accessibility.md) | **Standing guarantee** — every mechanic reachable, noticeable, and used |
| 13 | [Generated narration (plan)](13-generated-narration.md) | Plan only — LLM-written flavor text driven by real game state |
| 14 | [Determinism and agency](14-determinism-agency-and-the-shoot.md) | **Authorizes engine changes** — the no-coinflip rule, who may decide what |
| 15 | [The Shoot](15-the-shoot.md) | The scene, the director's note, the rebuilt position mechanic, takes |
| 16 | [Visual language](16-visual-language.md) | The look — tokens, type, components, motion, accessibility |
| 17 | [Screens and state](17-screens-and-state.md) | **Build bridge** — all 64 screens, the client state model, slice counts |
| 18 | [The copy](18-the-copy.md) | The voice, and the actual written prose for the highest-risk screens |
| A | [Engine change specs](A-engine-change-specs.md) | **Implementation-ready** — constants and formulas for E1–E8 and the restorations |
| B | [Engine module audit](B-engine-module-audit.md) | **Dead capability found by module-level audit** — what 02 structurally could not see |

## Start here

Twenty-one documents is too many to read front to back. Read by what you're doing.

| If you're… | Read, in order |
|---|---|
| **Starting the build** | 08 (architecture) → 17 (screens and state) → 16 (visual) → then the doc for your slice |
| **Building a slice** | 17 for its screens → the feature doc (03–10) → 18 for its copy |
| **Making engine changes** | 14 (rules) → A (constants) → B (what's dead) → 02 (surface) |
| **Judging whether this is any good** | 01 (the agency test) → 04 and 05 (the two flagship redesigns) → 15 §1a (the balance proof) |
| **Checking nothing's missed** | 02 (façade) → B (engine modules) → 12 (reachability) |

The four documents that carry the most weight: **08** (how it's built), **17** (what's built),
**14 + A** (what changes underneath), **B** (what was already broken).

## Size

Estimates are unreliable; this one is defensible rather than precise.

| Dimension | Figure |
|---|---|
| Screens | **64** ([17](17-screens-and-state.md)) — against 67 in the current client |
| Client code | **4,000–6,000 lines** TS/TSX incl. view models and tests, vs. 2,534 today |
| New `Session` methods | **13** — 4 façade (02) + 7 directing (09) + 2 shoot |
| Engine changes | **8** (E1–E8) + **5 restorations** (R1–R5) |
| Copy | ~200 authored lines to start ([18](18-the-copy.md)), plus the generated matrix later |

**Weight by slice**, as a share of total effort:

| Slice | Share | Why |
|---|---|---|
| 0 — Shell | 8% | Toolchain, schema generator, primitives |
| 1 — Origin + board | 10% | First playable |
| 2 — Read + room | 8% | |
| 3 — Negotiation | 10% | |
| **4 — The project** | **25%** | 20 screens, the shoot rebuild, most of the copy |
| 5 — Year + pull | 14% | 11 screens, broad but shallow |
| **6 — Directing** | **22%** | 24 screens, 7 new methods, 2 restorations |
| 7 — Legacy | 3% | |

**Slices 4 and 6 are half the project between them.** Neither starts before its engine changes land.

The engine work (E1–E8, R1–R5) is roughly **15% on top** of the client figures, and most of it is
small — the restorations are wiring, not invention. The exception is **R3 (health)**, which is one
line of code and a real rebalance.

## Methodology note

These documents were written by walking the entire `Session` surface (141 public methods) and the
engine packages behind it, then classifying each capability as *well-served*, *reachable but flat*,
or *broken/absent* in the current client. `02-engine-surface-ledger.md` is that walk, preserved, so
the rebuild can be checked against it rather than against memory.
