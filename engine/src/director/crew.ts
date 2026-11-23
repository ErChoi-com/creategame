/**
 * design/open-calendar-redesign.md §14.3, §14.11, §15.6 and part-07-the-director.md §7.9 —
 * The Unit: cinematographer, editor, composer, production designer, first AD.
 *
 * Each department brings a distinct mechanical lever to production:
 * - Cinematographer: visual polish, craft synergy, and camera language.
 * - Editor: picture editing, test screening stability, and post-production luck.
 * - Composer: musical identity and audience emotional resonance.
 * - Production Designer: set richness and world authenticity.
 * - First AD: set discipline, schedule efficiency, directly mitigates chaos and budget overage.
 */
import { clamp } from '../core/util.ts';
import type { Rng } from '../core/rng.ts';

export const CREW_DEPARTMENTS = [
  'cinematographer',
  'editor',
  'composer',
  'production_designer',
  'first_ad',
] as const;

export type CrewDepartment = (typeof CREW_DEPARTMENTS)[number];

export interface CrewMember {
  readonly department: CrewDepartment;
  readonly personId: number;
  readonly skill: number; // 0..100
  readonly affinity: number; // loyalty with director
  readonly quote: number; // salary ask in $M
}

export interface UnitCrew {
  readonly cinematographer?: CrewMember;
  readonly editor?: CrewMember;
  readonly composer?: CrewMember;
  readonly production_designer?: CrewMember;
  readonly first_ad?: CrewMember;
}

export const CREW_LABELS: Record<CrewDepartment, { title: string; duty: string }> = {
  cinematographer: { title: 'Director of Photography', duty: 'Visual language and lighting' },
  editor: { title: 'Picture Editor', duty: 'Pacing, cut coherence, and test screening resonance' },
  composer: { title: 'Composer', duty: 'Original score and emotional thematic identity' },
  production_designer: { title: 'Production Designer', duty: 'Sets, color palette, and atmosphere' },
  first_ad: { title: '1st Assistant Director', duty: 'Set logistics, schedule pace, and chaos control' },
};

/**
 * Calculates efficiency and chaos mitigation from the 1st AD (§7.9):
 * A skilled and loyal 1st AD significantly lowers production chaos and overage risk.
 */
export function calculateScheduleControl(firstAdSkill = 50, firstAdAffinity = 0, noise = 0): number {
  const normSkill = clamp(firstAdSkill / 100, 0, 1);
  const normAff = clamp(firstAdAffinity / 50, -0.5, 1.0);
  // Returns delta to chaos (-0.25 to +0.10)
  return clamp(-0.20 * normSkill - 0.08 * normAff + noise, -0.30, 0.15);
}

/**
 * Calculates editing bonus from picture editor (§7.7, §7.9):
 * A master editor shifts post luck mean upward and tightens the spread.
 */
export function calculateEditorSynergy(editorSkill = 50, editorAffinity = 0, noise = 0): { meanShift: number; spreadScale: number } {
  const normSkill = (editorSkill - 50) / 50;
  const normAff = clamp(editorAffinity / 40, 0, 1);
  const meanShift = clamp(4.5 * normSkill + 2.5 * normAff + noise, -6.0, 8.0);
  const spreadScale = clamp(1.0 - 0.15 * normSkill - 0.10 * normAff, 0.70, 1.30);
  return { meanShift, spreadScale };
}

/**
 * Calculates visual and sound quality contribution from DP, Designer, and Composer (§7.9):
 * Contributes a combined creative lift to reception.
 */
export function calculateCreativeUnitLift(
  dpSkill = 50,
  designerSkill = 50,
  composerSkill = 50,
  noise = 0,
): { visualCraftDelta: number; soundCraftDelta: number } {
  const vLift = clamp(0.06 * (dpSkill - 50) + 0.04 * (designerSkill - 50) + noise, -4.0, 5.0);
  const sLift = clamp(0.08 * (composerSkill - 50) + noise, -4.0, 5.0);
  return {
    visualCraftDelta: Math.round(vLift * 10) / 10,
    soundCraftDelta: Math.round(sLift * 10) / 10,
  };
}

/**
 * Calculates standard salary quote for crew member based on skill and department scale (§14.11).
 */
export function calculateCrewQuote(department: CrewDepartment, skill: number, rng?: Rng): number {
  const baseSalary: Record<CrewDepartment, number> = {
    cinematographer: 0.15,
    editor: 0.12,
    composer: 0.10,
    production_designer: 0.10,
    first_ad: 0.08,
  };
  const base = baseSalary[department] ?? 0.10;
  const skillFactor = Math.exp(0.02 * (skill - 50));
  const noise = rng ? rng.uniform(0.9, 1.1) : 1.0;
  return Math.round(base * skillFactor * noise * 1000) / 1000;
}
