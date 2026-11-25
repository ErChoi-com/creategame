// web-design/06-the-project.md + 15-the-shoot.md — the project feature's view models.
//
// 08 §5.2 — view models are EXPLICIT AND TOTAL. Every builder here is a pure function with a
// declared interface; handed a dict missing half its keys it produces a STATED FALLBACK, never
// `undefined` reaching a render. The shoot is where that matters most: it is the one screen where
// a silently dropped field would read to the player as the game having no opinion.
//
// This module is pure. It takes already-fetched Session data as parameters. It does not fetch
// (17 §4), and it imports nothing from api/ or state/.
import {
  asBool,
  asDict,
  asDictList,
  asList,
  asNullableStr,
  asNum,
  asPairs,
  asStr,
} from "../contract";
import {
  DIAL_LABELS,
  DIAL_ORDER,
  DIRECTOR_NOTE,
  DIRECTOR_NOTE_CONFIDENT,
  ESCALATION,
  INSTINCT_READ,
  PLAYS,
  PLAY_AS_ASKED_READ,
  POSITION_LABELS,
  POSITION_ORDER,
  SCENE_OUTCOME,
} from "../../copy/project";

/* ---- flow state (17 §1.3) ---------------------------------------------------------------------
 *
 * The shoot is played scene by scene, and the engine's `play_scene()` takes one whole scene's four
 * dials at once — so the half-set scene is client state, exactly like the pitch in 09.
 *
 * BOUNDED BY CONSTRUCTION: `dials` has exactly the four keys in DIAL_ORDER and can never grow (it
 * is a fixed-shape record, not a map), plus four scalars. The object is replaced wholesale at each
 * scene boundary and dies when the last scene is printed (08 §4.4). */
export interface SceneFlow {
  index: number;
  dials: Record<Dial, string | null>;
  orientation: string | null;
  partner: string | null;
  /** True once the player has opened the longhand four-dial editor for this scene. The plays are
   *  the front door; "work the scene" is the same thing said longhand (15 §3.1a). */
  longhand: boolean;
}

export type Dial = (typeof DIAL_ORDER)[number];
export type Position = (typeof POSITION_ORDER)[number];

export function emptySceneFlow(index: number): SceneFlow {
  return {
    index,
    dials: { energy: null, volume: null, warmth: null, speed: null },
    orientation: null,
    partner: null,
    longhand: false,
  };
}

/** The dials the player has actually answered, merged over the note — which is what the engine
 *  does anyway (`choices.get(d, note[d])`), stated here so the preview and the commit agree. */
export function resolvedDials(flow: SceneFlow, noteKeys: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const dial of DIAL_ORDER) out[dial] = flow.dials[dial] ?? asStr(noteKeys[dial], "with");
  return out;
}

/** True once every dial has an answer of its own. Used only to distinguish "played longhand" from
 *  "took the note" in the UI — never as a gate, because an unanswered dial is a real answer. */
export function allDialsSet(flow: SceneFlow): boolean {
  return DIAL_ORDER.every((d) => flow.dials[d] !== null);
}

/* ---- the scene brief (15 §2) ------------------------------------------------------------------- */

export type InstinctLevel = "note_only" | "something_off" | "full_read";

export interface SceneVm {
  index: number;
  name: string;
  shape: string;
  description: string;
  /** The dial this scene turns on, as the player's word for it ("Size", not "volume"). */
  pivotLabel: string;
  /** …and the engine key for it, which is what PLAYS is keyed by. */
  pivotDial: Dial;
  /** What was asked for, per dial, as engine keys — the base every choice is priced against. */
  noteKeys: Record<string, string>;
  /** The note as one sentence in the director's voice. */
  noteLine: string;
  /** 18 §2.3 — what the player's instinct lets them notice. `null` is the CORRECT render for
   *  note_only: silence, because you don't know that you don't know. */
  instinctLine: string | null;
  instinctLevel: InstinctLevel;
  divergingDials: string[];
  takesUsed: number;
  takesMax: number;
}

