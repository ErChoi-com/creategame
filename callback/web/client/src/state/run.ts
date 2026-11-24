// web-design/17-screens-and-state.md §1 — the client state model, and the rule that prevents the
// old client's whole family of stale-data bugs:
//
//   THE CLIENT NEVER STORES ENGINE STATE. It caches reads, and it throws the entire cache away on
//   any mutation.
//
// A fixed key set, never keyed by index or id — that IS the eviction rule (08 §4.4): there is
// nothing to evict, because nothing accumulates.
import { signal } from "@preact/signals";

import * as api from "../api/session.generated";
import { ApiError } from "../api/client";

export interface PersonaStatus {
  topGenres: string[];
  topArchetypes: string[];
  legibilityBand: string;
}

export interface MoneyStatus {
  netWorthMillions: number;
  lifestyleFloorMillions: number;
}

export interface LeverageStatus {
  agentTier: string;
  scarcity: number;
  nextTier: string | null;
}

export interface ApplicationStatus {
  agentTier: string;
  applicationsThisYear: number;
  fatigueBand: string;
}

/** 17 §1.2 — the complete cached-read surface. Adding a key here is a deliberate act; adding one
 *  keyed by index or id is a defect. */
export interface RunCache {
  age: number;
  isOver: boolean;
  standing: string;
  persona: PersonaStatus;
  quartersActor: number;
  quartersDirector: number;
  money: MoneyStatus;
  leverage: LeverageStatus;
  applications: ApplicationStatus;
  isDirecting: boolean;
}

let cache: RunCache | null = null;

/** 08 §4.2 — at most one in-flight mutation. A second act() while one is pending is REJECTED, not
 *  queued; the UI disables the control instead. This is what prevents double-accepts and duplicate
 *  auditions. */
let inFlight: Promise<unknown> | null = null;
export const mutating = signal(false);

function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/**
 * Read every cached key from the engine, in one pass.
 *
 * The generator emits `z.record(z.string(), z.unknown())` for dict returns (it cannot infer keys
 * from Python annotations), so this is the narrowing point 08 §2 asks for: explicit, reviewed, and
 * in exactly one place rather than scattered across screens.
 */
export async function hydrate(): Promise<RunCache> {
  const [age, isOver, standing, persona, qActor, qDirector, money, leverage, applications, directing] =
    await Promise.all([
      api.age(),
      api.isOver(),
      api.standingSummary(),
      api.personaStatus(),
      api.actorQuartersRemainingThisYear(),
      api.quartersRemainingThisYear(),
      api.moneyStatus(),
      api.leverageStatus(),
      api.applicationStatus(),
      api.isDirecting(),
    ]);

  const p = persona as Record<string, unknown>;
  const m = money as Record<string, unknown>;
  const l = leverage as Record<string, unknown>;
  const a = applications as Record<string, unknown>;

  cache = {
    age: num(age),
    isOver: isOver === true,
    standing: typeof standing === "string" ? standing : str((standing as Record<string, unknown>)?.band),
    persona: {
      topGenres: strList(p.top_genres),
      topArchetypes: strList(p.top_archetypes),
      legibilityBand: str(p.legibility_band),
    },
    quartersActor: num(qActor),
    quartersDirector: num(qDirector),
    money: {
      netWorthMillions: num(m.net_worth_millions),
      lifestyleFloorMillions: num(m.lifestyle_floor_millions),
    },
    leverage: {
      agentTier: str(l.agent_tier),
      scarcity: num(l.scarcity),
      nextTier: typeof l.next_tier === "string" ? l.next_tier : null,
    },
    applications: {
      agentTier: str(a.agent_tier),
      applicationsThisYear: num(a.applications_this_year),
      fatigueBand: str(a.fatigue_band),
    },
    isDirecting: directing === true,
  };
  return cache;
}

/** The cache, or null if nothing has been hydrated yet. Screens receive a view model built from
 *  this; they never reach for it directly mid-render. */
export function peek(): RunCache | null {
  return cache;
}

/** Ticks once per completed mutation. Screens re-run their own reads when it changes. */
export const revision = signal(0);

export function invalidate(): void {
  cache = null;
}

/**
 * 17 §1.2 / 08 §4.3 — THE SINGLE MUTATION PATH: call → clear cache → re-read.
 *
 * No screen holds game state across a mutation, ever. The board object a screen is holding is
 * always re-read after any action that could change it; the old client's "board no longer matches
 * the engine" bugs came from doing otherwise.
 */
export async function act<T>(fn: () => Promise<T>): Promise<T> {
  if (inFlight) {
    throw new ApiError({
      kind: "bad_call",
      method: "act",
      detail: "a mutation is already in flight — the control should have been disabled",
    });
  }
  mutating.value = true;
  const run = (async () => {
    try {
      // A mutation is never aborted mid-flight (the engine has already changed state); it
      // completes, and then invalidates (08 §4.2).
      const result = await fn();
      invalidate();
      await hydrate();
      // 17 §1.2's "call -> clear cache -> re-read" covered the SHELL's cache but not a screen's own
      // reads. A screen that mutates and then displays read data kept rendering its pre-mutation
      // load: pull/leverage showed "Signed with a regional agency." directly above "Representation:
      // unrepresented." Bumping a revision here gives every screen one number to reload against.
      revision.value += 1;
      return result;
    } finally {
      inFlight = null;
      mutating.value = false;
    }
  })();
  inFlight = run;
  return run;
}

/** A read that does not mutate. Kept distinct from act() so the single-flight rule only ever
 *  applies to the things that actually change state. */
export async function read<T>(fn: () => Promise<T>): Promise<T> {
  return fn();
}
