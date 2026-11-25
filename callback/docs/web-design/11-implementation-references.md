# 11 — IMPLEMENTATION REFERENCES

Libraries, tools, and prior art evaluated for the rebuild. Each entry says **why it's here or why
it was rejected** — a rejected option with a reason is more useful later than a silent omission.

---

## The stack, decided

| Concern | Choice | Size | Status |
|---|---|---|---|
| Language | TypeScript | — | **Adopt** |
| Build | Vite | dev-only | **Adopt** |
| View | Preact | ~4 kB | **Adopt** |
| **Runtime validation** | **Zod** | ~13 kB | **Adopt — see below** |
| State | `@preact/signals` | ~2 kB | **Adopt** |
| Tests | Vitest + `@testing-library/preact` | dev-only | **Adopt** |
| Screen isolation | `@storybook/preact-vite` | dev-only | **Adopt (optional)** |
| Routing | none (hand-rolled screen stack) | 0 | **Adopt** |

Total runtime weight: **under 20 kB**. The engine ships nothing; the client stays small enough that
the "dependency-free" spirit of the project survives even with a build step.

---

## Zod — the most important addition

**This directly solves the bug class that has cost this project the most time.**

The problem TypeScript alone does *not* solve: TS types are compile-time assumptions that stop at
the application boundary. `Session` returns Python dicts over JSON. If a method's shape changes —
a key renamed, a field dropped, a series dict handed to a film screen — TypeScript believes the
type assertion and the app renders blanks or crashes at runtime. That is *exactly* what happened
with the series post-release screen and the "shared renderer drops fields" bugs.

Zod validates the actual data at runtime and **infers the TypeScript type from the same schema**,
so there is one source of truth rather than two that drift.

```ts
// api/schemas/release.ts
export const FilmRelease = z.object({
  critic_band: z.string(),
  audience_band: z.string(),
  gross_millions: z.number(),
  roi: z.number(),
  weekly_gross: z.array(z.number()).nullable(),
  festival_sale_pending: z.boolean(),
  // …
});
export type FilmRelease = z.infer<typeof FilmRelease>;   // type derived, never hand-written

export const SeriesRelease = z.object({
  license_value_millions: z.number(),
  final_retention_pct: z.number(),
  renewal_chance: z.number().nullable(),
  renewed: z.boolean().nullable(),
  // …
});
export type SeriesRelease = z.infer<typeof SeriesRelease>;
```

**Two separate schemas, never one with optional fields.** Feeding a series payload into
`FilmRelease.parse()` throws immediately, with the exact missing keys named — instead of rendering
a screen full of `undefined`.

### Where to parse

Established best practice, adopted verbatim: **parse at the boundary, trust inside it.**

- Every `Session` response is parsed once, in `api/client.ts`.
- Internal calls between typed modules need no validation.
- Use `.safeParse()` in production paths so a mismatch becomes a handled error screen rather than a
  white page; `.parse()` in tests so mismatches fail loudly.

### Interaction with the type generator

This changes §2 of the architecture plan. Rather than generating `.d.ts`:

> `tools/gen_api_schemas.py` introspects `Session` and emits **Zod schemas**; TypeScript types are
> inferred from those schemas via `z.infer`.

One artifact, validated at runtime and typed at compile time. Where a return shape can't be
inferred from annotations, the generator emits `z.unknown()` — forcing an explicit, reviewed
narrowing rather than a silent `any`.

**Rejected alternative:** the OpenAPI route (`openapi-typescript`, `orval`, `swagger-typescript-api`)
is the industry-standard answer here and is genuinely excellent — but it requires the server to
publish an OpenAPI spec. `server.py` is stdlib `http.server` with a generic `/api/call` dispatcher
and no schema. Adding FastAPI to get a spec would violate the engine-side zero-dependency rule for
no gain the custom generator doesn't already provide. **Revisit only if the server ever moves to
FastAPI.**

---

## `@preact/signals` — state

Preact's own fine-grained reactivity. Chosen over the alternatives because it's first-party, ~2 kB,
and needs no provider/store boilerplate for what is a genuinely small state surface (one run, one
current screen, some chrome).

