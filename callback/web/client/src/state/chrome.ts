// web-design/17-screens-and-state.md §1.4-1.5 — persistent chrome, and the screen stack.
//
// Chrome signals are DERIVED FROM THE CACHE, never a second source of truth. They update when the
// cache does and at no other time.
import { signal } from "@preact/signals";

import { peek } from "./run";

export const age = signal(0);
export const quartersActor = signal(4);
export const quartersDirector = signal(4);
export const standingBand = signal("");
export const isDirecting = signal(false);
/** 03 — the Origin's summary sentence, echoed back at the obituary (10). The one piece of client
 *  state that deliberately outlives its flow, because the whole point is the callback at the end. */
export const originLine = signal("");

export function syncChrome(): void {
  const c = peek();
  if (!c) return;
  age.value = c.age;
  quartersActor.value = c.quartersActor;
  quartersDirector.value = c.quartersDirector;
  standingBand.value = c.standing;
  isDirecting.value = c.isDirecting;
}

/* ---- the screen stack ------------------------------------------------------------------------
 * 17 §1.5 — NOT A ROUTER. No URLs. Deep-linking into a career is meaningless: the server holds one
 * in-memory session that dies on restart. Max depth 10, oldest dropped (08 §4.4). */

export interface ScreenRef {
  id: string;
  props?: Record<string, unknown>;
}

const MAX_DEPTH = 10;

export const current = signal<ScreenRef>({ id: "boot" });
const stack: ScreenRef[] = [];

export function go(id: string, props?: Record<string, unknown>): void {
  if (current.value.id !== "boot") {
    stack.push(current.value);
    while (stack.length > MAX_DEPTH) stack.shift(); // oldest dropped, never unbounded
  }
  current.value = { id, props };
}

/** Replace without growing the stack — for a flow advancing through its own steps, where "back"
 *  should leave the flow rather than walk it backwards one screen at a time. */
export function replaceScreen(id: string, props?: Record<string, unknown>): void {
  current.value = { id, props };
}

export function back(): boolean {
  const prev = stack.pop();
  if (!prev) return false;
  current.value = prev;
  return true;
}

/** Leaving a flow entirely (accepting a role, finishing a project) drops the whole stack — there
 *  is nothing meaningful to go back to once the engine has moved on. */
export function resetTo(id: string, props?: Record<string, unknown>): void {
  stack.length = 0;
  current.value = { id, props };
}

export function canGoBack(): boolean {
  return stack.length > 0;
}