function dialKeyFor(label: string): Dial {
  const found = DIAL_ORDER.find((d) => DIAL_LABELS[d] === label);
  // An unrecognised pivot falls back to the dial the engine lists first rather than crashing the
  // one screen the whole feature exists for.
  return found ?? DIAL_ORDER[0];
}

export function sceneVm(raw: unknown, fallbackIndex = 0): SceneVm {
  const d = asDict(raw);
  const read = asDict(d["instinct_read"]);
  const levelRaw = asStr(read["level"], "note_only");
  const level: InstinctLevel =
    levelRaw === "full_read" || levelRaw === "something_off" ? levelRaw : "note_only";
  const diverges = asBool(read["diverges"]);
  const dials = asList(read["dials"]).map((v) => asStr(v)).filter(Boolean);

  const pivotLabel = asStr(d["pivot"], DIAL_LABELS["volume"] ?? "Size");
  const pivotDial = dialKeyFor(pivotLabel);
  const noteKeys: Record<string, string> = {};
  const rawNoteKeys = asDict(d["note_keys"]);
  for (const dial of DIAL_ORDER) noteKeys[dial] = asStr(rawNoteKeys[dial], "with");

  const askedOnPivot = noteKeys[pivotDial] ?? "with";
  // 18 §2.2 — a director whose note diverges reads MORE confident, not less. That is the tell, and
  // it is only ever shown to a player whose instinct has actually earned the read.
  const confident = diverges && level !== "note_only";
  const noteLine =
    (confident ? DIRECTOR_NOTE_CONFIDENT[askedOnPivot] : DIRECTOR_NOTE[askedOnPivot]) ??
    DIRECTOR_NOTE["with"]!;

  let instinctLine: string | null;
  if (level === "note_only") instinctLine = INSTINCT_READ.note_only;
  else if (!diverges) instinctLine = INSTINCT_READ.agrees;
  else if (level === "something_off") instinctLine = INSTINCT_READ.something_off;
  else instinctLine = dials.length > 0 ? INSTINCT_READ.fullRead(dials) : INSTINCT_READ.something_off;

  return {
    index: asNum(d["index"], fallbackIndex),
    name: asStr(d["name"], "The scene"),
    shape: asStr(d["shape"]),
    description: asStr(d["description"], "They're ready for you."),
    pivotLabel,
    pivotDial,
    noteKeys,
    noteLine,
    instinctLine,
    instinctLevel: level,
    divergingDials: dials,
    takesUsed: asNum(d["takes_used"], 0),
    takesMax: asNum(d["takes_max"], 0),
  };
}

/* ---- where the shoot is (§5.18) ----------------------------------------------------------------
 * A film is ONE pass through scene_names(); a season is two — the premiere and the finale, with
 * everything between a discounted echo that is never a played scene. `scene_brief()` is indexed
 * WITHIN a pass, so the fourth played scene of a season is brief 0 again.
 *
 * All of that arithmetic lives here, in one place, because getting it wrong is silent: counting
 * off scene_names() alone shoots three scenes and releases, and _choose_release_series() politely
 * pads the missing finale with neutral positions rather than complaining. */

export interface ShootProgressVm {
  played: number;
  total: number;
  perPass: number;
  /** The brief to open next, indexed within its pass. */
  nextIndex: number;
  /** Which pass the NEXT scene belongs to, as the engine's own label ("premiere" / "finale"). */
  passLabel: string;
  /** True when the next scene starts a new pass — the beat where a season changes episode. */
  crossedIntoNewPass: boolean;
}

/** Falls back only when the engine's own `episode_labels()` wasn't fetched. §5.18 owns these two
 *  words; a client constant is a second place they can be wrong. */
export const PASS_LABELS = ["premiere", "finale"];

