# Interactions plan: everyone decides, by the same rules

Status: proposed, 2026-12-04. Not built.

The world already runs: studios plan slates, actors weigh parts, agents sign clients, series rise and end, companies
own companies. But most of it happens *to* people. The player makes about fifty kinds of choice; almost everyone else
makes two or three. This plan gives every entity wants, a few real verbs and a memory, so the player's choices meet
other people's choices. Every interaction below is built on a mechanic that already exists. It traces to the
mechanics rules (callback-mechanics skill: 9, 10, 13, 14, 15, 18) and to parts 04–12.

## 1. The shape of a decision

Every decision, by anyone, has the same four parts. Nothing new is invented per mechanic.

1. **Wants.** People: the six ambition weights (`w0`–`w5`), drive, money (`cash` against `floor`). Studios: books,
   taste (`studioTaste`), kind. Groups: their companies' worth. Agents: clients and their cut.
2. **Reads.** Standing, recent results, the world's norms, and relations. Nobody reads a number the player could not
   learn through people.
3. **Options with costs.** Every option gives up money, quarters, goodwill, a relation or another chance. An option
   with no cost is a bug (rule 5).
4. **Memory.** The choice leaves a mark the others act on: a favour owed, a clash, warmth, a studio's trust.

The player is one entity among many. What the player can do to someone, they can do to the player (rule 15).

## 2. What already exists to build on

| Mechanic | Where | What it does today |
|---|---|---|
| **Contacts** | `contacts/edges.ts` | Each person keeps up to 24 others: warmth (`aff`), films together (`shared`), favours owed (`owed`), clashes (`clash`), last year in touch. Each side has its own view. |
| **Warmth on set** | `beats.ts` moments, `production.ts` | Choices on set warm or cool the director and co-stars. A generous choice toward a co-star makes them owe you a favour. |
| **Directors cast friends** | `market.ts` casting | A director's warmth toward an actor adds to their casting score. A director with high warmth for the player puts their name up directly. A clash keeps someone off the director's films. |
| **Rivals at awards** | `yearly.ts` awards | Nominees in the same category gain a clash with each other. |
| **Notes and warmth** | `beats.ts` | A director who likes you gives fewer notes. |
| **Chemistry** | `production.ts` | Cold or clashing pairs on a film add chaos. |
| **Favours** | `playeractions.ts` `CallInFavour` | The player spends a favour: the person makes a small film with a part for the player. |
| **Studio trust** | `player.goodwill[studio]`, `tendencies.ts` | Each studio's trust in the player, moved by deals, notes, edits and walkouts. Sets director jail, fees, final cut and notes. **The player's only.** |
| **Agents** | `yearly.ts` `agentsTurn`, `SeekAgent` | Agents sign and drop clients by their own reckoning; the player can seek, sign or drop one. |
| **Parts other people took** | `passed_role` event | When the player passes, the log names who took the part. |
| **Inbox** | `inbox.ts` `pushItem` | Anyone can ask the player something; time waits until it is answered. |
| **Series sales** | `franchise_sale.ts` | One path for buying a series: studios and the player bid by the same rule. |
| **Companies** | `studio/companies.ts` | Owners, payouts, rescues, taste drift. |

The pieces are there. What is missing is mostly the *other direction*: people using these on the player, and the
player seeing who did what.

## 2a. Everything the player has done counts

Every interaction in §3 reads the player's own record. Nothing is judged on the moment alone. The record lives in
three places that already exist, and each is cheap to read:

- **Public record**, which anyone can read: the five meters (Heat, Prestige, Affection, Notoriety, Recognition),
  standing, credits, wins, the persona (genre lanes `g0`–`g9`, types `t0`–`t5`, what the player is known for), money
  and lifestyle. Strangers judge the player by this.
- **Private memory**, per person: the edge table (warmth, films together, favours, clashes, last contact). Only the
  people involved remember, and each remembers their own side.
- **The event log**, the full history. It feeds the story layer and the news. Decisions never scan it (that cost
  grows with the years); anything a decision needs is written into the public record or an edge when it happens.

**The gap today.** Several past choices are remembered by nobody, or only as a single number per studio, though
the game's own text promises otherwise:

