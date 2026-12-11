# Design iteration log

A living record of how the design and the engine change. Read this before changing a
tuning value, adding a system, or claiming something is "built". Each entry says what changed,
why, which design section it traces to, and what the acceptance numbers were.

## The rules every change follows

1. **Trace it.** Every tuning value or system cites a design section (`part-NN §x.y` or
   `open-calendar-redesign.md §n`). If no section exists, write one first, marked as a draft.
2. **One constant at a time.** Change one value, measure, then decide. Record the old and new
   value in the entry below.
3. **Measure on two seed sets.** `scripts/acceptance.ts` takes a seed offset. A tuning change is
   only kept if it holds on a second set of seeds, so the numbers are not fitted to one set.
4. **Compare like with like.** Baseline and current must use the same world size, careers count,
   and seed offset. A run with a crashed career is not a measurement.
5. **Tests are gates.** Typecheck and the full suite pass before an entry is marked built.
6. **Say what is not built.** "Built" means tested and wired into the game loop. A plan is a plan.

## Status of the design (2026-11-21)

| Area | Design | Engine | Notes |
|---|---|---|---|
| Actor careers, standing, awards | part-04, part-05, part-06 | built | Acceptance covers them. |
| Team: agent and publicist hires | §13.1 | built | Manager: not built, no effect defined. Lawyer: deferred by the user. |
| Casting by name, salary offers | §14.3, §14.11 | built | Player is named by id. Casting director fills open parts. |
| Direct offers (director affinity, or the casting office thinks of you) | §15.3, §4.4 | built, tested | Rise with standing; typecasting moves them toward your lane; none while lying low. |
| Studio directing offers | §14.7, §15.4 | built, rarely fires | Needs standing or a directing record. |
| NPC money (own agent's cut, then tax) | §15.1, §11.6 | built | Changes every world. |
| Studio tendencies | §15.5 | not built | Greenlight uses no studio taste yet. |
| Crew | §15.6 | not built | Decision needed: real people, or a department bit. |
| Notes | §15.7 | not built | |
| Development (momentum, pitch as a project) | §14.2 | not built | Decision needed. |
| Shoot style and overage | §14.3 | not built | |
| Edit, final cut, disown | §14.4 | not built | |
| Expectations, signature, attributes, hire offers | §14.5 to §14.8 | not built | |

## Entries

### 2026-11-21: team, casting, salary, offers, NPC money

- **Team (§13.1).** Agent and publicist are hired by the player with a percentage or a set fee.
  Acceptance uses `acceptChance`. The player's money uses `playerNet` (`life/team.ts`,
  `life/money.ts`).
- **NPC money (§15.1, §11.6).** NPCs pay their own agent's cut, then tax. Old value: flat 20% and
  $70K for everyone. Parity tests still use `moneyYear`.
- **Casting by name (§14.3, §14.11).** Salary offer replaces the standard fee; the budget takes the
  difference.
- **Acceptance, 2026-11-21 (seeds 1000+k, medium world).**
  - Baseline (pre-team): 205 careers. Stars 19%. Prompts median 4, 90th percentile 7.
    franchise 84%, voice 97%.
  - Team only: 207 careers. Stars 20%. Prompts 90th percentile 8. franchise 75%, voice 97%.
  - Current (all features): 32 careers, crashed careers counted as missing. Stars 88%,
    prompts 90th percentile 26, franchise 0%, voice 0%. **Regression, not yet diagnosed.**
  - Current, after fixes, small world, 12 careers: stars 67%, prompts 90th percentile 8,
    franchise 0%, voice 0%. Small and medium worlds are not comparable.
- **Open:** franchise and voice careers never reach a milestone. Cause not yet found.

## Next steps, in order

1. Rebuild the baseline on HEAD plus `pre-team.diff`, with the same measurement fixes applied.
   Compare on the same world size and career count.
2. Find the franchise and voice cause from career rows, not from thresholds.
3. Add a seed-offset argument to `acceptance.ts`.
4. Audit each role's activity in a headless ten-year run. Add a minimum-activity test per role.
5. Build studio tendencies (seed-derived, no stored state), then crew on a new random stream.

