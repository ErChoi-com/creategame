/**
 * design/open-calendar-redesign.md §12.3 (the cut): no health, strain or addiction is stored.
 * People retire and die by an age hazard computed from age alone; low drive can push a person
 * into early retirement (§11.1). part-11 §11.7's mortality, without a health stat. Drive is the
 * one life input left in the performance roll: wanting it shows on camera (part-04 §4.7 Condition).
 */
import { clamp } from '../core/util.ts';

/** Yearly chance of death at this age (Gompertz). The player's career ends at 90 regardless. */
export function deathChance(age: number): number {
  return clamp(0.0005 * Math.exp(0.09 * (age - 30)), 0, 0.6);
}

/** Yearly chance an NPC stops working: age, low drive, and years without a credit. */
export function retireChance(age: number, drive: number, idleYears: number): number {
  return (age > 60 ? 0.02 + 0.012 * (age - 60) : 0) + (drive < 25 ? 0.12 : 0) + (idleYears >= 5 && age > 35 ? 0.05 : 0) + (idleYears >= 8 ? 0.1 : 0);
}

/** §4.7's Condition input, from drive alone: 55 + 0.45 × drive (a drive of 55 reads as 80). */
export function condition(drive: number): number {
  return clamp(55 + 0.45 * drive, 0, 100);
}
