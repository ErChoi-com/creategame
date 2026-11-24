// web-design/08-frontend-architecture.md §7 — view-model tests, against the bug class that hurt
// most: a builder handed an unexpected shape silently dropping a field.
//
// Every builder here is fed a DELIBERATELY MALFORMED payload as well as a good one. A view model
// that returns `undefined` from bad input is how a blank render reaches a player; a view model that
// returns a stated fallback is how it doesn't.
import { describe, expect, it } from "vitest";

import {
  ATTR_POOL,
  ambitionOptions,
  attributesVm,
  attrsForStart,
  backgroundOptions,
  canDecrement,
  canIncrement,
  emptyFlow,
} from "./viewmodel";
import { ATTRIBUTE_STATEMENTS, SACRIFICES, summaryLine } from "../../copy/origin";

describe("backgroundOptions", () => {
  it("narrows the engine's 3-tuple shape", () => {
    const raw = [
      ["conservatory", "Conservatory", "Trained. Broke. Unknown."],
      ["family_money", "Family money", "The rent's solved."],
    ];
    const out = backgroundOptions(raw);
    expect(out).toHaveLength(2);
    expect(out[0]!.key).toBe("conservatory");
    expect(out[0]!.name).toBe("Conservatory");
    // The vignette comes from the copy module, not the engine.
    expect(out[0]!.vignette).toContain("Three years of technique");
  });

  it("falls back to the engine tagline for a background with no vignette written yet", () => {
    // Guards the real failure mode: a background added engine-side would otherwise render an
    // empty card, because the client's copy map wouldn't know about it.
    const out = backgroundOptions([["brand_new", "Brand new", "A tagline from the engine."]]);
    expect(out[0]!.vignette).toBe("A tagline from the engine.");
  });

  it("survives a malformed payload rather than throwing into a render", () => {
    expect(backgroundOptions(null)).toEqual([]);
    expect(backgroundOptions("not a list")).toEqual([]);
    expect(backgroundOptions([[], ["only_key"]])).toEqual([]);
    // A 2-tuple (no tagline) still yields a usable option with a stated fallback, not undefined.
    const out = backgroundOptions([["k", "K"]]);
    expect(out[0]!.tagline).toBe("");
    expect(out[0]!.vignette).toBe("");
  });
});

describe("ambitionOptions", () => {
  it("narrows the standard 2-tuple options shape", () => {
    const out = ambitionOptions([["work", "The Work"], ["prize", "The Prize"]]);
    expect(out).toEqual([
      { key: "work", label: "The Work" },
      { key: "prize", label: "The Prize" },
    ]);
  });

  it("drops malformed rows instead of emitting undefined labels", () => {
    const out = ambitionOptions([["work", "The Work"], ["orphan"], null, 42]);
    expect(out).toEqual([{ key: "work", label: "The Work" }]);
  });
});

describe("attributesVm", () => {
  it("reports the pool honestly and blocks continuing until it is fully spent", () => {
    const flow = emptyFlow();
    const empty = attributesVm(flow, [...ATTRIBUTE_STATEMENTS]);
    expect(empty.spent).toBe(0);
    expect(empty.remaining).toBe(ATTR_POOL);
    // Leaving points on the table isn't a choice, it's an unfinished form.
    expect(empty.canContinue).toBe(false);

    flow.attrs.craft = 6;
    flow.attrs.instinct = 6;
    const full = attributesVm(flow, [...ATTRIBUTE_STATEMENTS]);
    expect(full.spent).toBe(ATTR_POOL);
    expect(full.remaining).toBe(0);
    expect(full.canContinue).toBe(true);
  });

  it("returns a row per statement, never a missing value", () => {
    const vm = attributesVm(emptyFlow(), [...ATTRIBUTE_STATEMENTS]);
    expect(vm.rows).toHaveLength(4);
    for (const row of vm.rows) {
      expect(typeof row.value).toBe("number");
      expect(row.statement.length).toBeGreaterThan(0);
    }
  });
});

describe("the pool bounds", () => {
  it("stops at the per-attribute ceiling and at the pool total", () => {
    const flow = emptyFlow();
    flow.attrs.craft = 6; // ATTR_MAX
    expect(canIncrement(flow, "craft")).toBe(false);
    expect(canIncrement(flow, "instinct")).toBe(true);

    flow.attrs.instinct = 6; // pool now fully spent
    expect(canIncrement(flow, "presence")).toBe(false);
  });

  it("stops at zero going down", () => {
    const flow = emptyFlow();
    expect(canDecrement(flow, "craft")).toBe(false);
    flow.attrs.craft = 1;
    expect(canDecrement(flow, "craft")).toBe(true);
  });
});

describe("attrsForStart", () => {
  it("folds the sacrifice's deltas into the distribution", () => {
    // The sacrifice is client-authored content (03 §2) — the engine has no notion of it, so the
    // client owns the trade and hands the engine one resolved dict.
    const flow = emptyFlow();
    flow.attrs.craft = 4;
    flow.sacrifice = "people"; // +6 craft
    const out = attrsForStart(flow);
    expect(out.craft).toBe(10);
    expect(out.instinct).toBe(0);
  });

  it("emits every attribute key even with no sacrifice chosen", () => {
    // start() takes a dict; a missing key would silently take the engine default and quietly
    // undo the player's authoring.
    const out = attrsForStart(emptyFlow());
    expect(Object.keys(out).sort()).toEqual(["craft", "instinct", "presence", "resilience"]);
    for (const v of Object.values(out)) expect(typeof v).toBe("number");
  });

  it("handles an unknown sacrifice key without dropping the distribution", () => {
    const flow = emptyFlow();
    flow.attrs.presence = 5;
    flow.sacrifice = "not_a_real_sacrifice";
    expect(attrsForStart(flow).presence).toBe(5);
  });
});

describe("summaryLine", () => {
  it("says what a person IS, never a stat readout", () => {
    const line = summaryLine({ craft: 6, instinct: 1, presence: 0, resilience: 1 });
    expect(line.length).toBeGreaterThan(0);
    // 00 pillar 2 / 18 §1 — never name a stat to the player.
    expect(line.toLowerCase()).not.toContain("craft");
    expect(line).not.toMatch(/\d/);
  });

  it("has something to say about an even spread", () => {
    const line = summaryLine({ craft: 3, instinct: 3, presence: 3, resilience: 3 });
    expect(line).toContain("Even");
  });

  it("does not throw on an empty distribution", () => {
    expect(summaryLine({})).toBeTruthy();
  });
});

describe("the sacrifice options", () => {
  it("offers 'Nothing yet' as a genuine option, not a trap", () => {
    // 03 §2 — a real choice needs a defensible wrong answer, not three obvious picks and a trap.
    const nothing = SACRIFICES.find((s) => s.key === "nothing_yet");
    expect(nothing).toBeDefined();
    expect(Object.keys(nothing!.attrDeltas)).toHaveLength(0);
    expect(nothing!.consequence.length).toBeGreaterThan(0);
  });

  it("gives every sacrifice a stated consequence", () => {
    for (const s of SACRIFICES) {
      expect(s.line.length).toBeGreaterThan(0);
      expect(s.consequence.length).toBeGreaterThan(0);
    }
  });
});
