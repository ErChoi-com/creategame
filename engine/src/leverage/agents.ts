/**
 * design/open-calendar-redesign.md §11.3 and §12.3, part-04 §4.5 — agents are people with their own
 * ambition weights and a client list. They sign whoever their own utility says is worth it: what
 * the client is likely to earn and become, weighed by what the agent wants, and how much room they
 * have. Big vs boutique is the agent's size (their own Standing) and how they split attention.
 * Both take a cut. Nobody is signed without saying yes.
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

/** How many clients an agent can carry before attention thins. */
export function capacity(kind: AgencyKind): number {
  return kind === 'big' ? 40 : 12;
}

/**
 * How much more often casting sees a client: reach, thinned by how many other clients share the
 * agent's attention.
 */
export function agentReach(kind: AgencyKind, reach: number, clients = 0): number {
  const attention = clamp(1.2 - clients / capacity(kind), 0.4, 1.2);
  return 1 + (kind === 'big' ? 0.6 + reach / 60 : 0.3 + reach / 100) * attention;
}

/** A big agency pushes its own packages: how much of its own wants it blends into yours. */
export function agentBlend(kind: AgencyKind): number {
  return kind === 'big' ? 0.5 : 0.1;
}

/** What a prospective client offers each of an agent's ambitions (the agent's f_k). */
export interface ClientFacts {
  readonly craft: number;
  readonly gift: number;
  readonly heat: number;
  readonly prestige: number;
  readonly recognition: number;
  readonly quote: number;
  readonly creditsPerYear: number;
}

export function clientFeatures(c: ClientFacts): number[] {
  return [
    clamp(c.craft / 60 - 0.6, -1, 1),
    clamp(c.prestige / 40 - 0.4, -1, 1),
    clamp(Math.log((c.quote + 0.01) / 0.1) / 3, -1, 1),
    clamp(c.creditsPerYear - 0.4, -1, 1),
    clamp((c.heat + c.recognition / 2) / 40 - 0.4, -1, 1),
    clamp(c.gift / 60 - 0.6, -1, 1),
  ];
}

/** The agent's utility for signing: their weights over the client's features, scaled by room. */
export function signUtility(agentWeights: readonly number[], c: ClientFacts, clients: number, kind: AgencyKind): number {
  const f = clientFeatures(c);
  let want = 0;
  for (let k = 0; k < 6; k++) want += (agentWeights[k] as number) * (f[k] as number);
  const visible = clamp((c.heat + c.recognition) / 30, 0, 1.5);
  const room = 1 - clients / capacity(kind);
  // A big agency wants people who are already visible; a boutique bets on the unknown.
  const bar = kind === 'big' ? 0.8 : 0.35;
  return room * (want + visible) - bar;
}

export const AGENCY_WORDS: Record<AgencyKind, string> = {
  big: 'a big agency: they get you into rooms, push their own packages, and take 15%',
  boutique: 'a boutique: they fight for you, reach fewer rooms, and take 10%',
};
