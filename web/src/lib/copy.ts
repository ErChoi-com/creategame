// Player-facing copy: the words-not-numbers pass (callback/docs/ux/05). Session already hands over
// bands ("cold", "a runaway hit"). This file only turns them into sentences and adds film titles,
// which are presentation flavour and never feed back into the engine.
import type { Listing } from '../api';
import { AGENT_PHRASE, QUARTERS_PER_YEAR, RELATIONSHIP_STRANGER, STANDING_ORDER, STANDING_PHRASE } from './content';
import { npcName } from './names';

export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const pretty = (key: string) => cap(key.replace(/_/g, ' '));

export function money(millions: number): string {
  if (millions <= 0) return '$0';
  if (millions < 1) return `$${Math.max(1, Math.round(millions * 1000))}K`;
  return `$${millions.toFixed(millions < 10 ? 1 : 0)}M`;
}

const GENRE_LABEL: Record<string, string> = { scifi: 'Sci-fi', superhero: 'Superhero', period: 'Period piece' };
export const genreLabel = (g: string | null | undefined) => (g ? GENRE_LABEL[g] ?? cap(g) : '');

// Genre labels that already name a kind of film, so they never get " film" appended
// ("a period piece", not "a period piece film"). A judgement call; extend as labels change.
const FILM_NOUN_GENRES = new Set(['period', 'musical', 'western', 'thriller']);

/** A lowercase noun phrase with the right article: "an action film", "a period piece". Use cap() at sentence start. */
export function aGenre(genre: string, noun = 'film'): string {
  const label = genreLabel(genre).toLowerCase();
  const phrase = FILM_NOUN_GENRES.has(genre) ? label : `${label} ${noun}`;
  return (/^[aeiou]/.test(phrase) ? 'an ' : 'a ') + phrase;
}

/** The hub calendar's label, for every count including 0. */
export const quartersUsedLine = (used: number, total = QUARTERS_PER_YEAR) => `${used} of ${total} quarters used`;
/** An offer card's time cost, in words beside the dots. */
export const takesQuarters = (n: number, total = QUARTERS_PER_YEAR) => `Takes ${n} of your ${total} quarters`;
/** An offer card's fee, in words. */
// Session rounds fees to 0.01M, so a fee under ~$5K arrives as 0: say so in words, not "$0".
export const paysLine = (millions: number) => (millions > 0 ? 'Pays ' + money(millions) : 'Pays next to nothing');

/** Session.interact and try_advance_agent_tier each spend one actor quarter, so the button says so. */
export const withQuarterCost = (label: string) => `${label} · 1 quarter`;

/**
 * The hub line after passing the board. `available` is the count of AVAILABLE offers: decline_board()
 * returns every listing, including ones never offered, so its length is not "films you passed".
 */
export function passLine(available: number): string {
  if (available === 0) return 'Nobody cast you this year.';
  return `You passed. ${available} film${available > 1 ? 's' : ''} went to someone else.`;
}
/** The board's pass button: there is nothing to pass on an empty board. */
export const passLabel = (available: number) => (available === 0 ? 'End the year' : 'Pass this year');

/**
 * try_advance_agent_tier's reply, in player words. The engine's refusal says "Standing" (jargon) and
 * spends no quarter, so the copy says so even though the button label carries the cost.
 */
export function agentLine(text: string): string {
  const m = /^Not yet — (\w+) wants more Standing/.exec(text);
  if (!m) return text;
  const tier = m[1];
  return `${AGENT_PHRASE[tier] ?? 'A ' + tier + ' agency'} won't sign you yet. They want to see more of your work first. No quarter spent.`;
}

/** The hub eyebrow: the engine's full intro in the first year, then only what you're chasing. */
export const identityEyebrow = (intro: string, ambition: string, firstYear: boolean) =>
  firstYear ? intro : `You're chasing ${ambition}.`;

export const billingLabel = (b: string) =>
  ({ lead: 'Lead', supporting: 'Supporting', bit: 'Bit part' } as Record<string, string>)[b] ?? cap(b);

/** ux/03 §1: one sentence of why this role reached you, keyed to what actually drove the offer. */
export function whyThisRole(o: Listing): string {
  if (o.guaranteed) return `${o.studio_name} owes you this one. It's in your deal.`;
  if (o.typecasting_note) return cap(o.typecasting_note.replace(/\.$/, '')) + '.';
  if (o.director.known && o.director.id) {
    // A stranger didn't ask for you: only a real relationship earns "They asked for you".
    const rel = o.director.relationship;
    if (rel === null || rel === RELATIONSHIP_STRANGER) return `${npcName(o.director.id)} is directing.`;
    return `${npcName(o.director.id)} is directing, ${rel}. They asked for you.`;
  }
  if (o.installment_number >= 2) return `Installment ${o.installment_number} of ${o.franchise_scale}. The machine wants a familiar face.`;
  if (o.breaking_type) return `Against type. Somebody's betting you can stretch.`;
  if (o.in_your_lane) return `A role that fits how you've been reading lately.`;
  if (o.buzz_band && o.buzz_band !== 'quiet') return `There's ${o.buzz_band} around this one already.`;
  return `${genreLabel(o.genre)} is ${o.demand_band} right now, and they need bodies.`;
}

export function listingTags(o: Listing): string[] {
  const tags: string[] = [];
  if (o.project_type === 'series') tags.push(`Series · ${o.n_episodes ?? '?'} eps`);
  if (o.is_animation) tags.push('Voice');
  if (o.installment_number >= 1 && o.franchise_id) tags.push(o.installment_number === 1 ? 'Franchise launch' : `Sequel #${o.installment_number}`);
  if (o.source_material) tags.push(`From a ${o.source_material.replace(/_/g, ' ')}`);
  if (!o.union) tags.push('Non-union');
  return tags;
}

// Deterministic film titles, purely cosmetic.
const TITLE_A = ['The Long', 'A Quiet', 'The Last', 'Paper', 'Burning', 'The Glass', 'Silver', 'Cold', 'The Second', 'Midnight', 'Small', 'The Hollow', 'Bright', 'The Velvet', 'Lost'];
const TITLE_B = ['Winter', 'Harbor', 'Season', 'Kingdom', 'Hours', 'Machine', 'Country', 'Witness', 'Light', 'Avenue', 'Fever', 'Orchard', 'Signal', 'Debt', 'Coast'];
export function filmTitle(seed: number, age: number, index: number): string {
  const h = Math.abs((seed * 73856093) ^ (age * 19349663) ^ (index * 83492791));
  return `${TITLE_A[h % TITLE_A.length]} ${TITLE_B[(h >> 4) % TITLE_B.length]}`;
}

/** ux/03 §7: Standing's band-level change as a sentence, never a delta number. */
export const standingPhrase = (band: string) => STANDING_PHRASE[band] ?? band;
export function standingSentence(before: string, after: string): string {
  const b = STANDING_ORDER.indexOf(before);
  const a = STANDING_ORDER.indexOf(after);
  if (a > b && b >= 0) return `Your name carries more weight than it did in January. You're ${standingPhrase(after)} now.`;
  if (a < b && a >= 0) return `The calls come a little slower. You've slipped to ${standingPhrase(after)}.`;
  return `Still ${standingPhrase(after)}. The town hasn't changed its mind about you.`;
}
