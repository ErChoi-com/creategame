// web-design/04-casting.md — the casting view models.
//
// 08 §5.2 — view models are EXPLICIT AND TOTAL. Every builder here is a pure function with a
// declared interface; handed an unexpected shape it produces a STATED FALLBACK, never `undefined`
// reaching a render. That is the field-drop bug class this module exists to close.
//
// This module is pure. It takes already-fetched Session data as parameters and returns plain data.
// It does not fetch (17 §4).
import { toneFor } from "../../ui/bands";
import { asBool, asDict, asDictList, asList, asNullableStr, asNum, asStr } from "../contract";
import {
  APPROACH_LINES,
  ATTRIBUTIONS,
  CASTING,
  DECLINED_DETAIL,
  DECLINED_TITLE,
  BAR_LINES,
  COLD_REASONS,
  FIT_LINES,
  KEEP_LOOKING_BY_FATIGUE,
  KEEP_LOOKING_FALLBACK,
  OUTCOME_CALLBACK,
  OUTCOME_OFFER,
  OUTCOME_REMEMBERED_PLAIN,
  OUTCOME_REMEMBERED_ROOM,
  READ_FALLBACK,
  READ_SIGNAL_LABELS,
  ROOM_KNOWN,
  ROOM_UNKNOWN,
  SATURATION_LINES,
  STUDIO_STANDING_LINES,
  YOUR_NAME_LINES,
  quartersGate,
} from "../../copy/casting";

/* ---- flow state (17 §1.3) --------------------------------------------------------------------
 * Client-authoritative because the engine tracks none of it, and every collection declares its
 * ceiling. The whole object dies when the year ends (offer_board() resets the engine's board, so a
 * flow surviving it would be describing listings that no longer exist).
 */
export interface BoardFlow {
  /** CEILING: the board itself. offer_board() returns OFFER_BOARD_MIN..MAX listings and
   *  generate_more_listings() appends in fixed batches; this array is only ever assigned from those
   *  two calls, so its length is exactly the engine's board length. */
  listings: Listing[];
  /** CEILING: <= listings.length. Keyed by board index; a read is only ever stored for an index
   *  that exists on `listings`, so this map cannot outgrow the board. */
  reads: Map<number, ReadSignals>;
  /** CEILING: <= listings.length. One entry per index actually auditioned, at most once. */
  attempted: Set<number>;
  /** CEILING: <= listings.length. One callback per listing EVER (04's callback rule); an index
   *  lands here the moment the callback is spent and is never removed. */
  callbackUsed: Set<number>;
}

export function emptyFlow(): BoardFlow {
  return { listings: [], reads: new Map(), attempted: new Set(), callbackUsed: new Set() };
}

/* ---- the listing ------------------------------------------------------------------------------
 * 12 §"film and series never share a view model" applies to PROJECTS, not to the board: a listing
 * is an advertisement, and `projectType` is one of the flat Known facts printed on it.
 */
export interface Listing {
  index: number;
  genre: string;
  secondaryGenre: string | null;
  billing: string;
  studioName: string;
  studioTagline: string;
  feeMillions: number;
  quartersRequired: number;
  isFranchise: boolean;
  franchiseName: string | null;
  installmentNumber: number;
  projectType: string;
  isAnimation: boolean;
  buzzBand: string;
  demandBand: string;
  sourceMaterialPopularity: string;
  typecastingNote: string;
  inLane: boolean;
  breakingType: boolean;
  directorId: string | null;
  directorKnown: boolean;
  directorRelationship: string | null;
  /** A direct offer needs no audition; `canAudition` is the listing you have to go and get. */
  available: boolean;
  canAudition: boolean;
  /** 01's Ability rule — locked is NOT hidden. Set together, or both empty. */
  isLocked: boolean;
  gateName: string | null;
}

