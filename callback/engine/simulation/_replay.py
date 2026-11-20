"""design/open-calendar-redesign.md §7 S0 — the replay harness that guards slices S1–S3 (§9's
"replay drift" risk, R15). Two kinds of golden replay, both recorded once and compared by
tests/test_replay.py:

- **CLI replays.** cli.run(auto=True, seed=N, max_years=40) for seeds 1–30, captured in-process.
  The fixture holds the sha256 of each transcript plus one digest line per year (age, Standing
  band, credits, net worth), so a failure says which year diverged.
- **Fuzzed Session call logs.** A seeded random policy plays careers through the same
  _session_bridge.GameRegistry.call() path the web UI and the MCP server use, reaching verbs the
  CLI's auto mode never does (the Rolodex, the agent, holdouts, the deal, ratings, both bid
  policies, awards, directing, hire offers, Disappear, cutting the floor). After EVERY call it
  records a short hash of the call's plain result and a short hash of session_view(): every
  FullState field, every Session attribute, and the RNG state.

session_view() is keyed by logical names frozen at S0 (FULLSTATE_FIELDS, SESSION_ATTRS), and
serialises dataclasses by field name only (never class or module name). When S1 moves a Session
field into FullState, the fixtures stay valid: replace _check_shape()'s guard with a table that
maps each old key to its new location, and leave new FullState fields out of the view.

Fixtures are rewritten only by `python -m callback.engine.simulation._replay record`, and only
after an approved behaviour change — never to make a failing replay pass. A diverging replay
means random draws changed order: fix the code order instead.

    python -m callback.engine.simulation._replay check            # compare against fixtures
    python -m callback.engine.simulation._replay record           # rewrite every fixture
    python -m callback.engine.simulation._replay coverage         # fuzz verb coverage table
    python -m callback.engine.simulation._replay dump SEED INDEX  # full view at one fuzz call
"""
from __future__ import annotations

import contextlib
import copy
import dataclasses
import hashlib
import io
import json
import random
import sys
from dataclasses import replace
from pathlib import Path
from unittest import mock

from callback.engine.actor.standing import new_standing_model
from callback.engine.actor.studios import STUDIOS
from callback.engine.simulation import cli
from callback.engine.simulation._franchises import FranchiseEntry
from callback.engine.simulation._session_bridge import GameRegistry
from callback.engine.simulation.bands import standing_band
from callback.engine.simulation.session import STANDING_WEIGHTS, Session

FIXTURE_DIR = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "replay"
CLI_FIXTURE = FIXTURE_DIR / "cli_replays.txt"
CLI_SEEDS = tuple(range(1, 31))
CLI_MAX_YEARS = 40  # cli.main()'s own value
FUZZ_SEEDS = (101, 202, 303, 404, 505, 606, 903, 906, 922, 924)
# "Star" careers start with high Standing. A random policy never earns the Standing that gates
# approvals, backend points, multi-picture deals, holdouts and awards (ux/06 §E4), and those are
# the Session fields S1 moves — so these seeds start where those verbs are reachable.
FUZZ_STAR_SEEDS = (903, 906)
STAR_STANDING = {"heat": 90.0, "prestige": 90.0, "affection": 90.0, "notoriety": 5.0}
# A star who also already leads a beloved franchise — the only way the fuzz reaches
# launch_spinoff() and the pending spin-off listing, another field S1 moves. (The seed numbers
# themselves are arbitrary: FuzzDriver.first_or() takes each rare verb the first time it opens.)
FUZZ_FRANCHISE_SEEDS = (922, 924)
SEEDED_FRANCHISE_ID = "fr_seeded"
FUZZ_MAX_YEARS = 40
# ux/06-playtest-critique.md §E6 — every full fuzz career must reach all four (see FuzzDriver).
KEPT_BUGS = frozenset({"second_film", "quarter_refund", "board_reset", "decline_unoffered"})
SHORT_HASH = 8  # hex digits per recorded hash: enough to spot a divergence, small on disk

