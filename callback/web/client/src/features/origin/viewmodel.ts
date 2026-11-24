// web-design/03-the-origin.md — the Origin's view models.
//
// 08 §5.2 — view models are EXPLICIT AND TOTAL. The recurring "shared renderer silently drops a
// field" bug happened because screens read raw Session dicts directly. Every builder here is a
// pure function with a declared interface; building one from an unexpected shape produces a stated
// fallback, not a blank render.
//
// This module is pure. It takes already-fetched Session data as parameters and returns plain data.
// It does not fetch (17 §4).
import { asPairs, asList, asStr } from "../contract";
import { BACKGROUND_VIGNETTES, SACRIFICES, summaryLine, type SacrificeOption } from "../../copy/origin";

/** 17 §1.3 — the Origin's flow state. Dies at start(). `attrs` is bounded at 4 keys by
 *  construction; a flow object with an unbounded field is a defect (08 §4.4). */
export interface OriginFlow {
  background?: string;
  sacrifice?: string;
  ambition?: string;
  attrs: Record<string, number>;
}

export const ATTR_KEYS = ["craft", "instinct", "presence", "resilience"] as const;

/** 03 §4 — a small pool, on top of the background's own baseline. Small enough that you cannot
 *  build a superhuman, large enough that the choice is real. */
export const ATTR_POOL = 12;
export const ATTR_MIN = 0;
export const ATTR_MAX = 6;

export function emptyFlow(): OriginFlow {
  return { attrs: Object.fromEntries(ATTR_KEYS.map((k) => [k, 0])) };
}

export interface BackgroundOption {
  key: string;
  name: string;
  tagline: string;
  vignette: string;
}

/** `background_options()` returns list[tuple[key, name, tagline]] — a 3-tuple, not the 2-tuple
 *  every other `*_options()` method returns, so it gets its own narrowing rather than asPairs(). */
export function backgroundOptions(raw: unknown): BackgroundOption[] {
  return asList(raw)
    .map((row) => (Array.isArray(row) ? row : []))
    .filter((row) => row.length >= 2)
    .map((row) => {
      const key = asStr(row[0]);
      return {
        key,
        name: asStr(row[1], key),
        tagline: asStr(row[2]),
        // A background added engine-side with no vignette written yet falls back to its own
        // tagline rather than rendering an empty card.
        vignette: BACKGROUND_VIGNETTES[key] ?? asStr(row[2]),
      };
    });
}

export interface AmbitionOption {
  key: string;
  label: string;
}

export function ambitionOptions(raw: unknown): AmbitionOption[] {
  return asPairs(raw).map((p) => ({ key: p.key, label: p.label }));
}

export function sacrificeOptions(): SacrificeOption[] {
  return SACRIFICES;
}

export interface AttributesVm {
  rows: { key: string; statement: string; short: string; value: number }[];
  spent: number;
  remaining: number;
  summary: string;
  canContinue: boolean;
}

export function attributesVm(
  flow: OriginFlow,
  statements: { key: string; statement: string; short: string }[],
): AttributesVm {
  const spent = ATTR_KEYS.reduce((n, k) => n + (flow.attrs[k] ?? 0), 0);
  return {
    rows: statements.map((s) => ({ ...s, value: flow.attrs[s.key] ?? 0 })),
    spent,
    remaining: ATTR_POOL - spent,
    summary: summaryLine(flow.attrs),
    // The pool must be fully spent: leaving points on the table isn't a meaningful choice, it's an
    // unfinished form.
    canContinue: spent === ATTR_POOL,
  };
}

export function canIncrement(flow: OriginFlow, key: string): boolean {
  const spent = ATTR_KEYS.reduce((n, k) => n + (flow.attrs[k] ?? 0), 0);
  return spent < ATTR_POOL && (flow.attrs[key] ?? 0) < ATTR_MAX;
}

export function canDecrement(flow: OriginFlow, key: string): boolean {
  return (flow.attrs[key] ?? 0) > ATTR_MIN;
}

/** The attrs actually handed to `start()`: the player's distribution plus the sacrifice's own
 *  deltas, folded together here so the engine receives one dict and the client owns the trade.
 *
 *  02 marks `start(..., actor_attrs)` as a FIX: the parameter has existed all along and NO CLIENT
 *  HAS EVER USED IT. This is the line that changes that. */
export function attrsForStart(flow: OriginFlow): Record<string, number> {
  const sacrifice = SACRIFICES.find((s) => s.key === flow.sacrifice);
  const out: Record<string, number> = {};
  for (const k of ATTR_KEYS) {
    out[k] = (flow.attrs[k] ?? 0) + (sacrifice?.attrDeltas[k] ?? 0);
  }
  return out;
}
