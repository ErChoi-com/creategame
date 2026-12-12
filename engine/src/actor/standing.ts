/**
 * design/part-04-the-actor.md §4.3 — Standing: Heat, Prestige, Affection, Notoriety, and the
 * derived scalars (StarPower, Standing, Bankability, Quote). Ported from
 * callback/engine/actor/standing.py; constants unchanged.
 */
import { clamp } from '../core/util.ts';

export interface Standing {
  readonly heat: number;
  readonly prestige: number;
  readonly affection: number;
  readonly notoriety: number;
}

export const PRESTIGE_DECAY = 0.992;
export const AFFECTION_DECAY = PRESTIGE_DECAY;
export const NOTORIETY_DECAY = 0.84;
/** A bankruptcy is public trouble: the same press for a person or a studio (interactions-plan §3a). */
export const BANKRUPTCY_NOTORIETY = 10;
/** The press a falling-out that leaks brings each side, per unit of the setback that brought it out (interactions-plan §3a). */
export const FEUD_NOTORIETY = 8;
/** Heat keeps this share each year, by the best billing worked that year (§4.3 v9). */
export const HEAT_KEEP = { idle: 0.8, bit: 0.865, supporting: 0.888, lead: 0.925 } as const;

const HEAT_BASE = 8.6;
const HEAT_ROI_COEF = 9.0;
const HEAT_ROI_CENTRE = 0.9;
/** §4.5's median film return, which `HEAT_ROI_CENTRE` sits just below. */
const DOC_ROI_MEDIAN = 0.97;
const HEAT_AUD_COEF = 0.2;
const HEAT_AUD_CENTRE = 52;
const PRESTIGE_CRITIC_COEF = 0.15;
const PRESTIGE_CRITIC_CENTRE = 57;
const PRESTIGE_NOTICES_COEF = 0.35;
const PRESTIGE_NOTICES_CENTRE = 54;
const AFFECTION_AUD_COEF = 0.14;
const AFFECTION_AUD_CENTRE = 55;

export const BILLING_WEIGHT = { lead: 1.0, supporting: 0.55, bit: 0.2, extra: 0 } as const;
export type Billing = keyof typeof BILLING_WEIGHT;

/** Gatekeeper weightings (§4.3 table): who is casting decides which meters matter. */
export const GATEKEEPERS = {
  tentpole: { heat: 0.55, prestige: 0.05, affection: 0.3, notoriety: -0.4 },
  auteur: { heat: 0.1, prestige: 0.65, affection: 0.05, notoriety: 0.05 },
  indie: { heat: 0.15, prestige: 0.4, affection: 0.1, notoriety: 0.0 },
  streamer: { heat: 0.35, prestige: 0.15, affection: 0.3, notoriety: 0.15 },
  network: { heat: 0.3, prestige: 0.1, affection: 0.45, notoriety: -0.55 },
  franchise: { heat: 0.45, prestige: 0.1, affection: 0.35, notoriety: -0.3 },
} as const;
export type Gatekeeper = keyof typeof GATEKEEPERS;

/** A new face is news: up to 2.4× across the first 9 credits, tapering linearly to 1×. */
export function discovery(credits: number): number {
  return credits >= 9 ? 1 : 2.4 - (1.4 * credits) / 9;
}

/** A hit on a $4M film and on a $140M film are not the same career event. */
export function reach(budget: number): number {
  return clamp(0.46 + 0.5 * Math.log10(Math.max(budget, 0.01)), 0.3, 1.7);
}

/**
 * §4.3's Heat centres sit a set distance from the doc's typical film (ROI median 0.97, §4.5; audience 55). Like
 * Prestige and Affection, they are read against this world's typical film instead (`norms`), so Heat measures a
 * hit against its time: a world whose films all earn more does not heat every actor up for ever.
 */
export function deltaHeat(bw: number, credits: number, budget: number, roi: number, audience: number, norms: Norms = DOC_NORMS): number {
  const roiCentre = HEAT_ROI_CENTRE + (norms.roi ?? DOC_ROI_MEDIAN) - DOC_ROI_MEDIAN;
  const audCentre = HEAT_AUD_CENTRE + norms.audience - AFFECTION_AUD_CENTRE;
  const result = HEAT_ROI_COEF * clamp(roi - roiCentre, -0.6, 2.2) + HEAT_AUD_COEF * (audience - audCentre);
  return bw * reach(budget) * (HEAT_BASE * news(credits) + discovery(credits) * result);
}

