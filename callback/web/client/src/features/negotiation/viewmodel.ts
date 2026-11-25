// web-design/05-negotiation.md — the negotiation's view models.
//
// 08 §5.2 — view models are EXPLICIT AND TOTAL. Every builder here is a pure function with a
// declared interface; handed a dict missing keys it produces a stated fallback, never `undefined`
// reaching a render. Nothing in this module fetches (17 §4).
import { asBool, asDict, asDictList, asNum, asPairs, asStr } from "../contract";
import {
  BONUS_TYPE_COPY,
  ISSUE_COPY,
  LOCKED_FALLBACK,
  POSTURE_COPY,
  STANCE_COPY,
  moneyOutcomeLine,
} from "../../copy/negotiation";

/* ---- the fee math, mirrored exactly ---------------------------------------------------------- */

/** leverage/approvals.py — `fee_after_approvals` charges a flat 30% of fee per approval, capped at
 *  85%, and `choose_deal` takes approvals as the pair {script, costar}. So the real cost of saying
 *  yes to approvals is 60% of the fee, not a rounding error — which is precisely why 05 says the
 *  live panel IS the mechanic. These constants exist so the panel shows the engine's number, not a
 *  plausible one; if the engine's discount moves, this is the one line that follows it. */
export const FEE_DISCOUNT_PER_APPROVAL = 0.3;
export const FEE_DISCOUNT_CAP = 0.85;
export const APPROVALS_TAKEN = 2; // choose_deal() sets frozenset({"script", "costar"})

export function feeAfterApprovals(fee: number, approvalCount: number): number {
  const discount = Math.min(FEE_DISCOUNT_CAP, FEE_DISCOUNT_PER_APPROVAL * Math.max(0, approvalCount));
  return fee * (1 - discount);
}

/* ---- flow state ------------------------------------------------------------------------------ */

/** 17 §1.3 — the deal's flow state. Dies at choose_deal(). Three fields, fixed: bounded by
 *  construction, never keyed by anything that accumulates. */
export interface DealFlow {
  approvals: boolean;
  /** The chosen box-office bonus shape, or null for none. One of `box_office_bonus_type_options()`. */
  bonusType: string | null;
  merchandising: boolean;
  /** Which line moved last, so the panel can tint it and settle (16). */
  lastChanged: string | null;
}

export function emptyDealFlow(): DealFlow {
  return { approvals: false, bonusType: null, merchandising: false, lastChanged: null };
}

/* ---- beat 1: the money ----------------------------------------------------------------------- */

export interface StanceOption {
  key: string;
  label: string;
  read: string;
}

export interface NegotiationMoneyVm {
  index: number;
  studioName: string;
  studioTagline: string;
  /** Engine band strings — ui/bands.ts owns their tone and label (08 §5.3). */
  trustBand: string;
  leverageBand: string;
  quotedFeeMillions: number;
  alreadyNegotiated: boolean;
  isFranchise: boolean;
  installmentNumber: number;
  stances: StanceOption[];
}

export function moneyVm(rawContext: unknown, rawStances: unknown, fallbackIndex = 0): NegotiationMoneyVm {
  const c = asDict(rawContext);
  const stances = asPairs(rawStances).map((p) => {
    const written = STANCE_COPY[p.key];
    return {
      key: p.key,
      // A stance the engine adds later renders with the engine's own label rather than blank.
      label: written?.label ?? p.label,
      read: written?.read ?? p.label,
    };
  });
  return {
    index: asNum(c["index"], fallbackIndex),
    studioName: asStr(c["studio_name"], "The studio"),
    studioTagline: asStr(c["studio_tagline"]),
    trustBand: asStr(c["trust_band"], "neutral"),
    leverageBand: asStr(c["leverage_band"]),
    quotedFeeMillions: asNum(c["fee_millions"]),
    alreadyNegotiated: asBool(c["already_negotiated"]),
    isFranchise: asBool(c["is_franchise"]),
    installmentNumber: asNum(c["installment_number"]),
    stances,
  };
}

export interface NegotiationMoneyOutcomeVm {
  landed: boolean;
  stance: string;
  feeMillions: number;
  quotedFeeMillions: number;
  /** The engine's own one-liner, kept verbatim — it names the studio. */
  engineMessage: string;
  /** The written outcome line (18 §4.3). */
  line: string;
  /** Signed movement against the opening quote, for the panel. */
  deltaMillions: number;
}

