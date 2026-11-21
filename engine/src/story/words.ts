/**
 * design/ux/05-visual-language-and-feedback.md's words-not-numbers rule: every hidden score the
 * player sees is a band in words. Thresholds from callback/engine/simulation/bands.py.
 */
import { band } from '../actor/standing.ts';
import { money } from './money.ts';

export const performanceWord = (v: number): string => band(v, [[0, 'rough'], [35, 'uneven'], [50, 'solid'], [65, 'strong'], [80, 'extraordinary']]);
export const criticWord = (v: number): string => band(v, [[0, 'savaged'], [35, 'cold reviews'], [50, 'mixed reviews'], [65, 'warm reviews'], [80, 'raves']]);
export const audienceWord = (v: number): string => band(v, [[0, 'nobody came'], [35, 'soft'], [50, 'steady'], [65, 'a real draw'], [80, 'a phenomenon']]);
export const roiWord = (v: number): string => band(v, [[0, 'a loss'], [0.9, 'close to even'], [1.3, 'profitable'], [2, 'a hit'], [3, 'a runaway hit']]);

export function moneyWords(cash: number, floor: number): string {
  if (cash < 0) return `You owe ${money(-cash)}.`;
  if (floor > 0 && cash < floor) return `${money(cash)} in the bank, and the way you live costs ${money(floor)} a year.`;
  if (cash >= 50) return `${money(cash)}. Real money.`;
  if (cash >= 5) return `${money(cash)}. Comfortable.`;
  if (cash >= 0.5) return `${money(cash)}. Enough to say no sometimes.`;
  return `${money(cash)}. The rent is a question every month.`;
}

export function movementWord(heat: number, last: number): string {
  const d = heat - last;
  if (d >= 6) return 'rising fast';
  if (d >= 2) return 'rising';
  if (d <= -6) return 'fading fast';
  if (d <= -2) return 'fading';
  return 'holding';
}

export function quarterName(q: number): string {
  return ['Winter', 'Spring', 'Summer', 'Autumn'][q % 4] as string;
}

const QUARTER_NAMES = ['winter', 'spring', 'summer', 'autumn'];
const START_YEAR = 2026;

/** "spring", or "spring 2031" when it isn't this year. `q` and `now` are world quarter indexes. */
export function quarterWords(q: number, now: number): string {
  const y = START_YEAR + Math.floor(q / 4);
  return `${QUARTER_NAMES[q % 4]}${y !== START_YEAR + Math.floor(now / 4) ? ` ${y}` : ''}`;
}

export const yearOfQ = (q: number): number => START_YEAR + Math.floor(q / 4);
