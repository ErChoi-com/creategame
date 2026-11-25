// web-design/10-legacy.md — the legacy view models.
//
// 08 §5.2 — explicit and total. Pure functions; no fetching (17 §4), nothing from api/ or state/.
//
// 10's rule shapes this module as much as the copy: the obituary REPORTS. So every builder here
// counts, groups, and orders — and none of them scores. There is no "career quality" field to
// compute, deliberately, because a field like that is the game arguing.
import { asBool, asDict, asDictList, asNullableStr, asNum, asStr } from "../contract";

/* ---- the filmography (10 §Filmography) ---------------------------------------------------------
 * Presented as a career, not a table: grouped by era, franchises threaded across installments,
 * each entry carrying its bands. The player should see the SHAPE at a glance. */

export interface CreditVm {
  key: string;
  genre: string;
  directed: boolean;
  billing: string;
  criticBand: string;
  audienceBand: string;
  roiBand: string;
  grossMillions: number;
  franchiseId: string | null;
  installmentNumber: number;
  isAnimation: boolean;
  isSeries: boolean;
  selfFinanced: boolean;
  /** The year it came out. Directed credits have always carried one; acted credits now do too,
   *  which is what lets 10's "grouped by era" apply to a whole career rather than half of it. */
  year: number | null;
}

function creditVm(d: Record<string, unknown>, directed: boolean, i: number): CreditVm {
  const yearRaw = d["year"];
  return {
    key: `${directed ? "d" : "a"}-${i}`,
    genre: asStr(d["genre"], "untitled"),
    directed,
    billing: asStr(d["billing"]),
    criticBand: asStr(d["critic_band"]),
    audienceBand: asStr(d["audience_band"]),
    roiBand: asStr(d["roi_band"]),
    grossMillions: asNum(d["gross_millions"], 0),
    franchiseId: asNullableStr(d["franchise_id"]),
    installmentNumber: asNum(d["installment_number"], 0),
    isAnimation: asBool(d["is_animation"]),
    isSeries: asStr(d["project_type"]) === "series",
    selfFinanced: asBool(d["self_financed"]),
    year: typeof yearRaw === "number" && Number.isFinite(yearRaw) ? yearRaw : null,
  };
}

export interface EraVm {
  from: number;
  to: number;
  credits: CreditVm[];
}

export interface FilmographyVm {
  acted: CreditVm[];
  directed: CreditVm[];
  /** Every credit, acted and directed, grouped into decades — the run of hits, the wilderness
   *  years, the late pivot. */
  eras: EraVm[];
  isEmpty: boolean;
}

export const ERA_YEARS = 10; // a decade is the unit a career is remembered in

export function filmographyVm(actedRaw: unknown, directedRaw: unknown): FilmographyVm {
  const acted = asDictList(actedRaw).map((d, i) => creditVm(d, false, i));
  const directed = asDictList(directedRaw).map((d, i) => creditVm(d, true, i));

  const byEra = new Map<number, CreditVm[]>();
  // 10 §Filmography — "presented as a career, not a table… grouped by era". Both feeds now carry a
  // year, so the shape of a whole career is visible rather than only the directing half.
  for (const credit of [...acted, ...directed]) {
    if (credit.year === null) continue;
    const bucket = Math.floor(credit.year / ERA_YEARS) * ERA_YEARS;
    const list = byEra.get(bucket);
    if (list) list.push(credit);
    else byEra.set(bucket, [credit]);
  }
  const eras: EraVm[] = [...byEra.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([from, credits]) => ({ from, to: from + ERA_YEARS - 1, credits }));

  return {
    acted,
    directed,
    eras,
    isEmpty: acted.length === 0 && directed.length === 0,
  };
}

/** Franchises threaded together across installments — the same title showing up as 1, 2, 3 is the
 *  most legible shape in a filmography, and a flat list destroys it. */
export interface FranchiseThreadVm {
  franchiseId: string;
  credits: CreditVm[];
}

export function franchiseThreads(credits: CreditVm[]): FranchiseThreadVm[] {
  const by = new Map<string, CreditVm[]>();
  for (const c of credits) {
    if (!c.franchiseId) continue;
    const list = by.get(c.franchiseId);
    if (list) list.push(c);
    else by.set(c.franchiseId, [c]);
  }
  return [...by.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([franchiseId, list]) => ({
      franchiseId,
      credits: list.sort((a, b) => a.installmentNumber - b.installmentNumber),
    }));
}

/* ---- the obituary (10 §The obituary) ------------------------------------------------------------- */

export interface DeclinedVm {
  genre: string;
  roiBand: string;
  criticBand: string;
}

export interface CollaboratorVm {
  id: string;
  sharedProjects: number;
}

export interface ObituaryVm {
  credits: number;
  declined: DeclinedVm[];
  kept: number;
  lost: number;
  collaborators: CollaboratorVm[];
  hiddenGenre: string | null;
  hiddenBand: string;
}

export function obituaryVm(raw: unknown): ObituaryVm {
  const d = asDict(raw);
  const hidden = d["best_hidden_performance"];
  const hiddenDict = hidden === null || hidden === undefined ? null : asDict(hidden);
  return {
    credits: asNum(d["credits"], 0),
    declined: asDictList(d["declined"]).map((x) => ({
      genre: asStr(x["genre"], "film"),
      roiBand: asStr(x["roi_band"], "nothing anyone recorded"),
      criticBand: asStr(x["critic_band"], "unremarkable"),
    })),
    kept: asNum(d["kept"], 0),
    lost: asNum(d["lost"], 0),
    collaborators: asDictList(d["collaborators"]).map((x) => ({
      id: asStr(x["id"], "Someone"),
      sharedProjects: asNum(x["shared_projects"], 0),
    })),
    hiddenGenre: hiddenDict && Object.keys(hiddenDict).length > 0 ? asStr(hiddenDict["genre"], "film") : null,
    hiddenBand: hiddenDict ? asStr(hiddenDict["band"], "good") : "",
  };
}

/** 10 — `declined` deserves the most space on the final screen, but a run can accumulate dozens.
 *  The screen shows the most striking few in full and counts the rest, which is what a reckoning
 *  does; a scrolling list of forty is a table again. Ordered by what became of them — the ones
 *  that became something come first, because those are the ones that sting. */
export const DECLINED_SHOWN = 3;

export function declinedHighlights(all: DeclinedVm[]): {
  shown: DeclinedVm[];
  remaining: number;
} {
  const ranked = [...all].sort((a, b) => roiWeight(b.roiBand) - roiWeight(a.roiBand));
  return {
    shown: ranked.slice(0, DECLINED_SHOWN),
    remaining: Math.max(0, all.length - DECLINED_SHOWN),
  };
}

/** Ordering only — NOT a judgment. "A runaway hit" sorts above "a loss" because the film that
 *  became something is the more affecting sentence, not because the game thinks passing on it was
 *  a mistake (10 forbids that reading, and the copy never supplies it). */
const ROI_RANK = ["a loss", "close to even", "profitable", "a hit", "a runaway hit"];

function roiWeight(band: string): number {
  const i = ROI_RANK.indexOf(band.toLowerCase().trim());
  return i < 0 ? -1 : i;
}
