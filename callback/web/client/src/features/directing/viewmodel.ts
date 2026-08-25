// web-design/09-directing.md — the directing feature's view models.
//
// 08 §5.2 — view models are EXPLICIT AND TOTAL. Every builder below is a pure function with a
// declared interface: hand it a dict missing half its keys and it produces a STATED FALLBACK, not
// `undefined` reaching a render. That is the whole point — the recurring bug class in the old
// client was a shared renderer silently dropping a field.
//
// This module is pure. It takes already-fetched Session data as parameters. It does not fetch
// (17 §4), and it imports nothing from api/ or state/.
import {
  asBool,
  asDict,
  asDictList,
  asNullableStr,
  asNum,
  asPairs,
  asStr,
} from "../contract";
import { MOMENTUM_ORDER, momentumRank } from "../../ui/bands";
import { CARD, FINAL_CUT } from "../../copy/directing";
import { personName } from "../../copy/names";

/* ---- flow state (17 §1.3) --------------------------------------------------------------------- */

/**
 * The pitch's five steps, client-authoritative because the engine has no notion of a half-made
 * pitch — `start_directing_project()` takes all eight parameters at once.
 *
 * BOUNDED BY CONSTRUCTION: nine scalar fields, no collections, no growth path. `step` is a literal
 * union so an unbounded step counter is a type error rather than a runtime surprise. The object
 * dies when the pitch is submitted or abandoned (08 §4.4 — a flow with an unbounded field is a
 * defect).
 */
export interface PitchFlow {
  step: 1 | 2 | 3 | 4 | 5;
  what: "original" | "new_property" | "franchise";
  franchiseId: string | null;
  genre: string | null;
  secondaryGenre: string | null;
  isAnimation: boolean;
  budgetTier: string | null;
  selfFinanced: boolean;
  castDecision: string | null;
}

export function emptyPitchFlow(): PitchFlow {
  return {
    step: 1,
    what: "original",
    franchiseId: null,
    genre: null,
    secondaryGenre: null,
    isAnimation: false,
    budgetTier: null,
    selfFinanced: false,
    castDecision: null,
  };
}

/**
 * One dev action being assembled: which project, which action, and the modifiers that action reads.
 *
 * BOUNDED BY CONSTRUCTION: eight scalar fields, one per modifier axis the engine actually exposes
 * (`choose_rewrite_intensity`, `choose_attach_star_target`, `choose_adaptation_source_type` +
 * `choose_adaptation_licensing_fraction`, `choose_self_finance_stance`, `choose_favour_size`).
 * Adding a modifier means adding a field here and an axis in MODIFIER_AXES — never a growing map.
 * The object dies when `advance_directing` returns.
 */
export interface ActionFlow {
  projectIndex: number;
  action: string | null;
  rewriteIntensity: string | null;
  attachNpcId: string | null;
  attachType: string | null;
  adaptationSourceType: string | null;
  licensingFraction: number | null;
  selfFinanceStance: string | null;
  favourSize: string | null;
}

export function emptyActionFlow(projectIndex: number): ActionFlow {
  return {
    projectIndex,
    action: null,
    rewriteIntensity: null,
    attachNpcId: null,
    attachType: null,
    adaptationSourceType: null,
    licensingFraction: null,
    selfFinanceStance: null,
    favourSize: null,
  };
}

/** Which modifier axes each action carries. Six sets across ten actions (09 §5); the other four
 *  actions go straight from the action screen to the result. */
export type ModifierAxis =
  | "rewrite_intensity"
  | "attach_target"
  | "attach_type"
  | "adaptation_source"
  | "licensing_fraction"
  | "self_finance_stance"
  | "favour_size";

export const MODIFIER_AXES: Record<string, ModifierAxis[]> = {
  rewrite: ["rewrite_intensity"],
  attach_star: ["attach_target", "attach_type"],
  option_adaptation: ["adaptation_source", "licensing_fraction"],
  self_finance: ["self_finance_stance"],
  call_in_favour: ["favour_size"],
};

