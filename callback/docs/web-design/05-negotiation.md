# 05 — THE NEGOTIATION

## The problem

Negotiation currently exists as two disconnected screens:

1. **Fee** — three buttons (accept / counter / push), once, before accepting.
2. **The Deal** — four independent checkboxes (script & co-star approvals, box-office bonus, bonus
   type, merchandising), each silently gated on Standing.

Presented this way, the deal reads as a **permissions screen**: things you either qualify for or
don't, taken for free if you do. There is no counterparty, no trade, and no reason to ever say no
to anything you're allowed to have.

## The discovery that drives the redesign

**The engine already models the trade. The client hides it.**

- `fee_after_approvals(fee, approvals)` — **taking approvals reduces your fee.** Always has.
- `push_director_deal_for_backend()` — trades the guaranteed fee down to the studio range's floor
  in exchange for backend. Explicitly a trade.
- `negotiated_bonus_share(bonus_type, leverage, rng)` — the *share* you land scales with leverage;
  the gate only decides whether you're at the table.
- `negotiate_fee_outcome(stance, leverage, rng)` — only `push` risks withdrawal; `counter` is
  floored at 1.0 and can never be worse than accepting.

So the game already says: **a deal is one pot, divided.** The client renders it as four free
checkboxes and a separate money question, which is why it feels like paperwork.

The redesign does not add a bargaining model. **It reveals the one that's already running.**

## The shape: one table, two beats

Negotiation spans the accept boundary, because that is genuinely how it works — the money is what
gets you to yes; the terms are what you hammer out once you're in.

```
THE MONEY  →  (you're in)  →  THE TERMS
 pre-accept                    post-accept
```

Both beats share one persistent element: **the deal summary**, live-updating, always showing what
you currently walk away with.

---

## Beat 1 — The Money

### What's shown

- **The quote.** What they've said the part pays. Labeled as their opening, not a price.
- **Your leverage, banded** (`negotiation_context`). Drawn from the same `standing_score`-derived
  leverage the engine already feeds `negotiate_fee_outcome`. Renders as: *"You're a name they
  want"* / *"You're one of several options"* / *"You need this more than they do."*
- **Who you're dealing with.** Studio name, tagline, and the **trust band** from
  `studio_relations` — "they trust you," "burned before, and they remember." Already computed,
  currently absent from this screen entirely.

### The three stances, honestly labeled

The single most important copy fix in the whole document set. The engine's actual behavior:

| Stance | Engine truth | Honest label |
|---|---|---|
| Accept | No risk. Small trust gain. | "Take it. They'll remember you were easy about it." |
| Counter | **Floored at 1.0 — literally cannot be worse than accepting.** No withdrawal risk. | "Ask for more. There's no version of this where it costs you." |
| Push | Real multiplier, **real chance they walk.** | "Push hard. If your leverage doesn't back it, they pull the offer." |

Counter being risk-free is a fact the current client never states, which makes it look like a
middle-risk option and leaves players taking Accept for safety they never needed. Stating it
plainly costs nothing and immediately makes the choice honest: the real decision is
**counter vs. push**, and that decision is driven by the leverage band shown above it.

### Information asymmetry

What you don't know: their actual walk-away point. What reduces it:

- **Trust band** — a studio that trusts you is more forgiving of a push.
- **Prior history** — `projects_together` and net P&L, both already tracked.
- **Your leverage band** — an honest read on your side of the table.

What stays unknown: the roll. Named as such.

---

## Beat 2 — The Terms

The four-checkbox screen becomes **one table where every ask moves the same number.**

### The core interaction

A running fee figure sits at the top. Each issue the player takes **visibly moves it**, because
`fee_after_approvals` already does exactly that:

```
        Fee on the table          $4.20M
        Script & co-star approval  −$0.63M
        ─────────────────────────────────
        You walk with              $3.57M
        Plus: net points, 2.4% of profit after break-even
```

