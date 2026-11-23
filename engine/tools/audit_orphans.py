"""Find capabilities that exist and nothing calls.

Ported from ErChoi-com/DiscordBot (scripts/audit_orphans.py) to Callback.

A grep is not enough:
  - A public helper used only inside its own module is fine, not an orphan.
  - Some orphans are deliberate (CLI entry points, public API endpoints).
    Silencing them needs an explicit `# orphan-ok: <reason>` comment immediately
    above the definition.
  - Tests do not count as callers. A capability exercised only by its own test
    is exactly the shape being hunted.
  - Comments and docstrings mentioning the name do not count as callers.

Usage:
    python tools/audit_orphans.py            # report, exit 1 if any found
    python tools/audit_orphans.py --list     # report, always exit 0
"""
from __future__ import annotations

import argparse
import ast
import collections
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SOURCE_DIRS = ("src", "tools", "scripts")

ORPHAN_OK = re.compile(r"#\s*orphan-ok[:\s]\s*(\S.*)")


def _sources(root: Path = REPO) -> dict[Path, str]:
    out: dict[Path, str] = {}
    for d in SOURCE_DIRS:
        target = root / d
        if not target.exists():
            continue
        for p in sorted(target.rglob("*.py")):
            try:
                out[p] = p.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
    return out


def _public_functions(tree: ast.Module) -> list[tuple[str, int]]:
    """Module-level public functions, with the line their def starts on."""
    return [
        (n.name, n.lineno)
        for n in tree.body
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
        and not n.name.startswith("_")
    ]


def _excused(text: str, lineno: int) -> str | None:
    """The reason on an `# orphan-ok:` comment above the def, if there is one."""
    lines = text.splitlines()
    i = lineno - 2  # 1-indexed lineno -> the line above the def
    while i >= 0:
        stripped = lines[i].strip()
        if stripped.startswith("#"):
            m = ORPHAN_OK.search(stripped)
            if m:
                return m.group(1).strip()
        elif stripped.startswith("@") or not stripped:
            pass
        else:
            break
        i -= 1
    return None


def _referenced_names(tree: ast.Module) -> collections.Counter:
    """Every name this module actually uses, counted from the syntax tree."""
    used: collections.Counter = collections.Counter()
    for node in ast.walk(tree):
        if isinstance(node, ast.Name):
            used[node.id] += 1
        elif isinstance(node, ast.Attribute):
            used[node.attr] += 1
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            used[node.value.strip()] += 1
    return used


def find_orphans(sources: dict[Path, str] | None = None, root: Path = REPO) -> list[tuple[str, str]]:
    """(location, name) for every uncalled public function. Sorted."""
    sources = sources if sources is not None else _sources(root)
    trees: dict[Path, ast.Module] = {}
    for path, text in sources.items():
        try:
            trees[path] = ast.parse(text)
        except SyntaxError:
            continue

    used: collections.Counter = collections.Counter()
    for tree in trees.values():
        used.update(_referenced_names(tree))

    found: list[tuple[str, str]] = []
    for path, tree in trees.items():
        text = sources[path]
        for name, lineno in _public_functions(tree):
            if used[name] or _excused(text, lineno):
                continue
            found.append((path.relative_to(root).as_posix(), name))
    return sorted(found)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--list", action="store_true", help="report but always exit 0")
    args = ap.parse_args(argv)

    orphans = find_orphans()
    if not orphans:
        print("[orphans] none — every public function has a caller or justification")
        return 0

    print(f"[orphans] {len(orphans)} public function(s) nothing calls:")
    for location, name in orphans:
        print(f"  {location}:{name}")
    print("\nEither wire it up, delete it, or record why it is deliberate with")
    print("an `# orphan-ok: <reason>` comment on the line above its def.")
    return 0 if args.list else 1


if __name__ == "__main__":
    sys.exit(main())