export function axesFor(action: string | null): ModifierAxis[] {
  if (!action) return [];
  return MODIFIER_AXES[action] ?? [];
}

/** True once every axis the chosen action needs has an answer. Client-side validation, so the
 *  "Do it" button is never a dead click (01 rule 2 — Ability). */
export function modifiersComplete(flow: ActionFlow): boolean {
  return axesFor(flow.action).every((axis) => {
    switch (axis) {
      case "rewrite_intensity":
        return flow.rewriteIntensity !== null;
      // Always satisfied: a null npc id is a real answer here, not a missing one — it is the
      // cold-approach option the engine offers first.
      case "attach_target":
        return true;
      case "attach_type":
        return flow.attachType !== null;
      case "adaptation_source":
        return flow.adaptationSourceType !== null;
      case "licensing_fraction":
        return flow.licensingFraction !== null;
      case "self_finance_stance":
        return flow.selfFinanceStance !== null;
      case "favour_size":
        return flow.favourSize !== null;
    }
  });
}

/* ---- the slate (09 §4) ------------------------------------------------------------------------ */

/** Momentum bands, strongest first. Sorting within a group runs off this (09 §4 — sort by momentum
 *  descending), and the order itself lives in ui/bands.ts with every other band fact (08 §5.3).
 *  Re-exported so the rest of this module reads as one vocabulary. */
export { MOMENTUM_ORDER, momentumRank };

/** 09 §4 — "talent walks". Past this many quarters an attachment reads as aging off, which is the
 *  signal "reassure talent" exists to buy down. A client threshold for emphasis only; the engine
 *  owns whether anyone actually leaves. */
export const ATTACHMENT_AGING_QUARTERS = 3;

export interface AttachmentVm {
  id: string;
  type: string;
  quartersAttached: number;
  line: string;
  aging: boolean;
}

export type ProjectGroup = "development" | "shooting" | "resolved";

export interface ProjectCardVm {
  index: number;
  title: string;
  genreLine: string;
  budgetLine: string;
  momentumBand: string;
  momentumRank: number;
  scriptReadLine: string;
  bankabilityLine: string;
  attachments: AttachmentVm[];
  oldestAttachmentQuarters: number;
  hasAgingAttachment: boolean;
  quartersInDev: number;
  devLine: string;
  shooting: boolean;
  quartersRemainingInShoot: number | null;
  shootLine: string;
  frozen: boolean;
  dead: boolean;
  selfFinanced: boolean;
  isAnimation: boolean;
  group: ProjectGroup;
  /** 09 §4 — the escalation the player needs: fading, with people waiting on it. */
  urgent: boolean;
  stateLines: string[];
  feeSharePct: number | null;
  visualStyle: string | null;
  tonalRegister: string | null;
  thematicFocus: string | null;
  isRegisterBreak: boolean;
}

function bankabilityLine(raw: unknown, selfFinanced: boolean): string {
  // The engine returns None for a self-financed or for-hire project — neither ever rolls against a
  // studio's greenlight probability. 09 §4: say "not applicable", never leave it blank.
  if (typeof raw !== "number" || !Number.isFinite(raw)) return CARD.bankabilityNotApplicable;
  if (selfFinanced) return CARD.bankabilityNotApplicable;
  if (raw >= 1.15) return CARD.bankabilityGood;
  if (raw >= 0.95) return CARD.bankabilityEven;
  return CARD.bankabilityThin;
}

function attachmentVm(d: Record<string, unknown>): AttachmentVm {
  const id = asStr(d["id"], "Someone");
  // The engine sends the npc id; 02's ledger puts the id -> name lift on this side of the seam.
  const name = personName(id);
  const quarters = asNum(d["quarters_attached"], 0);
  const aging = quarters >= ATTACHMENT_AGING_QUARTERS;
  return {
    id,
    type: asStr(d["type"], "attached"),
    quartersAttached: quarters,
    line: aging ? CARD.attachmentAging(name, quarters) : CARD.attachmentAge(name, quarters),
    aging,
  };
}

