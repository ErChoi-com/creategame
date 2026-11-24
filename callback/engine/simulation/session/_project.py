"""design/part-04-the-actor.md §4.6-4.7 and part-05-the-work.md §5.12-5.19 — prep, the
collaborators, and the three moments on set.

A mixin of the Session façade (see session/__init__.py). Same contract as the whole
façade: plain method calls in, plain data out — no engine dataclass crosses it.
"""
from __future__ import annotations

from dataclasses import replace
import math

from callback.engine.actor.performance import TAKE_MAX_PER_SCENE, request_take, take_sigma_scale
from callback.engine.actor.positions import (
    AGAINST,
    BEYOND,
    DIALS,
    DIAL_LABELS,
    PLAYER_LABELS,
    POSITIONS,
    contrast_budget,
    generosity,
    position_distance_cost,
    upstaging,
)
from callback.engine.actor.prep import PREP_OPTIONS, WING_IT
from callback.engine.actor.rating import (
    RATING_CUT,
    RATING_RELEASE_AS_SHOT,
    near_boundary,
    rating_band,
    rating_score,
)
from callback.engine.actor.scenes import build_scenes, instinct_read_level
from callback.engine.actor.studios import STUDIOS
from callback.engine.core.script_notes import SCRIPT_NOTE_OPTIONS, apply_script_note
from callback.engine.core.util import clamp
from callback.engine.simulation._relationships import trust_band
from callback.engine.simulation.bands import band, relationship_band
class ProjectMixin:
    """design/part-04-the-actor.md §4.6-4.7 and part-05-the-work.md §5.12-5.19 — prep, the"""

    # ---- script notes (§5.15) — only if the Deal secured script approval --------------------
    def script_notes_available(self) -> bool:
        return "script" in self._approvals

    @staticmethod
    def script_note_options() -> list[tuple[str, str]]:
        return [
            ("clarity", "Push for clarity — audiences follow it, critics call it obvious"),
            ("ambiguity", "Push for ambiguity — critics lean in, audiences find it cold"),
            ("your_part", "Push for your part — you read better, the script reads worse"),
            ("whole_film", "Push for the whole film — nothing in it for you, but it gets better"),
        ]

    def choose_script_note(self, key: str) -> None:
        self._script_note = apply_script_note(key) if key in SCRIPT_NOTE_OPTIONS else None

    # ---- the rating (§5.19) — read off the palette the moment it's generated in accept() -----
    def rating_preview(self) -> dict:
        """The film's own RatingScore/band, fixed since accept() and untouched by anything you do
        between now and release — callable any time mid-project, not just at Post & Release.

        v30 — was missing role.is_animation here (career.py's own resolve_quality already passes
        it), so an animated project's preview silently ignored rating.ANIMATION_RATING_OFFSET
        (-18) and showed a harsher band than the film would actually resolve to. The preview and
        the real resolved rating now read the exact same inputs."""
        score = rating_score(self._palette.intensity, self._role.genre, self._role.is_animation)
        return {"band": rating_band(score), "cut_available": near_boundary(score)}

    def rating_cut_available(self) -> bool:
        return self.rating_preview()["cut_available"]

    @staticmethod
    def rating_cut_options() -> list[tuple[str, str]]:
        return [
            (RATING_CUT, "Cut for the friendlier rating — the compromise shows on screen"),
            (RATING_RELEASE_AS_SHOT, "Release as shot — the harder rating, the film you made"),
        ]

    def choose_rating_stance(self, key: str) -> None:
        self._requested_rating_stance = key if key in (RATING_CUT, RATING_RELEASE_AS_SHOT) else RATING_RELEASE_AS_SHOT

    def available_directors(self) -> list[dict]:
        return [
            {"id": n.npc_id, "relationship": relationship_band(n.relationship_state),
             "favour_balance": self.state.leverage.favours.balance(n.npc_id),
             "trust": self._director_trust(n.npc_id),
             "cost": self.DIRECTOR_REQUEST_FAVOUR_COST}
            for n in self.state.rolodex.tracked() if n.npc_type == "director"
        ]

    def _director_trust(self, npc_id: str) -> dict | None:
        rel = self.state.director_relations.get(npc_id)
        if rel is None:
            return None
        return {"projects_together": rel.projects_together, "trust_band": trust_band(rel.trust)}

    # ---- studio and director relationships — profit and loss, remembered -------------------
    def studio_relations_status(self) -> list[dict]:
        return [
            {"studio_name": STUDIOS[rel.subject_id].name, "projects_together": rel.projects_together,
             "trust_band": trust_band(rel.trust), "net_profit_millions": round(rel.net_profit_millions, 1)}
            for rel in self.state.studio_relations.values()
        ]

    def director_relationship_status(self) -> list[dict]:
        return [
            {"id": rel.subject_id, "projects_together": rel.projects_together,
             "trust_band": trust_band(rel.trust), "net_profit_millions": round(rel.net_profit_millions, 1)}
            for rel in self.state.director_relations.values()
        ]

    def request_director(self, npc_id: str) -> str:
        favours = self.state.leverage.favours
        if not favours.can_spend(npc_id, self.DIRECTOR_REQUEST_FAVOUR_COST):
            return "They don't owe you enough for that yet."
        self.state = replace(self.state, leverage=replace(
            self.state.leverage, favours=favours.spend(npc_id, self.DIRECTOR_REQUEST_FAVOUR_COST),
        ))
        self._requested_director_npc_id = npc_id
        return "They're directing this one."

    # ---- your scene partner — how you play toward them this project ------------------------
    def costar_options(self) -> list[dict]:
        return [
            {"id": n.npc_id, "relationship": relationship_band(n.relationship_state)}
            for n in self.state.rolodex.tracked() if n.npc_type == "costar"
        ]

    @staticmethod
    def orientation_options() -> list[tuple[str, str]]:
        return [
            ("neutral", "Play it straight"),
            ("generous", "Be generous — let them have the moment"),
            ("upstage", "Take the moment — upstage them"),
        ]

    def choose_orientation(self, npc_id: str | None, choice: str) -> None:
        self._orientation_npc_id = npc_id
        if choice == "generous":
            self._orientation_effect = generosity()
        elif choice == "upstage":
            self._orientation_effect = upstaging()
        else:
            self._orientation_effect = None

    # ---- resuming a project in progress -------------------------------------------------------
    def project_status(self) -> dict | None:
        """web-design/17 §1.6 — where the player is inside the project they are actually working,
        or None when there isn't one.

        A caller that goes away and comes back (a browser reload; the web client holds its screen
        stack in memory, not on disk) otherwise has no way to find its way back into a half-shot
        film — and, worse, nothing stopping it accepting a second role on top of the first. Every
        field here is a plain number, string or bool that some other Session method already
        reports; this method's only new information is WHERE IN THE CHAIN you are.

        `scenes_played`/`scenes_total` are the real counts play_scene() works against — a film is
        one pass through scene_names(), a season is two (see episode_labels()). Together with
        `prep_chosen` they locate the project exactly: nothing played and no prep is the top of the
        chain, part-way through is that scene, and all of them played is the cut. No separate
        "which screen" field, because a stored screen name is a second source of truth about a
        position the counts already fix."""
        if not self._project_in_progress or self._role is None:
            return None
        per_pass = len(self.scene_names())
        passes = len(self.episode_labels()) if self.is_series() else 1
        return {
            "genre": self._role.genre,
            "billing": self._role.billing,
            "is_series": self.is_series(),
            "prep_chosen": self._prep_choice is not None,
            "scenes_played": len(self._scenes),
            "scenes_total": per_pass * passes,
            # …and how long ONE pass is, because scene_brief() is indexed within a pass, not
            # across the project: a season plays scene_names() twice, so its fourth played scene
            # is brief 0 again. A caller that indexes briefs by scenes_played walks off the end at
            # the finale.
            "scenes_per_pass": per_pass,
        }

    # ---- prep -----------------------------------------------------------------------------
    @staticmethod
    def prep_options() -> list[tuple[str, str]]:
        return [(o, o.replace("_", " ")) for o in PREP_OPTIONS if o != WING_IT]

    def choose_prep(self, key: str) -> None:
        self._prep_choice = key

    # ---- the shoot ----------------------------------------------------------------------------
    def is_series(self) -> bool:
        return self._role is not None and self._role.project_type == "series"

    def episode_labels(self) -> list[str]:
        """§5.18 — how many real, played passes through scene_names() this project needs: one for
        a film, two (premiere, finale) for a series — everything between is a discounted echo,
        never a played scene at all. A film's own single implicit pass has no label of its own."""
        return ["premiere", "finale"] if self.is_series() else [""]

    @staticmethod
    def scene_names() -> list[str]:
        return ["the setup", "the turn", "the resolution"]

    @staticmethod
    def dial_options() -> list[tuple[str, str]]:
        return [(d, DIAL_LABELS[d]) for d in DIALS]

    @staticmethod
    def position_options() -> list[tuple[str, str]]:
        return [(p, PLAYER_LABELS[p]) for p in POSITIONS]

    def _director_vision_for_project(self) -> float:
        """The Vision the note is written with. A director the player specifically asked for is a
        known quantity (their Rolodex skill read); anyone else is the film's own NPC, read off the
        role's own scale — a bigger picture attracts a better director, on average."""
        if self._requested_director_npc_id is not None:
            npc = self.state.rolodex.people.get(self._requested_director_npc_id)
            if npc is not None:
                return clamp(npc.affinity + 25.0, 0.0, 100.0)
        return clamp(45.0 + 12.0 * math.log10(max(self._role.film_budget_millions, 1.0)), 0.0, 100.0)

    def _ensure_project_scenes(self) -> None:
        if self._project_scenes or self._role is None:
            return
        count = 6 if self.is_series() else 3
        self._project_scenes = build_scenes(
            count, self._role.genre, self._director_vision_for_project(), self._scene_rng)

    def scene_brief(self, index: int) -> dict:
        """web-design/15-the-shoot.md §2 — what this scene is, and what you were told to do.

        The shoot used to be four abstract dials against no fiction: there was nothing to have an
        opinion *about*. This is the fiction — the beat, the director's note, and (at Instinct high
        enough to have earned it) how much that note can be trusted.

        `instinct_read` is a disclosure level, never a power: 'note_only' shows the note alone,
        'something_off' says a note is wrong without saying which dial, 'full_read' names the
        dials. The scene's truth is identical in all three cases — what changes is what a
        professional with that much instinct would notice, which is exactly 00's pillar 2."""
        if self._role is None:
            raise ValueError("no role in progress — accept() a listing first")
        self._ensure_project_scenes()
        if not (0 <= index < len(self._project_scenes)):
            raise ValueError(f"no scene {index} on this project — see scene_names()")
        scene = self._project_scenes[index]
        level = instinct_read_level(self.state.actor.attrs.instinct)
        diverging = scene.diverging_dials()
        if level == "full_read" and diverging:
            read = {"level": level, "diverges": True,
                    "dials": [DIAL_LABELS[d] for d in diverging]}
        elif level == "something_off" and diverging:
            read = {"level": level, "diverges": True, "dials": None}
        else:
            read = {"level": level, "diverges": False, "dials": None}
        return {
            "index": index,
            "name": self.scene_names()[index % len(self.scene_names())],
            "shape": scene.shape,
            "description": scene.description,
            "pivot": DIAL_LABELS[scene.pivot],
            "note": {DIAL_LABELS[d]: PLAYER_LABELS[scene.note[d]] for d in DIALS},
            "note_keys": dict(scene.note),
            "instinct_read": read,
            "takes_used": self._takes_this_scene,
            "takes_max": TAKE_MAX_PER_SCENE,
        }

    def scene_cost_preview(self, index: int, choices: dict[str, str]) -> dict:
        """§A.4 (E4) — what this set of plays would cost against the contrast budget, priced as
        distance from the note. Pure preview: it changes nothing. Feeds 16's escalation line, which
        is a sentence that rewords as you deviate, never a gauge."""
        if self._role is None:
            raise ValueError("no role in progress — accept() a listing first")
        self._ensure_project_scenes()
        if not (0 <= index < len(self._project_scenes)):
            raise ValueError(f"no scene {index} on this project — see scene_names()")
        note = self._project_scenes[index].note
        budget = contrast_budget(self.state.actor.attrs.craft, self._director_vision_for_project())
        cost = sum(position_distance_cost(note[d], choices.get(d, note[d])) for d in DIALS)
        over = max(0.0, cost - budget)
        return {
            "cost": cost,
            "budget": round(budget, 1),
            "over_budget": over > 0,
            "took_risk": any(choices.get(d, note[d]) in (BEYOND, AGAINST) for d in DIALS),
        }

    def take_available(self) -> bool:
        """§A.5 (E5) — whether there is any point asking for another one. False once the hard
        per-scene ceiling is reached; otherwise the ask itself is what resolves."""
        return self._role is not None and self._takes_this_scene < TAKE_MAX_PER_SCENE

    def request_take(self) -> dict:
        """Ask the director to go again. Granted on the room's real conditions (their Command,
        how lean the shoot is, what they think of you, your billing, how many you've already
        had) — never on request. A granted take narrows the variance and keeps the better
        result; it costs Condition and a little of the director's patience either way."""
        if not self.take_available():
            raise ValueError("no take available — check take_available() first")
        director_vision = self._director_vision_for_project()
        relationship = 50.0
        if self._requested_director_npc_id is not None:
            npc = self.state.rolodex.people.get(self._requested_director_npc_id)
            if npc is not None:
                relationship = npc.affinity
        granted = request_take(
            self.rng,
            director_command=director_vision,
            director_efficiency=50.0,
            director_relationship=relationship,
            billing=self._role.billing,
            takes_already_granted=self._takes_this_scene,
        )
        if granted:
            self._takes_this_scene += 1
            self._take_sigma_scale = take_sigma_scale(self._takes_this_scene)
        return {
            "granted": granted,
            "takes_used": self._takes_this_scene,
            "takes_max": TAKE_MAX_PER_SCENE,
            "message": (
                "They reset. Once more."
                if granted else
                "They've got it. Moving on."
            ),
        }

    def scene_orientation_options(self, index: int) -> list[dict]:
        """§A.4 (E6) — orientation was a single project-level stance chosen once and applied to
        every scene identically, which meant "how do I play toward this person" was answered once
        per film rather than per moment. This is the same three choices, asked per scene, which is
        where the decision actually lives."""
        if self._role is None:
            raise ValueError("no role in progress — accept() a listing first")
        self._ensure_project_scenes()
        partners = self.costar_options()
        return [
            {"key": k, "label": lbl, "partners": partners}
            for k, lbl in self.orientation_options()
        ]

    def choose_scene_orientation(self, index: int, choice: str, npc_id: str | None = None) -> None:
        """Set the stance for one scene, and optionally WHO it is played toward.

        The project-level choose_orientation() still works and still applies to any scene that
        never set its own — a caller that doesn't play scene by scene is unchanged.

        `npc_id` matters more than it looks: generosity's `you_favour` is credited to a named
        co-star (simulation.full_career's `costar_id`, which reads orientation_npc_id). A stance
        chosen with nobody attached earns nothing at all, so the per-scene interface without this
        parameter could set a stance and silently drop the favour it was supposed to buy — see
        costar_options() for who is available to name.
        """
        if choice not in {k for k, _ in self.orientation_options()}:
            raise ValueError(f"unknown orientation: {choice}")
        while len(self._scene_orientations) <= index:
            self._scene_orientations.append("neutral")
            self._scene_orientation_npcs.append(None)
        self._scene_orientations[index] = choice
        self._scene_orientation_npcs[index] = npc_id

    def _resolved_orientation_npc_id(self) -> str | None:
        """Which co-star the project's orientation actually centred on.

        Scenes can each name a different partner, but a film credits ONE — so this is whoever was
        played toward most often across the scenes that took a real stance. Ties go to the earliest,
        which keeps it deterministic. Falls back to the project-level choice when no scene named
        anyone.
        """
        named = [
            npc
            for stance, npc in zip(self._scene_orientations, self._scene_orientation_npcs)
            if npc is not None and stance in ("generous", "upstage")
        ]
        if not named:
            return self._orientation_npc_id
        return max(dict.fromkeys(named), key=named.count)

    def _resolved_orientation_effect(self):
        """§A.4 (E6) — the orientation actually applied at resolution.

        E6 moved orientation from one project-level stance to a per-scene one, and
        choose_scene_orientation() has stored those choices since. Nothing ever read them back:
        only the project-level `_orientation_effect` reached resolve_shoot(), so a caller playing
        scene by scene — which is the interface E6 exists to provide — got no effect at all.

        The per-scene stances are combined as a MEAN, not a sum. positions.generosity() and
        upstaging() were tuned as a single project-level application, so summing three of them
        would silently triple a balance constant under cover of a UI change. Averaging keeps the
        tuned magnitude exactly: every scene generous is identical to project-level generous, and a
        mixed shoot lands proportionally between them, which is what a per-scene decision should
        mean.

        Falls back to the project-level effect when no scene ever set its own, so a caller that
        doesn't play scene by scene is unchanged.
        """
        stances = [st for st in self._scene_orientations if st in ("generous", "upstage")]
        if not stances:
            return self._orientation_effect
        played = max(len(self._scene_orientations), 1)
        effects = [generosity() if st == "generous" else upstaging() for st in stances]
        return replace(
            effects[0],
            you_spotlight=sum(e.you_spotlight for e in effects) / played,
            them_spotlight=sum(e.them_spotlight for e in effects) / played,
            film_craft_contribution=sum(e.film_craft_contribution for e in effects) / played,
            you_favour=sum(e.you_favour for e in effects) / played,
            affinity_delta=sum(e.affinity_delta for e in effects) / played,
        )

    def play_scene(self, choices: dict[str, str]) -> None:
        """Call once per scene, in order (3 calls total per project — see scene_names())."""
        self._ensure_project_scenes()
        idx = len(self._scenes)
        if idx < len(self._project_scenes):
            note = self._project_scenes[idx].note
            self._took_risk_this_scene = any(
                choices.get(d, note[d]) in (BEYOND, AGAINST) for d in DIALS)
        self._scenes.append(choices)
        # Takes are per scene (§A.5) — the next one starts from a full-variance roll again.
        self._takes_this_scene = 0
        self._take_sigma_scale = 1.0
