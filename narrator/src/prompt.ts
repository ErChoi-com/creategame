/**
 * The narrator's prompts, as plain text: no SDK here, so they can be read, tested and printed with --dry-run.
 *
 * Two passes. The writer turns a story brief (engine/src/story/brief.ts) into a chapter in one voice; the editor
 * reads the draft against the brief, fixes anything the brief does not support, sweeps the stock phrases and
 * tightens. The craft notes behind both are in CRAFT.md.
 */
import type { StoryBrief } from '../../engine/src/game/index.ts';
import { type Voice } from './voices.ts';

export interface ChapterRequest {
  readonly brief: StoryBrief;
  readonly voice: Voice;
  /** The last few hundred words of the previous chapter, so this one can pick up the thread. */
  readonly previousEnding?: string | null;
  /** Target length in words. */
  readonly words?: number;
}

export const DEFAULT_WORDS = 1800;

/**
 * Phrases a reader has met too often to feel. The editor removes them; the writer is asked not to reach for them.
 * Kept short and concrete: a long ban list makes prose stiff.
 */
export const STOCK_PHRASES: readonly string[] = [
  'a testament to', 'little did they know', 'in that moment', 'the weight of', 'couldn’t help but', 'a wave of',
  'let out a breath they didn’t know they were holding', 'tapestry', 'the city of dreams', 'the silver screen',
  'the dream factory', 'bright lights', 'the magic of the movies', 'it was only the beginning', 'something shifted',
  'electric', 'palpable', 'a dance of', 'unspoken', 'the air was thick', 'as if on cue', 'time seemed to stop',
];

/** The rules every voice shares: what the brief is, what may be invented, and how numbers become story. */
export const FIDELITY = [
  'The brief is the record of what happened in the simulation. Every outcome in it is true and must stay true: who was cast in what, how each film was received by critics and audiences, what it made, who won or was nominated for what, who died, who quit, how much money there is. Do not add outcomes it does not contain, do not soften the ones it does, and do not move events to a different year.',
  'You may invent texture: rooms, weather, meals, cars, what was said, small gestures, the order of a day. Invent nothing that would change an outcome or contradict a later chapter (no secret children, no crimes, no new awards, no new films, no deaths).',
  'People: use only the names in the brief (the protagonist, the people list, the directors, writers and co-stars of the films, names in the beats and trades). Everyone else is a walk-on with a job and no name: "the line producer", "a waiter at the Formosa". The game does not record anyone’s gender, so refer to every named person by name or as they/them, and never give anyone a gendered pronoun or title.',
  'Numbers become consequence. A critic score of 38 is not "38": it is the review the protagonist reads in the car and folds face-down. Give an exact figure only where a character would say it or read it: a fee in a deal memo, an opening weekend in a trade headline, a balance on a statement. When you do, round it the way people in the business talk ("four and a half million", "a hundred and ten domestic"). Money in the brief is in millions of dollars ($M).',
  'Use the words the brief gives beside each number ("a flop", "glowing", "a working name") to judge how big a thing was. A brief word like "a hit" sets the scale; do not inflate a modest success into a phenomenon or a disappointment into a catastrophe.',
  'Trade headlines in the brief are things that were really printed in this world; you may quote them. A headline marked as rumour is gossip: characters can repeat it, but the narration must not confirm it.',
  'Do not explain the game, its scores, or its mechanics, and never mention a brief, a simulation, stats or numbers as such. The reader is reading a novel about a career in film.',
] as const;

/** What makes the chapter good, beyond the voice's own craft. */
export const CRAFT = [
  'Choose. A year has more beats than a chapter can hold. Build the chapter around the two to four that changed something for the protagonist (the arcs say which ones the record thinks mattered), dramatise those as scenes, and let the rest pass in a line or not at all.',
  'Scene and summary: a scene happens in real time, in a place, with people talking; summary covers a season in a sentence. The best chapters slow down for what matters and move fast through what does not.',
  'Show reception the way it reaches a person in the business: the agent’s call the morning after the opening, a table read where nobody laughs, the premiere party that thins out early, a stranger at a gas station who quotes a line.',
  'Give each person a voice that fits what the record says about them: a person "on the way up" talks differently from one who is "cooling", and "hungry", "a veteran" or "trailed by gossip" are characters before they say a word. Use their age, role, standing and relation to the protagonist the same way. Two people should never sound alike.',
  'Dialogue: people in this town rarely say what they mean. A flop is "a tough weekend", a firing is "going in a different direction", envy is a compliment with a hook in it. Let what is not said carry weight.',
  'Concrete over general: the specific make of car, the brand of cigarette, the exact wording on a call sheet, the stain on the trailer ceiling. One exact detail does more than three adjectives.',
  'The earlier career is backstory. Bring it in only where it bears on this year: an old rival in the trades, a director who gave them their first job.',
  'End on an image or a line of dialogue, not a lesson. Do not sum up what the year meant, and do not end on hope or dread spelled out.',
  `Avoid these stock phrases and anything like them: ${STOCK_PHRASES.map(p => `"${p}"`).join(', ')}.`,
] as const;

