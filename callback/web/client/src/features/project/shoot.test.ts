// web-design/15-the-shoot.md — the shoot's view models, against real engine payloads.
//
// 15 §3.1a calls the shoot "the highest-value writing surface in the game", and the reason is that
// the trade it has to make legible — the film gets better / nobody notices you — exists in the
// engine already and was completely invisible. That makes these the view models most worth
// pinning: if the note, the instinct disclosure, or the escalation line is wrong, the screen is
// decoration over a mechanic the player still cannot see.
//
// The fixtures below are VERBATIM captures from a running Session (seed 11), not hand-written
// shapes — a hand-written fixture tests the test's idea of the engine, which is the drift these
// are here to catch.
import { describe, expect, it } from "vitest";

import { money } from "../../ui/bands";

import {
  ESCALATION,
  INSTINCT_READ,
  PLAY_AS_ASKED_READ,
  RATING,
  SCENE_OUTCOME,
} from "../../copy/project";
import {
  allDialsSet,
  costVm,
  dialRows,
  emptySceneFlow,
  escalationLine,
  playsFor,
  resolvedDials,
  sceneOutcomeLine,
  sceneVm,
} from "./viewmodel";

/** Session.scene_brief(0), seed 11, conservatory actor. */
const SCENE_BRIEF = {
  index: 0,
  name: "the setup",
  shape: "confession",
  description: "A room with one door. You tell them the thing you have not told anyone.",
  pivot: "Size",
  note: { Energy: "Match it", Size: "Match it", Warmth: "Match it", Tempo: "Match it" },
  note_keys: { energy: "with", volume: "with", warmth: "with", speed: "with" },
  instinct_read: { level: "full_read", diverges: true, dials: ["Size"] },
  takes_used: 0,
  takes_max: 3,
};

/** Session.scene_cost_preview(0, {volume: "beyond"}) and (0, {}) from the same run. */
const COST_RISKY = { cost: 1, budget: 4.9, over_budget: false, took_risk: true };
const COST_AS_ASKED = { cost: 0, budget: 4.9, over_budget: false, took_risk: false };

describe("15 §2 — the scene brief", () => {
  const vm = sceneVm(SCENE_BRIEF);

  it("maps the engine's pivot LABEL back to the dial key the plays are keyed by", () => {
    // The engine says "Size"; PLAYS is keyed "volume". Getting this wrong silently renders the
    // wrong four plays for the scene, which is the whole screen.
    expect(vm.pivotLabel).toBe("Size");
    expect(vm.pivotDial).toBe("volume");
  });

  it("carries the note as engine keys, so choices price against the same baseline the engine uses", () => {
    expect(vm.noteKeys).toEqual({ energy: "with", volume: "with", warmth: "with", speed: "with" });
  });

  it("names the diverging dial when instinct has earned the full read", () => {
    expect(vm.instinctLevel).toBe("full_read");
    expect(vm.instinctLine).toBe(INSTINCT_READ.fullRead(["Size"]));
  });

  it("18 §2.2 — a director who is wrong reads MORE confident, not less", () => {
    // This is the tell, and it is the one piece of characterisation the shoot turns on.
    const confident = sceneVm(SCENE_BRIEF);
    const agreeing = sceneVm({
      ...SCENE_BRIEF,
      instinct_read: { level: "full_read", diverges: false, dials: null },
    });
    expect(confident.noteLine).not.toBe(agreeing.noteLine);
    expect(agreeing.instinctLine).toBe(INSTINCT_READ.agrees);
  });

  it("18 §2.3 — note_only renders NOTHING, because you don't know that you don't know", () => {
    const quiet = sceneVm({
      ...SCENE_BRIEF,
      instinct_read: { level: "note_only", diverges: true, dials: null },
    });
    // Silence is the correct UI here. A placeholder would leak that there was something to notice.
    expect(quiet.instinctLine).toBeNull();
  });

  it("something_off says a note is wrong without saying which dial", () => {
    const uneasy = sceneVm({
      ...SCENE_BRIEF,
      instinct_read: { level: "something_off", diverges: true, dials: null },
    });
    expect(uneasy.instinctLine).toBe(INSTINCT_READ.something_off);
    expect(uneasy.divergingDials).toEqual([]);
  });

  it("is total against an empty dict — a stated fallback, never undefined in a render", () => {
    const empty = sceneVm({});
    expect(empty.name).toBeTruthy();
    expect(empty.description).toBeTruthy();
    expect(empty.noteLine).toBeTruthy();
    expect(Object.keys(empty.noteKeys)).toHaveLength(4);
  });
});

describe("15 §3.3 — the plays", () => {
  const vm = sceneVm(SCENE_BRIEF);
  const plays = playsFor(vm);

  it("offers all four positions on the scene's pivot dial", () => {
    expect(plays.map((p) => p.position)).toEqual(["with", "beneath", "beyond", "against"]);
  });

  it("marks the play that is exactly what was asked for — free, whatever was asked", () => {
    const asked = plays.filter((p) => p.asAsked);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.position).toBe("with");
    expect(asked[0]!.read).toBe(PLAY_AS_ASKED_READ);
  });

  it("15 §1a — holding back and going big read as different bets, not the same one", () => {
    // The two facts the writing has to carry, because the player will otherwise never learn them.
    const beneath = plays.find((p) => p.position === "beneath")!;
    const beyond = plays.find((p) => p.position === "beyond")!;
    expect(beneath.read).not.toBe(beyond.read);
    expect(beneath.read).toBeTruthy();
    expect(beyond.read).toBeTruthy();
  });
});

