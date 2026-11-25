# BUILD BRIEF — Callback web client feature slices

You are implementing ONE feature folder of a Preact + TypeScript client. Read this whole brief
before writing code.

## Where things are

- Client root: `C:\Users\warfr\callbackgame\callback\web\client`
- Your feature: `src/features/<name>/`
- Your copy module: `src/copy/<name>.ts`
- Design docs: `C:\Users\warfr\callbackgame\callback\docs\web-design\`
- Distilled build specs (READ YOURS): `C:\Users\warfr\callbackgame\.planning\webbuild\spec-0*.md`
- Engine façade: `C:\Users\warfr\callbackgame\callback\engine\simulation\session\` (domain mixins)

## THE REFERENCE IMPLEMENTATION — read these three files first, and match them exactly

1. `src/features/contract.ts`  — the seam. Ctx, Feature, Screen, and the `as*` narrowing helpers.
2. `src/features/origin/index.tsx` + `src/features/origin/viewmodel.ts` — a complete worked feature.
3. `src/copy/origin.ts` — how copy modules are written.

Also read `src/ui/controls.tsx` (the component vocabulary), `src/ui/bands.ts`, and
`src/api/session.generated.ts` (grep it for the methods you need — it is generated, DO NOT EDIT).

## The rules (from 08 §9, non-negotiable — every one of these is a review gate)

1. **Never fetch.** Only `src/api/client.ts` calls fetch. You call generated functions from
   `../../api/session.generated`, always wrapped in `ctx.act()` (mutations) or `ctx.read()` (reads).
2. **`ctx.act()` is the single mutation path.** call -> clear cache -> re-read. Never hold Session
   data across a mutation; re-read instead.
3. **Screens are pure**: `(props, ctx) => VNode`. They take a view model and injected actions.
   All Session-dict narrowing happens in `viewmodel.ts` via the `as*` helpers, NEVER inline in JSX.
4. **View models are explicit and total.** Declare a TS interface per screen. A missing field
   becomes a stated fallback, never `undefined` reaching a render.
5. **Bands come from `ui/bands.ts`.** Never hard-code a band label or colour.
6. **Copy is data.** Every player-facing string lives in your `src/copy/<name>.ts`. No prose in JSX.
7. **Bounded collections only.** Any flow-state collection declares a ceiling in a comment.
8. **No `setInterval`, ever.** Every listener/timer added has a cleanup return.
9. **Locked != hidden.** An unavailable option renders via `<Card lockedReason="...">` — reduced
   opacity WITH its unlock condition stated. Never omit it, never render a dead toggle.
10. **No gauges, bars, or meters.** Bands and sentences only. The escalation line
    (`<EscalationLine>`) is a sentence that rewords, never a bar that fills.
11. **`features/` imports from `ui/` and `../contract` only** — never from `state/`, and never from
    another feature.
12. **Film and series never share a view model.** Two types, two screens, no optional fields.

## Voice (18 §1)

Second person, present tense. Two beats and a turn. Concrete over abstract. Industry register —
never "quest", never "unlock", never "level up". **Never name a stat to the player.** Exception:
mechanical gate text is plain and boring on purpose.

Where the design docs give exact copy, USE IT VERBATIM. Where 18 §7 says copy was never written,
author it in the established voice and add a `// 18 §7 — not authored upstream; written here in
voice.` comment above it.

## What you deliver

- `src/features/<name>/index.tsx` exporting `export const <name>: Feature = { screens: {...} }`
  keyed by the EXACT screen ids from `17-screens-and-state.md` (e.g. `"casting/board"`).
- `src/features/<name>/viewmodel.ts` — one pure builder per screen, plus its interface.
- `src/copy/<name>.ts` — all strings.
- `src/features/<name>/viewmodel.test.ts` — Vitest unit tests for the view model builders against
  fixture data. Test the field-drop bug class: feed a builder a dict missing keys and assert it
  produces stated fallbacks rather than undefined.

## Verify before you finish

From `C:\Users\warfr\callbackgame\callback\web\client`:

    npx tsc --noEmit          # MUST be clean. Zero errors. `strict` is on.
    npx vitest run            # your tests must pass

`registry.ts` already imports your feature — if `tsc` complains that another feature is missing,
that is a peer agent's file, not yours; ignore errors in `src/features/<other>/**` and
`src/features/registry.ts`, but ALL errors in your own files must be zero.

Check the engine method signatures you rely on by reading the relevant `session/_*.py` mixin
directly (or `src/api/session.generated.ts`, generated from it) — do not guess a
return shape. If a method you need does not exist, do NOT invent it: note it in your final report.
