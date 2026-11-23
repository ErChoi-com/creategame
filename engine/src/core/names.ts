/**
 * Procedural generation for people, studios, and film titles (world-sim-plan §2.1: identity).
 * 
 * Architecture:
 * 1. People: Multi-cultural character-level Markov models (Order 3 with Order 2 backoff)
 *    and phonotactic validation rules, synthesizing novel, culturally coherent names.
 * 2. Films: Recursive Probabilistic Context-Free Grammar (PCFG / Tracery-style)
 *    with genre conditioning and franchise expansion.
 * 3. Studios: Generative corporate & boutique morphology grammar.
 * 4. Pinned continuity: Established player relationships and major historical titles
 *    are protected for save consistency.
 */
import { Purpose, stream, type Rng } from './rng.ts';
import DATA from './names.json' with { type: 'json' };

// -------------------------------------------------------------------------------------------------
// 1. MARKOV MODEL GENERATOR (Phonotactic Synthesis)
// -------------------------------------------------------------------------------------------------

export class MarkovChain {
  private order3: Map<string, string[]> = new Map();
  private order2: Map<string, string[]> = new Map();

  train(words: readonly string[]): void {
    for (const raw of words) {
      const word = raw.trim();
      if (!word) continue;
      const padded = '^^' + word.toLowerCase() + '$';

      // Order 2 transitions
      for (let i = 0; i <= padded.length - 3; i++) {
        const key = padded.slice(i, i + 2);
        const nextChar = padded[i + 2]!;
        let list = this.order2.get(key);
        if (!list) {
          list = [];
          this.order2.set(key, list);
        }
        list.push(nextChar);
      }

      // Order 3 transitions
      for (let i = 0; i <= padded.length - 4; i++) {
        const key = padded.slice(i, i + 3);
        const nextChar = padded[i + 3]!;
        let list = this.order3.get(key);
        if (!list) {
          list = [];
          this.order3.set(key, list);
        }
        list.push(nextChar);
      }
    }
  }

  generate(rng: Rng, minLen = 3, maxLen = 11, maxAttempts = 25): string {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let current = '^^';
      let out = '';

      for (let step = 0; step < maxLen + 3; step++) {
        let choices: string[] | undefined;
        if (current.length >= 3) {
          choices = this.order3.get(current.slice(-3));
        }
        if (!choices || choices.length === 0) {
          choices = this.order2.get(current.slice(-2));
        }
        if (!choices || choices.length === 0) break;

        const nextChar = rng.pick(choices);
        if (nextChar === '$') break;
        out += nextChar;
        current += nextChar;
      }

      if (this.isValid(out, minLen, maxLen)) {
        return this.formatName(out);
      }
    }
    return 'Alex';
  }

  private isValid(s: string, minLen: number, maxLen: number): boolean {
    if (s.length < minLen || s.length > maxLen) return false;
    // Disallow 3 identical consecutive characters
    if (/(.)\1\1/.test(s)) return false;
    // Must contain at least one vowel
    if (!/[aeiouy]/i.test(s)) return false;
    // Disallow 4 consecutive consonants
    if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(s)) return false;
    return true;
  }

  private formatName(s: string): string {
    // Handle particles or hyphens if present
    if (s.includes('-')) {
      return s.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('-');
    }
    if (s.startsWith('del ') || s.startsWith('st. ')) {
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}

// -------------------------------------------------------------------------------------------------
// 2. RECURSIVE CONTEXT-FREE GRAMMAR ENGINE (PCFG)
// -------------------------------------------------------------------------------------------------

export type GrammarRules = Record<string, string[]>;

export class GrammarEngine {
  private rules: GrammarRules;

  constructor(rules: GrammarRules) {
    this.rules = rules;
  }

  expand(startSymbol: string, rng: Rng, maxDepth = 8): string {
    return this.expandText(startSymbol, rng, 0, maxDepth);
  }

  private expandText(text: string, rng: Rng, depth: number, maxDepth: number): string {
    if (depth > maxDepth) return text;

    return text.replace(/#([a-zA-Z0-9_]+)(?:\.([a-zA-Z0-9_]+))?#/g, (_match, token, mod) => {
      const options = this.rules[token];
      if (!options || options.length === 0) return token;
      const selected = rng.pick(options);
      let expanded = this.expandText(selected, rng, depth + 1, maxDepth);

      if (mod === 'capitalize') {
        expanded = expanded.charAt(0).toUpperCase() + expanded.slice(1);
      } else if (mod === 'title') {
        expanded = expanded.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      } else if (mod === 's') {
        if (expanded.endsWith('y') && !/[aeiou]y$/i.test(expanded)) {
          expanded = expanded.slice(0, -1) + 'ies';
        } else if (expanded.endsWith('s') || expanded.endsWith('sh') || expanded.endsWith('ch') || expanded.endsWith('x')) {
          expanded += 'es';
        } else {
          expanded += 's';
        }
      }
      return expanded;
    });
  }
}

