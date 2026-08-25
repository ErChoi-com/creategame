# 08 — ARCHITECTURE AND BUILD PLAN

The current client is a single ~2,900-line `app.js`. It works, but every screen can reach every
other screen's helpers, fetching is interleaved with rendering, and copy is embedded in markup.
That is why bugs like "the shared renderer drops fields in one call context" kept recurring.

This document is the standing architecture plan for the rebuild. It is meant to be **maintained**,
not read once — when a rule here is broken, either the code changes or this document does.

---

## 1. Stack

| Piece | Choice | Why |
|---|---|---|
| Language | **TypeScript** | The client talks to 141 public `Session` methods across an untyped JSON boundary. Every recurring bug this project has had — dropped fields, series dicts in film screens — is a type error waiting to be caught. |
| Build | **Vite** | Zero-config TS, instant HMR across 40+ screens, outputs plain static files. |
| View | **Preact** (~4 kB) | Component model matches "screens are pure functions of a view model." Not React — the weight and ecosystem aren't needed. |
| **Boundary validation** | **Zod** (~13 kB) | TypeScript's guarantees *stop at the JSON boundary* — a type assertion is a compile-time assumption the engine can silently violate. Zod checks the real payload at runtime and the TS type is inferred from the same schema. See 11. |
| State | **`@preact/signals`** (~2 kB) | First-party, no store boilerplate, right size for one local session. |
| Tests | **Vitest** + `@testing-library/preact` | Shares Vite's config. Runs view-model and screen tests with no second toolchain. |
| Screens in isolation | **Storybook** (optional, slice 2+) | The four audition outcomes and every band value, viewable without playing to each state. |
| Routing | **none** | A game is a screen stack, not a URL space. ~40 hand-rolled lines. |
| Server | **`server.py`, unchanged** | Keeps serving `static/` and dispatching `/api/call`. Vite builds *into* `static/`. |

Total runtime weight: **under 20 kB**. Full evaluation, including rejected alternatives, in
[11 — Implementation references](11-implementation-references.md).

### The dependency-boundary decision

The repo is deliberately dependency-free. That constraint is about **the engine**, and it holds:
`callback/engine/**` stays pure-stdlib Python with zero third-party packages, forever.

The web client is a separate artifact. It gets a `package.json`, a build step, and a
`node_modules/` (already gitignored). Compile-time safety across a 141-method API boundary is worth
that, and nothing about it touches the engine or the CLI.

---

## 2. Typed *and validated* API boundary — generated, never hand-written

Hand-written API types drift from the engine and become worse than none. And types alone are not
enough: **TypeScript's guarantees stop at the JSON boundary.** A declared return type is an
assumption the engine can violate silently — which is exactly how a series payload ended up in
film-shaped screens.

So the boundary is generated as **Zod schemas**, with TypeScript types inferred from them:

`tools/gen_api_schemas.py` introspects `Session`'s public methods and emits
`web/client/src/api/session.generated.ts`:

- One typed function per `Session` method.
- A Zod schema per dict-returning method; `type X = z.infer<typeof X>` for the compile-time type.
- **Run in CI and pre-build.** Drift between engine and client fails the build.

Where a return shape can't be inferred from annotations, the generator emits `z.unknown()` —
forcing an explicit, reviewed narrowing at the call site rather than a silent `any`.

**Parse at the boundary, trust inside it.** Every response is validated once in `api/client.ts`;
internal calls between typed modules are not re-validated. Production paths use `.safeParse()` so a
mismatch becomes a handled error screen; tests use `.parse()` so mismatches fail loudly.

**Film and series releases are separate schemas**, never one with optional fields. That single
decision prevents the worst bug the old client had, and now it fails at the moment the bad payload
arrives rather than three screens later.

---

## 3. Directory structure

```
callback/web/
  server.py                    unchanged
  static/                      BUILD OUTPUT — never hand-edited
  client/
    package.json
    vite.config.ts
    src/
      main.tsx                 boot, route, mount
      api/
        client.ts              the ONLY fetch site
        session.generated.ts   generated — do not edit
      state/
        run.ts                 run cache + invalidation; the single mutation path
        chrome.ts              persistent header state
      ui/
        controls.tsx           button, option list, locked option, stepper
        panels.tsx             info panel, attribution card, live-total panel
        reveal.tsx             outcome-reveal pattern
        bands.ts               band -> label/tone, one source of truth
      features/
        origin/                03
        casting/               04
        negotiation/           05
        project/               06
        year/                  07
        pull/                  07
        directing/             09
        legacy/                10
      copy/
        <feature>.ts           all player-facing strings
```