export function shootProgress(raw: unknown, labels: unknown = null): ShootProgressVm {
  const d = asDict(raw);
  const passNames = asList(labels).map((v) => asStr(v)).filter(Boolean);
  const played = asNum(d["scenes_played"], 0);
  const total = asNum(d["scenes_total"], 0);
  const perPass = Math.max(1, asNum(d["scenes_per_pass"], total || 1));
  const pass = Math.floor(played / perPass);
  return {
    played,
    total,
    perPass,
    nextIndex: played % perPass,
    passLabel: (passNames.length > 0 ? passNames : PASS_LABELS)[pass] ?? "",
    // Only a season ever crosses; a film has a single pass and never reports one.
    crossedIntoNewPass: total > perPass && played > 0 && played % perPass === 0 && played < total,
  };
}

/* ---- the plays (18 §2.4 / 15 §3.1a) ------------------------------------------------------------
 * Four concrete acting choices, each internally a position on the scene's pivot dial. This is the
 * front door to the shoot; the four-dial editor is the same decision said longhand. */

export interface PlayVm {
  position: Position;
  label: string;
  read: string;
  /** True when this play is exactly what was asked for — free, whatever was asked (15 §3.3). */
  asAsked: boolean;
}

export function playsFor(scene: SceneVm): PlayVm[] {
  const table = PLAYS[scene.pivotDial] ?? {};
  const asked = scene.noteKeys[scene.pivotDial] ?? "with";
  return POSITION_ORDER.map((position) => {
    const copy = table[position];
    const asAsked = position === asked;
    return {
      position,
      label: copy?.label ?? POSITION_LABELS[position] ?? position,
      read: asAsked ? PLAY_AS_ASKED_READ : (copy?.read ?? ""),
      asAsked,
    };
  });
}

/** The longhand editor's four rows: one dial, four positions, and what was asked marked. */
export interface DialRowVm {
  dial: Dial;
  label: string;
  isPivot: boolean;
  asked: string;
  chosen: string | null;
  options: { position: Position; label: string; asAsked: boolean }[];
}

export function dialRows(scene: SceneVm, flow: SceneFlow): DialRowVm[] {
  return DIAL_ORDER.map((dial) => {
    const asked = scene.noteKeys[dial] ?? "with";
    return {
      dial,
      label: DIAL_LABELS[dial] ?? dial,
      isPivot: dial === scene.pivotDial,
      asked,
      chosen: flow.dials[dial],
      options: POSITION_ORDER.map((position) => ({
        position,
        label: POSITION_LABELS[position] ?? position,
        asAsked: position === asked,
      })),
    };
  });
}

/* ---- who you play it toward (§A.4 E6) ----------------------------------------------------------
 * `scene_orientation_options(index)` returns each stance with the SAME partner list attached to
 * every entry, so the partners are narrowed once here rather than three identical times. */

export interface OrientationPartnerVm {
  id: string;
  relationshipBand: string;
}

export interface OrientationOptionsVm {
  options: LabelledOption[];
  partners: OrientationPartnerVm[];
}

export function orientationOptions(raw: unknown): OrientationOptionsVm {
  const rows = asDictList(raw);
  const options = rows
    .map((d) => ({ key: asStr(d["key"]), label: asStr(d["label"]) }))
    .filter((o) => o.key);
  const partners = asDictList(rows[0]?.["partners"]).map((p) => ({
    id: asStr(p["id"], "someone"),
    relationshipBand: asStr(p["relationship"], "a stranger"),
  }));
  return { options, partners };
}

/* ---- the contrast budget, as a sentence (16) ---------------------------------------------------
 * 16's one genuinely new visual idea, and its one prohibition: this must never become a progress
 * bar. The escalation ladder is four sentences; which one shows is the whole readout. */

export interface CostVm {
  cost: number;
  budget: number;
  overBudget: boolean;
  tookRisk: boolean;
  /** The sentence. Index 3 is overspent; 0 is following the note. */
  line: string;
}

export function costVm(raw: unknown): CostVm {
  const d = asDict(raw);
  const cost = asNum(d["cost"], 0);
  const budget = asNum(d["budget"], 0);
  const over = asBool(d["over_budget"], budget > 0 && cost > budget);
  return {
    cost,
    budget,
    overBudget: over,
    tookRisk: asBool(d["took_risk"]),
    line: escalationLine(cost, budget, over),
  };
}

