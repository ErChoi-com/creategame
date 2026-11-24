#!/usr/bin/env python3
"""A terminal-playable prototype following design/ux/'s exact screen flow: character creation
(ux/01), the hub (ux/02), and the season loop (ux/03) — Offer Board -> the Deal -> Prep -> the
Shoot -> Post & Release -> the Reckoning -> the pull menu (Rolodex/Leverage/Trades, ux/04).

This file imports exactly one thing from the engine: simulation.session.Session. Every hidden
number it shows the player is already a plain string or number Session handed it — no formula,
dataclass, or internal constant from actor/, rolodex/, leverage/, life/, or world/ appears here.
That boundary is the point: a UI only ever needs to know what Session's methods return, never how.

Every screen transition prints through print_header()/print_section() rather than a hand-rolled
divider — one consistent visual grammar (clig.dev's own "bold headings and whitespace to aid
scanning") instead of an ad-hoc mix of '===', '---', and bare capitalized text. Color follows the
same source's rule: on only for a real terminal, off for NO_COLOR/TERM=dumb/a piped run, so a
redirected --auto log stays identical plain text either way.

    python3 -m callback.engine.simulation.cli            # interactive
    python3 -m callback.engine.simulation.cli --auto      # self-playing demo, no input needed
"""
from __future__ import annotations

import os
import sys

from callback.engine.simulation.session import QUARTERS_PER_YEAR, Session


def _color_enabled() -> bool:
    """clig.dev's own rule: color only when stdout is a real terminal, never NO_COLOR, never
    TERM=dumb — a run piped to a file or a CI log gets the same plain text it always did."""
    if os.environ.get("NO_COLOR") is not None or os.environ.get("TERM") == "dumb":
        return False
    try:
        return sys.stdout.isatty()
    except (AttributeError, ValueError):
        return False


_COLOR = _color_enabled()
_STYLE_CODES = {"bold": "1", "dim": "2", "green": "32", "red": "31", "yellow": "33", "cyan": "36"}


def _style(text: str, *styles: str) -> str:
    if not _COLOR:
        return text
    codes = ";".join(_STYLE_CODES[s] for s in styles)
    return f"\033[{codes}m{text}\033[0m"


def print_header(title: str) -> None:
    """The top-level divider — once per year, and the obituary. Bold + cyan, always the same
    shape and always with a blank line ahead of it, so it reads as a single learnable landmark
    rather than one more line of text."""
    print(_style(f"\n=== {title} ===", "bold", "cyan"))


def print_section(title: str, *, tight: bool = False, indent: str = "  ") -> None:
    """A screen-level divider inside a turn (Offer Board, the Deal, the Shoot, the pull menu's
    own sub-sections, ...) — one consistent visual weight instead of the old mix of bare text,
    '---', and ad-hoc capitalization, and one place that owns the blank-line decision instead of
    every call site hand-building its own prefix.

    tight: True for a section that continues directly off the line before it — Prep, Rating, and
    Release Strategy are all beats of the SAME unbroken turn, not separate stops, so they stay
    close together. False (the default) opens with a blank line, marking a real transition (a new
    pull-menu topic, a new directing quarter, a new act of the turn).
    indent: two spaces for everything nested under a turn already in progress; pass "" for the
    one screen that opens a turn at the top level (the Offer Board itself)."""
    lead = indent if tight else f"\n{indent}"
    print(lead + _style(f"--- {title} ---", "bold"))


def prompt(msg: str, auto_default: str, auto: bool) -> str:
    if auto:
        print(f"{msg} -> {auto_default}")
        return auto_default
    try:
        val = input(f"{msg} ").strip()
    except EOFError:
        return auto_default
    return val or auto_default


def choose(options: list[tuple[str, str]], msg: str, auto_default_index: int, auto: bool,
           *, compact: bool = False) -> str:
    """compact: a self-playing run that has already shown this menu once prints nothing for it —
    the offer board re-asks hundreds of times a year (keep looking, audition after audition), and
    re-listing every option each pass made one --auto run ~75,000 lines long. The caller prints a
    one-line summary instead."""
    if auto and compact:
        return options[auto_default_index][0]
    for i, (_, label) in enumerate(options, 1):
        print(f"    {i}. {label}")
    default = str(auto_default_index + 1)
    pick = prompt(msg, default, auto)
    if pick.isdigit() and 1 <= int(pick) <= len(options):
        return options[int(pick) - 1][0]
    if not auto and pick != default:
        # A real typo/garbage answer, not just Enter-for-default — say so, rather than silently
        # picking the default and leaving the player wondering why their choice didn't register.
        print(f"    (\"{pick}\" isn't one of the options above — going with {default}. {options[auto_default_index][1]})")
    return options[auto_default_index][0]


def character_creation(session: Session, auto: bool) -> None:
    print("\nYou do not control whether the film is good.\n")
    print("BACKGROUND")
    bg_options = [(k, f"{name} — {tagline}") for k, name, tagline in session.background_options()]
    bg_key = choose(bg_options, "Choose:", 0, auto)

    print("\nAMBITION — this decides what your obituary measures you against; it gates nothing.")
    amb_key = choose(session.ambition_options(), "Choose:", 0, auto)

    print(f"\n{session.start(bg_key, amb_key)}\n")


def _franchise_tag(o: dict) -> str:
    n = o.get("installment_number", 0)
    if n >= 2:
        return f"  [SEQUEL — Part {n}]"
    if n == 1:
        return "  [NEW FRANCHISE]"
    return ""


def _genre_label(o: dict) -> str:
    """design/part-09 §9.2 — a hybrid listing reads as "Sci-fi Horror," not just its primary
    genre; a plain listing (secondary_genre absent or None, every non-hybrid caller/test fixture)
    is unaffected."""
    secondary = o.get("secondary_genre")
    if secondary:
        return f"{o['genre'].title()}-{secondary.title()}"
    return o["genre"].title()


def _medium_tag(o: dict) -> str:
    """v31 — is_animation/project_type/n_episodes were already surfaced by Session for every
    listing (simulation/session.py's own _listing_extra_fields) but never actually rendered here —
    the offer board couldn't tell a player "this is an animated series" even though every field it
    needed was already sitting in the dict. "Animated Series" combines both tags into one reading
    rather than printing "[ANIMATED]  [SERIES]" as two separate, disconnected brackets."""
    is_animation = o.get("is_animation", False)
    is_series = o.get("project_type") == "series"
    if is_animation and is_series:
        label = f"ANIMATED SERIES — {o.get('n_episodes', '?')} EPISODES"
    elif is_series:
        label = f"SERIES — {o.get('n_episodes', '?')} EPISODES"
    elif is_animation:
        label = "ANIMATED"
    else:
        return ""
    if o.get("project_type") == "series" and o.get("series_renewable"):
        label += ", RENEWABLE"
    return f"  [{label}]"


def _listing_tags(o: dict) -> str:
    tag = _franchise_tag(o)
    tag += _medium_tag(o)
    if o.get("source_material"):
        pop = o.get("source_material_popularity")
        pop_tag = f", {pop}" if pop else ""
        # v31 — every pre-existing source type (novel/comic/true_story/video_game/stage) starts
        # with a consonant sound, so "A {TYPE}" never needed an article check before; the new
        # cross-medium ANIMATED_ORIGINAL type does.
        article = "AN" if o["source_material"][:1].lower() in "aeiou" else "A"
        tag += f"  [ADAPTED FROM {article} {o['source_material'].replace('_', ' ').upper()}{pop_tag}]"
    if o.get("guaranteed"):
        tag += "  [GUARANTEED — your deal/spin-off]"
    return tag


def _print_listings(listings: list[dict]) -> None:
    """design/ux/03-the-season-loop.md §1 — every listing that's a real choice (an outright offer,
    or a real audition to try for) earns the full card; the only thing rolled up into a single
    line is a listing that's genuinely dead — an audition already attempted and missed. Nothing
    actionable is ever hidden behind a count."""
    actionable = [o for o in listings if o["available"] or o["can_audition"]]
    for o in actionable:
        fee = f"  (your fee: ${o['fee_millions']:.2f}M)" if "fee_millions" in o else ""
        tag = "  [AUDITION — not offered outright]" if o["can_audition"] else ""
        print(f"  [{o['index'] + 1}] {_genre_label(o)} · {o['billing']} · ${o['budget_millions']:.2f}M film{fee} — "
              f"{o['studio_name']}{tag}{_listing_tags(o)}")
        print(f"       {o['studio_tagline']}")
        # §4.4 v17 — the offer board's own new signals: real, but never a raw number.
        director = o.get("director") or {"known": False}
        director_line = (
            f"director: {director['id']} ({director['relationship']})" if director["known"]
            else "director: unfamiliar"
        )
        franchise_scale = o.get("franchise_scale")
        franchise_tag = f"  ·  {franchise_scale}" if franchise_scale and franchise_scale != "not a franchise" else ""
        # v31 — quarters_required was already computed and hidden in the dict (actor.offers.
        # quarters_for_role, visible to Session since the multi-role-per-year addition) but never
        # printed — a player choosing between a quick animation gig and a slow tentpole shoot
        # couldn't see that tradeoff before accepting, only discover it after.
        quarters = o.get("quarters_required")
        quarters_tag = f"  ·  costs {quarters}/4 quarters this year" if quarters is not None else ""
        print(f"       demand: {o.get('demand_band', '?')}  ·  buzz: {o.get('buzz_band', '?')}  ·  {director_line}{franchise_tag}{quarters_tag}")
    dead_count = len(listings) - len(actionable)
    if dead_count:
        print(f"  (+{dead_count} more — auditioned and missed, nothing left to act on there)")