```ts
// state/chrome.ts
export const age = signal(0);
export const quartersLeft = signal(4);
```

**Evaluated and rejected:**

- **Jotai** — excellent atomic model, but atom-per-value is overkill for a single-session
  local game and adds a dependency for ergonomics we don't need.
- **Valtio** — proxy-based; used by `react-text-game` (below) and works well, but signals is
  native to Preact and one less concept.
- **Redux / Zustand** — far more machinery than a single-player turn-based client warrants.

**The critical constraint** (architecture plan §4.3) holds regardless of library: signals hold
*derived chrome state*, never a cached copy of engine state across a mutation. Game truth lives in
`Session`; the client re-reads.

---

## No router

Deliberate. This is a game, not a site: screens form a stack, not a URL space, and deep-linking
into the middle of a career is meaningless (the server holds one in-memory session that doesn't
survive restart anyway).

A hand-rolled screen stack — bounded at depth 10 per §4.4 — is ~40 lines and avoids a dependency
whose whole value is URL synchronization we don't want.

**Evaluated:** `wouter` (~2 kB), `preact-iso`. Both fine; neither earns its place here.

---

## Vitest + `@testing-library/preact`

Shares Vite's config, so there's no second toolchain. Covers two of the four test layers from the
architecture plan:

- **View-model tests** — pure functions, plain in/plain out. With Zod schemas in place these get
  sharper: a fixture that doesn't parse is itself a caught bug.
- **Screen smoke rendering** — mount against a fixture view model, assert it doesn't throw.

---

## Storybook (`@storybook/preact-vite`) — optional but well-matched

The architecture's "screens are pure functions of a view model" rule makes every screen trivially
storyable. That pays off specifically for:

- The four **audition outcomes** (04) — offer / callback / passed-but-remembered / cold pass — all
  four viewable side by side without playing to each state.
- The **live deal panel** (05) across leverage bands.
- **Band rendering** (`ui/bands.ts`) — every band value on one page, which is how you catch two
  screens disagreeing about tone.

Reaching several of these states through real play is slow and RNG-dependent. That is the argument
for it.

**Adopt at slice 2 or later**, not slice 0 — it's a productivity tool, not a foundation.

---

## Prior art worth reading

### `react-text-game` — reactive text-game engine

The closest published architecture to what's being built here. Worth studying for:

- **Passage/screen modeling** — how it structures discrete narrative states.
- **Save system design** — relevant if persistence is ever added (currently the server holds one
  in-memory session and state dies on restart; that is a real limitation this project may want to
  revisit).
- Its modular split, where subsystems are usable independently.

Not adopted — it's React-based and assumes it owns the game state, whereas here the Python engine
is authoritative. **Read it for structure, not for code.**

### `awesome-preact`

The curated ecosystem list; the practical reference when a specific need comes up (animation,
forms, a11y) rather than reaching for a React library that pulls in compatibility shims.

---

## Explicitly *not* adopted

| Thing | Why not |
|---|---|
| React | Preact does everything needed at a fraction of the size; no React-only dependency is in play. |
| Tailwind / any CSS framework | The client has a specific, tuned visual voice already. A utility framework would fight it, and the styling surface is small. |
| A game engine (Phaser, PixiJS) | This is a text/UI game. Canvas rendering solves a problem it doesn't have. |
| GraphQL / tRPC | The `/api/call` dispatcher is already effectively RPC, and tRPC assumes a TypeScript server. |
| A state-persistence layer | Out of scope for this pass, but flagged: the single in-memory server session is the biggest structural limitation of the current design. |

---

## Flagged for later decision

1. **Persistence.** `server.py` holds one `Session` that dies on restart. A career sim measured in
   decades arguably wants saves. Out of scope now; noted so it isn't mistaken for an oversight.
2. **OpenAPI.** If the server ever adopts FastAPI, drop the custom generator and use
   `openapi-typescript` — it's the better-supported path.
3. **Accessibility pass.** Text-heavy games benefit disproportionately. Not yet specified anywhere
   in this document set.
