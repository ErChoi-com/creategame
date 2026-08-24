# IMPLEMENTATION SPECIFICATION: ORIGIN, CASTING, NEGOTIATION

Build spec for TypeScript/Preact developer using feature folders with `viewmodel.ts` + `screens/*.tsx` + `copy` module.

---

# ORIGIN — Feature Slice 1

## 1.1 Screen List

| Screen ID | Session Methods | Actions | Renders |
|-----------|-----------------|---------|---------|
| `origin/where` | `background_options()` | Pick one of 4 backgrounds | Background vignette cards + read band for each |
| `origin/sacrifice` | None (client content) | Pick one of 4 sacrifices | Sacrifice option cards, each with trade description |
| `origin/ambition` | `ambition_options()` | Pick one ambition | Ambition option cards (unchanged from existing) |
| `origin/attributes` | None | Distribute small pool (10–15 pts) across 4 core attrs; live summary line | 4 statements with +/- buttons; live persona sentence |
| `origin/confirm` | None | Call `start()` with gathered data | Prose summary of the character created |

## 1.2 The Mechanic

**Four questions, ~90 seconds, one engine call.**

1. **Where did you learn?** (background selection)
   - Selects background via vignette + concrete fact
   - Displays starting shape as band ("strong craft, little presence")
   - Age 22 for Conservatory, 33 for Regional Stage (bold statement)

2. **What did you give up to be here?** (sacrifice question)
   - **New content.** Reallocates small attribute budget away/toward.
   - Four options:
     - **Stability**: Resilience up, money down → starting_money reduced
     - **People**: Craft up, smaller Rolodex → starting_relationships reduced
     - **Time**: Craft/Instinct up, start older → starting_age +1 or +2
     - **Nothing yet**: No change now; game charges you later via life/money pressure
   - Each is mutually attractive; "Nothing yet" is viable and genuinely worse.

3. **What do you actually want?** (ambition selection)
   - Selects ambition from `ambition_options()`
   - Reframed as first-person statement, explicitly revisable
   - "Ambition shapes how the game reads your career, not what you're allowed to do"

4. **What are you best at, really?** (attribute authoring)
   - Distribute small pool (10–15 points) across 4 core attrs **on top of** background baseline
   - Physicality & Look are not assignable (dealt, model what they represent)
   - Presented as four statements, each you can agree with strongly or a little:
     - "I can do it the same way twice." → Craft
     - "I know what a scene needs before anyone explains it." → Instinct
     - "People look at me when I walk in." → Presence
     - "I don't break." → Resilience
   - Live summary sentence updates as you distribute

**Confirmation beat:**
   - One screen: "the person you made" as prose
   - States age, background, what was given up, and Standing observation
   - One "Begin" button calls `start(background, ambition, actor_attrs)`
   - Deliberately understated line the game echoes at obituary

**Engine impact:** None. Composes existing methods only.

## 1.3 Exact Copy

### Background Vignettes (Question 1)

