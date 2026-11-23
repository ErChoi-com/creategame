# Build plan, November 2026

How to build the design in `open-calendar-redesign.md` §14 to §16. The design says *what*. This says
*how*, in what order, and how each step is checked. Results go to `iteration-log.md`.

Decisions already made (do not reopen): development and greenlight are in; cast by name with salary;
the casting director; studio tendencies and notes; crew as real people added after the existing
people; simple NPC events; emergent and systemic design; the bloat budget. Still deferred: the
manager's effect and the lawyer.

## Rules for every step

- **Gate:** typecheck, the step's own test file, the 12-career small batch (about a minute), and at a
  phase end the full suite, the medium run at offsets 0 and 48, the benchmark and the budget test.
- **Save:** a checkpoint diff at every phase boundary, in the scratchpad.
- **Edit and Write only** for code. No Python heredocs from bash.
- **New random draws** use a new `Purpose` number. The next free number is 20.
- **New state** is a table column or a player field. An old save must still load. Test it against
  `g2-before-team-edit.json`.
- **New events** need a schema entry and story text. Actions that sit in an inbox go in `REVIVE`.
- **Prompts:** write the prompt cost of each step before building it, and keep a running total. The
  90th percentile must stay at 8 or below.
- **Tuning:** one constant at a time, cited to a design section, with the old and new value recorded.

## Phase 1: fix what this session broke

Smallest working version: a reference that every later phase is measured against.

- [ ] **1a. Acting credit.** Add `acting` to `CreditFact` (true when the player is in the cast).
  Keep `directing` as it is. Go through every `!c.directing` in `history.ts` and `milestones.ts`,
  including `ledInstallments`, and decide for each one: "acted in" switches to `c.acting`; "not my
  own film" stays. Test: a film you direct and star in counts for voice and for leads and franchise.
- [ ] **1b. Heat, publicist test.** Add an environment toggle in `scripts/player.ts` that turns the
  publicist hire off. Run the 12-career batch with it on and off. Change the engine only if the toggle
  shows the publicist is the cause. If so, limit the lift per year, not per release (§13.1), and
  record the old and new values.
- [ ] **1c. Franchise.** Run at offset 48. Only look for a cause if the gap is still there.
- [ ] **1d. Reference.** Run the medium world at offsets 0 and 48, 48 careers each. Freeze both tables in
  the log as the reference for Phases 2 to 6.

Gate: 1a test passes; 1d tables recorded.

## Phase 2: audit events (design §16)

Smallest working version: three summary events that make every later phase measurable.

- [ ] **2a. `world_year`:** one a year, totals only (people alive, deaths, retirements, films released,
  studio cash total, installments, total gross). Test: one per year.
- [ ] **2b. `studio_year`:** one per studio a year (cash delta, films released, profit). Test: cash
  changes are explained by the year's releases.
- [ ] **2c. `franchise_installment`:** when a sequel releases. Test: sequel roles can be found from it.

Gate: budget test still passes; events a year stay under 500; bench within budget.

## Phase 3: studio tendencies

Smallest working version: taste and risk, read from the seed. Nothing stored.

- [ ] **3a.** `studio/tendencies.ts`: genre taste, risk appetite, star reliance, note frequency, from
  `hashKey(seed, studio)` and the studio kind. Passes the layering test.
- [ ] **3b.** Tests: the same seed gives the same tendencies; studios differ.
- [ ] **3c.** Switching `slate()` to use them changes every world. Gate it: medium at offsets 0 and 48
  against the Phase 1 reference, within agreed ranges.

## Phase 4: development and greenlight

Smallest working version: one development stage, shared by the player's pitches and NPC pitches, with
the film count held fixed.

- [ ] **4a. Stage.** Add `STAGE.development`. Before adding it, grep every `stage` comparison with `<`
  or `>`, and check the order. Saves and release keep working unchanged.
- [ ] **4b. Momentum and greenlight** (§14.2): odds from package, difficulty and momentum; momentum
  decays; a project dies below a threshold.
- [ ] **4c. NPC pitches.** NPC directors pitch into development. They take the places of slate films;
  the number of films does not grow. Gate: films released a year within ±5% of the Phase 1 reference.
- [ ] **4d. Player.** The pitch becomes a project, with a greenlight sitting as the one prompt.
- [ ] **4e. Acceptance.** Update `scripts/player.ts` for development. Prompts stay at a 90th percentile of
  8 or below.

## Phase 5: entity-to-entity interactions

Smallest working version: four interactions that change state another system reads.

- [ ] **5a. Directors avoid clashes.** A director leaves out actors they have clashed with.
- [ ] **5b. Favours.** An owed favour puts that person on the director's candidate list; it is used up.
- [ ] **5c. Poaching.** A large agency approaches a rival agency's rising client; the client decides with
  `signUtility`.
- [ ] **5d. Notes.** A studio gives a director a note in development; the response moves momentum and the
  director's standing with that studio. One prompted note per film per phase at most.
- [ ] **5e. Star attachment.** A producer or director attaches a star to a project; the actor decides
  with `roleAppeal`.

Gate: no new events beyond the budget; events logged only near the player.

## Phase 6: crew, shoot style, edit and expectations

- [ ] **6a. Crew.** Real people added after the existing people, on a new `Purpose`. Crew are a
  department on cast rows, reusing `castFilm`, `NameCast` and the casting director.
- [ ] **6b. Shoot style and overage** (§14.3).
- [ ] **6c. Edit and final cut** (§14.4).
- [ ] **6d. Expectations, signature and attributes** (§14.5 to §14.8).

Gate: full suite; medium at offsets 0 and 48; benchmark; budget test.

## Proposed: studio view of the actor

Not yet scheduled. Studios should judge the actor, not only the film.

- **Profitability carries forward.** A studio that lost money on a film should trust the actor less
  for its next offer. The effect fades over a few years.
- **Role size changes the signal.** A lead in a loss-making film hurts the actor more than a small
  part in the same film. A small part in a hit helps less than a lead in a hit.
- **Open question.** Whether the studio or the actor's agent carries the memory. Decide before
  building.
- **Check first.** Confirm whether the engine already tracks studio opinion. The current game does
  not show a studio score on the actor.

## Known open problems

- Stars and heat over 80 are higher than the baseline. Not explained until Phase 1 is measured.
- Studio directing offers rarely fire without a visible name. Revisit after Phase 4.
- The direct-offer path (affinity 70 and up) has no test yet. Add one in Phase 5.

## Not in this plan

- Manager effect. Lawyer. Both deferred.
- Fixed-fee scoring for the agent (a fixed fee scores lower than a percentage). Revisit after Phase 3.
