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

/** Film kinds, read by §11.1's offer-mix table. */
export const KINDS = ['indie', 'studio', 'tentpole', 'sequel', 'prestige', 'tv'] as const;
export type FilmKind = (typeof KINDS)[number];

/**
 * §11.1's table as numbers: for each kind, how much each ambition wants it (+1 "more of",
 * −1 "less of"). The town reads what you want and includes you as a candidate with weight
 * 1 + 1.5 × (this row · your weights), so a full-weight match is about 2.5:1 against a mismatch.
 */
export const KIND_APPEAL: Record<FilmKind, Weights> = {
  //          work prize fortune run franchise voice
  indie:    [0.6, 0.3, -0.6, 0.0, -0.6, 0.8],
  studio:   [0.0, -0.2, 0.4, 0.6, 0.0, -0.6],
  tentpole: [-0.8, -0.6, 1.0, -0.4, 0.4, -0.8],
  sequel:   [-0.4, -0.8, 0.6, 0.2, 1.0, -0.6],
  prestige: [0.8, 1.0, -0.4, 0.0, -0.8, 0.4],
  tv:       [0.0, -0.4, 0.2, 1.0, 0.0, -0.4],
};

export function dot(a: Weights | readonly number[], b: Weights | readonly number[]): number {
  let s = 0;
  for (let i = 0; i < 6; i++) s += (a[i] as number) * (b[i] as number);
  return s;
}

/** How strongly the town puts you up for a film of this kind (always ≥ 0.25). */
export function kindTilt(w: Weights | readonly number[], kind: FilmKind): number {
  return Math.max(0.25, 1 + 1.5 * dot(w, KIND_APPEAL[kind]));
}

/** Derived temperament (§11.1, never stored). */
export function riskAppetite(w: Weights | readonly number[]): number {
  return clamp((w[1] as number) + (w[5] as number) - (w[3] as number) - (w[2] as number), -1, 1);
}
export function craftLean(w: Weights | readonly number[]): number {
  return w[0] as number;
}
export function moneyLean(w: Weights | readonly number[]): number {
  return (w[2] as number) + (w[4] as number);
}

export function normalise(w: readonly number[]): Weights {
  const s = w.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  return w.map((x) => Math.max(0, x) / s) as unknown as Weights;
}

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