const EMPTY_LISTING: Listing = {
  index: -1,
  genre: "unknown",
  secondaryGenre: null,
  billing: "unbilled",
  studioName: "an unnamed studio",
  studioTagline: "",
  feeMillions: 0,
  quartersRequired: 1,
  isFranchise: false,
  franchiseName: null,
  installmentNumber: 0,
  projectType: "film",
  isAnimation: false,
  buzzBand: "",
  demandBand: "",
  sourceMaterialPopularity: "original",
  typecastingNote: "",
  inLane: false,
  breakingType: false,
  directorId: null,
  directorKnown: false,
  directorRelationship: null,
  available: false,
  canAudition: false,
  isLocked: false,
  gateName: null,
};

/** One raw offer_board() dict → one total Listing. `quartersRemaining` is what turns the calendar
 *  into a real, named gate rather than a failure discovered on click. */
export function toListing(raw: unknown, quartersRemaining: number): Listing {
  const d = asDict(raw);
  const director = asDict(d["director"]);
  const franchiseId = asNullableStr(d["franchise_id"]);
  const quartersRequired = Math.max(1, asNum(d["quarters_required"], 1));
  const overBudget = quartersRequired > quartersRemaining;
  return {
    index: asNum(d["index"], -1),
    genre: asStr(d["genre"], EMPTY_LISTING.genre),
    secondaryGenre: asNullableStr(d["secondary_genre"]),
    billing: asStr(d["billing"], EMPTY_LISTING.billing),
    studioName: asStr(d["studio_name"], EMPTY_LISTING.studioName),
    studioTagline: asStr(d["studio_tagline"]),
    feeMillions: asNum(d["fee_millions"], 0),
    quartersRequired,
    isFranchise: franchiseId !== null,
    franchiseName: franchiseId,
    installmentNumber: asNum(d["installment_number"], 0),
    projectType: asStr(d["project_type"], EMPTY_LISTING.projectType),
    isAnimation: asBool(d["is_animation"]),
    buzzBand: asStr(d["buzz_band"]),
    demandBand: asStr(d["demand_band"]),
    sourceMaterialPopularity: asStr(d["source_material_popularity"], EMPTY_LISTING.sourceMaterialPopularity),
    typecastingNote: asStr(d["typecasting_note"]),
    inLane: asBool(d["in_your_lane"]),
    breakingType: asBool(d["breaking_type"]),
    directorId: asNullableStr(director["id"]),
    directorKnown: asBool(director["known"]),
    directorRelationship: asNullableStr(director["relationship"]),
    available: asBool(d["available"]),
    canAudition: asBool(d["can_audition"]),
    isLocked: overBudget,
    gateName: overBudget ? quartersGate(quartersRequired, quartersRemaining) : null,
  };
}

export function toListings(raw: unknown, quartersRemaining: number): Listing[] {
  return asList(raw).map((row) => toListing(row, quartersRemaining));
}

export function findListing(flow: BoardFlow, index: number): Listing {
  return flow.listings.find((l) => l.index === index) ?? { ...EMPTY_LISTING, index };
}

/* ---- casting/board ---------------------------------------------------------------------------- */

export interface BoardVm {
  listings: Listing[];
  fatigueBand: string;
  agentTier: string;
  applicationsThisYear: number;
  quartersRemaining: number;
  /** 04 §Beat 1 — the fatigue band goes ON the "keep looking" button, so the cost of generating
   *  more listings is stated before it is paid rather than taxed silently afterwards. */
  keepLookingLabel: string;
  attempted: number[];
  callbackUsed: number[];
}

export function buildBoardVm(
  flow: BoardFlow,
  rawApplicationStatus: unknown,
  quartersRemaining: number,
): BoardVm {
  const s = asDict(rawApplicationStatus);
  const fatigueBand = asStr(s["fatigue_band"], "fresh");
  return {
    listings: flow.listings,
    fatigueBand,
    agentTier: asStr(s["agent_tier"], "unrepresented"),
    applicationsThisYear: asNum(s["applications_this_year"], 0),
    quartersRemaining,
    keepLookingLabel: KEEP_LOOKING_BY_FATIGUE[fatigueBand] ?? KEEP_LOOKING_FALLBACK,
    attempted: [...flow.attempted].sort((a, b) => a - b),
    callbackUsed: [...flow.callbackUsed].sort((a, b) => a - b),
  };
}

/* ---- casting/listing --------------------------------------------------------------------------- */

