/**
 * design/open-calendar-redesign.md §15.5 (studio tendencies): each studio has its own taste and risk.
 * A studio's kind sets its base; its culture moves it: six traits and its goals (§15.5a) that start as its founding nature (hashKey of seed
 * and studio, so a new world is unchanged) and drift toward the style of whoever runs it (game/heads.ts, stored in
 * the studios table). Genre taste stays its founding taste; an owner moves that (studio/companies.ts studioTaste).
 * Pure and derived on the fly: passes the layering test (rank 2, importing only core and studio).
 */
import { hashKey } from '../core/rng.ts';
import { clamp } from '../core/util.ts';
import { STUDIO_KINDS, type StudioKind } from './studios.ts';
import { GENRES } from '../actor/persona.ts';

export interface StudioTendencies {
  /** Multiplier (approx 0.3 to 2.0) on each genre (0..9) */
  readonly genreTaste: readonly number[];
  /** How far above/below difficulty a package must be to greenlight (0.5 to 1.6) */
  readonly riskAppetite: number;
  /** How much named cast bankability counts in package strength (0.4 to 1.8) */
  readonly starReliance: number;
  /** Probability of giving a note during development/shooting (0.05 to 0.6) */
  readonly noteFrequency: number;
  /** How aggressively the studio pushes its notes / penalties for refusal (0.5 to 1.6) */
  readonly noteSeverity: number;
  /** Multiplier on a release's marketing spend (0.65 to 1.45) */
  readonly marketingPush: number;
  /** Share of the gross the studio's distribution keeps (0.48 to 0.72) */
  readonly distributionLeverage: number;
}

/** Uniform pseudo-random float [0, 1) from hashKey. */
function hashFloat(seed: number, studio: number, salt: number): number {
  return (hashKey(seed, studio, salt) >>> 0) / 4294967296;
}

/** The traits a studio's culture carries and a studio head's style pulls on, in the studios table (stored as
 * 1 + a draw in [0, 1); 0 = never moved, read as the studio's founding nature from the seed, as in old saves): six
 * habits, then how much it cares about each of its goals (studio/goals.ts GOALS, §15.5a), in that order. */
export const CULTURE = ['cRisk', 'cStar', 'cFreq', 'cSev', 'cMkt', 'cLev', 'gMoney', 'gAcclaim', 'gReach', 'gSeries'] as const;
/** Where the goal draws start in a culture (CULTURE above). */
export const GOAL_DRAWS = 6;
export type CultureCol = (typeof CULTURE)[number];
export interface CultureReads { get(name: 'kind' | CultureCol, row: number): number }

/** A studio's founding nature: one draw per trait, from the seed. */
export function foundingCulture(seed: number, studio: number): number[] {
  return CULTURE.map((_, i) => hashFloat(seed, studio, 101 + i));
}

/** A studio's culture now: what its heads have made of it (game/heads.ts), or its founding nature. */
export function cultureOf(seed: number, studios: CultureReads, studio: number): number[] {
  const born = foundingCulture(seed, studio);
  return CULTURE.map((c, i) => { const v = studios.get(c, studio); return v > 0 ? v - 1 : born[i]!; });
}

/** A person's style as a studio head, one draw per trait (game/heads.ts): kept apart from studio ids by the offset. */
export function headStyle(seed: number, person: number): number[] {
  return CULTURE.map((_, i) => hashFloat(seed, HEAD_KEY + person, 101 + i));
}
const HEAD_KEY = 1 << 24;

// Genre taste never changes within a world, and series sales ask for it for every series against every studio
// each year, so each is built once. One world's worth is kept. The other traits are read fresh: a head moves them.
let builtFor = Number.NaN;
const tastes = new Map<number, readonly number[]>();

/** A studio's habits now: its kind's base, moved by its culture (CULTURE above), and its genre taste. */
export function studioTendencies(seed: number, studios: CultureReads, studio: number): StudioTendencies {
  if (seed !== builtFor) { tastes.clear(); builtFor = seed; }
  let taste = tastes.get(studio);
  if (!taste) tastes.set(studio, (taste = genreTasteOf(seed, studio)));
  return buildTendencies(studios.get('kind', studio), cultureOf(seed, studios, studio), taste);
}

/**
 * The distribution umbrella (companies-plan §3): a studio under a media group releases
 * on the group's terms as well as its own. The blend is pulled three-quarters of the
 * way toward whichever of the two is stronger, so a weak studio is lifted toward its
 * group and a strong studio is only mildly dragged toward a weaker one — a smooth
 * blend, never a gate, and never below the weaker of the two.
 */
