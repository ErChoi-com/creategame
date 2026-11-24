"""design/part-10-the-world.md §10.0 — the trades: a once-a-year, pull-only, five-line digest of
what the background industry just did. Pure presentation over state other modules already hold.
"""
from __future__ import annotations

from callback.engine.rolodex.npc import LOYAL, RIVAL
from callback.engine.rolodex.rolodex import Rolodex
from callback.engine.world.genre_cycle import booming_genres, busting_genres

MAX_DIGEST_LINES = 5


def generate_digest(
    heat: dict[str, float],
    rolodex: Rolodex,
    all_genres: tuple[str, ...],
    current_year: int | None = None,
) -> list[str]:
    lines: list[str] = []

    booming = booming_genres(heat)
    if booming:
        lines.append(f"{booming[0].title()} is booming — every studio wants one.")

    busting = busting_genres(heat, all_genres)
    if busting:
        lines.append(f"{busting[0].title()} scripts are dead on arrival this year.")

    # §10.0 lists "a retirement" among the things the digest exists to report. Careers only began
    # ending when rolodex/careers.py started running them, so this had nothing to say before.
    if current_year is not None:
        for n in rolodex.npcs.values():
            if n.retired_year == current_year:
                # No invented career length: the NPC's own type is a fact, "forty years" was not.
                role = n.npc_type.replace("_", " ")
                lines.append(f"{n.name} has retired. There aren't many {role}s like that left.")
                break

    for n in rolodex.tracked():
        if n.relationship_state == RIVAL:
            lines.append(f"{n.name} is having a moment — and it isn't yours.")
            break

    for n in rolodex.tracked():
        if n.relationship_state == LOYAL and n.standing is not None and n.standing["heat"] > 70:
            lines.append(f"{n.name}'s new film is the one everyone's talking about.")
            break

    if not lines:
        lines.append("A quiet year. Nothing much moved.")

    return lines[:MAX_DIGEST_LINES]
