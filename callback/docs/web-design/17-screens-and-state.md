# 17 — SCREEN INVENTORY AND CLIENT STATE

The bridge between the design documents and actual code. 08 gives the folder structure; this gives
**what goes in the folders** — every screen, its data, its actions, its slice — and the client's own
state model, which nothing else specifies.

Sanity check on scope: the current client has **67 screen functions in 2,534 lines**. This inventory
lists **64 screens**. The rebuild is a comparable surface, larger in code (TypeScript, components,
view models, tests) — realistically **4,000–6,000 lines**.

---

# PART 1 — THE CLIENT STATE MODEL

The single thing most likely to be invented ad-hoc during slice 0, and the source of the old
client's stale-data bugs. Decide it once, here.

## 1.1 — Three kinds of state, and only three

| Kind | Owner | Lives in | Survives |
|---|---|---|---|
| **Engine state** | `Session` (server) | Nowhere on the client | — |
| **Cached reads** | Client, disposable | `state/run.ts` | Until the next mutation |
| **Flow state** | Client, authoritative | The active flow object | Until the flow ends |

**The rule that prevents the old bugs:** the client never *stores* engine state. It caches reads,
and it throws the entire cache away on any mutation.

## 1.2 — Cached reads (`state/run.ts`)

```ts
interface RunCache {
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
```

**Fixed key set. Never keyed by index or id** — that is the eviction rule (08 §4.4): there is
nothing to evict, because nothing accumulates.

```ts
await run.act("negotiate_fee", [index, stance]);   // call → clear cache → re-read
```

One in-flight mutation at a time; a second is rejected and the control disables (08 §4.2).

**Explicitly not cached:** the offer board, the project, the slate. Those are flow state or
re-fetched, never held across an action.

## 1.3 — Flow state

Client-authoritative, because the engine doesn't track it. Each flow is one object with a **declared
lifetime** and a **hard bound**.

```ts
interface OriginFlow {          // dies at start()
  background?: string; sacrifice?: string; ambition?: string;
  attrs: Record<string, number>;         // ≤ 4 keys
}

interface BoardFlow {           // dies at accept() or decline_board()
  listings: Listing[];          // ≤ OFFER_BOARD_HARD_CAP
  reads: Map<number, AuditionRead>;      // bounded by listings.length
  attempted: Set<number>;
  callbackUsed: Set<number>;             // one callback per listing, ever
}

interface ProjectFlow {         // dies at choose_release()
  sceneIndex: number;           // 0..2 (film) or 0..5 (series)
  takesThisScene: number;       // ≤ TAKE_MAX_PER_SCENE
  scenesPlayed: SceneChoice[];  // ≤ 6
}

interface PitchFlow {           // dies at start_directing_project()
  step: 1|2|3|4|5;
  what?: PitchWhat; genre?: string; secondaryGenre?: string;
  isAnimation?: boolean; budgetTier?: string;
  selfFinanced?: boolean; castDecision?: string;
}
```

Every collection above has a stated ceiling. **A flow object with an unbounded field is a defect**
(08 §4.4).

## 1.4 — Chrome signals

```ts
export const age = signal(0);
export const quartersActor = signal(4);
export const quartersDirector = signal(4);
export const standingBand = signal("");
export const originLine = signal("");   // the Origin's summary sentence (03), echoed at the obituary
```

Derived from the cache, never a second source of truth. Updated when the cache is.

## 1.5 — The screen stack

```ts
const stack: ScreenRef[] = [];   // max depth 10, oldest dropped (08 §4.4)
```

Not a router. No URLs. Deep-linking into a career is meaningless — the server holds one in-memory
session that dies on restart.

## 1.6 — Boot

```
/api/state  →  active? ──no──►  Origin
                  │
                 yes
                  ▼
              hydrate cache  →  Hub
```

A `409` from any call at any time routes to Origin. The client never assumes a session exists.

---

# PART 2 — SCREEN INVENTORY

Columns: **screen id** · what it reads · what it does · slice.

Screens marked **†** need a **NEW** `Session` method ([02](02-engine-surface-ledger.md)).
Screens marked **‡** depend on an engine change ([App. A](A-engine-change-specs.md)).

## Shell and chrome — slice 0

| Screen | Reads | Actions |
|---|---|---|
| `shell/chrome` | cache | Open a pull tab |
| `shell/error` | — | Retry, or restart |
| `shell/timeout` | — | Retry (08 §4.7) |

