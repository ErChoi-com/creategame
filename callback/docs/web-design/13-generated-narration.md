# 13 — GENERATED NARRATION

> **Status: PLAN ONLY.** Nothing in this document is scheduled for build. It exists so the client's
> copy layer can be *shaped* to accept generated text later without a rewrite.

## The idea

Flavor text and interaction prose are written at runtime by an LLM, conditioned on the actual state
of the career — Standing, typecast reputation, relationships, age, money, recent history, the lane
you're stuck in — so a rejection reads differently for a broke unknown than for a fading star.

## The first constraint, and it is absolute

> **The LLM narrates. It never decides.**

The engine is deterministic and seeded; `Session(seed=N)` reproduces a career byte-for-byte. That
property is what makes the test suite, the tuning work, and the seeded regression fixtures (12
§Part 6) possible. Generated text must not touch it.

Concretely:

- No generated output is ever read back into engine state.
- No outcome, number, or event is decided by the model.
- Removing the narration layer entirely leaves a fully playable game.

**The layer is a renderer.** Facts in, prose out, discarded after display.

## Where it lives

```
callback/
  engine/          ← untouched. Zero dependencies. Never imports narration.
  narration/       ← NEW package. Fact assembly, prompting, cache, fallbacks.
  web/
    server.py      ← calls narration, degrades to static copy if it's off
```

`callback/narration/` is the **only** place in the repo with a third-party dependency
(`anthropic`), and it is optional — absent key, absent package, or disabled flag all fall through
to static copy. The engine's zero-dependency guarantee is untouched, because the engine never
imports it.

The API key is server-side only. The browser never sees it and never calls the model.

## What actually varies the prose — the fact sheet

The heart of the design. Each narration slot assembles a **fact sheet**: bands and short strings
the engine already produces, never raw numbers, never internal scores.

| Dimension | Source | Example value |
|---|---|---|
| Standing | `standing_summary`, `standing_band` | "a name people know" |
| **Typecast reputation** | `persona_status` — legibility band, top genre/archetype, consecutive years in lane | "unmistakably a horror actor, six years running" |
| Lane pressure | `in_your_lane` / `breaking_type` on the role | "this is nothing like what they hire you for" |
| Relationship | `relationship_band`, `trust_band`, shared projects | "you've made this studio money twice" |
| Career stage | age, credits, background from the Origin | "thirty-four, eleven credits, conservatory" |
| Money | `money_status` bands | "the floor is higher than the income" |
| Momentum | recent ROI/critic bands from filmography | "two flops running" |
| Saturation | `fatigue_band` | "you've been up for everything this year" |
| World | genre demand band, strike state, the trades | "horror is cooling" |
| The event | what just happened, in plain facts | "passed over for a lead, wide release, $60M" |

**Fact discipline is the main failure mode.** A model handed a career and asked for flavor will
invent an agent's name, a co-star, an award. The mitigations:

1. **Structured output.** Constrain the response format so the model returns exactly the fields the
   slot needs (`line`, or `{headline, detail}`) — never free prose the client has to parse.
2. **An explicit closed-world instruction.** Only the facts on the sheet exist; invent no names,
   numbers, titles, or events.
3. **Length caps per slot.** One line is one line.
4. **A validator** that rejects output containing digits or `$` in slots that shouldn't have them,
   and falls back to static copy on rejection.

## Slots — where generated text goes

Ranked by value per token. Not all get built even if this is pursued.