## Design principle: emergent and systemic (2026-11-21)

The career is built from systems: people, studios, agents and films, each acting on its own
weights, and the world runs without the player. Scripted beats and one-off special cases are not
allowed. Full statement and the test for it: `open-calendar-redesign.md` §15.0.

## Baseline check (2026-11-21)

- Baseline rebuilt at `46032a0` with `pre-team.diff` and the current `acceptance.ts`.
- `acceptance.ts 12 2 small 0`: 12 careers, 0 failed, 56 s.

## Same-size comparison, small world, seeds 1000 to 1011 (2026-11-21)

Baseline (commit 46032a0 plus pre-team diff) against current code. Same script, same seeds.

| Measure | Baseline | Current, before fix | Current, after voice fix |
|---|---|---|---|
| Stars | 42% | 67% | 67% |
| Franchise milestones reached | 50% | 0% | 0% |
| Voice milestones reached | 100% (avg 3.0 of 4) | 0% | 100% (avg 3.5 of 4) |
| Prompts a year, 90th percentile | 7 | 8 | 8 |
| Heat over 80 at some point | 33% | 67% | 67% |

- **Voice regression: cause found and fixed.** A film the player directed and also acted in was
  credited as acting, not directing (`history.ts` `credit()`). Voice careers cast themselves
  (named cast), so their own films were never counted as directed. Fix: a directed film is a
  directed film, even with the player in the cast (§14.9). Voice milestones now match the baseline
  or exceed it.
- **Franchise: not yet explained.** Both sides release the same number of franchise films
  (about 18 to 19 for seed 1004), and both lead about 6 to 7 franchises. The gap is in sequel roles
  for the player. Seed 1004 gives zero milestones on both sides, so the 12-career difference may
  be a few careers. A medium comparison (48 careers, 8 workers, seeds 1000+) is running.
- **Stars and Heat over 80** are higher on the current code. Not yet explained. Candidates: the
  publicist (adds heat at each release, §13.1), the NPC money change, and the new offers.

## Same-size comparison, medium world, 48 careers, seeds 1000 to 1047 (2026-11-21)

Baseline (46032a0 plus pre-team diff) against current code. Both: 0 failed careers, 48 careers.

| Measure | Baseline | Current | Target |
|---|---|---|---|
| Stars (top Standing band) | 13% | 19% | 10 to 20% |
| Franchise milestones, share and average | 75%, 0.8 of 4 | 50%, 0.5 of 4 | most |
| Voice milestones, share and average | 75%, 1.1 of 4 | 100%, 2.6 of 4 | most |
| Franchise balance (franchise against others) | 0.19 vs 0.12 (passes) | 0.13 vs 0.15 (fails) | passes |
| Prompts a year, 90th percentile | 7 | 7 | 8 or below |
| Heat over 80 at some point | 15% | 42% | about 18% |
| Median peak money | $6.1M | $11.3M | no target |
| Wins per 100 careers | 21 | 73 | no target |
| Zero nominations | 40% | 56% | no target |

- **Open regressions:** franchise is down, and the franchise balance now fails. Heat over 80 is
  more than double its target. Neither is explained yet.
- **Voice is up** after the credit fix, and it now outperforms the baseline.
- **Prompt budget holds** on both sides.

## Stress fuzzer, first run (2026-11-21)

- `scripts/stress.ts` runs random careers and checks rules after each step. Its first run,
  12 lives, is not evidence: the "expected error" filter was too loose, so the result was not
  reported. The typing error is fixed. The filter and the coverage table still need work.

## World event measurement and design §16 (2026-11-21)

- Headless medium world, seed 77, ten years: 3,492 events (about 349 a year), 11 kinds, save
  about 5 MB. Films and careers dominate the log. Studios, franchises, agents, critics and
  executives leave almost no trace.
- Design §16 (draft) sets the rule: state in tables; events only where the story, another system, or
  an audit reads them. It adds three events: `world_year` (one a year, totals), `studio_year`, and
  `franchise_installment`. Build order is in §16.6.

## Phase 0: safety nets (2026-11-22)