## Origin — slice 1

| Screen | Reads | Actions |
|---|---|---|
| `origin/where` | `background_options` | Pick background |
| `origin/sacrifice` | — (client content) | Pick sacrifice |
| `origin/ambition` | `ambition_options` | Pick ambition |
| `origin/attributes` | — | Distribute the pool; live summary line |
| `origin/confirm` | — | `start(bg, amb, attrs)` |

## The year — slices 0, 5

| Screen | Reads | Actions |
|---|---|---|
| `year/hub` | cache, `franchise_status`, `director_status` | Go to board / directing / a pull tab |
| `year/reckoning` | `end_year()` results, `standing_summary` | Continue |
| `year/strike` | `strike_status`, `strike_choice_options` | `resolve_strike` |
| `year/festival-opens` | `end_year()` item | Continue |

## Casting — slices 1–2

| Screen | Reads | Actions |
|---|---|---|
| `casting/board` | `offer_board`, `application_status` | Scout · audition · accept · keep looking · pass |
| `casting/listing` | listing + `director_info` | Scout, or go to the room |
| `casting/read` **†** | `audition_read` | Choose an approach |
| `casting/room` | `audition_approach_options` | `audition(index, approach)` |
| `casting/outcome-offer` | listing | Accept, or hold |
| `casting/outcome-callback` **†** | `callback_available` | Spend a quarter, or let it go |
| `casting/outcome-remembered` | read | Continue |
| `casting/outcome-cold` | read | Continue |
| `casting/declined` | `decline_board` | Continue |

## Negotiation — slice 3

| Screen | Reads | Actions |
|---|---|---|
| `negotiation/money` **†** | `negotiation_context`, `negotiation_stance_options` | `negotiate_fee` |
| `negotiation/money-outcome` | result | Accept, or walk |
| `negotiation/terms` **†** | `deal_issue_options`, live fee panel | `choose_deal` |
| `negotiation/multi-picture` | `multi_picture_deal_terms` | `sign_multi_picture_deal` |
| `negotiation/holdout` **‡** | `holdout_posture_options` | `request_holdout` |
| `negotiation/holdout-outcome` **‡** | result — paid / **countered** / recast | Continue |

## The project — slice 4

| Screen | Reads | Actions |
|---|---|---|
| `project/franchise` | `franchise_status` | Proceed, or exit |
| `project/marketing` | — | `request_marketing_push` |
| `project/script-notes` | `script_note_options` | `choose_script_note` |
| `project/director` | `available_directors` | `request_director` |
| `project/prep` | `prep_options` | `choose_prep` |
| `project/scene` **‡†** | `scene_brief` — scene, note, plays | Pick a play, or work the dials |
| `project/scene-dials` **‡** | note as baseline, live cost | Set four dials |
| `project/take` **‡†** | `take_available` | Ask for another take |
| `project/scene-result` | outcome | Continue |
| `project/costar` **‡†** | `scene_orientation_options` | Generous / straight / upstage |
| `project/rating` **‡** | `rating_preview` | **Lobby** to keep it as shot, or let it go |
| `project/release` | `release_options` | Request a strategy |
| `project/streaming-bids` | `streaming_bid_options` | Pick a buyer |
| `project/festival-bids` | `festival_bid_options` | Pick a buyer |
| `project/aftermath-film` | `choose_release` (film) | Continue |
| `project/aftermath-series` | `choose_release` (series) | Continue |
| `project/landmark` **‡** | landmark outcome (A.7 / B.4) | Continue |
| `project/awards-offer` | `awards_campaign_available` | Campaign, or skip |
| `project/awards-campaign` | `available_award_categories`, `campaign_spend_options` | `run_awards_campaign` |
| `project/awards-result` | result | Continue |

## Pull systems — slice 5

| Screen | Reads | Actions |
|---|---|---|
| `pull/rolodex` | `rolodex_summary` | Open a person |
| `pull/rolodex-npc` | npc + `director_info` | 4 interactions · recommend · blacklist |
| `pull/leverage` | `leverage_status`, `application_status` | Advance agent · disappear · theatre |
| `pull/business` | franchises, deals, merch, festival sales, relations | Spin-off · break deal · expansion |
| `pull/cut-floor` | `money_status` | `cut_lifestyle_floor` |
| `pull/filmography` | `filmography_status`, `directed_filmography_status` | — |
| `pull/trades` | `trades` | — |