export function umbrellaBlend(own: number, group: number): number {
  const hi = Math.max(own, group);
  const lo = Math.min(own, group);
  return 0.75 * hi + 0.25 * lo;
}

function buildTendencies(kindIndex: number, culture: readonly number[], genreTaste: readonly number[]): StudioTendencies {
  const kind: StudioKind = STUDIO_KINDS[kindIndex] ?? STUDIO_KINDS[0]!;
  const k = kind.key;

  // Base values tailored by studio kind
  let baseRisk = 1.0;
  let baseStar = 1.0;
  let baseNoteFreq = 0.25;
  let baseNoteSev = 1.0;
  let baseMarketing = 1.0;
  let baseLeverage = 0.62;

  switch (k) {
    case 'indie':
      baseRisk = 1.2;
      baseStar = 0.65;
      baseNoteFreq = 0.15;
      baseNoteSev = 0.8;
      baseMarketing = 0.85;
      baseLeverage = 0.54;
      break;
    case 'prestige':
      baseRisk = 1.0;
      baseStar = 1.1;
      baseNoteFreq = 0.25;
      baseNoteSev = 1.1;
      baseMarketing = 1.10;
      baseLeverage = 0.60;
      break;
    case 'blockbuster':
      baseRisk = 0.8; // conservative, requires strong package
      baseStar = 1.45;
      baseNoteFreq = 0.40;
      baseNoteSev = 1.3;
      baseMarketing = 1.25;
      baseLeverage = 0.66;
      break;
    case 'mid':
      baseRisk = 0.95;
      baseStar = 1.05;
      baseNoteFreq = 0.30;
      baseNoteSev = 1.0;
      baseMarketing = 1.00;
      baseLeverage = 0.62;
      break;
    case 'streamer':
      baseRisk = 1.1;
      baseStar = 0.9;
      baseNoteFreq = 0.20;
      baseNoteSev = 0.9;
      baseMarketing = 0.90;
      baseLeverage = 0.58;
      break;
  }

  const [uRisk, uStar, uFreq, uSev, uMkt, uLev] = culture as [number, number, number, number, number, number];

  const riskAppetite = clamp(baseRisk + (uRisk - 0.5) * 0.3, 0.5, 1.6);
  const starReliance = clamp(baseStar + (uStar - 0.5) * 0.3, 0.4, 1.8);
  const noteFrequency = clamp(baseNoteFreq + (uFreq - 0.5) * 0.15, 0.05, 0.6);
  const noteSeverity = clamp(baseNoteSev + (uSev - 0.5) * 0.3, 0.5, 1.6);
  const marketingPush = clamp(baseMarketing + (uMkt - 0.5) * 0.25, 0.65, 1.45);
  const distributionLeverage = clamp(baseLeverage + (uLev - 0.5) * 0.08, 0.48, 0.72);

  return {
    genreTaste,
    riskAppetite: Math.round(riskAppetite * 100) / 100,
    starReliance: Math.round(starReliance * 100) / 100,
    noteFrequency: Math.round(noteFrequency * 100) / 100,
    noteSeverity: Math.round(noteSeverity * 100) / 100,
    marketingPush: Math.round(marketingPush * 100) / 100,
    distributionLeverage: Math.round(distributionLeverage * 100) / 100,
  };
}

/** A studio's genre taste: one or two favoured genres and one disfavoured, among every genre there is. */
function genreTasteOf(seed: number, studio: number): readonly number[] {
  // Genre tastes: each studio has 1-2 favoured genres and 1 disfavoured, among every genre there is.
  const n = GENRES.length;
  const fav1 = Math.floor(hashFloat(seed, studio, 201) * n);
  let fav2 = Math.floor(hashFloat(seed, studio, 202) * n);
  if (fav2 === fav1) fav2 = (fav2 + 1) % n;
  let disfav = Math.floor(hashFloat(seed, studio, 203) * n);
  if (disfav === fav1 || disfav === fav2) disfav = (disfav + 2) % n;
  if (disfav === fav1 || disfav === fav2) disfav = (disfav + 1) % n;

  return Array.from({ length: n }, (_, g) => {
    let t = 1.0;
    if (g === fav1) t += 0.5 + hashFloat(seed, studio, 300 + g) * 0.3;
    else if (g === fav2) t += 0.3 + hashFloat(seed, studio, 300 + g) * 0.2;
    else if (g === disfav) t -= 0.4 + hashFloat(seed, studio, 300 + g) * 0.2;
    else t += (hashFloat(seed, studio, 300 + g) - 0.5) * 0.2;
    return Math.round(clamp(t, 0.3, 2.0) * 100) / 100;
  });

}