| Slot | Volume | Why it's worth it |
|---|---|---|
| **Audition outcomes** (04's four results) | High | The single best fit. Same outcome, wildly different meaning depending on standing and typecast. |
| **The Read** (04 Beat 2) | High | Turning bands into a scout's opinion is exactly this layer's job. |
| **Rejection reasons** | High | "They wanted a name" vs "they thought you were too horror for it." |
| **The trades digest** | Medium | Already a world-voice feature. Ideal for batch generation. |
| **Rolodex interactions** | Medium | Four actions × relationship state × who they are. |
| **Release aftermath attribution** | Medium | Prose causality over the real result. |
| **The Reckoning** (year end) | Low | One per year, high impact. |
| **The obituary** (10) | Lowest volume, highest stakes | Set piece. Worth the best model available. |

**Never generated:** option labels, mechanical descriptions, gate explanations, or anything the
player uses to make a decision. Those are authored, tested copy (01's seven-word test). Generated
text decorates outcomes; it never carries the information a choice depends on.

## Cost and latency architecture

Three techniques carry this, in order of impact.

### 1. Prompt caching does the heavy lifting

The prompt splits cleanly into a large stable prefix and a small volatile suffix — which is exactly
the shape prompt caching rewards.

```
[ cached prefix ]  style guide, tone rules, world bible, slot instructions, output schema
[ volatile tail ]  this event's fact sheet  (~100–200 tokens)
```

The prefix is written once and frozen. Cache is prefix-match, so **nothing volatile may appear
before the breakpoint** — no timestamps, no seed, no per-request ids in the system prompt. Verify
by checking `cache_read_input_tokens` is non-zero across requests; if it's zero, something in the
prefix is changing.

### 2. Content-addressed caching — the big one

Generated text is cached under a key derived from the fact sheet itself:

```
key = hash(slot_id, fact_sheet_canonical_json)
```

Two consequences, both important:

- **Determinism restored.** The same career state produces the same prose. A seeded replay reads
  identically, so narration doesn't break the regression fixtures.
- **Cost collapses.** Careers revisit similar states constantly — the same band combination recurs
  across years and across runs. A warm cache serves most requests for free.

The cache is a plain on-disk store keyed by hash. It has a size bound and an eviction rule (per
08 §4.4 — no unbounded collections anywhere, server included).

### 3. Batch where latency doesn't matter

The trades digest, the Reckoning, and the obituary aren't blocking a click. The Batch API runs
those asynchronously at half cost.

### Latency handling for the rest

- **Prefetch.** While the player reads the audition Read, the four possible outcome lines can be
  generated. The outcome is a coin the engine has already flipped by then — but the *fact sheets*
  for each branch are knowable in advance.
- **Hard timeout, static fallback.** Same 10s discipline as the client (08 §4.1). A slow model
  never blocks a screen; the static line renders and the generated one is discarded.
- **Streaming** only for the long set pieces (obituary), never for one-liners.

## Model tiering

The volume/stakes split is wide enough that one model for everything is the wrong answer.

| Tier | Slots | Suggested model |
|---|---|---|
| Set pieces | Obituary, the Reckoning | `claude-opus-5` — highest stakes, lowest volume |
| Standard | Audition outcomes, the Read, aftermath, trades | `claude-opus-5` |
| High-volume one-liners | Rolodex lines, board taglines | `claude-opus-5`, or `claude-haiku-4-5` if volume proves costly |

**Default everything to `claude-opus-5`.** Prose quality *is* the entire feature here — a cheaper
model on the high-volume tier is a real quality tradeoff, and it should be an explicit decision
made after seeing both, not a cost assumption baked into the plan. Cache hit rate is the lever to
pull first; model tier is the lever to pull last.

Use adaptive thinking (`thinking: {type: "adaptive"}`) with low `effort` for one-liners — this is a
writing task, not a reasoning task — and higher effort only for the obituary.

## Voice control

The prose has to sound like this game, which has a specific, dry, unsentimental register already
established across the design docs and existing copy.

- **The style guide is part of the cached prefix**, with real examples drawn from existing authored
  copy — few-shot against the game's own voice.
- **The existing static copy is the reference set.** It's already written and already right; it
  becomes the fallback *and* the style exemplar.
- **A/B against static.** If generated text isn't clearly better than the authored line it
  replaces, the slot doesn't ship.

## Risks

| Risk | Mitigation |
|---|---|
| Invented facts | Closed-world instruction + structured output + validator + fallback |
| Tonal drift | Cached style guide, few-shot from existing copy, per-slot length caps |
| Determinism loss | Content-addressed cache keyed on the fact sheet |
| Cost surprise | Prompt caching, content cache, batch, per-run spend ceiling |
| Latency | Prefetch, hard timeout, always-present static fallback |
| Silent dependency on it | The layer is optional by construction; CI runs the client with it off |
| Engine contamination | `narration/` never imported by `engine/`; enforced by the same one-way rule the engine already follows |

## Build sequencing, if pursued

Deliberately *after* the client rebuild — the copy layer has to exist and be good before it's worth
generating over.

1. **Shape the copy layer for it now.** Copy modules already return strings per slot (08 §6). Make
   each slot a function of a fact sheet rather than a constant, and generation later becomes a
   provider swap rather than a refactor. **This is the only thing worth doing during the rebuild.**
2. Build `narration/` with a static provider that just returns the authored line. Ship that.
3. Add the model provider behind a flag, for **one** slot — audition outcomes.
4. Measure: cache hit rate, cost per career-year, and whether the prose is actually better.
5. Expand slot by slot, obituary last.

## Open questions

- **Does prose variety survive the content cache?** Keying on the fact sheet means identical states
  produce identical text — which is good for determinism and possibly bad for feel. A small salt
  bucket (n variants per key) is the likely answer; it multiplies cost by n.
- **Second-person voice, or the trades' third person?** The game currently uses both deliberately.
  The style guide has to be explicit per slot.
- **Offline play.** If narration ever becomes load-bearing for feel, the game needs a good
  experience without a key. That is an argument for keeping static copy genuinely good rather than
  letting it decay into a fallback nobody reads.
