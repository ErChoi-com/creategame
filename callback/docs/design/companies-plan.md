# Companies plan: buyouts, closures, new studios and media groups

Status: phase 1 built 2026-12-04 (see Progress). Phases 2–5 not built.

This plan builds phases 2 to 4 of `studio-economy-plan.md` §4 (trouble and endings, new studios,
visible). It adds media groups: companies that own other companies. It traces to part-08 §8.2 (the
studios) and `studio-economy-plan.md` §3 (the model).

## 1. Where we start

- 100 studios in five kinds (`STUDIO_KINDS`). Each has cash, a library, a usual result and a size.
- Real books since phase 1: rentals, library income, overhead, debt and interest.
- Bankruptcy since 2026-12-04: a studio that owes more than its library will earn loses the library
  and starts again at zero cash. It never closes.
- Studios never close, never merge and never open. A series can change hands (`transferFranchise`).
  Nothing else does.
- The table can grow (`TableDraft.add()`), and a save with a missing column loads it as zeros
  (`Table.restore`). New columns where 0 means "as before" keep old saves working.

## 2. One kind of thing: a company

Every row of the `studios` table is a company. A studio is a company that makes films. A media group
is a company that makes none and owns others. The code has one table, one set of books and one
set of rules for both.

**The link.** Each company has one `owner` column: 0 means independent, otherwise the owner's id + 1.
Following owners upward reaches the top parent. A company can own studios and other groups, so
chains of any depth are possible. A company can only buy one that is not above it in its own chain,
so a loop can never form.

**New columns** (all 0 in old saves, which means "as before"):

| Column | Kind | Means |
|---|---|---|
| `owner` | i16 | owner id + 1, or 0 for independent |
| `since` | u16 | year the owner took it, or 0 if independent (drives taste drift, §3) |
| `closed` | u16 | year it closed, or 0 if open |
| `founded` | u16 | year it opened, or 0 if there from the start |
| `founder` | i32 | person id + 1 of the founder, or 0 |

**The group kind.** `STUDIO_KINDS` gains a sixth kind, `group`, with no films a year. A group earns
from what its companies pay up to it and pays overhead for running them. Its count at the start is
drawn per world from a range, like the other kinds' counts should be (today they are fixed; this
plan moves all six to per-world ranges). At the start each group is given a few studios, drawn by
the world's seed.

## 3. Money between owner and owned

Each company keeps its own books. Money moves along the link for causes, never on a timer.

- **Up.** After a profitable year, a company pays part of its profit to its owner. The share is
  the owner's choice, drawn per owner (some groups milk their studios, some leave money in).
  *Built 2026-12-11 (game/yearly.ts, studio/companies.ts payoutShare):* every company pays out a
  share of what it holds beyond its reserve (its own film spend for `reserveYears`; a group keeps
  none). The share is the company's own habit, a tilt of 0.5–1.5 drawn per company on the world's
  norm (0.3–0.6), and it moves with its films: a company whose films return more than money costs
  keeps more to make more, one whose films lose money hands more back. A company at the top of its
  chain that the player does not own pays its outside shareholders, the same people its sale price
  goes to: the money leaves the world, logged as `dividend` on `studio_year`. This is where a
  group's or a streamer's profit ends up; before, a top company paid nobody (2026-12-10) and
  groups and streamers banked tens of billions they could only spend on more films and companies.
- **Down.** A company about to go bankrupt asks its owner first. The owner covers the gap if it
  has the cash and the company's library is worth more than the gap — and whether it pays is a
  chance, shifted by what it has done before (game/tendencies.ts rescueChance, on STUDIOS
  ownerRescues / ownerLetClose, both 0 on old saves): a rescuer pays about 95% of the time, an
  owner that has only ever let studios close about 75%, no history 85%. Affordability stays a
  hard gate; willingness is the chance. Otherwise it lets it fall — to a buyer first (§4.2).