// -------------------------------------------------------------------------------------------------
// 3. INITIALIZATION & DATA BINDING
// -------------------------------------------------------------------------------------------------

interface CultureModels {
  first: MarkovChain;
  last: MarkovChain;
}

const CULTURES: Record<string, CultureModels> = {};
const CULTURE_KEYS: string[] = [];

for (const [key, val] of Object.entries(DATA.cultures)) {
  const first = new MarkovChain();
  first.train(val.first);
  const last = new MarkovChain();
  last.train(val.last);
  CULTURES[key] = { first, last };
  CULTURE_KEYS.push(key);
}

const filmGrammarEngine = new GrammarEngine(DATA.filmGrammar as unknown as GrammarRules);
const studioGrammarEngine = new GrammarEngine(DATA.studioGrammar as unknown as GrammarRules);

const PINNED_NAMES: Record<string | number, string> = DATA.pinnedNames;
const PINNED_FILMS: Record<string | number, string> = DATA.pinnedFilms;

const GENRE_MAP: Record<number, string> = {
  0: 'drama',
  1: 'comedy',
  2: 'action',
  3: 'horror',
  4: 'thriller',
  5: 'romance',
  6: 'scifi',
  7: 'drama', // period mapped to drama
  8: 'adventure', // family mapped to adventure
  9: 'crime',
};

// -------------------------------------------------------------------------------------------------
// 4. PUBLIC PROCEDURAL GENERATORS
// -------------------------------------------------------------------------------------------------

/**
 * Procedurally generates a unique, culturally consistent person name.
 * Uses Markov chain phonotactic synthesis conditioned by world seed and entity ID.
 */
export function personName(seed: number, id: number): string {
  if (PINNED_NAMES[id]) return PINNED_NAMES[id]!;

  const rng = stream(seed, Purpose.names, id);
  const cultureKey = rng.pick(CULTURE_KEYS);
  const culture = CULTURES[cultureKey]!;

  const first = culture.first.generate(rng, 3, 10);
  const last = culture.last.generate(rng, 3, 12);
  return `${first} ${last}`;
}

/**
 * Procedurally generates an institutional studio name (Major, Boutique, Geographic, or Founder).
 * Uses corporate morphology grammar conditioned by world seed and studio ID.
 */
export function studioName(seed: number, id: number): string {
  const rng = stream(seed, Purpose.names, 1_000_000 + id);
  return studioGrammarEngine.expand('#origin#', rng);
}

/**
 * Procedurally generates a cinematic film title.
 * Uses recursive PCFG grammar with genre conditioning and franchise expansion.
 */
export function filmTitle(seed: number, id: number, installment = 0, genre?: string | number): string {
  // Pinned player or historic films retain continuity:
  if (installment <= 1 && PINNED_FILMS[id]) {
    return PINNED_FILMS[id]!;
  }

  const rng = stream(seed, Purpose.names, 2_000_000 + id);

  // Determine genre rule
  let genreKey = '';
  if (typeof genre === 'string') {
    genreKey = genre.toLowerCase();
  } else if (typeof genre === 'number') {
    genreKey = GENRE_MAP[genre] ?? 'drama';
  } else {
    // Derive genre flavor pseudorandomly if not provided
    const defaultGenres = ['thriller', 'action', 'drama', 'crime', 'scifi', 'romance', 'horror'];
    genreKey = rng.pick(defaultGenres);
  }

  const symbol = DATA.filmGrammar[`origin_${genreKey}` as keyof typeof DATA.filmGrammar]
    ? `#origin_${genreKey}#`
    : '#origin#';

  const baseTitle = filmGrammarEngine.expand(symbol, rng);

  // Franchise / Sequel expansion:
  if (installment >= 2) {
    const roman = ['', '', 'II', 'III', 'IV', 'V', 'VI', 'VII'][Math.min(installment, 7)] ?? String(installment);
    // 35% chance of titled subtitle vs Roman numeral
    const useSubtitle = rng.chance(0.35);
    if (useSubtitle) {
      const sub = filmGrammarEngine.expand('#subtitle#', rng);
      return `${baseTitle}: ${sub}`;
    }
    return `${baseTitle} ${roman}`;
  }

  return baseTitle;
}