# The S0 shape of the state. _check_shape() fails loudly if either drifts, so nothing is dropped
# from the hash silently. S1–S3 replace the guard with an old-key -> new-location table.
FULLSTATE_FIELDS = (
    "actor", "rolodex", "leverage", "life", "guild", "strikes", "genre_heat", "filmography",
    "declined", "franchises", "retired_franchises", "director", "studio_relations",
    "director_relations", "multi_picture_deal", "merchandising_deals",
)
SESSION_ATTRS = (
    "rng", "state", "ambition", "_role", "_board", "_board_would_offer", "_applications_this_year",
    "_approvals", "_box_office_bonus_negotiated", "_box_office_bonus_type", "_box_office_bonus_share",
    "_merch_negotiated", "_merch_share", "_prep_choice", "_scenes", "_last_result", "_script_note",
    "_orientation_npc_id", "_orientation_effect", "_requested_director_npc_id",
    "_requested_marketing_push", "_palette", "_requested_rating_stance",
    "_director_attach_target_npc_id", "_director_attach_type", "_director_licensing_cost_fraction",
    "_director_adaptation_source_type", "_director_quarters_this_year", "_actor_quarters_this_year",
    "_last_directed_release", "_pending_hire_offer", "_acting_worked_this_year", "_pending_billing",
    "_pending_bonus_income", "_guaranteed_index", "_guaranteed_source",
    "_pending_spinoff_franchise_id", "_pending_renewed_series",
)


# ---- canonical serialisation ------------------------------------------------------------------

def canonical(value, digests: "FrozenDigests | None" = None):
    """A deterministic, JSON-ready copy of an engine value. Dataclasses become {field: value} by
    field name only; dicts keep their (deterministic) insertion order; sets are sorted; a
    random.Random becomes a hash of its getstate(). Any other type raises TypeError — a repr()
    fallback would leak a memory address ("at 0x…") and change the hash on every run.

    With `digests`, every frozen dataclass is replaced by a digest of its own canonical form
    (a Merkle-style hash), so the long append-only tuples (filmography, declined) are not
    re-serialised after every call."""
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        return value  # json writes float repr, which round-trips exactly
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        if digests is not None and type(value).__dataclass_params__.frozen:
            return digests.token(value)
        return {f.name: canonical(getattr(value, f.name), digests) for f in dataclasses.fields(value)}
    if isinstance(value, dict):
        if all(isinstance(k, str) for k in value):
            return {k: canonical(v, digests) for k, v in value.items()}
        return {"__pairs__": [[canonical(k, digests), canonical(v, digests)] for k, v in value.items()]}
    if isinstance(value, (list, tuple)):
        return [canonical(v, digests) for v in value]
    if isinstance(value, (set, frozenset)):
        return {"__set__": sorted((canonical(v, digests) for v in value), key=_dumps)}
    if isinstance(value, random.Random):
        return {"__rng__": hashlib.sha256(repr(value.getstate()).encode()).hexdigest()[:16]}
    if type(value).__name__ == "SimpleNamespace":
        return {k: canonical(v, digests) for k, v in sorted(vars(value).items())}
    raise TypeError(f"replay harness cannot serialise {type(value).__module__}.{type(value).__name__}")


class FrozenDigests:
    """Digests of frozen dataclass instances, cached by identity. The cache is only sound while no
    stored frozen record is mutated in place (a Meter/StandingModel inside it, R15); the fuzz
    driver recomputes the whole view without the cache at every end_year() to prove that."""

    def __init__(self, cached: bool = True):
        self._cache: dict[int, tuple[object, dict]] | None = {} if cached else None

    def token(self, obj) -> dict:
        if self._cache is not None:
            hit = self._cache.get(id(obj))
            if hit is not None and hit[0] is obj:
                return hit[1]
        body = {f.name: canonical(getattr(obj, f.name), self) for f in dataclasses.fields(obj)}
        token = {"__h__": hashlib.sha256(_dumps(body).encode("ascii")).hexdigest()[:16]}
        if self._cache is not None:
            self._cache[id(obj)] = (obj, token)
        return token


def _dumps(value) -> str:
    return json.dumps(value, separators=(",", ":"), ensure_ascii=True)


