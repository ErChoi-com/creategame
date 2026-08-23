# Callback — Player Guide

Callback is a text-based Hollywood career simulator. You play an actor (and, once you're
ready, a director too) across decades of roles, relationships, and money — chasing whatever
kind of career you decide "success" means before you even start.

## Running it

From the repository root:

```bash
python3 -m callback.engine.simulation.cli
```

That's the interactive game — it will ask you questions and wait for your answers. At any
prompt, typing something that isn't one of the listed options doesn't just silently fall back —
the game tells you what it heard and what it's doing instead, so you're never left wondering why
your input didn't register.

Run `python3 -m callback.engine.simulation.cli --help` any time for a quick reminder of all of
this. The flags:

```bash
python3 -m callback.engine.simulation.cli --auto              # self-playing demo, no input needed
python3 -m callback.engine.simulation.cli --auto --seed=42     # same, with a specific random seed
python3 -m callback.engine.simulation.cli --years=10           # stop after 10 in-game years
python3 -m callback.engine.simulation.cli --help               # usage reminder
```

`--auto` picks the first/default option at every prompt and prints the whole run — a fast way
to see what a career looks like end to end before you play one yourself. Every prompt shows its
default in the input line (e.g. `Choose: -> 1`); in interactive mode, just pressing Enter takes
that default, so you can play as loosely or as carefully as you want.

`--seed=N` reruns the exact same career for a given number — useful for comparing two different
choices against identical circumstances. `--years=N` caps the run early (default 40) — handy for
a quick look without committing to a full career.

The game runs for up to 40 in-game years (or however many `--years` sets), or until your
character dies/retires (see **The Obituary** below), whichever comes first.

The game colors its section headers and big moments (a greenlight, an award win) when it
detects a real terminal — it automatically prints plain text instead when output is piped to a
file or a script, or if you set the `NO_COLOR` environment variable.

---

## 1. Character Creation

You pick two things, once, at the very start:

**Background** — where you're starting from. This shapes your starting Attributes and
resources, not your ceiling:
- **Conservatory** — trained, but broke and unknown.
- **Discovered** — a manager and momentum, but no real technique yet.
- **Regional stage** — years of range, but no union credits, and you're not young anymore.
- **Family money** — the rent's solved, but the room can tell.

**Ambition** — what your obituary measures you against at the end of the run. It doesn't gate
anything you can do; it's a lens on how the story reads, not a restriction on how you play:
- **The Work** — craft for its own sake.
- **The Prize** — awards.
- **The Fortune** — money.
- **The Run** — a long, sustained career.
- **The Franchise** — building/holding a franchise.
- **The Voice** — a distinct creative identity (Legibility/Signature).

---

## 2. The Season Loop (Acting)

Every year, you get one menu: **work on acting**, **work on directing** (once unlocked — see
§4), or call it a year. You can do *both* acting and directing in the same year if you want —
they no longer compete for the same calendar slot.

A full acting turn walks through these screens, in order:

### The Offer Board
A list of film/series roles you're being offered or could audition for — genre, billing tier
(lead/supporting/bit/extra), budget, your fee, which studio, and real signals: demand, buzz,
whether you know the director, and how many of your 4 quarters this year it'll cost you.
Studios differ in identity — an indie house bets on festivals with no marketing budget, a
blockbuster machine spends huge and scales with size, a streamer pays flat with no theatrical
release, a prestige house campaigns for awards season.

Every listing on the board is a real choice — nothing is hidden. Some are straight-up offers you
can accept outright; the rest are marked **[AUDITION]** — you have to try for them, and it's a
real attempt, not a guarantee. Pick one to audition and you choose *how* to play it:

- **Read it straight** — your usual self, reputation and all. The baseline: your Standing, your
  Fit for the part, your attributes, and any relationship you have with the room, all counted.
- **Ask for a screen-test** — no name attached, just the work. Your reputation doesn't count at
  all here; you're leaning entirely on craft, fit, and whatever relationships you've built. A
  real edge if you're still building a name — reputation wasn't helping you anyway. Nothing
  extra for an established star, since Standing *was* their edge.
- **Have your agent make the call** — trade a personal shot for their leverage. A real, doubled
  version of the pull your agent's tier already gives every listing, at a real cost: it counts as
  an extra ask against this year's fatigue, same as if you'd applied twice in a row.

Landing an audition doesn't accept the role for you — it just turns that card into a normal offer
you can then take (or pass on) like any other. Missing one means it's gone for the year.

You can also keep generating more listings, or pass on everything. Some roles are franchises
(sequels are tagged), some are adaptations (novel/comic/toy line/etc, each with its own built-in
audience and "the book was better" risk), some are series (locks in multiple episodes), some are
animated.

### The Deal
Once you've landed a role, you negotiate: take the full fee, or take less in exchange for real
say (script + co-star approval). If your Standing clears the bar, you can also push for a
box-office bonus (first-dollar gross, rarer but pays regardless of profit, vs. net points, more
common but only pays once the film is actually profitable) — and, on an animated franchise part
with enough weight behind you, a real merchandising royalty on top.

### Prep, Director, Scene Partner
Choose how you prepare (table work, physical work, etc.), optionally call in a favour to
request a specific director, and pick who you're playing scenes off of and how you play it
toward them (match, hold back, go big, play against).

### The Shoot
Three scenes (six for a series — three for the premiere, three for the finale). For each one,
one question: how do you play it against your scene partner — match it, hold back, go big, or
play against it? That single read shapes everything about how the scene comes together. This is
where your actual performance gets built — and you won't find out how it landed until reception.

### Rating
Only comes up on a genuine borderline film: cut for the friendlier rating, or release as shot.

