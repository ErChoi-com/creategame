// web-design/08-frontend-architecture.md §6 — COPY IS DATA, NOT MARKUP.
//
// 05-negotiation.md — the deal used to read as a permissions screen: four checkboxes you either
// qualified for or didn't, taken for free if you did. The engine never worked that way
// (`fee_after_approvals` has always charged you for approvals), so most of the work here is copy
// that finally says out loud what the math already does.
//
// Voice (18 §1): second person, present tense. Two beats and a turn. Never name a stat. The one
// exception is a mechanical gate, which is plain and boring on purpose.

export const NEGOTIATION = {
  money: {
    eyebrow: "The money",
    title: "What it pays",
    lede: "Nothing is signed. This is the number they said first.",
    quoteLabel: "They're saying",
    unknownLine: "What you don't know is where they actually stop. Nobody tells you that.",
  },
  moneyOutcome: {
    eyebrow: "The money",
    title: "",
  },
  terms: {
    eyebrow: "The terms",
    title: "What else you want",
    // The whole redesign in one sentence: it is one pot, and every ask comes out of it.
    lede: "You're in. Everything below comes out of the same number.",
    feeLabel: "Fee on the table",
    approvalsLabel: "Script & co-star approval",
    walkLabel: "You walk with",
    confirm: "Sign it",
    bonusHeading: "Bonus",
    nothingElse: "Nothing else. You take the money.",
  },
  multiPicture: {
    eyebrow: "The long deal",
    title: "Several pictures, one signature",
    lede: "A floor under you for years. Those years are spoken for.",
    forLabel: "Guaranteed, per film",
    totalLabel: "Across the whole deal",
    // Stated BEFORE signing, not only on the way out (05, "The multi-picture deal").
    breakWarning: "Walking away early is a real exit. The town hears about it, and they remember.",
    sign: "Sign it",
    decline: "Stay free",
  },
  holdout: {
    eyebrow: "The holdout",
    title: "You don't show up until they pay",
    // 05 — framed as what it actually is.
    lede: "You are betting how badly they need you against how much they'd rather replace you.",
    unknownLine: "You will not know which it was until the call comes.",
    walkAway: "Report to work",
  },
  holdoutOutcome: {
    eyebrow: "The holdout",
    title: "",
  },
} as const;

/* ---- the three stances (18 §4.1 — the single most important honesty fix) --------------------- */

/** The engine's `negotiate_fee_outcome`: `counter` is floored at 1.0 and carries no withdrawal
 *  risk, and no client has ever said so — which left players taking `accept` for safety they never
 *  needed. Keyed by the engine's own stance key; a stance the engine adds later falls back to the
 *  label it ships with. */
export const STANCE_COPY: Record<string, { label: string; read: string }> = {
  accept: {
    label: "Take it.",
    read: "No risk. They'll remember you were easy about it.",
  },
  counter: {
    label: "Ask for more.",
    read: "There's no version of this where asking costs you.",
  },
  push: {
    label: "Push hard.",
    read: "Real money, if your leverage backs it. They can walk if it doesn't.",
  },
};

/* ---- fee outcomes (18 §4.3) ------------------------------------------------------------------ */

export const MONEY_OUTCOME = {
  accepted: "Done. Nobody had to think about it.",
  countered: "They meet you partway.",
  pushed: "They pay up. Somebody upstairs sighed.",
  withdrawn: "They pull the offer rather than pay it.",
} as const;

export function moneyOutcomeLine(stance: string, landed: boolean): string {
  if (!landed) return MONEY_OUTCOME.withdrawn;
  if (stance === "push") return MONEY_OUTCOME.pushed;
  if (stance === "counter") return MONEY_OUTCOME.countered;
  return MONEY_OUTCOME.accepted;
}

export const MONEY_ACTIONS = {
  accept: "Take the part",
  walk: "Walk away",
  continue: "Back to the board",
} as const;

/* ---- the issues (18 §4.4 — every issue names what it costs) ---------------------------------- */

/** Keyed by `deal_issue_options()`'s own keys. The engine ships a label and a detail with each
 *  issue; these are the written versions, and an issue the engine adds later renders with its own
 *  strings rather than vanishing. */
export const ISSUE_COPY: Record<string, { label: string; read: string }> = {
  approvals: {
    label: "Script and co-star approval",
    read: "Comes out of the fee. Buys you a say in what you're actually in.",
  },
  box_office_bonus: {
    label: "A share of what it makes",
    read: "Costs you nothing up front. It may also be worth nothing.",
  },
  merchandising: {
    label: "Merchandising",
    read: "A royalty that outlives the film.",
  },
};

/** The two shapes a box-office bonus takes (`box_office_bonus_type_options()`). */
export const BONUS_TYPE_COPY: Record<string, { label: string; read: string }> = {
  net_points: {
    label: "Net points",
    read: "Nothing until they've made their money back. Then a real share.",
  },
  first_dollar_gross: {
    label: "First-dollar gross",
    read: "Paid from the first ticket, profit or not. They hate giving this.",
  },
};

/** 09 §12 — a locked issue is shown with its bar named, never hidden. The engine supplies a
 *  `blocked_reason` per issue; this is the fallback for one that arrives empty, so a gate is never
 *  a blank card. Plain and boring on purpose (18 §1's stated exception). */
export const LOCKED_FALLBACK = "You'd need to be a bigger name than this.";

/* ---- the holdout ----------------------------------------------------------------------------- */

// 18 §7 — not authored upstream; written here in voice.
/** What each posture costs, said before the ask rather than after. `holdout_posture_options()`
 *  ships the label; the engine has no per-posture cost preview, so this states the shape of the
 *  cost in words rather than inventing a number the engine never returns. */
export const POSTURE_COPY: Record<string, string> = {
  public: "The trades run it by lunch. If they say no, everyone watched them say it.",
  quiet: "A phone call, and a smaller number if it lands. A no barely leaves the building.",
};

// 18 §7 — not authored upstream; written here in voice. The countered outcome is new (E8).
export const HOLDOUT_OUTCOME = {
  paid: "They pay. Somebody did the arithmetic on replacing you and stopped halfway.",
  countered: "They don't meet it. They don't walk either — a smaller number, and it's yours if you want the job.",
  recast: "They let you go. The part gets made without you.",
  refused: "They call the bluff. Same money, same start date, and now everyone knows you asked.",
} as const;

export const HOLDOUT_LABELS = {
  raiseLabel: "The new number",
  notorietyLine: "Word gets around about how this went.",
  quietNotorietyLine: "It stayed mostly in the building.",
  continue: "Continue",
} as const;