def _board_summary(tally: dict, n_listings: int, auto: bool) -> None:
    """One line standing in for the per-audition/per-pass chatter a self-playing run skips."""
    if auto and (tally["auditions"] or tally["looked"]):
        print(f"  (self-play: kept looking {tally['looked']}x to {n_listings} listings, "
              f"{tally['auditions']} audition(s), {tally['landed']} landed)")


OFFER_BOARD_HARD_CAP = 200  # a safety valve, not a design cap — see generate_more_listings()


def offer_board_screen(session: Session, auto: bool) -> int | None:
    listings = session.offer_board()
    print_section(f"THIS YEAR'S OFFER BOARD ({len(listings)} listings)", indent="")
    _print_listings(listings)

    first_pass = True
    tally = {"auditions": 0, "landed": 0, "looked": 0}  # --auto summary, see _board_summary()
    while True:
        actionable = [o for o in listings if o["available"] or o["can_audition"]]
        can_keep_looking = len(listings) < OFFER_BOARD_HARD_CAP
        options = []
        for o in actionable:
            label = f"{_genre_label(o)} ({o['billing']}, {o['budget_millions']:.2f}M) — {o['studio_name']}{_listing_tags(o)}"
            options.append((str(o["index"]), f"Audition for: {label}" if o["can_audition"] else label))
        if can_keep_looking:
            options.append(("__more__", "Keep looking — generate more listings"))
        options.append(("__skip__", "Pass on everything this year"))
        options.append(("__director__", "Click on a director for more on them"))
        # default to "keep looking" if nothing's on yet and there's still room to look
        default_index = 0 if (actionable or not can_keep_looking) else len(options) - 3
        pick = choose(options, "  [A]udition/accept which one, keep looking, or skip?", default_index, auto,
                      compact=not first_pass)
        first_pass = False

        if pick == "__director__":
            npc_id = prompt("  Whose id? (see 'director: <id>' on a listing)", "", auto)
            if npc_id:
                info = session.director_info(npc_id)
                if not info["known"]:
                    print("    You don't know enough about them yet.")
                else:
                    print(f"    {info['id']} — {info['relationship']}, {info['trust_band']}, "
                          f"{info['projects_together']} project(s) together, net P&L ${info['net_profit_millions']:.1f}M")
            continue
        if pick == "__more__":
            more = session.generate_more_listings()
            print(f"\n  ({len(more)} more listings)")
            if not auto:  # a self-playing run only needs the count; the cards are the bulk of the log
                _print_listings(more)
            listings = listings + more
            continue
        if pick == "__skip__":
            if not actionable:
                print("  Nothing on the board came through this year.")
            _board_summary(tally, len(listings), auto)
            return None

        idx = int(pick)
        chosen = next(o for o in listings if o["index"] == idx)
        if chosen["can_audition"]:
            # design/ux/03-the-season-loop.md §1 — a real attempt, a short resolved beat, not a
            # guarantee: the offer only lands some of the time, and the odds were never shown.
            # How you approach it is a real choice too — see Session.audition()'s own docstring
            # for what each option actually leans on.
            approach = choose(
                session.audition_approach_options(),
                f"  How do you play the {_genre_label(chosen)} audition?", 0, auto,
                compact=tally["auditions"] > 0,
            )
            landed = session.audition(idx, approach)
            chosen["can_audition"] = False
            chosen["available"] = landed
            tally["auditions"] += 1
            tally["landed"] += bool(landed)
            if landed:
                print(f"    You got it — {_genre_label(chosen)} ({chosen['billing']}) at {chosen['studio_name']}.")
            elif not auto:
                print(f"    Didn't land it — {chosen['studio_name']} went with someone else.")
            continue
        if not chosen["guaranteed"]:
            # §16.8 — a real once-only ask before accept() locks the fee in. A guaranteed slot
            # (multi-picture deal/spin-off/renewed series) is a locked term already, not a fresh
            # ask — same gate Session.negotiate_fee() itself enforces.
            stance = choose(
                session.negotiation_stance_options(),
                f"  ${chosen['fee_millions']:.2f}M on the table — take it, or ask for more?", 0, auto,
            )
            result = session.negotiate_fee(idx, stance)
            if not result["landed"]:
                print(f"    {result['message']}")
                chosen["available"] = False
                continue
            chosen["fee_millions"] = result["fee_millions"]
            if stance != "accept":
                print(f"    {result['message']} New number: ${result['fee_millions']:.2f}M.")
        _board_summary(tally, len(listings), auto)
        return idx


def franchise_screen(session: Session, auto: bool) -> bool:
    """Only reachable right after accept()-ing a sequel to a franchise you've built real
    Indispensability in. Returns False if a failed holdout got the part recast out from under
    you — the project doesn't happen this year — True otherwise (including "never came up")."""
    if not session.holdout_available():
        return True
    choice = prompt("  You're indispensable to this franchise now — hold out for more money? [Y]/[N]", "N", auto)
    if choice.upper() != "Y":
        return True
    posture = choose(session.holdout_posture_options(), "  How do you make the ask?", 0, auto)
    result = session.request_holdout(posture)
    if result["paid"]:
        print(f"    They paid — your fee just went up {result['raise_multiplier']}x.")
    elif result["recast"]:
        verb = "recast" if result["exit_type"] == "recast" else "wrote out"
        print(f"    They called your bluff and {verb} the part. You're out of the franchise "
              f"(Notoriety {result['notoriety_delta']:+.1f}).")
    else:
        print("    They didn't budge, but you're still in — proceeding at the original terms.")
    return result["proceeds"]


def _negotiate_bonus_type(session: Session, auto: bool) -> tuple[bool, str]:
    """§6.5 v21 — two real deal shapes, each with its own Standing bar. first_dollar_gross is
    rarer and needs more weight than net_points; a player who clears both gets an actual choice."""
    net_ok = session.box_office_bonus_available("net_points")
    gross_ok = session.box_office_bonus_available("first_dollar_gross")
    if not net_ok and not gross_ok:
        return False, "net_points"
    options = []
    if gross_ok:
        options.append(("first_dollar_gross", "First-dollar gross — paid from dollar one, regardless of profit"))
    if net_ok:
        options.append(("net_points", "Net points — a real share of actual profit, only once the studio's whole"))
    options.append(("none", "No bonus — just the fee"))
    bonus_type = prompt(
        "  THE DEAL: you've got the weight for a real backend point. "
        + "  ".join(f"[{i+1}] {label}" for i, (_, label) in enumerate(options)),
        "3" if len(options) == 3 else "2", auto,
    )
    idx = int(bonus_type) - 1 if bonus_type.isdigit() and 1 <= int(bonus_type) <= len(options) else len(options) - 1
    key = options[idx][0]
    return key != "none", key if key != "none" else "net_points"


def _negotiate_merchandising(session: Session, auto: bool) -> bool:
    if not session.merchandising_available():
        return False
    choice = prompt(
        "  MERCHANDISING — an animated franchise part, and you've got the weight for a real cut of "
        "the toy-shelf royalties. Ask for it? [Y]/[N]", "N", auto,
    )
    return choice.upper() == "Y"


def deal_screen(session: Session, auto: bool) -> None:
    want_bonus, bonus_type = _negotiate_bonus_type(session, auto)
    want_merch = _negotiate_merchandising(session, auto)

    if not session.approvals_available():
        print(f"  {_style('THE DEAL:', 'bold')} standard terms — you're not there yet for approvals.")
        session.choose_deal(False, want_box_office_bonus=want_bonus, bonus_type=bonus_type, want_merchandising=want_merch)
        if want_bonus:
            print(f"    (Box office bonus negotiated — {bonus_type.replace('_', ' ')}.)")
        if want_merch:
            print("    (Merchandising royalty negotiated.)")
        return
    choice = prompt("  THE DEAL: [1] Take the money  [2] Take less, get more say (script + co-star approval)", "1", auto)
    fee = session.choose_deal(choice == "2", want_box_office_bonus=want_bonus, bonus_type=bonus_type, want_merchandising=want_merch)
    if fee is not None:
        print(f"    (Fee cut to {fee:.2f}M — script and co-star approval, yours now.)")
    if want_bonus:
        print(f"    (Box office bonus negotiated — {bonus_type.replace('_', ' ')}.)")
    if want_merch:
        print("    (Merchandising royalty negotiated.)")


def marketing_push_screen(session: Session, auto: bool) -> None:
    choice = prompt("  Lobby the studio for a bigger marketing campaign on this one? [Y]/[N]", "N", auto)
    if choice.upper() == "Y":
        session.request_marketing_push()