export function projectCardVm(raw: unknown, fallbackIndex = 0): ProjectCardVm {
  const d = asDict(raw);
  const index = asNum(d["index"], fallbackIndex);
  const genre = asStr(d["genre"], "untitled");
  const secondary = asNullableStr(d["secondary_genre"]);
  const isAnimation = asBool(d["is_animation"]);
  const selfFinanced = asBool(d["self_financed"]);
  const frozen = asBool(d["frozen"]);
  const shooting = asBool(d["shooting"]);
  const resolved = asBool(d["resolved"]);
  const momentumBand = asStr(d["momentum_band"], "building");
  const dead = asBool(d["dead"], momentumBand.toLowerCase().trim() === "dead");
  const scriptBand = asStr(d["script_quality_read"]);
  const quartersInDev = asNum(d["quarters_in_dev"], 0);
  const shootLeftRaw = d["quarters_remaining_in_shoot"];
  const shootLeft = typeof shootLeftRaw === "number" && Number.isFinite(shootLeftRaw) ? shootLeftRaw : null;
  const attachments = asDictList(d["attachments"]).map(attachmentVm);
  const oldest = attachments.reduce((n, a) => Math.max(n, a.quartersAttached), 0);
  const hasAging = attachments.some((a) => a.aging);
  const budget = asNum(d["budget_ask"], 0);
  const feeRaw = d["fee_share_pct"];

  const group: ProjectGroup = resolved ? "resolved" : shooting ? "shooting" : "development";

  const stateLines: string[] = [];
  if (frozen) stateLines.push(CARD.frozen);
  if (dead) stateLines.push(CARD.dead);
  if (selfFinanced) stateLines.push(CARD.selfFinanced);
  if (isAnimation) stateLines.push(CARD.animation);

  const cooling = momentumRank(momentumBand) >= momentumRank("fading");
  const urgent = cooling && hasAging && !frozen && !dead && !shooting;
  if (urgent) stateLines.push(CARD.urgent);

  const hybrid = secondary && secondary !== genre ? `${secondary} ${genre}` : genre;

  return {
    index,
    title: titleCase(hybrid),
    genreLine: titleCase(hybrid),
    budgetLine: CARD.budget(millions(budget)),
    momentumBand,
    momentumRank: momentumRank(momentumBand),
    scriptReadLine: scriptBand ? CARD.scriptRead(scriptBand) : CARD.scriptUnknown,
    bankabilityLine: bankabilityLine(d["bankability"], selfFinanced),
    attachments,
    oldestAttachmentQuarters: oldest,
    hasAgingAttachment: hasAging,
    quartersInDev,
    devLine: CARD.inDev(quartersInDev),
    shooting,
    quartersRemainingInShoot: shootLeft,
    shootLine: shootLeft === null ? CARD.shootLineUnknown : CARD.shootLine(shootLeft),
    frozen,
    dead,
    selfFinanced,
    isAnimation,
    group,
    urgent,
    stateLines,
    feeSharePct: typeof feeRaw === "number" && Number.isFinite(feeRaw) ? feeRaw : null,
    visualStyle: asNullableStr(d["visual_style"]),
    tonalRegister: asNullableStr(d["tonal_register"]),
    thematicFocus: asNullableStr(d["thematic_focus"]),
    isRegisterBreak: asBool(d["is_register_break"]),
  };
}

export interface SlateGroupVm {
  key: ProjectGroup;
  heading: string;
  projects: ProjectCardVm[];
}

export interface SlateVm {
  credits: number;
  standing: string;
  maxProjects: number;
  canStartNew: boolean;
  quartersLeft: number;
  quartersPerYear: number;
  legibilityBand: string;
  topVisual: string;
  topTonal: string;
  topThematic: string;
  lateStyle: boolean;
  projects: ProjectCardVm[];
  groups: SlateGroupVm[];
  isEmpty: boolean;
}

