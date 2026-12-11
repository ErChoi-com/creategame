/** world-sim-plan §2.1 "Names": no two people, studios or films in a world share a name. */
import { describe, expect, it } from 'vitest';
import { filmTitle, MarkovChain, personCapacity, personName, roman, shuffled, studioHeads, studioName, titleCapacity } from '../src/core/names.ts';
import { ADJECTIVES, CULTURES, GENRE_NOUNS, PLACES, THINGS } from '../src/core/names_data.ts';
import { GENRES } from '../src/actor/persona.ts';
import { Rng } from '../src/core/rng.ts';

/** What a full-size world reaches in a 74-year career (measured: 45k films, 59k people), doubled. */
const PEOPLE = 120_000;
const FILMS = 90_000;

describe('names never repeat', () => {
  it('the shuffle is one-to-one', () => {
    for (const size of [1, 2, 5, 16, 1000, 4097]) {
      const landed = new Set(Array.from({ length: size }, (_, i) => shuffled(i, size, 77)));
      expect(landed.size).toBe(size);
      expect(Math.max(...landed)).toBeLessThan(size);
    }
  });

  // The borrowed generator gave 7,108 names to 17,378 people and 3,941 titles to 12,770 films.
  it('people', () => {
    expect(personCapacity()).toBeGreaterThan(PEOPLE * 2);
    for (const seed of [1, 99]) expect(new Set(Array.from({ length: PEOPLE }, (_, i) => personName(seed, i))).size).toBe(PEOPLE);
  }, 60000);

  it('films, whatever genres their ids fall in', () => {
    for (const genre of GENRES) expect(titleCapacity(genre)).toBeGreaterThan(FILMS * 10);
    const r = new Rng(5);
    expect(new Set(Array.from({ length: FILMS }, (_, i) => filmTitle(7, i, 0, GENRES[r.int(0, GENRES.length - 1)]))).size).toBe(FILMS);
    // One genre alone is the hardest case: its short shapes fill up and hand over to the long one.
    expect(new Set(Array.from({ length: FILMS }, (_, i) => filmTitle(7, i, 0, 'romance'))).size).toBe(FILMS);
  }, 60000);

  // Bug guarded (2026-12-11): 150 heads, so 450 of a long world's first 600 studios reused one.
  it('studios share no distinctive word', () => {
    const pool = studioHeads();
    expect(pool.length).toBeGreaterThan(1000);
    const longestHead = (name: string): string | undefined => pool.filter((h) => name.startsWith(`${h} `)).sort((a, b) => b.length - a.length)[0];
    const heads = Array.from({ length: pool.length }, (_, i) => longestHead(studioName(3, i)));
    expect(new Set(heads).size).toBe(pool.length);
  });

  it('each part of a series has its own title', () => {
    const parts = Array.from({ length: 30 }, (_, n) => filmTitle(4, 321, n + 2, 'action'));
    expect(new Set(parts).size).toBe(30);
    expect([2, 4, 9, 14, 40].map(roman)).toEqual(['II', 'IV', 'IX', 'XIV', 'XL']);
  });
});

describe('the word lists keep the rules uniqueness rests on', () => {
  const words = [...ADJECTIVES, ...GENRES.flatMap((g) => GENRE_NOUNS[g]!)];

  it('every genre has nouns, and each word is an adjective or one genre’s noun, never both', () => {
    expect(Object.keys(GENRE_NOUNS).sort()).toEqual([...GENRES].sort());
    expect(new Set(words).size).toBe(words.length);
    expect(words.filter((w) => w.includes(' '))).toEqual([]);
    const bare = new Set(THINGS);
    expect(words.filter((w) => bare.has(w))).toEqual([]);
    expect(new Set(THINGS).size).toBe(THINGS.length);
    expect(PLACES.filter((p) => p.includes(' of '))).toEqual([]);
    expect(ADJECTIVES).not.toContain('The');
  });

  it('invented names come from the letter model and match no listed name', () => {
    const model = new MarkovChain();
    model.train(CULTURES[0]!.last);
    expect(model.generate(new Rng(1), 30)).toMatch(/^\p{Lu}/u);
    const listed = new Set(CULTURES.flatMap((c) => [...c.first, ...c.last]));
    const parts = Array.from({ length: 20_000 }, (_, i) => personName(1, i).split(' ')[0]!);
    expect(parts.some((p) => !listed.has(p))).toBe(true);
  });
});
