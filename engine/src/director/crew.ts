/**
 * design/open-calendar-redesign.md §14.3, §14.11, §15.6 and part-07-the-director.md §7.9 —
 * The Unit: streamlined so exactly one person is responsible for each production aspect:
 * - Visual aspect: Cinematographer (Director of Photography)
 * - Editorial aspect: Picture Editor
 * - Sound aspect: Composer
 *
 * Adheres to Single Responsibility Principle (SOLID) with organic variability.
 */
import { clamp } from '../core/util.ts';
import type { Rng } from '../core/rng.ts';

export const CREW_DEPARTMENTS = [
  'cinematographer',
  'editor',
  'composer',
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
}

export const CREW_LABELS: Record<CrewDepartment, { title: string; aspect: string; duty: string }> = {
  cinematographer: {
    title: 'Director of Photography',
    aspect: 'Visual',
    duty: 'Visual language, lighting, and camera framing',
  },
  editor: {
    title: 'Picture Editor',
    aspect: 'Editorial',
    duty: 'Cut pacing, narrative coherence, and test screening resonance',
  },
  composer: {
    title: 'Composer',
    aspect: 'Sound',
    duty: 'Original musical score and emotional thematic identity',
  },
};

/**
 * Visual aspect lead (§7.9):
 * Cinematographer's skill and loyalty shape visual craft lift.
 */
export function calculateVisualSynergy(dpSkill = 50, dpAffinity = 0, noise = 0): number {
  const normSkill = (dpSkill - 50) / 50;
  const normAff = clamp(dpAffinity / 50, -0.5, 1.0);
  const delta = clamp(4.0 * normSkill + 1.5 * normAff + noise, -4.0, 5.0);
  return Math.round(delta * 10) / 10;
}

/**
 * Editorial aspect lead (§7.7, §7.9):
 * Picture editor shifts post luck mean upward and tightens the spread.
 */
// orphan-ok: Design formula (§7.7, §7.9) for picture editor luck shift and variance tightening
export function calculateEditorSynergy(editorSkill = 50, editorAffinity = 0, noise = 0): { meanShift: number; spreadScale: number } {
  const normSkill = (editorSkill - 50) / 50;
  const normAff = clamp(editorAffinity / 40, 0, 1);
  const meanShift = clamp(4.5 * normSkill + 2.5 * normAff + noise, -6.0, 8.0);
  const spreadScale = clamp(1.0 - 0.15 * normSkill - 0.10 * normAff, 0.70, 1.30);
  return { meanShift, spreadScale };
}

/**
 * Sound aspect lead (§7.9):
 * Composer provides emotional score resonance and sound craft lift.
 */
export function calculateSoundSynergy(composerSkill = 50, noise = 0): number {
  const normSkill = (composerSkill - 50) / 50;
  const delta = clamp(4.0 * normSkill + noise, -4.0, 5.0);
  return Math.round(delta * 10) / 10;
}

/**
 * Combined creative lift helper across visual and sound leads.
 */
// orphan-ok: Combined aspect lead calculation (§14.3, §15.6) for visual and sound synergy
export function calculateCreativeUnitLift(
  dpSkill = 50,
  composerSkill = 50,
  noise = 0,
): { visualCraftDelta: number; soundCraftDelta: number } {
  return {
    visualCraftDelta: calculateVisualSynergy(dpSkill, 0, noise),
    soundCraftDelta: calculateSoundSynergy(composerSkill, noise),
  };
}

/**
 * Standard salary quote for department lead based on skill and scale (§14.11).
 */
// orphan-ok: Standard quote formula (§14.11) for department lead salary calculations
export function calculateCrewQuote(department: CrewDepartment, skill: number, rng?: Rng): number {
  const baseSalary: Record<CrewDepartment, number> = {
    cinematographer: 0.15,
    editor: 0.12,
    composer: 0.10,
  };
  const base = baseSalary[department] ?? 0.10;
  const skillFactor = Math.exp(0.02 * (skill - 50));
  const noise = rng ? rng.uniform(0.9, 1.1) : 1.0;
  return Math.round(base * skillFactor * noise * 1000) / 1000;
}
