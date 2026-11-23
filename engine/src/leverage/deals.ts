/**
 * design/open-calendar-redesign.md §14.11, §15.8 and part-06-leverage.md §6.3, §6.5 —
 * Wage and deal negotiation for both actors and directors:
 * - Upfront fee pushing (counter-offers anchored to quote and leverage)
 * - Trading upfront salary for backend equity (net profit points or first-dollar gross)
 * - Trading fee for contractual creative control (script approval for actors, final cut for directors)
 * - Organic leverage ratios and probabilistic studio counter-evaluations with seeded noise.
 */
import { clamp, sigmoid } from '../core/util.ts';
import type { Rng } from '../core/rng.ts';

export type NegotiationStrategy = 'push_fee' | 'trade_points' | 'creative_clause';

export interface DealTerms {
  readonly fee: number; // $M
  readonly points: number; // percentage (0.0 to 10.0%)
  readonly pointsKind: 'none' | 'net_points' | 'first_dollar_gross';
  readonly hasScriptApproval: boolean;
  readonly hasFinalCut: boolean;
}

export interface NegotiationResult {
  readonly outcome: 'accepted' | 'compromise' | 'rejected' | 'walkaway';
  readonly revisedTerms: DealTerms;
  readonly goodwillDelta: number;
  readonly summary: string;
}

/**
 * Calculates artist's leverage in negotiation relative to studio's market power:
 * Combines Standing, Agent Reach, studio risk appetite, and project scale with organic noise.
 */
export function calculateNegotiationLeverage(
  artistStandingScore: number,
  agentReach = 0,
  studioRiskAppetite = 1.0,
  studioUrgency = 1.0,
  noise = 0,
): number {
  const artistPower = 0.65 * clamp(artistStandingScore, 0, 100) + 0.35 * clamp(agentReach, 0, 100);
  const studioPower = 50 * (1.1 / Math.max(0.4, studioRiskAppetite)) / Math.max(0.5, studioUrgency);
  const ratio = artistPower / Math.max(12, studioPower);
  return clamp(ratio + noise, 0.1, 3.5);
}

/**
 * Evaluates a counter-offer from an actor or director (§14.11):
 * Produces authentic studio responses with trade-offs.
 */
