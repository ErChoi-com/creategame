/**
 * What a film sells in merchandise (part-08 §8.3, mogul-features step 4): its gross, times the world's merchandise
 * scale and the genre's toy appeal on a curve of how much people care about the story (`merchShare`), more for
 * animation, and more for a studio that has built merchandising (game/tech.ts). A released film's books and a
 * series' worth before its next film (game/series_worth.ts) both read it here, so they never disagree.
 */
import { ANIMATION_MERCH_MULT } from '../actor/animation.ts';
import { genreTrait } from '../genre/traits.ts';
import { merchShare, worldBooks } from '../studio/books.ts';
import { techMerchMult } from '../studio/tech.ts';
import type { WorldDraft } from './draft.ts';
import { studioTechForRelease } from './tech.ts';

/** The film a merchandise line is sold off: who made it, what it is, and how far into a series. */
export interface MerchFilm {
  readonly studio: number;
  readonly genre: number;
  readonly animated: boolean;
  /** Its place in its series (1 for a film on its own): every film people come back for sells more. */
  readonly installment: number;
}

/** $M of merchandise a film with this gross and audience score sells. */
export function filmMerch(d: WorldDraft, seed: number, film: MerchFilm, gross: number, audience: number): number {
  const pull = (audience / 100) * Math.max(1, film.installment);
  const scale = worldBooks(seed).merch;
  return gross * merchShare(scale, genreTrait(seed, 'merchAppeal', film.genre), pull)
    * (film.animated ? ANIMATION_MERCH_MULT : 1) * techMerchMult(studioTechForRelease(d, film.studio).merch);
}