export function slateVm(raw: unknown, headings: Record<ProjectGroup, string>): SlateVm {
  const d = asDict(raw);
  const perYear = asNum(d["quarters_per_year"], 4);
  const spent = asNum(d["quarters_this_year"], 0);
  const projects = asDictList(d["projects"]).map((p, i) => projectCardVm(p, i));
  const order: ProjectGroup[] = ["development", "shooting", "resolved"];
  const groups = order
    .map((key) => ({
      key,
      heading: headings[key],
      // 09 §4 — momentum descending inside each group; the thing about to die floats to the top of
      // what is still alive, which is the triage decision made legible.
      projects: projects
        .filter((p) => p.group === key)
        .sort((a, b) => a.momentumRank - b.momentumRank || a.index - b.index),
    }))
    .filter((g) => g.projects.length > 0);

  return {
    credits: asNum(d["credits"], 0),
    standing: asStr(d["standing"]),
    maxProjects: asNum(d["max_projects"], 4),
    canStartNew: asBool(d["can_start_new_project"], projects.length < asNum(d["max_projects"], 4)),
    quartersLeft: Math.max(0, perYear - spent),
    quartersPerYear: perYear,
    legibilityBand: asStr(d["signature_legibility_band"]),
    topVisual: asStr(d["signature_top_visual_style"]),
    topTonal: asStr(d["signature_top_tonal_register"]),
    topThematic: asStr(d["signature_top_thematic_focus"]),
    lateStyle: asBool(d["late_style"]),
    projects,
    groups,
    isEmpty: projects.length === 0,
  };
}

/** One project off a slate read, by index. Returns null when it isn't there any more — the caller
 *  states that rather than rendering a blank card. */
export function projectAt(slate: SlateVm, index: number): ProjectCardVm | null {
  return slate.projects.find((p) => p.index === index) ?? null;
}

/* ---- the pitch (09 §3) ------------------------------------------------------------------------ */

export interface FranchiseOptionVm {
  id: string;
  genre: string;
  installmentNumber: number;
  yearsSinceLast: number;
  youDirectedTheLastOne: boolean;
  sub: string;
}

export function franchiseOptions(
  raw: unknown,
  sub: (installment: number, since: number) => string,
): FranchiseOptionVm[] {
  return asDictList(raw).map((d) => {
    const installment = asNum(d["installment_number"], 1);
    const since = asNum(d["years_since_last"], 0);
    return {
      id: asStr(d["id"]),
      genre: asStr(d["genre"], "untitled"),
      installmentNumber: installment,
      yearsSinceLast: since,
      youDirectedTheLastOne: asBool(d["you_directed_the_last_one"]),
      sub: sub(installment, since),
    };
  });
}

/* ---- building on your own back catalogue (09 §9) ------------------------------------------------
 * Two more answers to "what is it?", both of which turn films you already made into an input.
 * A spin-off is created outright (the parent's own indispensability seeds it); a reboot is a real
 * ask against how long the property has been cold and how big it once was. */

export interface SpinoffOptionVm {
  franchiseId: string;
  genre: string;
  indispensability: number;
  sub: string;
}

export function spinoffOptions(raw: unknown, sub: (genre: string) => string): SpinoffOptionVm[] {
  return asDictList(raw).map((d) => {
    const genre = asStr(d["genre"], "picture");
    return {
      franchiseId: asStr(d["franchise_id"]),
      genre,
      indispensability: asNum(d["indispensability"], 0),
      sub: sub(genre),
    };
  });
}

export interface RebootOptionVm {
  franchiseId: string;
  genre: string;
  yearsDormant: number;
  peakIndispensability: number;
  sub: string;
}

export function rebootOptions(
  raw: unknown,
  sub: (genre: string, years: number) => string,
): RebootOptionVm[] {
  return asDictList(raw).map((d) => {
    const genre = asStr(d["genre"], "picture");
    const years = asNum(d["years_dormant"], 0);
    return {
      franchiseId: asStr(d["franchise_id"]),
      genre,
      yearsDormant: years,
      peakIndispensability: asNum(d["peak_indispensability"], 0),
      sub: sub(genre, years),
    };
  });
}