## Directing — slice 6

| Screen | Reads | Actions |
|---|---|---|
| `directing/become` | — | `become_director` |
| `directing/slate` | `director_status` | Open a project · pitch · check hire offer |
| `directing/pitch-what` | `directing_franchise_options`, reboots, spin-offs | Original / new property / sequel |
| `directing/pitch-kind` | `director_genre_options` | Genre, hybrid, animation |
| `directing/pitch-budget` | `director_budget_tier_options` | Tier — **show the range** |
| `directing/pitch-financing` | — | Studio, or self-finance (**the cliff**) |
| `directing/pitch-cast` | — | Keep / recast / write out (sequels only) |
| `directing/pitch-blocked` | — | Slate full, or franchise in flight |
| `directing/project` | `director_status.projects[i]` | Take an action · scrap · signature · deal |
| `directing/action` | `director_dev_action_options` | Pick an action |
| `directing/action-modifier` | the 6 modifier sets | Set the modifier, then act |
| `directing/action-result` | `advance_directing` | Continue |
| `directing/greenlight` **‡** | result — yes / **conditional** / no | Accept terms, or continue |
| `directing/signature` | visual · tonal · thematic + `is_register_break` | Set three axes |
| `directing/deal` | `director_deal_available` | `negotiate_director_fee` · backend push |
| `directing/casting` | `director_casting_options` | Choose (incl. 4 self-cast tiers) |
| `directing/shoot-style` | `director_shoot_style_options` | Choose |
| `directing/final-cut` **†** | `final_cut_status` | **Take a fee cut for it**, or shoot without |
| `directing/score` **†** | `score_genre_options`, `composer_options` | `hire_composer` |
| `directing/needle-drops` **†** | `needle_drop_status` | Spend a slot |
| `directing/edit` **†** | `edit_outcome_detail` | Continue — had it / contested / lost it |
| `directing/wrap` | `end_year()` item | Continue |
| `directing/hire-offer` | `check_for_hire_offer` | Accept, or decline |
| `directing/expansion` | `platform_expansion_available` | `request_platform_expansion` |
| `directing/awards` | `director_awards_campaign_available` | `run_director_awards_campaign` |

## Legacy — slice 7

| Screen | Reads | Actions |
|---|---|---|
| `legacy/filmography` | both filmographies | — |
| `legacy/obituary` | `obituary_summary`, `originLine` | Restart |

---

# PART 3 — COUNTS AND SEQUENCING

| Slice | Screens | Notes |
|---|---|---|
| 0 — Shell | 3 | Toolchain, schema generator, api/state/ui, chrome |
| 1 — Origin + board | 9 | First playable |
| 2 — The read + the room | 6 | 2 new façade methods |
| 3 — Negotiation | 6 | 2 new façade methods; holdout engine change |
| 4 — The project | 20 | **Largest slice.** Shoot engine changes + copy |
| 5 — The year + pull | 11 | |
| 6 — Directing | 24 | 7 new façade methods; 2 restorations |
| 7 — Legacy | 2 | |
| **Total** | **~64** | |

**Slices 4 and 6 are each roughly a third of the work.** Neither should be attempted before its
engine changes land (14 Part D sequencing).

## Screens that carry the most risk

1. **`project/scene`** — the whole shoot rests on it, and the copy doesn't exist yet.
2. **`negotiation/terms`** — the live fee panel is the mechanic (05); if it doesn't read clearly the
   redesign fails.
3. **`directing/slate`** — triage legibility *is* the directing game.
4. **`casting/read`** — if the bands don't produce an actionable opinion, Beat 2 is decoration.

Build a throwaway version of each against fixture data **before** the slice, not during it.

---

# PART 4 — VIEW MODEL CONTRACT

Every screen takes exactly two arguments and returns DOM.

```ts
export function sceneScreen(vm: SceneVm, actions: SceneActions): VNode
```

- **`vm`** — built by a pure function from validated `Session` data. Zod-parsed at the boundary
  (08 §2), so a shape mismatch throws where it happens.
- **`actions`** — injected callbacks. The screen never imports `api` or `state`.

**Film and series never share a view model.** Two types, two screens, no optional fields — the
single decision that prevents the worst bug the old client had.

Each feature's `viewmodel.ts` exports one builder per screen and nothing else. If a builder needs
data from two `Session` calls, it takes both as parameters; it does not fetch.
