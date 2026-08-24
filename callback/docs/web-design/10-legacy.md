# 10 — LEGACY

What a run leaves behind. Short document, high stakes: this is the screen a player remembers.

## Filmography — reachable throughout, not only at the end

`filmography_status()` and `directed_filmography_status()` are available at any point. They are the
answer to "what have I actually done," and in a game measured in decades that question gets asked
often.

Presented as a career, not a table: grouped by era, franchises threaded together across
installments, with each entry carrying its critic and audience bands, ROI band, and gross. Series
and animated work are marked as what they are.

The player should be able to see the **shape** of their career at a glance — the run of hits, the
wilderness years, the late-career pivot.

## The obituary

`obituary_summary()`. The engine computes more than the current client shows, and everything it
computes is emotionally load-bearing:

| Field | What it means |
|---|---|
| `credits` | What you made. |
| `declined` | **What you turned down, and what became of it.** |
| `kept` / `lost` | Relationships that survived the career, and those that didn't. |
| `collaborators` | Who you worked with most — computed every run. |
| `best_hidden_performance` | Your best work that nobody noticed. |

### `declined` is the heart of it

The engine tracks every role you passed on and resolves each in the world without you. At the end
it can tell you the film you didn't make was a hit, or wasn't.

This is the single most affecting piece of data the game produces, and it deserves the most space
on the final screen. Not a list — a reckoning: *"A war film you passed on in your thirties made
someone else a star."*

### `best_hidden_performance` is the second

The engine separately tracks the best performance you gave in a film nobody watched. That is the
`_sim_policy_shared.py` trade made visible at last: every scene where you matched the director
instead of taking the moment.

### Callback to the Origin

The Origin (03) produced a summary sentence — who this person was at twenty-two. The obituary
closes on it, set against what actually happened.

That is the Connection pillar operating across an entire run, and it is the reason the Origin is
worth redesigning at all.

## Framing

The obituary is prose, not a stat dump. Bands and counts are the raw material; the screen's job is
to make a life out of them.

One rule: **it must not editorialize about whether the career was good.** It reports. A player who
made ten flops and kept every friendship should be able to read that as a triumph if they want to,
and the game should not argue.

## Engine impact

**None.** `obituary_summary()` already returns every field named here; `collaborators` was wired
this cycle. The work is entirely presentation.