/** Which rung of the ladder this spend sits on. Over budget is always the last line — the ladder
 *  tells the story of the director's confidence eroding, and running out is the end of it. */
export function escalationLine(cost: number, budget: number, overBudget: boolean): string {
  if (overBudget) return ESCALATION[ESCALATION.length - 1]!;
  if (cost <= 0) return ESCALATION[0]!;
  if (budget <= 0) return ESCALATION[1]!;
  const share = cost / budget;
  if (share <= 0.34) return ESCALATION[1]!;
  if (share <= 0.67) return ESCALATION[2]!;
  return ESCALATION[3]!;
}

/* ---- takes (18 §2.6) ---------------------------------------------------------------------------- */

export interface TakeVm {
  granted: boolean;
  takesUsed: number;
  takesMax: number;
  /** The line the room says. `refused` is the engine's own message reworded into the room's voice
   *  only where 18 authored one; otherwise the engine's message stands. */
  line: string;
  engineMessage: string;
  exhausted: boolean;
  last: boolean;
}

export function takeVm(raw: unknown, granted: string, refused: string, lastLine: string, exhaustedLine: (max: number) => string): TakeVm {
  const d = asDict(raw);
  const wasGranted = asBool(d["granted"]);
  const used = asNum(d["takes_used"], 0);
  const max = asNum(d["takes_max"], 0);
  const exhausted = max > 0 && used >= max;
  const last = wasGranted && exhausted;
  return {
    granted: wasGranted,
    takesUsed: used,
    takesMax: max,
    line: exhausted && !wasGranted ? exhaustedLine(max) : last ? lastLine : wasGranted ? granted : refused,
    engineMessage: asStr(d["message"]),
    exhausted,
    last,
  };
}

/* ---- scene outcome ------------------------------------------------------------------------------
 * The engine computes the five outcomes but does not report them per scene (see the note in
 * copy/project.ts). Until it does, `unread` is the honest line: nothing in the room tells you
 * which of the five you just got. A stated fallback, never a blank. */

export function sceneOutcomeLine(kind: string | null): string {
  if (!kind) return SCENE_OUTCOME["unread"]!;
  return SCENE_OUTCOME[kind] ?? SCENE_OUTCOME["unread"]!;
}

/* ---- prep, notes, the chair (06) ----------------------------------------------------------------- */

export interface LabelledOption {
  key: string;
  label: string;
}

export function labelledOptions(raw: unknown): LabelledOption[] {
  return asPairs(raw);
}

export interface DirectorOptionVm {
  id: string;
  relationshipBand: string;
  favourBalance: number;
  cost: number;
  affordable: boolean;
  projectsTogether: number;
  trustBand: string;
  /** The relationship as one line — what requesting them actually buys, said as character. */
  trustLine: string;
}

export function directorOptions(
  raw: unknown,
  trustLine: (band: string, together: number) => string,
): DirectorOptionVm[] {
  return asDictList(raw).map((d) => {
    const trust = asDict(d["trust"]);
    const band = asStr(trust["trust_band"], asStr(d["relationship"], "a stranger"));
    const together = asNum(trust["projects_together"], 0);
    const balance = asNum(d["favour_balance"], 0);
    const cost = asNum(d["cost"], 0);
    return {
      id: asStr(d["id"], "Someone"),
      relationshipBand: asStr(d["relationship"], "stranger"),
      favourBalance: balance,
      cost,
      affordable: balance >= cost,
      projectsTogether: together,
      trustBand: band,
      trustLine: trustLine(band, together),
    };
  });
}

/* ---- the rating (06 §The Cut) ---------------------------------------------------------------------
 * The reframe: the rating was fixed the day you signed. What is on offer is a case to make, not a
 * choice to take, and the screen says so before the two options. */

export interface RatingVm {
  band: string;
  cutAvailable: boolean;
}

export function ratingVm(raw: unknown): RatingVm {
  const d = asDict(raw);
  return { band: asStr(d["band"], "unrated"), cutAvailable: asBool(d["cut_available"]) };
}