/**
 * Systemic Director Resistance ("Hard Softness", §14.8):
 * Director Jail is not an absolute boolean wall, but a multi-variable friction gradient
 * induced by budget scale, prestige currency, star bankability, and studio risk appetite.
 */
export interface DirectorFriction {
  /** Effective trust after budget scaling, prestige shields, star packaging, and risk appetite adjustments. */
  readonly effectiveTrust: number;
  /** Whether the director is in descriptive "Director Jail" status (raw trust <= -15). */
  readonly inDirectorJail: boolean;
  /** Whether the studio will entertain a pitch under any terms. */
  readonly allowPitch: boolean;
  /** Slashed fee multiplier (e.g. 0.4 to 1.0) when in the doghouse. */
  readonly feeMultiplier: number;
  /** Backend profit points ceiling when under studio skepticism (e.g. 2.0% to 8.0%). */
  readonly maxPoints: number;
  /** Whether the studio grants Final Cut (revoked if effective trust < 5). */
  readonly finalCutAllowed: boolean;
  /** Multiplier on studio creative note frequency (1.0 to 1.6). */
  readonly noteMultiplier: number;
  /** Difficulty penalty added to greenlight hurdles (0 to 25). */
  readonly difficultyPenalty: number;
}

/** How hard a cold reputation bites at a size ($M): each anchor is the middle of a size, joined smoothly on a ratio scale (a design choice). */
const TRUST_SCALE: readonly (readonly [number, number])[] = [[1, 0.35], [5.5, 0.7], [26, 1], [90, 1.35]];

function trustScale(budget: number): number {
  let [atBudget, scale] = TRUST_SCALE[0]!;
  for (const [nextBudget, next] of TRUST_SCALE) {
    if (budget <= nextBudget) {
      return nextBudget === atBudget ? next : scale + (next - scale) * Math.max(0, Math.log(budget / atBudget) / Math.log(nextBudget / atBudget));
    }
    [atBudget, scale] = [nextBudget, next];
  }
  return scale;
}

export function evaluateDirectorFriction(
  rawTrust: number,
  studioRiskAppetite = 1.0,
  budget = 10,
  directorPrestige = 0,
  directorCraft = 0,
  starBankability = 0,
): DirectorFriction {
  // 1. Budget scaling: flops on micro/indie budgets barely scare studios; flops on tentpoles are terrifying.
  const budgetScale = trustScale(budget);
  const scaledTrust = rawTrust < 0 ? rawTrust * budgetScale : rawTrust;

  // 2. The Prestige Shield: Auteur acclaim softens commercial flops.
  const prestigeShield = clamp((directorPrestige - 45) * 0.3, 0, 15) + clamp((directorCraft - 50) * 0.15, 0, 8);

  // 3. Star Shielding: A bankable attached star forces reluctant executives to the table.
  const starShield = clamp(starBankability * 0.25, 0, 20);

  // 4. Studio Risk Appetite: High-risk studios forgive much faster than blockbuster machines.
  const riskShield = (studioRiskAppetite - 1.0) * 12;

  // Combine into effective trust:
  const effectiveTrust = Math.round(clamp(scaledTrust + prestigeShield + starShield + riskShield, -50, 50) * 10) / 10;

  // Descriptive story-layer indicator:
  const inDirectorJail = rawTrust <= -15;

  // Blocked only if effective trust is deeply submerged (<= -25) even after star and prestige shields
  const allowPitch = effectiveTrust > -25;

  // Impose terms based on coldness:
  const isCold = effectiveTrust < 0;
  const penaltyFactor = clamp(-effectiveTrust / 25, 0, 1);

  const feeMultiplier = isCold ? Math.max(0.4, Math.round((1.0 - 0.5 * penaltyFactor) * 100) / 100) : 1.0;
  const maxPoints = isCold ? Math.max(2.0, Math.round((8.0 - 6.0 * penaltyFactor) * 10) / 10) : 8.0;
  const finalCutAllowed = effectiveTrust >= 5; // Final cut requires solid trust
  const noteMultiplier = isCold ? Math.round((1.0 + 0.6 * penaltyFactor) * 100) / 100 : 1.0;
  const difficultyPenalty = isCold ? Math.round(penaltyFactor * 25) : 0;

  return {
    effectiveTrust,
    inDirectorJail,
    allowPitch,
    feeMultiplier,
    maxPoints,
    finalCutAllowed,
    noteMultiplier,
    difficultyPenalty,
  };
}

/** The jobs on a film, as bits. A cast part's bit is `1 << billing`. Crew departments can take the next bits. */
export const JOBS = { lead: 1, supporting: 2, bit: 4, writer: 8 } as const;

