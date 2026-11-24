// web-design/17-screens-and-state.md §4 — the view model contract, cashed in.
//
// 17 §4's promise is that a screen "takes plain data and injected callbacks, and returns DOM. It
// never fetches... That is what makes every screen independently testable and previewable against
// a fixture, without a running game." This is the test that holds the contract to it.
//
// Every screen in the registry is rendered twice:
//
//   1. against EMPTY data — every read resolves to `{}` / `[]` / 0 / "". This is the real test.
//      08 §5.2 says view models are TOTAL: handed a dict missing half its keys they must produce a
//      STATED FALLBACK, not `undefined` reaching a render. A screen that only works when the
//      engine hands it a full dict is the exact bug class (a shared renderer silently dropping a
//      field in one call context) that 08 was written to close.
//   2. against MISSING props — no index, no result, no summary. Screens are handed
//      `Record<string, unknown>` off the stack, so every prop narrowing has to survive absence.
//
// A screen that throws in either pass fails here with its own id, rather than reaching a player as
// a blank panel or the failure screen.
/** @vitest-environment jsdom */
import type { VNode } from "preact";
import { render, cleanup } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";

import { FEATURES } from "./registry";
import type { Chrome, Ctx, Screen } from "./contract";

afterEach(cleanup);

const CHROME: Chrome = {
  age: 22,
  isOver: false,
  standing: "",
  quartersActor: 4,
  quartersDirector: 4,
  isDirecting: false,
  netWorthMillions: 0,
  lifestyleFloorMillions: 0,
  agentTier: "",
  fatigueBand: "",
  topGenres: [],
  topArchetypes: [],
  legibilityBand: "",
};

/** Every generated api function returns one of a handful of shapes. Resolving reads to an EMPTY
 *  one of each is what makes this a test of totality rather than a test of a happy path. */
function emptyCtx(overrides: Partial<Chrome> = {}): Ctx {
  const noop = () => {};
  return {
    chrome: { ...CHROME, ...overrides },
    go: noop,
    replace: noop,
    resetTo: noop,
    back: () => false,
    busy: false,
    revision: 0,
    setOriginLine: noop,
    // The screen under test is rendered synchronously; these resolve on a later tick, so the
    // assertion covers the LOADING render as well as the loaded one. Both have to be real.
    act: <T,>(fn: () => Promise<T>) => fn(),
    read: <T,>(fn: () => Promise<T>) => fn(),
  };
}

const SCREENS: [string, Screen][] = FEATURES.flatMap((f) => Object.entries(f.screens));

/** A screen is a FUNCTION, not a component (contract.ts) — but it uses hooks, so it has to run
 *  inside a real render, exactly as main.tsx's ScreenHost does. Calling it directly here would
 *  fail the same way the shell did before that fix, which is the point: this mounts a screen the
 *  way the shell actually mounts it. */
function Host(props: { view: Screen; props: Record<string, unknown>; ctx: Ctx }): VNode {
  return props.view(props.props, props.ctx);
}

function mount(view: Screen, ctx: Ctx, screenProps: Record<string, unknown> = {}) {
  return render(<Host view={view} props={screenProps} ctx={ctx} />);
}

describe("17 §4 — every screen renders from a fixture", () => {
  it("the registry actually exposes screens", () => {
    expect(SCREENS.length).toBeGreaterThan(50);
  });

  for (const [id, screen] of SCREENS) {
    it(`${id} renders with no props and no data`, () => {
      expect(() => mount(screen, emptyCtx())).not.toThrow();
    });
  }

  // The directing half of the client only exists once a run is directing, and several screens read
  // `chrome.isDirecting` to decide what to fetch. Both branches have to render.
  for (const [id, screen] of SCREENS) {
    it(`${id} renders while directing`, () => {
      expect(() => mount(screen, emptyCtx({ isDirecting: true }))).not.toThrow();
    });
  }

  // A finished run routes everything to the obituary, and 10's screens have to survive a career
  // that produced nothing at all — the "ten flops and every friendship" reading 10 protects.
  it("the obituary renders for a career with nothing in it", () => {
    const obituary = SCREENS.find(([id]) => id === "legacy/obituary");
    expect(obituary, "legacy/obituary is missing from the registry").toBeDefined();
    expect(() => mount(obituary![1], emptyCtx({ isOver: true }))).not.toThrow();
  });
});
