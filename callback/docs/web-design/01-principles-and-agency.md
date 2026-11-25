# 01 — PRINCIPLES AND THE AGENCY TEST

## The agency test

Every interactive control in the client must pass all four. This is the single most-used tool in
this document set; the redesigns in 03–07 are largely the result of applying it honestly.

### Foreseeability — can they anticipate what this does?

The player must be able to form a *directional* expectation before committing. Not a probability —
a direction.

- ✅ "Push hard for money — the biggest upside, but they can walk."
- ❌ A button labeled "Audition" that resolves an invisible roll.

**Rule:** every choice presents its *shape* (what it trades, and against what) at the point of
choosing. If the shape can't be stated in one clause, the choice is too complex or too arbitrary.

### Ability — can they actually act on it?

A choice the player cannot afford, cannot reach, or cannot understand well enough to use is not a
choice; it's decoration.

**Rule:** options that are gated show *why*, and show what would unlock them. A greyed control
with no explanation is a bug. The client never silently omits an option the engine would allow —
it shows it locked, with its condition named.

### Desirability — is more than one option attractive?

If one option dominates, the choice is fake. This is the pillar most often violated by "safe
default + risky alternative" designs where the risk is never worth it.

**Rule:** for any choice set, there must exist a plausible game state in which each option is the
best one. Where the engine's own numbers make an option strictly dominated, the *client* must not
pretend otherwise — either the option is removed, or its framing states plainly that it's a
fallback.

### Connection — do they see the consequence, and own it?

The player must be able to trace an outcome back to a decision they made.

**Rule — the attribution rule (inherited from `../design/part-00` §0.3):** every outcome screen
names the inputs that moved it. Not with numbers; with sentences. "The overhaul paid off" and
"you were never the kind of name they wanted for this" are attributions. A bare result is not.

## The read rule

> The player sees what a professional in that room would perceive.

This is pillar 2 made operational. It cuts both ways, and the second half is the one the current
client fails:

- **Never** a probability, utility, difficulty, or raw meter value.
- **Always** a read: a band, a tell, an opinion, a comparison, a piece of gossip.

A screen that shows neither is worse than one that shows a number — it's asking for a decision
while withholding the basis for it, which fails Foreseeability outright.

### The three grades of information

The client deliberately distinguishes these, and says which is which:

| Grade | Meaning | How it renders |
|---|---|---|
| **Known** | Fact of the world. Fee on the table, genre, studio, your own credits. | Stated plainly. |
| **Read** | Someone's professional judgment, honest but fallible. Buzz, fit, how a room went. | Attributed to a source — "your agent thinks", "the trades say". |
| **Unknown** | Genuinely not knowable from here. | Named as unknown, with what would reveal it. |

Marking Unknown *explicitly* is what turns hidden information from frustration into a system: it
tells the player there is something to find out, and implies there's a way.

## Information asymmetry as content

Pillar 3, made concrete. The rule:

> Uncertainty the player can reduce through play is a system. Uncertainty they can only suffer is
> a slot machine.

Every significant hidden variable in the client must have at least one *legitimate, costed* way to
learn more about it. The engine already provides the levers:

- **Relationships** (`rolodex`) — knowing the director tells you about the project.
- **Blocks/quarters** — spending a quarter to ask around is a real cost against a real budget.
- **Agent tier** (`leverage.catalogue`) — better representation means better information, not just
  better odds.
- **The trades** (`world.trades`) — the public, lagging, partially-wrong information layer.

Where a redesign introduces uncertainty, it must name which of these reduces it. Uncertainty with
no reducer gets cut.

## Push and pull

Preserved from `../ux/00-index.md`, because the constraint was correct and the reasoning still
holds.

- **Push** — the game stops and waits. Budget: ~15–20 per in-game year (`../design/part-00` §0.2).
- **Pull** — the player opened it. Unlimited, free, never auto-opened.

**Web-specific amendment.** The CLI's pull menu is a prompt the player must know to press `p` at,
and it is skipped entirely in auto mode — which means a large share of the game is behind a
discoverability cliff. The web client fixes this structurally: **pull systems live in persistent
navigation, always one tap away, never interrupting.** Discoverability is solved by *presence*,
not by prompting.

This does not increase the push budget. It increases how much of the game a player finds.

## Nothing is a coinflip

> **No outcome resolves on a probability that ignores the state around it.**

The client-side half of [14 Part A](14-determinism-agency-and-the-shoot.md#part-a--the-no-coinflip-rule).
Randomness stays — a career is uncertain and that is the point. What goes away is randomness that
is *the same for everyone*, because a flat probability is the game refusing to have an opinion
about who you are.

This has two obligations on the client, independent of the engine work:

1. **A roll the player can't influence must not be presented as a decision.** If nothing about your
   career changes the odds, offering a choice about it is a lie.
2. **A binary outcome is a coinflip in disguise.** Where a rich state collapses to yes/no, the
   client composes the middle ground the engine can produce — a callback, a counter-offer, a
   conditional yes, a negotiated trim. See 14 A.3.

## Authority is real

> **A choice is only offered to the person who would actually make it.**

An actor does not order a film re-cut, set a release strategy, or decide marketing spend. They
*ask*, and someone with the authority decides.

The client distinguishes these in language and in structure: anything a player merely petitions for
is phrased as a request, resolves against a real influence check, and **reports what actually
happened separately from what was asked.** The full authority table is
[14 Part B.1](14-determinism-agency-and-the-shoot.md#b1--the-authority-model).

This is not pedantry about realism. "You asked; they said no" is a better game than "you set a
value," because it can be lost, and losing it means something about where you stand.

## Failure is content, not punishment

A career sim in which failing is only subtraction is a chore. Every failure path in the client
should leave the player with *something*: information, a relationship, a grudge, a story.

**Rule:** no failure screen may consist solely of "that didn't work." Each names what it cost,
and what — if anything — it left behind. The engine frequently already provides the second half
(a missed audition still built a relationship read; a declined role still resolves in the world);
the client's job is to say so.

## The seven-word test

Any option label a player reads under time pressure should convey its trade in about seven words.

- ✅ "Read it straight — your usual self, reputation and all."
- ❌ "Standard audition approach (baseline utility calculation)."

If a label needs a tooltip to be usable, the design is wrong, not the tooltip.

## Screen review checklist

Every screen added to the client is reviewed against this before it ships:

1. **One responsibility.** Can I say what this screen is for in one sentence?
2. **Agency four.** Does every control pass Foreseeability, Ability, Desirability, Connection?
3. **Read present.** Is there a basis for the decision on screen, or am I asking blind?
4. **Grades marked.** Is Known/Read/Unknown distinguishable?
5. **Attribution.** If this screen shows an outcome, does it name causes?
6. **Locked ≠ hidden.** Are unavailable options shown with their condition?
7. **Failure carries something.** If this can fail, does the failure state leave value?
8. **Seven words.** Does each label state its trade quickly?
9. **No coinflip.** Does every roll behind this screen read at least three real factors?
10. **Authority.** Is every "ask" phrased as an ask, and does it report what actually happened?
11. **Pure.** Does this screen take a view model and return DOM, without fetching?
12. **Deletable.** Does it live in exactly one feature folder?