### Release Strategy
Your *request* to the studio — Wide, Limited, Festival, Streaming, or Shelved — not a
guarantee; the studio has the final say, weighted by how much they trust you and how big a star
you are. If it ends up going to streaming or festival, you'll see the real competing bids and
pick which one to take (a festival sale might not even pay out until the following year — you
can track it in the pull menu, see §3).

### Post & Release / Awards
The results: critic and audience reception, box office (with a week-by-week breakdown), your
negotiated bonuses if any, and — if the work got noticed — a chance to run an awards campaign in
whichever category actually fits (Lead Drama, Lead Comedy, Supporting, Ensemble, Breakthrough,
Genre Excellence, Voice Performance). Supporting has a real, risky option: campaign a lead
performance as Supporting for better odds — if you get caught, it becomes a story, not just a
loss.

### Strikes

Industry grievance builds quietly in the background every year. When it boils over, a guild-wide
strike hits — you'll be asked once, right at that year's Reckoning, where you stand: hold the
line (goodwill with every director/producer/casting director you know), sign an interim deal
(neutral, no lasting mark either way), or cross the line and keep working (real money now, real
and sometimes permanent grudges later). It runs its course over the next few quarters regardless
of what you pick — the choice is about who remembers, not about ending it early.

---

## 3. Between Offers — the Pull Menu

Before each year's offer board, you get a choice: see this year's offer, or check in on
everything that isn't the offer board itself. Opening it costs nothing — it's a menu of topics
you check on demand, not a wall of everything at once — and checking in never spends a quarter
unless you act on something specific inside it (going quiet spends the rest of the year
deliberately). The moment you open it, you'll also see a one-line read on your current type
(Legibility, and what genre/archetype you're known for) before picking a topic. The topics:

- **Rolodex** — check in with someone you know to build the relationship.
- **Leverage** — your agent tier, scarcity, this year's application fatigue, pushing to advance
  to a better agency tier if you qualify, and going quiet for the year (skip this year's offer
  deliberately, banking Scarcity for a better one when you come back).
- **Business** — everything money- and franchise-shaped: pending festival sales (films sold to
  an outside buyer that haven't opened yet), the franchises you're part of, spin-off potential,
  platform expansion (pushing a quiet Limited/Festival hit wider), future terms on a signed
  multi-picture deal (and walking away early), merchandising royalties, studio/director
  relationships, and deliberately cutting your own spending floor (real Affection cost, protects
  savings from a future bad year).

You can check as many or as few of these as you want in one sitting — picking a topic opens it,
then drops you back at the same menu so you can check another, or head back to your offer.

---

## 4. Directing — the Second Career

Directing unlocks the moment you choose to step behind the camera — no prestige gate. It runs
on its own stat block (Vision, Command, Craft, Taste, Efficiency) completely independent of
your acting Standing, and shares the calendar with acting rather than competing for it.

Once you're directing, you get up to 4 quarters a year to spend across your slate (up to 4
projects at once):

### Pitching a project
Original idea, or — once you have the history for it — a **sequel** to a franchise you're
part of, a **reboot** of a retired one (a real ask; the studio can say no), or a **spin-off** of
a franchise you're indispensable enough in. You pick genre (locked to the property for a
sequel/reboot/spin-off), budget tier, whether it's animated, and whether you're going fully
independent (self-financed — no studio, no development runway, resolves on your very next
action). For a sequel, you also decide what happens to the returning cast: keep them, recast,
or write them out.

You also set your defaults up front — script notes, release ask, marketing push, casting
choice, shoot style, and your Signature (visual style / tonal register / thematic focus,
defaulting to whatever you're already known for — picking something else is a deliberate
register-break gamble).

### Development Hell
Each quarter, pick which project in your slate gets your attention this quarter, and what you
do with it: rewrite the script, attach someone (a star for real bankability, a genre-fit pick to
ease financing, or a reliable studio favorite), cut the budget, find a new financier, take it to
market, self-finance it outright, put it in the drawer, call in a Rolodex favour, or option an
adaptation (pick the source type — novel, comic, toy line, etc. — and how aggressively you
license it).

You can also push a project's deal for a real box-office bonus, same trade the acting side
offers — your fee down to the studio's floor, for a shot at first-dollar gross or net points.

### The Shoot
Once a project greenlights, it starts shooting on its own real calendar — it does **not**
resolve the instant it's greenlit. You'll see "cameras rolling, N quarters left," and the actual
result (reviews, box office, your fee) lands later, reported as **"A FILM WRAPS"** at the start
of whichever year it actually finishes.

### Hire offers
Occasionally a studio calls with a real offer: skip development hell entirely for this one, at
the cost of the studio holding final cut by default.

---

## 5. The Obituary

When the run ends (40 years, or your character's story concludes), you get the obituary: how
many roles you played, what became of the ones you turned down, how many relationships you kept
versus lost, and your best hidden performance — a film nobody quite noticed that was secretly
some of your best work.

---

## Tips for a first run

- **You don't have to accept every offer.** Passing is a real choice, not a failure state — the
  role still gets made with someone else, and you'll see what happened to it.
- **Watch your Legibility.** Staying in one lane builds real recognition, but going too long in
  it invites a type-break tax; a deliberate departure that lands is worth a real reinvention
  bonus.
- **A franchise is leverage, not just a payday.** Building real indispensability in one opens
  holdouts, spin-offs, and (once you're directing) sequels and reboots on your own terms.
- **Directing and acting share your attention, not your identity.** Your director stat block
  never reads your acting Standing — you're building two separate reputations in parallel.
- **The pull menu is free to check.** It costs nothing to open between offers; only acting on
  something (going quiet, cutting your floor, walking from a deal) spends anything real.