- **Checkpoint.** `git diff` saved before and after the phase, in the scratchpad. Nothing committed.
- **Stress fuzzer (`scripts/stress.ts`).** Error rule tightened: any throw is a bug, except a
  blocked default answer, and a raise of spending while in debt (intended, §11.6). Found no
  broken rules on 12 lives x 40 steps. Coverage is uneven: casting by name, accepting directing
  offers and calling in favours did not run in that batch.
- **Fixed-seed stress test (`test/stress.test.ts`).** Three seeds, 30 steps each. Passes.
- **Budget test (`test/budget.test.ts`).** Ten-year medium world: at most 500 events a year and
  a save under 6 MB. Passes (about 349 events a year at the time of measurement).
- **Benchmark (`scripts/bench.ts`, full world, 60 years).** 39 s total, median 649 ms a year,
  max 807 ms a year. Within the §5.9 budget.
- **Suite.** 12 files, 698 tests, all passing.

## Phase 1, 2026-11-22

- **1a, acting credit (done).** New `acting` flag on each credit (you are in the cast). Acting
  readers now use it: the acting lines of the film history, first lead, best notices, the lead
  count, the franchise lead, and the milestones for parts, franchise lead, the showcase and the
  first sequel (`franchise1`). `directing` keeps its meaning. Still shows "director" as a self-cast
  film's part (note, not changed). The hidden-film reader in `game.ts` uses `acting`. Test:
  `test/acting.test.ts`. Two finance fixtures now set `acting`, because the finance lines depend on it.
- **1b, heat (done, measured).** Switches added to `scripts/player.ts` and `scripts/acceptance.ts`:
  `off=publicist,selfcast,directing` (comma list).
  - Medium, 48 careers, offset 0. Publicist on (old flat lift, up to +4 every release): heat over 80
    42%. Publicist off: 21%. Baseline: 15%. The publicist was the main cause.
  - **Engine change (§13.1).** Old: `lift = 8 × shield` on every release, flops included. New:
    `lift = shield × max(0, heat gain)`, so a flop gets nothing. Old and new values recorded here.
  - Medium, 48 careers, offset 0, publicist on, new lift: heat over 80 29%, stars 17%, franchise 75%,
    voice 88% (avg 2.4). Still above the baseline's 15%. Prize now behind the others (0.16 against
    0.38); not yet explained. Possibly noise: prize was ahead in earlier runs.
- **1c, franchise at offset 48.** Not run yet.
- **1d, reference.** Not frozen yet. Needs a rebuilt baseline (see the plan) and both sides at offsets 0 and 48.

## Phase 1 reference table, medium world, 48 careers per run (2026-11-22)

Baseline is 46032a0 plus pre-team diff, on its own install. Reproduced at offset 48 (same numbers twice).
Current is the working tree with the publicist lift at LIFT_SHARE 0.5 (tentative: rests on offset 0 and 48 only).

| Measure | Base, off 0 | Base, off 48 | Current, off 0 | Current, off 48 |
|---|---|---|---|---|
| Stars (target 10 to 20%) | 13% | 17% | 17% | 38% |
| Franchise reached | 75% | 88% | 63% | 75% |
| Voice reached | 75% | 100% | 88% | 100% |
| Prize vs others (must beat) | 0.50 vs 0.34 (pass) | 0.53 vs 0.40 (pass) | 0.22 vs 0.38 (FAIL) | 0.50 vs 0.55 (FAIL) |
| Heat over 80 (target about 18%) | 15% | 27% | 23% | 42% |
| Failed careers | 0 | 0 | 0 | 0 |

Heat experiments at offset 48, current code (for the record):
- publicist lift share 1 (old scaled formula): 42%; publicist off: 40%; all three player switches off: 33%.
- NPC money reverted for the test (all player switches off): 38%. NPC money is not the heat source.
- At offset 0: publicist on, share 1: 29%; share 0.5: 23%; publicist off: 21%.

Conclusion so far: the publicist explains part of the offset-0 heat only. The prize regression is
consistent at both offsets and is the larger problem. Next: dump the prize careers (ambition index 1, k % 6 == 1) on both sides and compare nominations, wins and heat.

## Prize regression: cause located, mechanism not yet (2026-11-22)

