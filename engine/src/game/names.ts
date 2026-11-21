/**
 * Names for people, studios and films (world-sim-plan §2.1: identity). Derived from the id with a
 * hash, so nothing is stored and the same seed always names the same people.
 */
import { hashKey } from '../core/rng.ts';

const FIRST = ['Alex', 'Sam', 'Jordan', 'Maya', 'Leo', 'Nora', 'Theo', 'Iris', 'Jonah', 'Ruth', 'Marcus', 'Ines', 'Felix', 'Hana', 'Omar', 'Clara', 'Diego', 'Vera', 'Kai', 'Lena', 'Rafael', 'June', 'Elias', 'Mira', 'Owen', 'Sofia', 'Abel', 'Tess', 'Hugo', 'Ada', 'Silas', 'Rosa', 'Ezra', 'Lucia', 'Milo', 'Greta', 'Isaac', 'Pilar', 'Noah', 'Wren', 'Dev', 'Anya', 'Cole', 'Freya', 'Jules', 'Priya', 'Reid', 'Zara', 'Tomas', 'Elle', 'Bram', 'Celia', 'Dante', 'Faye', 'Gil', 'Hazel', 'Ivo', 'Joan', 'Kit', 'Lior'];
const LAST = ['Reyes', 'Walsh', 'Okafor', 'Lindqvist', 'Marsh', 'Castellano', 'Ward', 'Nakamura', 'Doyle', 'Varga', 'Ashby', 'Moreau', 'Kapoor', 'Hale', 'Brennan', 'Sato', 'Quill', 'Mendes', 'Harlow', 'Petrov', 'Calloway', 'Duarte', 'Finch', 'Grady', 'Holt', 'Ibarra', 'Jensen', 'Kowalski', 'Lowe', 'Madsen', 'Navarro', 'Oduya', 'Pryce', 'Rourke', 'Sterling', 'Thorne', 'Ueda', 'Vance', 'Whitlock', 'Yoon', 'Zielinski', 'Abara', 'Beaumont', 'Cho', 'Delacroix', 'Ekström', 'Fontaine', 'Garza', 'Hollis', 'Ivers', 'Juarez', 'Kerr', 'Lacroix', 'Monroe', 'Novak', 'Ortega', 'Park', 'Quinlan', 'Rasmussen', 'Soto'];
const STUDIO_A = ['Silver', 'North', 'Lantern', 'Meridian', 'Harbor', 'Paper', 'Iron', 'Juniper', 'Atlas', 'Blue', 'Cinder', 'Orchard', 'Granite', 'Vista', 'Echo', 'Saffron', 'Pioneer', 'Halcyon', 'Copper', 'Westward'];
const STUDIO_B = ['Pictures', 'Films', 'Studios', 'Entertainment', 'House', 'Works', 'Media', 'Productions'];
const TITLE_A = ['The Last', 'A Quiet', 'The Second', 'Midnight', 'The Long', 'Burning', 'The Glass', 'A Kind of', 'The Silver', 'Northern', 'The Hollow', 'Paper', 'The Cold', 'Wild', 'The Lost', 'Small', 'The Wandering', 'Iron', 'The Sweet', 'Bright'];
const TITLE_B = ['Debt', 'Harbor', 'Season', 'Witness', 'Crossing', 'Inheritance', 'Signal', 'Orchard', 'Frontier', 'Confession', 'Weather', 'Machine', 'Country', 'Promise', 'Hours', 'Kingdom', 'Letters', 'Fever', 'Garden', 'Shore'];

export function personName(seed: number, id: number): string {
  const h = hashKey(seed, 15, id);
  return `${FIRST[h % FIRST.length]} ${LAST[(h >>> 8) % LAST.length]}`;
}

export function studioName(seed: number, id: number): string {
  const h = hashKey(seed, 15, 1_000_000 + id);
  return `${STUDIO_A[h % STUDIO_A.length]} ${STUDIO_B[(h >>> 8) % STUDIO_B.length]}`;
}

export function filmTitle(seed: number, id: number, installment: number): string {
  const h = hashKey(seed, 15, 2_000_000 + id);
  const base = `${TITLE_A[h % TITLE_A.length]} ${TITLE_B[(h >>> 8) % TITLE_B.length]}`;
  return installment >= 2 ? `${base} ${['', '', 'II', 'III', 'IV', 'V', 'VI', 'VII'][Math.min(installment, 7)] ?? installment}` : base;
}

/** A franchise keeps its first film's title. */
export function franchiseTitle(seed: number, firstFilm: number): string {
  return filmTitle(seed, firstFilm, 1);
}
