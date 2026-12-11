# Studio economy plan

Status: **proposal, not built** (2026-11-25). Extends part-08. Asked for by the user: studios should
live under economics, like real companies.

## 1. What happens today (TypeScript engine)

- 100 studios in five kinds (`studio/studios.ts`). The number never changes. None open or close.
- A released film adds its profit to its studio's cash (`game/production.ts`):
  `rights share × gross − marketing − budget − backend pay`.
- Each year `worldTurn` (`game/yearly.ts`) sets cash to `0.9 × cash + 30`. With no films, every
  studio drifts to $300M.
- A studio with more cash greenlights more films (`slate`: health from 0.3 to 1.4). Below zero it
  still makes films.
- There is no overhead, no income from old films, and no debt.
- The yearly trade report uses a second profit formula, `0.62 × gross − budget`, which leaves out
  marketing. It does not match what the studio's cash did.
- Each studio's taste and risk are fixed by seed and kind (`studio/tendencies.ts`).

## 2. Measured

Two full-size worlds, seeds 3 and 11, up to 60 years: studio results by kind.

| Kind | Films losing money | Profit per film, $M | Profit per studio per year, $M |
|---|---|---|---|
| Indie | 59–62% | −1.3 to +0.6 | −5 to +3 |
| Mid-major | 60–62% | −0.8 to +1.4 | −5 to +10 |
| Prestige | 61–64% | −0.8 to +0.3 | −4 to +2 |
| Blockbuster | 70–72% | −13.0 to −9.5 | −90 to −72 |
| Streamer | 75% | −5.1 to −4.9 | −43 to −42 |

One world, seed 3, 40 years: results by budget, against part-08 §8.2's table.

| Tier | Median ROI (target) | Profitable (target) | ROI above 2 (target) |
|---|---|---|---|
| Micro, under $7M | 0.97 (1.24) | 44% (80%, about 56% after the distribution gate) | 2.3% (7.6%) |
| Low, $7–19M | 0.92 (1.03) | 37% (55%) | 1.9% (5.3%) |
| Mid, $19–42M | 0.91 (0.99) | 37% (48%) | 2.6% (5.4%) |
| Upper, $42–100M | 0.87 (0.95) | 30% (42%) | 2.0% (6.2%) |
| Tentpole, $100M+ | 0.87 (0.95) | 31% (44%) | 2.9% (12.9%) |

So the yearly `+30` hides an industry that mostly loses money. §8.2 says that without a fat tail of
big hits every studio went bankrupt, and the tail here is far thinner than its table. **If studios
could fail today, many would.** Film money comes first.

Not yet known: why the returns differ. One lead: §8.2 spends more on marketing as budgets rise
(0.35 to 0.80 of budget), but the engine's marketing stays flat, about 0.40 to 0.46 of budget in
every tier. Raising it also raises cost, so on its own it is not a fix. Also check that the engine and §8.2 define ROI the same way.

## 3. The model

A studio is a company with money coming in, money going out, and an end if it runs out.

**Money in**
- Rentals from its releases (today's rights share of gross).
- Library income: each released film keeps earning for years, less each year. This rewards a studio
  with a long list of films, as in life.
- Streamers: subscription income. Their films do not live on ticket sales.
- Selling series rights (the existing `transferFranchise`).

**Money out**
- Budgets, marketing and backend pay (as today).
- Overhead each year, set by the kind of studio and the size of its slate.
- Interest on debt, if it spends more than it has. Borrowing is limited by what its library is worth.

**Decisions each year**
- How many films, and at what budgets, from its cash, debt and recent results. A studio in trouble
  makes fewer and safer films. A rich one takes bigger bets.
- Which genres: today's genre heat and the studio's taste. Taste moves slowly toward what has paid.

**Trouble, in order**
1. Cuts its slate. A studio short of cash borrows to make its films, up to its history-based credit
   limit — and a serial defaulter's limit shrinks toward zero as defaults accumulate (game/debt.ts
   historyFactor has no floor), so a broke studio that cannot borrow sees its greenlight count fall
   with its cash, debt use and financing cost (game/market.ts greenlightExpected) instead of greenlighting
   30% for ever: can't borrow → overdraft grows → the yearly shortfall test → the owner pays or it
   closes. A studio that earns again recovers the same way back.
2. Sells series. Its library has no standalone sale path: at closure it is discarded (zeroed to
   the lenders), not sold (companies-plan §4.5).