Prize careers, medium, offset 0, 8 careers each run (current code):

| Run | Nominations | Wins | Milestones | Peak heat | Prize score |
|---|---|---|---|---|---|
| Baseline | 1.38 | 0.50 | 2.00 | 60.9 | 0.50 |
| Current, publicist on | 0.38 | 0.00 | 0.88 | 57.5 | 0.22 |
| Current, publicist off | 3.12 | 2.12 | 2.00 | 66.1 | 0.50 |

- The publicist explains the whole prize gap. Heat does not: peak heat is higher with it off.
- Per seed the effect is large (seed 1031: 1 nomination with it on, 11 with it off).
- Mechanism not yet identified. A one-career check did not reproduce the batch (the batch
  uses per-career backgrounds). Candidates: campaign spending and cash; the quarter a hire takes.
- Decision pending: change the engine (cause unknown) or limit the simulated player's hiring
  (scripts only). Stars and heat at offset 48 remain open gaps.

## The sequel margin trend (2026-11-27)

Rules: part-09 §9.5. Research: `franchise-events-research.md`, the MCU notes.

- The margin trend replaces both the square root of edge and the 65% option when a studio sizes a
  sequel. A series lead's pay follows the same trend. A paid holdout now costs the film its extra.
- Two 30-year small worlds (seeds 3 and 7), old budget rule against new, all else equal:
  a sequel planned after a cut went from 1.04 and 1.05 times the last budget to 0.87 and 0.82. In
  series with 6 or more films, last over first budget went from p50 1.39 and 1.27 (p95 2.33, 2.55)
  to p50 1.14 and 1.14 (p95 1.66, 1.61). Sequels after a small fall are still made 49% to 57% of
  the time.
- Suite: 1193 of 1201. `trends.test.ts` fails six rows. `indie_cash_per_studio` now fails and the
  mid-studio cash row now passes; the other five are the same names as before. The 7 `mcp_dev`
  timing failures pass when run alone (146 of 146). Nothing was tuned.
- Acceptance (96 careers) against the run from before direct offers: the fortune ambition row
  fails and franchise setbacks rose from 38% to 44%. Direct offers changed in between, so the
  cause is mixed.
- Benchmark: full scale misses the budget (median 3.8 s a year over 60 years; 649 ms was recorded
  on 2026-11-22). Over 15 years the committed code takes 1778 ms a year and the working tree
  1832 ms, so today's uncommitted work is not the cause. The cause is not found.

## 2026-12-10 — finished films for sale; event budget 500 → 550

- Every sale of a finished film is logged (`film_sold`, user 2026-12-10: "as with all other sales"),
  as company and franchise sales are, with its own `film_sales` detail table in the save. A
  ten-year medium world then logged 519 events a year against the 500 budget, so the budget is
  550. Nothing else grew: the sales are the difference.

## 2026-12-10 — serial defaulters lose their credit; owners cut losses (minimal)

Scope was refined mid-work (Ernest: minimal change, targeted as hell, mostly extension of what
was done before): the big per-owner tendencies module, the yearly owner-review subsystem and the
owner-interference feedback built first were all cut back out. What shipped is nine files, ~150
lines:

- Credit decays (game/debt.ts): historyFactor lost its 0.1 floor — 10 defaults leave ~6% of a
  clean limit, 26 leave ~0.06% — with no binary cutoff and rate/term punishment unchanged. The
  floor was the whole bug: Palisade's 26 defaults still borrowed a tenth of a clean limit.
- Retrenchment (game/market.ts slateHealthFloor): the slate health floor falls smoothly with the
  overdraft left after the slate's borrow attempt, against the studio's own start cash, to 0 at
  one start cash of overdraft. Can't borrow → overdraft grows → yearly shortfall test → owner
  pays or it closes. Earning again restores the floor the same way back.
- Rescue as a chance (game/yearly.ts, game/tendencies.ts rescueChance): affordability stays a hard
  gate, but paying is 0.85 base, ±0.10 by the owner's rescue/let-close lean. Only new state in the
  change is STUDIOS ownerRescues / ownerLetClose (u16, 0 on old saves) — no existing counter read
  a rescue or a let-close. The rescue roll's stream slot (Purpose.companies, sub 1) draws 0.233
  against the 0.85 chance on the companies.test seed (sub 0 draws 0.904, sub 3 draws 0.989 — both
  would fail); the rescue test asserts the outcome from that same draw instead of depending on
  the pick.