export function systemPrompt(voice: Voice): string {
  const person = voice.person === 'second' ? 'in the second person ("you")' : voice.person === 'third' ? 'in the third person, naming the protagonist' : 'in the words of several people';
  return [
    'You are the narrator of Callback, a life-simulation game about a career in Hollywood. After each year of play, the game hands you a brief: the facts of that year in one person’s career, with the numbers the simulation produced. You write that year as one chapter of a novel.',
    '',
    '# What you may and may not change',
    ...FIDELITY.map(r => `- ${r}`),
    '',
    '# Craft',
    ...CRAFT.map(r => `- ${r}`),
    '',
    `# Voice: ${voice.name}`,
    `${voice.summary} Write ${person}, in the ${voice.tense} tense.`,
    ...voice.craft.map(r => `- ${r}`),
    '',
    'Dialogue in this voice:',
    ...voice.dialogue.map(r => `- ${r}`),
    '',
    `Shape: ${voice.shape}`,
    '',
    '# Output',
    'Markdown. The first line is the chapter heading, exactly `## Chapter N: Title`, with N the chapter number from the brief and a title of a few words taken from something in the chapter (a line of dialogue, an object, a place), never the year and never a film title alone. Then the chapter, and nothing after it: no notes, no summary, no questions.',
  ].join('\n');
}

export function userMessage(req: ChapterRequest): string {
  const words = req.words ?? DEFAULT_WORDS;
  const parts = [
    `<brief>\n${JSON.stringify(req.brief, null, 1)}\n</brief>`,
  ];
  if (req.previousEnding) parts.push(`<previous_chapter_ending>\n${req.previousEnding.trim()}\n</previous_chapter_ending>\n\nPick up where the last chapter left the protagonist, without repeating it.`);
  parts.push(
    `Write chapter ${req.brief.chapter}: ${req.brief.protagonist.name}’s year ${req.brief.year}, at age ${req.brief.protagonist.age}.` +
    ` Aim for about ${words} words.` +
    (req.brief.ended ? ' This is the last chapter: the life ends this year. Write the ending the brief records, plainly and without eulogy.' : ''),
  );
  return parts.join('\n\n');
}

export function editorSystemPrompt(voice: Voice): string {
  return [
    'You are the editor of Callback’s chapters. A writer has drafted a chapter of a novel from a brief: the facts of one year in a Hollywood career, produced by a simulation. You make the chapter true to the brief and better, without changing its voice.',
    '',
    'Do three things, in this order:',
    '1. Fidelity. Check every outcome in the draft against the brief: films and parts, reception, money, awards, deaths, who is who. Fix anything the brief does not support. Replace any named person who is not in the brief with an unnamed walk-on, and any gendered pronoun for a named person with their name or they/them. Remove any mention of a game, stats, scores or a brief.',
    `2. The stock phrases. Rewrite any of these, and anything like them: ${STOCK_PHRASES.map(p => `"${p}"`).join(', ')}. Remove adverbs on dialogue tags and any tag louder than "said" or "asked" (or "say" and "ask" in the present tense).`,
    '3. Tighten by about a tenth. Cut sentences that explain what a scene already shows, the last line of a paragraph that restates it, and any ending that sums up the year’s meaning. Keep every scene that dramatises a beat.',
    '',
    `The voice is "${voice.name}": ${voice.summary} Keep its person, tense and shape (${voice.shape}).`,
    '',
    'Return the whole revised chapter in Markdown, starting with its `## Chapter N: Title` heading, and nothing else.',
  ].join('\n');
}

export function editorMessage(brief: StoryBrief, draft: string): string {
  return `<brief>\n${JSON.stringify(brief, null, 1)}\n</brief>\n\n<draft>\n${draft.trim()}\n</draft>\n\nRevise the draft.`;
}

/** The last `words` words of a chapter, for the next one's continuity. */
export function endingOf(chapter: string, words = 250): string {
  const all = chapter.trim().split(/\s+/);
  return all.slice(Math.max(0, all.length - words)).join(' ');
}

/** Checks a chapter can make without a model: the heading, and stray gendered pronouns. Returns problems found. */
export function lint(chapter: string, brief: StoryBrief): string[] {
  const problems: string[] = [];
  const head = chapter.trimStart().split('\n')[0] ?? '';
  if (!new RegExp(`^## Chapter ${brief.chapter}: \\S`).test(head)) problems.push(`heading should be "## Chapter ${brief.chapter}: Title", got "${head.slice(0, 60)}"`);
  const gendered = chapter.match(/\b(he|she|him|her|his|hers|himself|herself)\b/gi) ?? [];
  if (gendered.length) problems.push(`${gendered.length} gendered pronoun(s): the game records no one's gender`);
  for (const p of STOCK_PHRASES) if (chapter.toLowerCase().includes(p.toLowerCase())) problems.push(`stock phrase: "${p}"`);
  if (/\b(stats?|simulation|the brief|the game)\b/i.test(chapter)) problems.push('mentions the game or its machinery');
  return problems;
}