def multi_picture_deal_screen(session: Session, auto: bool) -> None:
    """Future terms, not just this project's — offered right after accepting a role, once
    standing clears the bar. Once signed, this studio owes a guaranteed listing every year until
    it's worked off (see Session._guaranteed_listing)."""
    if not session.multi_picture_deal_available():
        return
    choice = prompt(
        "  FUTURE TERMS: this studio would lock in several films with you right now, at a premium "
        "over your quote — take it? [Y]/[N]", "N", auto,
    )
    if choice.upper() != "Y":
        return
    # Every film in the deal pays the same guaranteed floor — the real trade is how long you're
    # locked in for, not the per-film number (leverage.multi_picture_deal.deal_terms's own
    # docstring). More films means more guaranteed total value, but also more years of the trap
    # design/part-09's own §9.6 describes: signed at today's quote, no way to renegotiate early.
    count_str = prompt("    How many films — 2 to 5? More means more total value, but a longer lock-in", "3", auto)
    try:
        film_count = int(count_str)
    except ValueError:
        film_count = 3
    terms = session.multi_picture_deal_terms(film_count)
    print(f"    Preview: {terms['films']} films with {terms['studio_name']} at "
          f"${terms['per_film_budget_millions']:.1f}M each (${terms['total_value_millions']:.1f}M total).")
    confirm = prompt("    Sign it? [Y]/[N]", "Y", auto)
    if confirm.upper() == "Y":
        result = session.sign_multi_picture_deal(film_count)
        print(f"    Signed — {result['films']} films guaranteed with {result['studio_name']}.")


def script_notes_screen(session: Session, auto: bool) -> None:
    if not session.script_notes_available():
        return
    key = choose(session.script_note_options(), "  SCRIPT NOTES — you earned a say. Choose:", 0, auto)
    session.choose_script_note(key)


def director_screen(session: Session, auto: bool) -> None:
    directors = session.available_directors()
    if not directors:
        return
    options = [("__none__", "Let them assign whoever")] + [
        (d["id"], f"{d['id']} ({d['relationship']}) — owes you {d['favour_balance']}, costs "
                  f"{session.DIRECTOR_REQUEST_FAVOUR_COST}"
                  + (f", {d['trust']['trust_band']} ({d['trust']['projects_together']} film(s) together)" if d["trust"] else ""))
        for d in directors
    ]
    key = choose(options, "  WHO'S DIRECTING — call in a favour to request someone specific:", 0, auto)
    if key != "__none__":
        print(f"    {session.request_director(key)}")


def costar_screen(session: Session, auto: bool) -> None:
    costars = session.costar_options()
    if not costars:
        return
    options = [("__none__", "No one worth centring on this time")] + [
        (c["id"], f"{c['id']} ({c['relationship']})") for c in costars
    ]
    costar_key = choose(options, "  SCENE PARTNER — who are you playing off of?", 0, auto)
    if costar_key == "__none__":
        session.choose_orientation(None, "neutral")
        return
    orientation_key = choose(session.orientation_options(), "  How do you play it toward them?", 0, auto)
    session.choose_orientation(costar_key, orientation_key)


def prep_screen(session: Session, auto: bool) -> None:
    print_section("PREP", tight=True)
    key = choose(session.prep_options(), "  Choose:", 0, auto)
    session.choose_prep(key)


def shoot_screen(session: Session, auto: bool) -> None:
    """design/ux/03-the-season-loop.md §4 — one decision per scene ("How do you play it?", the
    same four positions every time), not one per dial. The engine still reads a full Energy/Size/
    Warmth/Tempo mapping (play_scene()'s own contract, unchanged) — the single chosen position is
    just applied to all four dials at once, collapsing what used to be up to 12 prompts per shoot
    into 3, matching the doc's own single-card-per-scene shape."""
    positions = session.position_options()
    dials = session.dial_options()
    for episode_label in session.episode_labels():
        title = f"THE SHOOT — {episode_label.upper()}" if episode_label else "THE SHOOT"
        print_section(title, tight=True)
        for scene_name in session.scene_names():
            position_key = choose(positions, f"    Scene — {scene_name}: how do you play it?", 0, auto)
            session.play_scene({dial_key: position_key for dial_key, _ in dials})


def rating_screen(session: Session, auto: bool) -> None:
    """§5.19 — only a real decision on a genuine borderline film; the studio's own preference
    (a forced cut, or real pressure toward one) is resolved silently inside choose_release() and
    reported on the Post & Release screen, not asked here."""
    preview = session.rating_preview()
    if not preview["cut_available"]:
        return
    print_section(f"RATING — this one's landing right on the line ({preview['band']})", tight=True)
    key = choose(session.rating_cut_options(), "  Choose:", 1, auto)
    session.choose_rating_stance(key)


def release_screen(session: Session, auto: bool) -> dict:
    if session.is_series():
        # §5.18 — a season isn't sold to theaters or shopped for streaming rights after the fact;
        # role.studio (already fixed at offer time) already IS the distribution, so there's no
        # release-strategy question to ask. The strategy argument below is ignored on this path.
        summary = session.choose_release("wide")
        summary["is_series"] = True
        return summary

    # It's a request, not a choice — the studio has the final say (see choose_release's docstring).
    print_section("RELEASE STRATEGY — your request to the studio", tight=True)
    streaming_preview = session.streaming_bid_options()
    if streaming_preview:
        lo = min(b["payout_millions"] for b in streaming_preview)
        hi = max(b["payout_millions"] for b in streaming_preview)
        print(f"    (streaming, roughly: ${lo:.1f}M-${hi:.1f}M, before anyone's seen it)")
    festival_preview = session.festival_bid_options()
    print(
        f"    (festival, if acquired: {len(festival_preview)} plausible buyer(s), up to "
        f"${max((b['payout_millions'] for b in festival_preview), default=0.0):.1f}M)"
        if festival_preview else "    (festival: no real buyers likely — a real risk this one goes unsold)"
    )
    key = choose(session.release_options(), "  Ask for:", 0, auto)

    def pick_bid(bids):
        # Only invoked once the studio's actual decision turns out to be "streaming" — resolved
        # after the film is actually made, so quality already decided who showed up to bid.
        print_section("STREAMING RIGHTS — the finished film draws its own offers", tight=True)
        options = [
            (str(i), (f"{b.studio_name} — puts it up for nothing, you just get your budget back"
                       if b.self_distribute else
                       f"{b.studio_name} — ${b.payout_millions:.1f}M ({b.multiplier}x budget)"))
            for i, b in enumerate(bids)
        ]
        if len(bids) == 1:
            print(f"    Nobody else bit — {bids[0].studio_name} is the only offer on the table.")
        best_index = max(range(len(bids)), key=lambda i: bids[i].payout_millions)
        pick = choose(options, "  Sell to:", best_index, auto)
        return bids[int(pick)]

    def pick_festival_bid(bids):
        # Only invoked once the submission actually clears the acquisition gate — resolved after
        # the single "all reviews land at once" premiere reveal, so quality already decided who
        # showed up to bid, and whether anyone did at all.
        print_section("FESTIVAL ACQUISITION — the finished film draws its own offers", tight=True)
        options = [
            (str(i), (f"{b.studio_name} — keep it and release it yourselves: ${b.payout_millions:.1f}M "
                       "(the real box office, not a guarantee)"
                       if b.self_release else
                       f"{b.studio_name} buys distribution rights — ${b.payout_millions:.1f}M ({b.multiplier}x budget)"))
            for i, b in enumerate(bids)
        ]
        if len(bids) == 1:
            print(f"    Nobody else bit — {bids[0].studio_name} is the only option.")
        best_index = max(range(len(bids)), key=lambda i: bids[i].payout_millions)
        pick = choose(options, "  Sell to:", best_index, auto)
        return bids[int(pick)]

    summary = session.choose_release(key, streaming_bid_selector=pick_bid, festival_bid_selector=pick_festival_bid)
    if summary.get("studio_overruled"):  # a season has no release request to overrule (§5.18)
        print(f"    (You asked for {summary['requested_release']} — the studio went with "
              f"{summary['release_label']} instead.)")
    return summary


DIRECTOR_NOTE_LABELS = {
    "clarity": "the director pushed for clarity",
    "ambiguity": "the director pushed for ambiguity",
    "whole_film": "the director pushed for the whole film",
}


def _print_series_release(summary: dict) -> None:
    print_section(f"POST & RELEASE ({summary['n_episodes']}-EPISODE SEASON)", tight=True)
    print(f"    {summary['studio_name']}")
    print(f"    Your work: {summary['performance_band']}")
    print(f"    Critics: {summary['critic_band']}")
    print(f"    Audience: {summary['audience_band']}")
    if summary.get("rating_band"):
        rating_note = ""
        if summary.get("rating_cut_forced"):
            rating_note = " — the studio forced a cut for it"
        elif summary.get("rating_studio_pressure"):
            rating_note = " — you held the line against the studio's own push for a cut"
        print(f"    Rated: {summary['rating_band']}{rating_note}")
    print(f"    Production budget: ${summary['budget_millions']:.1f}M  ·  "
          f"Marketing: ${summary['marketing_millions']:.1f}M")
    if summary["marketing_push_requested"]:
        print(f"    (Your lobbying for a bigger campaign was "
              f"{'honored' if summary['marketing_push_honored'] else 'ignored'}.)")
    print(f"    License value: ${summary['license_value_millions']:.1f}M (ROI {summary['roi']:.2f}x)")
    print(f"    Retention: {summary['average_retention_pct']:.0f}% average, "
          f"{summary['final_retention_pct']:.0f}% by the finale")
    if summary.get("merchandising_negotiated"):
        print(f"    Merchandising: {summary['merchandising_share_pct']}% royalty")
    if summary["renewable"]:
        odds = f"{summary['renewal_chance'] * 100:.0f}%" if summary["renewal_chance"] is not None else "?"
        if summary["renewed"]:
            print(f"    RENEWED — {odds} odds, and it came through. Locked in for next year.")
        else:
            print(f"    Not renewed ({odds} odds this time).")