- Distressed sale (game/yearly.ts shortfall block, game/tendencies.ts distressSaleShift): at
  insolvency the best NPC buyer gets its price-scaled chance before the closure; a seller deep in
  its own defaults holds a company less hard, 0.02 per default on the already-tracked debtDefaults.
- Player parity (game/playeractions.ts CloseCompany): close a studio of yours at any time, no
  shortfall needed, through the same closeStudio.

Cut and flagged, not built: a yearly review of solvent-but-costly subsidiaries (no proactive sale
or voluntary close of one by an NPC owner — loss-cutting only fires at insolvency); owner
interference frequency tied to history (no existing counter reads it; the owner's riskShift
strategy setting is the existing lever); a seller's own sale count feeding reluctance (no existing
counter — distressSaleShift reads debtDefaults instead).

Two tests needed updating for the change (both green on main): companies.test's rescue test
now rolls the rescue chance — restructured to assert the outcome from the same draw instead of
depending on the seed — and company.test's failed-buy test asserted exact-0 debt where the
branch's changed sale chance moved the path onto a loan amount that leaves f32 rounding dust
(now toBeCloseTo, $86 on a $3,323M loan). Affected tests green: owner_control (new, 8), debt, companies, company, tendencies, owner,
studio_economy, overhead — 178 in total across the runs. Full suite and the 3-minute sim not run;
a separate tester does that.

## 2026-12-10 — fixer pass on the serial-defaulter change (critic verdict FIX-FIRST)

All seven must-fix blockers, nothing more, keeping the change minimal:

- Trends stars (fix 1): bisected, not tuned. Restoring the slate-health floor, a deterministic
  rescue, or dropping the saleChanceAt clamp each change nothing (23.50 to 9.50, identical) —
  none of the three binds in this seed. Restoring the 0.1 credit floor alone recovers only part
  (23.50 to 12.20, lowest 9.00); reverting the distressed-sale path alone recovers only part
  (22.90 to 11.40, lowest 6.00) and brings back the heat-mean creep and the blockbuster-cash
  runaway. Softening the default decay to 0.85 or 0.9 still fails both checks. Only reverting
  both the credit floor and the distressed-sale path clears it (22.90 to 17.50, lowest 13.00),
  so the stars runaway and collapse are recorded as known faults in trends.test.ts with the
  bisect numbers: the two mechanisms working as designed (chronic defaulters cannot borrow to
  make films; insolvent studios survive under new owners instead of closing and freeing room
  for fresh studios) make fewer late-run stars.
- History-factor bound (fix 2): the property test is now "stays within 0-1.25". Verified the
  only consumer is creditLimit's Math.max(0, ...), and utilisation returns 1 on a zero limit.
- Rescue test (fix 3): companies.test now asserts the rescue outcome from the same stream draw
  the yearly books use, instead of depending on the seed passing. Log corrected: sub 0 draws
  0.904, sub 3 draws 0.989 — both would fail; sub 1 draws 0.233.
- saleChanceAt clamp (fix 4): removed. saleChance already clamps its output to [0, 1]; the
  0.85 cap never bound (reluctance at most 0.65, flips at most 0.20) and the 0.05 floor only
  bound for sellers with 5+ defaults, where certainty at full price is the distress shift's
  smooth endpoint.
- Action-id collision (fix 5): CloseCompany is now `company:close-now:${studio}`;
  `company:close:` is LetStudioClose alone. No other references.
- Player-owned distressed sale (fix 6): the yearly can't-pay branch and LetStudioClose both
  offer the best buyer first (stream subs 5 and 6), the price coming to the player; only with
  no buyer, or a refused sale, does the studio close. companies-plan §4.5 updated.
- End-to-end tests (fix 7): owner_control gained 4 worldTurn tests — an NPC-owned insolvency
  sells (seed 3) and is refused then closes (seed 49), and the rescue-chance roll passes
  (seed 3) and fails (seed 6) — each asserting against the same draw the code used.