Each feature folder contains exactly:

```
features/casting/
  index.ts          public entry — the screens this feature exports
  viewmodel.ts      Session data -> view model (pure, tested)
  screens/*.tsx     view model -> DOM (pure, no fetching)
```

**Dependency direction is downward only.** `ui/` imports nothing from `features/`. `features/` never
imports `api/` directly — it receives data and calls injected actions. This mirrors the engine's own
one-way rule and is enforced the same way: by convention, and by review.

---

## 4. Lifecycle discipline — nothing unbounded, nothing that never returns

The rules that keep the client from accumulating state, listeners, or in-flight work. **This is the
section to check first when something feels slow or stuck.**

### 4.1 Every async call has a deadline

No `fetch` without a timeout and an abort signal.

```ts
// api/client.ts — the ONLY fetch site
const TIMEOUT_MS = 10_000;

export async function call<T>(method: string, args: unknown[] = []): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch("/api/call", { ... , signal: ctrl.signal });
    ...
  } finally {
    clearTimeout(timer);          // always cleared, success or throw
  }
}
```

Rules:
- **One fetch site.** Nothing else in the codebase calls `fetch`.
- **Every timer is cleared in `finally`.** No exceptions.
- **A timeout surfaces as a real screen**, not a silent hang — the player sees "the server isn't
  answering" with a retry, and the run state is left untouched.

### 4.2 In-flight requests are single-flight and cancellable

A screen that unmounts while a call is pending must not resolve into a dead tree.

- `state/run.ts` holds **at most one in-flight mutation**. A second `act()` while one is pending is
  rejected, not queued — the UI disables the control instead. This is what prevents double-accepts
  and duplicate auditions.
- Navigating away aborts any pending *read*. Mutations are never aborted mid-flight (the engine has
  already changed state); they complete and then invalidate.

### 4.3 One mutation path, no stale copies

```ts
await run.act("negotiate_fee", [index, stance]);   // call → invalidate → re-read
```

- No screen holds game state across a mutation. Ever.
- No screen caches a `Session` result beyond the render it was fetched for.
- The board object a screen is holding is **always** re-read after any action that could change it.
  The old client's "board object no longer matches the engine" bugs came from doing otherwise.

### 4.4 Bounded collections only

Nothing grows without a ceiling.

| Thing | Bound |
|---|---|
| Run cache (`state/run.ts`) | Fixed set of keys; cleared wholesale on invalidation. Never keyed by index/id. |
| Screen history / back stack | Max depth 10; oldest dropped. |
| Event log / reveal queue | Max 50 entries, FIFO. |
| Toast / notification queue | Max 3 concurrent. |
| Any `Map`/`Set` in `state/` | Must declare its eviction rule in a comment, or not exist. |

**Review rule:** a `push()` onto a module-level array without a corresponding bound is a defect.

### 4.5 Effects clean up, always

Every `useEffect` returns a cleanup. Every listener added is removed. Every interval is cleared.

```ts
useEffect(() => {
  const onKey = (e: KeyboardEvent) => { ... };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);   // required
}, []);
```

Rules:
- **No listener on `window`/`document` without a cleanup return.**
- **No `setInterval` anywhere.** If something needs to poll, it doesn't — the game is turn-based.
- Animations use CSS or a single `requestAnimationFrame` chain that cancels on unmount.

### 4.6 Server-side session lifecycle

`server.py` holds exactly **one** module-level `Session`, replaced on `/api/new_game`. That is
correct for a local single-player game and stays as-is — but the client must respect it:

- **Starting a new run replaces the old one.** The client confirms before doing so; there is no
  recovery.
- **State does not survive a server restart.** The client detects a `409 no active game` and routes
  to the Origin rather than showing a broken hub.
- The client never assumes a session exists — every boot path checks `/api/state` first.

### 4.7 Errors never leave the UI in limbo

Three failure modes, three defined behaviors:

| Failure | Behavior |
|---|---|
| Timeout / network | Retry screen. Run state untouched. |
| `400` from a bad call (engine `ValueError`) | Developer-visible error screen with the method name. This is a bug, and it should look like one. |
| `409` no active game | Route to Origin. |

**No `catch {}` that swallows.** Every catch either handles or rethrows.

---