def post_release_screen(summary: dict) -> None:
    if summary.get("is_series"):
        _print_series_release(summary)
        return
    print_section("POST & RELEASE", tight=True)
    print(f"    {summary['studio_name']}")
    note_label = DIRECTOR_NOTE_LABELS.get(summary.get("director_note_choice", ""))
    if note_label:
        print(f"    Notes: {note_label} — it's their film to call, whatever you pushed for on top.")
    print(f"    Your work: {summary['performance_band']}")
    print(f"    Critics: {summary['critic_band']}")
    print(f"    Audience: {summary['audience_band']}")
    if "n_episodes" in summary:
        # §5.18 — a season resolves on retention and a license fee, not a box-office run.
        print(f"    Season: {summary['n_episodes']} episodes, {summary['average_retention_pct']:.0f}% average retention, "
              f"license ${summary['license_value_millions']:.1f}M ({summary['roi_band']})")
        if summary.get("renewable"):
            print(f"    Renewal: {'picked up for another season' if summary.get('renewed') else 'not renewed'}")
        return
    print(f"    Release: {summary['release_label']}")
    if summary.get("streaming_buyer"):
        note = "Self-distributed on their own service" if summary["streaming_self_distributed"] else f"Bought by {summary['streaming_buyer']}"
        print(f"    ({note})")
    if summary.get("festival_buyer"):
        note = "Kept it and self-released" if summary["festival_self_released"] else f"Bought by {summary['festival_buyer']}"
        print(f"    ({note})")
    if summary.get("rating_band"):
        rating_note = ""
        if summary.get("rating_cut_forced"):
            rating_note = " — the studio forced a cut for it"
        elif summary.get("rating_studio_pressure"):
            rating_note = " — you held the line against the studio's own push for a cut"
        print(f"    Rated: {summary['rating_band']}{rating_note}")
    if summary["franchise_installment"] >= 2:
        print(f"    Franchise: installment #{summary['franchise_installment']}")
    elif summary["franchise_installment"] == 1:
        print("    Franchise: the first installment — a new one, starting here")
    print(f"    Production budget: ${summary['budget_millions']:.1f}M  ·  "
          f"Marketing: ${summary['marketing_millions']:.1f}M")
    if summary["marketing_push_requested"]:
        print(f"    (Your lobbying for a bigger campaign was "
              f"{'honored' if summary['marketing_push_honored'] else 'ignored'}.)")
    if summary["gross_millions"] <= 0:
        print(f"    Box office: {summary['roi_band']} — never really had one.")
        return
    print(f"    Box office: {summary['roi_band']} — ${summary['gross_millions']:.1f}M gross "
          f"(ROI {summary['roi']:.2f}x)")
    if summary["weekly_gross"]:
        weeks_str = "  ".join(f"Wk{i+1} ${w:.1f}M" for i, w in enumerate(summary["weekly_gross"]))
        print(f"      {weeks_str}")
    if summary.get("box_office_bonus_millions"):
        type_tag = f" ({summary['box_office_bonus_type'].replace('_', ' ')} at {summary['box_office_bonus_share_pct']:.2f}%)" \
            if summary.get("box_office_bonus_type") else ""
        print(f"    Your negotiated bonus{type_tag}: ${summary['box_office_bonus_millions']:.2f}M")
    if summary.get("festival_sale_pending"):
        print(f"    (Sold at the festival — these are the real numbers, but nothing lands until "
              f"it actually opens in {summary['expected_release_year']}.)")


AWARD_CATEGORY_LABELS = {
    "lead_drama": "Lead Performance — Drama",
    "lead_comedy": "Lead Performance — Musical/Comedy",
    "supporting": "Supporting Performance",
    "ensemble": "Ensemble Cast",
    "breakthrough": "Breakthrough Performance",
    "genre_excellence": "Genre Excellence (Sci-Fi/Fantasy/Horror/Action)",
    "voice_performance": "Voice Performance (Animation)",
}


def awards_screen(session: Session, auto: bool) -> None:
    if not session.awards_campaign_available():
        return
    categories = session.available_award_categories()
    if not categories:
        return
    choice = prompt("  That work was noticed. Run an awards campaign? [Y]es/[N]o", "Y", auto)
    if choice.upper() != "Y":
        return
    category = choose(
        [(c, AWARD_CATEGORY_LABELS[c]) for c in categories], "    Which category?", 0, auto,
    )
    fraud_available = category == "supporting"
    attempt_fraud = False
    if fraud_available:
        fraud_choice = prompt(
            "    Campaign it as Supporting when it's really a lead performance — better odds, "
            "real risk if caught? [Y]es/[N]o",
            "N", auto,
        )
        attempt_fraud = fraud_choice.upper() == "Y"
    spend = float(choose(
        [(str(v), label) for v, label in session.campaign_spend_options()], "    How much do you spend?", 1, auto,
    ))
    outcome = session.run_awards_campaign(category, spend_millions=spend, attempt_category_fraud=attempt_fraud)
    print(f"    You spend ${outcome['spend_millions']:.1f}M on the campaign.")
    if outcome["narrative_bonus"]:
        # awards.awards.narrative_bonus — "the comeback," "she's due," a real story the industry
        # is telling about you this season, worth real BuzzScore points either way. Computed every
        # campaign, never once shown.
        sign = "+" if outcome["narrative_bonus"] > 0 else ""
        print(f"    There's a real story around you this season: {sign}{outcome['narrative_bonus']:.0f} points of buzz.")
    if outcome["category_fraud_attempted"]:
        if outcome["category_fraud_caught"]:
            print(f"    The category play got noticed. It's a story now, not just a campaign "
                  f"(Notoriety {outcome['category_fraud_notoriety_delta']:+.1f}).")
        else:
            print("    Nobody called it out.")
    if outcome["won"]:
        # awards.award_win_bonus — a real, one-time Standing bump, applied every win but never
        # named/quantified for the player until now.
        print(f"    {_style('You won', 'bold', 'green')} — {AWARD_CATEGORY_LABELS[category]} "
              f"({outcome['win_bonus_meter'].title()} +{outcome['win_bonus_delta']:.1f}).")
    elif outcome["nominated"]:
        print(f"    Nominated for {AWARD_CATEGORY_LABELS[category]}. Didn't win.")
    else:
        print("    No nomination this time.")


def director_awards_screen(session: Session, auto: bool) -> None:
    if not session.director_awards_campaign_available():
        return
    choice = prompt("  The film was noticed. Run an awards campaign? [Y]es/[N]o", "Y", auto)
    if choice.upper() != "Y":
        return
    spend = float(choose(
        [(str(v), label) for v, label in session.campaign_spend_options()], "    How much do you spend?", 1, auto,
    ))
    outcome = session.run_director_awards_campaign(spend_millions=spend)
    print(f"    You spend ${outcome['spend_millions']:.1f}M on the campaign.")
    if outcome["won"]:
        print(f"    {_style('You won', 'bold', 'green')} — Director "
              f"({outcome['win_bonus_meter'].title()} +{outcome['win_bonus_delta']:.1f}).")
    elif outcome["nominated"]:
        print("    Nominated for Director. Didn't win.")
    else:
        print("    No nomination this time.")


def _pull_rolodex(session: Session, auto: bool) -> None:
    print_section("ROLODEX", tight=True)
    for npc in session.rolodex_summary():
        extra = []
        if npc["shared_projects"]:
            extra.append(f"{npc['shared_projects']} film(s) together")
        if npc["on_loyalty_roster"]:
            extra.append("loyal to you")
        if npc["standing_band"]:
            extra.append(npc["standing_band"])
        extra_str = f" — {', '.join(extra)}" if extra else ""
        print(f"    {npc['id']} ({npc['type']}) — {npc['relationship']}{extra_str}")
    npc_choice = prompt("  Reach out to someone? Enter their id, or blank to skip:", "", auto)
    if npc_choice:
        action = choose(
            [
                ("check_in", "Check in — a light touch, low cost"),
                ("show_up", "Show up for them — a bigger gesture, bigger payoff"),
                ("vouch", "Vouch for them — lends them some of your own standing"),
                ("read_agenda", "Read their agenda and act on it — a real guess, could land or miss"),
            ],
            "    Which kind of gesture?", 0, auto,
        )
        print(f"    {session.interact(npc_choice, action)}")


