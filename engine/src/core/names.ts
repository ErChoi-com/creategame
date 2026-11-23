/**
 * Names for people, studios, and films (world-sim-plan §2.1: identity).
 * Derived deterministically from the world seed and entity ID with hashKey,
 * ensuring zero storage overhead and consistent identity across turns.
 * Lexical vocabulary loaded directly from names.json.
 */
import { hashKey } from './rng.ts';
import DATA from './names.json' with { type: 'json' };

const {
  firstNames,
  lastNames,
  pinnedNames,
  studioMajors,
  studioGeographic,
  studioBoutiques,
  studioFounders,
  studioSuffixes,
  adjectives,
  nouns,
  nounsPlural,
  gerunds,
  oneWords,
  ofPhrases,
  compoundPairs,
  poeticPhrases,
  subWords,
} = DATA;

const PINNED_NAMES: Record<string | number, string> = pinnedNames;

export function personName(seed: number, id: number): string {
  if (PINNED_NAMES[id]) return PINNED_NAMES[id]!;
  const h = hashKey(seed, 15, id);
  return `${firstNames[h % firstNames.length]} ${lastNames[(h >>> 8) % lastNames.length]}`;
}

export function studioName(seed: number, id: number): string {
  const h = hashKey(seed, 15, 1_000_000 + id);
  const pattern = (h >>> 4) % 4;
  switch (pattern) {
    case 0: { // Major Studio
      const major = studioMajors[h % studioMajors.length];
      const suffix = studioSuffixes[(h >>> 8) % studioSuffixes.length];
      return `${major} ${suffix}`;
    }
    case 1: { // Geographic / Atmospheric
      const geo = studioGeographic[h % studioGeographic.length];
      const suffix = studioSuffixes[(h >>> 8) % studioSuffixes.length];
      return `${geo} ${suffix}`;
    }
    case 2: { // Boutique / Auteur
      const boutique = studioBoutiques[h % studioBoutiques.length];
      // Some boutiques are standalone (like Neon or Mubi), others take Films/Pictures
      const withSuffix = (h >>> 12) % 2 === 0;
      if (withSuffix) {
        const suf = ['Films', 'Pictures', 'Media', 'Cinema', 'Features'][(h >>> 8) % 5];
        return `${boutique} ${suf}`;
      }
      return boutique!;
    }
    case 3: // Founder Studio
    default: {
      const founder = studioFounders[h % studioFounders.length];
      return founder!;
    }
  }
}

export function filmTitle(seed: number, id: number, installment = 0): string {
  const h = hashKey(seed, 15, 2_000_000 + id);
  const pattern = (h >>> 4) % 8;
  let base = '';

  switch (pattern) {
    case 0: { // The [Adjective] [Noun]
      const adj = adjectives[h % adjectives.length];
      const noun = nouns[(h >>> 8) % nouns.length];
      base = `The ${adj} ${noun}`;
      break;
    }
    case 1: { // [Adjective] [Noun] (No article)
      const adj = adjectives[h % adjectives.length];
      const noun = nouns[(h >>> 8) % nouns.length];
      base = `${adj} ${noun}`;
      break;
    }
    case 2: { // [The] [Noun] of [Noun]
      const pair = ofPhrases[h % ofPhrases.length]!;
      const prefix = (h >>> 2) % 2 === 0 ? 'The ' : '';
      base = `${prefix}${pair[0]} of ${pair[1]}`;
      break;
    }
    case 3: { // One-Word Impact Title
      base = oneWords[h % oneWords.length]!;
      break;
    }
    case 4: { // Gerund + Noun / Plural
      const gerund = gerunds[h % gerunds.length];
      const isPlural = (h >>> 3) % 2 === 0;
      const noun = isPlural ? nounsPlural[(h >>> 8) % nounsPlural.length] : nouns[(h >>> 8) % nouns.length];
      base = `${gerund} ${noun}`;
      break;
    }
    case 5: { // [Noun] & [Noun]
      const pair = compoundPairs[h % compoundPairs.length]!;
      base = `${pair[0]} & ${pair[1]}`;
      break;
    }
    case 6: { // Poetic / Atmospheric Full Phrase
      base = poeticPhrases[h % poeticPhrases.length]!;
      break;
    }
    case 7: // The [Adjective] [Plural Noun]
    default: {
      const adj = adjectives[h % adjectives.length];
      const plural = nounsPlural[(h >>> 8) % nounsPlural.length];
      base = `The ${adj} ${plural}`;
      break;
    }
  }

  // Handle franchises / installments:
  if (installment >= 2) {
    const roman = ['', '', 'II', 'III', 'IV', 'V', 'VI', 'VII'][Math.min(installment, 7)] ?? String(installment);
    const subH = hashKey(seed, 15, 3_000_000 + id);
    // 33% chance of a titled subtitle (e.g. "Sicario: Day of the Soldado") vs Roman numeral
    const useSubtitle = (subH % 3) === 0;
    return useSubtitle ? `${base}: ${subWords[subH % subWords.length]}` : `${base} ${roman}`;
  }

  return base;
}
