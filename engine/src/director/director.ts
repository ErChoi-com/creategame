/**
 * design/part-07-the-director.md §7.2–§7.3 — the director, on the same spine (part-03 §3.3): a
 * director's skill and command are read from the same craft, gift and Prestige every person has.
 * No separate stat block. Pitching is open from the start (user decision, open-calendar §8.3) and
 * is a long shot for a newcomer.
 */
import { clamp, sigmoid } from '../core/util.ts';

/** DirectorSkill (§7.3), derived. */
export function directorSkill(craft: number, gift: number, prestige: number): number {
  return clamp(0.45 * craft + 0.35 * gift + 0.2 * prestige, 0, 100);
}

/** DirectorCommand (§7.2), derived: how well the room follows. */
export function directorCommand(craft: number, gift: number, prestige: number): number {
  return clamp(0.3 * craft + 0.4 * gift + 0.3 * prestige, 0, 100);
}

/**
 * Will someone finance your pitch? Standing, your record as a director and the people who owe you
 * all help; a bigger budget needs more of them.
 */
export function pitchChance(standing: number, dirCredits: number, avgCritic: number, relationship: number, budget: number): number {
  const record = dirCredits > 0 ? 0.4 * (avgCritic - 55) + 4 * Math.min(dirCredits, 5) : 0;
  const need = 30 + 14 * Math.log10(budget + 1);
  return clamp(sigmoid(0.09 * (0.55 * standing + record + relationship - need)), 0.02, 0.9);
}

export function chanceWords(p: number): string {
  return p >= 0.6 ? 'likely' : p >= 0.35 ? 'a fair shot' : p >= 0.15 ? 'a long shot' : 'a very long shot';
}