export function moneyOutcomeVm(raw: unknown, stance: string, quotedFeeMillions: number): NegotiationMoneyOutcomeVm {
  const r = asDict(raw);
  const landed = asBool(r["landed"], false);
  const fee = asNum(r["fee_millions"]);
  return {
    landed,
    stance,
    feeMillions: fee,
    quotedFeeMillions,
    engineMessage: asStr(r["message"]),
    line: moneyOutcomeLine(stance, landed),
    deltaMillions: landed ? fee - quotedFeeMillions : 0,
  };
}

/* ---- beat 2: the terms ----------------------------------------------------------------------- */

export interface DealSubOption {
  key: string;
  label: string;
  read: string;
  met: boolean;
}

export interface DealIssue {
  key: string;
  label: string;
  detail: string;
  met: boolean;
  /** Non-empty ONLY when `met` is false — the card renders it as its lockedReason (12, Class C). */
  blockedReason: string;
  standingBand: string;
  subOptions: DealSubOption[];
}

/** `deal_issue_options()` → the legal-moves list. An issue with `met: false` still comes through:
 *  locked is not hidden, and the bar has to be named. */
export function dealIssues(raw: unknown): DealIssue[] {
  return asDictList(raw).map((d) => {
    const key = asStr(d["key"]);
    const written = ISSUE_COPY[key];
    const met = asBool(d["met"]);
    return {
      key,
      label: written?.label ?? asStr(d["label"], key),
      detail: written?.read ?? asStr(d["detail"]),
      met,
      blockedReason: met ? "" : asStr(d["blocked_reason"]) || LOCKED_FALLBACK,
      standingBand: asStr(d["standing_score_band"]),
      subOptions: asDictList(d["sub_options"]).map((s) => {
        const sk = asStr(s["key"]);
        const sw = BONUS_TYPE_COPY[sk];
        return {
          key: sk,
          label: sw?.label ?? asStr(s["label"], sk),
          read: sw?.read ?? asStr(s["label"]),
          met: asBool(s["met"]),
        };
      }),
    };
  });
}

export interface FeeLine {
  key: string;
  label: string;
  /** Already formatted money, or a sentence for a line that has no number yet. */
  value: string;
  tone: "neutral" | "good" | "bad";
  changed: boolean;
}

export interface NegotiationTermsVm {
  feeOnTableMillions: number;
  walkWithMillions: number;
  approvalsCostMillions: number;
  issues: DealIssue[];
  lines: FeeLine[];
  /** The bonus/merch sentence under the rule, when either is taken. Empty when neither is. */
  extras: string[];
  anythingTaken: boolean;
}

/** The live panel. Every ask moves the same number, and this is where that is computed — one pure
 *  function, so a test can assert the trade rather than a screenshot of it. */
export function termsVm(
  feeOnTableMillions: number,
  issues: DealIssue[],
  flow: DealFlow,
  money: (m: number) => string,
): NegotiationTermsVm {
  const fee = Number.isFinite(feeOnTableMillions) ? feeOnTableMillions : 0;
  const approvalsIssue = issues.find((i) => i.key === "approvals");
  const takeApprovals = flow.approvals && Boolean(approvalsIssue?.met);
  const walkWith = takeApprovals ? feeAfterApprovals(fee, APPROVALS_TAKEN) : fee;
  const approvalsCost = fee - walkWith;

  const lines: FeeLine[] = [
    { key: "fee", label: "Fee on the table", value: money(fee), tone: "neutral", changed: false },
  ];
  if (takeApprovals) {
    lines.push({
      key: "approvals",
      label: "Script & co-star approval",
      value: money(approvalsCost),
      tone: "bad",
      changed: flow.lastChanged === "approvals",
    });
  }
  lines.push({
    key: "walk",
    label: "You walk with",
    value: money(walkWith),
    tone: "neutral",
    changed: flow.lastChanged === "approvals",
  });

  const extras: string[] = [];
  const bonusIssue = issues.find((i) => i.key === "box_office_bonus");
  const chosenBonus = flow.bonusType
    ? bonusIssue?.subOptions.find((s) => s.key === flow.bonusType && s.met)
    : undefined;
  if (chosenBonus) {
    // The share itself is rolled by the engine at choose_deal() and scales with leverage — the
    // client must not guess it, so the line says what the deal IS, not what it will pay.
    extras.push(`Plus ${chosenBonus.label.toLowerCase()}: ${chosenBonus.read}`);
  }
  const merchIssue = issues.find((i) => i.key === "merchandising");
  if (flow.merchandising && merchIssue?.met) {
    extras.push(`Plus ${merchIssue.label.toLowerCase()}: ${merchIssue.detail}`);
  }

  return {
    feeOnTableMillions: fee,
    walkWithMillions: walkWith,
    approvalsCostMillions: approvalsCost,
    issues,
    lines,
    extras,
    anythingTaken: takeApprovals || Boolean(chosenBonus) || (flow.merchandising && Boolean(merchIssue?.met)),
  };
}