/** `genre_demand_status()` — genre to its banded demand, as a lookup the genre grid can index.
 *  A map rather than a list because the caller already has the genre order it wants. */
export function genreDemand(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of asDictList(raw)) {
    const genre = asStr(d["genre"]);
    if (genre) out[genre] = asStr(d["demand_band"]);
  }
  return out;
}

export interface LabelledOption {
  key: string;
  label: string;
}

export function labelledOptions(raw: unknown): LabelledOption[] {
  return asPairs(raw);
}

/** `director_budget_tier_options()` already writes the tier's own range into its label
 *  ("Mid — ~$40M"), which is 09 §3's "show the range, not a fixed number". Passed through rather
 *  than re-worded, so the client can never disagree with the engine about what a tier costs. */
export interface BudgetTierVm {
  key: string;
  label: string;
  rangeNote: string;
}

export function budgetTiers(raw: unknown, rangeNote: string): BudgetTierVm[] {
  return asPairs(raw).map((p) => ({ key: p.key, label: p.label, rangeNote }));
}

export interface AttachTargetVm {
  id: string | null;
  label: string;
  relationship: string;
  bankability: number;
}

export function attachTargets(raw: unknown): AttachTargetVm[] {
  return asDictList(raw).map((d) => ({
    id: asNullableStr(d["id"]),
    label: asStr(d["label"], "Someone new"),
    relationship: asStr(d["relationship"], "stranger"),
    bankability: asNum(d["bankability"], 50),
  }));
}

/* ---- the dev action result (09 §5) ------------------------------------------------------------ */

export interface ActionResultVm {
  error: string;
  greenlit: boolean;
  resolved: boolean;
  shooting: boolean;
  quartersRemainingInShoot: number | null;
  dead: boolean;
  frozen: boolean;
  momentumBand: string;
  droppedAttachments: string[];
  attachmentAccepted: string | null;
  blockedOnMoney: boolean;
  shortfallMillions: number;
  adaptationCostMillions: number;
  favourSpent: number;
  limboOutcome: string | null;
  selfFinanceAcquired: boolean;
  selfFinanceReleasedFree: boolean;
  selfFinanceCostPaid: number;
  selfFinanceCouldNotAfford: boolean;
}

export function actionResultVm(raw: unknown): ActionResultVm {
  const d = asDict(raw);
  const shootLeft = d["quarters_remaining_in_shoot"];
  const shortfall = d["shortfall"];
  return {
    error: asStr(d["error"]),
    greenlit: asBool(d["greenlit"]),
    resolved: asBool(d["resolved"]),
    shooting: asBool(d["shooting"]),
    quartersRemainingInShoot:
      typeof shootLeft === "number" && Number.isFinite(shootLeft) ? shootLeft : null,
    dead: asBool(d["dead"]),
    frozen: asBool(d["frozen"]),
    momentumBand: asStr(d["momentum_band"]),
    droppedAttachments: asDictList(d["dropped_attachments"])
      .map((a) => asStr(a["id"] ?? a["attachment_id"]))
      .filter(Boolean)
      .concat(
        // The engine has emitted this as a list of bare ids in some paths; both shapes narrow to
        // the same list of names rather than one of them rendering as "[object Object]".
        (Array.isArray(d["dropped_attachments"]) ? d["dropped_attachments"] : [])
          .filter((v): v is string => typeof v === "string"),
      ),
    attachmentAccepted: asNullableStr(d["attachment_offer_accepted"]),
    blockedOnMoney: asBool(d["blocked_on_money"]),
    shortfallMillions: typeof shortfall === "number" && Number.isFinite(shortfall) ? shortfall : 0,
    adaptationCostMillions: asNum(d["adaptation_cost_added_to_budget"], 0),
    favourSpent: asNum(d["attach_star_favour_spent"], 0),
    limboOutcome: asNullableStr(d["limbo_outcome"]),
    selfFinanceAcquired: asBool(d["self_finance_acquired"]),
    selfFinanceReleasedFree: asBool(d["self_finance_released_free"]),
    selfFinanceCostPaid: asNum(d["self_finance_cost_paid"], 0),
    selfFinanceCouldNotAfford: asBool(d["self_finance_could_not_afford"]),
  };
}