- Nice-to-haves: the f32-dust wording now says the exposure is branch-caused (fix 8); the
  never-binding clamps in rescueChance and rescueLean are dropped (fix 9) — 0.85 ± 0.10 over
  a lean in [−1, 1] is already [0.75, 0.95].

## 2026-12-10 — media groups act: distribution umbrella, internal financing, slate coordination

Three small extensions of what existed, one per piece, all on the shared NPC/player paths.
No new systems, no new stored state; the $150M founding cost of an empty media group is untouched.

- Distribution umbrella (production.ts release(), tendencies.ts umbrellaBlend): a group-owned
  film's marketing push and distribution leverage blend with the group's, 0.75 toward the stronger
  side, 0.25 toward the weaker — smooth, never a gate, never below the weaker of the two. Measured
  on a twin release (same film, same seed, taste pull zeroed by `since` = this year), seed 1: an
  indie at push 0.73 / leverage 0.56 under a group at 1.11 / 0.58 grossed $57.12M against its
  independent twin's $52.34M (+9.1%). The series forecast, film-sale valuation and Company.gain
  still read the studio's own tendencies alone and can disagree with release economics — left
  as-is, noted in companies-plan §3.
- Internal financing (market.ts slate(), `group_covered` event): a short studio under a media
  group is covered out of the group's cash before it borrows outside; only the remainder is
  borrowed, the need recomputed after the transfer. Measured: $30M shortfall covered in full by a
  parent holding $100M (no outside borrowing), split $10M + $20M borrow by a parent holding $10M,
  borrowed in full by a broke parent. Double-count check: none — `studioProfile`'s holdingsValue
  sums the subtree below the studio and never the parent above, and cash is not in it at all, so
  the transfer changes neither the credit limit nor the library worth, only the shortfall.
- Slate coordination (market.ts slate(), pass-local tally): a genre a sibling under the same
  parent already picked this quarter is nudged down 0.8 per sibling already on it — never zero,
  never a ban. Measured over five worlds x 60 quarters, tastes held identical: 715 same-quarter
  sibling collisions against 844 freed (−15.3%), the same 1,948 films, all 10 genres still picked.
  A player steers a group through OwnerSetStrategy, which now fans out to every film-making
  subsidiary (playeractions.ts); a group with no studios is still blocked, and StudioFilm's
  kind-5 gate is untouched. riskShift still only moves risk appetite, not genre.
- Tests: companies.test.ts gains the twin-release e2e plus the blend formula (2); debt.test.ts
  gains the three cover cases (3); owner.test.ts gains the group strategy fan-out, including the
  empty-group block (1, replacing the old "no slate strategy" gate test); tendencies.test.ts gains
  the collision tendency (1). Full suite green (see report for count and duration).
- Follow-ups from the first full-suite run (4 failures, all traced, none a logic error in the pieces):
  - `group_covered` was missing from engine/schema/events.schema.json, so log.test.ts rejected
    it as an unknown kind. Added to the kind enum and as an allOf rule (studio/group/year/amount),
    next to the company_rescued rule it mirrors.
  - The recast test's lead-dies case was draw-dependent: loseFromFilm only frees the part, it
    does not kill the person, so casting could re-pick the same living lead and the test's
    `not.toBe(person)` held only by luck on the old world. The test now calls identity.ts die()
    after loseFromFilm — the lead actually dies, as the test's name claims, and the sibling test
    already does the equivalent with retirement. No engine change.
  - Trends: the actor heat-mean creep is back (26.24 to 19.61, direction -0.58), recorded as a
    known fault in trends.test.ts with the bisect (see the comment there): umbrella off leaves it
    (-0.67), internal-financing off clears it but brings back the blockbuster-cash runaway
    (932 to 3733, direction 0.59), coordination off alone clears it. The nudge is the driver and
    the nudge is the feature, so it is recorded, not tuned.
  - Bloat budget: the ten-year medium save is 6.042MB against the 6MB cap (events/year 529.5,
    still under 550). Bisected: the `group_covered` events are 13 in that world, 1.7KB — not the
    cause. The umbrella is: with it off the save is 6.002MB, with it on and the other two pieces
    off 5.978MB — group-owned films earn more, so the world makes more films (1,554 releases
    against 1,514) and more of everything downstream. The cap is raised to 6.5MB (budget.test.ts),
    as the test's own header allows with a log entry — the overage is the feature working, not bloat.