def _pull_leverage(session: Session, auto: bool) -> None:
    status = session.leverage_status()
    apps = session.application_status()
    print_section("LEVERAGE", tight=True)
    print(f"    Agent tier: {status['agent_tier']}, scarcity: {status['scarcity']}, "
          f"applications this year: {apps['applications_this_year']} ({apps['fatigue_band']})")
    if status["next_tier"]:
        lev_choice = prompt(f"  Try to sign with a {status['next_tier']} agency? [Y]/[N]", "N", auto)
        if lev_choice.upper() == "Y":
            print(f"    {session.try_advance_agent_tier()}")

    quarters_left = session.actor_quarters_remaining_this_year()
    if quarters_left > 0:
        print(f"    This year's free quarters: {quarters_left}/{QUARTERS_PER_YEAR} — "
              f"accepting a role spends the rest of them at once.")
        if session.theatre_season_available():
            theatre_choice = prompt(
                "  Take a season of theatre — 2 blocks, no fee, for real Prestige/Craft and some "
                "Heat cooling off? [Y]/[N]", "N", auto,
            )
            if theatre_choice.upper() == "Y":
                print(f"    {session.theatre_season()}")
                quarters_left = session.actor_quarters_remaining_this_year()
        if quarters_left > 0:
            disappear_choice = prompt(
                "  Go quiet instead — skip this year's offer and bank Scarcity for a better one "
                "later? [Y]/[N]", "N", auto,
            )
            if disappear_choice.upper() == "Y":
                print(f"    {session.disappear()}")

    blacklist_choice = prompt(
        "  Blacklist someone — make sure they never get your leftovers? [id, or Enter to skip]", "", auto,
    )
    if blacklist_choice:
        print(f"    {session.blacklist(blacklist_choice)}")
    recommend_choice = prompt(
        "  Put in a good word for someone instead? [id, or Enter to skip]", "", auto,
    )
    if recommend_choice:
        print(f"    {session.recommend(recommend_choice)}")


def _pull_business(session: Session, auto: bool) -> None:
    """Franchises, deals, and money — everything design/ux/04-the-pull-systems.md's original
    three-tab scope (Rolodex/Leverage/Trades) didn't yet cover, since merchandising, festival
    sales, and multi-picture deals were all added to the game after that doc was written. Grouped
    here rather than bolted onto Rolodex or Leverage, which stay true to the doc's own shape."""
    pending_sales = session.pending_festival_sale_status()
    if pending_sales:
        print_section("PENDING FESTIVAL SALES", tight=True)
        for s in pending_sales:
            franchise_tag = " (franchise)" if s["franchise_id"] else ""
            print(f"    {s['genre'].title()} ({s['billing']}){franchise_tag} sold to {s['buyer_studio_name']} "
                  f"in {s['sale_year']} — releasing {s['expected_release_year']}, critics {s['critic_band']}, "
                  f"audience {s['audience_band']}, projected {s['projected_roi']:.2f}x ROI, "
                  f"${s['projected_gross_millions']:.1f}M gross")

    franchises = session.franchise_status()
    if franchises:
        print_section("FRANCHISES", tight=True)
        for f in franchises:
            if f["exit_type"] is not None:
                # "how's it doing without me" — the audience score frozen the moment you left vs.
                # wherever it's drifted to since, off-screen. Real data that had nowhere to surface.
                print(f"    {f['genre'].title()} ({f['studio_name']}) — {f['exit_type']} in {f['exit_year']}. "
                      f"Audience was {f['audience_score_at_exit']} when you left, now {f['audience_score_now']}.")
            else:
                print(f"    {f['genre'].title()} ({f['studio_name']}) — {f['installments']} installment(s), "
                      f"indispensability {f['indispensability']}, recast cost ${f['recast_cost_millions']}M")
                print(f"      Trailing gross ${f['trailing_gross_millions']}M · property buyout cost "
                      f"${f['buyout_cost_millions']}M{' (studio-owned)' if f['owned_by_studio'] else ''}")

    spinoffs = session.spinoff_options()
    if spinoffs:
        print_section("SPIN-OFF POTENTIAL", tight=True)
        for sp in spinoffs:
            print(f"    {sp['genre'].title()} ({sp['studio_name']}) — indispensability {sp['indispensability']}")
        choice = prompt("  Pitch a spin-off? Enter the franchise's genre, or blank to skip:", "", auto)
        match = next((sp for sp in spinoffs if sp["genre"] == choice), None)
        if match:
            print(f"    {session.launch_spinoff(match['franchise_id'])}")

    if session.is_directing() and session.platform_expansion_available():
        print_section("PLATFORM EXPANSION", tight=True)
        print("    Your last Limited/Festival release earned real notice.")
        expand_choice = prompt("  Push the studio for a wider release? [Y]/[N]", "N", auto)
        if expand_choice.upper() == "Y":
            outcome = session.request_platform_expansion()
            if outcome["granted"]:
                print(f"    {outcome['studio_name']} said yes — an extra ${outcome['extra_gross_millions']:.1f}M gross "
                      f"(${outcome['extra_marketing_millions']:.1f}M more spent getting there).")
            else:
                print(f"    {outcome['studio_name']} passed. It stays where it is.")

    deal = session.multi_picture_deal_status()
    if deal:
        print_section("FUTURE TERMS", tight=True)
        print(f"    {deal['films_remaining']} film(s) left with {deal['studio_name']} "
              f"at ${deal['guaranteed_budget_millions']:.1f}M each")
        break_choice = prompt("  Walk away from this deal early? [Y]/[N]", "N", auto)
        if break_choice.upper() == "Y":
            print(f"    {session.break_multi_picture_deal()}")

    merch = session.merchandising_status()
    if merch:
        print_section("MERCHANDISING", tight=True)
        for m in merch:
            active_tag = "" if m["still_active"] else "  (franchise no longer active)"
            print(f"    {m['franchise_id']} — {m['royalty_share_pct']}% royalty, signed {m['signed_year']}, "
                  f"this year's payout ${m['this_years_payout_millions']:.2f}M{active_tag}")

    studio_rels = session.studio_relations_status()
    if studio_rels:
        print_section("STUDIO RELATIONSHIPS", tight=True)
        for r in studio_rels:
            print(f"    {r['studio_name']} — {r['projects_together']} film(s) together, {r['trust_band']}, "
                  f"net P&L ${r['net_profit_millions']:.1f}M")

    director_rels = session.director_relationship_status()
    if director_rels:
        print_section("DIRECTORS YOU'VE WORKED WITH", tight=True)
        for r in director_rels:
            print(f"    {r['id']} — {r['projects_together']} film(s) together, {r['trust_band']}, "
                  f"net P&L ${r['net_profit_millions']:.1f}M")

    # money_status()'s own docstring: "real money moving with nothing showing the balance it's
    # moving against" — the web app already shows this in its Finances section; the CLI asked the
    # player to enter a new floor blind, with no visibility into their current floor or net worth.
    money = session.money_status()
    print_section("FINANCES", tight=True)
    print(f"    Net worth: ${money['net_worth_millions']:.2f}M  ·  "
          f"Spending floor: ${money['lifestyle_floor_millions']:.2f}M")
    floor_choice = prompt(
        "\n  Deliberately cut your own spending floor — real Affection cost, protects savings from "
        "the next bad year? Enter a new floor in $M, or blank to skip:", "", auto,
    )
    if floor_choice.strip():
        try:
            new_floor = float(floor_choice.strip())
        except ValueError:
            new_floor = None
        if new_floor is not None:
            result = session.cut_lifestyle_floor(new_floor)
            print(f"    Floor cut from ${result['old_floor_millions']:.2f}M to ${result['new_floor_millions']:.2f}M "
                  f"(Affection -{result['affection_cost']}).")


def _pull_filmography(session: Session, auto: bool) -> None:
    """Session.filmography_status()/directed_filmography_status() — "what have I actually done,"
    reachable any time rather than only surfacing at the very end of a run via obituary_summary()'s
    bare count. The web app already has a dedicated screen for this; the CLI never did."""
    acted = session.filmography_status()
    directed = session.directed_filmography_status() if session.is_directing() else []
    if acted:
        print_section("FILMOGRAPHY — ACTING", tight=True)
        for f in acted:
            franchise_tag = " [SEQUEL]" if f["installment_number"] and f["installment_number"] >= 2 else \
                " [NEW FRANCHISE]" if f["installment_number"] == 1 else ""
            print(f"    {_genre_label(f)} · {f['billing']} — critics {f['critic_band']}, audience "
                  f"{f['audience_band']}, {f['roi_band']}, ${f['gross_millions']:.1f}M gross{franchise_tag}")
    if directed:
        print_section("FILMOGRAPHY — DIRECTING", tight=True)
        for f in directed:
            franchise_tag = " [FRANCHISE]" if f["franchise_id"] else ""
            self_financed = " (self-financed)" if f["self_financed"] else ""
            print(f"    Age {f['year']} — {_genre_label(f)} — critics {f['critic_band']}, audience "
                  f"{f['audience_band']}, {f['roi_band']}, ${f['gross_millions']:.1f}M gross"
                  f"{franchise_tag}{self_financed}")
    if not acted and not directed:
        print("    Nothing resolved yet.")


_PULL_TOPICS = [
    ("rolodex", "Rolodex — the people you know"),
    ("leverage", "Leverage — your agent, your standing, going quiet"),
    ("business", "Business — franchises, deals, money"),
    ("filmography", "Filmography — everything you've made so far"),
    ("__done__", "Back to your offer"),
]
_PULL_HANDLERS = {
    "rolodex": _pull_rolodex, "leverage": _pull_leverage, "business": _pull_business,
    "filmography": _pull_filmography,
}


