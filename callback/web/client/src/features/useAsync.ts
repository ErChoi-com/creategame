// web-design/17-screens-and-state.md §1.2 — a screen's own reads, reloaded when the engine moves.
//
// This was eight identical copies, one per feature, each of which loaded exactly once and never
// again. That is correct for a screen that only reads, and wrong for every screen that mutates and
// then displays the result: pull/leverage rendered "Signed with a regional agency." directly above
// "Representation: unrepresented." — the engine had signed, the panel was showing its pre-mutation
// load, and the action looked like it had failed.
//
// One copy, and it takes a `revision`: pass `ctx.revision` on any screen whose displayed data can
// be changed by an action on that same screen, and the read re-runs when a mutation completes.
// Omit it on screens that only read.
import { useState } from "preact/hooks";

export function useAsync<T>(load: () => Promise<T>, revision = 0): T | null {
  const [value, setValue] = useState<T | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  if (loadedAt !== revision) {
    setLoadedAt(revision);
    void load().then(setValue);
  }
  return value;
}
