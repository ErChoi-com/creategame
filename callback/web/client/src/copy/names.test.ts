// The id → name layer's two invariants (see names.ts).
//
// This is presentation, not invention, and the two rules that keep it so are worth pinning: the
// name must be a pure function of the id (so the same person is the same person on every screen
// and across a reload), and it must never become the thing passed back to the engine.
import { describe, expect, it } from "vitest";

import { NAME_SPACE, nameInText, personName } from "./names";

/** The ids the engine actually emits: rolodex.py numbers them n_000 upward. */
const REAL_IDS = Array.from({ length: 64 }, (_, i) => `n_${String(i).padStart(3, "0")}`);

describe("02 — from typed id to a tappable name", () => {
  it("is deterministic — the same id is the same person every time", () => {
    // A Map-backed cache or an RNG draw would both pass a single call and fail this.
    for (const id of REAL_IDS) {
      expect(personName(id)).toBe(personName(id));
    }
  });

  it("gives different people different names, across a run's worth of ids", () => {
    // A run tracks far fewer people than this. Collisions are possible in principle (the name
    // space is finite) but must not be routine over the ids the engine really emits.
    const names = new Set(REAL_IDS.map(personName));
    expect(names.size).toBeGreaterThanOrEqual(REAL_IDS.length - 2);
  });

  it("reads as a person, not a slug", () => {
    for (const id of REAL_IDS.slice(0, 8)) {
      const name = personName(id);
      expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-zA-Z]+$/);
      expect(name).not.toContain("_");
      expect(name).not.toMatch(/\d/);
    }
  });

  it("states a fallback rather than rendering a blank where a person should be", () => {
    for (const empty of [null, undefined, "", "   "]) {
      expect(personName(empty)).toBe("Someone");
    }
  });

  it("handles an id shaped nothing like the engine's without throwing", () => {
    for (const odd of ["x", "a very long identifier with spaces", "n_9999999", "🙂"]) {
      expect(personName(odd)).toBeTruthy();
    }
  });

  it("substitutes a person the ENGINE already baked into a sentence", () => {
    // trades() returns finished prose with rolodex/npc.py's stub name in it, so there is no id for
    // a screen to pass through personName(). The stub format is what makes it recoverable.
    const line = nameInText("NPC-n_014 is having a moment — and it isn't yours.");
    expect(line).toBe(`${personName("n_014")} is having a moment — and it isn't yours.`);
    expect(line).not.toContain("NPC-");
  });

  it("substitutes every person in a line, not just the first", () => {
    const line = nameInText("NPC-n_001 and NPC-n_002 are working together.");
    expect(line).toContain(personName("n_001"));
    expect(line).toContain(personName("n_002"));
    expect(line).not.toContain("NPC-");
  });

  it("leaves prose with nobody in it exactly as the engine wrote it", () => {
    const line = "A quiet year. Nothing much moved.";
    expect(nameInText(line)).toBe(line);
  });

  it("declares a name space big enough to be worth stating", () => {
    expect(NAME_SPACE).toBeGreaterThan(256);
  });
});
