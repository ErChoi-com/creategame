/**
 * design/ux/05-visual-language-and-feedback.md's words-not-numbers rule: every hidden score the
 * player sees is a band in words. Thresholds from callback/engine/simulation/bands.py.
 */
import type { FilmKind } from '../actor/ambition.ts';
import { band } from '../actor/standing.ts';
import { money } from './money.ts';

export const performanceWord = (v: number): string => band(v, [[0, 'rough'], [35, 'uneven'], [50, 'solid'], [65, 'strong'], [80, 'extraordinary']]);
export const criticWord = (v: number): string => band(v, [[0, 'savaged'], [35, 'cold reviews'], [50, 'mixed reviews'], [65, 'warm reviews'], [80, 'raves']]);
export const audienceWord = (v: number): string => band(v, [[0, 'nobody came'], [35, 'soft'], [50, 'steady'], [65, 'a real draw'], [80, 'a phenomenon']]);
/** A noun with its indefinite article, by how it is written: "an indie house", "a mid-major". */
export const withArticle = (noun: string): string => `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;
export const festivalName = (key: unknown): string => ({ sundance: 'Sundance', cannes: 'Cannes', venice: 'Venice' } as Record<string, string>)[String(key)] ?? String(key);
/** Festival buzz (game/production.ts: 0 when only a buyer came, about 2.6–16 when critics loved it). */
export const festivalBuzzWord = (v: number): string => band(v, [[0, 'quiet'], [1, 'polite'], [5, 'warm'], [8, 'strong'], [11, 'furious']]);
export const roiWord =(v: number): string => band(v, [[0, 'a loss'], [0.9, 'close to even'], [1.3, 'profitable'], [2, 'a hit'], [3, 'a runaway hit']]);

export function moneyWords(cash: number, floor: number): string {
  if (cash < 0) return `You owe ${money(-cash)}. Work pays it down.`;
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
  return ['Q1', 'Q2', 'Q3', 'Q4'][q % 4] as string;
}

const QUARTER_NAMES = ['Q1', 'Q2', 'Q3', 'Q4'];
const START_YEAR = 2026;

/** "Q1", or "Q1 2031" when it isn't this year. `q` and `now` are world quarter indexes. */
export function quarterWords(q: number, now: number): string {
  const y = START_YEAR + Math.floor(q / 4);
  return `${QUARTER_NAMES[q % 4]}${y !== START_YEAR + Math.floor(now / 4) ? ` ${y}` : ''}`;
}

export const yearOfQ = (q: number): number => START_YEAR + Math.floor(q / 4);

export const KIND_WORDS: Record<FilmKind, string> = {
  indie: 'an indie', studio: 'a studio picture', tentpole: 'a tentpole', sequel: 'a sequel', prestige: 'a prestige picture', tv: 'a TV season',
};

/** §8.2's tier budgets ($M). They only name a film's size; nothing is limited by them. */
const TIER_WORDS: readonly (readonly [number, string | null])[] = [
  [4, null], [12, null], [30, 'a mid-budget picture'], [60, 'a big-budget picture'], [170, 'a tentpole-sized picture'],
];

/** The size a budget belongs to, when that is bigger than the small tiers; null otherwise. */
export function sizeWord(budget: number): string | null {
  const gap = (at: number): number => Math.abs(Math.log(Math.max(budget, 0.01) / at));
  const tier = TIER_WORDS.reduce((best, t) => (gap(t[0]) < gap(best[0]) ? t : best));
  return tier[1];
}

/** What the town calls a film. An "indie" that costs what a bigger tier costs is called by its size. */
export function filmWord(kind: FilmKind, budget: number): string {
  return (kind === 'indie' ? sizeWord(budget) : null) ?? KIND_WORDS[kind];
}

/** What a year's spending ($M) buys, in words. Names only: any amount can be set (§11.6). */
export const lifestyleWord = (v: number): string => band(v, [[0, 'living lean'], [0.15, 'living comfortably'], [0.3, 'living well'], [1, 'living like a star'], [3, 'living like royalty']]);
