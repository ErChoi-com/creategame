// web-design/07-the-year.md — the year's view models.
//
// 08 §5.2 — explicit and total. Every builder is a pure function that turns a loosely-shaped
// Session dict into a stated fallback rather than `undefined` reaching a render.
//
// This module is pure: it takes already-fetched data as parameters and imports nothing from api/
// or state/.
import { asBool, asDict, asDictList, asList, asNum, asStr } from "../contract";
import { nameInText } from "../../copy/names";
import { LIVE, RECKONING } from "../../copy/year";

/* ---- the year's budget (07 §The central fix) ---------------------------------------------------
 * Quarters are the game's real currency, and the whole point of 07 is that they stop being a line
 * on one screen. The VM carries both pools separately, because acting and directing share the
 * calendar but not the same quarters. */

export interface BudgetVm {
  actorLeft: number;
  actorTotal: number;
  directorLeft: number;
  directorTotal: number;
  bothLive: boolean;
  /** True when nothing can be spent on either career — the only state that forces the year to end. */
  spent: boolean;
}

export const QUARTERS_PER_YEAR = 4; // simulation/session/_base.QUARTERS_PER_YEAR

export function budgetVm(actorLeft: number, directorLeft: number, isDirecting: boolean): BudgetVm {
  const a = Math.max(0, Math.min(QUARTERS_PER_YEAR, actorLeft));
  const d = Math.max(0, Math.min(QUARTERS_PER_YEAR, directorLeft));
  return {
    actorLeft: a,
    actorTotal: QUARTERS_PER_YEAR,
    directorLeft: d,
    directorTotal: QUARTERS_PER_YEAR,
    bothLive: isDirecting,
    spent: a <= 0 && (!isDirecting || d <= 0),
  };
}

/* ---- resuming a project in progress (17 §1.6) --------------------------------------------------
 * `project_status()` returns None when there is no film being worked. When there is, the counts
 * locate it exactly — no stored screen name, because that would be a second source of truth about
 * a position the counts already fix. */

export interface ResumeVm {
  active: boolean;
  genre: string;
  billing: string;
  isSeries: boolean;
  prepChosen: boolean;
  scenesPlayed: number;
  scenesTotal: number;
  /** How long one pass through the scenes is. A season plays them twice (§5.18), and
   *  `scene_brief()` is indexed WITHIN a pass — so the fourth played scene is brief 0 again. */
  scenesPerPass: number;
  /** The screen this project should reopen at. */
  screenId: string;
  /** …and the props it needs, which for a scene is which scene. */
  sceneIndex: number;
}

export function resumeVm(raw: unknown): ResumeVm {
  const none: ResumeVm = {
    active: false, genre: "", billing: "", isSeries: false, prepChosen: false,
    scenesPlayed: 0, scenesTotal: 0, scenesPerPass: 0, screenId: "", sceneIndex: 0,
  };
  if (raw === null || raw === undefined) return none;
  const d = asDict(raw);
  if (Object.keys(d).length === 0) return none;

  const played = asNum(d["scenes_played"], 0);
  const total = asNum(d["scenes_total"], 0);
  const prep = asBool(d["prep_chosen"]);
  // Falls back to the full total, which is correct for a film (one pass) and is the safe read for
  // anything that doesn't report it.
  const perPass = Math.max(1, asNum(d["scenes_per_pass"], total || 1));
  // The chain, in order: prep -> the scenes -> the cut. Everything between prep and the first
  // scene (script notes, the chair, marketing) is optional and reachable forward from prep, so a
  // resume that has prep already chosen goes to the shoot rather than back through them.
  const screenId = !prep ? "project/prep" : played < total ? "project/scene" : "project/rating";

  return {
    active: true,
    genre: asStr(d["genre"], "film"),
    billing: asStr(d["billing"], "in it"),
    isSeries: asBool(d["is_series"]),
    prepChosen: prep,
    scenesPlayed: played,
    scenesTotal: total,
    scenesPerPass: perPass,
    screenId,
    // Within the pass, never across the project — scene_brief() raises past the last brief.
    sceneIndex: played % perPass,
  };
}

/* ---- what you said you wanted (part-03) ---------------------------------------------------------
 * Facts chosen by the engine to speak to THIS ambition, rendered as-is. The client does not decide
 * which facts matter — that would put a judgement in the layer least able to justify one. */

export interface AmbitionVm {
  ambition: string;
  key: string;
  facts: { label: string; value: string }[];
  known: boolean;
}

export function ambitionVm(raw: unknown): AmbitionVm {
  const d = asDict(raw);
  const ambition = asStr(d["ambition"]);
  return {
    ambition,
    key: asStr(d["key"]),
    facts: asDictList(d["facts"])
      .map((f) => ({ label: asStr(f["label"]), value: asStr(f["value"]) }))
      .filter((f) => f.label),
    known: Boolean(ambition),
  };
}

