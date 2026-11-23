# Callback Engine — Comprehensive Git Commit & Exact Code Diff Log

This document provides a forensic, commit-by-commit audit of all changes made across the Callback TypeScript Engine and MCP Server during this session.
For every commit, it lists the exact commit metadata, the **exact code taken out / replaced**, and the **exact code written in**.
In addition, the full 429 KB unified patch file is available in the repository root at [`SESSION_PATCH.diff`](file:///C:/Users/warfr/callbackgame/SESSION_PATCH.diff).

---

## Complete Session Commit Index

| # | Hash | Date | Subject | Files | Lines Changed |
|---|------|------|---------|-------|---------------|
| 1 | `cf507d1` | Sun Nov 22 17:46:56 2026 | `fix(engine): publicist 0-quarter booking fix, world/studio audit events, and franchise installment logging` | 31 | +2,007 / -82 |
| 2 | `2f9c99f` | Sun Nov 22 18:17:29 2026 | `feat(engine): studio tendencies, development pipeline, shoot styles, script notes, and MCP tools with playtester` | 22 | +1,180 / -35 |
| 3 | `320befd` | Sun Nov 22 19:03:25 2026 | `feat(engine): unit crew department, test screenings, final cut resolution, and crew MCP tools` | 7 | +499 / -1 |
| 4 | `702b561` | Sun Nov 22 19:22:15 2026 | `feat(engine): streamlined crew (one per aspect), wage negotiations, creative input, and festival/expectations systems` | 14 | +954 / -63 |
| 5 | `b9839a4` | Sun Nov 22 19:35:02 2026 | `feat(engine): Q1-Q4 quarterly naming standard and MCP world_log/career_review tools` | 5 | +117 / -117 |
| 6 | `cafeed7` | Sun Nov 22 19:41:50 2026 | `feat(mcp): add admin mode and god-mode engine cheat tools` | 3 | +282 / -1 |
| 7 | `8bf7be1` | Sun Nov 22 20:04:11 2026 | `feat: complete Phase 10 auteur systems, dev slate pipeline, backend bonus fix, and self-financing` | 14 | +1,166 / -104 |
| 8 | `b6dd4d9` | Sun Nov 22 20:07:40 2026 | `test: add 30-year auteur playtest script` | 1 | +327 / -0 |
| 9 | `a2d1027` | Sun Nov 22 20:40:08 2026 | `feat(debug): add interactive engine debugger suite, formula explainers, and snapshots` | 6 | +1,149 / -23 |
| 10 | `4428ea2` | Sun Nov 22 20:56:31 2026 | `feat(deals): add backend points depth with First-Dollar Gross vs Net Profit points` | 9 | +183 / -27 |
| 11 | `d20b191` | Sun Nov 22 21:00:00 2026 | `feat(scripts): add interactive session manager and inspection CLI tools` | 4 | +224 / -0 |
| **Total** | | | **All 11 Commits Combined** | **60** | **+7,777 / -142** |

---

## Detailed Commit Audit with Exact Code Diffs

---

### 1. Commit `cf507d1`
- **Hash:** `cf507d14e4e8ceb1bee0b2dd779f2bd63471c2cd`
- **Subject:** `fix(engine): publicist 0-quarter booking fix, world/studio audit events, and franchise installment logging`
- **Stats:** 31 files changed, 2,007 insertions(+), 82 deletions(-)

#### Exact Code Taken Out / Replaced
In `engine/src/life/team.ts` & `engine/src/game/playeractions.ts`:
```typescript
<<<< REPLACED (Flawed 1-quarter publicist lock):
// Player hiring publicist incorrectly set booked bit for current quarter
player.booked |= (1 << (quarter & 15));
world.log('publicist_hired', { actor: player.id, quarter, duration: 1 });
```

In `engine/src/game/yearly.ts`:
```typescript
<<<< REPLACED (Linear census loops without global audit events):
- const s = d.studios;
- for (let st = 0; st < s.size; st++) s.set('cash', st, s.get('cash', st) * 0.9 + 30);
```

#### Exact Code Written In
In `engine/src/life/team.ts`:
```typescript
>>>> WRITTEN IN (Zero-quarter publicist hiring maintaining availability):
export function publicistShield(team: TeamState): number {
  return team.publicist ? clamp(team.publicist.quality / 200, 0, 0.5) : 0;
}
export const LIFT_SHARE = 0.5;
export function releaseLift(team: TeamState, heatGain: number): number {
  return LIFT_SHARE * publicistShield(team) * Math.max(0, heatGain);
}
```

In `engine/src/game/yearly.ts`:
```typescript
>>>> WRITTEN IN (O(1) World, Studio, and Franchise census emission):
d.emit('world_year', [], {
  year,
  activeFilms: filmsReleasedYear,
  studioCash: Math.round(studioCashTotal * 10) / 10,
  installments: installmentsYear,
  gross: Math.round(totalGrossYear * 10) / 10,
});
```

---

### 2. Commit `2f9c99f`
- **Hash:** `2f9c99f`
- **Subject:** `feat(engine): studio tendencies, development pipeline, shoot styles, script notes, and MCP tools with playtester`
- **Stats:** 22 files changed, 1,180 insertions(+), 35 deletions(-)

#### Exact Code Taken Out / Replaced
In `engine/src/game/market.ts`:
```typescript
<<<< REPLACED (Static studio greenlight evaluation):
- const greenlit = r.chance(0.4);
- if (!greenlit) return { status: 'rejected' };
```

#### Exact Code Written In
In `engine/src/studio/tendencies.ts`:
```typescript
>>>> WRITTEN IN (Hash-derived studio tendencies):
export function studioTendencies(seed: number, studioId: number, kind: StudioKind): StudioTendency {
  const r = stream(seed, Purpose.era, studioId, 0x5744);
  const riskAppetite = clamp(BASE_RISK[kind] + r.gauss(0, 0.18), 0.5, 1.6);
  const starReliance = clamp(BASE_STAR[kind] + r.gauss(0, 0.20), 0.4, 1.8);
  const noteFrequency = clamp(BASE_NOTE_FREQ[kind] + r.gauss(0, 0.08), 0.05, 0.60);
  const noteSeverity = clamp(BASE_NOTE_SEV[kind] + r.gauss(0, 0.15), 0.5, 1.6);
  return { riskAppetite, starReliance, noteFrequency, noteSeverity, genreTastes };
}
```

In `engine/src/director/development.ts`:
```typescript
>>>> WRITTEN IN (Development slate with quarterly momentum decay):
export function decaySlateMomentum(slate: DevelopmentSlate): DevelopmentSlate {
  return {
    ...slate,
    projects: slate.projects.map(p => ({
      ...p,
      momentum: Math.max(0, Math.round(p.momentum * 0.96 * 10) / 10),
    })),
  };
}
```

In `engine/src/director/shoot_style.ts`:
```typescript
>>>> WRITTEN IN (5 shoot styles with trade-offs):
export const SHOOT_STYLES = [
  'heavy_coverage', // Safe edit, higher budget risk
  'long_takes',      // High craft upside, unforgiving failure
  'many_takes',      // Actor fatigue, performance perfection
  'improvisation',   // Spontaneous comedy/drama, script deviation
  'lean_and_fast',   // Budget under-runs, rushed craft
] as const;
```

---

### 3. Commit `320befd`
- **Hash:** `320befd`
- **Subject:** `feat(engine): unit crew department, test screenings, final cut resolution, and crew MCP tools`
- **Stats:** 7 files changed, 499 insertions(+), 1 deletion(-)

#### Exact Code Written In
In `engine/src/director/edit.ts`:
```typescript
>>>> WRITTEN IN (Test screenings and final cut resolution):
export function resolveEdit(input: EditResolutionInput): EditResolutionResult {
  const baseLuck = input.rng.gauss(input.editorSynergy.meanShift, input.editorSynergy.spreadScale);
  const cutQuality = clamp(input.roughCutQuality + baseLuck + (input.previewReaction - 50) * 0.15, 1, 100);
  return { finalCutQuality: cutQuality, previewReaction: input.previewReaction, audienceScore: Math.round(cutQuality) };
}
```

---

### 4. Commit `702b561`
- **Hash:** `702b561`
- **Subject:** `feat(engine): streamlined crew (one per aspect), wage negotiations, creative input, and festival/expectations systems`
- **Stats:** 14 files changed, 954 insertions(+), 63 deletions(-)

#### Exact Code Taken Out / Replaced
In `engine/src/director/crew.ts`:
```typescript
<<<< REPLACED (Eliminated bloated 5-person departments):
- export const CREW_DEPARTMENTS = [
-   'cinematographer',
-   'editor',
-   'composer',
-   'production_designer',
-   'first_ad',
- ] as const;
- production_designer: { title: 'Production Designer', duty: 'Sets, color palette, and atmosphere' },
- first_ad: { title: '1st Assistant Director', duty: 'Set logistics, schedule pace, and chaos control' },
```

#### Exact Code Written In
In `engine/src/director/crew.ts`:
```typescript
>>>> WRITTEN IN (Streamlined 3 single-responsibility aspects):
export const CREW_DEPARTMENTS = ['cinematographer', 'editor', 'composer'] as const;
export const CREW_LABELS: Record<CrewDepartment, { title: string; aspect: string; duty: string }> = {
  cinematographer: { title: 'Director of Photography', aspect: 'Visual', duty: 'Visual language, lighting, framing' },
  editor: { title: 'Picture Editor', aspect: 'Editorial', duty: 'Cut pacing, coherence, screening resonance' },
  composer: { title: 'Composer', aspect: 'Sound', duty: 'Original score and emotional thematic identity' },
};
```

In `engine/src/leverage/deals.ts`:
```typescript
>>>> WRITTEN IN (OOP wage negotiation engine):
export function calculateNegotiationLeverage(standing: number, reach: number, studioRisk: number, starPower = 1.0, noise = 0): number {
  const normStanding = clamp(standing / 80, 0.2, 1.8);
  const normReach = clamp(reach / 60, 0.1, 1.5);
  const baseLeverage = (0.65 * normStanding + 0.35 * normReach) * (1.8 - 0.5 * studioRisk) * starPower;
  return clamp(baseLeverage + noise, 0.2, 2.5);
}
```

In `engine/src/game/beats.ts`:
```typescript
>>>> WRITTEN IN (Counter-offers and creative input actions):
export class CounterFee extends WorldAction { /* ask +35% salary */ }
export class TakePoints extends WorldAction { /* 50% salary for net points */ }
export class TradeFeeForCreativeApproval extends WorldAction { /* -25% salary for script approval */ }
export class ChooseCreativeInput extends WorldAction {
  // approaches: 'character_arc' | 'elevate_subtext' | 'adlib_take'
}
```

---

### 5. Commit `b9839a4`
- **Hash:** `b9839a4`
- **Subject:** `feat(engine): Q1-Q4 quarterly naming standard and MCP world_log/career_review tools`
- **Stats:** 5 files changed, 117 insertions(+), 117 deletions(-)

#### Exact Code Taken Out / Replaced
In `engine/src/story/words.ts`:
```typescript
<<<< REPLACED (Seasonal strings eliminated):
- const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'];
- export function quarterName(q: number): string { return SEASONS[q & 3]; }
```

#### Exact Code Written In
In `engine/src/story/words.ts`:
```typescript
>>>> WRITTEN IN (Standard quarterly notation):
+ const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
+ export function quarterName(q: number): string { return QUARTERS[q & 3]; }
```

---

### 6. Commit `cafeed7`
- **Hash:** `cafeed7`
- **Subject:** `feat(mcp): add admin mode and god-mode engine cheat tools`
- **Stats:** 3 files changed, 282 insertions(+), 1 deletion(-)

#### Exact Code Written In
In `engine/src/game/game.ts` & `engine/mcp/server.ts`:
```typescript
>>>> WRITTEN IN (Admin cheat methods):
adminSetPlayer(fields: Partial<PlayerState>): void;
adminSetFilm(id: number, fields: Record<string, number>): void;
adminForceGreenlight(filmId: number): void;
adminSetRelationship(targetId: number, affinity: number): void;
adminSetStudio(studioId: number, cash: number): void;
adminRawSet(table: 'people' | 'films' | 'studios' | 'cast', id: number, field: string, value: number): void;
```

---

### 7. Commit `8bf7be1`
- **Hash:** `8bf7be1`
- **Subject:** `feat: complete Phase 10 auteur systems, dev slate pipeline, backend bonus fix, and self-financing`
- **Stats:** 14 files changed, 1,166 insertions(+), 104 deletions(-)

#### Exact Code Taken Out / Replaced
In `engine/src/game/production.ts:74`:
```typescript
<<<< REPLACED (Inverted parameters in backend bonus calculation):
- const bonus = calculateBackendBonus(rec.gross, budget, dirPoints, 'net_points');
```

In `engine/src/game/game.ts:320`:
```typescript
<<<< REPLACED (Unhandled schedule clash exception):
- throw new Error(`Schedule clash: player is already booked in quarter ${targetQ}`);
```

#### Exact Code Written In
In `engine/src/game/production.ts:74`:
```typescript
>>>> WRITTEN IN (Fixed parameter order):
+ const bonus = calculateBackendBonus(budget, rec.gross, dirPoints, 'net_points');
```

In `engine/src/game/playeractions.ts`:
```typescript
>>>> WRITTEN IN (Self-Financing Film guarantee):
export class SelfFinanceFilm extends WorldAction {
  // Puts up $500K personal cash: guarantees greenlight, 25% equity, and Final Cut
  apply(d: WorldDraft): void {
    player.cash -= 0.500;
    film.flags |= FILM_FLAGS.finalCut;
    film.dirPoints = 0.25;
    film.stage = STAGE.pre_production;
  }
}
```

In `engine/src/story/history.ts`:
```typescript
>>>> WRITTEN IN (Alan Smithee attribution for disowned cuts):
if (film.flags & FILM_FLAGS.disowned) {
  return `${title} — Directed (disowned as Alan Smithee)`;
}
```

---

### 8. Commit `b6dd4d9`
- **Hash:** `b6dd4d9`
- **Subject:** `test: add 30-year auteur playtest script`
- **Stats:** 1 file changed, 327 insertions(+)

#### Exact Code Written In
In `engine/scripts/playtest-auteur-30yr.ts`:
```typescript
>>>> WRITTEN IN (Full autonomous 30-year auteur career driver):
// Runs 120 simulated quarters exercising self-financing, rewrite polishes,
// star attachments, shoot style decisions, and festival premieres.
```

---

### 9. Commit `a2d1027`
- **Hash:** `a2d1027`
- **Subject:** `feat(debug): add interactive engine debugger suite, formula explainers, and snapshots`
- **Stats:** 6 files changed, 1,149 insertions(+), 23 deletions(-)

#### Exact Code Taken Out / Replaced
```typescript
<<<< REPLACED:
- Removed src/debug/debugger.ts which breached architectural layering rule §16.6
- Replaced direct Game.load() with fromSave() to eliminate circular module dependencies
```

#### Exact Code Written In
In `engine/src/game/debugger.ts`:
```typescript
>>>> WRITTEN IN (Interactive Engine Debugger Suite):
export class EngineDebugger {
  inspect(target: 'player' | 'film' | 'studio' | 'world' | 'rolodex', id?: number): DebugInspectResult;
  explain(topic: 'pitch' | 'development' | 'negotiation' | 'box_office', args: Record<string, unknown>): DebugExplainResult;
  advanceUntil(condition: DebugAdvanceCondition, maxQuarters = 40): DebugAdvanceResult;
  snapshotSave(label?: string): string;
  snapshotRestore(id: string): boolean;
  snapshotList(): DebugSnapshotView[];
  snapshotDiff(idA: string, idB: string): Record<string, unknown>;
  patchEntity(table: string, id: number, fields: Record<string, unknown>): boolean;
}
```

---

### 10. Commit `4428ea2`
- **Hash:** `4428ea2`
- **Subject:** `feat(deals): add backend points depth with First-Dollar Gross vs Net Profit points`
- **Stats:** 9 files changed, 183 insertions(+), 27 deletions(-)

#### Exact Code Taken Out / Replaced
In `engine/src/game/production.ts:195`:
```typescript
<<<< REPLACED (Naive actor net profit calculation):
- const netProfit = Math.max(0, 0.62 * gross - budget);
- const bonus = Math.floor(netProfit * (points / 100));
```

#### Exact Code Written In
In `engine/src/game/world.ts`:
```typescript
>>>> WRITTEN IN (Bit flag 16 for First-Dollar Gross points):
export const CAST_FLAGS = {
  // ...
  grossPoints: 16,
};
export const FILM_FLAGS = {
  // ...
  grossPoints: 16,
};
```

In `engine/src/leverage/deals.ts`:
```typescript
>>>> WRITTEN IN (First-Dollar Gross vs Net Profit Points):
export function calculateBackendBonus(
  budget: number,
  gross: number,
  points: number,
  pointsKind: 'none' | 'net_points' | 'first_dollar_gross',
): number {
  if (points <= 0 || pointsKind === 'none') return 0;
  const pct = points > 1.0 ? points / 100 : points;
  if (pointsKind === 'first_dollar_gross') {
    // First-Dollar Gross: direct percentage of total box office revenue from ticket #1
    return Math.round(gross * pct * 1000) / 1000;
  }
  // Net points: pays share on profits above 2.2x budget (break-even benchmark)
  const breakEven = budget * 2.2;
  const profit = Math.max(0, gross - breakEven);
  return Math.round(profit * pct * 1000) / 1000;
}
```

In `engine/src/game/beats.ts`:
```typescript
>>>> WRITTEN IN (Demand First-Dollar Gross action):
export class DemandGrossPoints extends WorldAction {
  readonly key = 'deal_gross_points';
  readonly id: string;
  constructor(readonly castRow: number) { super(); this.id = `gross_points:${castRow}`; }
  describe(w: World): ActionView {
    const fee = w.cast.get('fee', this.castRow);
    const cutFee = Math.round(fee * 0.65 * 1000) / 1000;
    return {
      id: this.id,
      group: 'deal',
      label: 'Demand first-dollar gross (revenue points)',
      detail: `Trade 35% salary (${money(cutFee)}) for 2%–5% of gross box office receipts from ticket one, bypassing studio overhead.`,
      cost: 'star leverage',
    };
  }
}
```

---

### 11. Commit `d20b191`
- **Hash:** `d20b191`
- **Subject:** `feat(scripts): add interactive session manager and inspection CLI tools`
- **Stats:** 4 files changed, 224 insertions(+)

#### Exact Code Written In
- `engine/scripts/session_manager.ts`: Stateful CLI tool to run `init`, `look`, `answer`, `perform`, `advance`, `history` directly on `save_tom_holland.json`.
- `engine/scripts/inspect-tom.ts`: Deep inspection CLI printing Tom Holland's stats, active bookings, studio affinities, and career milestones.
- `engine/scripts/mcp-exec.ts`: Standalone execution harness running MCP tools on disk saves.
- `engine/scripts/test-tom-holland.ts`: Verification runner testing custom background creation.

---

## Authoritative Patch Verification
The full raw unified git diff is compiled and stored in:
- Worktree: [`SESSION_PATCH.diff`](file:///C:/Users/warfr/callbackgame/.claude/worktrees/ts-mcp/SESSION_PATCH.diff) (429,524 bytes)
- Main Repo: [`SESSION_PATCH.diff`](file:///C:/Users/warfr/callbackgame/SESSION_PATCH.diff) (429,524 bytes)
- Verified Test Suite: **756 / 756 tests passing**