def short_hash(value) -> str:
    return hashlib.sha256(_dumps(value).encode("ascii")).hexdigest()[:SHORT_HASH]


def _check_shape(session: Session) -> None:
    live = tuple(vars(session))
    if set(live) != set(SESSION_ATTRS):
        raise AssertionError(f"Session attributes changed: +{set(live) - set(SESSION_ATTRS)} "
                             f"-{set(SESSION_ATTRS) - set(live)}; update the replay view's mapping")
    if session.state is not None:
        fields = tuple(f.name for f in dataclasses.fields(session.state))
        if fields != FULLSTATE_FIELDS:
            raise AssertionError(f"FullState fields changed: {fields}; update the replay view's mapping")


def session_view(session: Session, digests: FrozenDigests | None = None) -> dict:
    """Every piece of a Session's state under its S0 logical name — see the module docstring.
    Without `digests` the view is fully expanded (for `dump`); with it, frozen records are
    digests (for the per-call hash)."""
    _check_shape(session)
    view = {f"session.{a}": canonical(getattr(session, a), digests) for a in SESSION_ATTRS if a != "state"}
    state = session.state
    for f in FULLSTATE_FIELDS:
        view[f"state.{f}"] = None if state is None else canonical(getattr(state, f), digests)
    return view


def _assert_no_address(value) -> None:
    """_session_bridge.to_plain() falls back to repr(); a default repr carries a memory address."""
    text = _dumps(value)
    if " at 0x" in text:
        raise AssertionError(f"a Session result carries a memory address: {text[:200]}")


# ---- (a) golden CLI replays -------------------------------------------------------------------

def _year_digest(session: Session) -> str:
    """Read-only: no RNG draw, no Session method that could change state."""
    state = session.state
    sc = state.actor.standing.weighted_score(STANDING_WEIGHTS)
    return (f"age={state.actor.age} band={standing_band(sc).replace(' ', '_')} "
            f"credits={state.actor.credits} net={state.life.money.net_worth:.1f}")


def run_cli(seed: int) -> tuple[str, list[str]]:
    """(sha256 of the transcript, one digest line per year) for cli.run's auto mode."""
    digests: list[str] = []

    class _RecordingSession(Session):
        def end_year(self):
            out = super().end_year()
            digests.append(_year_digest(self))
            return out

    buf = io.StringIO()
    with mock.patch.object(cli, "Session", _RecordingSession), contextlib.redirect_stdout(buf):
        cli.run(auto=True, seed=seed, max_years=CLI_MAX_YEARS)
    return hashlib.sha256(buf.getvalue().encode("utf-8")).hexdigest(), digests


def record_cli() -> list[str]:
    lines = [f"# CLI auto replays, seeds {CLI_SEEDS[0]}-{CLI_SEEDS[-1]}, max_years={CLI_MAX_YEARS}",
             f"# recorded with Python {sys.version.split()[0]} (informational, not compared)"]
    for seed in CLI_SEEDS:
        sha, digests = run_cli(seed)
        lines.append(f"seed {seed} {sha}")
        lines.extend(f"  {d}" for d in digests)
    return lines


def parse_cli_fixture(text: str) -> dict[int, tuple[str, list[str]]]:
    out: dict[int, tuple[str, list[str]]] = {}
    current = None
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        if line.startswith("seed "):
            _, seed, sha = line.split()
            current = int(seed)
            out[current] = (sha, [])
        else:
            out[current][1].append(line.strip())
    return out


def compare_cli(seed: int, expected: tuple[str, list[str]]) -> str | None:
    """None if seed replays identically; otherwise where it first diverged."""
    sha, digests = run_cli(seed)
    exp_sha, exp_digests = expected
    if sha == exp_sha and digests == exp_digests:
        return None
    for year, (got, want) in enumerate(zip(digests, exp_digests)):
        if got != want:
            return f"seed {seed}: year {year} digest differs: got {got!r}, want {want!r}"
    if len(digests) != len(exp_digests):
        return f"seed {seed}: {len(digests)} years played, fixture has {len(exp_digests)}"
    return f"seed {seed}: transcript sha differs ({sha[:12]} vs {exp_sha[:12]}) but every year digest matches"