export interface DirectorInfoVm {
  known: boolean;
  relationship: string;
  trustBand: string;
  projectsTogether: number;
  netProfitMillions: number;
}

export function buildDirectorInfo(raw: unknown): DirectorInfoVm {
  const d = asDict(raw);
  return {
    known: asBool(d["known"]),
    relationship: asStr(d["relationship"], "no read on them"),
    trustBand: asStr(d["trust_band"], "no history yet"),
    projectsTogether: asNum(d["projects_together"], 0),
    netProfitMillions: asNum(d["net_profit_millions"], 0),
  };
}

export interface ListingVm {
  listing: Listing;
  director: DirectorInfoVm | null;
  hasRead: boolean;
  canAudition: boolean;
  /** Set when the room is closed because you have already been in it. Distinct from `isLocked`
   *  (the calendar) and from a direct offer, because the three read as different sentences. */
  alreadyAttempted: boolean;
}

export function buildListingVm(flow: BoardFlow, index: number, rawDirector: unknown): ListingVm {
  const listing = findListing(flow, index);
  const director = listing.directorKnown && listing.directorId ? buildDirectorInfo(rawDirector) : null;
  // `audition()` records its result whether or not it landed — a missed one is gone for the year,
  // and the engine raises on a second attempt. `flow.listings` is a snapshot taken once on entry,
  // so its `can_audition` goes stale the moment you walk out of a room. The flow's own `attempted`
  // set is the live truth, and consulting it here is what keeps 01 rule 2 (Ability) honest: the
  // button is closed with its reason rather than left live to fail on click.
  const attempted = flow.attempted.has(index);
  return {
    listing,
    director,
    hasRead: flow.reads.has(index),
    canAudition: listing.canAudition && !listing.isLocked && !attempted,
    alreadyAttempted: attempted,
  };
}

/* ---- casting/read ------------------------------------------------------------------------------
 * THE FLAGSHIP. 17 §3 flags this as one of the highest-risk screens: if the bands don't produce an
 * actionable opinion, Beat 2 is decoration. So every signal renders as a SENTENCE somebody would
 * say out loud, and the recommendation carries its reason with it.
 */
export interface ReadSignals {
  index: number;
  fitBand: string;
  barBand: string;
  studioStandingBand: string;
  yourNameBand: string;
  saturationBand: string;
  room: string | null;
  recommendation: { approach: string; reason: string } | null;
}

export function toReadSignals(raw: unknown, index: number): ReadSignals {
  const d = asDict(raw);
  const rec = asDict(d["recommendation"]);
  const approach = asStr(rec["approach"]);
  return {
    index: asNum(d["index"], index),
    fitBand: asStr(d["fit_band"]),
    barBand: asStr(d["bar_band"]),
    studioStandingBand: asStr(d["studio_standing_band"]),
    yourNameBand: asStr(d["your_name_band"]),
    saturationBand: asStr(d["saturation_band"]),
    room: asNullableStr(d["room"]),
    // A recommendation with no approach is not a recommendation. Dropping it here is what keeps a
    // half-built dict from rendering an empty "Suggested" tag on a button.
    recommendation: approach ? { approach, reason: asStr(rec["reason"]) } : null,
  };
}

export interface ReadSignalVm {
  key: string;
  label: string;
  band: string;
  line: string;
}

export interface ReadVm {
  listing: Listing;
  signals: ReadSignalVm[];
  recommendation: { approach: string; label: string; reason: string } | null;
  unknowns: string[];
}

/** Band → sentence, per signal. A band the engine adds later that nobody has written a line for
 *  falls back to READ_FALLBACK rather than rendering an empty row. */
function lineFor(key: string, band: string, room: string | null): string {
  switch (key) {
    case "fit":
      return FIT_LINES[band] ?? READ_FALLBACK;
    case "bar":
      return BAR_LINES[band] ?? READ_FALLBACK;
    case "studio":
      return STUDIO_STANDING_LINES[band] ?? READ_FALLBACK;
    case "name":
      return YOUR_NAME_LINES[band] ?? READ_FALLBACK;
    case "saturation":
      return SATURATION_LINES[band] ?? READ_FALLBACK;
    case "room":
      return room ? ROOM_KNOWN(room) : ROOM_UNKNOWN;
    default:
      return READ_FALLBACK;
  }
}

