# CALLBACK: IMPLEMENTATION SPEC FOR WEB CLIENT
## Feature: PROJECT, YEAR, PULL

Last updated: 2026-08-24. Source: web-design docs 06, 07, 15, 17, 18.

---

# PART 1: PROJECT FEATURE

## 1.1 SCREENS AND SEQUENCING

**The spine** (06 §1):
```
THE TERMS (05) → PREP → THE SHOOT → THE CUT → RELEASE → AFTERMATH → AWARDS
```

Seven beats, of which four are "pushes" (player agency moments).

### Complete screen sequence from role acceptance through aftermath

| Order | Screen ID | Session Method | Player Actions | Conditional? | Notes |
|-------|-----------|-----------------|-----------------|---|---|
| 1 | `project/prep` | `prep_options()` | Choose one option; `choose_prep(index)` | No | Shows permanent Craft/Resilience deltas |
| 2 | `project/script-notes` | `script_note_options()` | Choose one; `choose_script_note(index)` | YES — only if script notes available (specific franchises/directors) | Optional screen |
| 3 | `project/director` | `available_directors()` | Request a director (2 favours cost); `request_director(index)` | YES — only if budget available | Optional |
| 4a | `project/scene` **‡†** | `scene_brief()` | Pick a play from ~4 scene-specific options, OR "Work the scene" to open dials; `choose_scene_play(scene_index, play_id)` | NO (repeats 3–6 times: 3 per film, 6 per series) | **Highest-risk screen; see §1.3 below** |
| 4b | `project/scene-dials` **‡** | (same) + note baseline | Set four dials individually; `choose_scene_dials(scene_index, {energy, size, warmth, tempo})` | YES — only if "Work the scene" chosen on 4a | Opt-in advanced interface |
| 4c | `project/take` **‡†** | `take_available()` | Ask for another take (if available); `ask_for_take(scene_index)` | YES — only if `take_available()` is true; max TAKE_MAX_PER_SCENE per scene | Resolves to granted/granted_grudging/refused/last |
| 4d | `project/scene-result` | (from 4a/4b) | Continue | NO | Shows scene outcome attribution (not a score) |
| 4e | `project/costar` **‡†** | `scene_orientation_options()` | Choose: Generous / Straight / Upstage; `choose_orientation(scene_index, position)` | YES — only if co-star present in scene | Per-scene, not per-project |
| — | (Repeat 4a–4e for next scene) | — | — | — | Loop until all scenes done |
| 5 | `project/marketing` | — | Request marketing push (yes/no); `request_marketing_push()` | YES — only if marketing available | Client-side choice |
| 6 | `project/rating` **‡** | `rating_preview()` | Lobby to keep as shot (spend influence) OR let it go; `choose_rating_stance(keep_as_shot: boolean)` | YES — only if studio pressure exists | Fixed at accept; reframed as "case" not "choice" |
| 7a | `project/release` | `release_options()` | Request one: wide / limited / festival / streaming / self-distribute / shelved; `choose_release(strategy)` | NO | You ask; studio decides. Already returned: `studio_overruled`, trust band, Standing |
| 7b | `project/streaming-bids` | `streaming_bid_options()` | Pick a buyer; `choose_streaming_buyer(index)` | YES — only if streaming chosen | Real bid pool |
| 7c | `project/festival-bids` | `festival_bid_options()` | Pick a festival; `choose_festival_bid(index)` | YES — only if festival chosen | Real bid pool; sale resolves later |
| 8 | `project/aftermath-film` | `choose_release()` — film path | Continue | NO (if film) | Results screen: critic/audience bands, ROI, gross, curve, bonuses, rating outcome, marketing push honored/not, franchise installment |
| 8 | `project/aftermath-series` | `choose_release()` — series path | Continue | NO (if series) | **Separate screen from film**: license value, retention %, renewal chance/outcome |
| 9 | `project/landmark` **‡** | landmark outcome (A.7 / B.4) | Continue | YES — only if landmark achieved | Rare screen |
| 10 | `project/awards-offer` | `awards_campaign_available()` | Campaign OR skip; `run_awards_campaign(...)` | YES — only if eligible | Six categories, real ceilings by genre |
| 11 | `project/awards-campaign` | `available_award_categories()`, `campaign_spend_options()` | Pick category + spend; `run_awards_campaign(category, spend)` | Part of 10 | Strategic layer: show ceiling as read |
| 12 | `project/awards-result` | result | Continue | Part of 11 | Names narrative bonus when it fires, which Standing meter moved + how much |
| — | (Project is over) | — | — | — | Return to `year/hub` |

**Film vs. Series:** Premiere and finale get full treatment (6 scenes each, labeled by episode). "Everything between is a discounted echo" — stated plainly so player understands why two episodes decide a season.

### Critical gates and conditions

1. **Script notes** — only offered on certain franchises; some directors demand them.
2. **Director request** — costs 2 favours, only if budget permits.
3. **Takes** — gated by director's Command/Efficiency, actor's billing, budget tier, schedule, Condition. Costs: Condition, schedule, director's patience (Rolodex cost). **Balance risk:** best-of-N is a straight power increase; must be genuinely expensive and gated.
4. **Marketing push** — costs quarters (client-side, always available but limited).
5. **Rating cut** — only if studio pressure exists AND palette rating differs from target. Resolves against influence check. Director with contracted final cut succeeds automatically; actor mostly doesn't.
6. **Festival/streaming bids** — resolved against finished film's actual quality. Self-distribute/self-release as genuine floors.
7. **Awards** — requires career milestone or natural narrative conditions. Six categories with real, different ceilings gated by genre and role depth.

---

## 1.2 THE SHOOT MECHANIC — COMPLETE DETAIL

**This is the largest, highest-risk screen: `project/scene` and its variants.**

### The three-way tension

```
          THE NOTE                    THE SCENE
   what the director asked for   what it actually needs
              \                        /
               \                      /
                \                    /
                     YOUR PLAY
              what you actually do
```

**The player serves one of three things, cannot fully serve all three:**

| Serve… | You get | Cost |
|---|---|---|
| **The note** | Director trust, no contrast cost, safety | Nothing distinctive |
| **The scene** | Film quality (`craft_contribution`) | Contrast cost, if note disagrees |
| **Yourself** | Spotlight (personal visibility) | Film quality, and the room's attention |

### What the player sees on `project/scene`

#### Screen layout (high-level)

1. **Scene brief** — the place, situation, what the script gives. Prose (not procedural; see copy rules in §1.5 below).
2. **Director's note** — what they want + their reason. In their voice, includes confidence tell if Vision is low.
3. **Instinct read** — *conditionally shown* based on actor's Instinct:
   - Low: nothing (silence is the read)
   - Mid: *"Something about that doesn't sit right, and you can't say what."*
   - High: explicit text, *e.g., "He wants it loud. The scene wants stillness — you can feel where it actually turns."*
4. **Four scene-specific plays** — concrete acting choices, each with internal dial bundle, rendered as:
   - Play label (what you do)
   - Play read (what it costs, stated as prose)
5. **Escalation line** — the contrast budget, rendered as a sentence that changes (never a bar):
   ```
   "The director nods."                              // within budget, following
   "He watches you a little longer than he needs to."
   "You're pulling against the scene now."
   "This isn't the film he's making."                // overspent
   ```
6. **Optional "Work the scene" button** — opens to `project/scene-dials` for advanced players.

#### Scene brief (copy rules from 18 §2.1)

**Structure:** place, situation, what the script gives. Three clauses, no more.

Examples:
- Drama turn: *"A kitchen, late. She's telling you she already knew. The script has you saying almost nothing."*
- Horror setup: *"The house, first walkthrough. Nothing has happened yet. Everything is about how long you stay in the doorway."*
- Crime turn: *"Across a table from someone who has already decided. You have two pages to change that."*
- Comedy res: *"The wedding, everyone watching. The joke has to land and then get out of the way."*
- Action turn: *"Halfway through the fight, and you've lost. The script says you keep going anyway."*
- Period setup: *"A drawing room, and everyone is being polite. The politeness is the violence."*