/* ---- the bids (06) --------------------------------------------------------------------------------- */

export interface BidVm {
  studioId: string;
  studioName: string;
  payoutMillions: number;
  multiplier: number;
  /** Streaming: the financing studio's own service. Festival: keeping it and releasing yourself. */
  isOwnHouse: boolean;
}

export function streamingBids(raw: unknown): BidVm[] {
  return asDictList(raw).map((d) => ({
    studioId: asStr(d["studio_id"]),
    studioName: asStr(d["studio_name"], "A buyer"),
    payoutMillions: asNum(d["payout_millions"], 0),
    multiplier: asNum(d["multiplier"], 0),
    isOwnHouse: asBool(d["self_distribute"]),
  }));
}

export function festivalBids(raw: unknown): BidVm[] {
  return asDictList(raw).map((d) => ({
    studioId: asStr(d["studio_id"]),
    studioName: asStr(d["studio_name"], "A distributor"),
    payoutMillions: asNum(d["payout_millions"], 0),
    multiplier: asNum(d["multiplier"], 0),
    isOwnHouse: asBool(d["self_release"]),
  }));
}

/* ---- the aftermath (06) ------------------------------------------------------------------------------ */

export interface FilmAftermathVm {
  isSeries: false;
  requestedRelease: string;
  releaseLabel: string;
  studioOverruled: boolean;
  studioName: string;
  criticBand: string;
  audienceBand: string;
  performanceBand: string;
  roiBand: string;
  ratingBand: string;
  ratingCutForced: boolean;
  ratingStudioPressure: boolean;
  marketingRequested: boolean;
  marketingHonored: boolean;
  grossMillions: number;
  budgetMillions: number;
  marketingMillions: number;
  weeklyGross: number[];
  directorNoteChoice: number;
  franchiseInstallment: number;
  boxOfficeBonusMillions: number;
  merchandisingSharePct: number | null;
  festivalSalePending: boolean;
  expectedReleaseYear: number | null;
  streamingBuyer: string | null;
  festivalBuyer: string | null;
  isLandmark: boolean;
}

export interface SeriesAftermathVm {
  isSeries: true;
  episodes: number;
  studioName: string;
  criticBand: string;
  audienceBand: string;
  performanceBand: string;
  roiBand: string;
  ratingBand: string;
  licenseMillions: number;
  budgetMillions: number;
  marketingMillions: number;
  finalRetentionPct: number;
  averageRetentionPct: number;
  renewable: boolean;
  renewalChance: number | null;
  renewed: boolean;
  marketingRequested: boolean;
  marketingHonored: boolean;
  merchandisingSharePct: number | null;
}

export type AftermathVm = FilmAftermathVm | SeriesAftermathVm;

