/**
 * design/part-11-the-life.md §11.1 (health and Condition), §11.2 (addiction as an arc), §11.7
 * (mortality), and part-04 §4.8 (burnout): the half of the simulation that isn't the career and
 * that decides the career. Each value is shown to the player only once it matters.
 */
import { clamp } from '../core/util.ts';

export const TROUBLE = ['none', 'using', 'dependent', 'crisis', 'recovering'] as const;
export type Trouble = (typeof TROUBLE)[number];

/** Condition (§11.1), the multiplier in the performance roll; Resilience folds into strain. */
export function condition(health: number, strain: number, trouble: number): number {
  const load = [0, -4, 8, 18, 3][trouble] ?? 0;
  return clamp(70 + 0.2 * (health - 50) - 0.2 * strain - load, 0, 100);
}

/** A year of strain: busy quarters raise it, rest lowers it. */
export function nextStrain(strain: number, quartersWorked: number, lyingLow: boolean): number {
  const work = Math.max(0, quartersWorked - 2) * 12;
  return clamp(strain * 0.55 + work - (lyingLow ? 25 : 0), 0, 100);
}

/** A year of health: age, strain and trouble wear it down; rest restores a little. u, z are noise. */
export function nextHealth(health: number, age: number, strain: number, trouble: number, z: number): number {
  const ageing = age < 40 ? 0 : 0.04 * (age - 40) + (age > 70 ? 0.08 * (age - 70) : 0);
  const load = [0, 0.5, 2, 5, 0.5][trouble] ?? 0;
  return clamp(health + 1.2 - ageing - 0.04 * strain - load + 2.5 * z, 0, 100);
}

/** Next trouble stage. Low drive, strain and money pressure feed it; u is uniform. */
export function nextTrouble(trouble: number, strain: number, drive: number, broke: boolean, u: number): number {
  const pressure = 0.004 * strain + 0.005 * Math.max(0, 50 - drive) + (broke ? 0.03 : 0);
  switch (trouble) {
    case 0: return u < 0.005 + pressure * 0.5 ? 1 : 0;
    case 1: return u < 0.2 + pressure ? 2 : u > 0.75 ? 0 : 1;
    case 2: return u < 0.25 + pressure ? 3 : u > 0.85 ? 4 : 2;
    case 3: return u < 0.5 ? 4 : 3;
    default: return u < 0.12 + pressure * 0.5 ? 2 : u > 0.6 ? 0 : 4;
  }
}

/** Yearly chance of death: Gompertz in age, worse in poor health or crisis. */
export function deathChance(age: number, health: number, trouble: number): number {
  const base = 0.0005 * Math.exp(0.09 * (age - 30));
  return clamp(base * (1 + Math.max(0, 50 - health) / 25) + (trouble === 3 ? 0.01 : 0), 0, 0.6);
}

export function healthWords(health: number, strain: number, trouble: number): string | null {
  if (trouble === 3) return 'It’s a crisis now. People are worried.';
  if (trouble === 2) return 'It isn’t a habit any more. It’s a need.';
  if (trouble === 1) return 'You’re drinking more than you were.';
  if (health < 35) return 'Your body is starting to send bills.';
  if (strain > 60) return 'You’re running on fumes.';
  return null;
}