| What the player did | Remembered today | Should be remembered by |
|---|---|---|
| Passed on a part ("The town notices what you turn down") | the log only | the director (a little cooler); the actor who got it (a little warmer, and named) |
| Turned down a film to direct ("The studio remembers who said no") | the log only | the studio's executive who offered it |
| Held out for more | the studio's trust number | the executive and the director of that film |
| Fought over the cut or a note | the studio's trust number | the director (warmer if the player sided with them), the executive |
| Walked off an overrunning shoot | the studio's trust number | the director and the co-stars left on set |
| Left an agent | the log only | the agent (a clash; they may talk the player down to clients) |
| Declined an agent's approach | the log only | that agent (cooler) |
| Went bankrupt, disappeared | Notoriety | everyone, through Notoriety (exists) |
| Was generous on set | the co-star's warmth and a favour (exists) | (already right) |
| Won, was nominated against someone | clashes between nominees (exists) | (already right) |

The fix is one rule: **a choice writes to the people it involved, through the edge table, where it happens.** The
studio trust number becomes the executives' warmth (§3.4), so holdouts, cut fights and walkouts land on people.
The fix uses the existing `nudge`, `clashed` and `changeOwed`; nothing new is stored.

Then every later interaction reads that record. A director the player defended casts them again; an agent the
player left warns their clients; a co-star left on an overrunning set freezes them out; an actor who got a part the
player passed on remembers who opened the door. The player's whole past shapes who comes to them and on what terms.

## 3. The player and each kind of entity

For each: what exists, what the player can do, what the other side does back (new, unless marked), what drives the
other side's choice, the cost, what is remembered, and how the player hears of it.

### 3.1 Fellow actors

**Exists.** Warmth and favours from set; clashes from awards; the player's favour call.

**The player can**
- Spend a favour (exists), and now also ask a friend to put the player's name up for a part they are on. The friend
  asks their director, so the director's warmth for the *friend* carries part of the way (one step along the
  contacts graph, through the same casting score).
- Recommend a friend for a part the player is on. Same rule, the other way: the director's warmth for the player
  lifts the friend's score. The friend owes the player if they get it.
- Turn down a part *so that* a friend gets it (`passed_role` already names who took it): the friend learns of it
  and owes a favour.

**They do back**
- **Call in a favour from the player.** A contact who is owed asks, through the inbox, for a part on the player's
  next film, a recommendation, or a co-star appearance. Saying no costs warmth and the debt stays. Driven by their
  drive and how badly they need work (`cash` against `floor`), so a struggling friend asks sooner.
- **Recommend the player.** A warm friend on a film puts the player's name forward, the same way.
- **Compete.** Two actors up for the same part are the same casting pool today. When the player loses a part, the
  news names who got it and why in plain words ("they'd worked with the director twice"). Losing to the same person
  again and again, or sharing award categories, builds a clash: a rivalry the player can see.
