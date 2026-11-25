# 06 — PLAYTEST CRITIQUE (2026-11-20)

A first-time-player playtest of the web UI (`web/`), plus engine probes. Two independent passes:
one hand playthrough in the browser, and a critic agent that played three careers through the
JSON API and simulated about 70 more. Finding IDs (A1, B3, E2…) are the critic's and are reused
by `../design/open-calendar-redesign.md`.

This file records what a player experiences. It changes no rule. Fixes that change outcomes go
through the redesign doc and the `.planning` pipeline, not straight into the engine.

## The numbers a player feels

| Finding | Measured |
|---|---|
| Year 1 with no offer at all | 47–63% of seeds per background; 43–57% still empty after "push harder" |
| Years with no role, no agent | 67% of all years; median longest dry spell 11 years, worst 33 |
| Agent signed vs. not | 55 vs. 22 roles per career; 10 vs. 43 empty years |
| Rolodex check-ins | no measurable effect on a career |
| Final Standing, no Leverage | 48 of 48 careers end "an unknown" |
| Final Standing, Leverage every year | 8 of 16 end "an unknown"; best peak "in demand" |
| "Sought after" or "a star" reached | never, in about 70 careers |
| Standing band changes per career | about 4 in 68 years |
| Awards prompt / deal fork / holdout | 0% / 0% / 1% of 1,043 films |
| Release request overruled | 65% |
| Obituary "Roles turned down" | 1,707–8,611 (counts auditions never offered) |

## A. How the game is introduced

- **A1 (major).** The first hub says "a working actor" with zero credits. After an empty year the
  first Reckoning says "You've slipped to an unknown." The player is punished for nothing they did.
- **A2 (blocker).** About half of first years open on "Nothing came through" and "27 auditions went
  nowhere this year". The player auditioned for nothing. ux/01 promises the first session opens on
  "the player's first offer, non-union"; part-04 §4.0 only makes non-union listings likelier. The
  two documents disagree.
- **A3 (major).** The tabs (Career, Rolodex, Leverage, Trades) are never introduced, and their
  buttons quietly spend a quarter of the year.
- **A4 (minor).** "Step behind the camera" is on the hub at 22 with no credits.
- **A5 (minor).** A "Seed: random" field. Background cards lack ux/01's "Starts with / Short of".
- **No goal.** Ambition ("What your obituary will measure you against") changes nothing in play.
  The player never sees money, a list of their films, or progress toward anything.

## B. The core loop

- **B1 (blocker).** The biggest decision in a career, signing an agent, is a hidden tab button.
- **B2 (blocker).** No goal and no scoreboard: ambition is inert, money is invisible (net worth
  reached −$1.9M with no word), Prize players never see an awards prompt.
- **B3 (major).** Standing barely moves; the Reckoning says "Still an unknown. The town hasn't
  changed its mind about you." about 60 times a career.
- **B4 (major).** The shoot is the same screen three times with no story, no feedback between
  scenes, and a carrying dial ("Energy carries this one") that is never explained. The read moves
  critics about 2 points; "Match it" dominates.
- **B5 (major).** The release ask is a request the studio overrules 65% of the time.
- **B6 (major).** The rating fork appears on 47% of films, without naming either rating.
- **B7 (major).** Dry years cost three clicks of nothing each. The game runs to 90 against a
  "22 to 82" tagline.
- **B8 (minor).** Directing's default order ("Take it to market") is its worst one.
- **B9 (minor).** The Rolodex never pays off; the obituary shows 0 relationships kept and lost.
- **The year is a script, not a life.** Board → deal → prep → shoot → release → Reckoning, in that
  order, every year. Open quarters after a role can't be used, though the engine allows a second
  role. Nothing comes to the player from the people they know.

## C. Screens

- **C1.** "You passed. 37 films went to someone else." after a board with no offers.
- **C2.** Offer cards: the "why this role" line contradicts itself ("…someone you haven't really
  met. They asked for you."); quarter dots have no words; fees mean nothing with no bank balance.
- **C3.** Career tab: "Drama, the leading hero" at 22; "Same lane, in a row: 5" beside "Hard to pin
  down"; no filmography.
- **C4.** Hub: "You are, at heart, Conservatory." forever; "quarters on set" when they were spent
  in the Rolodex; three equal buttons where one mis-click ends the year.
- **C5.** Release: an auction toggle for a bit part.
- **C6.** Rolodex: eight strangers × four verbs; the result prints at the top of the list.
- **C7.** Reckoning lists directed films, never the acting film.
- **C8.** Obituary: the turned-down count; "A action film"; "They left an unknown" after 34 credits.
- **C9.** Skip ahead: plays with the CLI auto-policy, makes you a director, never signs an agent,
  and throws away what happened.
- **Contrast.** `--ink-faint` on the background is about 3.6:1, under WCAG AA for 11px text.

## D. Cut from the UI

The Seed field and Skip ahead (dev only); "Work it dial by dial"; the auction toggle; the release
ask below star level; the rating fork without studio pressure; the turned-down count; the early
directing button. Shipped as quick task 261120-hjg.

## E. Engine and Session findings (for the redesign / `.planning`)

- **E1.** Standing starts "working" for every background and decays in an empty year.
- **E2.** Agent tier should advance automatically at `end_year()` (simplification review §5).
- **E3.** Ambition must count: progress on the hub, a verdict in the obituary (§0.4).
- **E4.** Awards, approvals and bonuses fire 0%; the top two Standing bands are unreachable; the
  board ignores Standing.
- **E5.** Directing momentum bands don't track greenlight odds.
- **E6.** `decline_board()`, `accept()` and the obituary count listings never offered as
  declined. `accept()` sets `_actor_quarters_this_year` instead of adding to it
  (`simulation/session.py:556`), refunding quarters already spent. One film per year is enforced
  only in the browser.
- **E7.** The release summary has no cause fields (prep, read, director, studio) for the Reveal.
- **E8.** `MAX_AGE` 90 vs. the "22 to 82" tagline.
