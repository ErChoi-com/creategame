/**
 * design/part-07-the-director.md §7.2–§7.3 — the director, on the same spine (part-03 §3.3): no
 * separate stat block. Skill and command are read from what every person has, by the table in
 * open-calendar §14.6. Prestige is a reputation, not an ability, and is in neither. Pitching is open
 * from the start (user decision, open-calendar §8.3) and is a long shot for a newcomer.
 */
import { clamp, sigmoid } from '../core/util.ts';

/** What films already directed are worth, in points: 4 each, to five films. */
export function directorExperience(dirCredits: number): number {
  return 4 * Math.min(dirCredits, 5);
}

/**
 * DirectorCommand (§7.2, §14.6), derived: how well the room follows. Craft, plus experience directing: a first-timer
 * is short by all the experience points and closes the gap film by film. Experience never lifts anyone above craft,
 * which directing itself already raises (calculateDirectorCraftGain).
 */
export function directorCommand(craft: number, dirCredits: number): number {
  return clamp(craft - (directorExperience(Infinity) - directorExperience(dirCredits)), 0, 100);
}

/**
 * Vision (§14.6): gift, plus the Voice weight. `voice` is the share of a person's ambition that is making their own
 * films, 0 to 1. Only what sets someone apart from this world's typical director counts: each point above `typical`
 * closes that share of what their gift is missing, each point below takes that share of it away. A world that has
 * not measured the typical weight yet reads gift alone.
 */
export function directorVision(gift: number, voice: number, typical: number | undefined): number {
  if (typical === undefined) return clamp(gift, 0, 100);
  const apart = clamp(voice, 0, 1) - typical;
  return clamp(gift + apart * (apart > 0 ? 100 - gift : gift), 0, 100);
}

/** DirectorSkill (§7.3), derived, with that section's weights. */
export function directorSkill(craft: number, gift: number, voice: number, typicalVoice: number | undefined, dirCredits: number): number {
  return clamp(0.34 * directorVision(gift, voice, typicalVoice) + 0.28 * directorCommand(craft, dirCredits) + 0.38 * craft, 0, 100);
}

/**
 * Will someone finance your pitch? Standing, your record as a director and the people who owe you
 * all help; a bigger budget needs more of them.
 */
export function pitchChance(standing: number, dirCredits: number, avgCritic: number, relationship: number, budget: number): number {
  const record = dirCredits > 0 ? 0.4 * (avgCritic - 55) + directorExperience(dirCredits) : 0;
  return clamp(sigmoid(0.09 * (0.55 * standing + record + relationship - pitchNeed(budget))), 0.02, 0.9);
}

/** What a pitch at this budget has to clear: bigger films need more trust. */
export function pitchNeed(budget: number): number {
  return 30 + 14 * Math.log10(budget + 1);
}

/**
 * Calculates craft gained by a director upon film release.
 * Scales with film size (budget), creative autonomy (Final Cut vs studio commercial cut),
 * execution quality (critic score), with diminishing returns as craft nears 100.
 */
export function calculateDirectorCraftGain(
  budget: number,
  holdsFinalCut: boolean,
  isDisowned: boolean,
  commercialCut: boolean,
  criticScore: number,
  currentCraft: number,
): number {
  if (isDisowned) return Math.round(0.2 * ((100 - clamp(currentCraft, 0, 100)) / 100) * 100) / 100;

  // 1. Base + Logarithmic Budget Scale ($1.5M indie: ~0.56, $15M mid: ~0.91, $120M tentpole: ~1.23)
  const baseScale = 0.5 + 0.35 * Math.log10(Math.max(budget, 1.0));

  // 2. Creative Control Multiplier
  const controlMult = holdsFinalCut ? 1.3 : commercialCut ? 0.7 : 1.0;

  // 3. Critique / Execution Quality Multiplier (0.5 to 1.4)
  const qualityMult = clamp(0.6 + 0.8 * (criticScore / 100), 0.5, 1.4);

  // 4. Diminishing returns ceiling
  const ceiling = (100 - clamp(currentCraft, 0, 100)) / 100;

  const rawGain = baseScale * controlMult * qualityMult * ceiling;
  return Math.round(clamp(rawGain, 0.05, 3.0) * 100) / 100;
}

export function chanceWords(p: number): string {
  return p >= 0.6 ? 'likely' : p >= 0.35 ? 'a fair shot' : p >= 0.15 ? 'a long shot' : 'a very long shot';
}