export function evaluateCounterOffer(
  strategy: NegotiationStrategy,
  initialFee: number,
  leverage: number,
  budget: number,
  isDirector: boolean,
  rng: Rng,
): NegotiationResult {
  const noise = rng.gauss(0, 0.12);
  const effectiveLeverage = clamp(leverage + noise, 0.1, 4.0);

  const baseTerms: DealTerms = {
    fee: initialFee,
    points: 0,
    pointsKind: 'none',
    hasScriptApproval: false,
    hasFinalCut: false,
  };

  switch (strategy) {
    case 'push_fee': {
      // Demanding +35% upfront salary
      const askMultiplier = 1.35;
      const acceptOdds = sigmoid(2.2 * (effectiveLeverage - 1.05));
      const compromiseOdds = sigmoid(2.0 * (effectiveLeverage - 0.70));

      if (rng.chance(acceptOdds)) {
        return {
          outcome: 'accepted',
          revisedTerms: { ...baseTerms, fee: Math.round(initialFee * askMultiplier * 1000) / 1000 },
          goodwillDelta: -1,
          summary: `The studio accepted your salary counter-offer of $${(initialFee * askMultiplier).toFixed(3)}M.`,
        };
      }
      if (rng.chance(compromiseOdds)) {
        const compMultiplier = 1.15 + rng.uniform(0, 0.05);
        return {
          outcome: 'compromise',
          revisedTerms: { ...baseTerms, fee: Math.round(initialFee * compMultiplier * 1000) / 1000 },
          goodwillDelta: 0,
          summary: `The studio pushed back on your ask, but agreed to a bump to $${(initialFee * compMultiplier).toFixed(3)}M.`,
        };
      }
      if (effectiveLeverage < 0.45 && rng.chance(0.35)) {
        return {
          outcome: 'walkaway',
          revisedTerms: baseTerms,
          goodwillDelta: -8,
          summary: `The studio balked at your salary demand and broke off negotiations.`,
        };
      }
      return {
        outcome: 'rejected',
        revisedTerms: baseTerms,
        goodwillDelta: -2,
        summary: `The studio rejected your salary increase. The original offer remains on the table.`,
      };
    }

    case 'trade_points': {
      // Trading 30% upfront fee for 3% to 6% backend equity
      const feeCut = 0.70;
      const pointsOffered = Math.round(clamp(2.5 + 2.0 * effectiveLeverage, 2.0, 7.5) * 10) / 10;
      const pointsKind = effectiveLeverage >= 2.0 && budget >= 50 ? 'first_dollar_gross' : 'net_points';
      const acceptOdds = sigmoid(2.4 * (effectiveLeverage - 0.65));

      if (rng.chance(acceptOdds)) {
        return {
          outcome: 'accepted',
          revisedTerms: {
            fee: Math.round(initialFee * feeCut * 1000) / 1000,
            points: pointsOffered,
            pointsKind,
            hasScriptApproval: false,
            hasFinalCut: false,
          },
          goodwillDelta: 3,
          summary: `The studio welcomed the pay cut ($${(initialFee * feeCut).toFixed(3)}M) and granted ${pointsOffered}% ${pointsKind === 'first_dollar_gross' ? 'First-Dollar Gross' : 'Net Profit Points'}.`,
        };
      }
      return {
        outcome: 'compromise',
        revisedTerms: {
          fee: Math.round(initialFee * 0.80 * 1000) / 1000,
          points: 2.0,
          pointsKind: 'net_points',
          hasScriptApproval: false,
          hasFinalCut: false,
        },
        goodwillDelta: 1,
        summary: `The studio countered with a moderate equity package: 2.0% Net Points with a modest fee discount.`,
      };
    }

    case 'creative_clause': {
      // Trading 35% upfront salary for creative approval or final cut
      const feeCut = 0.65;
      const acceptOdds = sigmoid(2.2 * (effectiveLeverage - 0.90));

      if (rng.chance(acceptOdds)) {
        return {
          outcome: 'accepted',
          revisedTerms: {
            fee: Math.round(initialFee * feeCut * 1000) / 1000,
            points: 0,
            pointsKind: 'none',
            hasScriptApproval: !isDirector,
            hasFinalCut: isDirector,
          },
          goodwillDelta: -1,
          summary: isDirector
            ? `In exchange for a fee cut ($${(initialFee * feeCut).toFixed(3)}M), the studio contractually guaranteed you Final Cut.`
            : `In exchange for a fee cut ($${(initialFee * feeCut).toFixed(3)}M), the studio granted you contractual Script Approval.`,
        };
      }
      return {
        outcome: 'rejected',
        revisedTerms: baseTerms,
        goodwillDelta: -3,
        summary: isDirector
          ? `The studio refused to yield Final Cut. The standard commercial terms remain open.`
          : `The studio refused contractual Script Approval. The standard acting offer stands.`,
      };
    }
  }
}

/**
 * Calculates box office backend payout for profit points at release (§14.4, §16.3).
 */
export function calculateBackendBonus(
  gross: number,
  budget: number,
  points: number,
  pointsKind: 'none' | 'net_points' | 'first_dollar_gross',
): number {
  if (points <= 0 || pointsKind === 'none') return 0;
  if (pointsKind === 'first_dollar_gross') {
    return Math.round(gross * (points / 100) * 1000) / 1000;
  }
  // Net points: pays share on profits above 2.2x budget (break-even benchmark)
  const breakEven = budget * 2.2;
  const profit = Math.max(0, gross - breakEven);
  return Math.round(profit * (points / 100) * 1000) / 1000;
}