def pull_menu(session: Session, auto: bool) -> None:
    """design/ux/04-the-pull-systems.md — a set of tabs the player opens on demand, never one
    wall of everything at once ("forty options never feel like forty options at once"). Auto mode
    always skips it; an interactive player can check in on as much or as little of this as they
    want between offers, for free, opening one topic at a time and looping back for another."""
    if auto:
        return
    choice = prompt("\n[Enter] to see this year's offer, or [p] to check in on things:", "", auto)
    if choice.lower() != "p":
        return

    persona = session.persona_status()
    lane_tag = f", {persona['consecutive_same_lane']} year(s) running in the same lane" if persona["consecutive_same_lane"] else ""
    print(f"\n  {persona['legibility_band']} — known for: {persona['top_genre'] or 'nothing yet'} / "
          f"{persona['top_archetype'] or 'nothing yet'}{lane_tag}")
    # Persona's own full affinity vectors, reduced to the runner-up lanes — a secondary identity
    # that used to disappear entirely once top_genre/top_archetype picked a single winner.
    print(f"  Also reads as: {', '.join(persona['top_genres'][1:])} / {', '.join(persona['top_archetypes'][1:])}")

    while True:
        topic = choose(_PULL_TOPICS, "  What do you want to check?", 4, auto)
        if topic == "__done__":
            return
        _PULL_HANDLERS[topic](session, auto)


def acting_block(session: Session, auto: bool) -> None:
    """One full acting turn — Offer Board through Post & Release. Does not advance the calendar
    (see Session.end_year(), called once per year by run())."""
    chosen_index = offer_board_screen(session, auto)

    if chosen_index is not None:
        session.accept(chosen_index)
        proceeds = franchise_screen(session, auto)
        if proceeds:
            deal_screen(session, auto)
            multi_picture_deal_screen(session, auto)
            marketing_push_screen(session, auto)
            script_notes_screen(session, auto)
            director_screen(session, auto)
            costar_screen(session, auto)
            prep_screen(session, auto)
            shoot_screen(session, auto)
            rating_screen(session, auto)
            summary = release_screen(session, auto)
            post_release_screen(summary)
            awards_screen(session, auto)
        else:
            print("    No project this year — the franchise moved on without you.")
    else:
        for result in session.decline_board():
            print(f"    A {result['genre']} film went to someone else: {result['roi_band']}, {result['critic_band']} reviews.")


def hire_offer_screen(session: Session, auto: bool) -> bool:
    """§7.13 v10 — a real, rare, pushed notification only when the roll actually lands. Returns
    True if the offer was accepted (the year's directing turn is already resolved in that case)."""
    offer = session.check_for_hire_offer()
    if offer is None:
        return False
    print("\n  " + _style("A STUDIO CALLS", "bold", "yellow")
          + f" — {offer['studio_name']} wants you for a {offer['genre']} picture, ${offer['budget_millions']:.0f}M.")
    choice = prompt("  Take it? Skips development hell, but they hold final cut by default. [Y]/[N]", "N", auto)
    if choice.upper() != "Y":
        session.decline_hire_offer()
        return False
    result = session.accept_hire_offer()
    _print_directing_result(result)
    return True


def attach_star_screen(session: Session, auto: bool) -> None:
    options = session.attach_star_target_options()
    labels = [(str(i), f"{o['label']} ({o['relationship']}, bankability ~{o['bankability']:.0f})") for i, o in enumerate(options)]
    idx = int(choose(labels, "  ATTACH SOMEONE — who are you going after?", 0, auto))
    type_key = choose(session.attach_star_type_options(), "  Why attach them?", 0, auto)
    session.choose_attach_star_target(options[idx]["id"], type_key)


def adaptation_source_screen(session: Session, auto: bool) -> None:
    source_key = choose(session.adaptation_source_type_options(), "  OPTION AN ADAPTATION — what's the source?", 2, auto)
    session.choose_adaptation_source_type(source_key)
    fraction_str = prompt("  How much of the going rate do you offer for the rights? (0-100%)", "50", auto)
    try:
        fraction = float(fraction_str) / 100.0
    except ValueError:
        fraction = 0.5
    session.choose_adaptation_licensing_fraction(fraction)


def director_backend_deal_screen(session: Session, auto: bool, project_index: int) -> None:
    """§6.5's box-office-bonus trade, mirrored onto the director track — fee down to the studio
    range's floor for a real shot at a backend point, or (§16.8) a direct ask on the base fee
    itself. A no-op, silently, if this project's deal is already settled."""
    if not session.director_deal_available(project_index):
        return
    gross_ok = session.director_box_office_bonus_available("first_dollar_gross")
    net_ok = session.director_box_office_bonus_available("net_points")
    options = []
    if gross_ok or net_ok:
        options.append(("__backend__", "Push for a box-office bonus (trades your fee down to the studio floor)"))
    options.append(("__fee__", "Negotiate your base fee"))
    options.append(("__leave__", "Leave it"))
    choice = choose(options, "  This project's deal —", len(options) - 1, auto)
    if choice == "__leave__":
        return
    if choice == "__fee__":
        stance = choose(session.negotiation_stance_options(), "    How do you make the ask?", 0, auto)
        result = session.negotiate_director_fee(project_index, stance)
        if not result["granted"]:
            print(f"    {result.get('message', 'That has already been settled.')}")
        elif not result["landed"]:
            print(f"    {result['message']}")
        else:
            print(f"    {result['message']}" + (f" New cut: {result['fee_share_pct']}% of budget." if stance != "accept" else ""))
        return
    bonus_type = "net_points"
    if gross_ok and net_ok:
        type_choice = prompt(
            "    [1] First-dollar gross — rarer, pays regardless of profit  [2] Net points — more common", "2", auto,
        )
        bonus_type = "first_dollar_gross" if type_choice.strip() == "1" else "net_points"
    elif gross_ok:
        bonus_type = "first_dollar_gross"
    result = session.push_director_deal_for_backend(project_index, bonus_type)
    if result["granted"]:
        print(f"    Deal renegotiated — fee down to {result['fee_share_pct']}% of budget, "
              f"{bonus_type.replace('_', ' ')} at {result['bonus_share_pct']}%.")
    else:
        print("    They wouldn't move on it.")


def _print_limbo_events(events: list[dict]) -> None:
    """§7.4 v16 — a neglected (or actively-worked but flatlined) project crossing the limbo
    threshold resolves to one of several real outcomes; print whichever one actually happened."""
    for e in events:
        tag = f"{e['genre']} (${e['budget_millions']:.0f}M)"
        if e["kind"] == "fired":
            print(f"    LIMBO — {tag}: the studio pulled you off it and kept going without you.")
        elif e["kind"] == "canceled":
            print(f"    LIMBO — {tag}: the studio just killed it. Nobody makes this one.")
        elif e["kind"] == "handed_free":
            print(f"    LIMBO — {tag}: the studio let it go for nothing. It's entirely yours now.")
        elif e["kind"] == "buyout_paid":
            print(f"    LIMBO — {tag}: bought it out for ${e['cost_paid']:.1f}M — it's yours now.")
        elif e["kind"] == "could_not_afford":
            print(f"    LIMBO — {tag}: the studio wanted ${e['buyout_offered']:.1f}M for it and you "
                  f"didn't have it. Gone.")


def _print_directing_result(result: dict) -> None:
    _print_limbo_events(result.get("limbo_events", []))
    if result.get("adaptation_cost_added_to_budget", 0.0) > 0.0:
        # director.development.adaptation_option_cost — a real dollar cost added straight to the
        # project's own budget the moment you option it, silently folded into budget_ask before.
        print(f"    Optioning the adaptation added ${result['adaptation_cost_added_to_budget']:.1f}M to the budget.")
    if result.get("attachment_offer_accepted") is not None:
        print(f"    {'They said yes — attached.' if result['attachment_offer_accepted'] else 'They passed on it.'}")
        if result.get("attach_star_favour_spent", 0) > 0:
            print(f"    Called in {result['attach_star_favour_spent']} favour(s) with them for the discount.")
    if result.get("dropped_attachments"):
        who = ", ".join(result["dropped_attachments"])
        print(f"    Lost the attachment: {who} — it took too long, and they had somewhere else to be.")
    if "self_finance_acquired" in result:
        if result["self_finance_acquired"]:
            if result["self_finance_released_free"]:
                print("    The studio let the project go — it's entirely yours now, no strings attached.")
            else:
                print(f"    Bought the studio out for ${result['self_finance_cost_paid']:.1f}M — "
                      f"it's your own money in it now, and your own call on everything from here.")
        elif result["self_finance_could_not_afford"]:
            print(f"    The studio wants ${result['self_finance_buyout_cost']:.1f}M for it and you don't "
                  f"have that kind of money — still theirs.")
    elif result["greenlit"] and not result.get("resolved", True):
        # v12 — a greenlight means "started shooting"; the finished film's numbers only exist once
        # it resolves in end_year(), so there's no budget/reception to print yet.
        left = result.get("quarters_remaining_in_shoot")
        print("    GREENLIT — cameras are rolling" + (f", {left} quarter(s) of shooting left." if left else "."))
    elif result["greenlit"]:
        print(f"    GREENLIT — ${result['budget_millions']:.1f}M production, "
              f"${result['marketing_millions']:.1f}M marketing. Rated {result['rating_band']}. "
              f"Critics {result['critic_band']}, audience {result['audience_band']}, "
              f"{result['roi_band']} (ROI {result['roi']:.2f}x), ${result['gross_millions']:.1f}M gross.")
        if result.get("installment_number", 0) >= 2:
            print(f"    Franchise: installment #{result['installment_number']}")
        elif result.get("installment_number") == 1:
            print("    Franchise: the first installment — a new one, starting here")
        print(f"    Cast via: {result['casting_choice'].replace('_', ' ')}  ·  Shot: {result['shoot_style'].replace('_', ' ')}")
        if result.get("self_cast"):
            print("    You cast yourself in it" + (" — vanity project, and it showed." if result.get("vanity_penalty_applied") else "."))
        if result.get("schedule_overage_pct", 0.0) > 0.15:
            print(f"    Ran {round(result['schedule_overage_pct'] * 100)}% over schedule — the studio noticed.")
        if result.get("reinvention"):
            print("    A real reinvention — critics call it a deliberate departure, and it landed. Prestige bonus, Legibility reset.")
        print(f"    Release: {result['release_label']}"
              + (f" (you asked for {result['requested_release']} — overruled)" if result['release_overruled'] else ""))
        if result["marketing_push_requested"]:
            print(f"    (Your lobbying for a bigger campaign was "
                  f"{'honored' if result['marketing_push_honored'] else 'ignored'}.)")
        income = result.get("director_income_millions", 0.0)
        if result["self_financed"]:
            verb = "made" if income >= 0 else "lost"
            print(f"    Your own money, your own film — you {verb} ${abs(income):.1f}M in net proceeds after marketing.")
        elif income:
            bonus_type = result.get("box_office_bonus_type")
            bonus_note = f" (includes a negotiated {bonus_type.replace('_', ' ')} bonus)" if bonus_type else ""
            print(f"    Director's fee: ${income:.1f}M{bonus_note}.")
    elif result["greenlit"]:
        # v12 — greenlit no longer means finished; the shoot runs on its own real calendar and
        # resolves later (see run()'s own reporting of end_year()'s resolved_films).
        remaining = result.get("quarters_remaining_in_shoot")
        tag = f" — {remaining} quarter(s) left" if remaining is not None else ""
        print(f"    {_style('GREENLIT', 'bold')} — cameras rolling{tag}. You'll hear how it turned out once it wraps.")
    elif result.get("blocked_on_money"):
        print(f"    Ready to shoot, but you're ${result['shortfall']:.1f}M short — can't self-finance this one yet.")
    elif result["dead"]:
        print("    The project died in development hell.")
    elif result["frozen"]:
        print("    Shelved in the drawer for now.")
    else:
        print(f"    Still in development — momentum: {result['momentum_band']}.")