## 5. The three rules that prevent the old bug classes

### 5.1 Screens are pure

A screen receives a view model and an `actions` object. It never fetches. This makes every screen
renderable in isolation — which is what makes it testable and previewable without a running game.

### 5.2 View models are explicit and total

The recurring "shared renderer silently drops a field" bug happened because screens read raw
`Session` dicts directly.

Every feature declares its view model as a **TypeScript interface**, built by a pure function.
Building one from an unexpected shape is a compile error, not a blank render.

### 5.3 Bands live in one place

`ui/bands.ts` owns every band → label/tone mapping. The engine returns bands as strings
(`trust_band`, `critic_band`, `roi_band`, `fatigue_band`, `legibility_band`, …). Adding a band is a
one-line change, and no two screens can disagree about what "wary of you" looks like.

---

## 6. Copy as data

```ts
// copy/casting.ts
export const APPROACHES = {
  read: "Walk in as yourself — everything you've built comes with you.",
  screen_test: "No name attached. Just the work.",
  agent: "Let them make the call — it costs you an ask.",
} as const;
```

Tone is a first-class concern in this game. Keeping copy out of markup means it can be revised as
writing, by reading it as writing.

---

## 7. Testing

| Layer | Tool | Catches |
|---|---|---|
| **Façade** | Python `unittest` in `engine/tests/test_session.py` | Every **NEW** Session method from 02. Must never regress. |
| **Schema generation** | `tools/gen_api_schemas.py` in CI | Engine/client drift. |
| **Boundary** | Zod, at runtime in `api/client.ts` | Shape changes the engine makes and the client doesn't know about. |
| **View models** | Vitest, pure functions | Field drops, wrong-shape data. The bug class that hurt most. A fixture that doesn't parse is itself a caught bug. |
| **Screen smoke** | Vitest + `@testing-library/preact` against fixtures | Crashes, not correctness. |
| **Full flow** | Manual browser pass against a running preview | Feel, pacing, real integration. |

---

## 8. Build plan

Vertical slices, each independently playable. **The old client stays until slice 1 runs**, so the
project is never unplayable.

| Slice | Delivers | Done when |
|---|---|---|
| **0** | Toolchain, schema generator, api/state/ui, chrome, hub | Hub renders a real run; quarters visible |
| **1** | Origin (03) + board (04 Beat 1) + accept | A character can be made and a part taken |
| **2** | The read + the room (04 Beats 2–3); `audition_read`, `callback_available` | Auditioning is the redesigned system |
| **3** | Negotiation (05); `negotiation_context`, `deal_issue_options` | The deal is a real trade |
| **4** | The project (06) — prep→aftermath, film **and** series paths | A full project resolves |
| **5** | The year (07) — pull tabs, reckoning, strikes, end-of-year | A full year loops |
| **6** | Awards, directing (09) | The second career is live |
| **7** | Legacy (10), polish, attribution audit | A full run ends well |

**Old client deleted after slice 1** — early enough that the rebuild isn't shadowed by a parallel
implementation, late enough that the project is never dead. Git history is the fallback.

---

## 9. Maintenance checklist

Run this when adding anything to the client:

1. Does it fetch anywhere other than `api/client.ts`? → Move it.
2. Does it add a collection without a bound? → Add one or remove it.
3. Does it add a listener/timer without cleanup? → Add cleanup.
4. Does it hold `Session` data across a mutation? → Re-read instead.
5. Does it read a raw dict instead of a validated, typed view model? → Add a schema.
6. Does it hard-code a band label? → Move to `ui/bands.ts`.
7. Does it embed player-facing copy in markup? → Move to `copy/`.
8. Does it import upward (`ui/` → `features/`)? → Invert it.
9. Does a new `Session` method have a Python test? → Write it.
10. Can this feature be deleted with one `rm -r`? → If not, it's in the wrong place.
11. Does a view model serve both a film and a series? → Split it. See below.
12. Is every screen you declared reachable, and does every screen you navigate to exist? → The
    screen graph is strings, so the type checker cannot see either mistake.

### Film and series never share a view model

Stated in 17 §4 as part of the view model contract, and repeated here because it is the single
decision that prevents the worst bug the old client had — and because this checklist is where
somebody in a hurry actually looks.

Two types, two screens, no optional fields. A view model carrying both `gross?` and
`licenseValue?` on one interface is a shared renderer waiting to drop a field in one call context,
which is the bug class the whole of §4 and §5 exists to close.
