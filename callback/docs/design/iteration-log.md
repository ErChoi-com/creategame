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