/** 09 §5 / 01 rule 9 — the greenlight roll reads five real things. The engine doesn't hand back the
 *  five terms, so they are named from the reads the player already has on the card. Attribution
 *  from what is on screen beats a bare yes/no. */
export interface GreenlightFactorVm {
  label: string;
  read: string;
}

export function greenlightFactors(
  card: ProjectCardVm | null,
  slate: SlateVm,
  labels: Record<"package" | "difficulty" | "momentum" | "bankability" | "signature", string>,
  fallback: string,
): GreenlightFactorVm[] {
  const attachments = card?.attachments.length ?? 0;
  return [
    {
      label: labels.package,
      read:
        attachments === 0
          ? CARD.attachmentsNone
          : attachments === 1
            ? "One name attached."
            : `${attachments} names attached.`,
    },
    { label: labels.difficulty, read: card?.budgetLine ?? fallback },
    { label: labels.momentum, read: card?.momentumBand || fallback },
    { label: labels.bankability, read: card?.bankabilityLine ?? fallback },
    { label: labels.signature, read: slate.legibilityBand || fallback },
  ];
}

/* ---- final cut (09 §7.2) ---------------------------------------------------------------------- */

export interface FinalCutRouteVm {
  key: "prestige" | "streak" | "fee_cut";
  label: string;
  /** The bar, NAMED (12 Class C: locked ≠ hidden). */
  line: string;
  met: boolean;
  lockedReason: string | null;
}

export interface FinalCutVm {
  projectIndex: number;
  hasFinalCut: boolean;
  headline: string;
  routes: FinalCutRouteVm[];
  canTakeFeeCut: boolean;
  selfFinanced: boolean;
  overageWarning: string;
}

export function finalCutVm(raw: unknown, fallbackIndex = 0): FinalCutVm {
  const d = asDict(raw);
  const hasIt = asBool(d["has_final_cut"]);
  const route = asNullableStr(d["route"]);
  const prestigeBand = asStr(d["prestige_band"], "unremarkable");
  const prestigeMet = asBool(d["prestige_threshold_met"]);
  const streak = asNum(d["profitable_streak"], 0);
  const streakNeeded = asNum(d["profitable_streak_needed"], 0);
  const streakMet = streakNeeded > 0 && streak >= streakNeeded;
  const tookFeeCut = asBool(d["took_fee_cut"]);
  const selfFinanced = asBool(d["self_financed"]);
  const canTake = asBool(d["can_take_fee_cut"], !hasIt && !selfFinanced);

  const routes: FinalCutRouteVm[] = [
    {
      key: "prestige",
      label: FINAL_CUT.prestigeRoute,
      line: prestigeMet ? FINAL_CUT.prestigeMet(prestigeBand) : FINAL_CUT.prestigeShort(prestigeBand),
      met: prestigeMet,
      // Passive routes are never clickable — they are shown so the bar is visible, not offered.
      lockedReason: prestigeMet ? null : FINAL_CUT.prestigeShort(prestigeBand),
    },
    {
      key: "streak",
      label: FINAL_CUT.streakRoute,
      line: FINAL_CUT.streakLine(streak, streakNeeded),
      met: streakMet,
      lockedReason: streakMet ? null : FINAL_CUT.streakLine(streak, streakNeeded),
    },
    {
      key: "fee_cut",
      label: FINAL_CUT.feeCutRoute,
      line: FINAL_CUT.feeCutLine,
      met: tookFeeCut,
      lockedReason: canTake
        ? null
        : selfFinanced
          ? FINAL_CUT.feeCutSelfFinanced
          : FINAL_CUT.feeCutHaveIt,
    },
  ];

  return {
    projectIndex: asNum(d["project_index"], fallbackIndex),
    hasFinalCut: hasIt,
    headline: hasIt
      ? FINAL_CUT.hasIt(FINAL_CUT.routeLabels[route ?? ""] ?? "")
      : FINAL_CUT.title,
    routes,
    canTakeFeeCut: canTake,
    selfFinanced,
    overageWarning: asStr(d["overage_warning"], FINAL_CUT.overage),
  };
}

