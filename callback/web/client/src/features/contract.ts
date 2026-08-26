// web-design/17-screens-and-state.md §4 — THE VIEW MODEL CONTRACT, and the one shape every feature
// in this client conforms to.
//
//   export function sceneScreen(vm: SceneVm, actions: SceneActions): VNode
//
// A screen takes plain data and injected callbacks, and returns DOM. It never fetches, never
// imports api/ or state/, and never holds Session data across a mutation. That is what makes every
// screen independently testable and previewable against a fixture, without a running game.
//
// This module defines the seam between a feature and the shell. `features/` may import from `ui/`
// and from here; it may NOT import from `api/` or `state/` (08 §3 — dependency direction is
// downward only, mirroring the engine's own one-way rule).
import type { VNode } from "preact";

/** The run's cached reads, as a screen sees them — plain data, already narrowed. */
export interface Chrome {
  age: number;
  isOver: boolean;
  standing: string;
  quartersActor: number;
  quartersDirector: number;
  isDirecting: boolean;
  netWorthMillions: number;
  lifestyleFloorMillions: number;
  agentTier: string;
  fatigueBand: string;
  topGenres: string[];
  topArchetypes: string[];
  legibilityBand: string;
}

/**
 * What the shell injects into a screen. Everything that touches the network or mutates state comes
 * through here, so a screen stays pure and a test can hand it spies.
 *
 * `act` is the single mutation path (17 §1.2): call → clear cache → re-read. `read` is for reads
 * that change nothing. Both surface failures as ApiError, which the shell routes on (08 §4.7);
 * a screen never catches-and-swallows.
 */
export interface Ctx {
  chrome: Chrome;
  /** Push a screen. */
  go(id: string, props?: Record<string, unknown>): void;
  /** Replace the current screen without growing the stack — for a flow advancing its own steps. */
  replace(id: string, props?: Record<string, unknown>): void;
  /** Drop the whole stack. For when the engine has moved on and "back" is meaningless. */
  resetTo(id: string, props?: Record<string, unknown>): void;
  back(): boolean;
  /** The single mutation path. The shell disables controls while one is in flight. */
  act<T>(fn: () => Promise<T>): Promise<T>;
  /** A read. No cache invalidation, no single-flight lock. */
  read<T>(fn: () => Promise<T>): Promise<T>;
  /** True while a mutation is in flight — bind it to `disabled` rather than tracking your own. */
  busy: boolean;
  /** Ticks once per completed mutation. Pass it to `useAsync` on any screen whose displayed data
   *  an action on that same screen can change, so the read re-runs instead of showing a
   *  pre-mutation snapshot. */
  revision: number;
  /**
   * 03 §5 / 10 — record the Origin's understated summary line, which the obituary echoes back
   * decades later.
   *
   * It is an injected action rather than a `state/` import for the same reason `act` is: a feature
   * that reaches into the shell's state module stops being independently renderable, and the whole
   * point of the contract is that a screen is a pure function of what it is handed. This is the one
   * piece of client state that deliberately outlives its own flow, so it needs a door — and this is
   * the door.
   */
  setOriginLine(line: string): void;
}

/** A screen: props from the stack, plus the injected context. */
export type Screen = (props: Record<string, unknown>, ctx: Ctx) => VNode;

/** A feature's public entry (08 §3): the screens it exports, keyed by the ids in 17 Part 2. A
 *  feature is deletable in one `rm -r`, and this is the only thing the shell knows about it. */
export interface Feature {
  screens: Record<string, Screen>;
}

/** Narrow an unknown prop off the screen stack. Screens are handed `Record<string, unknown>`, so
 *  these are the reviewed narrowings 08 §2 asks for rather than casts. */
export function propNum(props: Record<string, unknown>, key: string, fallback = 0): number {
  const v = props[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
export function propStr(props: Record<string, unknown>, key: string, fallback = ""): string {
  const v = props[key];
  return typeof v === "string" ? v : fallback;
}
export function propBool(props: Record<string, unknown>, key: string, fallback = false): boolean {
  const v = props[key];
  return typeof v === "boolean" ? v : fallback;
}
export function propObj(props: Record<string, unknown>, key: string): Record<string, unknown> {
  const v = props[key];
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
export function propList(props: Record<string, unknown>, key: string): unknown[] {
  const v = props[key];
  return Array.isArray(v) ? v : [];
}

/* ---- shared narrowing helpers for view models -------------------------------------------------
 * The generator emits z.record(z.string(), z.unknown()) for every dict-returning Session method,
 * because Python annotations don't carry key names. These are the explicit narrowings that turn
 * one of those into a typed view model — 08 §2's "reviewed narrowing at the call site, never a
 * silent any". A view model built with these is total: a missing field becomes a stated fallback
 * rather than `undefined` reaching a render. */

export function asNum(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
export function asStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
export function asBool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}
export function asNullableStr(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}
export function asDict(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
export function asList(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
export function asDictList(v: unknown): Record<string, unknown>[] {
  return asList(v).map(asDict);
}
/** `campaign_spend_options()` returns list[tuple[float, label]] — a NUMBER key, not a string, so
 *  asPairs() would stringify the amount the engine is about to deduct. */
export function asNumberPairs(v: unknown): { amount: number; label: string }[] {
  return asList(v)
    .map((row) => (Array.isArray(row) ? row : []))
    .filter((row) => row.length >= 2)
    .map((row) => ({ amount: asNum(row[0]), label: asStr(row[1]) }));
}

/** Session's `*_options()` methods return list[tuple[key, label]]. */
export function asPairs(v: unknown): { key: string; label: string }[] {
  return asList(v)
    .map((row) => (Array.isArray(row) ? row : []))
    .filter((row) => row.length >= 2)
    .map((row) => ({ key: asStr(row[0]), label: asStr(row[1]) }));
}