function bandFor(key: string, r: ReadSignals): string {
  switch (key) {
    case "fit":
      return r.fitBand;
    case "bar":
      return r.barBand;
    case "studio":
      return r.studioStandingBand;
    case "name":
      return r.yourNameBand;
    case "saturation":
      return r.saturationBand;
    case "room":
      return r.room ? "you know the room" : "";
    default:
      return "";
  }
}

export function buildReadVm(
  listing: Listing,
  read: ReadSignals,
  approaches: { key: string; label: string }[],
): ReadVm {
  const signals = READ_SIGNAL_LABELS.map((s) => ({
    key: s.key,
    label: s.label,
    band: bandFor(s.key, read),
    line: lineFor(s.key, bandFor(s.key, read), read.room),
  }));
  const rec = read.recommendation;
  const label = rec ? approaches.find((a) => a.key === rec.approach)?.label ?? rec.approach : "";
  return {
    listing,
    signals,
    recommendation: rec ? { approach: rec.approach, label, reason: rec.reason } : null,
    // 04 — what stays Unknown is NAMED as unknown, so the player knows they are choosing under
    // uncertainty on purpose rather than because the screen forgot to say.
    unknowns: [...CASTING.read.unknowns],
  };
}

/* ---- casting/room ------------------------------------------------------------------------------ */

export interface ApproachVm {
  key: string;
  label: string;
  description: string;
  isRecommended: boolean;
  reason: string | null;
}

export interface RoomVm {
  listing: Listing;
  approaches: ApproachVm[];
  hasRead: boolean;
}

export function buildRoomVm(
  listing: Listing,
  read: ReadSignals | null,
  rawApproaches: { key: string; label: string }[],
): RoomVm {
  const rec = read?.recommendation ?? null;
  return {
    listing,
    approaches: rawApproaches.map((a) => ({
      key: a.key,
      label: a.label,
      description: APPROACH_LINES[a.key] ?? a.label,
      // A suggestion with its reason attached, NEVER an auto-pick (04 §Beat 3).
      isRecommended: rec !== null && rec.approach === a.key,
      reason: rec !== null && rec.approach === a.key ? rec.reason : null,
    })),
    hasRead: read !== null,
  };
}

/* ---- the outcome: four results, not two -------------------------------------------------------
 * `audition()` returns a bool. The four outcomes are composed CLIENT-SIDE from that bool plus the
 * read the client already holds — no new engine math (04 §"the outcome").
 */
export type OutcomeKind = "offer" | "callback" | "remembered" | "cold";

/** A signal reads weak when its band points down. 08 §5.3 — the band → direction map lives in
 *  ui/bands.ts, so this asks it rather than keeping a second list that can drift out of step. */
function isWeak(band: string | null | undefined): boolean {
  return toneFor(band) === "bad";
}

function readIsWarm(read: ReadSignals | null): boolean {
  if (read === null) return false;
  if (read.room !== null) return true;
  if (read.fitBand === "exactly your lane") return true;
  if (read.yourNameBand === "carrying it") return true;
  if (toneFor(read.studioStandingBand) === "good") return true;
  return false;
}

/** landed → offer. Missed and the engine will permit a second room → callback. Missed but something
 *  was actually there → remembered. Missed with nothing present → cold. */
export function composeOutcome(
  landed: boolean,
  read: ReadSignals | null,
  callbackAvailable: boolean,
): OutcomeKind {
  if (landed) return "offer";
  if (callbackAvailable) return "callback";
  if (readIsWarm(read)) return "remembered";
  return "cold";
}

export const OUTCOME_SCREENS: Record<OutcomeKind, string> = {
  offer: "casting/outcome-offer",
  callback: "casting/outcome-callback",
  remembered: "casting/outcome-remembered",
  cold: "casting/outcome-cold",
};

/** The offer's attribution: the Read's strongest POSITIVE signal, restated as the reason. With no
 *  read taken, the honest answer is that nothing carried it but the work. */