- **Taste.** An owned studio's taste drifts toward its owner's taste over the years. A group that
  owns many studios makes them more alike. When the group's taste is out of fashion, all its studios
  pay for it at once. This is one of the causes that stops a group from ruling for ever.
- **Distribution umbrella.** A studio under a media group releases on the group's terms as well as
  its own: its marketing push and distribution leverage blend with the group's (studio/tendencies.ts
  umbrellaBlend, 0.75 toward the stronger side, 0.25 toward the weaker), read in game/production.ts
  release(). A weak studio is lifted toward its group; a strong studio is only mildly dragged toward
  a weaker one. No gate, no cutoff. The series forecast, film-sale valuation and Company.gain still
  read the studio's own tendencies alone, so they can disagree with release economics — noted, not
  changed.
- **Internal financing.** A studio under a media group that comes up short in the slate is covered
  out of the group's own cash before it borrows outside (game/market.ts slate(), `group_covered`
  event): the cover is the smaller of the shortfall and what the group holds, and only the remainder
  is borrowed, the need recomputed after the transfer. The group's cash is the only constraint.
  A parent's cash also lifts a studio's slate, its share of the parent's cash as far as the
  studio's films earn back what money costs (studio/companies.ts parentBacking, 2026-12-11): half
  on trust with no record, most of it for a studio that earns, little for one that loses.
- **Slate coordination.** A group's studios spread across genres instead of all chasing the same
  heat: inside one slate() pass, a genre a sibling under the same parent already picked this
  quarter is nudged down 0.8 per sibling already on it — a smooth multiplicative nudge, never zero,
  never a ban, pass-local, nothing stored. A player steers a group the same way an NPC group is
  steered: OwnerSetStrategy on a group fans out to every film-making subsidiary (game/playeractions.ts);
  riskShift still only moves risk appetite, not genre.