- **Freeze the player out.** A star with a clash with the player turns down films the player leads (their
  `roleAppeal` weighs their warmth toward the lead, as it already weighs the director's).

**Cost and memory.** Favours spent and owed, warmth, clashes: all in the edge table. Rivalry is a clash plus shared
competition, not a new stat.

### 3.2 Directors

**Exists.** Casting friends, putting the player's name up, fewer notes for friends, clash bans.

**The player can**
- Ask a warm director to cast them (a pitch to a person, not a studio): uses `affinity` and the director's next film.
- Bring a director onto the player's own project (exists, `develop_project`), and keep working with one. Directors
  the player keeps returning to become a pair the town recognises, and the pair's films carry their shared history
  into chemistry.
- Defend or undercut a director in a studio fight (the note and edit beats): siding with the director costs studio
  trust and wins the director's warmth, or the other way.

**They do back**
- **Pick their projects.** A director with standing weighs a studio's offer by their own wants (the same
  `roleAppeal` shape, with a director's facts), and may turn down a film the player leads.
- **Fight the studio.** A director with a clash with the studio, or a vision-heavy ambition, resists notes, which
  shows on the player's film as delays or a better cut.
- **Pitch.** A director with a project brings it to studios through `backersFor`, and may bring the player a part
  in it through the inbox.

### 3.3 Writers

**Exists.** Hiring, rewrites, a writer's fee from craft and budget, `willingWriters`.

**The player can** hire, polish, rewrite (exists), and **keep a writer**: a writer the player hires twice and treats
well becomes a contact who brings first looks.

**They do back**
- **Bring a script.** A writer who likes the player offers a spec script through the inbox: a development project
  the player can take to studios, at the writer's fee.
- **Turn the player down.** A writer who was replaced on the player's film (`script_rewrite` with `replaced`) cools
  toward the player and is less willing next time (`willingWriters` weighs warmth).

### 3.4 Producers and studio executives

**Exists.** People with the producer role, but nothing they decide. Studio trust is a number per studio.

**The idea.** Studio trust belongs to people. A studio's trust in the player is, underneath, the warmth of the
executives who work there. That gives three things for free:
- **Trust moves with people.** When an executive the player knows moves to another studio, or is let go after a
  buyout, some of that trust goes with them.
- **NPCs get studio trust too, by the same rule.** Every actor's and director's standing with a studio comes from
  their edges to its executives, so "director jail" and fee cuts apply to anyone (rule 15), with no table of people ×
  studios.
- **There is someone to talk to.** "Lena at Merrivale loves you; the new owners don't know you."

The `player.goodwill` map stays as the player's view until this is built, then is read from the executives' edges.
Old saves keep the map as the starting warmth.

**The player can** court an executive (a lunch, as a small action, with a time cost), keep a promise, or burn one.

**They do back** champion a project at their studio (it raises the pitch's odds), or kill one.

### 3.5 Agents

**Exists.** Agents sign and drop clients; the player can seek, sign or drop one.

**The player can** also ask the agent to push for a specific part, or to package the player with another client.

**They do back**
- **Advise in plain words** at a deal ("they'll go to 4 points if you drop approvals"), from the deal rule's own
  numbers.
- **Package.** An agent with two clients on the same film's shortlist pushes both: their combined odds go up, and the
  agent's cut rises.
- **Drop or poach.** An agent drops a client who costs more time than they earn (exists). A rival agent approaches
  the player when the player is hot (`agent_approached` exists), and can approach the player's co-stars too.

### 3.6 Critics

**Exists.** Critics as people with prestige; reviews.

**They do back** become a voice in the player's story: a critic who championed the player early keeps an eye out
(warmth, from reviewing their films well), and one who panned them twice is harder to win. Both shape reviews
through the existing critic scores, a little, not as a gate.

### 3.7 Studios

**Exists.** Slates, casting, deals, notes, edits, release dates, series sales, director jail.

**The player can** do all of that already. New, from the same rules:
- **Studios court the player** when the player is hot and the studio's taste fits their lane: a first-look offer,
  through the inbox (a multi-picture deal already exists as a deal option).
- **Studios bid against each other** for a hot script or a star package, using the series-sale rule's shape: each
  values it by its own fit and cash, and the best bid wins.
- **Studios campaign** for their own contenders at awards, by the same rule as the player's `Campaign`, so the
  player campaigns against named rivals with budgets.

### 3.8 Media groups

**Exists.** Owners, payouts, rescues, taste drift (companies-plan phase 1).

**They do back**
- A new owner's taste pulls the studio's slate toward its own (exists), and its executives replace some of the
  studio's (with 3.4): the player's contacts there may leave.
- A studio in trouble asks the player to cut their fee or defer it (through the deal rule), or drops the film.
- Later (companies-plan phases 2–5): sales, closures and launches reach the player as news through the people
  involved.

## 3a. One set of standing meters for everyone who can be famous (2026-12-04)

People carry five meters (part-04 §4.3). Studios and series are judged the same way in the real business, so they
use the same names and the same causes, each keeping only the meters something in the world can move:

| Meter | Person | Studio | Series |
|---|---|---|---|
| Heat | returns and audience, fading yearly | its usual return (`usualRoi`) | its margin trend (later: only if it holds against sequel decisions) |
| Affection | audience against typical | none (audiences rarely choose by studio) | `affection`, was `goodwill`: audience against typical, older films fading |
| Prestige | reviews and notices | `prestige`: what its films' reviews usually are, against typical | later |
| Notoriety | public trouble | `notoriety`: public trouble on its sets, fading yearly | none |
| Recognition | being seen | none | none |

A studio's meters are measured from its own record, as `usualRoi` already is, so every change has a cause the
player can read ("their last films were panned"). A series' `audience` stays: it is the latest film's score, not a meter.

**Where bad blood comes from.** A setback frays the people running the set: each pair of the director and the
billed leads loses warmth by the setback's size (`SETBACK_STRAIN`). A finished film warms them again by how it did,
so a pair runs cold only after a hard shoot that did not pay off, or several.

**The first new cause: a falling-out that leaks.** A serious setback on a set where two of its people already run
cold (a lead and a lead, or a lead and the director) brings their feud out. Whether the trades hear of it follows
fame: the chance is each person's Recognition. When it leaks, the two clash (casting and directors already steer around
a clash, and it fades only as old memories do), each gains Notoriety by the setback's size, the studio whose set it was gains Notoriety, and
it is a trade story. The same rule runs for the player and for everyone else.

**What studio meters do.** A person weighs a part by their ambitions (`roleFeatures`): a studio's Prestige adds to
what a part offers the prize ambition, as a respected director already does; a studio's Notoriety, a set people
fight on, takes from what a part offers those who want steady work and craft.

## 4. How the player hears of it

Everything above arrives one of three ways, all of which exist:
- **The inbox,** when someone asks the player something (a favour called in, a script offered, a first look).
- **The news,** when it already happened (a rival got the part, an executive moved, a studio was bought). The news
  names the person and the reason in plain words.
- **The person,** when the player looks someone up: their view of the player, what they owe, what they want.

## 5. Guardrails

- **One door** (rule 10): every interaction runs through an existing function: casting score, `roleAppeal`,
  `deals.ts`, `backersFor`, the favour action, the edge table, `pushItem`, the sale rule.
- **Cheap off-screen** (rule 16): NPC-to-NPC versions run in bulk with fewer details. The full back-and-forth runs
  where the player can see it. Nothing grows with people × films; edges stay 24 per person.
- **No coin flips** (rule 18): each NPC choice names its want and what it read.
- **Simple to play:** a few clear choices a quarter. Requests come to the player; the player never has to manage a
  list of relationships.
- **No new stats:** warmth, favours and clashes already hold rivalry, friendship, debt and grudges.
- **Exploits to watch:** favour loops between the player and one friend (each favour costs the asker warmth when the
  answer is no, and a recommendation only helps when the friend fits the part); courting every executive (each
  lunch costs a quarter's time); packaging spam (an agent only packages clients on the same shortlist).

## 6. Order

0. **Choices land on people** (§2a). Every past choice writes to the people it involved. Everything after builds
   on this record.
1. **Named rivals.** Lost parts and award races name who won and why; repeated losses build a visible clash. Uses
   the casting score, `passed_role`, award clashes.
2. **Contacts act on the player.** Favours called in, recommendations both ways, freeze-outs. Uses edges, the favour
   action, `roleAppeal`, the inbox.
3. **Writers and directors bring projects.** Uses `backersFor`, `willingWriters`, development projects, the inbox.
4. **Studio trust belongs to people.** Executives carry it; NPCs get it by the same rule. Uses edges and
   `evaluateDirectorFriction`.
5. **Agents advise and package.** Uses `deals.ts` and the casting score.
6. **Studios court, bid and campaign.** Uses the deal options, the sale rule and `Campaign`.
7. **Companies reach the player** with companies-plan phases 2–5.

Each step ships with tests for the new choice, a playtest through the play MCP from the player's chair, and a
200-year trends run so the world still holds.

## 7. Open questions

- How much of other people's deciding should the player see? This plan: only what reaches them through people they
  know, plus the trades.
- Should rivals be assigned, or only grow out of who keeps meeting the player? This plan: they grow.
- Step 4 changes how studio trust is stored. Is moving it onto executives worth it before the other steps?