export interface StudioSayInputs {
  /** You paid for the film, or you hold final cut: every choice is yours. */
  readonly yours: boolean;
  /** The studio came to you with its own film, so the script is theirs. */
  readonly studioOffer: boolean;
  /** Your Standing (0..100), the main thing that earns you the say. */
  readonly standing: number;
  readonly prestige: number;
  readonly friction: DirectorFriction;
  readonly budget: number;
}

/** The Standing each job needs, by budget band (up to $15M, up to $45M, above). */
const SAY_BAR = {
  lead: [0, 65, 70],
  supporting: [0, 50, 70],
  bit: [0, 0, 40],
  writer: [0, 50, 70],
} as const;
/** Part-06 §6.3, script approval: with this Prestige the writer is your choice at any budget. */
const SCRIPT_APPROVAL_PRESTIGE = 60;

/**
 * Which jobs the studio casts or hires itself on a film you direct (part-07 §7.5). The lower your
 * Standing and the bigger the film, the more it takes. The bars follow part-06 §6.3 (director
 * approval 65, co-star approval 70); a studio that has gone cold on you (§14.8) raises them.
 */
export function studioHolds(x: StudioSayInputs): number {
  if (x.yours) return 0;
  const tier = x.budget <= 15 ? 0 : x.budget <= 45 ? 1 : 2;
  const cold = x.friction.effectiveTrust <= -5 ? 15 : 0;
  let held = 0;
  for (const job of ['lead', 'supporting', 'bit'] as const) if (x.standing < SAY_BAR[job][tier] + cold) held |= JOBS[job];
  if (x.prestige < SCRIPT_APPROVAL_PRESTIGE && (x.studioOffer || x.standing < SAY_BAR.writer[tier] + cold)) held |= JOBS.writer;
  return held;
}

/**
 * Studio Favorability toward a specific film project (§15.5, §16.3):
 * Studios scale their P&A marketing spend up or down based on how enthusiastically they view the film:
 * 1. Genre Taste Alignment: Studios back their favoured genres with extra marketing; disfavoured genres face promotional austerity.
 * 2. Internal Screening Confidence: Strong preview cuts (qualityEst >= 65) convince the studio they have a winner;
 *    disastrous cuts (qualityEst < 45) trigger loss-cutting ("dumping" with minimal ad spend).
 * 3. Filmmaker Relationship: Auteurs in good standing get FYC/prestige awards backing; disowned cuts get buried with bare-minimum contractual marketing.
 * 4. Star Alignment: Star-reliant studios enthusiastically fund global media buys when superstars are attached; under-packaged films face reduced spend.
 */
export interface StudioFavorabilityInputs {
  readonly genreTaste: number;
  readonly previewQuality: number;
  readonly starPower: number;
  readonly starReliance: number;
  readonly directorTrust: number;
  readonly isDisowned: boolean;
}

export function calculateStudioFavorability(inputs: StudioFavorabilityInputs): number {
  // 1. Studio taste for the genre (1.0 = neutral, >1.0 = favoured, <1.0 = disfavoured)
  const tasteDelta = clamp(0.25 * (inputs.genreTaste - 1.0), -0.20, 0.20);

  // 2. Internal preview screening confidence
  // High quality (>= 65) inspires studio confidence to expand P&A; low quality (< 45) triggers loss-cutting
  const qualityDelta = clamp(0.35 * (inputs.previewQuality - 52) / 30, -0.25, 0.25);

  // 3. Filmmaker relationship and post-production fallout
  let relationshipDelta = 0;
  if (inputs.isDisowned) {
    // Disowned cut (Alan Smithee): studio cuts ties and spends the contractual minimum
    relationshipDelta = -0.40;
  } else {
    // Goodwill / trust: favoured directors get awards campaign muscle
    relationshipDelta = clamp(0.15 * (inputs.directorTrust / 30), -0.15, 0.15);
  }

  // 4. Star packaging alignment with studio appetite
  let starDelta = 0;
  if (inputs.starReliance >= 1.1) {
    // Star-reliant studio: rewards big stars with big ad buys, shrinks spend on unknowns
    starDelta = clamp(0.12 * (inputs.starPower - 40) / 40, -0.12, 0.12);
  } else if (inputs.starReliance <= 0.8) {
    // Indie / auteur studio: modest bonus for star power, no penalty for fresh faces
    starDelta = clamp(0.06 * (inputs.starPower - 50) / 50, 0, 0.08);
  }

  const raw = 1.0 + tasteDelta + qualityDelta + relationshipDelta + starDelta;
  return Math.round(clamp(raw, 0.50, 1.60) * 100) / 100;
}