# ---- (b) fuzzed Session call logs -------------------------------------------------------------

class FuzzDriver:
    """A random-policy player. It draws only from its own random.Random (never session.rng) and
    decides only from public return values, so S1–S3 can move private state without changing
    the policy's choices. Every call goes through GameRegistry.call(), the web/MCP path."""

    def __init__(self, seed: int, max_years: int = FUZZ_MAX_YEARS, dump_at: int | None = None,
                 skip_reload: bool = False):
        self.seed = seed
        self.max_years = max_years
        self.p = random.Random(seed * 7919 + 17)
        self.registry = GameRegistry()
        self.log: list[str] = []
        self.coverage: dict[str, list[int]] = {}
        self.dump_at = dump_at
        self.dumped: dict | None = None
        self.skip_reload = skip_reload
        self.digests = FrozenDigests()
        backgrounds = [k for k, _, _ in Session.background_options()]
        ambitions = [k for k, _ in Session.ambition_options()]
        game = self.registry.new_game(self.p.choice(backgrounds), self.p.choice(ambitions), seed=seed)
        self.gid = game["game_id"]
        self._record("start", True, {"intro": game["intro"]})
        # Harness-seeded state: written into FullState only (which S1 keeps), no RNG draws.
        if seed in FUZZ_STAR_SEEDS or seed in FUZZ_FRANCHISE_SEEDS:
            session = self.session
            star = new_standing_model(**STAR_STANDING)
            session.state = replace(session.state, actor=replace(session.state.actor, standing=star))
            self._record("__star_start__", True, None)
        if seed in FUZZ_FRANCHISE_SEEDS:
            session = self.session
            entry = FranchiseEntry(
                franchise_id=SEEDED_FRANCHISE_ID, genre="action", studio_id=next(iter(STUDIOS)),
                installments_starred=2, indispensability=70.0, peak_indispensability=70.0,
                last_installment_year=session.state.actor.age,
            )
            session.state = replace(session.state, franchises={**session.state.franchises, SEEDED_FRANCHISE_ID: entry})
            self._record("__franchise_start__", True, None)
        # The four known Session bugs (ux/06-playtest-critique.md §E6), forced once per career so
        # S1 keeps them on purpose: a second film in one year, accept() refunding quarters already
        # spent, a second offer_board() wiping the board, decline_board() on never-offered listings.
        self.bugs_reached: set[str] = set()
        years = self.p.sample(range(1, 9), 6)
        (self.bug_second_film, self.bug_quarter_refund, self.bug_board_reset, self.bug_decline,
         self.reload_year, self.invalid_year) = years

    @property
    def session(self) -> Session:
        return self.registry.session(self.gid)

    # -- recording --

    def _record(self, method: str, ok: bool, outcome) -> None:
        _assert_no_address(outcome)
        view = session_view(self.session, self.digests)
        index = len(self.log)
        if method in ("end_year", "__reload__"):
            # Prove the identity cache is sound: a full recompute must give the same view.
            fresh = session_view(self.session, FrozenDigests(cached=False))
            if fresh != view:
                bad = [k for k in view if view[k] != fresh[k]]
                raise AssertionError(f"call {index} ({method}): a stored frozen record changed in place "
                                     f"(R15 aliasing) under {bad}")
            self.digests = FrozenDigests()  # drop references to dead states
        if index == self.dump_at:
            self.dumped = {"index": index, "method": method, "result": outcome, "view": session_view(self.session)}
        self.log.append(f"{index} {method} {short_hash(outcome)} {short_hash(view)}")
        self.coverage.setdefault(method, [0, 0])[0 if ok else 1] += 1

    def call(self, method: str, **args):
        try:
            result = self.registry.call(self.gid, method, args)
        except Exception as exc:  # noqa: BLE001 - a raise is recorded behaviour, by type name only
            self._record(method, False, {"raised": type(exc).__name__})
            return None
        self._record(method, True, result)
        return result

    def reload(self) -> None:
        """No save/load exists yet. Continuing on a deep copy shows the rest of the career does not
        depend on object identity inside Session (aliasing between its attributes and FullState):
        test_replay checks a run with the reload skipped gives the same log. It cannot see module
        globals (a deep copy shares them) and it is not a save/load round trip."""
        if self.skip_reload:
            return
        self.registry._games[self.gid]["session"] = copy.deepcopy(self.session)
        self._record("__reload__", True, None)

    def chance(self, x: float) -> bool:
        return self.p.random() < x

    def first_or(self, verb: str, x: float) -> bool:
        """Always take a rare verb the first time it is open in a career, then only sometimes —
        so coverage does not hang on which seeds happen to be in FUZZ_SEEDS."""
        return self.coverage.get(verb, [0, 0])[0] == 0 or self.chance(x)

    # -- the career --

    def play(self) -> list[str]:
        for year in range(self.max_years):
            if self.call("is_over"):
                break
            self.play_year(year)
        self.call("obituary_summary")
        return self.log

    def invalid_calls(self, board: list[dict]) -> None:
        """Error paths, so S2's Action wrappers keep the order of validation and mutation. Each
        call raises; the state it leaves behind is hashed like any other."""
        self.call("accept", index=len(board) + 5)
        unavailable = [o["index"] for o in board if not o["available"]]
        if unavailable:
            self.call("accept", index=self.p.choice(unavailable))
        self.call("advance_directing", project_index=99, action="pitch")
        self.call("multi_picture_deal_terms", film_count=0)

    def play_year(self, year: int) -> None:
        if year == 0:
            # No role exists yet in a fresh career: both verbs fail on the missing role.
            self.call("request_holdout")
            self.call("choose_release", strategy="wide", bid_policy="best")
        # A bug carries over to later years until a year has the offers it needs.
        refund = year >= self.bug_quarter_refund and "quarter_refund" not in self.bugs_reached
        second = year >= self.bug_second_film and "second_film" not in self.bugs_reached
        self.pull_menu(force_quarters=refund)
        reload_at = self.p.randrange(3) if year == self.reload_year else None
        if reload_at == 0:
            self.reload()
        board = self.call("offer_board", size=self.p.choice([None, None, 5, 12])) or []
        if year == self.bug_board_reset:
            board = self.call("offer_board") or []  # wipes the board just built (kept bug)
            self.bugs_reached.add("board_reset")
        # A bug year needs enough real offers to reach its bug; other years look a little.
        need = 2 if second else 1 if refund else 0
        for _ in range(8 if need else 3):
            if sum(o["available"] for o in board) >= max(need, 1) or not (need or self.chance(0.6)):
                break
            board = board + (self.call("generate_more_listings", count=self.p.choice([5, 10])) or [])
        if year == self.invalid_year:
            self.invalid_calls(board)
        directed = [o["director"]["id"] for o in board if o["director"]["id"]]
        if directed and self.chance(0.3):
            self.call("director_info", npc_id=self.p.choice(directed))
        if reload_at == 1:
            self.reload()
        available = [o["index"] for o in board if o["available"]]
        if year == self.bug_decline or not available or (not need and self.chance(0.12)):
            self.call("decline_board")  # reports every listing, offered or not (kept bug)
            if year == self.bug_decline and len(available) < len(board):
                self.bugs_reached.add("decline_unoffered")
        else:
            first = self.p.choice(available)
            before = self.call("actor_quarters_remaining_this_year") if refund else None
            self.acting(first)
            if refund:
                # accept() sets the year's spent quarters to the role's own count instead of
                # adding it (kept bug), refunding the check-ins made before it.
                after = self.call("actor_quarters_remaining_this_year")
                cost = next(o["quarters_required"] for o in board if o["index"] == first)
                if after is not None and before is not None and after > max(0, before - cost):
                    self.bugs_reached.add("quarter_refund")
                self.call("interact", npc_id=self._any_npc(), action="check_in")
            if second and len(available) > 1:
                self.acting(self.p.choice([i for i in available if i != first]))  # kept bug
                self.bugs_reached.add("second_film")
        if reload_at == 2:
            self.reload()
        if self.chance(0.7):
            self.directing()
        self.call("end_year")
        if self.chance(0.2):
            self.call("trades")

    def _any_npc(self) -> str:
        npcs = self.call("rolodex_summary") or []
        return self.p.choice(npcs)["id"] if npcs else "nobody"

    def pull_menu(self, force_quarters: bool) -> None:
        for _ in range(3 if force_quarters else self.p.randrange(3)):
            self.call("interact", npc_id=self._any_npc(),
                      action=self.p.choice(["check_in", "show_up", "read_agenda", "vouch", "shrug"]))
        for query in ("leverage_status", "application_status", "persona_status", "franchise_status",
                      "studio_relations_status", "director_relationship_status", "merchandising_status",
                      "multi_picture_deal_status", "actor_quarters_remaining_this_year", "standing_summary",
                      "age", "directing_unlocked"):
            if self.chance(0.25):
                self.call(query)
        if self.chance(0.3):
            self.call("try_advance_agent_tier")
        spinoffs = self.call("spinoff_options") or []
        if spinoffs and self.first_or("launch_spinoff", 0.4):
            self.call("launch_spinoff", franchise_id=self.p.choice(spinoffs)["franchise_id"])
        if self.call("multi_picture_deal_status") and self.chance(0.1):
            self.call("break_multi_picture_deal")
        if self.call("is_directing") and self.call("platform_expansion_available") and self.first_or("request_platform_expansion", 0.5):
            self.call("request_platform_expansion")
        if self.chance(0.04):
            self.call("cut_lifestyle_floor", new_floor_millions=self.p.choice([0.0, 0.05, 0.2, 0.5]))
        if not force_quarters and self.chance(0.05):
            self.call("disappear")

    def acting(self, index: int) -> None:
        self.call("accept", index=index)
        self.call("is_series")
        if self.call("holdout_available") and self.first_or("request_holdout", 0.5):
            outcome = self.call("request_holdout")
            if outcome and not outcome["proceeds"]:
                return
        bonus_types = [k for k, _ in Session.box_office_bonus_type_options()]
        bonus_type = self.p.choice(bonus_types)
        self.call("box_office_bonus_available", bonus_type=bonus_type)
        self.call("approvals_available")
        self.call("merchandising_available")
        self.call("choose_deal", want_approvals=self.chance(0.5), want_box_office_bonus=self.chance(0.6),
                  bonus_type=bonus_type, want_merchandising=self.chance(0.5))
        if self.call("multi_picture_deal_available") and self.first_or("sign_multi_picture_deal", 0.5):
            films = self.p.randint(2, 4)
            self.call("multi_picture_deal_terms", film_count=films)
            self.call("sign_multi_picture_deal", film_count=films)
        if self.chance(0.3):
            self.call("request_marketing_push")
        if self.call("script_notes_available"):
            self.call("choose_script_note", key=self.p.choice([k for k, _ in Session.script_note_options()] + ["nonsense"]))
        directors = self.call("available_directors") or []
        if directors and self.chance(0.4):
            self.call("request_director", npc_id=self.p.choice(directors)["id"])
        costars = self.call("costar_options") or []
        if costars and self.chance(0.6):
            self.call("choose_orientation", npc_id=self.p.choice(costars)["id"],
                      choice=self.p.choice([k for k, _ in Session.orientation_options()]))
        self.call("choose_prep", key=self.p.choice([k for k, _ in Session.prep_options()]))
        dials = [k for k, _ in Session.dial_options()]
        positions = [k for k, _ in Session.position_options()]
        for _ in self.call("episode_labels") or [None]:
            for _scene in Session.scene_names():
                self.call("play_scene", choices={d: self.p.choice(positions) for d in dials})
        self.call("rating_cut_available")
        preview = self.call("rating_preview")
        if preview and preview.get("cut_available"):
            self.call("choose_rating_stance", key=self.p.choice([k for k, _ in Session.rating_cut_options()]))
        if self.chance(0.3):
            self.call("streaming_bid_options")
        if self.chance(0.3):
            self.call("festival_bid_options")
        self.call("choose_release", strategy=self.p.choice([k for k, _ in Session.release_options()]),
                  bid_policy=self.p.choice(["best", "self"]))
        if self.call("awards_campaign_available"):
            categories = self.call("available_award_categories") or []
            if categories:
                self.call("run_awards_campaign", category=self.p.choice(categories),
                          spend_millions=self.p.choice([0.5, 1.0, 3.0]), attempt_category_fraud=self.chance(0.3))

    def directing(self) -> None:
        if not self.call("is_directing"):
            if self.chance(0.4):
                self.call("become_director")
            return
        for _ in range(6):
            if not self.call("quarters_remaining_this_year"):
                break
            if self.call("check_for_hire_offer"):
                if self.first_or("accept_hire_offer", 0.5):
                    self.call("accept_hire_offer")
                    continue
                self.call("decline_hire_offer")
            status = self.call("director_status") or {"projects": [], "can_start_new_project": False}
            if status["can_start_new_project"] and (not status["projects"] or self.chance(0.25)):
                self.pitch()
                status = self.call("director_status") or status
            projects = status["projects"]
            if not projects:
                break
            if len(projects) > 1 and self.chance(0.05):
                self.call("scrap_directing_project", project_index=self.p.choice(projects)["index"])
                continue
            index = self.p.choice(projects)["index"]
            if self.chance(0.2):
                self.call("director_box_office_bonus_available",
                          bonus_type=self.p.choice([k for k, _ in Session.box_office_bonus_type_options()]))
            if self.call("director_deal_available", project_index=index) and self.chance(0.3):
                self.call("push_director_deal_for_backend", project_index=index,
                          bonus_type=self.p.choice([k for k, _ in Session.box_office_bonus_type_options()]))
            action = self.p.choice([k for k, _ in Session.director_dev_action_options()])
            if action == "attach_star":
                targets = self.call("attach_star_target_options") or []
                if targets:
                    self.call("choose_attach_star_target", npc_id=self.p.choice(targets)["id"],
                              attachment_type=self.p.choice([k for k, _ in Session.attach_star_type_options()]))
            self.call("advance_directing", project_index=index, action=action)
        if self.call("director_awards_campaign_available"):
            self.call("run_director_awards_campaign", spend_millions=self.p.choice([0.5, 1.0, 3.0]))
        reboots = self.call("directing_reboot_options") or []
        if reboots and self.first_or("pitch_reboot", 0.3):
            self.call("pitch_reboot", franchise_id=self.p.choice(reboots)["franchise_id"])
        spinoffs = self.call("directing_spinoff_options") or []
        if spinoffs and self.first_or("launch_directing_spinoff", 0.2):
            self.call("launch_directing_spinoff", franchise_id=self.p.choice(spinoffs)["franchise_id"])

    def pitch(self) -> None:
        if self.chance(0.3):
            self.call("choose_adaptation_source_type",
                      source_type=self.p.choice([k for k, _ in Session.adaptation_source_type_options()]))
            self.call("choose_adaptation_licensing_fraction", fraction=self.p.choice([0.0, 0.3, 0.5, 1.0]))
        franchise_id = None
        options = self.call("directing_franchise_options") or []
        if options and self.chance(0.3):
            franchise_id = self.p.choice(options)["id"]
        started = self.call(
            "start_directing_project",
            genre=self.p.choice([k for k, _ in Session.director_genre_options()]),
            budget_tier=self.p.choice([k for k, _ in Session.director_budget_tier_options()]),
            self_financed=self.chance(0.15), franchise_id=franchise_id,
            new_franchise=franchise_id is None and self.chance(0.2),
        )
        if not started:
            return
        new = (self.call("director_status") or {"projects": []})["projects"]
        if not new:
            return
        index = new[-1]["index"]
        self.call("choose_director_script_note_action", project_index=index,
                  choice=self.p.choice([k for k, _ in Session.director_script_note_options()]))
        self.call("request_director_release_strategy", project_index=index,
                  strategy=self.p.choice([k for k, _ in Session.director_release_options()]))
        if self.chance(0.3):
            self.call("request_director_marketing_push_action", project_index=index)
        self.call("choose_director_casting_action", project_index=index,
                  choice=self.p.choice([k for k, _ in Session.director_casting_options()]))
        self.call("choose_director_shoot_style_action", project_index=index,
                  style=self.p.choice([k for k, _ in Session.director_shoot_style_options()]))