- **Running cost.** A group's overhead grows with the number of companies under it, faster than in
  a straight line. Coordination costs more as an empire grows. Past some size, which no cap sets,
  the group earns less than its parts would alone.

  *Built 2026-12-11 (studio/books.ts coordinationCost, game/company.ts):* each year an owner pays
  `coordination × spend × log2(1 + n)`, where n is the open companies directly under it, spend is
  what they and everything under them spent making films last year, and `coordination` is drawn per
  world in 0.003–0.009 (a group of five pays 0.8–2.3% of its companies' spend, a group of 25 pays
  1.4–4.2%: about what a real conglomerate's corporate costs take). It is charged in the yearly
  books with overhead (`running` on the `studio_year` line). A buyer counts the cost a purchase adds
  to its own, valued as a perpetuity at the world's interest rate, so the same company is worth
  less to an owner that already runs many (§4.3).

### 3.1 Who runs it

*Built 2026-12-11 (game/heads.ts, studio/tendencies.ts CULTURE).* Every company is run by a real person from the
producers and executives, and its habits drift toward how that person works. A studio's six habits (risk appetite,
star reliance, how often and how hard it gives notes, marketing push, distribution leverage) start as its founding
nature, drawn from the seed as before, and are stored once a head moves them (`cRisk`…`cLev`). Genre taste is not a
head's: an owner moves that (§3 Taste).
- **Hired.** An empty chair is filled from a shortlist of eight names a search can reach that year, ranked by track
  record (Prestige and Heat) and by fit with the style the company wants (its owner's culture, else its own). A head
  running another company leaves it only for more pay than they get now, past their own loyalty (a draw per person,
  0–60% more); that chair is then empty.
- **Moves the culture.** Each year each habit moves `1 − e^(−1/force)` of the way to the head's style; force is a draw
  per head of 3–15 years. A head who stays a decade remakes a studio; one fired after two years barely touches it.
- **Judged by results.** A head's name is made against rivals: the studio's usual return against the world's usual
  return (norms.roi) makes its head hot or cold, as a lead's year does. Against the cost of money, nearly every head in
  a profitable industry only rose, to Prestige 90 and more. A board fires over real losses, against what money costs, `loss² × (1 − e^(−tenure/2)) × patience`: never a new head at once, more often
  the longer the losses run, and patience is the company's own (0.5–1.5).
- **Replaced by a new owner.** In the year a company is bought, the new owner replaces the head it inherited with
  chance `1 − e^(−2 × gap)`, where gap is how far apart the head's style and the owner's culture are.
- **Paid.** A company pays its head about 1% of what it runs a year (its films and everything under it), a company's
  own tilt of 0.5–1.5, more for a bigger name: about $20M for a chief whose studio spends $2B. It is on the
  `studio_year` line as `headPay`, and is the head's income.
- **Leaves.** A head who dies or retires leaves, and so does the head of a closed company (`head_left`, with the
  reason; `head_hired` names who came and from where). The player's companies follow the same rules, and the player is
  told when their companies' heads change. The player is never hired as a head: a producer-player running a studio
  for someone else is not built.

Overhead's yearly jitter (±4 points on a roll with no cause) is gone: a studio's overhead is its kind's drawn rate on
last year's spend (studio/books.ts studioOverhead).

## 4. Deals

Each deal comes from the books and the state of the industry, never a yearly dice roll. Each year,
after the books close (`yearly.ts`), the deal pass runs in this order.

### 4.1 What a company is worth

One function, `companyWorth(d, id)`: the library's remaining income (`library / libraryDecay`),
plus its live series, plus cash, less debt, plus the worth of everything it owns. Buyers, sellers,
lenders and the trades all read this one number.

Built 2026-12-11 (`Company.worth` in game/company.ts): the code had drifted from this section.
Worth ignored debt, so borrowing raised a company's price, and the closure test (§4.5) counted
only the library, so a studio owning a subsidiary worth many times its gap still closed. Worth now
has two readings of the one sum: `net` (cash + library + series − debt + each owned company's net,
an underwater subsidiary counting as nothing, since its owner can walk away) and `holdings`
(library + series + owned companies: what the company has that a lender can take). A buyer takes
the debt with the company, so it pays `net` plus what its own distribution adds to the holdings,
`net + holdings × (gain − 1)`; a gain under 1.1 is no deal. The player, who brings no
distribution, pays `net`. A company is insolvent when its debt less cash exceeds its holdings.

### 4.2 Distressed sales

A company that would go bankrupt this year looks for a buyer first. A buyer is any company, outside
the seller's own chain, with spare cash above what its own slate needs. The buyer pays the
company's worth, less a discount for the trouble it is in.

- **Absorbed.** If the seller's name is worth little (poor usual result), the buyer folds it in.
  The seller closes. Its library, series and unmade films move to the buyer.
- **Kept as a label.** If its name still means something, it keeps its name and its slate and
  becomes owned.
- **No buyer.** It closes (§4.5) unless its owner pays the gap (§3, "Down"). Changed by the user
  2026-12-09: a company that owes more than it can repay shuts down; it no longer starts again with
  nothing. Built 2026-12-10, in the small: the buyer search above runs at insolvency, in the yearly
  shortfall block (yearly.ts), before the closure — the best NPC buyer gets its price-scaled chance
  through the one sale path, and only with no buyer, or a refused sale, does the company close. A
  distressed seller holds the company less hard: reluctance falls 0.02 per default on its own record
  (game/tendencies.ts distressSaleShift, on the already-tracked debtDefaults). Not built yet: the
  buyer search running before the closure as a standing yearly pass, or for a solvent company.

### 4.3 Healthy buyouts

A company with spare cash may bid for one it rates higher than the market does. It rates a target
by its own taste and its own gaps: a group that owns no prestige house values one more. The owner of
the target sells when the bid beats what it thinks it is worth. That view leans on its own recent
results, so a confident studio holds out and a shaky one sells. Nothing forbids a big group from
buying. Its growing running cost (§3) and its drift toward one taste make each extra purchase worth
less to it.

*Built 2026-12-11 (game/buyouts.ts):* once a year, after the owner review, every open NPC company
with spare cash (cash beyond its payout reserve and its debt; a group keeps no reserve) hears of
1 + log2(1 + spare / its kind's start cost) companies, rounded down, drawn at random. It bids where its
gain is clearly more (Company.uncappedBidFor) and only what its spare cash covers, through the one
sale path, so an independent's price leaves the world to its outside shareholders. The player's
companies are neither buyers nor targets here. Not built yet: rating a target by the buyer's own
taste and gaps. Since the running cost (§3), a bid subtracts what the purchase adds to the buyer's
running cost, so each purchase is worth less to a bigger owner.

### 4.4 Spin-offs and break-ups

A group whose companies would be worth more alone than with it sells or frees them. The test is
the group's worth against the sum of its parts' worth alone. It picks the company it values least.
That company leaves with its own cash and becomes independent, or goes to the best bidder. A group
left with nothing closes.

*Built 2026-12-11 (game/buyouts.ts breakUps):* once a year, after the owner review, every open NPC
owner weighs each company directly under it: what it is worth to the owner (Company.worthToOwner: its
net worth, plus what the owner's distribution adds, less the running cost it saves the owner to let it
go) against the best bid from outside the owner's whole empire (a sister company is not a buyer). It
offers the one an outsider values most above its own view, one a year, through the one sale path
(`company_offered`, then sold, declined or blocked). A company nobody outside values more stays: a
release for nothing was rejected (2026-12-10).

### 4.5 Closures

A company closes when its debt less its cash exceeds its holdings (§4.1: library, series and owned
companies) and its owner does not pay the gap,
when it is absorbed, or when it is a group with nothing left. Before it closes at insolvency, the
best NPC buyer gets a distressed-sale chance (§4.2, built 2026-12-10 in the yearly shortfall block)
— including when the owner is the player and the player cannot pay the gap, or lets it close:
the price comes to the player instead of nothing, and only with no buyer, or a refused sale,
does it close. When its owner is the player, the player is asked (pay the gap from the company of theirs that owns it, else from their own cash, or
let it close; the default lets it close); with no money to pay, nothing is asked. The player can also
close a studio of theirs at any time, with no shortfall needed (playeractions.ts CloseCompany, built
2026-12-10), through the same close below. On closing
(`insolvency.ts closeStudio`):

- Unmade films fall through the existing `collapsed` path, with refunds.
- Its series go to the best bidder through `transferFranchise`, or end.
- Released films keep the studio that made them, so old credits stay true. Their library income
  goes to the buyer, if any.
- Its owned companies go up for sale first, one at a time through the one company-sale path
  (`bestBuyerForStudio` + `transferStudio`), while they still belong to it; what finds no buyer
  becomes independent. The price goes to the lenders offstage — the sale suppresses the seller
  credit, including the branch that would have paid the player for a player-owned subsidiary.
- Films already shooting finish and come out. Their profit and library growth never land on the
  dead row: a closed row is frozen (below), so the money goes to the lenders offstage.
- Its library has no standalone sale path, so it is discarded: zeroed, with the cash, to the
  lenders; what is left is written off (a default and a bankruptcy).
- The row stays with `closed` set to the year, so its old films keep their studio. Every loop over
  studios that makes, buys, bids, borrows, pitches or keeps books skips it (`companies.ts isOpen`).

**The freeze (built 2026-12-10).** Once `closed` is stamped, no write lands on the row at all:
no new films (including franchise sequels — `newFilm` refuses a closed studio, and the slate's
sequel loop skips a series whose studio is closed), no new borrowing, no acquisitions, no series
born from a film finishing after closure (`startSeries` refuses; `franchiseAfter` skips the
updates for a series whose studio is closed and is not yours). A series you own on a studio that
has since closed is still yours: you can make its sequel yourself, with no studio behind it, and
its updates still count. The freeze is enforced in one place — `core/store.ts TableDraft.set()`,
the guarded path every studio-row write goes through (the raw `write()` accessor is used
only for people-table columns, which have no `closed` column) — so release money, library
growth, prestige blends, size shifts, borrowing and interest are all caught, not just the
sites anyone remembered. Reads are unaffected, so pricing at a collapse still reads the row. `closeStudio` does its own
zeroing before stamping `closed` last, so its writes still land.

### 4.6 New companies

A new studio opens when the industry has had profitable years against its own recent norm and
there is room: fewer open studios of a kind than the films that kind's market wants.
Built so far (2026-12-09): room is fewer open studios of a kind than the world began with (rows with
`founded` 0), and the year's profit is the kind's open studios' film profit that year. One opens per
kind per year while both hold, at the kind's starting cash through the one founding path
(`company_sale.ts foundCompany`). Since 2026-12-11 the open NPC media group with the most spare cash
that covers the capital pays for it and owns it (game/buyouts.ts newStudioFunder); with none, outside
money founds it, independent. Since 2026-12-11 the profit signal is what the films that kind of
studio makes earned this year, whoever made them (each film kind weighted by its share of the
kind's slate), so a kind that has closed every studio can come back. Not built yet: a founder person, their taste and
wealth, founder names. A founder is
a living producer or director with high standing and money. Their wealth is part of the start-up
cash, and their taste sets the studio's taste. A rich studio can also launch a group above itself.
New ids go at the end of the table and are never reused.

**Names.** Built 2026-12-11: `studioName` draws from the 150 listed heads plus every root-and-ending
compound (`STUDIO_ROOTS` × `STUDIO_ENDS`, as in Ironwood or Ravensworth), about 1,640 heads. Before that it
gave about 150 distinct names. Founded studios take their founder's
surname ("Okafor Pictures"). Groups take a head plus a group suffix ("Meridian Media Group").
Both need longer word lists in `names_data.ts`, so a 200-year world does not repeat names.

### 4.7 The regulator

Real Hollywood was broken up by its regulator: the 1948 Paramount decree made the studios sell
their theatres, and merger review still decides which media deals close. Here every company purchase
the seller has agreed to is reviewed by what it does to the film business, read the way competition
regulators read it: the Herfindahl-Hirschman index (HHI) of last year's film spending by top owner
(the player's companies count as one owner), before and after the deal. The US 2023 merger
guidelines presume harm when a deal leaves the market above 1,800 (0.18 as fractions) and raises it
by more than 100 (0.01); those two marks are the regulator's, not tuned.

- **The chance.** With x = (rise / 0.01) × (HHI after / 0.18), a deal is blocked with chance
  enforcement × x² / (1 + x²): about half the world's enforcement right at both marks, almost never
  for a small deal in an open market, nearly the full enforcement for a market leader buying a rival.
  Enforcement is drawn per world in 0.3–0.9: some eras wave deals through, others fight them. No deal
  is ever certain to be blocked.
- **Who.** Everyone: an NPC buyer, the player, one of the player's studios. A founding moves no share
  and is never reviewed; a break-up to a smaller owner lowers the HHI and passes.
- **Sellers weigh it.** A company leaving an owner goes to the bid most worth having once the chance
  of a block is counted (company_sale.ts bestBuyerForStudio: bid × (1 − chance)), so a sale tends to
  go to a buyer the regulator would wave through.
- **The failing firm.** A company that would otherwise close (a distressed sale, §4.2) is let go
  without review when no buyer with less risk of a block would pay: the guidelines' failing-firm
  defence. With such a buyer, the sale is reviewed like any other.
- **The player sees it.** A purchase or sale whose chance is 5% or more says so in its detail, as the
  lawyers' warning; a block is a `deal_blocked` event and a history line.

*Built 2026-12-11 (game/antitrust.ts, in company_sale.ts transferStudio).* What it does not stop: a
group's share also grows through its own studios' slates, which its cash backs (game/market.ts
greenlightExpected `backing`), and no deal is involved in that.

## 5. You and the companies

- Your standing with a studio (`player.goodwill[id]`) stays with that studio while it keeps its name.
- When a studio is absorbed, the buyer's view of you takes in the old studio's view at half
  strength.
- An owned studio's yes or no on your pitch also weighs its owner's view of you, at a weight drawn
  per owner. Some groups meddle, some leave their studios alone.
- A film you are on at a studio that closes collapses, and you keep your refund. The news tells you
  who bought what.
- Running or founding a company yourself stays out of this plan (part-08 §8.1, economy plan §7).

## 6. Code changes

| Where | What |
|---|---|
| `studio/studios.ts` | `group` kind; count ranges per world; `companyWorth`, `topOwner`, `ownedBy` |
| `world/schema` (studios table) | the four columns in §2 |
| `game/population.ts` | groups at the start, with their first studios |
| `game/yearly.ts` | money up and down the link; the deal pass after the books |
| `game/market.ts`, `pitching.ts`, `playeractions.ts`, `series.ts`, `franchise_sale.ts` | skip closed companies; groups make no slate; owner's view in pitches |
| `game/search.ts` | studio fields `owner`, `group` (top parent), `closed`, `founded`, `worth`; kind `group` |
| `story/trades.ts`, `story/history.ts` | buyouts, sales, spin-offs, closures, launches |
| `schema/events.schema.json` | `company_bought`, `company_absorbed`, `company_spun_off`, `company_closed`, `company_founded` |
| `game/trends.ts` | the lines and checks in §7 |
| `core/names_data.ts`, `core/names.ts` | longer lists; founder and group names |

Cost stays small at full size. The deal pass compares each seller with each possible buyer, so it
is sellers × companies a year, a few hundred pairs. Owner chains are short. Nothing grows with the
number of films or people.

Every loop that reads studios by kind (per-kind cash lines, slate sizes) counts only open ones.

## 7. How we know it works

**Tests** (one file per behaviour):
- A failing studio with a rich neighbour is bought, not seized. Without a buyer, it goes bankrupt.
- An absorbed studio's series, library and unmade films move. Its old films keep its name.
- A group's running cost outgrows its income past some size, and it then sells a company.
- A company can never be bought by one below it in its own chain.
- A closed company makes no films, takes no pitches and shows as closed in `find`.
- A new studio opens after good years, with a founder and a name not used before.
- An old save loads with every company independent and open.

**MCP play checks.** `find` kind studio and kind group: owners, worth, closed. `history` trades for
the deal stories. `debug_advance_until` across 100 years to see deals happen.

**200-year trends** (`scripts/trends.ts`, six worlds or more, in parallel):
- Open companies per kind: no runaway, no collapse.
- Share of gross held by the top five *top parents*: no concentration over time.
- The top five top parents change across the run (no fixed order).
- Buyouts, closures, spin-offs and launches each happen in every 50-year span, and none of them
  runs away.
- The number of groups and the size of the largest group rise and fall rather than climb.
  Built 2026-12-11 as `top5_parent_share`, `parent_hhi` (both by top owner) and `largest_chain` (the
  most open companies under one top owner), checked with the other concentration measures.

The numbers that come out are not tuned toward targets. If a check fails, the cause is found and
fixed in the rule that makes it.

## 8. Phases

Each phase ships with its tests and a 200-year trends run.

1. **The link.** The four columns, the group kind, groups at the start, `find` and `topOwner`.
   Money up and down. Taste drift.
2. **Distressed sales and closures.** §4.2 and §4.5. Series and unmade films move or collapse.
3. **Healthy buyouts and break-ups.** §4.3 and §4.4, with the group running cost.
4. **New companies.** §4.6 and the longer name lists.
5. **Visible.** Trade stories, history entries, the owner's view in pitches, the trends checks.

## 9. Open questions

- Should groups exist on day one, or only form through deals? This plan starts a few, so the player
  sees them at once.
- Should a bought studio keep its name by default? This plan keeps the name unless it is worth
  little, as Hollywood mostly does.

## Progress

**Phase 1, 2026-12-04.** Built: the `owner` and `since` columns. `closed`, `founded` and `founder` come with the
phases that use them. Also built:
- The `group` kind, and every kind's starting count drawn per world (`studios.ts`, `population.ts`, on the
  `companies` stream so the people drawn stay the same).
- Groups at the start, owning a share of studios drawn per world, weighted by each group's cash.
- `studio/companies.ts`: `ownerOf`, `topOwner`, `depthOf`, `isAbove`, the owner's take and drift drawn per owner,
  and `studioTaste`. Taste now comes from that one function wherever a studio's genre taste is read: its slate,
  the favour a film gets at release, and how well it would do with a series.
- In the yearly books, owned companies close before their owners. They pay their owner its take of the payout
  (`received` on `studio_year`). An owner pays off what an owned company's library cannot cover when it has the cash
  and the library is worth more (`company_rescued`).
- `find` shows `owner`, `ownerId`, `parent` and `owns`.
- Groups make no films, take no pitches and buy no series, because they make films of no size. A favour film used
  to land on any studio at random; it now goes, like a self-financed film, to one that makes films that size.

Not yet: group names. A group is named like a studio until phase 4's word lists.

**Closures and new studios, 2026-12-09.** Built: `closed` and `founded` columns; closure when a company
cannot repay and its owner does not pay (§4.5, the player asked when it is theirs); new studios into the
room closures leave (§4.6, without founders yet). Not yet: distressed sales (§4.2), healthy buyouts and
break-ups (§4.3, §4.4).

**Serial-defaulter and owner loss-cutting, 2026-12-10.** Built, as small extensions of what existed:
the credit floor is gone (debt.ts historyFactor, no 0.1 clamp); a broke studio with no credit cuts its
slate (market.ts greenlightExpected: cash, debt use and financing cost tilt the count down on a smooth slope); an owner's rescue
is a chance shifted by its own rescue/let-close counts (STUDIOS ownerRescues / ownerLetClose, 0 on old
saves; tendencies.ts rescueChance); a distressed seller holds a company less hard (tendencies.ts
distressSaleShift, on the already-tracked debtDefaults); at insolvency the best NPC buyer gets a
distressed-sale chance before the closure (§4.2, in the yearly shortfall block); the player can close a
studio of theirs at any time (playeractions.ts CloseCompany). Not yet: distressed sales outside
insolvency, healthy buyouts and break-ups (§4.3, §4.4).

**Media groups act, 2026-12-10.** Built, as small extensions of what existed (§3): a group-owned film
releases on blended terms (production.ts release(), tendencies.ts umbrellaBlend: 0.75 toward the stronger
side — measured on a twin release, seed 1: an indie with push 0.73 / leverage 0.56 under a group at 1.11 /
0.58 grossed $57.12M against its independent twin's $52.34M, +9.1%); a short studio is covered out of its
group's cash before it borrows outside (market.ts slate(), `group_covered` event — a $30M shortfall is
covered in full by a rich parent with no outside borrowing, split $10M cover + $20M borrow by a parent
holding $10M, and borrowed in full by a broke parent); a group's studios spread across genres (market.ts
slate(), 0.8 per sibling already on a genre this quarter — measured over five worlds × 60 quarters:
715 same-quarter sibling collisions against 844 freed, −15.3%, same 1,948 films, all 10 genres still
picked); a player steers a group by setting its strategy, which fans out to every film-making subsidiary
(playeractions.ts OwnerSetStrategy). No new systems, no new stored state; the $150M founding cost of an
empty group is unchanged. Not yet: the secondary sites (series forecast, film-sale valuation,
Company.gain) still read a studio's own tendencies alone and can disagree with release economics.