/**
 * How much a release is news just for having you in it (§4.3, "a new face is news; a known quantity is not"): the
 * whole of the discovery bonus on a first credit, fading with it, and none once you are known. Working at all is
 * worth Heat only while you are new. Before, it was worth the same to a veteran on every release, so anyone who
 * worked steadily ran hot whatever their films did: one ordinary lead a year held Heat above 100.
 */
export function news(credits: number): number {
  return discovery(0) * (discovery(credits) - 1) / (discovery(0) - 1);
}

/** The typical lead or supporting player's notices, measured over 6,196 released parts (mean 50.3). */
const HEAT_NOTICES_CENTRE = 50;

/**
 * Your own work moves your own Heat (§4.3, user's design call): the same release gives the player
 * who stood out more than the one who did not. The film still dampens it: its notices carry part of
 * the critic score, few people see a small film, and deltaHeat's box office and audience terms apply.
 * Judged on the same per-point scale as the film's audience.
 */
export function deltaHeatNotices(bw: number, credits: number, budget: number, notices: number, norms: Norms = DOC_NORMS): number {
  return bw * discovery(credits) * reach(budget) * HEAT_AUD_COEF * (notices - (HEAT_NOTICES_CENTRE + norms.notices - PRESTIGE_NOTICES_CENTRE));
}

/** The review and audience scores an ordinary part earns: Prestige and Affection are measured from these. */
export interface Norms { readonly critic: number; readonly notices: number; readonly audience: number; /** The typical performance (open-calendar §14.11). No doc gives one, so only a world that measured it has it. */ readonly perf?: number; /** The typical billed name's star power (open-calendar §14.11), weighed by billing, measured the same way. */ readonly star?: number; /** The typical director's Voice weight (§14.6), measured the same way. */ readonly voice?: number; /** The typical director's command (§7.6), measured the same way. */ readonly command?: number; /** The competition a typical release meets in its quarter (part-08 §8.6, world/seasons.ts crowdOf), measured the same way. */ readonly crowd?: number; /** The median release's return (§4.3 Heat), measured the same way. */ readonly roi?: number; /** How far releases land from one another, measured the same way: the spread of audience scores, of the log of returns, and how much the two move together (part-09 §9.12). */ readonly spread?: { readonly audience: number; readonly roi: number; readonly link: number }; /** The share of its audience the typical release gets against the season and the films out with it (part-08 §8.6), measured the same way. */ readonly window?: number; /** What sequels kept of the films before them (part-09 §9.5), for films and for seasons of a show: running sums, each year's added to the last ones as they fade, so a year of few sequels moves them little. `asked` sequels whose star still worked, `back` of them led by that star; `xy` and `xx` the sums that give how much of how far a film's audience score stood from typical carried to the next (series.ts sequelKept). */ readonly sequels?: { readonly [medium in 'film' | 'show']: { readonly asked: number; readonly back: number; readonly xy: number; readonly xx: number } }; /** What the studio goals read (studio/goals.ts, design/open-calendar-redesign.md §15.5a), measured the same way: how widely films land on what the goals read, each kind's typical goal mix and records, and what each film kind and genre usually scores. */ readonly goals?: { /** The spread of critic scores. */ readonly critic: number; /** The mean and spread of the log of the gross. */ readonly gross: number; readonly grossSpread: number; /** The share of releases that belong to a series. */ readonly series: number; /** The typical goal mix of each kind of studio (studio/studios.ts STUDIO_KINDS key), over its open companies. */ readonly mean: Readonly<Record<string, readonly number[]>>; /** Each kind's usual records past money (its Prestige, usualReach and usualSeries), over its open companies with a release. */ readonly records: Readonly<Record<string, readonly number[]>>; /** What each film kind's releases usually score on each goal, and each genre's (a goal vector each). */ readonly kinds: Readonly<Record<string, readonly number[]>>; readonly genres: readonly (readonly number[])[]; } }
/** §4.3's fixed centres, from §4.5's reception table: used until a world has released films of its own. */
export const DOC_NORMS: Norms = { critic: PRESTIGE_CRITIC_CENTRE, notices: PRESTIGE_NOTICES_CENTRE, audience: AFFECTION_AUD_CENTRE };