3. Is bought by a richer studio, which takes its films, series and library. At insolvency the best
   NPC buyer gets a distressed-sale chance before the closure (companies-plan §4.2, in the yearly
   shortfall block), and a seller deep in its own defaults holds the company less hard
   (game/tendencies.ts distressSaleShift).
4. With no buyer, closes. Unmade films fall through the existing `collapsed` path, with refunds.
   Its subsidiaries go up for sale first through the one company-sale path and what finds no buyer
   goes free, the price to the lenders offstage; and once closed the row is frozen — no new films,
   no series, no borrowing, nothing writes to it (companies-plan §4.5) — while films already
   shooting still finish and come out.

**New studios** start when the industry has had profitable years. A well-regarded producer can
found one. Their ids are added at the end and never reused.

## 4. Phases

Each phase ships on its own with tests, then a long-run check: `scripts/diag.ts` (gains a studio
report) and `scripts/acceptance.ts`. Numbers come from the model; nothing is nudged to hit a target.

0. **Film money back to §8.2.** Find which input or curve differs: script, demand and star power by
   budget (§8.2's correlations), marketing, rights share, the hit tail, the micro distribution gate.
   This moves every film's gross, so actor pay, Heat and star counts move too.
1. **Real books.** Remove `0.9 × cash + 30`. Add library income, streamer income and overhead as
   visible lines. One profit formula for cash and the trade report. Debt and interest.
2. **Trouble and endings.** Planned in detail, with media groups, in `companies-plan.md`. Slate cuts, asset sales, buyouts, closures. A new studio column where 0
   means open, so old saves load. Every loop over studios skips closed ones.
3. **New studios.** The studio name list must first grow past the largest id a long career reaches
   (150 distinct names today).
4. **Visible.** Trade headlines for results, buyouts, closures and launches. A studio view for the
   player and over MCP: books, slate, taste, and its trust in you.

## 5. How we know it works

A whole-game harness records every year of a game (`engine/src/game/trends.ts`). One test plays a
small world from start to finish (`test/trends.test.ts`). `scripts/trends.ts` plays many worlds and
prints them as text graphs, for whoever checks a change:

```
npx vite-node scripts/trends.ts 6 6 medium trend-report
```

It checks shapes, never target numbers. The first two years are left out.
- **No runaway:** the last decade's mean is 0.67 to 1.5 times the first decade's (films, actors,
  directors, writers, living series, stars).
- **No collapse:** no year falls under half the first decade's mean.
- **No runaway money:** no kind of studio's average cash climbs steadily to 1.5 times its start. Falling
  is allowed: studios may fail.
- **No concentration:** the top five studios' share of ticket sales, and the spread of sales across
  studios (HHI), do not climb steadily to 1.5 times their start.
- **No fixed order:** the top five studios change over the years.
- **Flat cost** (report only): a late year takes at most 1.5 times as long as an early one.
- **Each line** also shows its direction and how much of its movement falls in its busiest 5 years.
- **Waxing and waning:** for each kind of thing, the share that both rose and fell.

- **No creep:** an average 0 to 100 score (people's, films', genre demand) does not drift steadily one
  way by more than 5 points. Swings, however wide, pass: only one-way drift is judged, and only for
  averages, since a few extreme people or films are wanted. The median budget of original films must
  not climb steadily by a fifth or more.

Fixed 2026-11-25:
- Prestige and Affection were measured from review scores this world never reaches, so ordinary work
  drained both (part-04 §4.3 now measures them from the world's own films).
- Genre demand only climbed (about 53 to 62): a genre's year was scored against break-even, and the
  market earns a little more. Genres now compete (part-09 §9.3). In six medium worlds average demand
  holds at 50 and the gap between hot and cold genres is as wide as before.

Known faults, 2026-11-25, six medium worlds, first decade to last:
- **Series** counted as alive grow about sixfold (150 to 905; about 260 still make films). A series
  ends only after poor audiences at its third film or later. After six years with no film it gets no
  sequel but still counts as alive, and each year every studio looks at bidding on it. A late year
  takes about 1.4 times as long as an early one, probably for that reason.
- **Studio money:** blockbuster studios go from about $2,700M to $9,400M each and streamers from
  $1,500M to $2,900M. Nothing costs a studio money but its films. Phase 1 (real books) is the brake.
- **More work:** sequels go from 13% of releases to 24%. Average Heat rises from 27 to 31, inside the
  creep limit. About a tenth of actors can still reach 100 in some worlds. No Heat rule changed;
  measure again after series endings and phase 1.
- **Affection** falls from about 12 to 3. Accepted (2026-11-25): actors who debut during the game
  hold level at about 3. The fall is the starting cast retiring, which was given more than the rules
  produce.
- A star's pull on ticket sales costs the studio nothing extra: pay sits inside a budget set before
  casting.
- Producers, executives and critics never rise or fall. **Goal (user, 2026-11-25): every kind of
  thing in the world can wax and wane.**

Later phases are also measured over full-size worlds:
- Returns by tier are near §8.2.
- Some studios fail and some start in every long run, but the industry neither empties nor swells.
- No kind of studio always wins or always dies.
- The size of the biggest studios changes over the decades.
- Cost per simulated year stays about the same.

## 6. Decisions

Approved by the user, 2026-11-25:

- Phase 0 may change career balance.
- When a studio is bought, the buyer keeps its own view of you. The old studio's view, director
  jail included, merges into it at half strength.
- `engine-restructure`: bring its features into `main` one at a time. Its new code layout does not
  come over. The commits that touch reception and the studio files come before phase 0.
- The world should be emergent. Closures, buyouts and new studios come from each studio's books and
  the state of the industry, never from a fixed yearly chance.

Chosen during the build:

- Old saves: a save with no studio books gets each studio's cash reset to its kind's starting cash.
- Python parity: decided once phase 0 shows where the difference is.

Build rules: library income is one decaying value per studio, never a yearly pass over every film.
A bought studio gets an owner pointer; old films keep the studio that made them.

## Progress

- Phase 0, film money: done 2026-11-25.
- Whole-game trend harness: done 2026-11-25 (§5).
- Phase 1, real books: built 2026-12-03 with mogul-features step 4. `0.9 × cash + 30` is gone. Each studio has a
  library (one value, `STUDIOS.library`, filled by each release and decaying yearly), overhead (a share of the year's
  making costs, by kind), interest on borrowed money, and a payout to its owners of a share of what it holds past a
  reserve of its making costs. The trade report reads each film's stored profit. Every rate is a range drawn per world
  (`studio/books.ts`). Old saves restart each studio at its kind's starting cash.
  Measured (seed 3, 20 years): at release, films earn 30–52% of budget on average, a hit tail (the median is near even);
  library income nets about a third of first-run rentals over a film's life. Indie, prestige and streamer cash holds
  level. Mid and blockbuster cash still grows about 4× over a long run, alongside the franchise runaway (live series
  grow 10×): that is where their profit comes from. Not built yet: borrowing limits and trouble (phase 2).
- 2026-12-04, the runaway's causes (user: "everything can boom or bust but nothing keeps reigning supreme"), checked
  over 200-year worlds (`scripts/trends.ts … 200` runs each world on after the life ends):
  - The audience had no size: each film's competition was judged against the typical competition measured from that
    year's releases, so more films never cost anyone. It is now the slate the world's studios were built for, and moves
    only with moviegoing's own booms and busts (part-08 §8.6).
  - The slate's sequel share was filled with originals, so every sequel came on top of a full slate (part-08 §8.6).
  - Heat was judged against fixed centres while the typical film's return rose (part-04 §4.3).
  - A series with no face never ended (part-09 §9.5).
  Six small worlds, 200 years, before → after: films a year 121→170 became flat near 100; sequels 10%→31% became
  9–11%; active series 44→185 became 28–54 and back; all live series 46→903 became a rise to about 90 that settles;
  mean Heat 30→41 became 28–30; cost per year 575→1073 ms became flat. Mid, blockbuster and streamer cash swing with
  no direction.
- Phase 2, first part (2026-12-04): **bankruptcy.** Borrowing is limited by what the library will still earn (its
  yearly income over the decay rate). A studio owing more is bankrupt: its creditors take the library, the rest of the
  debt is written off, and it starts again with no money, so its slate is cut until it earns its way back. A trade
  story says so (`studio_bankrupt`). Before, an indie house reached −$192,000M as interest compounded. Not built yet:
  asset sales of series, buyouts by a richer studio, closures and new studios (phases 2–3).
- 2026-12-09 (user): **closure instead of a fresh start.** A studio owing more than its library will earn closes
  unless its owner pays the gap; new studios open into the room (companies-plan §4.5, §4.6). **Interest compounds:**
  interest a borrower's cash cannot pay joins the loan and is charged interest the next year (`debt.ts
  chargeInterest`), as a lender capitalises unpaid interest. A borrower who pays each year owes the same as before.
- 2026-12-10 (serial-defaulter fix, minimal): **credit decays to zero** — historyFactor lost its 0.1 floor, so
  10 defaults leave ~6% of a clean limit and 26 leave ~0.06%, with no binary cutoff; **retrenchment** — a broke
  studio that cannot borrow cuts its slate (market.ts slateHealthFloor); **owner loss-cutting** — a rescue is a
  chance shifted by the owner's own rescue/let-close counts, a distressed seller holds a company less hard
  (0.02 per own default), and at insolvency the best NPC buyer gets a sale chance before the closure. The player
  can close a studio of theirs at any time (CloseCompany). No new tendencies system: the only new state is the
  two owner counters (STUDIOS ownerRescues / ownerLetClose), because no existing counter read a rescue or a
  let-close.
- 2026-12-10 (user): **finished films for sale** (`game/film_sale.ts`; part-08 §8.3 and part-10 §10.3, ported from
  the Python engine's competing streaming and festival bids). When a film finishes shooting, every open studio that
  makes films of about that size (half its smallest to half again its largest, as Python's `_can_credibly_bid`)
  values it from its own screening (off by `SCREENING_SPREAD`) on its own terms: marketing, rights share, the
  people's points, merchandise, and what its library keeps earning. It bids that, shaded by the expected top read
  among its rivals (√(2 ln n) screening errors), scaled by how its past buys came out (`buyRecord`), over the
  better of what money earns waiting and what its own films usually return. The owner sells to the best bid when
  it beats its own read, valued at its loan's rate while it owes; you are asked about a film you paid for. A
  buyer pays the price instead of the making. Series films and TV seasons are not offered (a series is sold whole;
  a season is already sold to its network). First run (small world, 15 years): about 19% of films sold; a bought
  film earned a mean 0.89 and a median 0.76 of its price, from 0.32 (bottom tenth) to 1.57 (top tenth), most 3.0.
  Not built: you bidding for other studios' films.
- 2026-12-10: **internal financing** — a studio under a media group that comes up short in the slate is
  covered out of the group's own cash before it borrows outside (`market.ts` slate(), `group_covered`
  event), and only the remainder is borrowed. The group's cash is the only constraint: a $30M shortfall
  is covered in full by a parent holding $100M (no outside borrowing), split $10M cover + $20M borrow by
  a parent holding $10M, and borrowed in full by a broke parent. No double-count: the borrow limit reads
  `studioProfile`, whose `holdingsValue` sums the subtree *below* the studio (its own library plus its
  descendants) and never the parent above, and cash is not in it at all — moving cash from parent to
  studio changes neither the limit nor the library worth, only the shortfall left to borrow.

### Phase 0 result

Cause: in the TypeScript world a bigger budget bought almost nothing. Directors (about 50 at every
tier, against §8.2's 58), lead star power (22 to 34, against 36 to 67) and demand (52 to 54,
against 52 to 69) barely rose with money. With about one living director per film a year, a studio
had to take whoever was free. The Python model, given §8.2's inputs, matches the hit tail.

Changed, all as studio decisions with no bonus on earnings:
- The town keeps two living directors per planned film (a design choice about supply).
- Bigger films search more directors and look harder for a name.
- Inside its own range, money follows demand: half of a studio's films take their budget from their
  genre's place in its demand order, and half take any budget in the range. Both spread evenly over
  the range, so demand moves money between genres and never adds any. (A first version added money:
  original films' median budget started about 40% higher. Fixed 2026-11-25.)

Measured before the budget fix above (to be measured again), two full worlds, 40 years: mid and larger tiers now earn 3% to 20% of budget on average
(before: −5% to 0%). Micro and low films lose 2% to 9% (before: about break even): the one thing
that got worse. Films with ROI above 2 are 1% to 6%, still under §8.2's 5% to 13%.

**Stop point.** The rest of the gap is how this world works: a film's craft is an average of several
performances, and casting picks the best of a few, so results spread less than §8.2's independent
draws. We do not chase §8.2's table. Phase 1 adds the missing income (older films).

Not ported: Python's rare `breakout_multiplier` (it fires on 0.3% of micro films).
Superseded: `engine-restructure` commits `9eb4b11` and `06a2266` move the Standing gain centres to
fixed lower numbers; the world's own norms replace them (part-04 §4.3). Its Heat saturation
(`3856762`) is not ported: before the norms change the share of actors reaching 100 Heat held at 2%,
and the rise since comes from more work.

Standing rule (user, 2026-11-25): raising stats is fine, but averages must stay believable and
level, never bumped up to something like 70. Outliers and real-life variance are wanted. Heat is
not pushed up to make a target pass.

## 7. Not in this plan

The player running a studio (§8.1), the full financing stack (§8.3), release-date contests (§8.6)
and board firings (§8.9). The books above are what those would later build on.
