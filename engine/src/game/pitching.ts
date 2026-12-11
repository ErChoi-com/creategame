/**
 * design/part-07-the-director.md §7.4 — who backs a film of the size you name. The budget is any amount: no list of
 * sizes. Two things set what it meets, and nothing else does: whether the town trusts you with that much
 * (`pitchChance`), and whether any studio can pay it. Which studio takes it leans to the ones that work at that size.
 */
import { standingScore } from '../actor/standing.ts';
import { slotsOf } from '../contacts/edges.ts';
import { pitchChance, pitchNeed } from '../director/director.ts';
import { affords, sizeInterest, sizeStretch, STUDIO_KINDS, studioSizes } from '../studio/studios.ts';
import { evaluateDirectorFriction, studioTendencies, type CultureCol, type DirectorFriction } from '../studio/tendencies.ts';
import { isOpen } from '../studio/companies.ts';
import type { World } from './world.ts';

/** The least a film is booked at, in $M: nothing is free to make, and a film's return needs a cost to be measured on. */
export const MIN_FILM_BUDGET = 0.001;

/** The one check of a budget somebody names, in $M. There is no top: past what any studio can pay, the odds just fall away. */
export function checkBudget(amount: number): number {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) throw new Error('A budget is an amount in $M, 0 or more: 0.5 is $500K, 120 is $120M.');
  return Math.max(MIN_FILM_BUDGET, amount);
}

/** What these rules read. A World and a draft of one both give it. */
export interface Town {
  readonly seed: number;
  readonly studios: { get(col: 'kind' | 'cash' | 'sizeShift' | 'closed' | CultureCol, i: number): number };
  readonly studioCount: number;
  readonly people: Pick<World['people'], 'get'>;
  readonly edges: Parameters<typeof slotsOf>[0];
  /** What each studio thinks of you. */
  readonly goodwill: Readonly<Record<number, number>>;
}

export function townOf(w: World): Town {
  return { seed: w.seed, studios: w.studios, studioCount: w.studios.count, people: w.people, edges: w.edges, goodwill: w.player.goodwill };
}

export interface Backer {
  readonly studio: number;
  readonly kind: number;
  readonly friction: DirectorFriction;
  /** How readily it could pay this, 0 to 1. */
  readonly means: number;
  /** How likely it is to be the one that takes it, against the others. */
  readonly weight: number;
}

/** The studios that would hear this pitch from you: all of them but those your reputation has closed (§14.8). */
export function backersFor(town: Town, director: number, budget: number): Backer[] {
  const p = town.people;
  const out: Backer[] = [];
  for (let studio = 0; studio < town.studioCount; studio++) {
    const kind = town.studios.get('kind', studio);
    const info = STUDIO_KINDS[kind];
    if (!info || !isOpen(town.studios, studio)) continue;
    const friction = evaluateDirectorFriction(town.goodwill[studio] ?? 0, studioTendencies(town.seed, town.studios, studio).riskAppetite, budget, p.get('prestige', director), p.get('craft', director));
    if (!friction.allowPitch) continue;
    const sizes = studioSizes(info, town.studios.get('sizeShift', studio));
    const means = sizeStretch(sizes, budget) * affords(town.studios.get('cash', studio), budget);
    out.push({ studio, kind, friction, means, weight: means * sizeInterest(sizes, budget) });
  }
  return out;
}

/** The odds a pitch at this budget is financed: their trust in you at this size, times whether anyone can pay it. */
export function pitchOdds(town: Town, director: number, budget: number, backers = backersFor(town, director, budget)): number {
  return pitchParts(town, director, budget).trust * backers.reduce((best, b) => Math.max(best, b.means), 0);
}

/** What goes into the town's trust in your pitch (read by pitchOdds and the debugger). */
export function pitchParts(town: Town, director: number, budget: number) {
  const p = town.people;
  const credits = p.get('dirCredits', director);
  let relationship = 0;
  for (const row of slotsOf(town.edges, director)) {
    relationship += Math.max(0, town.edges.get('aff', row)) * 0.05;
    if (town.edges.get('owed', row) > 0) relationship += 2.5 * town.edges.get('owed', row);
  }
  const standing = standingScore({ heat: p.get('heat', director), prestige: p.get('prestige', director), affection: p.get('affection', director), notoriety: p.get('notoriety', director) });
  const avgCritic = credits ? p.get('dirCriticSum', director) / credits : 0;
  const people = Math.min(relationship, 25);
  return { standing, credits, avgCritic, relationship: people, need: pitchNeed(budget), trust: pitchChance(standing, credits, avgCritic, people, budget) };
}