function optionalPct(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function aftermathVm(raw: unknown, isSeries: boolean): AftermathVm {
  const d = asDict(raw);
  if (isSeries || d["n_episodes"] !== undefined) {
    return {
      isSeries: true,
      episodes: asNum(d["n_episodes"], 0),
      studioName: asStr(d["studio_name"], "The network"),
      criticBand: asStr(d["critic_band"]),
      audienceBand: asStr(d["audience_band"]),
      performanceBand: asStr(d["performance_band"]),
      roiBand: asStr(d["roi_band"]),
      ratingBand: asStr(d["rating_band"]),
      licenseMillions: asNum(d["license_value_millions"], 0),
      budgetMillions: asNum(d["budget_millions"], 0),
      marketingMillions: asNum(d["marketing_millions"], 0),
      finalRetentionPct: asNum(d["final_retention_pct"], 0),
      averageRetentionPct: asNum(d["average_retention_pct"], 0),
      renewable: asBool(d["renewable"]),
      renewalChance: optionalPct(d["renewal_chance"]),
      renewed: asBool(d["renewed"]),
      marketingRequested: asBool(d["marketing_push_requested"]),
      marketingHonored: asBool(d["marketing_push_honored"]),
      merchandisingSharePct: optionalPct(d["merchandising_share_pct"]),
    };
  }
  return {
    isSeries: false,
    requestedRelease: asStr(d["requested_release"], "a release"),
    releaseLabel: asStr(d["release_label"], "a release"),
    studioOverruled: asBool(d["studio_overruled"]),
    studioName: asStr(d["studio_name"], "The studio"),
    criticBand: asStr(d["critic_band"]),
    audienceBand: asStr(d["audience_band"]),
    performanceBand: asStr(d["performance_band"]),
    roiBand: asStr(d["roi_band"]),
    ratingBand: asStr(d["rating_band"]),
    ratingCutForced: asBool(d["rating_cut_forced"]),
    ratingStudioPressure: asBool(d["rating_studio_pressure"]),
    marketingRequested: asBool(d["marketing_push_requested"]),
    marketingHonored: asBool(d["marketing_push_honored"]),
    grossMillions: asNum(d["gross_millions"], 0),
    budgetMillions: asNum(d["budget_millions"], 0),
    marketingMillions: asNum(d["marketing_millions"], 0),
    weeklyGross: asList(d["weekly_gross"]).map((v) => asNum(v, 0)),
    directorNoteChoice: asNum(d["director_note_choice"], 0),
    franchiseInstallment: asNum(d["franchise_installment"], 0),
    boxOfficeBonusMillions: asNum(d["box_office_bonus_millions"], 0),
    merchandisingSharePct: optionalPct(d["merchandising_share_pct"]),
    festivalSalePending: asBool(d["festival_sale_pending"]),
    expectedReleaseYear: optionalPct(d["expected_release_year"]),
    streamingBuyer: asNullableStr(d["streaming_buyer"]),
    festivalBuyer: asNullableStr(d["festival_buyer"]),
    // Not reported by the engine today (career.py computes it and choose_release drops it). A
    // stated `false` rather than an absent key, so the render is total either way.
    isLandmark: asBool(d["is_landmark"]),
  };
}

/* ---- awards (06 §Awards) ------------------------------------------------------------------------------ */

export interface AwardCategoryVm {
  key: string;
  name: string;
  read: string;
}

export function awardCategories(
  raw: unknown,
  table: Record<string, { name: string; read: string }>,
): AwardCategoryVm[] {
  return asList(raw)
    .map((v) => asStr(v))
    .filter(Boolean)
    .map((key) => ({
      key,
      name: table[key]?.name ?? key.replace(/_/g, " "),
      read: table[key]?.read ?? "",
    }));
}

export interface AwardResultVm {
  won: boolean;
  nominated: boolean;
  category: string;
  narrativeBonus: boolean;
  fraudCaught: boolean;
  /** The single Standing meter a win moves, as an engine key. Rendered as a consequence. */
  bonusMeter: string | null;
  spentMillions: number;
}

export function awardResultVm(raw: unknown): AwardResultVm {
  const d = asDict(raw);
  const won = asBool(d["won"]);
  return {
    won,
    nominated: asBool(d["nominated"], won),
    category: asStr(d["category"]),
    narrativeBonus: asBool(d["narrative_bonus"]),
    fraudCaught: asBool(d["fraud_caught"]),
    bonusMeter: asNullableStr(d["win_bonus_meter"]),
    spentMillions: asNum(d["spend_millions"], 0),
  };
}

/* ---- franchise ------------------------------------------------------------------------------------------ */

export interface FranchiseVm {
  id: string;
  installmentNumber: number;
  isLead: boolean;
  exitType: string | null;
  exitYear: number | null;
  live: boolean;
}

export function franchises(raw: unknown): FranchiseVm[] {
  return asDictList(raw).map((d) => ({
    id: asStr(d["id"], "a franchise"),
    installmentNumber: asNum(d["installment_number"], 1),
    isLead: asBool(d["is_lead"], true),
    exitType: asNullableStr(d["exit_type"]),
    exitYear: optionalPct(d["exit_year"]),
    live: asBool(d["live"], true),
  }));
}

/* ---- small shared formatting ------------------------------------------------------------------------------ */

export function pct(value: number): string {
  return `${Math.round(value)}%`;
}