That single live-updating panel is the entire redesign. Nothing about the math changes; the player
simply *sees the trade they are making* at the moment they make it.

### The issues

Composed into one legal-moves list by `deal_issue_options()` — each issue with its gate, whether
the gate is met, and what it costs.

| Issue | Gate | Trade |
|---|---|---|
| **Script & co-star approval** | Standing (`approvals_available`) | Real fee reduction. Buys creative control — unlocks script notes (06). |
| **Box-office bonus — net points** | Standing | Nothing until the studio recoups; then a real share. Share scales with leverage. |
| **Box-office bonus — first-dollar gross** | Much higher Standing | Paid from dollar one. The rarer ask. |
| **Merchandising** | Animated franchise role + Standing | A royalty stream that outlives the film. |

### Locked issues are shown, not hidden

Per 01's Ability rule. An issue you can't reach displays **what would reach it**: "First-dollar
gross — you'd need to be a bigger name than this." This turns the Standing gates from invisible
walls into visible goals, which is a large part of what makes a career sim feel like progression.

### Why this passes Desirability

Because approvals cost real money, the answer is no longer "take everything you're allowed."

- A player chasing prestige takes approvals and eats the fee cut — script notes are how you make
  a better film.
- A player who needs cash refuses approvals and keeps the money.
- A player with a strong film and weak Standing takes net points as a bet on themselves.
- A player who thinks the film will flop takes the guaranteed money.

Four genuinely different right answers, all from mechanics already in the engine.

---

## The related negotiations

Three other systems are negotiations and are brought under the same pattern rather than living as
one-off screens.

### The holdout (`request_holdout`)

The highest-stakes negotiation in the game: refusing to return to a franchise until they pay you.
Same structure — leverage band shown, posture chosen (`holdout_posture_options`), real Notoriety
consequence surfaced with its magnitude (already returned as `applied_notoriety_delta`, and
already threaded through `exit_type`).

Framed as what it is: **you are betting your Indispensability against the studio's willingness to
recast you.**

### The multi-picture deal

Security vs. freedom, and currently presented as a bare terms preview. Reframed with both sides
stated: a guaranteed floor for N films, in exchange for those slots being spoken for and the fee
locked — plus `break_multi_picture_deal`'s real Notoriety cost stated *before* signing, not only
on exit.

### The director's fee (`negotiate_director_fee`)

Already shares `negotiate_fee_outcome` with the actor side. It adopts the same three-stance copy
and the same leverage band, so a player who learned to negotiate as an actor already knows how to
negotiate as a director. Same for `push_director_deal_for_backend`, which is the director-side
version of the fee/backend trade and should render with the same live-updating panel.

---

## Engine impact

| Change | Type |
|---|---|
| `negotiation_context(index)` | **NEW** façade — leverage band, trust band, history |
| `deal_issue_options()` | **NEW** façade — composes the four existing `*_available()` gates into one legal-moves list with costs |
| Live fee panel | Client-side display of `fee_after_approvals`, already computed |
| Stance copy | Copy only |
| Everything else | Existing methods |

The bargaining model itself is the engine's own and is not redesigned — this document is about
making it visible. Two engine changes reach these screens from
[14](14-determinism-agency-and-the-shoot.md), both under the no-coinflip rule:

| # | Change | Reaches |
|---|---|---|
| E1 | `actor_influence_on_studio_decision` gains track record + franchise leverage | Every "they decide, you lobby" screen |
| E3 | `HOLDOUT_RECAST_CHANCE` (flat 0.65) → reads indispensability, protectiveness, installment number, trailing gross, Standing | The holdout |
| E8 | The holdout gains a **counter-offer** outcome between "they paid" and "recast" | The holdout |

The holdout is the clearest case in the game for both rules: it is the highest-stakes negotiation
an actor has, and it currently resolves on a constant that doesn't read the Indispensability the
entire mechanic is built on.
