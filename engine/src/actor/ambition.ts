/**
 * design/open-calendar-redesign.md §11.1 — ambition is a mechanic, merged with tendencies: a
 * person's whole personality is six weights (Work, Prize, Fortune, Run, Franchise, Voice) that sum
 * to 1, plus drive. This module holds the vector's pure maths: the offer-mix tilt, the derived
 * temperament, drift and drive. part-00 §0.4 is the source of the six ambitions.
 */
import { clamp } from '../core/util.ts';

export const AMBITIONS = ['work', 'prize', 'fortune', 'run', 'franchise', 'voice'] as const;
export type Ambition = (typeof AMBITIONS)[number];
export type Weights = readonly [number, number, number, number, number, number];

export const AMBITION_NAMES: Record<Ambition, string> = {
  work: 'The Work', prize: 'The Prize', fortune: 'The Fortune', run: 'The Run', franchise: 'The Franchise', voice: 'The Voice',
};
export const AMBITION_LINES: Record<Ambition, string> = {
  work: 'To be good. Measured by your best notices.',
  prize: 'To be honoured. Measured by the awards you win.',
  fortune: 'To be rich, and stay that way.',
  run: 'To keep working, year after year.',
  franchise: 'To be the face of something huge.',
  voice: 'To make your own films, your own way.',
};

/** Film kinds: what a studio is making. */
export const KINDS = ['indie', 'studio', 'tentpole', 'sequel', 'prestige', 'tv'] as const;
export type FilmKind = (typeof KINDS)[number];

export function dot(a: Weights | readonly number[], b: Weights | readonly number[]): number {
  let s = 0;
  for (let i = 0; i < 6; i++) s += (a[i] as number) * (b[i] as number);
  return s;
}

/** The facts about a role that a person can see when deciding (world-sim §4.2: perceived inputs). */
export interface RoleFacts {
  /** The script as this person reads it (true quality plus their own noise). */
  readonly scriptRead: number;
  readonly directorSkill: number;
  readonly directorPrestige: number;
  readonly fee: number;
  readonly quote: number;
  readonly budget: number;
  readonly franchise: boolean;
  readonly series: boolean;
  readonly billing: number;
  /** The studio's Prestige: its films' usual reviews against a typical film's, in critic points (interactions-plan §3a). 0 = unknown or typical. */
  readonly studioPrestige?: number;
  /** The studio's Notoriety: trouble on its sets and in its books (interactions-plan §3a). 0 = none. */
  readonly studioNotoriety?: number;
}

/**
 * What a role offers each ambition, from its facts (world-sim §4.2's f_k), never from a table of
 * kinds (§12.3). Each value is roughly −1..1.
 */
export function roleFeatures(f: RoleFacts): Weights {
  const script = clamp((f.scriptRead - 55) / 25, -1, 1);
  const auteur = clamp((f.directorPrestige - 40) / 40, -1, 1);
  // A respected house is a step toward prizes, as a respected director is; a house whose sets fight costs those who want the work and a steady one.
  const house = clamp((f.studioPrestige ?? 0) / 10, -1, 1);
  const trouble = clamp((f.studioNotoriety ?? 0) / 40, 0, 1);
  return [
    clamp(script + 0.5 * (f.directorSkill - 50) / 30 - 0.5 * trouble, -1, 1.2),
    clamp(0.6 * script + 0.6 * auteur + 0.4 * house + (f.billing === 0 ? 0.2 : 0), -1, 1.2),
    clamp(Math.log((f.fee + 0.005) / (f.quote + 0.005)) / 2 + (f.budget >= 60 ? 0.2 : 0), -1, 1.2),
    clamp((f.series ? 0.9 : 0.4) + (f.billing === 2 ? -0.2 : 0) - 0.5 * trouble, -1, 1.2),
    f.franchise ? 1 : f.budget >= 60 ? 0.4 : -0.3,
    clamp(auteur + (f.budget < 10 ? 0.3 : -0.3), -1, 1.2),
  ];
}

/** How much a person wants a role: their weights over its features (the vector as w_k). */
export function appeal(w: Weights | readonly number[], f: RoleFacts): number {
  return dot(w, roleFeatures(f));
}

/** Derived temperament (§11.1, never stored). */
export function riskAppetite(w: Weights | readonly number[]): number {
  return clamp((w[1] as number) + (w[5] as number) - (w[3] as number) - (w[2] as number), -1, 1);
}

// orphan-ok: Public analytical helper evaluating craft-first ambition bias
export function craftLean(w: Weights | readonly number[]): number {
  return w[0] as number;
}

// orphan-ok: Public analytical helper evaluating commercial-first ambition bias
export function moneyLean(w: Weights | readonly number[]): number {
  return (w[2] as number) + (w[4] as number);
}

export function normalise(w: readonly number[]): Weights {
  const s = w.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  return w.map((x) => Math.max(0, x) / s) as unknown as Weights;
}

// orphan-ok: Public analytical helper identifying top ambition from weights vector
export function mainAmbition(w: Weights | readonly number[]): Ambition {
  let best = 0;
  for (let i = 1; i < 6; i++) if ((w[i] as number) > (w[best] as number)) best = i;
  return AMBITIONS[best] as Ambition;
}

/** The player's starting vector: the main ambition takes most of the weight; the background leans. */
export function playerWeights(main: Ambition, lean: Ambition): Weights {
  const w = [0.04, 0.04, 0.04, 0.04, 0.04, 0.04];
  w[AMBITIONS.indexOf(main)] = 0.7;
  w[AMBITIONS.indexOf(lean)] = (w[AMBITIONS.indexOf(lean)] as number) + 0.14;
  return normalise(w);
}

export interface DriftInputs {
  readonly age: number;
  /** This year's progress per ambition, −1..1. */
  readonly progress: readonly number[];
  /** True when cash is under one year of the lifestyle floor. */
  readonly moneyTrouble: boolean;
}

/**
 * §11.1 drift: getting what you want quiets that want; money trouble raises Fortune; age raises
 * Run and Voice and lowers Franchise. Small steps, so a life changes shape over decades.
 */
export function drift(w: Weights, d: DriftInputs): Weights {
  const next = w.map((x, i) => x * (1 - 0.06 * Math.max(0, d.progress[i] as number)));
  if (d.moneyTrouble) next[2] = (next[2] as number) + 0.03;
  if (d.age > 40) {
    next[3] = (next[3] as number) + 0.004;
    next[5] = (next[5] as number) + 0.003;
    next[4] = (next[4] as number) * 0.99;
  }
  return normalise(next);
}

/** Drive moves by 8 × Σ w·progress each year, toward a resting point of 55. */
export function nextDrive(drive: number, w: Weights | readonly number[], progress: readonly number[]): number {
  return clamp(drive + 8 * dot(w, progress) + 0.1 * (55 - drive), 0, 100);
}

export function driveSentence(drive: number, rising: boolean): string {
  if (drive >= 75) return rising ? 'You wake up wanting to work.' : 'You still love this. Most days.';
  if (drive >= 55) return rising ? 'This is starting to feel like the life you wanted.' : 'You’re doing fine. You’re not sure it’s what you wanted.';
  if (drive >= 35) return 'Some mornings it’s hard to remember why you started.';
  return 'You’ve stopped wanting it. People can tell.';
}
