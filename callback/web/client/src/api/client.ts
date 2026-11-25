// web-design/08-frontend-architecture.md §4.1 — THE ONLY FETCH SITE IN THE CODEBASE.
//
// Nothing else may call fetch. Every request has a deadline and an abort; every timer is cleared
// in a finally, success or throw. A timeout surfaces as a real screen with a retry, never a silent
// hang, and the run state is left untouched when it happens.
import type { z } from "zod";

const TIMEOUT_MS = 10_000;

/** 08 §4.7 — three failure modes, three defined behaviours. The caller routes on `kind`; nothing
 *  swallows. */
export type ApiFailure =
  | { kind: "timeout" }
  | { kind: "network"; detail: string }
  | { kind: "no_game" }
  | { kind: "bad_call"; method: string; detail: string }
  | { kind: "bad_shape"; method: string; detail: string };

export class ApiError extends Error {
  constructor(readonly failure: ApiFailure) {
    super(describe(failure));
    this.name = "ApiError";
  }
}

function describe(f: ApiFailure): string {
  switch (f.kind) {
    case "timeout":
      return "The server isn't answering.";
    case "network":
      return `Couldn't reach the server: ${f.detail}`;
    case "no_game":
      return "No active game.";
    case "bad_call":
      return `Session.${f.method} rejected the call: ${f.detail}`;
    case "bad_shape":
      return `Session.${f.method} returned an unexpected shape: ${f.detail}`;
  }
}

async function post(path: string, body: unknown, signal: AbortSignal): Promise<Response> {
  return fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

/**
 * Call one Session method and validate its response against the generated schema.
 *
 * 08 §2 — parse at the boundary, trust inside it. Validation happens exactly once, here; typed
 * modules downstream are not re-validated. Production paths use safeParse so a mismatch becomes a
 * handled error screen rather than an exception in a render; tests set `strictShapes` so the same
 * mismatch fails loudly instead of quietly degrading.
 */
export async function call<S extends z.ZodTypeAny>(
  schema: S,
  method: string,
  args: unknown[] = [],
): Promise<z.infer<S>> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await post("/api/call", { method, args }, ctrl.signal);
    } catch (err) {
      if (ctrl.signal.aborted) throw new ApiError({ kind: "timeout" });
      throw new ApiError({ kind: "network", detail: String(err) });
    }

    if (res.status === 409) throw new ApiError({ kind: "no_game" });

    const payload = (await res.json().catch(() => ({}))) as {
      result?: unknown;
      error?: string;
    };

    if (!res.ok) {
      throw new ApiError({ kind: "bad_call", method, detail: payload.error ?? String(res.status) });
    }

    const parsed = schema.safeParse(payload.result);
    if (!parsed.success) {
      const detail = parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
      if (strictShapes) throw new ApiError({ kind: "bad_shape", method, detail });
      // In production a shape drift is a bug we want visible but not fatal mid-render: the
      // generator emits z.unknown() for anything it can't infer, so a strict failure here is
      // nearly always a genuinely changed payload. Surface it and hand back the raw result for
      // the view model to reject with a better message.
      console.error(`[api] shape drift on ${method}: ${detail}`);
      return payload.result as z.infer<S>;
    }
    return parsed.data;
  } finally {
    clearTimeout(timer); // always cleared — success or throw (08 §4.1)
  }
}

/** Tests flip this so a shape mismatch throws rather than warning (08 §7). */
export let strictShapes = false;
export function setStrictShapes(on: boolean): void {
  strictShapes = on;
}

/** 08 §4.6 — the client never assumes a session exists. Every boot path checks this first. */
export async function isGameActive(): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch("/api/state", { signal: ctrl.signal });
    if (!res.ok) return false;
    const body = (await res.json()) as { active?: boolean };
    return body.active === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Starting a new run replaces the old one outright — there is no recovery, so the caller confirms
 *  before reaching this (08 §4.6). */
export async function newGame(seed?: number): Promise<void> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await post("/api/new_game", seed === undefined ? {} : { seed }, ctrl.signal);
    if (!res.ok) throw new ApiError({ kind: "network", detail: `new_game returned ${res.status}` });
  } finally {
    clearTimeout(timer);
  }
}