def _pitch_kind_options(session: Session) -> list[tuple[str, str]]:
    """Original idea, plus every real sequel/reboot/spin-off currently pitchable — §7.4 v27's
    franchise-aware directing pitch, not just an always-original slate."""
    options = [("original", "An original idea — nothing built-in")]
    for f in session.directing_franchise_options():
        options.append((
            f"sequel:{f['id']}",
            f"Sequel — {f['genre'].title()} (installment #{f['installment_number']}, "
            f"{f['years_since_last']}y since the last one)",
        ))
    for f in session.directing_reboot_options():
        options.append((
            f"reboot:{f['franchise_id']}",
            f"Reboot — {f['genre'].title()} (dormant {f['years_dormant']}y, "
            f"peak indispensability {f['peak_indispensability']})",
        ))
    for f in session.directing_spinoff_options():
        options.append((
            f"spinoff:{f['franchise_id']}",
            f"Spin-off — {f['genre'].title()} (indispensability {f['indispensability']})",
        ))
    return options


def _resolve_pitch_kind(session: Session, auto: bool) -> tuple[str, str | None, str | None] | None:
    """Returns (kind, franchise_id, forced_genre) — kind is "original"/"sequel"/"reboot"/
    "spinoff"; franchise_id/forced_genre are both None for an original idea. Returns None outright
    if a reboot/spin-off attempt failed and there's nothing left to pitch."""
    options = _pitch_kind_options(session)
    if len(options) == 1:
        return "original", None, None
    kind_key = choose(options, "  What are you pitching?", 0, auto)
    if kind_key == "original":
        return "original", None, None
    kind, target_id = kind_key.split(":", 1)
    if kind == "sequel":
        genre = next(f["genre"] for f in session.directing_franchise_options() if f["id"] == target_id)
        return kind, target_id, genre
    if kind == "reboot":
        genre = next(f["genre"] for f in session.directing_reboot_options() if f["franchise_id"] == target_id)
        if not session.pitch_reboot(target_id):
            print("    The studio passed on reviving it. Maybe later.")
            return None
        return kind, target_id, genre
    genre = next(f["genre"] for f in session.directing_spinoff_options() if f["franchise_id"] == target_id)
    new_id = session.launch_directing_spinoff(target_id)
    if new_id is None:
        print("    Not enough indispensability in that property yet.")
        return None
    return kind, new_id, genre


def _maybe_pitch_new_project(session: Session, auto: bool, prompt_text: str, default: str = "N") -> None:
    status = session.director_status()
    if not status["can_start_new_project"]:
        return
    pitch_choice = prompt(
        f"{prompt_text} ({len(status['projects'])}/{status['max_projects']} in the slate) [Y]/[N]", default, auto,
    )
    if pitch_choice.upper() != "Y":
        return
    resolved = _resolve_pitch_kind(session, auto)
    if resolved is None:
        return
    kind, franchise_id, forced_genre = resolved
    cast_decision = None
    if kind == "sequel":
        # Only a real returning-cast decision for a SEQUEL to an active franchise — a reboot/
        # spin-off's franchise_id is freshly minted (revived/created above), nothing to recast yet.
        cast_choice = prompt(
            "  The returning cast — recast the lead, write them out, or keep them as-is? "
            "[R]ecast/[W]rite out/[K]eep", "K", auto,
        )
        cast_decision = {"R": "recast", "W": "write_out"}.get(cast_choice.strip().upper())
    if forced_genre is not None:
        genre_key = forced_genre
        print(f"    Genre locked in by the property: {genre_key.title()}.")
    else:
        genre_key = choose(session.director_genre_options(), "  Pick a genre:", 0, auto)
    tier_key = choose(session.director_budget_tier_options(), "  Pick a budget tier:", 0, auto)
    animation_choice = prompt(
        "  Animated, not live-action? Real trade: a longer production schedule at the same budget "
        "(real studio pipelines run long), but a real rating discount and a different reception "
        "curve at release. [Y]/[N]", "N", auto,
    )
    is_animation = animation_choice.upper() == "Y"
    indie_choice = prompt(
        "  Go fully independent — no studio ever involved, entirely your own money? "
        "Real trade: no development runway, the next thing you do resolves the film outright, "
        "and the whole budget comes out of your own pocket the moment it's made. [Y]/[N]", "N", auto,
    )
    self_financed = indie_choice.upper() == "Y"
    if session.start_directing_project(
        genre_key, tier_key, self_financed=self_financed, is_animation=is_animation,
        franchise_id=franchise_id, cast_decision=cast_decision,
    ):
        status = session.director_status()
        new = status["projects"][-1]
        tag = " — self-financed, no studio, ready to shoot on your next move" if self_financed else ""
        animated_tag = "  [ANIMATED]" if is_animation else ""
        kind_tag = f"  [{kind.upper()}]" if kind != "original" else ""
        print(f"    In the slate: {new['genre']} · ${new['budget_ask']:.0f}M{animated_tag}{kind_tag}{tag}.")
        note_key = choose(session.director_script_note_options(), "  Your own notes pass on the script:", 0, auto)
        session.choose_director_script_note_action(new["index"], note_key)
        release_key = choose(session.director_release_options(), "  How do you want this one released, if it lands?", 0, auto)
        session.request_director_release_strategy(new["index"], release_key)
        push_choice = prompt("  Lobby the studio for a bigger marketing campaign, if it lands? [Y]/[N]", "N", auto)
        if push_choice.upper() == "Y":
            session.request_director_marketing_push_action(new["index"])
        cast_key = choose(session.director_casting_options(), "  Casting, if it lands:", 3, auto)
        session.choose_director_casting_action(new["index"], cast_key)
        style_key = choose(session.director_shoot_style_options(), "  Shooting style, if it lands:", 4, auto)
        session.choose_director_shoot_style_action(new["index"], style_key)
        # §7.8 — Signature: default index is wherever the director's OWN current top pick already
        # sits in each option list (never a fixed index — it moves as their Signature does),
        # so leaving it on the default keeps making the same kind of film. Picking anything else
        # is the deliberate register-break gamble.
        visual_options = session.director_visual_style_options()
        visual_default = next((i for i, (k, _) in enumerate(visual_options) if k == status["signature_top_visual_style"]), 0)
        visual_key = choose(visual_options, "  Visual style, if it lands:", visual_default, auto)
        session.choose_director_visual_style_action(new["index"], visual_key)
        tonal_options = session.director_tonal_register_options()
        tonal_default = next((i for i, (k, _) in enumerate(tonal_options) if k == status["signature_top_tonal_register"]), 0)
        tonal_key = choose(tonal_options, "  Tonal register, if it lands:", tonal_default, auto)
        session.choose_director_tonal_register_action(new["index"], tonal_key)
        thematic_options = session.director_thematic_focus_options()
        thematic_default = next((i for i, (k, _) in enumerate(thematic_options) if k == status["signature_top_thematic_focus"]), 0)
        thematic_key = choose(thematic_options, "  Thematic focus, if it lands:", thematic_default, auto)
        session.choose_director_thematic_focus_action(new["index"], thematic_key)


