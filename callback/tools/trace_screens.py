"""Reachability trace over the web client's screen graph.

web-design/08-frontend-architecture.md §3 — a screen is registered in exactly one feature registry
and reached by navigation. Nothing checked that the navigation actually connects: a screen can be
registered, rendered correctly, covered by tests, and simply have nothing that routes to it.

Nodes are the screen ids in the feature registries. Edges are every screen-id literal reachable
from a screen's render function, following the module-level helpers it calls, plus the ids held in
any lookup table it references (OUTCOME_SCREENS[kind] and friends) — most of this client's
navigation is one of those two shapes rather than a bare ctx.go("id"). Edge detection deliberately
over-approximates: a false edge understates a problem, a missed edge invents one, and this is a
tripwire rather than a proof.

On top of that, the shell's global edges: the five bottom-nav pull tabs and the top bar's home
control, which main.tsx renders on every screen that is not `bare` (the Origin, and legacy/* once
the run is over) — which is why the bare screens are the ones worth staring at.

    python -m callback.tools.trace_screens
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "web" / "client" / "src"
NAV = ["pull/rolodex", "pull/leverage", "pull/business", "legacy/filmography", "pull/trades"]
HOME = "year/hub"
ENTRY = "origin/where"

ID = re.compile(r'"([a-z]+/[a-z\-_]+)"')
DEF = re.compile(r"^(?:export )?(?:function|const) (\w+)")
REGISTRY = re.compile(r'"([a-z]+/[a-z\-_]+)":\s*(\w+)')


def _is_bare(sid: str, run_over: bool) -> bool:
    return sid.startswith("origin/") or (run_over and sid.startswith("legacy/"))


def _split_functions(text: str) -> dict[str, str]:
    lines = text.split("\n")
    marks = [(i, m.group(1)) for i, l in enumerate(lines) if (m := DEF.match(l))]
    out = {}
    for idx, (start, name) in enumerate(marks):
        end = marks[idx + 1][0] if idx + 1 < len(marks) else len(lines)
        out[name] = "\n".join(lines[start:end])
    return out


def _id_tables(blob: str) -> dict[str, set[str]]:
    out = {}
    for m in re.finditer(r"(?:export )?const (\w+)[^=\n]*=\s*\{([^}]*)\}", blob):
        ids = set(ID.findall(m.group(2)))
        if ids:
            out[m.group(1)] = ids
    return out


def analyse() -> dict:
    all_ids: set[str] = set()
    screen_of: dict[str, tuple[str, str]] = {}
    fns: dict[str, dict[str, str]] = {}
    tabs: dict[str, dict[str, set[str]]] = {}

    for f in sorted(SRC.glob("features/*/index.tsx")):
        key = str(f)
        text = f.read_text(encoding="utf-8")
        fns[key] = _split_functions(text)
        blob = text
        vm = f.parent / "viewmodel.ts"
        if vm.exists():
            blob = blob + "\n" + vm.read_text(encoding="utf-8")
        tabs[key] = _id_tables(blob)
        for sid, fn in REGISTRY.findall(text):
            all_ids.add(sid)
            screen_of[sid] = (key, fn)

    def edges_of(key: str, fn: str, seen: set[str]) -> set[str]:
        if fn in seen:
            return set()
        seen.add(fn)
        body = fns[key].get(fn, "")
        found = set(ID.findall(body))
        for tname, ids in tabs[key].items():
            if re.search(r"\b" + re.escape(tname) + r"\b", body):
                found |= ids
        for other in fns[key]:
            if other != fn and re.search(r"\b" + re.escape(other) + r"\s*\(", body):
                found |= edges_of(key, other, seen)
        return found

    own: dict[str, set[str]] = {}
    backs: set[str] = set()
    for sid, (key, fn) in screen_of.items():
        own[sid] = {t for t in edges_of(key, fn, set()) if t in all_ids and t != sid}
        if "ctx.back()" in fns[key].get(fn, ""):
            backs.add(sid)

    def build(run_over: bool) -> dict[str, set[str]]:
        g = {s: set(own[s]) for s in all_ids}
        for s in all_ids:
            if not _is_bare(s, run_over):
                g[s] |= set(NAV) | {HOME}
        for s in backs:  # back() is the reverse of whatever pushed you
            g[s] |= {o for o, outs in own.items() if s in outs}
        return g

    def reach(g: dict[str, set[str]], start: str) -> set[str]:
        seen, stack = {start}, [start]
        while stack:
            for nxt in g.get(stack.pop(), ()):
                if nxt not in seen:
                    seen.add(nxt)
                    stack.append(nxt)
        return seen

    live, over = build(False), build(True)
    return {
        "ids": all_ids,
        "own": own,
        "live": live,
        "over": over,
        "reachable": reach(live, ENTRY),
        "unreachable": sorted(all_ids - reach(live, ENTRY)),
        "dead_ends": sorted(s for s in all_ids if not live[s]),
        "stranded_when_over": sorted(s for s in all_ids if _is_bare(s, True) and not over[s]),
    }


def main() -> int:
    a = analyse()
    print(f"screens registered       : {len(a['ids'])}")
    print(f"reachable from {ENTRY} : {len(a['reachable'])}")
    print()
    if a["unreachable"]:
        print("UNREACHABLE — nothing navigates here:")
        for s in a["unreachable"]:
            print(f"  {s}")
    else:
        print("UNREACHABLE : none — every screen has a path in.")
    if a["dead_ends"]:
        print("\nDEAD ENDS — nothing leaves:")
        for s in a["dead_ends"]:
            print(f"  {s}")
    else:
        print("DEAD ENDS   : none — every screen has a way out.")

    print("\nBare screens (no nav bar, no home control) — their only exits:")
    for s in sorted(x for x in a["ids"] if x.startswith("origin/")):
        print(f"  {s} -> {sorted(a['live'][s]) or 'NOTHING (stranded)'}")
    print("  --- once the run is over, legacy/* goes bare too ---")
    for s in sorted(x for x in a["ids"] if x.startswith("legacy/")):
        print(f"  {s} -> {sorted(a['over'][s]) or 'NOTHING (stranded)'}")
    return 1 if (a["unreachable"] or a["dead_ends"] or a["stranded_when_over"]) else 0


if __name__ == "__main__":
    sys.exit(main())
