/**
 * design/open-calendar-redesign.md §11.3 and part-04 §4.5 — the agent is a person and a trade-off.
 * A big agency gets you into rooms but pushes its own packages (its own ambition, not yours); a
 * boutique fights for you with less reach. Both take a cut. Nobody signs you automatically.
 */
import { clamp } from '../core/util.ts';

export type AgencyKind = 'big' | 'boutique';

/** An agent's reach is their own Standing score. */
export function agencyKind(reach: number): AgencyKind {
  return reach >= 40 ? 'big' : 'boutique';
}

export function agentCut(kind: AgencyKind): number {
  return kind === 'big' ? 0.15 : 0.1;
}

/** How much more often casting sees you. */
export function agentReach(kind: AgencyKind, reach: number): number {
  return kind === 'big' ? 1.6 + reach / 60 : 1.3 + reach / 100;
}

/**
 * Whose wants shape the offers you get: a big agency blends in its own ambition (it pushes its
 * packages); a boutique keeps yours.
 */
export function agentBlend(kind: AgencyKind): number {
  return kind === 'big' ? 0.5 : 0.1;
}

/** Would an agent take this person on? `visible` is Recognition and Heat, 0–100. */
export function signChance(kind: AgencyKind, visible: number): number {
  const bar = kind === 'big' ? 45 : 18;
  return clamp(0.05 + 0.03 * (visible - bar), 0, 0.85);
}

export const AGENCY_WORDS: Record<AgencyKind, string> = {
  big: 'a big agency: they get you into rooms, push their own packages, and take 15%',
  boutique: 'a boutique: they fight for you, reach fewer rooms, and take 10%',
};