/* ---- what's live (07 §The hub) ------------------------------------------------------------------
 * Not a status table — a short list of things currently in flight, each said as a sentence. */

export interface LiveVm {
  lines: string[];
  isEmpty: boolean;
}

export function liveVm(input: {
  directorProjects: unknown;
  pendingFestivalSales: unknown;
  /** The acting project actually being worked, from `project_status()`. Reported here as well as
   *  in the resume block, because "Nothing in production" is flatly wrong while a film is being
   *  shot — and that is exactly what the hub said before project_status() existed. */
  project: ResumeVm;
}): LiveVm {
  const lines: string[] = [];
  if (input.project.active) {
    lines.push(
      input.project.isSeries ? LIVE.series : LIVE.project(input.project.genre),
    );
  }

  const projects = asDictList(asDict(input.directorProjects)["projects"]);
  const shooting = projects.filter((p) => asBool(p["shooting"])).length;
  const inDev = projects.length - shooting;
  if (inDev > 0) lines.push(LIVE.directing(inDev));
  if (shooting > 0) lines.push(LIVE.shooting);

  for (const sale of asDictList(input.pendingFestivalSales)) {
    const year = asNum(sale["expected_release_year"], 0);
    if (year > 0) lines.push(LIVE.festivalPending(year));
  }

  return { lines, isEmpty: lines.length === 0 };
}

/* ---- money (07 §Money is a slow ratchet) ---------------------------------------------------------
 * "The correct move almost nobody makes in time." The client's job is to show the floor against
 * income clearly enough that a player can see it coming — and then not nag about it. */

export interface MoneyVm {
  netWorthMillions: number;
  floorMillions: number;
  /** True once the floor eats most of what a normal year brings in. A read, never a warning. */
  tight: boolean;
}

export const FLOOR_TIGHT_RATIO = 0.5; // client threshold for emphasis only — the engine owns ruin

export function moneyVm(raw: unknown): MoneyVm {
  const d = asDict(raw);
  const worth = asNum(d["net_worth_millions"], 0);
  const floor = asNum(d["lifestyle_floor_millions"], 0);
  return {
    netWorthMillions: worth,
    floorMillions: floor,
    tight: worth > 0 && floor / worth >= FLOOR_TIGHT_RATIO,
  };
}

/* ---- the strike (07 §Strikes) ----------------------------------------------------------------- */

export interface StrikeVm {
  active: boolean;
  quartersRemaining: number;
}

export function strikeVm(raw: unknown): StrikeVm {
  if (raw === null || raw === undefined) return { active: false, quartersRemaining: 0 };
  const d = asDict(raw);
  if (Object.keys(d).length === 0) return { active: false, quartersRemaining: 0 };
  return { active: true, quartersRemaining: asNum(d["quarters_remaining"], 0) };
}

/* ---- the reckoning (07 §The year's end) -----------------------------------------------------------
 * `end_year()` returns a list of loosely-shaped event dicts: directed films that wrapped, and
 * festival sales that finally opened. Both narrow to the same shape rather than one of them
 * rendering as a blank card. */

export interface ReckoningItemVm {
  headline: string;
  lines: string[];
  festivalSale: boolean;
}

export interface ReckoningVm {
  items: ReckoningItemVm[];
  isEmpty: boolean;
}

export function reckoningVm(raw: unknown): ReckoningVm {
  const items = asDictList(raw).map((d): ReckoningItemVm => {
    const title = asStr(d["title"]) || asStr(d["genre"], "A film");
    const lines: string[] = [];
    const critic = asStr(d["critic_band"]);
    const audience = asStr(d["audience_band"]);
    const roi = asStr(d["roi_band"]);
    if (critic) lines.push(`Critics: ${critic}.`);
    if (audience) lines.push(`Audiences: ${audience}.`);
    if (roi) lines.push(`It made ${roi}.`);
    const message = asStr(d["message"]);
    if (message) lines.push(message);
    const festivalSale = asBool(d["festival_sale"]) || asBool(d["festival_sale_resolved"]);
    if (festivalSale) lines.push(RECKONING.festivalOpened);
    return {
      headline: title.charAt(0).toUpperCase() + title.slice(1),
      lines: lines.length > 0 ? lines : ["It came out."],
      festivalSale,
    };
  });
  return { items, isEmpty: items.length === 0 };
}

/* ---- the world's own line (07 §The hub) ------------------------------------------------------------
 * `trades()` returns a digest — several lines of the world talking about itself. The hub carries
 * ONE of them; the whole digest belongs to the Trades tab (see features/pull/). */

export function worldLine(raw: unknown): string {
  const lines = asList(raw)
    .map((v) => nameInText(asStr(v)))
    .filter(Boolean);
  return lines[0] ?? "";
}

export function tradeLines(raw: unknown): string[] {
  return asList(raw)
    .map((v) => nameInText(asStr(v)))
    .filter(Boolean);
}

/* ---- shared ------------------------------------------------------------------------------------- */

export interface LabelledOption {
  key: string;
  label: string;
}