export function attributionFor(read: ReadSignals | null): string {
  if (read === null) return ATTRIBUTIONS["work"]!;
  if (read.yourNameBand === "carrying it") return ATTRIBUTIONS["name"]!;
  if (read.room !== null) return ATTRIBUTIONS["room"]!;
  if (read.fitBand === "exactly your lane") return ATTRIBUTIONS["fit"]!;
  if (toneFor(read.studioStandingBand) === "good") return ATTRIBUTIONS["studio"]!;
  if (read.barBand === "an ordinary read") return ATTRIBUTIONS["bar"]!;
  return ATTRIBUTIONS["work"]!;
}

/** The cold pass's reason: the Read's WEAKEST signal, said plainly. This is the Connection rule
 *  applied where the old client failed hardest — "they went with someone else" carried no cause. */
export function coldReasonFor(read: ReadSignals | null): string {
  if (read === null) return COLD_REASONS["cold_plain"]!;
  if (read.yourNameBand === "not the argument") return COLD_REASONS["cold_name"]!;
  if (read.fitBand === "nobody thinks of you for this") return COLD_REASONS["cold_lane"]!;
  if (isWeak(read.saturationBand)) return COLD_REASONS["cold_flooded"]!;
  if (isWeak(read.studioStandingBand)) return COLD_REASONS["cold_studio"]!;
  if (read.barBand === "half the town wants this" || read.barBand === "a competitive part")
    return COLD_REASONS["cold_close"]!;
  return COLD_REASONS["cold_plain"]!;
}

export interface OutcomeOfferVm {
  listing: Listing;
  line: string;
  attribution: string;
}

export function buildOfferVm(listing: Listing, read: ReadSignals | null): OutcomeOfferVm {
  return {
    listing,
    line: OUTCOME_OFFER(listing.studioName),
    attribution: attributionFor(read),
  };
}

export interface OutcomeCallbackVm {
  listing: Listing;
  line: string;
  quarterCost: number;
  approaches: ApproachVm[];
  /** False once the quarter is spent or the engine withdraws the second room — the screen still
   *  renders, with the reason, rather than vanishing (01's Ability rule). */
  available: boolean;
}

export function buildCallbackVm(
  listing: Listing,
  read: ReadSignals | null,
  rawApproaches: { key: string; label: string }[],
  available: boolean,
): OutcomeCallbackVm {
  return {
    listing,
    line: OUTCOME_CALLBACK,
    quarterCost: 1,
    approaches: buildRoomVm(listing, read, rawApproaches).approaches,
    available,
  };
}

export interface OutcomeRememberedVm {
  listing: Listing;
  line: string;
}

export function buildRememberedVm(listing: Listing, read: ReadSignals | null): OutcomeRememberedVm {
  const room = read?.room ?? null;
  return {
    listing,
    line: room
      ? OUTCOME_REMEMBERED_ROOM(listing.studioName, room)
      : OUTCOME_REMEMBERED_PLAIN(listing.studioName),
  };
}

export interface OutcomeColdVm {
  listing: Listing;
  reason: string;
}

export function buildColdVm(listing: Listing, read: ReadSignals | null): OutcomeColdVm {
  return { listing, reason: coldReasonFor(read) };
}

/* ---- casting/declined -------------------------------------------------------------------------- */

export interface DeclinedRowVm {
  title: string;
  detail: string;
}

export interface DeclinedVm {
  rows: DeclinedRowVm[];
}

/** `decline_board()` returns one dict per passed listing — {genre, roi_band, critic_band} — after
 *  the background industry has made the film without you. The generator can't name those keys, so
 *  this is the reviewed narrowing: a record missing any of them still renders a whole row. */
export function buildDeclinedVm(raw: unknown): DeclinedVm {
  return {
    rows: asDictList(raw).map((d) => {
      const genre = asStr(d["genre"], "something");
      const critic = asStr(d["critic_band"]);
      const roi = asStr(d["roi_band"]);
      return {
        title: DECLINED_TITLE(genre),
        detail: DECLINED_DETAIL(critic, roi),
      };
    }),
  };
}