def _directing_quarter(session: Session, auto: bool) -> None:
    """One quarter's real directing action: pick which project in the slate gets it (or scrap a
    dead-weight one, or pitch a fresh one if there's room), then spend the action. §7.4 v16 —
    directing spends its action per quarter, not per year; this runs up to QUARTERS_PER_YEAR times
    from directing_block()."""
    status = session.director_status()
    if not status["projects"]:
        print("\n  Nothing in development — time to pitch something.")
        _maybe_pitch_new_project(session, auto, "  Pitch a project?", default="Y")
        status = session.director_status()
        if not status["projects"]:
            return
    else:
        print_section(f"QUARTER {status['quarters_this_year'] + 1}/{status['quarters_per_year']} — THE SLATE")
        for s in status["projects"]:
            tag = " (in the drawer)" if s["frozen"] else ""
            animated_tag = "  [ANIMATED]" if s.get("is_animation") else ""
            print(f"    [{s['index']}] {s['genre']} · ${s['budget_ask']:.0f}M{animated_tag} · momentum: {s['momentum_band']} · "
                  f"{s['quarters_in_dev']} quarter(s) in · {len(s['attachments'])} attached{tag}")
        scrap_choice = prompt(
            "  Scrap one of these before choosing? Enter its number, or [Enter] to skip:", "", auto,
        )
        if scrap_choice.strip().isdigit():
            session.scrap_directing_project(int(scrap_choice.strip()))
            status = session.director_status()
        _maybe_pitch_new_project(session, auto, "  Pitch another project on the side?")
        status = session.director_status()
        if not status["projects"]:
            return

    labels = [(str(s["index"]), f"{s['genre']} · ${s['budget_ask']:.0f}M · momentum: {s['momentum_band']}") for s in status["projects"]]
    project_index = int(choose(labels, "  Spend this quarter's action on:", 0, auto))
    director_backend_deal_screen(session, auto, project_index)

    action_key = choose(session.director_dev_action_options(), "  DEVELOPMENT HELL — this quarter's move:", 0, auto)
    if action_key == "attach_star":
        attach_star_screen(session, auto)
    elif action_key == "option_adaptation":
        adaptation_source_screen(session, auto)
    elif action_key == "rewrite":
        intensity = choose(session.rewrite_intensity_options(), "  How hard do you push the draft?", 0, auto)
        session.choose_rewrite_intensity(intensity)
    elif action_key == "self_finance":
        stance = choose(session.self_finance_stance_options(), "  How do you make the ask?", 0, auto)
        session.choose_self_finance_stance(stance)
    elif action_key == "call_in_favour":
        size = choose(session.favour_size_options(), "  How big an ask?", 1, auto)
        session.choose_favour_size(size)
    result = session.advance_directing(project_index, action_key)
    _print_directing_result(result)


def directing_block(session: Session, auto: bool) -> None:
    """One full directing turn — up to QUARTERS_PER_YEAR real quarters of directing work this
    year, each spent on whichever project in the slate needs it most. Does not advance the calendar
    (see Session.end_year())."""
    if not session.is_directing():
        choice = prompt(
            "  Step behind the camera and direct your own film? [Y]/[N]", "Y", auto,
        )
        if choice.upper() != "Y":
            return
        print(f"    {session.become_director()}")

    status = session.director_status()
    late_style_tag = ", late style" if status["late_style"] else ""
    print_section(
        f"DIRECTING ({status['standing']}, {status['credits']} credit(s), "
        f"Legibility: {status['signature_legibility_band']}{late_style_tag})"
    )
    # director.development's own bankability/cadence inputs — real numbers the studio is already
    # weighing against you, made visible instead of only ever felt as unexplained variance.
    print(f"    Trailing ROI: {status['trailing_roi']}x")
    if status["next_release_cadence_penalty"] > 0:
        print(f"    Release pace is catching up with you — your next film's critic score takes a "
              f"-{status['next_release_cadence_penalty']} hit if you release again this soon.")

    while session.quarters_remaining_this_year() > 0:
        if hire_offer_screen(session, auto):
            continue  # a hire offer resolves its own quarter and moves straight to the next
        _directing_quarter(session, auto)
        if not auto:
            more = prompt("  Spend another quarter directing this year? [Y]/[N]",
                           "Y" if session.quarters_remaining_this_year() > 0 else "N", auto)
            if more.upper() != "Y":
                break
    director_awards_screen(session, auto)


def year_screen(session: Session, auto: bool) -> None:
    """This year's single work menu: acting and directing are each a clean either/or pick — you
    can't do both at once — but the menu loops, so you can do one block, then come back and do
    the other, both landing in the same year. Session.end_year() (called by run(), once) is what
    actually advances the calendar."""
    acted = False
    directed = False
    while True:
        options = []
        if not acted:
            options.append(("act", "Work on acting"))
        if session.directing_unlocked() and not directed:
            options.append(("direct", "Work on directing"))
        if not options:
            break
        options.append(("done", "That's it for this year"))
        # index 0 is always whatever's still available to pick (act, then direct, then done) —
        # auto mode naturally works through both blocks in order before ending the year.
        choice = choose(options, "  This year, work on:", 0, auto)

        if choice == "done":
            break
        if choice == "act":
            acting_block(session, auto)
            acted = True
        elif choice == "direct":
            directing_block(session, auto)
            directed = True


def play_year(session: Session, auto: bool) -> None:
    """One full calendar year: the pull menu, the year's work, then Session.end_year() and the
    Reckoning. Shared by run() and mcp_server.py's auto_play tool, so both play the same loop."""
    print(f"\n=== AGE {session.age()} ===")
    pull_menu(session, auto)

    year_screen(session, auto)

    resolved = session.end_year()
    strike = session.strike_status()
    if strike is not None:
        print(f"\n  A STRIKE HITS THE INDUSTRY — {strike['quarters_remaining']} quarter(s), guild-wide.")
        choice = choose(session.strike_choice_options(), "  Where do you stand?", 1, auto)
        session.resolve_strike(choice)
    for item in resolved:
        if item.get("kind") == "festival_sale_resolved":
            print(f"\n  FESTIVAL SALE OPENS — the {item['genre']} film {item['buyer_studio_name']} bought "
                  f"back in {item['sale_year']} finally releases:")
            print(f"    ${item['gross_millions']:.1f}M gross (ROI {item['roi']:.2f}x)")
            if item["box_office_bonus_millions"]:
                print(f"    Your negotiated bonus: ${item['box_office_bonus_millions']:.2f}M")
        else:
            print(f"\n  A FILM WRAPS — {item['genre'].title()}:")
            _print_directing_result(item)
    print(f"  RECKONING — you are {session.standing_summary()} now.")

    if session.age() % 5 == 0:
        print("  THE TRADES:")
        for line in session.trades():
            print(f"    - {line}")


def run(auto: bool, seed: int, max_years: int) -> None:
    session = Session(seed=seed)
    character_creation(session, auto)

    for _ in range(max_years):
        if session.is_over():
            break
        play_year(session, auto)

        if not auto:
            cont = prompt("\n[Enter] to continue, [q] to end the run:", "", auto)
            if cont.lower() == "q":
                break

    print_header("THE OBITUARY")
    ob = session.obituary_summary()
    print(f"  {ob['credits']} credited roles played.")
    print(f"  {len(ob['declined'])} roles turned down — here's what became of them:")
    for d in ob["declined"][:5]:
        print(f"    - A {d['genre']} film you passed on: {d['roi_band']}, {d['critic_band']} reviews.")
    print(f"  {ob['kept']} relationships you kept. {ob['lost']} you lost.")
    if ob["collaborators"]:
        # life.obituary.generate_obituary's own most-frequent-collaborator ranking — computed
        # every run, never shown until now.
        print("  Who you worked with most:")
        for c in ob["collaborators"]:
            print(f"    - {c['id']} — {c['shared_projects']} film(s) together")
    if ob["best_hidden_performance"]:
        b = ob["best_hidden_performance"]
        print(f"  Your best hidden performance: a {b['genre']} film — {b['band']} work nobody quite noticed.")


def _print_usage() -> None:
    print("Callback — a text-based Hollywood career sim.\n")
    print("Usage: python3 -m callback.engine.simulation.cli [--auto] [--seed=N] [--years=N]\n")
    print("Options:")
    print("  --auto        self-playing demo — takes the default at every prompt, no input needed")
    print("  --seed=N      a specific random seed, for a reproducible run (default: 7)")
    print("  --years=N     play up to N in-game years (default: 40)")
    print("  --help, -h    show this message and exit\n")
    print("Interactive play: press Enter at any prompt to take the option it shows as the default.")
    print("See callback/docs/PLAYER_GUIDE.md for how to actually play.")


def main() -> int:
    if "--help" in sys.argv or "-h" in sys.argv:
        _print_usage()
        return 0
    auto = "--auto" in sys.argv
    seed = 7
    max_years = 40
    for arg in sys.argv:
        if arg.startswith("--seed="):
            raw = arg.split("=", 1)[1]
            if raw.lstrip("-").isdigit():
                seed = int(raw)
            else:
                print(f"'{raw}' isn't a valid --seed value — using the default seed (7) instead.")
        elif arg.startswith("--years="):
            raw = arg.split("=", 1)[1]
            if raw.isdigit() and int(raw) > 0:
                max_years = int(raw)
            else:
                print(f"'{raw}' isn't a valid --years value — using the default (40) instead.")
    run(auto=auto, seed=seed, max_years=max_years)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