def fuzz_fixture_path(seed: int) -> Path:
    return FIXTURE_DIR / f"fuzz_seed_{seed}.txt"


def record_fuzz(seed: int) -> tuple[list[str], dict]:
    driver = FuzzDriver(seed)
    log = driver.play()
    header = [f"# fuzzed Session call log, seed {seed}, max_years={FUZZ_MAX_YEARS}",
              f"# recorded with Python {sys.version.split()[0]} (informational, not compared)",
              "# index verb result_hash state_hash"]
    return header + log, driver.coverage


def compare_fuzz(seed: int, expected_lines: list[str], max_years: int = FUZZ_MAX_YEARS) -> str | None:
    """None if the seed replays identically; otherwise the first diverging call."""
    driver = FuzzDriver(seed, max_years=max_years)
    log = driver.play()
    want = [line for line in expected_lines if line and not line.startswith("#")]
    for got, exp in zip(log, want):
        if got != exp:
            g, e = got.split(), exp.split()
            part = ("verb" if g[1] != e[1] else "result" if g[2] != e[2] else "state")
            return (f"seed {seed}: call {e[0]} ({e[1]}) — {part} differs: got {got!r}, want {exp!r}. "
                    f"Diff with: python -m callback.engine.simulation._replay dump {seed} {e[0]}")
    if len(log) != len(want):
        return f"seed {seed}: {len(log)} calls made, fixture has {len(want)}"
    if max_years == FUZZ_MAX_YEARS and driver.bugs_reached != KEPT_BUGS:
        return f"seed {seed}: replays identically but no longer reaches kept bugs {sorted(KEPT_BUGS - driver.bugs_reached)}"
    return None