describe("15 — the longhand editor", () => {
  const vm = sceneVm(SCENE_BRIEF);

  it("shows four dials with the pivot marked and what was asked on each", () => {
    const rows = dialRows(vm, emptySceneFlow(0));
    expect(rows.map((r) => r.dial)).toEqual(["energy", "volume", "warmth", "speed"]);
    expect(rows.filter((r) => r.isPivot).map((r) => r.dial)).toEqual(["volume"]);
    expect(rows.every((r) => r.options.filter((o) => o.asAsked).length === 1)).toBe(true);
  });

  it("an unanswered dial resolves to the note — the same merge the engine does", () => {
    // `choices.get(d, note[d])` on the engine side. If these disagree, the preview lies about what
    // committing will cost.
    const flow = emptySceneFlow(0);
    expect(resolvedDials(flow, vm.noteKeys)).toEqual(vm.noteKeys);
    expect(allDialsSet(flow)).toBe(false);

    const pushed = { ...flow, dials: { ...flow.dials, volume: "beyond" } };
    expect(resolvedDials(pushed, vm.noteKeys)).toEqual({ ...vm.noteKeys, volume: "beyond" });
  });
});

describe("16 — the contrast budget is a sentence, never a gauge", () => {
  it("following the note sits at the top of the ladder", () => {
    expect(costVm(COST_AS_ASKED).line).toBe(ESCALATION[0]);
  });

  it("spending against the note moves down it", () => {
    const risky = costVm(COST_RISKY);
    expect(risky.tookRisk).toBe(true);
    expect(risky.line).not.toBe(ESCALATION[0]);
    expect(ESCALATION).toContain(risky.line);
  });

  it("over budget is always the last line — running out is the end of the story", () => {
    expect(escalationLine(9, 4.9, true)).toBe(ESCALATION[ESCALATION.length - 1]);
  });

  it("never returns anything but a rung of the ladder", () => {
    for (const cost of [0, 0.5, 1, 2, 3, 4, 4.9, 5, 100]) {
      expect(ESCALATION).toContain(escalationLine(cost, 4.9, cost > 4.9));
    }
  });

  it("a zero budget still produces a sentence rather than a divide-by-zero", () => {
    expect(ESCALATION).toContain(escalationLine(2, 0, false));
  });
});

describe("the scene outcome", () => {
  it("falls back to the honest line when the engine reports nothing", () => {
    // The engine computes all five outcomes and does not report them per scene. `unread` is the
    // truthful line — nothing in the room tells you which one you just got — and it must never be
    // a blank screen.
    expect(sceneOutcomeLine(null)).toBe(SCENE_OUTCOME["unread"]);
    expect(sceneOutcomeLine("not_a_real_kind")).toBe(SCENE_OUTCOME["unread"]);
  });

  it("renders each of the five real outcomes when one is supplied", () => {
    for (const kind of [
      "matched_right",
      "matched_wrong",
      "diverged_right",
      "diverged_wrong",
      "transcendent",
    ]) {
      expect(sceneOutcomeLine(kind)).toBe(SCENE_OUTCOME[kind]);
    }
  });
});

describe("06 §The Cut — the rating stances are keyed, not positional", () => {
  // Session.rating_cut_options() returns [cut, release_as_shot] in THAT order. Reading the copy
  // off the list position put each card's prose against the other card's engine label, so the one
  // that said "Make the case. Keep it as shot." sent the cut — the player silently getting the
  // opposite of what they picked. These are actor/rating.py's own key values.
  const ENGINE_KEYS = ["cut", "release_as_shot"];

  it("has copy for every stance the engine offers", () => {
    for (const key of ENGINE_KEYS) {
      expect(RATING.stances[key], `no copy for rating stance "${key}"`).toBeDefined();
      expect(RATING.stances[key]!.label).toBeTruthy();
      expect(RATING.stances[key]!.read).toBeTruthy();
    }
  });

  it("binds keeping the film to release_as_shot and giving in to cut", () => {
    // The one assertion that actually catches the inversion: which key carries which promise.
    expect(RATING.stances["release_as_shot"]!.label).toContain("Keep it as shot");
    expect(RATING.stances["cut"]!.label).toBe("Let it go.");
    // …and the reads follow their labels: one spends standing, the other spends nothing.
    expect(RATING.stances["release_as_shot"]!.read).toContain("standing");
    expect(RATING.stances["cut"]!.read).toContain("nothing");
  });
});

describe("16 — money reads as money, in both directions", () => {
  // Every acting line in the game ends the career insolvent (06-SANDBOX-FINDINGS §5), so the
  // negative case is the hub's normal money line rather than an edge case. It used to render the
  // sign inside the currency: "$-470K".
  it("puts the sign outside the currency", () => {
    expect(money(-0.47)).toBe("−$470K");
    expect(money(-2.4)).toBe("−$2.4M");
    expect(money(-1500)).toBe("−$1.5B");
  });

  it("leaves positive money exactly as it was", () => {
    expect(money(0.47)).toBe("$470K");
    expect(money(2.4)).toBe("$2.4M");
    expect(money(1500)).toBe("$1.5B");
  });

  it("states a fallback rather than rendering NaN where a number should be", () => {
    for (const nothing of [null, undefined, NaN, Infinity]) {
      expect(money(nothing as number)).toBe("—");
    }
  });
});
