# Playtest 02: Longevity (The Run)

Seed 102, small size. Child-star start: Declan Bose. Goal: keep working past 70.
Game folder: `games/2026-12-04-declan-bose-102-2`.

## Result

- Life ended at age 90 (2098). The game ended on age, not death.
- The Run: 4 of 4. Milestones: 5, 15, 25 years with a real part, then "a real part after 65."
- Working years: 66. Still getting parts at 89.
- Final standing: a star, movement "fading". Peak money $86.6M, ended at $87M.
- Honours: 1 win, 2 nominations, 4 other honours. Best notices averaged 77.
- Franchise: led one to 6 films.

## What I chased

Every choice was aimed at keeping parts coming. I took most offers, usually the full fee.
I turned down almost all studio directing offers to stay on the acting track.
Notes: took the note most times. Carried struggling costars. Offered discoveries to directors.
Prep: table work almost every time. Campaigned only once, with "let the work speak."

## Where it was hard

- The early years were slow. Credits ran small and mostly supporting.
- The 60s and 70s brought a steady stream of parts, so The Run was never really at risk.
- Late-career offers kept coming, but many were small: an $8K indie at 89, a $134K supporting part.
- Passing on offers sent the parts to others. The obituary lists 12 passed parts, most went to other actors.

## Friction and issues

1. **Stale inbox after answer.** Several parallel `answer` calls returned an inbox that still
   showed answered items. Some later failed with "no such inbox item." Fix: advance once
   after a batch of answers before retrying.
2. **Game id changed after a restart.** After a usage-limit reset, `g2` was gone
   ("no game g2; active: none"). `list_games` found the folder, and `load_game` brought it back
   as `g1`. Callers must re-read the id after load.
3. **Life kept going past a booked film.** At age 89, a part was accepted for Q1 2099
   (The Southern Racket). The game ended at age 90 before it started, and the film still
   reported a recast. The end-of-life rule does not stop bookings that run past 90.
4. **Missed check-in.** I missed the age-42 parent check-in and sent one at 50 instead.

## Obituary summary

> Declan Bose, born 2008, died 2098 at age 90. The Run: "They got everything they came for."
> A star for most of the career. 66 working years. Money: $87M.

## Verdict

The Run is reachable in a small world with steady acting offers. It is not a dead end.
The late game gives little challenge, and the booking-past-death case needs a fix.