/* ---- the score (09 §7.3) ---------------------------------------------------------------------- */

export interface ScoreGenreVm {
  id: string;
  label: string;
  description: string;
}

export function scoreGenres(raw: unknown): ScoreGenreVm[] {
  return asDictList(raw).map((d) => {
    const id = asStr(d["id"]);
    return {
      id,
      label: asStr(d["label"], titleCase(id.replace(/_/g, "-"))),
      description: asStr(d["description"], "A sound for the film."),
    };
  });
}

export interface ComposerVm {
  id: number;
  name: string;
  tier: string;
  style: string;
  styleLabel: string;
  skillBand: string;
  salaryMillions: number;
  salaryLine: string;
  fitRead: string;
  affordable: boolean;
}

export function composerOptions(raw: unknown, salaryLine: (m: string) => string): ComposerVm[] {
  return asDictList(raw).map((d, i) => {
    const salary = asNum(d["salary_millions"], 0);
    const style = asStr(d["style"], "orchestral");
    return {
      id: asNum(d["id"], i),
      name: asStr(d["name"], "A composer"),
      tier: asStr(d["tier"], "indie"),
      style,
      styleLabel: asStr(d["style_label"], titleCase(style.replace(/_/g, "-"))),
      skillBand: asStr(d["skill_band"]),
      salaryMillions: salary,
      salaryLine: salaryLine(millions(salary)),
      fitRead: asStr(d["fit_read"], "no score genre chosen yet"),
      affordable: asBool(d["affordable"], true),
    };
  });
}

export interface HireComposerVm {
  composerName: string;
  scoreGenre: string;
  salaryMillions: number;
  fit: string;
  audienceRead: string;
  criticRead: string;
  needleDropsAvailable: number;
}

export function hireComposerVm(raw: unknown): HireComposerVm {
  const d = asDict(raw);
  return {
    composerName: asStr(d["composer_name"], "Your composer"),
    scoreGenre: asStr(d["score_genre"], "orchestral"),
    salaryMillions: asNum(d["salary_millions"], 0),
    fit: asStr(d["fit"], "not what this score is"),
    audienceRead: asStr(d["audience_read"], "neutral"),
    criticRead: asStr(d["critic_read"], "neutral"),
    needleDropsAvailable: asNum(d["needle_drops_available"], 0),
  };
}

export interface NeedleDropVm {
  projectIndex: number;
  scoreGenre: string | null;
  availableSlots: number;
  slotsUsed: number;
  slotsLeft: number;
  /** 12 Class C / spec §9 — when there are none, the reason is stated. Never blank. */
  reason: string;
  canSpend: boolean;
}

export function needleDropVm(raw: unknown, noneReason: string, fallbackIndex = 0): NeedleDropVm {
  const d = asDict(raw);
  const available = asNum(d["available_slots"], 0);
  const used = asNum(d["slots_used"], 0);
  const left = asNum(d["slots_left"], Math.max(0, available - used));
  const genre = asNullableStr(d["score_genre"]);
  const reason = asStr(d["reason"]);
  return {
    projectIndex: asNum(d["project_index"], fallbackIndex),
    scoreGenre: genre,
    availableSlots: available,
    slotsUsed: used,
    slotsLeft: left,
    reason: reason || (left <= 0 ? noneReason : ""),
    canSpend: left > 0,
  };
}

/* ---- the edit (09 §7.2) ----------------------------------------------------------------------- */

export interface EditOutcomeVm {
  title: string;
  /** One of "You had it." / "You fought for it." / "They took it." — never a bare result. */
  headline: string;
  attribution: string;
  reshot: boolean;
  reshotNote: string;
  hadFinalCut: boolean;
  contested: boolean;
  overageStrippedIt: boolean;
  tookFeeCut: boolean;
}