**Generated from:** genre, palette's dials, billing, scene position (setup / turn / resolution). Ideal generation slot (13 §3.1a); authored fallback required.

#### Director's note (copy rules from 18 §2.2)

**Structure:** what they want, and their reason.

Standard notes (Vision high):
- `note_beneath`: *"He wants it small. Says the room is doing the work."*
- `note_with`: *"She wants it exactly as written. No notes, which is its own note."*
- `note_beyond`: *"He wants it big — says the scene needs to break open here."*
- `note_against`: *"She wants you to fight it. Play the opposite and let the audience do the math."*

**When Vision is low** and note diverges from scene, the note reads *more* confident, not less — that's the tell:
- `note_beyond_wrong`: *"He's very sure about this one. He wants it enormous."*

**Engine data:** carries intended position per dial (the baseline), short read in director's voice, and internally: the scene's true demand + how far note sits from it (driven by director's Vision).

#### Instinct read (15 §2; 18 §2.3)

Three disclosure levels ([App. A](A-engine-change-specs.md) `INSTINCT_READ_THRESHOLDS`):

| Instinct | What you see |
|---|---|
| Low | Only the note. You are trusting the director completely. |
| Middling | The note, plus a sense when something's off: *"Something about that doesn't sit right, and you can't say what."* |
| High | The note **and** a real read on the scene: *"He wants it loud. The scene wants stillness — you can feel where it actually turns."* |

**`note_only` renders nothing at all.** Silence is the correct UI for low Instinct: you don't know that you don't know.

#### The four plays (not dials)

**~4 concrete, scene-specific plays. Each internally a dial/position bundle; what the player reads is an acting choice, not a matrix coordinate.**

Example: drama turn, note = BEYOND:
```
1. "Give him the explosion."
   read: "It's what he asked for. It'll cut fine."

2. "Let it land. Say nothing."
   read: "Not what he wants. It might be what the scene wants."

3. "Laugh."
   read: "Nobody asked for this. It's yours."

4. "Break, but quietly."
   read: "Half of both. Sometimes that's the coward's version."
```

**The tone target:** the game has an opinion about the safe option without forbidding it.

**Why plays, not dials:** twelve dropdowns is unusable; four named choices is legible. The current combinatorial space is enormous and unusable because nothing tells you what any coordinate means. Four legible options beat 4³ meaningless ones.

**Cost is distance from the note**, not absolute position — so doing what was asked is free, whatever was asked (15 §3.3). This is an engine change:

```
cost = position_distance(note_position, your_position)
```

Playing it big when the director asked for big is free. Playing it small when he asked for big costs, because you are pulling against the room.

#### "Work the scene" (15 §3.2)

**Opt-in control** opens the dials for players who've learned the system, with the note shown as the baseline on each dial and the contrast cost of deviation live.

- Shows all four dials (Energy, Size, Warmth, Tempo)
- Each dial is 0–4 (the full range)
- Note position is marked as a baseline on each
- Live cost calculation updates as you change dials
- Fully expressible — everything the plays could express is still expressible

**Screen:** `project/scene-dials`. Shows current budget, current spend, overspend warning.

#### The escalation line (16 says it's a sentence, never a gauge; 18 §2.5)

The contrast budget, rendered as a sentence that **changes wording** (not a number):

```ts
const ESCALATION = [
  "The director nods.",                              // within budget, following
  "He watches you a little longer than he needs to.",
  "You're pulling against the scene now.",
  "This isn't the film he's making.",                // overspent
];
```

**Never a bar, never a number.** The wording ladder tells the story of the director's confidence eroding.

#### Takes (15 §5)

**The actor asks; the director decides** (14 B.1).

Display: `ask: "That wasn't it. Ask for another?"`

**Outcomes:**
- `granted`: *"He gives you one more."*
- `granted_grudging`: *"He gives you one more, and the crew notices how long it took him."*
- `refused`: *"\"We have it.\" You know he doesn't."*
- `refused_lead`: *"\"We're behind.\" It's true, and it isn't the reason."*
- `last`: *"Last one. He says it kindly, which is worse."*

**Gates:** director's Command/Efficiency, actor's billing (lead gets another; extra does not), how many already taken, budget tier, schedule.

**Costs:** Condition (fatigue), schedule (Efficiency punishes), director's patience (Rolodex cost).

**Why it matters:** *"You know that take wasn't it. Do you ask again, and what does asking cost you with this director?"* — the best small decision in the game.

**Balance risk:** best-of-N reroll is a straight power increase. Must be genuinely expensive and genuinely gated. Ships behind `simulation/verify.py`.

#### Per-scene orientation (15 §7; formerly project-wide)

`choose_orientation(scene_index, position)` — offered only where a co-star is actually present.

Screen: `project/costar`. Three positions:

- **Generous** — you give the co-star the moment; costs 1 Favour (GENEROSITY_FAVOUR)
- **Straight** — neutral play, no cost
- **Upstage** — you take the room; costs Standing (Affection with the co-star)

**Why it moved:** Generosity and upstaging are **scene-level acts** — nobody decides to be generous for four months. Fewer, more meaningful instances. Favour economy becomes a real per-scene trade.

#### Scene outcomes (18 §2.7)

Attribution, never a score:

```ts
matched_right:  "It plays. Clean, correct, and no one will remember it was you."
matched_wrong:  "You did what he asked. Watching it back, you can see the scene
                 wanting something else."
diverged_right: "He doesn't say anything. He also doesn't move on."
diverged_wrong: "It doesn't fit. It'll be in the film anyway."
transcendent:   "Something happens in the third take that nobody planned.
                 The room stays quiet after he calls it."
```

**Transcendence** is the rarest line in the game and requires having taken a risk (15 §6). It should land once or twice in a career. Reads Instinct, Condition, prep, chemistry — and **whether you took a risk in the scene**. Playing exactly what you were told should not produce transcendence.

---

## 1.3 THE FOUR POSITIONS — PLAYER-FACING LABELS

(15 §1a; engine change: POSITION_COST[BEYOND] 2 → 1; softened film penalties)

From the engine's READ_TABLE, four concrete positions, each with a player-facing label for a specific action. The label is **not** "Hold back" etc.; it's what the actor *does*:

| Engine Position | Dial | Player Label | Read | Cost | forYou | forFilm | Notes |
|---|---|---|---|---|---|---|---|
| `WITH` | Energy/Size/Warmth/Tempo | "Match it" | (scene-specific) | 0 | (low) | (high) | Safe; director's trust; no personal spotlight |
| `BENEATH` | (see notes) | "Hold back" | (scene-specific) | 1 | high | neutral-to-high | **Best move in the table on Size**: (3.0, 1.5), as good for film as matching AND 6× visibility, for 1 point. Stillness is enormously undervalued. |
| `BEYOND` | (see notes) | "Go big" | (scene-specific) | 1 (changed from 2) | medium | risky | **Close to a trap.** Costs 2, actively damages film on Energy/Size at original pricing. Now cost 1 but still risky. Only position that can produce transcendent takes (§6). |
| `AGAINST` | (see notes) | "Play against it" | (scene-specific) | 3 | high | negative | Most visible; most costly. You take the room; film pays for it. |

**The key asymmetry the writing must convey** (15 §3.1a, §1a balance proof):

1. **Hold back on Size is the best move in the table** — (3.0, 1.5), as good for the film as matching and six times the visibility, for one point of budget. Stillness is enormously undervalued and no player would ever discover this from numbers.
2. **Go big is close to a trap** — returns less visibility than Hold back at half the original price, and actively damages the film on Energy/Size.

That asymmetry is good design saying something true — *underplaying is how real actors get noticed; shouting is amateur hour.* The prose has to make that legible as craft wisdom, not as a stat tip.

---

## 1.4 THE PREP SCREEN

**Session method:** `prep_options()`

**Actions:** Choose one option; `choose_prep(index)`

**The lift** (06 §2): Each option states what it trades, and the client shows **the one durable consequence the engine actually applies** — prep moves **Craft** and **Resilience** permanently (career.py applies `prep_result.craft_delta` / `resilience_delta` via `with_deltas`).

A choice that permanently changes your character should read: *"Table work — you'll be better at this for the rest of your life."*

**The Resilience cost of harder options is equally visible.**

**No copy yet in 18.** This is a known gap.

---

## 1.5 RELEASE & AFTERMATH — TWO SEPARATE SCREENS

### Release screen (`project/release`)

**Session methods:** `release_options()` / `streaming_bid_options()` / `festival_bid_options()` / `choose_release()`

**Actions:**
1. Pick a strategy from `release_options()`: wide / limited / festival / streaming / self-distribute / shelved
2. If streaming chosen, pick a buyer from `streaming_bid_options()`
3. If festival chosen, pick a festival from `festival_bid_options()`
4. Call `choose_release(strategy, [buyer_if_applicable])`

**Attribution lift** (06 §4 — already returned by engine): when the studio overrules you, say **why** — trust band and Standing are both to hand. *"You asked for a festival run; they don't trust you with it yet"* is attribution.

**Real bid pools** — resolved against finished film's actual quality. Self-distribute / self-release as genuine floors.

**Pending festival sales** — resolve a year later, already tracked (`pending_festival_sale_status`). Surface in year view as known-future item, and as real event when `end_year()` returns it.

### Aftermath screens (TWO, not one)

**Session method:** `choose_release()` returns different shape for film vs. series.

**Rule** (06 §4): *"Series get their own screen."* `_choose_release_series()` returns genuinely different shape — license value rather than gross, retention percentages, renewal chance and outcome. Do not feed this dict into film-shaped screens.

#### `project/aftermath-film` (film path)

**Returns:** critic and audience bands, ROI, gross vs. budget vs. marketing, the weekly gross curve, box-office bonus earned, merchandising, franchise installment, rating outcome, marketing push honored or not.

**Attribution rule applies hardest here** (06 §4). The screen must connect the result to the decisions: prep, the shoot's contrast spending, script notes, the release ask, the marketing push. Engine already returns these: `director_note_choice`, `marketing_push_honored`, `rating_cut_forced`, `rating_studio_pressure` are all in the payload.

#### `project/aftermath-series` (series path)

**Returns:** license value, retention percentages, renewal chance and outcome. Completely different shape from film.

---

## 1.6 RATING CUT SCREEN

**Screen ID:** `project/rating`

**Session method:** `rating_preview()` / `rating_cut_available()` / `choose_rating_stance()`

**The reframe** (06 §3): The rating is **fixed at accept()**, off the palette, and nothing in prep or the shoot moves it. The client says so, because players reasonably assume their choices affected it.

The cut question is reframed from "choose the rating" to what it actually is — **the studio is deciding, and you get to make a case:**

- *"They want it trimmed for PG-13. Push to keep it as shot?"* — the real, historically true choice: talent fighting to keep the film they made.
- *"Let it go"* — agree, spend no influence.

**Whether you hold resolves against a real influence check.** A director with contracted final cut succeeds automatically; an actor mostly doesn't. **It is now a fight you can lose**, which is better than a stat you could tune (14 Part B.2).

---

## 1.7 AWARDS SCREENS

**Screens:** `project/awards-offer`, `project/awards-campaign`, `project/awards-result`

**Session methods:** `awards_campaign_available()` / `available_award_categories()` / `campaign_spend_options()` / `run_awards_campaign()`

### Awards offer (`project/awards-offer`)

**Session method:** `awards_campaign_available()`

**Actions:** Campaign OR skip; if campaign, call `run_awards_campaign(...)`

### Awards campaign (`project/awards-campaign`)

**Session methods:** `available_award_categories()`, `campaign_spend_options()`

**Actions:** Pick category + spend; `run_awards_campaign(category, spend)`

**Strategic layer made legible** (06 §5):

- **Six categories with real, different ceilings** (`award_ceiling`) gated by genre and role depth. Show the ceiling as a read — *"horror caps out lower than they'll admit"* — so category choice is a decision rather than a guess.
- **The narrative bonus** (*"the comeback," "she's due"*) is real and reads your actual career history. Name it when it fires.
- **Category fraud** — campaigning a lead as supporting — is a genuine risk/reward play with a real Notoriety cost when caught. Both halves stated before choosing.
- **The win bonus** moves exactly one Standing meter by a small amount. Say which and how much.

### Awards result (`project/awards-result`)

**Returns:** win/loss, which Standing meter moved (if win), how much, narrative bonus name (if applicable), Notoriety cost (if fraud attempted).

---

## 1.8 VIEW MODEL CONTRACT — PROJECT FEATURE

Each screen takes exactly two arguments:
```ts
export function sceneScreen(vm: SceneVm, actions: SceneActions): VNode
```

**Film and series never share a view model.** Two types, two screens, no optional fields.

### Per-screen view models

#### `project/prep`

```ts
interface PrepOptionVm {
  id: string;
  label: string;
  description: string;
  craftDelta: number;         // +X or -X
  resilienceDelta: number;    // +X or -X
}

interface PrepVm {
  options: PrepOptionVm[];
}
```

#### `project/scene` (film version)

```ts
interface SceneBriefVm {
  sceneName: string;           // e.g., "The turn"
  position: "setup" | "turn" | "resolution";
  sceneBrief: string;          // copy: place, situation, script gives
}

interface DirectorNoteVm {
  position: "with" | "beneath" | "beyond" | "against";
  note: string;                // copy: what they want + reason
  confidenceTell?: string;     // non-null only if Vision low and note diverges
}

interface InstinctReadVm {
  read?: string;              // null for low instinct (render nothing)
                              // else: "something off" or full read
}

interface ScenePlayVm {
  id: string;
  label: string;              // e.g., "Give him the explosion."
  read: string;               // e.g., "It's what he asked for."
}

interface EscalationLineVm {
  text: string;               // index into ladder: [0..3]
  stage: 0 | 1 | 2 | 3;       // visual/tonal progression
}

interface SceneVm {
  sceneIndex: number;         // 0..2 (film) or 0..5 (series)
  brief: SceneBriefVm;
  note: DirectorNoteVm;
  instinctRead: InstinctReadVm;
  plays: ScenePlayVm[];       // 4 plays
  escalation: EscalationLineVm;
  coStarPresent: boolean;
  canWorkDials: boolean;
  canAskForTake: boolean;
  taksThisScene: number;      // how many already taken
  takeMaxPerScene: number;    // TAKE_MAX_PER_SCENE constant
}

interface SceneActions {
  playChosen: (sceneIndex: number, playId: string) => Promise<void>;
  workDials: () => void;      // navigate to scene-dials
  askForTake: () => Promise<void>;
}
```

#### `project/scene-dials` (film version)

```ts
interface DialState {
  energy: number;             // 0–4
  size: number;               // 0–4
  warmth: number;             // 0–4
  tempo: number;              // 0–4
}

interface DialVm {
  name: string;
  current: number;
  note: number;               // baseline position from note
  costPerStep: number;        // 0 at note, +1 per step away
  currentCost: number;
}

interface SceneDialsVm {
  sceneIndex: number;
  dials: Record<"energy" | "size" | "warmth" | "tempo", DialVm>;
  budget: number;
  spent: number;
  remaining: number;
  escalation: EscalationLineVm;
  note: DirectorNoteVm;
}

interface SceneDialsActions {
  setDial: (dial: string, value: number) => void;
  commit: () => Promise<void>;
  back: () => void;
}
```

#### `project/take`

```ts
interface TakeVm {
  sceneIndex: number;
  prompt: string;             // "That wasn't it. Ask for another?"
  available: boolean;
  maxThisScene: number;
  usedThisScene: number;
}

interface TakeActions {
  ask: () => Promise<void>;
  decline: () => void;
}
```

#### `project/scene-result`

```ts
interface SceneResultVm {
  sceneIndex: number;
  outcome: string;            // one of matched_right, matched_wrong, diverged_right, diverged_wrong, transcendent
}

interface SceneResultActions {
  continue: () => void;
}
```

#### `project/costar`

```ts
interface CostarVm {
  sceneIndex: number;
  costarName: string;
  favorCost: number;          // for generous
  affectionCost: number;      // for upstage
}

interface CostarActions {
  choose: (position: "generous" | "straight" | "upstage") => Promise<void>;
}
```

#### `project/script-notes`

```ts
interface ScriptNoteOptionVm {
  id: string;
  label: string;
  description: string;
}

interface ScriptNotesVm {
  options: ScriptNoteOptionVm[];
}

interface ScriptNotesActions {
  choose: (index: number) => Promise<void>;
}
```

#### `project/director`

```ts
interface AvailableDirectorVm {
  id: string;
  name: string;
  vision: number;             // 0–10
  command: number;            // 0–10
  efficiency: number;         // 0–10
  trust: string;              // band: "they trust you" / "good standing" / "neutral" / "wary" / "burned before"
  cost: number;               // 2 favours
}

interface DirectorVm {
  options: AvailableDirectorVm[];
}

interface DirectorActions {
  request: (index: number) => Promise<void>;
}
```

#### `project/marketing`

```ts
interface MarketingVm {
  available: boolean;
  cost: number;               // quarters
}

interface MarketingActions {
  request: () => Promise<void>;
  skip: () => void;
}
```

#### `project/rating`

```ts
interface RatingVm {
  current: string;            // e.g., "PG-13"
  studioWants: string;        // e.g., "R"
  prompt: string;             // *"They want it trimmed for PG-13. Push to keep it as shot?"*
  canSucceed: boolean;        // influence check outcome
}

interface RatingActions {
  lobbyKeep: () => Promise<void>;
  letItGo: () => Promise<void>;
}
```

#### `project/release`

```ts
interface ReleaseStrategyVm {
  strategy: string;           // "wide" / "limited" / "festival" / "streaming" / "self_distribute" / "shelved"
  label: string;
  description: string;
}

interface ReleaseVm {
  strategies: ReleaseStrategyVm[];
}

interface ReleaseActions {
  choose: (strategy: string) => Promise<void>;
}
```

#### `project/streaming-bids`

```ts
interface StreamingBidVm {
  id: string;
  buyer: string;              // e.g., "Netflix"
  offer: string;              // prose: what they're offering
}

interface StreamingBidsVm {
  bids: StreamingBidVm[];
}

interface StreamingBidsActions {
  choose: (id: string) => Promise<void>;
}
```

#### `project/festival-bids`

```ts
interface FestivalBidVm {
  id: string;
  festival: string;           // e.g., "Sundance"
  offer: string;              // prose
  premiereStatus: string;     // "world premiere" / "north american" / "festival premiere"
}

interface FestivalBidsVm {
  bids: FestivalBidVm[];
}

interface FestivalBidsActions {
  choose: (id: string) => Promise<void>;
}
```

#### `project/aftermath-film`

```ts
interface CriticResultVm {
  band: string;               // "rave" / "favorable" / "mixed" / "poor"
  description: string;        // prose: what critics said
}

interface AudienceResultVm {
  band: string;               // "loves it" / "likes it" / "mixed" / "rejected"
  description: string;
}

interface AftermathFilmVm {
  grossMillions: number;
  budgetMillions: number;
  marketingMillions: number;
  roi: number;                // percentage or ratio
  roiBand: string;            // "stellar" / "strong" / "okay" / "weak"
  critic: CriticResultVm;
  audience: AudienceResultVm;
  boxOfficeBonus: number;
  merchandising: number;
  franchiseInstallment: string;
  ratingOutcome: string;      // prose: what happened to the rating
  marketingPushHonored: boolean;
  weeklyCurve: number[];      // 8–12 weeks of gross data
  notes: string[];            // attribution: prep choices, shoot contrast, release ask, etc.
}

interface AftermathFilmActions {
  continue: () => void;
}
```

#### `project/aftermath-series`

```ts
interface AftermathSeriesVm {
  licenseValue: number;
  retentionPercent: number;   // % of audience retained from premiere to finale
  renewalChance: number;      // 0–100 probability
  renewalOutcome: string;     // "renewed" / "on hold" / "cancelled"
  notes: string[];            // attribution
}

interface AftermathSeriesActions {
  continue: () => void;
}
```

#### `project/awards-offer`

```ts
interface AwardsOfferVm {
  available: boolean;
  eligibleCategories: number;  // how many you could campaign in
}

interface AwardsOfferActions {
  campaign: () => void;
  skip: () => void;
}
```

#### `project/awards-campaign`

```ts
interface AwardCategoryVm {
  id: string;
  name: string;               // e.g., "Best Supporting Actress"
  ceiling: number;            // your max shot in this category (0–100)
  reason: string;             // *"horror caps out lower"*
  isFraudulentOption?: boolean;
  fraudulentCost?: string;    // Notoriety cost
}

interface SpendOptionVm {
  spend: number;
  label: string;              // e.g., "all in"
}

interface AwardsCampaignVm {
  categories: AwardCategoryVm[];
  spendOptions: SpendOptionVm[];
}

interface AwardsCampaignActions {
  run: (categoryId: string, spend: number) => Promise<void>;
}
```

#### `project/awards-result`

```ts
interface AwardsResultVm {
  won: boolean;
  category: string;
  narrativeBonus: string;     // e.g., *"the comeback"*; null if not triggered
  standingMeter: string;      // which Standing meter moved
  standingDelta: number;      // how much
  notorietyPenalty?: number;  // if fraud caught
}

interface AwardsResultActions {
  continue: () => void;
}
```

#### `project/landmark`

```ts
interface LandmarkVm {
  event: string;              // prose: what happened
  standing: string;           // which meter affected
}

interface LandmarkActions {
  continue: () => void;
}
```

---

## 1.9 BAND VALUES CONSUMED — PROJECT FEATURE

These band values appear across project screens, mapped to prose labels and tone:

### Trust band (used in director listing, release studio decision)

```ts
{
  "they trust you": "They've been happy.",
  "good standing": "You're in good standing.",
  "neutral": "No history either way.",
  "wary of you": "They're careful with you now.",
  "burned before, and they remember": "You cost them money once.",
}
```

### Critic band (aftermath-film)

```ts
{
  "rave": "Universal praise",
  "favorable": "Mostly positive",
  "mixed": "Divided opinions",
  "poor": "Largely negative",
}
```

### Audience band (aftermath-film)

```ts
{
  "loves it": "Strong word-of-mouth",
  "likes it": "Generally positive response",
  "mixed": "Split opinions",
  "rejected": "Poor reception",
}
```

### ROI band (aftermath-film)

```ts
{
  "stellar": "Far exceeded expectations",
  "strong": "Solid profit",
  "okay": "Broke even or modest gain",
  "weak": "Disappointing return",
}
```

---

---

# PART 2: YEAR FEATURE

## 2.1 THE YEAR SYSTEM — QUARTERS AS PERSISTENT CHROME

**The central fix** (07 §1): `actor_quarters_remaining_this_year()` returns how much of the year you have left. Four quarters.

Accepting a role spends `quarters_for_role()` — a small indie takes 1, a tentpole takes all 4. Everything else you might do — checking in with someone, working your agent, going quiet, a season of theatre — costs quarters too.

**This is the resource that makes the year a puzzle, and the current client surfaces it in one line on one screen.**

**The redesign makes it persistent chrome:**
- **Always visible** on the hub
- **Always shown on any control that spends it**
- A player should never spend a quarter without having known it was a quarter.

**Effect:** converts a long list of available actions into a real allocation problem.

---

## 2.2 THE YEAR HUB — `year/hub`

**Screen ID:** `year/hub`

**Session methods:** cache, `franchise_status()`, `director_status()`

**Persistent state:** age, quarters remaining, standing band, origin line

### Hub layout (07 §2–3)

```
┌─────────────────────────────────────────────────┐
│ NAME, Age XX                                    │
│ STANDING: [band] (e.g., "rising heat")          │
│ ──────────────────────────────────────────────── │
│                                                  │
│ QUARTERS: [████░░░░] 1 of 4 left                │
│ (shows as a visual quarter breakdown)           │
│                                                  │
│ ──────────────────────────────────────────────── │
│                                                  │
│ • Project in flight: [title, weeks left]        │
│ • Directing slate: [number of projects]         │
│ • Festival sale pending: [title, resolves when] │
│ • Series renewal pending: [title, outcome soon] │
│                                                  │
│ ──────────────────────────────────────────────── │
│ WORLD STATE: [one line] (e.g., genre heat)      │
│                                                  │
│ [GO TO BOARD]  [GO DIRECTING]  [PULL TABS ▼]   │
└─────────────────────────────────────────────────┘
```

### Hub state

Carries:
- **Who you are** — name, age, the Origin's summary sentence (03), current standing band.
- **The year's budget** — quarters remaining, rendered as the year's shape (visual: 4 boxes, X filled).
- **What's live** — a project in flight, a directing slate, a pending festival sale, a renewed series waiting on next year's board.
- **One line of world state** — what the industry is doing right now (genre heat, strike status, etc.).

### Pull navigation (07 §3)

Persistent tabs, per 01's amendment. The CLI's `p`-to-open menu is replaced structurally.

---

## 2.3 THE PULL TABS (5 tabs)

### Pull tab: **Rolodex** (`pull/rolodex`)

**Session methods:** `rolodex_summary()` / `director_info()`

**Contains:**
- Everyone you know (sorted alphabetically or by relationship strength)
- Per person: relationship status, last interaction

**Actions per person:**
1. Open detail (`pull/rolodex-npc`)
   - 4 interactions (each costs 1 quarter): check in / show up / vouch / read agenda
   - Recommend (permanent, non-undoable)
   - Blacklist (permanent, non-undoable)
   - Director detail (if applicable): trust band, shared P&L

**The relationship game** (07 §3.1): `interact()` offers four real actions with different costs and effects. Each costs a quarter — a significant price against a four-quarter year — so the client must make the value legible: favours earned, relationship movement, and what a relationship actually buys (a director you can request; a co-star who owes you; someone who'll vouch).

### Pull tab: **Leverage** (`pull/leverage`)

**Session methods:** `leverage_status()` / `application_status()`

**Contains:**
- Agent tier and advancement
- Scarcity status (from going quiet)
- Application fatigue band (see §2.4 below)
- Options for:
  - Go quiet (`disappear()`) — spends whole year, banks Scarcity, pays off on return
  - A season of theatre (`theatre_season()`) — 2 quarters, no money, real Prestige + permanent Craft, Heat cools
  - Work your agent (`try_advance_agent_tier()`) — better representation improves future applications

**Strategic framing** (07 §3.2–3.3): *"A year without a film is not a wasted year."* Each is a genuine strategic play. Present them as *what you do with a year*, not menu items.

**Application fatigue visibility** (07 §3.3):
- `application_status()` returns a band: "fresh," "getting known," "flooding the market," "overexposed"
- Band appears **on the board itself** (04) and in Leverage
- Oversaturation is a pressure the player manages rather than a trap they discover

```ts
fatigue: {
  "fresh":               "Nobody's tired of you.",
  "getting known":       "Your name's been coming up.",
  "flooding the market": "You're up for everything.",
  "overexposed":         "Casting directors sigh when they see you.",
}
```

### Pull tab: **Business** (`pull/business`)

**Session methods:** franchises, deals, merch, festival sales, relations, money

**Contains:**
- Franchises (status, installment info)
- Spin-offs (available, terms)
- Multi-picture deals (active, terms, break available)
- Merchandising (earnings, active products)
- Pending festival sales (what resolves when)
- Studio relationships (trust band per studio)
- Director relationships (trust band, shared P&L per director)
- Money and lifestyle floor (see §2.4 below)

### Pull tab: **Filmography** (`pull/filmography`)

**Session methods:** `filmography_status()` / `directed_filmography_status()`

**Contains:**
- Everything made (acted and directed)
- Sortable by: date, title, genre, type (film/series), role (lead/supporting/day player)
- Per title: year, director (if actor), rating, critical response, box office, role depth
- No interactive actions; read-only

### Pull tab: **Trades** (`pull/trades`)

**Session methods:** `trades()`

**Contains:**
- The world's own voice — industry news, casting announcements, box office dispatches
- Third person, slightly wrong about things
- Read-only

**Copy:** Not written yet in 18 §7 — this is a known gap. Natural first slot for generation (13 §3.1a).

---

## 2.4 MONEY AND THE LIFESTYLE FLOOR — `pull/cut-floor`

**Session methods:** `money_status()` / `cut_lifestyle_floor()`

**The design intent** (07 §4): "the correct move almost nobody makes in time."

**How it works:**
- Lifestyle floor ratchets up with income and does not come down on its own
- Cutting it costs real Affection with the people around you

**Client responsibility:** show the floor against income trend clearly enough that a player can see it coming — without nagging. Present the trend; let them miss it.

**Screen: `pull/cut-floor`**

```ts
interface MoneyStatusVm {
  netWorth: number;           // millions
  incomeLastYear: number;     // millions
  lifestyleFloor: number;     // millions
  trendArrow: "up" | "flat" | "down";
  affectionCostToCut: number;
  cutPossible: boolean;
}
```

---

## 2.5 END OF YEAR — TWO SCREENS

### `year/reckoning` (the summary)

**Session method:** `end_year()` — **the one point the calendar moves**

Returns:
- Directed films that wrapped
- Festival sales that finally opened
- Every board listing you never took, resolving in the world without you

**The Reckoning.** A short screen (07 §4):
- How your standing changed and why
- What the world did while you were busy
- What's waiting next year

**This is the run's rhythm section** — the beat that makes a career feel like it has years in it rather than a queue of projects.

**View model:**

```ts
interface YearReckoningVm {
  standing: {
    heat: number;           // delta
    prestige: number;       // delta
    affection: number;      // delta
    notoriety: number;      // delta
  };
  standinReasonLines: string[];  // attribution: what moved each
  worldEvents: string[];    // listings resolved, directors hired, franchises rebooted
  nextYearWaits: string[];  // known future: new listings, returning directors, etc.
}
```

### `year/festival-opens` (pending festival sales)

**Trigger:** `end_year()` returns pending festival sales that resolved

Each opens as its own screen, one at a time. Player continues through each.

```ts
interface FestivalOpenVm {
  saleId: string;
  title: string;
  festival: string;
  outcome: "sold" | "passed";
  value?: number;            // if sold, how much
}
```

---

## 2.6 STRIKES — `year/strike`

**Session methods:** `strike_status()` / `strike_choice_options()` / `resolve_strike()`

**LIFT** (07 §4): A guild-wide strike is one of the most dramatic things the world does and currently renders as a terse prompt. It gets a real screen:
- What's being fought over
- How long it's expected to last
- Three postures with lasting Rolodex consequences

**Three choices:**
1. **Hold the line** — refuse work, show solidarity; costs money, earns favour with strike-allied NPCs
2. **Sign an interim deal** — work during strike at reduced rate; earns money, earns Notoriety with strikers
3. **Cross** — work full-value during strike; earns money + reputation damage that lasts

*"Crossing should feel like crossing."*

**Copy:**
```ts
strike_cross: "You worked. Some people won't forget which side you were on.",
```

**View model:**

```ts
interface StrikeVm {
  issue: string;             // what's being fought over (e.g., "backend residuals")
  expectedDuration: string;  // e.g., "8 weeks"
  choices: {
    id: string;
    label: string;           // "Hold the line" / "Sign an interim deal" / "Cross"
    consequenceProse: string;
    rolodexImpact: string;    // e.g., "lasting Notoriety"
  }[];
}
```

---

## 2.7 DIRECTING QUARTERS

**Parallel career, same calendar** (07 §5):

Acting and directing share the calendar but **not** the same quarter pool:
- `actor_quarters_remaining_this_year()`
- `quarters_remaining_this_year()` (directing budget)

**Hub shows both** when both careers are live, so the year reads as one calendar with two demands on it.

---

## 2.8 VIEW MODEL CONTRACT — YEAR FEATURE

### `year/hub`

```ts
interface ProjectInFlightVm {
  title: string;
  daysRemaining: number;
}

interface DirectingSlateSummaryVm {
  projectCount: number;
}

interface PendingFestivalVm {
  title: string;
  festival: string;
  resolvesWhen: string;     // prose: "end of year" / "next quarter"
}

interface PendingRenewalVm {
  title: string;
  studio: string;
  decisionWhen: string;
}

interface WorldStateVm {
  oneLine: string;          // e.g., "The horror market is red-hot this year."
}

interface YearHubVm {
  name: string;
  age: number;
  standingBand: string;     // e.g., "rising heat"
  originLine: string;       // persists to obituary
  quartersRemaining: number;
  quartersTotal: number;    // always 4 for acting
  directorQuartersRemaining?: number;  // if directing
  projectInFlight?: ProjectInFlightVm;
  directorSlate?: DirectingSlateSummaryVm;
  pendingFestival?: PendingFestivalVm;
  pendingRenewal?: PendingRenewalVm;
  worldState: WorldStateVm;
}

interface YearHubActions {
  goToBoard: () => void;
  goToDirecting: () => void;
  openTab: (tab: "rolodex" | "leverage" | "business" | "filmography" | "trades") => void;
}
```

### `pull/rolodex`

```ts
interface RolodexNpcSummaryVm {
  id: string;
  name: string;
  relationship: string;     // "close" / "good" / "neutral" / "strained" / "hostile"
  lastInteraction?: string; // prose: "checked in last quarter"
  canInteract: boolean;
}

interface RolodexVm {
  people: RolodexNpcSummaryVm[];
}

interface RolodexActions {
  openNpc: (npcId: string) => void;
}
```

### `pull/rolodex-npc`

```ts
interface InteractionOptionVm {
  id: string;
  label: string;           // "Check in" / "Show up" / "Vouch" / "Read agenda"
  quarterCost: number;
  description: string;    // what it costs + what it buys
}

interface DirectorDetailVm {
  vision: number;
  command: number;
  efficiency: number;
  trust: string;          // band
  sharedPL: string;       // prose: e.g., "One film together, turned profit."
}

interface RolodexNpcVm {
  id: string;
  name: string;
  relationship: string;
  interactions: InteractionOptionVm[];
  canRecommend: boolean;
  canBlacklist: boolean;
  isDirector: boolean;
  directorDetail?: DirectorDetailVm;
}

interface RolodexNpcActions {
  interact: (interactionId: string) => Promise<void>;
  recommend: () => Promise<void>;
  blacklist: () => Promise<void>;
}
```

### `pull/leverage`

```ts
interface LeverageVm {
  agentTier: string;           // e.g., "Tier 2"
  canAdvance: boolean;
  scarcityBand: string;        // "common" / "familiar" / "scarce" / "rare"
  applicationBand: string;     // "fresh" / "getting known" / "flooding the market" / "overexposed"
  options: {
    id: string;
    label: string;             // "Go quiet" / "Season of theatre" / "Work your agent"
    quarterCost: number;
    description: string;
  }[];
}

interface LeverageActions {
  chooseOption: (optionId: string) => Promise<void>;
}
```

### `pull/cut-floor`

```ts
interface MoneyVm {
  netWorth: number;
  incomeLastYear: number;
  lifestyleFloor: number;
  trend: "up" | "flat" | "down";
  affectionCostToCut: number;
  canCut: boolean;
  warning?: string;        // if floor is trending up unsustainably
}

interface CutFloorActions {
  cut: () => Promise<void>;
  back: () => void;
}
```

### `pull/business`

```ts
interface FranchiseStatusVm {
  title: string;
  installment: number;
  nextFilmPlanned: boolean;
  value: string;           // prose estimate
}

interface StudioRelationVm {
  studio: string;
  trust: string;           // band
}

interface DirectorRelationVm {
  director: string;
  trust: string;           // band
  sharedPL: string;
}

interface BusinessVm {
  franchises: FranchiseStatusVm[];
  studios: StudioRelationVm[];
  directors: DirectorRelationVm[];
  multPictureDeals: string[];
  merchandising: number;
  pendingFestivalSales: PendingFestivalVm[];
}

interface BusinessActions {
  // per franchise, studio, deal: interact, break, expand, etc.
}
```

### `year/reckoning`

```ts
interface StandingDeltaVm {
  heat: number;
  prestige: number;
  affection: number;
  notoriety: number;
}

interface YearReckoningVm {
  standingDelta: StandingDeltaVm;
  reasonLines: string[];     // e.g., "Heat cooled from a quiet year"
  worldEvents: string[];
  nextYearWaits: string[];
}

interface YearReckoningActions {
  continue: () => void;
}
```

### `year/strike`

```ts
interface StrikeChoiceVm {
  id: string;
  label: string;
  consequence: string;
  rolodexImpact: string;
}

interface StrikeVm {
  issue: string;
  expectedDuration: string;
  choices: StrikeChoiceVm[];
}

interface StrikeActions {
  choose: (choiceId: string) => Promise<void>;
}
```

---

## 2.9 BAND VALUES CONSUMED — YEAR FEATURE

### Relationship bands

```ts
relationship: {
  "close": "They've got your back.",
  "good": "You're in good terms.",
  "neutral": "No strong history either way.",
  "strained": "Things are awkward.",
  "hostile": "They don't want to hear from you.",
}
```

### Application fatigue band (also appears on board, 04)

```ts
fatigue: {
  "fresh": "Nobody's tired of you.",
  "getting known": "Your name's been coming up.",
  "flooding the market": "You're up for everything.",
  "overexposed": "Casting directors sigh when they see you.",
}
```

### Scarcity band (from going quiet)

```ts
scarcity: {
  "common": "People see you regularly.",
  "familiar": "You're out of sight but not forgotten.",
  "scarce": "You've been away awhile.",
  "rare": "Your return will get attention.",
}
```

---

---

# PART 3: PULL TABS (IN DETAIL)

## 3.1 PULL TAB: ROLODEX

**Primary screen:** `pull/rolodex` → select NPC → `pull/rolodex-npc`

**The relationship game, not a contact list** (07 §3.1):

`interact()` offers four real actions with different costs and effects. Each costs 1 quarter.

```ts
interaction: {
  "check_in": {
    label: "Check in",
    description: "See how they're doing. They'll remember."
  },
  "show_up": {
    label: "Show up",
    description: "Be there for them. Costs more, means more."
  },
  "vouch": {
    label: "Vouch",
    description: "Go to bat for them in the room."
  },
  "read_agenda": {
    label: "Read agenda",
    description: "Ask what they want. Might open doors."
  },
}
```

**Value must be legible:** favours earned, relationship movement, what a relationship buys.

**Recommend and blacklist** (07 §3.1):
- **Recommend** — feed the recast path when you decline a role
- **Blacklist** — permanent and there is no undo; framed with real weight

*"Blacklisting is permanent and there is no undo."*

**Director detail** (if NPC is a director):
- Trust band (same as studios)
- Vision / Command / Efficiency stats
- Shared P&L: how many films, profit/loss outcome

---

## 3.2 PULL TAB: LEVERAGE

**Primary screen:** `pull/leverage`

**The framing** (07 §3.2): *"A year without a film is not a wasted year."*

Three genuine strategic plays:

1. **Go quiet** (`disappear()`)
   - Spends whole year (4 quarters)
   - Banks Scarcity (returns as quality + fee bump on next board)
   - Heat cools
   - *"You go quiet for a year. People notice, eventually, when you come back."*

2. **A season of theatre** (`theatre_season()`)
   - 2 quarters
   - No money
   - Real Prestige + permanent Craft (lasting character improvement)
   - Heat cools
   - *"Classical training never goes out of style."*
   - Classic image-reset move

3. **Work your agent** (`try_advance_agent_tier()`)
   - Improves representation
   - Better representation improves every future application
   - *"Better rep. Better auditions. Better odds."*

**Application fatigue visibility** (07 §3.3):

`application_status()` returns a band: "fresh" / "getting known" / "flooding the market" / "overexposed"

Band appears:
- **On the board itself** (04) — visible when you're deciding what to audition for
- **In Leverage** — player can see trend and manage it

---

## 3.3 PULL TAB: BUSINESS

**Primary screen:** `pull/business`

**Contains:**
- Franchises (status per franchise, installment tracking, next film planned)
- Spin-offs available
- Multi-picture deals (active, break available)
- Merchandising (earnings, active products)
- Pending festival sales (what, resolves when)
- Studio relationships (trust band per studio)
- Director relationships (trust band, P&L history per director)
- Money trend and lifestyle floor

**No copy yet** for many sections. This is infrastructure.

---

## 3.4 PULL TAB: FILMOGRAPHY

**Primary screen:** `pull/filmography`

Read-only. Sortable by date, title, genre, type, role depth. Shows career arc visually.

---

## 3.5 PULL TAB: TRADES

**Primary screen:** `pull/trades`

Industry news, casting announcements, box office dispatches. Third person, slightly wrong about things.

**No copy written yet in 18.** This is a known gap; natural generation slot.

---

---

# PART 4: EXACT COPY

All player-facing strings, quoted verbatim from 18 and earlier docs.

## 4.1 THE SHOOT COPY

### Scene briefs (18 §2.1) — by (genre, scene position)

```ts
drama_turn:    "A kitchen, late. She's telling you she already knew.
                The script has you saying almost nothing."
horror_setup:  "The house, first walkthrough. Nothing has happened yet.
                Everything is about how long you stay in the doorway."
crime_turn:    "Across a table from someone who has already decided.
                You have two pages to change that."
comedy_res:    "The wedding, everyone watching. The joke has to land
                and then get out of the way."
action_turn:   "Halfway through the fight, and you've lost.
                The script says you keep going anyway."
period_setup:  "A drawing room, and everyone is being polite.
                The politeness is the violence."
```

### Director's notes (18 §2.2)

Standard (high Vision):
```ts
note_beneath: "He wants it small. Says the room is doing the work."
note_with:    "She wants it exactly as written. No notes, which is its own note."
note_beyond:  "He wants it big — says the scene needs to break open here."
note_against: "She wants you to fight it. Play the opposite and let the audience
               do the math."
```

Low Vision, divergent:
```ts
note_beyond_wrong: "He's very sure about this one. He wants it enormous."
```

### Instinct read (18 §2.3)

```ts
note_only:      null,  // render nothing
something_off:  "Something about that doesn't sit right, and you can't say what.",
full_read:      "He wants it loud. The scene wants stillness — you can feel
                 where it actually turns.",
```

### Plays & reads (18 §2.4) — example: drama turn, note = BEYOND

```ts
give_them_it: { 
  label: "Give him the explosion.",
  read: "It's what he asked for. It'll cut fine." 
},
hold_back: { 
  label: "Let it land. Say nothing.",
  read: "Not what he wants. It might be what the scene wants." 
},
against: { 
  label: "Laugh.",
  read: "Nobody asked for this. It's yours." 
},
split: { 
  label: "Break, but quietly.",
  read: "Half of both. Sometimes that's the coward's version." 
},
```

### Escalation line (18 §2.5)

```ts
const ESCALATION = [
  "The director nods.",                              // within budget, following
  "He watches you a little longer than he needs to.",
  "You're pulling against the scene now.",
  "This isn't the film he's making.",                // overspent
];
```

### Take copy (18 §2.6)

```ts
ask:               "That wasn't it. Ask for another?",
granted:           "He gives you one more.",
granted_grudging:  "He gives you one more, and the crew notices how long it took him.",
refused:           "\"We have it.\" You know he doesn't.",
refused_lead:      "\"We're behind.\" It's true, and it isn't the reason.",
last:              "Last one. He says it kindly, which is worse.",
```

### Scene outcomes (18 §2.7)

```ts
matched_right:  "It plays. Clean, correct, and no one will remember it was you.",
matched_wrong:  "You did what he asked. Watching it back, you can see the scene
                 wanting something else.",
diverged_right: "He doesn't say anything. He also doesn't move on.",
diverged_wrong: "It doesn't fit. It'll be in the film anyway.",
transcendent:   "Something happens in the third take that nobody planned.
                 The room stays quiet after he calls it.",
```

---

## 4.2 AUDITION & NEGOTIATION COPY

### Audition outcomes (18 §3)

```ts
offer:         "You've got it. {studio} wanted someone they could point at,
                and right now that's you.",
callback:      "They want to see you again. That's not nothing — most people
                don't get the second room.",
remembered:    "{studio} went another way. {director} asked who you were, though,
                which is how these things start.",
cold_name:     "They wanted a name. You aren't one yet.",
cold_lane:     "They couldn't see past what you usually do.",
cold_flooded:  "You've been up for everything this year, and it shows.",
cold_close:    "It came down to two. It wasn't you.",
```

### Negotiation stances (18 §4.1)

```ts
accept: { 
  label: "Take it.",
  read: "No risk. They'll remember you were easy about it." 
},
counter: { 
  label: "Ask for more.",
  read: "There's no version of this where asking costs you." 
},
push: { 
  label: "Push hard.",
  read: "Real money, if your leverage backs it. They can walk if it doesn't." 
},
```

### Leverage bands (18 §4.2)

```ts
lev_high: "You're a name they want.",
lev_mid:  "You're one of several people who could do this.",
lev_low:  "You need this more than they do.",
```

### Negotiation outcomes (18 §4.3)

```ts
accepted:  "Done. Nobody had to think about it.",
countered: "{studio} meets you partway. New number: {fee}.",
pushed:    "{studio} pays up. Somebody upstairs sighed.",
withdrawn: "They pull the offer rather than pay it.",
```

### Deal issues (18 §4.4)

```ts
approvals: { 
  label: "Script and co-star approval",
  read: "Comes out of the fee. Buys you a say in what you're actually in." 
},
net_points: { 
  label: "Net points",
  read: "Nothing until they've made their money back. Then a real share." 
},
first_gross: { 
  label: "First-dollar gross",
  read: "Paid from the first ticket, profit or not. They hate giving this." 
},
merch: { 
  label: "Merchandising",
  read: "A royalty that outlives the film." 
},
locked: "{issue} — you'd need to be a bigger name than this.",
```

---

## 4.3 DIRECTING COPY

### Final cut (18 §5.1)

```ts
have_prestige:  "You have final cut. They know better than to ask.",
have_streak:    "Three profitable films buys the scissors. For now.",
offer_fee_cut:  "You can have final cut if you take less money. One time, this film.",
no_cut:         "The studio holds final cut. Standard, and it will matter later.",
warning:        "Either way — run long and they take it back.",
lost_to_overage: "You went over. The cut went with it.",
contested:      "You don't have it on paper. You fight for it anyway, and you get
                 about half of what you wanted.",
```

### Score (18 §5.2)

```ts
prompt:      "Somebody has to write the music.",
indie:       "Nobody's heard of them. They'll be free and they might be great.",
legacy:      "They scored the films you grew up on. The fee reflects that.",
fit_good:    "It's the right instinct for this picture.",
fit_bad:     "It's an interesting choice. Interesting is doing a lot of work there.",
needle_drop: "You have budget for a song people already know.",
```

### Slate (18 §5.3)

```ts
momentum_dead:   "This one's gone. It just hasn't been buried.",
momentum_fading: "It's slipping. Another quarter of nothing and it's over.",
momentum_heat:   "People are returning calls.",
attach_ageing:   "{name} has been attached {n} quarters. They will not wait forever.",
self_finance:    "Every dollar is yours. So is every dollar you lose.",
```

---

## 4.4 YEAR & LEVERAGE COPY

### Disappear/Theatre (07 §3.2)

```ts
"You go quiet for a year. People notice, eventually, when you come back."
"Classical training never goes out of style."
```

### Application fatigue (18 §6, reusable vocabularies)

```ts
fatigue: {
  "fresh":               "Nobody's tired of you.",
  "getting known":       "Your name's been coming up.",
  "flooding the market": "You're up for everything.",
  "overexposed":         "Casting directors sigh when they see you.",
}
```

### Trust band (18 §6, reusable)

```ts
trust: {
  "they trust you":                  "They've been happy.",
  "good standing":                   "You're in good standing.",
  "neutral":                         "No history either way.",
  "wary of you":                     "They're careful with you now.",
  "burned before, and they remember": "You cost them money once.",
}
```

### Failure lines (18 §6)

```ts
no_offers:   "Nothing came through this year. It happens to everyone once.",
went_broke:  "The money's gone. The lifestyle isn't, yet.",
strike_cross: "You worked. Some people won't forget which side you were on.",
recast:      "They found someone else. The films keep coming out.",
```

---

## 4.5 COPY GAPS (FLAGS)

From 18 §7:

- **Directing dev-action results** — 10 actions × modifiers. Needed for slice 6. (NOT WRITTEN)
- **Trades digest** — third person, and the natural first slot for generation. (NOT WRITTEN)
- **The obituary** — the highest-stakes prose in the game. Deliberately last. (NOT WRITTEN)
- **The full scene-brief matrix** — 13 genres × 3 positions × note variants. What's above is fallback for common genres; full matrix is generation slot. (NOT WRITTEN, only examples provided)
- **Prep options descriptions** — the permanent stat deltas. (NOT WRITTEN)

---

---

# PART 5: SUMMARY TABLES

## 5.1 PROJECT SCREENS AT A GLANCE

| Screen | Method(s) | Primary Action | Conditional? | Risk |
|--------|-----------|-----------------|---|---|
| `project/prep` | `prep_options()` | Choose prep | No | Low |
| `project/script-notes` | `script_note_options()` | Choose note | YES | Low |
| `project/director` | `available_directors()` | Request (2 fav) | YES | Low |
| `project/scene` **‡†** | `scene_brief()` | Pick play or work dials | No (×3–6) | **HIGHEST** |
| `project/scene-dials` **‡** | (same) | Set 4 dials | YES | Medium |
| `project/take` **‡†** | `take_available()` | Ask for retake | YES | Medium |
| `project/scene-result` | (from above) | Continue | No | Low |
| `project/costar` **‡†** | `scene_orientation_options()` | Generous/Straight/Upstage | YES | Low |
| `project/marketing` | — | Request push | YES | Low |
| `project/rating` **‡** | `rating_preview()` | Lobby or let go | YES | Low |
| `project/release` | `release_options()` | Pick strategy | No | Low |
| `project/streaming-bids` | `streaming_bid_options()` | Pick buyer | YES | Low |
| `project/festival-bids` | `festival_bid_options()` | Pick buyer | YES | Low |
| `project/aftermath-film` | `choose_release()` | Continue | No | Low |
| `project/aftermath-series` | `choose_release()` | Continue | No | Low |
| `project/landmark` **‡** | landmark outcome | Continue | YES | Low |
| `project/awards-offer` | `awards_campaign_available()` | Campaign or skip | YES | Low |
| `project/awards-campaign` | `available_award_categories()` | Pick category & spend | Part of offer | Low |
| `project/awards-result` | result | Continue | Part of offer | Low |

**‡** = engine change required · **†** = new Session method required · **HIGHEST** = `project/scene` carries all the weight of the shoot redesign.

## 5.2 YEAR SCREENS AT A GLANCE

| Screen | Method(s) | Primary Action | Slice |
|--------|-----------|-----------------|---|
| `year/hub` | cache + `franchise_status()` | Go board / directing / pull tabs | 0, 5 |
| `year/reckoning` | `end_year()` | Continue | 5 |
| `year/strike` | `strike_status()` / `strike_choice_options()` | Pick posture | 5 |
| `year/festival-opens` | `end_year()` item | Continue | 5 |

## 5.3 PULL TAB SCREENS AT A GLANCE

| Screen | Method(s) | Primary Action | Slice |
|--------|-----------|-----------------|---|
| `pull/rolodex` | `rolodex_summary()` | Open NPC | 5 |
| `pull/rolodex-npc` | NPC + `director_info()` | Interact / recommend / blacklist | 5 |
| `pull/leverage` | `leverage_status()` / `application_status()` | Advance agent / disappear / theatre | 5 |
| `pull/business` | franchises, deals, merch, relations | Inspect / interact | 5 |
| `pull/cut-floor` | `money_status()` / `cut_lifestyle_floor()` | Cut floor | 5 |
| `pull/filmography` | `filmography_status()` | Read-only | 5 |
| `pull/trades` | `trades()` | Read-only | 5 |

---

## 5.4 HIGHEST-RISK SCREENS (FROM 17 §3)

Build throwaway versions against fixture data **before** the slice, not during.

1. **`project/scene`** — the whole shoot rests on it, and the copy doesn't exist yet. **Carries the entire design intent.**
2. **`negotiation/terms`** — the live fee panel is the mechanic (05); if it doesn't read clearly the redesign fails.
3. **`directing/slate`** — triage legibility *is* the directing game.
4. **`casting/read`** — if the bands don't produce an actionable opinion, Beat 2 is decoration.

---

## 5.5 SLICING STRATEGY (FROM 17 §3–4)

| Slice | Screens | Focus | New Methods | Engine Changes |
|-------|---------|-------|---|---|
| 0 | 3 | Shell, chrome, error handling | — | — |
| 1 | 9 | Origin + casting board | — | — |
| 2 | 6 | Audition read + room | 2 | — |
| 3 | 6 | Negotiation | 2 | Holdout |
| 4 | 20 | **Project** (the shoot) | — | 15's E4–E6 |
| 5 | 11 | **Year + pull** | — | — |
| 6 | 24 | Directing | 7 | — |
| 7 | 2 | Legacy | — | — |

**Slices 4 and 6 are each roughly a third of the work.** Neither should be attempted before its engine changes land (14 Part D sequencing).

---

**END OF SPEC**

---

# APPENDIX: COPY VOICE RULES (FROM 18 §1)

For any custom copy not covered above:

1. **Second person, present tense.** (Trades are third person and slightly wrong.)
2. **Two beats and a turn.** Fact, then undercut or complicate. *"The rent's solved. The room can tell."*
3. **Concrete over abstract.** Room, number, person. Never "your reputation improves."
4. **No adjectives doing the work.** If a line needs "devastating" it isn't devastating.
5. **Never editorialize the outcome.** Report it. Player decides if good.
6. **Industry register.** Scale, quote, billing, the room, the board. No "quest" or "unlock."
7. **Seven words for anything under time pressure** (01).
8. **Never name a stat.** *"Your Prestige rose"* is debug. *"People who don't watch your films know your name now."*

**Exception:** Mechanical gates and unlock conditions are plain and boring on purpose: *"First-dollar gross — you'd need to be a bigger name than this."* Clarity beats voice when player is deciding.

**The Standing Rule:** Every generated line has an authored fallback, and the authored one ships first. Generation raises the ceiling. It is never the floor.