/* ---- the multi-picture deal ------------------------------------------------------------------ */

export interface MultiPictureVm {
  studioName: string;
  films: number;
  perFilmMillions: number;
  totalMillions: number;
}

export function multiPictureVm(raw: unknown, fallbackFilms: number): MultiPictureVm {
  const d = asDict(raw);
  return {
    studioName: asStr(d["studio_name"], "The studio"),
    films: asNum(d["films"], fallbackFilms),
    perFilmMillions: asNum(d["per_film_budget_millions"]),
    totalMillions: asNum(d["total_value_millions"]),
  };
}

/* ---- the holdout ----------------------------------------------------------------------------- */

export interface PostureOption {
  key: string;
  label: string;
  read: string;
}

export interface HoldoutVm {
  franchiseGenre: string;
  studioName: string;
  installments: number;
  postures: PostureOption[];
}

/** The franchise you're currently the lead of — `franchise_status()` has no "the one this role
 *  belongs to" flag, so the caller may name it; otherwise the first one you still lead is used,
 *  and an empty list degrades to stated blanks rather than a crash. */
export function holdoutVm(rawFranchises: unknown, rawPostures: unknown, franchiseId?: string): HoldoutVm {
  const all = asDictList(rawFranchises);
  const mine =
    (franchiseId ? all.find((f) => asStr(f["id"]) === franchiseId) : undefined) ??
    all.find((f) => asBool(f["you_are_current_lead"])) ??
    {};
  return {
    franchiseGenre: asStr(mine["genre"], "the franchise"),
    studioName: asStr(mine["studio_name"], "The studio"),
    installments: asNum(mine["installments"]),
    postures: asPairs(rawPostures).map((p) => ({
      key: p.key,
      label: p.label,
      read: POSTURE_COPY[p.key] ?? p.label,
    })),
  };
}

export type HoldoutResultKind = "paid" | "countered" | "recast" | "refused";

export interface HoldoutOutcomeVm {
  kind: HoldoutResultKind;
  raiseMultiplier: number;
  proceeds: boolean;
  notorietyDelta: number;
  exitType: string;
}

/** `Session.request_holdout` returns paid / recast / raise_multiplier / proceeds / notoriety_delta
 *  / exit_type. E8's counter-offer exists in `leverage.indispensability.resolve_holdout`
 *  (`HoldoutResult.countered`) but the façade does not forward the flag, so it is inferred from the
 *  shape the counter branch alone produces: nobody paid, nobody was recast, and the multiplier is
 *  still above 1.0. If the façade starts sending `countered`, that wins. */
export function holdoutOutcomeVm(raw: unknown): HoldoutOutcomeVm {
  const r = asDict(raw);
  const paid = asBool(r["paid"]);
  const recast = asBool(r["recast"]);
  const raiseMultiplier = asNum(r["raise_multiplier"], 1);
  const flagged = asBool(r["countered"]);
  const countered = flagged || (!paid && !recast && raiseMultiplier > 1.0);
  const kind: HoldoutResultKind = paid ? "paid" : recast ? "recast" : countered ? "countered" : "refused";
  return {
    kind,
    raiseMultiplier,
    proceeds: asBool(r["proceeds"], !recast),
    notorietyDelta: asNum(r["notoriety_delta"]),
    exitType: asStr(r["exit_type"]),
  };
}
