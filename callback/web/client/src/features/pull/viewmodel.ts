// web-design/07-the-year.md §Pull navigation — the pull tabs' view models.
//
// 08 §5.2 — explicit and total. Pure functions; no fetching (17 §4), nothing from api/ or state/.
import { asBool, asDict, asDictList, asList, asNullableStr, asNum, asStr } from "../contract";
import { nameInText } from "../../copy/names";

/* ---- the Rolodex ---------------------------------------------------------------------------------- */

export interface PersonVm {
  id: string;
  type: string;
  relationshipBand: string;
  sharedProjects: number;
  onLoyaltyRoster: boolean;
  /** §10.0 — false once their career has ended. They stay in the Rolodex; they stop being someone
   *  you can still do something about. */
  active: boolean;
  age: number;
  /** null for anyone the engine tracks no Standing model for — most people, most of the time. */
  standingBand: string | null;
}

export function people(raw: unknown): PersonVm[] {
  return asDictList(raw).map((d) => ({
    id: asStr(d["id"], "Someone"),
    type: asStr(d["type"], "someone"),
    relationshipBand: asStr(d["relationship"], "a stranger"),
    sharedProjects: asNum(d["shared_projects"], 0),
    onLoyaltyRoster: asBool(d["on_loyalty_roster"]),
    // Defaults to still working, so a payload without the key reads as a live person rather than
    // silently retiring the whole cast.
    active: asBool(d["active"], true),
    age: asNum(d["age"], 0),
    standingBand: asNullableStr(d["standing_band"]),
  }));
}

export function personAt(all: PersonVm[], id: string): PersonVm | null {
  return all.find((p) => p.id === id) ?? null;
}

export interface DirectorRelationshipVm {
  id: string;
  projectsTogether: number;
  trustBand: string;
  netProfitMillions: number;
}

export function directorRelationships(raw: unknown): DirectorRelationshipVm[] {
  return asDictList(raw).map((d) => ({
    id: asStr(d["id"], "Someone"),
    projectsTogether: asNum(d["projects_together"], 0),
    trustBand: asStr(d["trust_band"], "neutral"),
    netProfitMillions: asNum(d["net_profit_millions"], 0),
  }));
}

export function directorRelationshipFor(
  all: DirectorRelationshipVm[],
  id: string,
): DirectorRelationshipVm | null {
  return all.find((d) => d.id === id) ?? null;
}

/* ---- Leverage --------------------------------------------------------------------------------------- */

export interface LeverageVm {
  agentTier: string;
  nextTier: string | null;
  scarcity: number;
  fatigueBand: string;
  applicationsThisYear: number;
  atTopTier: boolean;
}

export function leverageVm(leverageRaw: unknown, applicationsRaw: unknown): LeverageVm {
  const lev = asDict(leverageRaw);
  const app = asDict(applicationsRaw);
  const next = asNullableStr(lev["next_tier"]);
  return {
    agentTier: asStr(lev["agent_tier"], asStr(app["agent_tier"], "no representation")),
    nextTier: next,
    scarcity: asNum(lev["scarcity"], 0),
    fatigueBand: asStr(app["fatigue_band"]),
    applicationsThisYear: asNum(app["applications_this_year"], 0),
    atTopTier: next === null,
  };
}

/* ---- Business ---------------------------------------------------------------------------------------- */

export interface MoneyVm {
  netWorthMillions: number;
  floorMillions: number;
}

export function moneyVm(raw: unknown): MoneyVm {
  const d = asDict(raw);
  return {
    netWorthMillions: asNum(d["net_worth_millions"], 0),
    floorMillions: asNum(d["lifestyle_floor_millions"], 0),
  };
}

/** The floor steps a player can cut to. Discrete rungs rather than a slider — the game has no
 *  continuous money control anywhere, and a slider would imply a precision the ratchet lacks. */
export const FLOOR_STEPS = [0.75, 0.5, 0.25];

export function floorOptions(currentFloor: number): number[] {
  return FLOOR_STEPS.map((f) => Math.round(currentFloor * f * 100) / 100).filter((f) => f > 0);
}

export interface FranchiseVm {
  id: string;
  installmentNumber: number;
  live: boolean;
}

export function franchises(raw: unknown): FranchiseVm[] {
  return asDictList(raw).map((d) => ({
    id: asStr(d["id"], "a franchise"),
    installmentNumber: asNum(d["installment_number"], 1),
    live: asBool(d["live"], true),
  }));
}

export interface SpinoffVm {
  franchiseId: string;
  label: string;
}

export function spinoffs(raw: unknown): SpinoffVm[] {
  return asDictList(raw).map((d) => {
    const id = asStr(d["franchise_id"], asStr(d["id"], "a franchise"));
    return { franchiseId: id, label: asStr(d["label"], id) };
  });
}

export interface DealVm {
  active: boolean;
  filmsRemaining: number;
  feePerFilmMillions: number;
  filmCount: number;
}

export function dealVm(raw: unknown): DealVm {
  if (raw === null || raw === undefined) {
    return { active: false, filmsRemaining: 0, feePerFilmMillions: 0, filmCount: 0 };
  }
  const d = asDict(raw);
  if (Object.keys(d).length === 0) {
    return { active: false, filmsRemaining: 0, feePerFilmMillions: 0, filmCount: 0 };
  }
  return {
    active: true,
    filmsRemaining: asNum(d["films_remaining"], 0),
    feePerFilmMillions: asNum(d["fee_per_film_millions"], 0),
    filmCount: asNum(d["film_count"], 0),
  };
}

export function dealTerms(raw: unknown): { filmCount: number; feePerFilmMillions: number } {
  const d = asDict(raw);
  return {
    filmCount: asNum(d["film_count"], 0),
    feePerFilmMillions: asNum(d["fee_per_film_millions"], 0),
  };
}

export interface MerchVm {
  id: string;
  earnedMillions: number;
}

export function merchandising(raw: unknown): MerchVm[] {
  return asDictList(raw).map((d) => ({
    id: asStr(d["franchise_id"], asStr(d["id"], "something of yours")),
    earnedMillions: asNum(d["earned_millions"], asNum(d["total_millions"], 0)),
  }));
}

export interface PendingSaleVm {
  expectedYear: number;
}

export function pendingSales(raw: unknown): PendingSaleVm[] {
  return asDictList(raw)
    .map((d) => ({ expectedYear: asNum(d["expected_release_year"], 0) }))
    .filter((s) => s.expectedYear > 0);
}

export interface StudioRelationVm {
  studioName: string;
  projectsTogether: number;
  trustBand: string;
  netProfitMillions: number;
}

export function studioRelations(raw: unknown): StudioRelationVm[] {
  return asDictList(raw).map((d) => ({
    studioName: asStr(d["studio_name"], "A studio"),
    projectsTogether: asNum(d["projects_together"], 0),
    trustBand: asStr(d["trust_band"], "neutral"),
    netProfitMillions: asNum(d["net_profit_millions"], 0),
  }));
}

/* ---- Trades ------------------------------------------------------------------------------------------- */

export function tradeLines(raw: unknown): string[] {
  return asList(raw)
    .map((v) => nameInText(asStr(v)))
    .filter(Boolean);
}