# ---- command line -----------------------------------------------------------------------------

def _write(path: Path, lines: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def main(argv: list[str]) -> int:
    cmd = argv[1] if len(argv) > 1 else "check"
    if cmd == "record":
        _write(CLI_FIXTURE, record_cli())
        total: dict[str, list[int]] = {}
        for seed in FUZZ_SEEDS:
            lines, coverage = record_fuzz(seed)
            _write(fuzz_fixture_path(seed), lines)
            for k, (ok, raised) in coverage.items():
                t = total.setdefault(k, [0, 0])
                t[0] += ok
                t[1] += raised
        _print_coverage(total)
        return 0
    if cmd == "check":
        failures = []
        cli_expected = parse_cli_fixture(CLI_FIXTURE.read_text(encoding="utf-8"))
        for seed in CLI_SEEDS:
            failures.append(compare_cli(seed, cli_expected[seed]))
        for seed in FUZZ_SEEDS:
            failures.append(compare_fuzz(seed, fuzz_fixture_path(seed).read_text(encoding="utf-8").splitlines()))
        failures = [f for f in failures if f]
        print("\n".join(failures) if failures else "all replays identical")
        return 1 if failures else 0
    if cmd == "coverage":
        total = {}
        for seed in FUZZ_SEEDS:
            driver = FuzzDriver(seed)
            driver.play()
            for k, (ok, raised) in driver.coverage.items():
                t = total.setdefault(k, [0, 0])
                t[0] += ok
                t[1] += raised
        _print_coverage(total)
        return 0
    if cmd == "dump":
        seed, index = int(argv[2]), int(argv[3])
        driver = FuzzDriver(seed, dump_at=index)
        driver.play()
        print(json.dumps(driver.dumped, indent=1, ensure_ascii=True))
        return 0
    print(__doc__)
    return 2


def _print_coverage(total: dict[str, list[int]]) -> None:
    public = sorted(n for n in dir(Session) if not n.startswith("_") and callable(getattr(Session, n)))
    print(f"{'verb':40} {'ok':>6} {'raised':>6}")
    for name in public:
        ok, raised = total.get(name, [0, 0])
        print(f"{name:40} {ok:6} {raised:6}")
    for name in sorted(set(total) - set(public)):
        print(f"{name:40} {total[name][0]:6} {total[name][1]:6}")


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