export function deltaPrestige(bw: number, credits: number, critic: number, notices: number, norms: Norms = DOC_NORMS): number {
  return bw * discovery(credits) * (PRESTIGE_CRITIC_COEF * (critic - norms.critic) + PRESTIGE_NOTICES_COEF * (notices - norms.notices));
}

export function deltaAffection(bw: number, credits: number, budget: number, audience: number, norms: Norms = DOC_NORMS): number {
  return bw * discovery(credits) * reach(budget) * AFFECTION_AUD_COEF * (audience - norms.audience);
}

export function starPower(s: Standing): number {
  return 0.45 * s.heat + 0.3 * s.affection + 0.25 * s.prestige;
}

/**
 * open-calendar §14.11: the draw of a film with more names than its lead's. Each name takes a share of the draw still
 * missing: how far it beats the world's `typical` one, out of the way left to 100, times its billing, and each counts
 * half as much as the one before, strongest first. Every film has a usual cast of typical names, so a name no better
 * known than they are brings nobody new; a first big name adds real sales, a fifth almost none, and the draw never
 * passes 100. A world that has not measured its typical name yet gives nothing. Added performances lift a film's
 * acting by the same rule against the typical performance (production.ts ensembleCraft).
 */
export function drawWithMoreNames(draw: number, names: readonly { readonly star: number; readonly weight: number }[], typical: number | undefined): number {
  if (typical === undefined || typical >= 100) return draw;
  const pulls = names.map((n) => clamp((n.star - typical) / (100 - typical), 0, 1) * n.weight).sort((a, b) => b - a);
  return 100 - pulls.reduce((missing, pull, k) => missing * (1 - pull / 2 ** k), 100 - draw);
}

/** StarPower net of scandal: the one scalar every gate reads. */
export function standingScore(s: Standing): number {
  return clamp(starPower(s) - 0.2 * Math.max(0, s.notoriety - 55), 0, 100);
}

export function bankability(s: Standing, recentRoiNormalized: number): number {
  return 0.6 * s.heat + 0.25 * recentRoiNormalized + 0.15 * s.affection - 0.2 * Math.max(0, s.notoriety - 55);
}

/** Asking price in $M: deliberately exponential, so the climb feels like a climb. */
export function quote(s: Standing, recentRoiNormalized: number, eraMultiplier = 1): number {
  return 0.05 * Math.exp(0.07 * bankability(s, recentRoiNormalized)) * eraMultiplier;
}

export function gatekeeperScore(s: Standing, g: Gatekeeper): number {
  const w = GATEKEEPERS[g];
  return w.heat * s.heat + w.prestige * s.prestige + w.affection * s.affection + w.notoriety * s.notoriety;
}

/**
 * Standing bands, in words. callback/engine/simulation/bands.py used 20/40/60/80 for one actor in
 * an empty world; in a populated world Standing (StarPower net of scandal) tops out near 70, so the
 * bands are recalibrated to the working population: "a star" is roughly its top 2% (engine
 * DESIGN.md; playtest E4 found the old top bands unreachable).
 */
export const STANDING_BANDS = [
  [0, 'unknown'], [10, 'working'], [22, 'in demand'], [33, 'sought after'], [45, 'a star'],
] as const;

export function band(value: number, bands: readonly (readonly [number, string])[]): string {
  let label = bands[0]?.[1] ?? '';
  for (const [lo, text] of bands) if (value >= lo) label = text;
  return label;
}

export function standingBand(score: number): string {
  return band(score, STANDING_BANDS);
}

/** 0 = unknown … 4 = a star. */
export function standingRank(score: number): number {
  let r = 0;
  STANDING_BANDS.forEach(([lo], i) => { if (score >= lo) r = i; });
  return r;
}
