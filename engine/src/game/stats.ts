/**
 * The one way a person's standing and skill numbers change (part-04 §4.3): craft, gift, heat, prestige,
 * affection, notoriety, recognition and drive, each held between 0 and 100. No other file writes
 * these columns; test/layering.test.ts enforces it. How much to move is decided by the caller.
 */
import { clamp } from '../core/util.ts';

export type Stat = 'craft' | 'gift' | 'heat' | 'prestige' | 'affection' | 'notoriety' | 'recognition' | 'drive';

/** Any draft that holds the people table. */
export interface StatDraft {
  readonly people: {
    get(col: Stat, person: number): number;
    set(col: Stat, person: number, value: number): void;
  };
}

/** Replace a value: a new person, a yearly fade, an admin edit. */
export function setStat(d: StatDraft, person: number, stat: Stat, value: number): void {
  d.people.set(stat, person, clamp(value, 0, 100));
}

/** Raise (positive) or lower (negative). */
export function addStat(d: StatDraft, person: number, stat: Stat, delta: number): void {
  setStat(d, person, stat, d.people.get(stat, person) + delta);
}

/**
 * A studio's or a series' standing meters (interactions-plan §3a), through the same door as a person's. They are
 * measured against a typical film, so Prestige and Affection can be below 0; Notoriety, trouble, never is.
 */
export type HouseMeter = 'prestige' | 'notoriety' | 'affection';

export interface HouseDraft {
  readonly studios: { get(col: 'prestige' | 'notoriety', i: number): number; set(col: 'prestige' | 'notoriety', i: number, value: number): void };
  readonly franchises: { get(col: 'affection', i: number): number; set(col: 'affection', i: number, value: number): void };
}

export function setStudioMeter(d: HouseDraft, studio: number, meter: 'prestige' | 'notoriety', value: number): void {
  d.studios.set(meter, studio, meter === 'notoriety' ? Math.max(0, value) : value);
}

export function setSeriesMeter(d: HouseDraft, series: number, meter: 'affection', value: number): void {
  d.franchises.set(meter, series, value);
}
