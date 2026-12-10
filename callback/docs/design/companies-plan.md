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
- **Down.** A company about to go bankrupt asks its owner first. The owner covers the gap if it
  has the cash and the company's library is worth more than the gap. Otherwise it lets it fall.
- **Taste.** An owned studio's taste drifts toward its owner's taste over the years. A group that
  owns many studios makes them more alike. When the group's taste is out of fashion, all its studios
  pay for it at once. This is one of the causes that stops a group from ruling for ever.
- **Running cost.** A group's overhead grows with the number of companies under it, faster than in
  a straight line. Coordination costs more as an empire grows. Past some size, which no cap sets,
  the group earns less than its parts would alone.

## 4. Deals

Each deal comes from the books and the state of the industry, never a yearly dice roll. Each year,
after the books close (`yearly.ts`), the deal pass runs in this order.

### 4.1 What a company is worth

One function, `companyWorth(d, id)`: the library's remaining income (`library / libraryDecay`),
plus its live series, plus cash, less debt, plus the worth of everything it owns. Buyers, sellers,
lenders and the trades all read this one number.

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
  nothing. Not built yet: the buyer search above runs before the closure only once §4.2 is built.

### 4.3 Healthy buyouts

A company with spare cash may bid for one it rates higher than the market does. It rates a target
by its own taste and its own gaps: a group that owns no prestige house values one more. The owner of
the target sells when the bid beats what it thinks it is worth. That view leans on its own recent
results, so a confident studio holds out and a shaky one sells. Nothing forbids a big group from
buying. Its growing running cost (§3) and its drift toward one taste make each extra purchase worth
less to it.

### 4.4 Spin-offs and break-ups

A group whose companies would be worth more alone than with it sells or frees them. The test is
the group's worth against the sum of its parts' worth alone. It picks the company it values least.
That company leaves with its own cash and becomes independent, or goes to the best bidder. A group
left with nothing closes.

### 4.5 Closures

A company closes when it owes more than its library will earn and its owner does not pay the gap,
when it is absorbed, or when it is a group with nothing left. When its owner is the player, the
player is asked (pay the gap from the company of theirs that owns it, else from their own cash, or
let it close; the default lets it close); with no money to pay, nothing is asked. On closing
(`market.ts closeStudio`):

- Unmade films fall through the existing `collapsed` path, with refunds.
- Its series go to the best bidder through `transferFranchise`, or end.
- Released films keep the studio that made them, so old credits stay true. Their library income
  goes to the buyer, if any.
- Its owned companies become independent.
- Films already shooting finish and come out. Its series are offered first, so the sale money goes to the
  lenders with the library and cash; what is left is written off (a default and a bankruptcy).
- The row stays with `closed` set to the year, so its old films keep their studio. Every loop over
  studios that makes, buys, bids, borrows, pitches or keeps books skips it (`companies.ts isOpen`).

### 4.6 New companies

A new studio opens when the industry has had profitable years against its own recent norm and
there is room: fewer open studios of a kind than the films that kind's market wants.
Built so far (2026-12-09): room is fewer open studios of a kind than the world began with (rows with
`founded` 0), and the year's profit is the kind's open studios' film profit that year. One opens per
kind per year while both hold, founded by outside money at the kind's starting cash through the one
founding path (`company_sale.ts foundCompany`). Not built yet: a founder person, their taste and
wealth, founder names. A founder is
a living producer or director with high standing and money. Their wealth is part of the start-up
cash, and their taste sets the studio's taste. A rich studio can also launch a group above itself.
New ids go at the end of the table and are never reused.

**Names.** Today `studioName` gives about 150 distinct names. Founded studios take their founder's
surname ("Okafor Pictures"). Groups take a head plus a group suffix ("Meridian Media Group").
Both need longer word lists in `names_data.ts`, so a 200-year world does not repeat names.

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