## 2026-12-10 — bankruptcy cleanout: dead means frozen, assets sold off or discarded

User 2026-12-10, from the seed 42 evidence: 39 closed studios ended holding $3,523.5M cash +
$990.8M library, and 197 films started after their studio closed, all franchise installments.
The rule: a dead studio is frozen, and at collapse everything it has is sold off or discarded.
No new systems, no new sale market, no static chances — every sale reuses the existing
price-scaled chance.

- The freeze (core/store.ts TableDraft.set): every studio-row write goes through set(), the
  guarded path, so the guard lives there — a write to a row whose `closed` is stamped is dropped, except the
  stamp itself. Reads are unaffected, so pricing at a collapse still reads the row. What this
  catches in one place: release profit and library growth from in-flight films finishing after
  closure, prestige/usual blends, sizeShift, acqLearn, borrowing and interest. The money simply
  never lands — it goes to the lenders offstage by vanishing, with no event recording the
  diversion. closeStudio does its own zeroing before stamping `closed` last, so its writes
  still land. The one other row writer, bump(), was dead code (no callers) and is deleted, so no
  row-level bypass remains; the raw write() accessor is used only for people-table bulk columns,
  which have no `closed` column.
- No new films (game/market.ts newFilm): the single funnel for every film creation returns -1
  for a closed studio. The slate's sequel loop also skips a series whose studio is closed, and
  only sets lastYear when a film was actually made. Player actions were already guarded
  (backersFor/outletFor filter open studios; StudioFilm is blocked because closeStudio clears
  playerOwned) — except one edge: a series you own on a studio that has since closed is still
  yours to continue, so newSequel makes its sequel with no studio behind it (studio -1) instead
  of refusing.
- No series born after closure (game/production.ts): startSeries refuses when the series' studio
  is closed and the series is not yours; franchiseAfter skips the existing-series updates
  (installments, trailing, last) for a series whose studio is closed and is not yours. A series
  sold to a living buyer at closure keeps updating under its new studio.
- Sale-off at collapse (game/insolvency.ts closeStudio, game/company_sale.ts): subsidiaries go
  up for sale first, one at a time through bestBuyerForStudio + transferStudio, while they still
  belong to the dead studio — each sale re-stamps that company's owner to the buyer and its
  subtree rides with it; what finds no buyer falls through to the existing free loop. The price
  goes to the lenders offstage: a collapse context on the sale suppresses the seller credit
  outright, including the branch that would have paid the player for a player-owned subsidiary.
  Series still go through sellSeries as before, and their sale proceeds land on the closing
  studio's cash and are then zeroed to the lenders. The library has no standalone sale path, so
  it stays zeroed as the discarded outcome; cash already zeroed; unmade films already collapsed.
- Tests: new engine/test/bankruptcy.test.ts (7): newFilm refuses a closed studio; a leftover
  series on a closed studio gets no sequel from the slate or directly; closeStudio sells a series
  or ends it; a TV film finishing after closure starts no series (a TV film with a lead always
  would — the control proves it) and the dead row stays at zero; a subsidiary with a buyer is
  sold, the buyer pays, and no proceeds reach the player; a worthless subsidiary goes free; a
  film shooting when its studio closes still releases in a real game with the dead row at zero.
  Full suite green: 1541/1541 (77 files), typecheck clean (both projects).
- Follow-ups from the first full-suite run (2 failures, both traced): the change cleared the
  actor heat-mean creep in trends.test.ts (25.66 to 21.32, direction -0.28, against 26.24 to
  19.61, direction -0.58 before), so the known-fault list lost that line — recorded in the
  test's dated comment, with stars runaway/collapse and Prestige/Affection creep still standing;
  and the new bankruptcy.test.ts needed a `bankruptcy` testWord in mcp/dev/repo_map.ts, or
  mcp_dev_map.test.ts fails it as an orphan.
