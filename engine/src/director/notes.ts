/**
 * design/open-calendar-redesign.md §15.7 and callback/engine/core/script_notes.py —
 * script notes during development and shooting.
 *
 * A studio gives at most one prompted note per film per phase. Accepting or refusing
 * moves studio trust (goodwill), momentum, script quality, and creative prestige.
 */
import { clamp } from '../core/util.ts';

export type ScriptNoteKey = 'clarity' | 'ambiguity' | 'your_part' | 'whole_film';

export interface ScriptNoteOption {
  readonly key: ScriptNoteKey;
  readonly label: string;
  readonly detail: string;
  /** Delta applied to script quality (-10..+10) */
  readonly scriptDelta: number;
  /** Delta applied to studio goodwill (-3..+3) */
  readonly goodwillDelta: number;
  /** Delta applied to project momentum (-0.1..+0.15) */
  readonly momentumDelta: number;
  /** Delta applied to director prestige / craft */
  readonly prestigeDelta: number;
  /** Delta applied to player notices bonus */
  readonly noticesDelta: number;
}

export const SCRIPT_NOTE_OPTIONS: Record<ScriptNoteKey, ScriptNoteOption> = {
  clarity: {
    key: 'clarity',
    label: 'Take the note: sharpen clarity',
    detail: 'Make the motivations explicit. The studio approves and the audience will follow it easily.',
    scriptDelta: 5,
    goodwillDelta: 2,
    momentumDelta: 0.08,
    prestigeDelta: -1,
    noticesDelta: 0,
  },
  ambiguity: {
    key: 'ambiguity',
    label: 'Protect the vision: preserve ambiguity',
    detail: 'Refuse the note. It strains trust with the studio, but protects the film’s artistic weight.',
    scriptDelta: 0,
    goodwillDelta: -2,
    momentumDelta: -0.05,
    prestigeDelta: 3,
    noticesDelta: 0,
  },
  your_part: {
    key: 'your_part',
    label: 'Punch up your scenes',
    detail: 'Tailor the scene revisions to showcase your performance and character arc.',
    scriptDelta: -2,
    goodwillDelta: 0,
    momentumDelta: 0.02,
    prestigeDelta: 0,
    noticesDelta: 5,
  },
  whole_film: {
    key: 'whole_film',
    label: 'Strengthen the ensemble',
    detail: 'Balance the scenes across the cast, giving other roles room to shine.',
    scriptDelta: 4,
    goodwillDelta: 1,
    momentumDelta: 0.04,
    prestigeDelta: 1,
    noticesDelta: -1,
  },
};

/**
 * Script points lost by writing one more part into a film (open-calendar §14.11). A part weighs what its
 * billing weighs, so a lead asks far more of the script than a small part, and each one adds its own
 * share (§7.4: summed, not multiplied pairwise). One extra lead undoes what the ensemble note gives,
 * for a writer of craft 50. A better writer juggles more.
 */
export function addedPartScriptLoss(billingWeight: number, writerCraft: number): number {
  return SCRIPT_NOTE_OPTIONS.whole_film.scriptDelta * billingWeight * (1.5 - clamp(writerCraft, 0, 100) / 100);
}

export function resolveScriptNote(choiceKey: ScriptNoteKey, currentScript: number, currentMomentum: number) {
  const opt = SCRIPT_NOTE_OPTIONS[choiceKey] ?? SCRIPT_NOTE_OPTIONS.clarity;
  return {
    option: opt,
    newScript: clamp(currentScript + opt.scriptDelta, 0, 100),
    newMomentum: clamp(currentMomentum + opt.momentumDelta, 0.1, 1.0),
    goodwillDelta: opt.goodwillDelta,
    prestigeDelta: opt.prestigeDelta,
    noticesDelta: opt.noticesDelta,
  };
}
