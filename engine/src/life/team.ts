/**
 * design/open-calendar-redesign.md §13.1 — your team. You hire an agent or a publicist yourself.
 * You pay either a share of your earnings or a set yearly fee. A better person costs more to hire
 * and says yes less often; a generous offer raises the odds. A job you have not filled costs
 * nothing and gives nothing. The manager and lawyer are not built yet (no effect is defined).
 */
import { clamp } from '../core/util.ts';

/** A share of everything you earn, or a set fee per year in $M. */
export type Terms = { readonly kind: 'percent'; readonly rate: number } | { readonly kind: 'fixed'; readonly perYear: number };

export type Job = 'agent' | 'publicist';

/** `quality` is the hire's standing score when they signed; it fixes what the job is worth. */
export interface Hire {
  readonly person: number;
  readonly terms: Terms;
  readonly quality: number;
}

export interface TeamState {
  readonly agent: Hire | null;
  readonly publicist: Hire | null;
}

export const NO_TEAM: TeamState = { agent: null, publicist: null };

/** A percentage of 20% counts as a full-value offer; a fee of $0.3M a year counts as full value. */
const FULL_RATE = 0.2;
const FULL_FEE = 0.3;

/** How generous an offer looks to the candidate, from 0 to 1. */
export function offerValue(t: Terms): number {
  return t.kind === 'percent' ? clamp(t.rate / FULL_RATE, 0, 1) : clamp(t.perYear / FULL_FEE, 0, 1);
}

/**
 * The chance a candidate says yes. A candidate with a higher standing than yours is pickier, so
 * they need a better offer. A generous offer lifts the chance, whatever its form.
 */
export function acceptChance(candidate: number, player: number, t: Terms): number {
  const z = 1.2 - 0.05 * (candidate - player) + 3 * offerValue(t);
  return 1 / (1 + Math.exp(-z));
}

/** What the team costs you this year: each percentage of gross, plus each set fee. */
export function teamCosts(team: TeamState, gross: number): number {
  let cost = 0;
  for (const h of [team.agent, team.publicist]) {
    if (!h) continue;
    cost += h.terms.kind === 'percent' ? h.terms.rate * Math.max(0, gross) : h.terms.perYear;
  }
  return cost;
}

/** How much a publicist softens bad press: 0 with none, up to half for the best. */
export function publicistShield(team: TeamState): number {
  return team.publicist ? clamp(team.publicist.quality / 200, 0, 0.5) : 0;
}

/** Share of the shielded gain a publicist lifts a release by (§13.1). Lowered from 1 after the medium runs. */
export const LIFT_SHARE = 0.5;

/**
 * Heat a publicist adds around a release (§13.1). It is a share of the heat the release already earned:
 * the shield (up to half) times the gain, so a flop gets nothing. Old formula: a flat 8 × shield (up to 4 a release).
 */
export function releaseLift(team: TeamState, heatGain: number): number {
  return LIFT_SHARE * publicistShield(team) * Math.max(0, heatGain);
}
