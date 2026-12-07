/**
 * design/open-calendar-redesign.md §14.3, §14.4 and part-07-the-director.md §7.6, §7.7 —
 * shoot styles, budget overages, test screenings, and final cut.
 *
 * Five shoot styles trade performance ceiling against schedule, money, and cast goodwill.
 * Overage% = 0.35·ambition + 0.40·chaos − efficiency + noise.
 * When overage exceeds 25%, the studio seizes final cut unless the director has earned it.
 */
import { clamp } from '../core/util.ts';

export type ShootStyleKey = 'heavy_coverage' | 'long_takes' | 'many_takes' | 'improvisation' | 'lean_and_fast';

export interface ShootStyleDef {
  readonly key: ShootStyleKey;
  readonly label: string;
  readonly detail: string;
  /** Modifier to performance ceiling / mean */
  readonly perfMod: number;
  /** Chaos tilt added to shooting */
  readonly chaosTilt: number;
  /** Risk modifier to overage */
  readonly overageTilt: number;
  /** Strain on cast / crew relations */
  readonly goodwillDelta: number;
}

export const SHOOT_STYLES: Record<ShootStyleKey, ShootStyleDef> = {
  heavy_coverage: {
    key: 'heavy_coverage',
    label: 'Heavy coverage',
    detail: 'Shoot every angle. Gives maximum safety in the editing room at the cost of time.',
    perfMod: 0,
    chaosTilt: -0.15,
    overageTilt: 0.10,
    goodwillDelta: 0,
  },
  long_takes: {
    key: 'long_takes',
    label: 'Long master takes',
    detail: 'Elaborate choreography and unbroken shots. Highlights craft; one slip ruins the take.',
    perfMod: 4,
    chaosTilt: 0.20,
    overageTilt: 0.15,
    goodwillDelta: 0,
  },
  many_takes: {
    key: 'many_takes',
    label: 'Dozens of takes',
    detail: 'Push the cast past exhaustion to find genuine emotion. Expensive and punishing.',
    perfMod: 6,
    chaosTilt: 0.10,
    overageTilt: 0.25,
    goodwillDelta: -2,
  },
  improvisation: {
    key: 'improvisation',
    label: 'Loose improvisation',
    detail: 'Abandon the script when actors find lightning. High ceiling, high unpredictability.',
    perfMod: 5,
    chaosTilt: 0.30,
    overageTilt: 0.05,
    goodwillDelta: 1,
  },
  lean_and_fast: {
    key: 'lean_and_fast',
    label: 'Lean and fast',
    detail: 'Move on after two takes. Keeps the production under budget, but limits nuance.',
    perfMod: -2,
    chaosTilt: -0.25,
    overageTilt: -0.20,
    goodwillDelta: 0,
  },
};

/**
 * Budget overage percentage (§14.3):
 * Overage% = 0.35·ambition + 0.40·chaos − efficiency + noise.
 * Returns decimal fraction (e.g. 0.15 = 15% over budget; negative = under budget).
 */
export function calculateOverage(ambition: number, chaos: number, efficiency: number, noise = 0): number {
  const normAmbition = clamp(ambition / 100, 0, 1);
  const normChaos = clamp(chaos, 0, 1);
  const normEff = clamp(efficiency / 100, 0, 1);
  return clamp(0.35 * normAmbition + 0.40 * normChaos - 0.45 * normEff + noise, -0.25, 0.85);
}

/**
 * Is the director entitled to final cut (§14.4)?
 * Earned by: standing >= 70, or two consecutive profitable films, or self-financing.
 */
// orphan-ok: Qualification check (§14.4) for director final cut entitlement
export function hasEarnedFinalCut(directorStanding: number, consecutiveHits: number, selfFinanced: boolean): boolean {
  if (selfFinanced) return true;
  if (directorStanding >= 70) return true;
  if (consecutiveHits >= 2) return true;
  return false;
}

/**
 * Resolves edit cut resolution between director and studio:
 * If studio has cut and test scores are weak, studio imposes a commercial cut
 * unless the director accepts or disowns with a pseudonym.
 */
// orphan-ok: Edit resolution algorithm (§14.4) between director vision and studio test cuts
export function resolveEditCut(
  rawQuality: number,
  directorPrestige: number,
  hasFinalCut: boolean,
  _studioRiskAppetite: number,
  disowned = false,
) {
  if (disowned) {
    return {
      finalQuality: clamp(rawQuality - 5, 0, 100),
      directorCredit: 'Alan Smithee',
      studioGoodwillDelta: -4,
      notorietyGain: 6,
    };
  }

  if (hasFinalCut) {
    // Steered by auteur prestige
    const artisticBoost = 0.05 * (directorPrestige - 50);
    return {
      finalQuality: clamp(rawQuality + artisticBoost, 0, 100),
      directorCredit: 'director',
      studioGoodwillDelta: 0,
      notorietyGain: 0,
    };
  }

  // Studio cut: trims low-scoring edges toward middle
  const studioCut = rawQuality < 50 ? rawQuality + 4 : rawQuality - 2;
  return {
    finalQuality: clamp(studioCut, 0, 100),
    directorCredit: 'director',
    studioGoodwillDelta: 1,
    notorietyGain: 0,
  };
}

/** §7.6: each name added to a package raises chaos, more for a bigger name. */
export function ensembleChaos(bankability: number): number {
  return 0.04 + (0.13 - 0.04) * Math.min(1, Math.max(0, bankability) / 100);
}

/**
 * §7.6 / part-04 §4.7: how calm a film is before anyone is on set. It starts from budget pressure (`pressure`,
 * studios.ts sizePressure: 0 at the bottom of the studio's range, 1 at its top, up to 2 past it).
 */
export function startingChaos(pressure: number, noise: number): number {
  return clamp(0.15 + 0.3 * clamp(pressure, 0, 2) + noise, 0.05, 0.95);
}

/**
 * §7.6: what the people add once cameras roll. `commandGap` is the world's typical director command minus this
 * director's (points; a stronger hand calms the set), `clashes` counts director/lead pairs with a history of clashing,
 * `coldness` is how much they dislike each other on average, 0 to 1.
 */
export function setChaos(commandGap: number, clashes: number, coldness: number): number {
  return 0.006 * commandGap + 0.06 * clashes + 0.2 * clamp(coldness, 0, 1);
}

/** §7.6: chemistry on screen follows how the people feel about each other. Strangers read 50. `meanAff` is -100 to 100. */
export function chemistry(meanAff: number, noise: number): number {
  return clamp(50 + 0.3 * meanAff + noise, 0, 100);
}

/**
 * §7.6 setbacks: the chance a shooting quarter loses days. A curve of the set's chaos, rare on a calm set and climbing
 * steeply as it comes apart, plus the genre's own risk (`genre/traits.ts`: a range, drawn per world).
 */
/** How much a setback frays the director's and the leads' feelings for each other, per unit of its size (interactions-plan §3a). */
export const SETBACK_STRAIN = 4;

export function setbackChance(chaos: number, genreRisk: number): number {
  return clamp(chaos * chaos + genreRisk, 0, 0.5);
}

/** How bad a setback is: a draw from 0 to 1 scaled by the set's chaos. Above 1 the shoot loses a quarter, so only a set past 0.5 can. */
export function setbackSeverity(u: number, chaos: number): number {
  return u * (0.5 + chaos);
}