export function editOutcomeVm(raw: unknown): EditOutcomeVm | null {
  if (raw === null || raw === undefined) return null;
  const d = asDict(raw);
  if (Object.keys(d).length === 0) return null;
  const hadIt = asBool(d["had_final_cut"]);
  const contested = asBool(d["contested"]);
  return {
    title: asStr(d["title"], "The film"),
    headline: asStr(d["headline"], hadIt ? "You had it." : contested ? "You fought for it." : "They took it."),
    attribution: asStr(d["attribution"], "Nobody wrote down why."),
    reshot: asBool(d["reshot"]),
    reshotNote: asStr(d["reshot_note"]),
    hadFinalCut: hadIt,
    contested,
    overageStrippedIt: asBool(d["overage_stripped_it"]),
    tookFeeCut: asBool(d["took_fee_cut"]),
  };
}

/* ---- release, hire, expansion, awards ---------------------------------------------------------- */

export interface HireOfferVm {
  genre: string;
  budgetMillions: number;
  studioName: string;
  termsLine: string;
}

export function hireOfferVm(
  raw: unknown,
  terms: (studio: string, genre: string, budget: string) => string,
): HireOfferVm | null {
  if (raw === null || raw === undefined) return null;
  const d = asDict(raw);
  if (Object.keys(d).length === 0) return null;
  const genre = asStr(d["genre"], "untitled");
  const budget = asNum(d["budget_millions"], 0);
  const studio = asStr(d["studio_name"], "A studio");
  return {
    genre,
    budgetMillions: budget,
    studioName: studio,
    termsLine: terms(studio, genre, millions(budget)),
  };
}

export interface ExpansionVm {
  granted: boolean;
  studioName: string;
  extraGrossMillions: number;
  extraMarketingMillions: number;
}

export function expansionVm(raw: unknown): ExpansionVm {
  const d = asDict(raw);
  return {
    granted: asBool(d["granted"]),
    studioName: asStr(d["studio_name"], "The studio"),
    extraGrossMillions: asNum(d["extra_gross_millions"], 0),
    extraMarketingMillions: asNum(d["extra_marketing_millions"], 0),
  };
}

export interface DealVm {
  available: boolean;
  feeSharePct: number | null;
  backendAvailable: boolean;
}

export function dealVm(
  available: boolean,
  backendAvailable: boolean,
  card: ProjectCardVm | null,
): DealVm {
  return {
    available,
    feeSharePct: card?.feeSharePct ?? null,
    backendAvailable,
  };
}

/** The result of any of the engine's "ask" methods that answer {granted, landed, message, ...}.
 *  01 rule 10 — the ask and what actually happened are reported separately. */
export interface AskOutcomeVm {
  granted: boolean;
  landed: boolean;
  message: string;
  feeSharePct: number | null;
  bonusType: string | null;
  bonusSharePct: number | null;
}

export function askOutcomeVm(raw: unknown, refusedMessage: string): AskOutcomeVm {
  const d = asDict(raw);
  const granted = asBool(d["granted"]);
  const fee = d["fee_share_pct"];
  const bonus = d["bonus_share_pct"];
  return {
    granted,
    landed: asBool(d["landed"], granted),
    message: asStr(d["message"], granted ? "" : refusedMessage),
    feeSharePct: typeof fee === "number" && Number.isFinite(fee) ? fee : null,
    bonusType: asNullableStr(d["bonus_type"]),
    bonusSharePct: typeof bonus === "number" && Number.isFinite(bonus) ? bonus : null,
  };
}

/* ---- small shared formatting ------------------------------------------------------------------ */

export function titleCase(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Money, written the way the game talks about it. Kept here rather than imported from ui/ so this
 *  module stays a pure data layer with no component dependency. */
export function millions(m: number): string {
  if (!Number.isFinite(m)) return "—";
  if (Math.abs(m) >= 1000) return `$${(m / 1000).toFixed(1)}B`;
  if (Math.abs(m) >= 1) return `$${m.toFixed(1)}M`;
  return `$${Math.round(m * 1000)}K`;
}