From 18 §4 (implied from 03's description):

**Conservatory**
> "Three years of technique. No credits, no money, and you are twenty-two."

**Discovered**
> "Someone saw you in a coffee shop. You have a manager and no idea what you're doing."

**Regional stage**
> "Eleven years of real parts nobody in this city saw. **You are thirty-three.**"

**Family money**
> "Rent has never once been the problem. Everyone in the room knows it."

### Sacrifice Options (Question 2)

Not explicitly written in 18; from 03 §2's descriptions:

**Stability**
> "You left something safe." (Resilience up, money down)

**People**
> "You moved away from everyone." (Craft up, smaller Rolodex)

**Time**
> "You spent years on it." (Craft/Instinct up, start older)

**Nothing yet**
> "You haven't paid for it yet." (No change now; flagged)

### Question 3 (Ambition)

Uses existing `ambition_options()` text. Reframed as:
> "What do you actually want?" (instead of category listing)
> "This shapes how the game reads your career, not what you're allowed to do."

### Question 4 (Attributes) — Statements

From 03 §4:

> "I can do it the same way twice." → Craft
> "I know what a scene needs before anyone explains it." → Instinct
> "People look at me when I walk in." → Presence
> "I don't break." → Resilience

**Live summary line** (read shown during distribution):
From 03 §4, "a live one-sentence summary of the person being assembled":
> "a technician who nobody notices yet"
> "a natural with no stamina"

(Exact sentence generation logic not specified; fallback required.)

### Confirmation Screen Prose

From 03 §5 example:

> **Twenty-two. Conservatory-trained, and it shows — you can hit the same mark twice, every time.
> You gave up a steady job to be here, and you have no cushion at all if this takes a while. Nobody
> in this town knows your face.**

(Template: age, background name, craft signal, sacrifice consequence, initial standing observation.)

### Deliberately Understated Line (echoed at obituary)

From 03 §5:
> One line, intentionally brief, stored and re-surfaced at the obituary.
> (Exact examples not given; author intends something like "You came here with nothing.")

## 1.4 View Model Fields

```typescript
interface OriginWhereVm {
  options: {
    key: string;           // "conservatory" | "discovered" | "regional_stage" | "family_money"
    title: string;         // The background name
    vignette: string;      // The second-person story
    fact: string;          // The concrete ending (with bold age marker where applies)
    readBand: string;      // Band label: "strong craft, little presence" etc.
  }[];
}

interface OriginSacrificeVm {
  options: {
    key: string;           // "stability" | "people" | "time" | "nothing_yet"
    title: string;         // The sacrifice title
    description: string;   // The trade description
    consequences: {
      up?: string[];       // Attributes or resources increasing
      down?: string[];     // Attributes or resources decreasing
    };
  }[];
}

interface OriginAmbitionVm {
  options: {
    key: string;
    title: string;
    description: string;   // From ambition_options()
  }[];
}

interface OriginAttributesVm {
  poolRemaining: number;   // Points left to distribute
  poolMax: number;         // 10–15 (exact value TBD by engine)
  coreAttributes: {
    craft: number;
    instinct: number;
    presence: number;
    resilience: number;
  };
  statements: {
    attr: "craft" | "instinct" | "presence" | "resilience";
    text: string;          // The statement
    current: number;       // Current allocation
  }[];
  summaryLine: string;     // Live persona sentence ("a technician who...")
}

interface OriginConfirmVm {
  summary: string;         // The full prose paragraph
  backgroundName: string;
  sacrificeName: string;
  ambitionName: string;
  age: number;
  standingLine: string;    // "Nobody in this town knows your face."
}
```

## 1.5 Band Values

**Read bands for backgrounds (Question 1):**

- "strong craft, little presence" (Conservatory)
- "presence first, technique later" (Discovered)
- "real stage experience, low profile" (Regional stage)
- "money and connections" (Family money)

(Exact band labels not specified in 03; these are inferred from "shown as a band, not numbers".)

## 1.6 New Session Methods

**None.** Composes existing methods only:
- `background_options()` — existing
- `ambition_options()` — existing
- `start(background_key: str, ambition_key: str, actor_attrs: dict[str, int])` — existing, third parameter finally used

---

# CASTING — Feature Slices 1–2

## 2.1 Screen List

| Screen ID | Session Methods | Actions | Renders |
|-----------|-----------------|---------|---------|
| `casting/board` | `offer_board()`, `application_status()` | Scout (→ listing) · audition · keep looking (costs fatigue) · pass · accept (→ negotiation) | Listing cards: fee, quarters, studio, genre, billing, franchise; fatigue band on "Keep looking" button |
| `casting/listing` | listing (from board), `director_info` (where relevant) | Go to the read | Expanded listing view with read band preview |
| `casting/read` **† NEW** | `audition_read(index)` | Choose an approach (read straight / screen test / agent call) | Six band signals (Fit, Bar, Studio Standing, Your Name, Saturation, The Room) + recommendation |
| `casting/room` | `audition_approach_options()` | `audition(index, approach)` | Three approach buttons (read straight / screen test / agent call) with honesty-labeled copy |
| `casting/outcome-offer` | listing | Accept or hold | Offer congratulations + attribution (why you got it) |
| `casting/outcome-callback` **† NEW** | `callback_available(index)` | Spend a quarter for second attempt, or let it go | Callback offer with quarter cost stated |
| `casting/outcome-remembered` | read | Continue | Relationship read or "they'll think of you next time" |
| `casting/outcome-cold` | read | Continue | Honest reason drawn from read's weakest signal |
| `casting/declined` | `decline_board()` | Continue | — |

## 2.2 The Mechanic

**Three-beat audition structure replacing one-click model.**

**The Board (Beat 1 — Browse)**
- Listing card displays:
  - **Known (stated flat):** genre + secondary genre (hybrid), billing, studio, quoted fee (labeled "they're saying $X.XM"), quarters required, whether it's franchise, project type (film/series), animation flag
  - **Read (attributed):** buzz band, demand band, source-material popularity, typecasting note, in-lane or breaking type, attached director if known
  - **Unknown (named):** who else is up for it, what the room actually wants (bought by scouting)
- **Keep looking button** costs nothing but is rate-limited by fatigue thereafter (first look each year free)
- Fatigue band shown on button: "fresh" → "getting known" → "flooding the market" → "overexposed"
- Locked listings shown with gate named

**The Read (Beat 2 — Scout, NEW façade method)**

`audition_read(index)` returns **bands** (never numbers) across six factors:

| Signal | Source | Renders as |
|--------|--------|-----------|
| **Fit** | persona vs. role (`in_lane`, `is_breaking_type`) | "This is exactly what you're known for." / "Nobody thinks of you for this." |
| **The bar** | role difficulty band | "An ordinary read." / "Half the town wants this." |
| **Your standing here** | `utility_bonus_from_trust` + studio relation | "You've made this studio money." / "You burned them once." |
| **Your name** | how much Standing carries bid (KEY SIGNAL) | "Your name is doing most of the work here." / "Your name isn't the argument." |
| **Saturation** | `application_status` fatigue band | "You've been everywhere this year." |
| **The room** | director/casting relationship where known | "You know the director. That's worth something." |

**Cost:** Free for first look each year; thereafter rate-limited by fatigue, not gold. Reading for a part means putting your name in.

**What stays unknown:** Actual odds, whether anyone else offered already (named on screen).

**The Room (Beat 3 — Commit)**

Three approaches, now legible because Beat 2 told player which applies:

| Approach | Engine Reality | Now Framed as | Recommendation |
|----------|-----------------|--------------|-----------------|
| **Read it straight** | Full Utility vs. Difficulty | "Walk in as yourself — everything you've built comes with you." | — |
| **Screen test** | `bypass_standing=True` (Standing zeroed, Fit/attrs/relationships carry it) | "No name attached. Just the work." | **Shown as recommended when Read says your name isn't the argument.** |
| **Have your agent call** | Extra `agent_application_boost` boost, costs extra application against fatigue | "Let them make the call — it costs you an ask." | — |

Recommendation is suggestion with reason attached, never auto-pick. Converts Read into actionable advice.

**The Outcome (Four Results, not Two)**

`audition()` returns bool; client composes four outcomes from bool + state already has:

| Outcome | Condition | What Player Gets |
|---------|-----------|-----------------|
| **Offer** | landed | The part + attribution (strongest positive signal from Read, restated) |
| **Callback** | didn't land, Read was strong, first attempt | Second shot at real cost (quarter spent, one callback per listing ever) |
| **Passed — but remembered** | didn't land, relationship/performance near | No part; relationship read or "they'll think of you next" |
| **Cold pass** | didn't land, nothing present | No part; honest reason from Read's weakest signal |

**Callback rule:**
- One additional attempt, same listing, costs a quarter
- Only offered when Read supports it (not on cold pass)
- One per listing, ever
- Guardrailed at Session level (`callback_available(index)` + permitted second attempt)

## 2.3 Exact Copy

### The Read — Band Descriptions

From 18 §3, Casting read signals are banded. Exact copy:

**(Fit)**
- Strong: "This is exactly what you're known for."
- Weak: "Nobody thinks of you for this."

**(The bar — demand band)**
- High: "Half the town wants this."
- Low: "An ordinary read."

**(Your standing here — studio trust band)**
- High: "You've made this studio money."
- Low: "You burned them once."

**(Your name — standing signal)**
- Strong: "Your name is doing most of the work here."
- Weak: "Your name isn't the argument."

**(Saturation — fatigue band)**
- High: "You've been everywhere this year."
- Low: (implicit, no negative signal)

**(The room — relationship)**
- Present: "You know the director. That's worth something."

### The Room — Three Stances

From 18 §4.1, the "most important honesty fix":

**Accept**
```
label: "Take it."
read:  "No risk. They'll remember you were easy about it."
```

**Counter** (floored at 1.0, risk-free)
```
label: "Ask for more."
read:  "There's no version of this where asking costs you."
```

**Push** (real multiplier, real withdrawal risk)
```
label: "Push hard."
read:  "Real money, if your leverage backs it. They can walk if it doesn't."
```

### Audition Outcomes

From 18 §3:

**Offer**
```
"{studio} wanted someone they could point at, and right now that's you."
```

**Callback**
```
"They want to see you again. That's not nothing — most people don't get the second room."
```

**Remembered**
```
"{studio} went another way. {director} asked who you were, though, which is how these things start."
```

**Cold Pass** — four variants drawn from Read's weakest signal:

```
cold_name:    "They wanted a name. You aren't one yet."
cold_lane:    "They couldn't see past what you usually do."
cold_flooded: "You've been up for everything this year, and it shows."
cold_close:   "It came down to two. It wasn't you."
```

### The Board — "Keep Looking" Button

From 04 §1 (Beat 1):
```
"Keep looking — you're starting to flood the market."
```
(Text changes based on fatigue band.)

### Listing Card Copy

From 04 §1:
- Fee labeled as quote not price: **"they're saying $4.2M"**
- `quarters_required` gets equal billing with fee

## 2.4 View Model Fields

```typescript
interface CastingBoardVm {
  listings: Listing[];                    // ≤ OFFER_BOARD_HARD_CAP
  applicationStatus: {
    fatigue_band: string;                 // "fresh" | "getting known" | "flooding the market" | "overexposed"
    attempts_this_year: number;
    applications_remaining: number;
  };
  callbacksUsed: Set<number>;             // indices of listings already called back
}

interface Listing {
  index: number;
  genre: string;
  secondaryGenre?: string;
  billing: string;
  studio: string;
  quoted_fee_millions: number;
  quarters_required: number;
  is_franchise: boolean;
  franchise_name?: string;
  project_type: "film" | "series";
  is_animation: boolean;
  buzz_band: string;
  demand_band: string;
  source_material_popularity: string;
  typecasting_note: string;
  is_in_lane: boolean;
  attached_director?: string;
  is_locked: boolean;
  gate_name?: string;
}

interface CastingReadVm {
  listing: Listing;
  read: {
    fit_band: string;                     // "exact" | "breaktype" | "wrong"
    bar_band: string;                     // "ordinary" | "popular" | "huge"
    studio_standing_band: string;         // "good" | "neutral" | "wary" | "burned"
    your_name_band: string;               // "strong" | "weak" (KEY SIGNAL)
    saturation_band: string;              // "fresh" | "known" | "flooded"
    room_relationship?: string;           // director name if known
  };
  recommendation?: {
    approach: "read_straight" | "screen_test" | "agent_call";
    reason: string;                       // e.g. "Your name isn't the argument."
  };
}

interface CastingRoomVm {
  listing: Listing;
  read: CastingReadVm["read"];
  approaches: {
    key: "read_straight" | "screen_test" | "agent_call";
    label: string;
    description: string;
    isRecommended: boolean;
  }[];
}

interface CastingOutcomeOfferVm {
  listing: Listing;
  attribution: string;                   // from read's strongest signal
}

interface CastingOutcomeCallbackVm {
  listing: Listing;
  quarterCost: number;                   // 1
}

interface CastingOutcomeRememberedVm {
  listing: Listing;
  reason: string;                        // relationship read
}

interface CastingOutcomeColdVm {
  listing: Listing;
  reason: string;                        // drawn from read's weakest signal
}
```

## 2.5 Band Values

**Fatigue band** (application_status):
```
"fresh":               "Nobody's tired of you."
"getting known":       "Your name's been coming up."
"flooding the market": "You're up for everything."
"overexposed":         "Casting directors sigh when they see you."
```

**Fit band** (persona vs. role):
```
"exact":    "This is exactly what you're known for."
"breaktype": "Nobody thinks of you for this."
"wrong":    (unlisted; fallback needed)
```

**Bar band** (demand):
```
"ordinary": "An ordinary read."
"popular":  "Half the town wants this."
"huge":     (unlisted; fallback needed)
```

**Studio standing band** (trust):
```
"good":     "You've made this studio money."
"neutral":  "No history either way." (from 18 §6)
"wary":     "They're careful with you now." (from 18 §6)
"burned":   "You burned them once." / "burned before, and they remember" (from 18 §6)
```

**Your name band**:
```
"strong": "Your name is doing most of the work here."
"weak":   "Your name isn't the argument."
```

**Saturation band** (fatigue, as applied to read):
```
"fresh":           "Nobody's tired of you."
"getting known":   "Your name's been coming up."
"flooding":        "You've been everywhere this year."
"overexposed":     "Casting directors sigh when they see you."
```

**The room** (relationship where present):
```
"known":  "You know the director. That's worth something."
```

## 2.6 New Session Methods

### `audition_read(index: int) -> AuditionRead`

Returns bands (never numbers) across six factors already computed by engine.

**Fields:**
```typescript
interface AuditionRead {
  fit_band: string;                   // "exact" | "breaktype" | ...
  bar_band: string;                   // "ordinary" | "popular" | ...
  studio_standing_band: string;       // "good" | "neutral" | "wary" | "burned"
  your_name_band: string;             // "strong" | "weak" (KEY SIGNAL)
  saturation_band: string;            // "fresh" | "getting_known" | "flooding" | "overexposed"
  room_relationship?: string;         // director name if known, else null
  recommendation?: {
    approach: string;                 // "read_straight" | "screen_test" | "agent_call"
    reason: string;                   // human-readable reason (e.g., "Your name isn't the argument.")
  };
}
```

**Source logic:**
- Fit: from `persona` (in_lane, is_breaking_type) + role attributes
- Bar: from role difficulty band
- Studio standing: from `utility_bonus_from_trust` + studio relation / trust band
- Your name: computed from `offer_probability` standing weight
- Saturation: from `application_status` fatigue band
- Room: from director/casting relationship where known
- Recommendation: automatically filled when your_name_band is "weak" → recommend screen_test

### `callback_available(index: int) -> bool`

Returns whether a callback is available for this listing (one per listing, ever; only when Read was strong).

**Logic:**
- True if: not yet attempted on this listing + attempted once already + read supported callback (not cold pass)
- False otherwise

### `audition_approach_options()` (existing, re-presented)

Returns the three approaches for the current listing. Screen wraps in UI.

```typescript
interface AuditionApproach {
  key: string;         // "read_straight" | "screen_test" | "agent_call"
  label: string;       // "Take it as yourself" etc.
  is_available: bool;  // agent_call gated on leverage?
}
```

---

# NEGOTIATION — Feature Slice 3

## 3.1 Screen List

| Screen ID | Session Methods | Actions | Renders |
|-----------|-----------------|---------|---------|
| `negotiation/money` **† NEW** | `negotiation_context(index)`, `negotiation_stance_options()` | Choose stance (accept / counter / push); `negotiate_fee(index, stance)` | Quoted fee, leverage band, trust band, studio name/tagline, three stance buttons with honesty copy |
| `negotiation/money-outcome` | fee result | Accept, or walk | Outcome prose (accepted / countered / pushed / withdrawn) |
| `negotiation/terms` **† NEW** | `deal_issue_options()`, live `fee_after_approvals` | Toggle each issue; see live fee update | Four-issue table, each with gate + cost; live fee panel at top |
| `negotiation/multi-picture` | `multi_picture_deal_terms()` | Sign or decline | Security vs. freedom trade (existing screen, reframed) |
| `negotiation/holdout` **‡** | `holdout_posture_options()` | Choose posture; `request_holdout(posture)` | Leverage band, studio name, three postures, Notoriety cost |
| `negotiation/holdout-outcome` **‡** | result (paid / **countered** / recast) | Continue | Outcome prose |

## 3.2 The Mechanic

**Two-beat structure, spanning accept boundary.**

```
THE MONEY  →  (you're in)  →  THE TERMS
(pre-accept)                  (post-accept)
```

**Persistent element:** Deal summary table, live-updating, always showing what you walk away with.

### Beat 1 — The Money (Fee Negotiation)

**What's shown:**
- **The quote** (labeled as studio's opening): "they're saying $4.2M"
- **Your leverage, banded** (from `negotiation_context`): rendered as "You're a name they want" / "You're one of several options" / "You need this more than they do."
- **Studio info** (from `negotiation_context`): name, tagline, trust band ("they trust you" / "burned before, and they remember")
- **History** (implicit, threaded through trust band)

**Three stances, honestly labeled:**

| Stance | Engine Truth | Honest Label |
|--------|--------------|-------------|
| Accept | No risk. Small trust gain. | "Take it. They'll remember you were easy about it." |
| Counter | **Floored at 1.0 — literally cannot be worse than accepting.** No withdrawal risk. | "Ask for more. There's no version of this where it costs you." |
| Push | Real multiplier, **real chance they walk.** | "Push hard. If your leverage doesn't back it, they pull the offer." |

**Information asymmetry:**
- You know: trust band, leverage band, prior history (projects_together, net P&L)
- You don't know: their actual walk-away point (the roll), named as such

### Beat 2 — The Terms (Deal Structure)

**Core interaction:** Running fee figure + four toggleable issues. Each issue taken **visibly moves the fee** because `fee_after_approvals` already does exactly that.

```
Fee on the table              $4.20M
Script & co-star approval     −$0.63M
─────────────────────────────────────
You walk with                 $3.57M
Plus: net points, 2.4% of profit after break-even
```

**Four issues, with gates + costs:**

| Issue | Gate | Trade | Shown If Locked |
|-------|------|-------|-----------------|
| **Script & co-star approval** | Standing (`approvals_available`) | Real fee reduction. Unlocks script notes (06). | "Script and co-star approval — you'd need to be a bigger name than this." |
| **Box-office bonus — net points** | Standing | Nothing until recoups; then real share. Share scales with leverage. | "Net points — you'd need to be a bigger name than this." |
| **Box-office bonus — first-dollar gross** | Much higher Standing | Paid from dollar one. The rarer ask. | "First-dollar gross — you'd need to be a bigger name than this." |
| **Merchandising** | Animated franchise role + Standing | A royalty stream that outlives the film. | "Merchandising — you'd need to be a bigger name than this." |

**Why Desirability passes:**
- Approvals cost real money → answer is no longer "take everything you're allowed"
- Player chasing prestige: takes approvals, eats fee cut (script notes improve film)
- Player needing cash: refuses approvals, keeps money
- Player with strong film, weak Standing: takes net points as bet on themselves
- Player betting on flop: takes guaranteed money

Four genuinely different right answers, all from existing engine mechanics.

### Related Negotiations (Companion Pattern)

**The holdout** (`request_holdout`)
- Highest-stakes negotiation: refusing to return to franchise until they pay
- Same structure: leverage band shown, posture chosen, Notoriety consequence surfaced
- "You are betting your Indispensability against the studio's willingness to recast you."

**The multi-picture deal**
- Security vs. freedom trade
- Guaranteed floor for N films, in exchange for slots spoken for + fee locked
- Break cost (Notoriety) stated *before* signing

**The director's fee** (`negotiate_director_fee`)
- Shares `negotiate_fee_outcome` with actor side
- Adopts same three-stance copy + leverage band
- Director who learned to negotiate as actor already knows as director
- `push_director_deal_for_backend` renders with same live-updating panel

## 3.3 Exact Copy

### The Money — Leverage Bands

From 18 §4.2:

```
lev_high: "You're a name they want."
lev_mid:  "You're one of several people who could do this."
lev_low:  "You need this more than they do."
```

### The Money — Stances

From 18 §4.1 (most important honesty fix):

**Accept**
```
label: "Take it."
read:  "No risk. They'll remember you were easy about it."
```

**Counter** (risk-free, floored at 1.0)
```
label: "Ask for more."
read:  "There's no version of this where asking costs you."
```

**Push** (real risk)
```
label: "Push hard."
read:  "Real money, if your leverage backs it. They can walk if it doesn't."
```

### The Money — Outcomes

From 18 §4.3:

```
accepted:  "Done. Nobody had to think about it."
countered: "{studio} meets you partway. New number: {fee}."
pushed:    "{studio} pays up. Somebody upstairs sighed."
withdrawn: "They pull the offer rather than pay it."
```

### The Terms — Issue Labels & Copy

From 18 §4.4 (every issue names what it costs):

**Script and co-star approval**
```
label: "Script and co-star approval"
read:  "Comes out of the fee. Buys you a say in what you're actually in."
locked: "Script and co-star approval — you'd need to be a bigger name than this."
```

**Net points**
```
label: "Net points"
read:  "Nothing until they've made their money back. Then a real share."
locked: "Net points — you'd need to be a bigger name than this."
```

**First-dollar gross**
```
label: "First-dollar gross"
read:  "Paid from the first ticket, profit or not. They hate giving this."
locked: "First-dollar gross — you'd need to be a bigger name than this."
```

**Merchandising**
```
label: "Merchandising"
read:  "A royalty that outlives the film."
locked: "Merchandising — you'd need to be a bigger name than this."
```

### Trust Band (Studio Relations)

From 18 §6:

```
trust_high:   "They trust you" / "They've been happy."
trust_good:   "Good standing" / "You're in good standing."
trust_neutral: "Neutral" / "No history either way."
trust_wary:   "Wary of you" / "They're careful with you now."
trust_burned: "Burned before, and they remember" / "You cost them money once."
```

## 3.4 View Model Fields

```typescript
interface NegotiationMoneyVm {
  listing: Listing;                       // the project being negotiated
  quotedFee: number;                      // studio's opening offer
  leverageBand: string;                   // "high" | "mid" | "low"
  leverageDescription: string;            // band prose
  studio: {
    name: string;
    tagline: string;
  };
  trustBand: string;                      // "they_trust_you" | "good_standing" | "neutral" | "wary" | "burned"
  trustDescription: string;               // band prose
  projectsTogether: number;
  netPnl: number;                         // from studio_relations
  stances: {
    key: "accept" | "counter" | "push";
    label: string;
    description: string;
  }[];
}

interface NegotiationMoneyOutcomeVm {
  stance: "accept" | "counter" | "pushed" | "withdrawn";
  resultFee?: number;                     // if accepted/countered
  outcomeProseKey: string;                // for copy lookup
  outcome: string;                        // rendered prose
}

interface NegotiationTermsVm {
  feeOnTable: number;                     // initial quoted fee
  issues: DealIssue[];
  currentFeeAfterApprovals: number;       // live, updates as issues toggled
  walksWithAmount: number;                // after all costs
  bonusDescription?: string;              // "Plus: net points, 2.4% of profit..."
}

interface DealIssue {
  key: string;                            // "approvals" | "net_points" | "first_gross" | "merch"
  label: string;
  description: string;
  isAvailable: boolean;
  gate?: string;                          // "You'd need to be a bigger name than this."
  feeImpact: number;                      // negative (what it costs)
  isSelected: boolean;                    // user toggle state
}

interface NegotiationTermsOutcomeVm {
  approvalsTaken: boolean;
  netPointsTaken: boolean;
  firstGrossTaken: boolean;
  merchTaken: boolean;
  finalFee: number;
  finalBonus?: {
    description: string;
    percentage: number;
  };
}

interface HoldoutVm {
  franchise: string;
  studio: string;
  leverageBand: string;
  leverageDescription: string;
  trustBand: string;
  postures: {
    key: string;
    label: string;
    description: string;
    notorietyDelta: number;             // already computed, shown before sign
  }[];
}

interface HoldoutOutcomeVm {
  result: "paid" | "countered" | "recast";
  studioResponse?: string;
  notorietyApplied: number;
}
```

## 3.5 Band Values

**Leverage band:**
```
"high": "You're a name they want."
"mid":  "You're one of several people who could do this."
"low":  "You need this more than they do."
```

**Trust band:**
```
"they_trust_you":  "They trust you." / "They've been happy."
"good_standing":   "Good standing." / "You're in good standing."
"neutral":         "Neutral." / "No history either way."
"wary_of_you":     "Wary of you." / "They're careful with you now."
"burned":          "Burned before, and they remember." / "You cost them money once."
```

## 3.6 New Session Methods

### `negotiation_context(index: int) -> NegotiationContext`

Returns leverage band, trust band, and history.

**Fields:**
```typescript
interface NegotiationContext {
  leverage_band: string;                  // "high" | "mid" | "low"
  leverage_description: string;           // band prose ("You're a name they want.")
  trust_band: string;                     // "they_trust_you" | "good_standing" | "neutral" | "wary_of_you" | "burned"
  trust_description: string;              // band prose
  studio_name: string;
  studio_tagline: string;
  projects_together: number;              // existing track record count
  net_pnl: number;                        // existing net P&L from studio
  standing_score: number;                 // passed to bargaining model
  quoted_fee: number;                     // the initial quote
}
```

**Source logic:**
- leverage_band: from `standing_score` as fed to `negotiate_fee_outcome`
- trust_band: from `studio_relations[studio].trust_band`
- projects_together, net_pnl: from studio_relations
- standing_score: actor's current Standing standing_score

### `deal_issue_options() -> DealIssues[]`

Composes the four existing `*_available()` gates into one legal-moves list with costs.

**Fields per issue:**
```typescript
interface DealIssue {
  key: string;                            // "script_approval" | "net_points" | "first_gross" | "merch"
  label: string;                          // "Script and co-star approval" etc.
  description: string;                    // "Comes out of the fee..." etc.
  is_available: boolean;                  // gated on Standing
  gate_message?: string;                  // "you'd need to be a bigger name" if locked
  fee_impact: number;                     // cost in millions (from `fee_after_approvals` delta)
  is_selected: boolean;                   // client-side toggle state (not stored)
}
```

**Source logic:**
- is_available for approvals: `approvals_available()`
- is_available for net_points: `negotiated_bonus_available()` (implicit gate on Standing)
- is_available for first_gross: higher Standing threshold
- is_available for merch: `animated_franchise_role` + Standing threshold
- fee_impact: the delta from `fee_after_approvals(fee, [issues])` - fee

### `negotiate_fee(index: int, stance: str) -> FeeNegotiationResult`

Existing, unchanged. Now rendered with live fee panel.

```typescript
interface FeeNegotiationResult {
  result: "accepted" | "countered" | "pushed" | "withdrawn";
  final_fee?: number;                     // if accepted or countered
  leverage_used: number;                  // for display/attribution
}
```

### `holdout_posture_options() -> Posture[]`

Existing. Returns three postures with costs.

```typescript
interface Posture {
  key: string;
  label: string;
  description: string;
  notoriety_delta: number;                // applied if holdout succeeds or fails
}
```

---

# CROSS-FEATURE VOCABULARY

## Band Descriptions (Reusable)

From 18 §6:

### Trust band
```ts
trust: {
  "they trust you":                  "They've been happy.",
  "good standing":                   "You're in good standing.",
  "neutral":                         "No history either way.",
  "wary of you":                     "They're careful with you now.",
  "burned before, and they remember": "You cost them money once.",
},
```

### Fatigue band (application_status)
```ts
fatigue: {
  "fresh":               "Nobody's tired of you.",
  "getting known":       "Your name's been coming up.",
  "flooding the market": "You're up for everything.",
  "overexposed":         "Casting directors sigh when they see you.",
},
```

## Copy Voice Rules (18 §1)

1. **Second person, present tense.** (Except trades, which are third person and slightly wrong.)
2. **Two beats and a turn.** Fact, then undercut/complicate. ("The rent's solved. The room can tell.")
3. **Concrete over abstract.** Room, number, person. Never "your reputation improves."
4. **No adjectives doing the work.** If it needs "devastating," it isn't.
5. **Never editorialize.** Report it. Player decides if it was good.
6. **Industry register.** Scale, quote, billing, the room, the board. No "quest" or "unlock."
7. **Seven words for time pressure.** (Origin, 01).
8. **Never name a stat.** "Your Prestige rose" is debug. "People who don't watch your films know your name now."

### Exception: Mechanical gates (plain and boring on purpose)
> "First-dollar gross — you'd need to be a bigger name than this."

---

# FLAGGED GAPS (Missing Copy from 18 §7)

From 18 §7:
> What is **not** written here:
> - **Directing dev-action results** — 10 actions × modifiers. Needed for slice 6.
> - **Trades digest** — third person, and the natural first slot for generation (13).
> - **The obituary** — highest-stakes prose. Deliberately last.
> - **Full scene-brief matrix** — 13 genres × 3 positions × note variants. Above is fallback set; full matrix is generation slot (13 §3.1a).

**For Origin/Casting/Negotiation slices:** All core copy specified. Scene copy in 18 §2 (not needed for these slices).

---

# ENGINE CHANGE DEPENDENCIES

From 17 §3 and 04/05 appendices:

| Method | Slice | Type |
|--------|-------|------|
| `audition_read(index)` | 2 | **NEW façade** — bands over existing utility/difficulty/persona/trust/fatigue |
| `callback_available(index)` | 2 | **NEW façade rule** — Session-level guard, no new math |
| `negotiation_context(index)` | 3 | **NEW façade** — leverage/trust bands from existing state |
| `deal_issue_options()` | 3 | **NEW façade** — composes existing `*_available()` gates |
| Holdout (`E3`, `E8`) | 3 | **Engine changes** (14 Part A) — `HOLDOUT_RECAST_CHANCE` reads indispensability; gains counter-offer outcome |

No constant or formula changed for Origin/Casting core flow. Negotiation's engine changes are in 14 Part A (future dependency).

---

# VIEW MODEL ARCHITECTURE SUMMARY

Each feature folder: `viewmodel.ts` + `screens/*.tsx` + `copy.ts`

```
origin/
  viewmodel.ts          // builders: buildWhereVm, buildSacrificeVm, buildAmbitionVm, buildAttributesVm, buildConfirmVm
  screens/
    where.tsx           // OriginWhereScreen(vm, actions)
    sacrifice.tsx
    ambition.tsx
    attributes.tsx
    confirm.tsx
  copy.ts               // backgroundVignettes, sacrificeOptions, attributeStatements, confirmTemplate

casting/
  viewmodel.ts          // builders: buildBoardVm, buildListingVm, buildReadVm, buildRoomVm, buildOutcome*Vm
  screens/
    board.tsx
    listing.tsx
    read.tsx            // (NEW) audition_read-driven
    room.tsx
    outcome-offer.tsx
    outcome-callback.tsx
    outcome-remembered.tsx
    outcome-cold.tsx
    declined.tsx
  copy.ts               // readBands, stances, outcomes, listingCopy

negotiation/
  viewmodel.ts          // builders: buildMoneyVm, buildMoneyOutcomeVm, buildTermsVm, buildHoldoutVm, buildHoldoutOutcomeVm
  screens/
    money.tsx           // (NEW) negotiation_context-driven
    money-outcome.tsx
    terms.tsx           // (NEW) deal_issue_options + live fee panel
    multi-picture.tsx
    holdout.tsx
    holdout-outcome.tsx
  copy.ts               // leverageBands, trustBands, stances, outcomes, issueCopy
```

Each screen's actions callback only its one `Session` method call. No data fetching in screens. View models built from validated Session responses (Zod-parsed at boundary, per 08 §2).

---

# Build Sequence Recommendation

1. **Slice 0 (shell):** Boot, state caching, error handling
2. **Slice 1 (origin + board):** First playable — questionnaire flow + listing browse
3. **Slice 2 (read + room):** `audition_read()` façade + three approaches + four outcomes
4. **Slice 3 (negotiation):** `negotiation_context()` + `deal_issue_options()` + live fee panel
5. **Slices 4–6:** (Not in this spec; see 04/05/06 and project scope)

High-risk screens per 17 §3:
- `casting/read` — bands must produce actionable opinion
- `negotiation/terms` — live fee panel is the entire redesign
- Throwaway fixture versions recommended pre-slice build
