/**
 * The narrator's voices: ways of telling a year of a Hollywood life, each a set of craft choices (see CRAFT.md for
 * where each comes from). A voice describes technique, never an author to imitate: the point is how the prose
 * works, not whose it sounds like.
 */

export type VoiceKey = 'close' | 'lean' | 'cool' | 'oral' | 'clippings' | 'second';

export interface Voice {
  readonly key: VoiceKey;
  readonly name: string;
  /** One line for a menu. */
  readonly summary: string;
  /** Who tells it: the protagonist as "you", in the third person by name, or several speakers. */
  readonly person: 'second' | 'third' | 'many';
  readonly tense: 'past' | 'present';
  /** How the prose is built. */
  readonly craft: readonly string[];
  /** How people talk. */
  readonly dialogue: readonly string[];
  /** How the chapter is laid out on the page. */
  readonly shape: string;
}

export const VOICES: Record<VoiceKey, Voice> = {
  close: {
    key: 'close', name: 'Close third', summary: 'Past tense, third person, the narration leaning into the protagonist’s own way of thinking.',
    person: 'third', tense: 'past',
    craft: [
      'Free indirect style: stay close to the protagonist, and let the narration take on their vocabulary and judgments without "they thought" tags. When the sentence turns wry or anxious, that is them, not the narrator.',
      'Feeling arrives through what they notice: the fee on the deal memo, the director who does not look up, the empty seats at the matinee. Name an emotion only when they would name it to themselves.',
      'Numbers reach them the way they would in life: a phone call from the agent, a trade headline read in line for coffee, a royalty statement. Never as a narrator’s report.',
      'Move between scene and summary on purpose: a season can pass in one paragraph, one lunch can take two pages.',
    ],
    dialogue: [
      'Dialogue carries the scenes that matter. Use "said" and "asked", nothing louder, and no adverbs on speech.',
      'People talk around what they want. The central issue of a conversation is often the one nobody names.',
    ],
    shape: 'Three to five scenes separated by a blank line and a centred "* * *". Open inside a scene, not with a summary of the year.',
  },
  lean: {
    key: 'lean', name: 'Lean and spoken', summary: 'Scenes carried almost entirely by talk: fast, funny, never explained.',
    person: 'third', tense: 'past',
    craft: [
      'Leave out the parts readers skip. Description is a line or two, and only what a character would notice.',
      'Point of view can pass between characters scene to scene, and the narration sounds like whoever has it.',
      'If a sentence sounds like writing, rewrite it until it sounds like someone talking.',
      'No exclamation marks in narration, no words like "suddenly", no weather to open a chapter.',
    ],
    dialogue: [
      'Use "said" for every tag, and often no tag at all when the speaker is clear. Never an adverb on a tag.',
      'Industry people speak in shorthand and euphemism: a flop is "a tough weekend", a firing is "going another way". Let the reader work it out.',
      'Every character wants something in every scene and is careful not to say it. Let them interrupt, deflect, answer a different question.',
      'Each speaker sounds like themselves: age, job and standing in the town set their rhythm and vocabulary.',
    ],
    shape: 'Mostly dialogue scenes, three to six of them, with short connective paragraphs between. Section breaks are a blank line and "* * *".',
  },
  cool: {
    key: 'cool', name: 'The cool eye', summary: 'Short numbered fragments, flat statement of hard things, a lot of white space.',
    person: 'third', tense: 'past',
    craft: [
      'Write in short numbered sections, some a single sentence, some a page. The gaps between them do work: what is left out is part of the story.',
      'State the hardest events plainly and without comment. A flop, a death, a firing gets one flat declarative sentence; the feeling is in what follows, not in adjectives.',
      'Let concrete detail stand for emotion: the freeway at night, a pool nobody swims in, the hum of a hotel ice machine, the exact wording on a call sheet.',
      'Keep the protagonist’s inner life partly opaque. Show what they do and what they say, and trust the reader with why.',
    ],
    dialogue: [
      'Dialogue is sparse and often oblique, set apart in its own short section. People speak past each other.',
      'Repetition is allowed when someone is avoiding the subject: a phrase can come back, slightly changed, later in the chapter.',
    ],
    shape: 'Twelve to twenty-five short sections, each headed by its number alone on a line (1, 2, 3...).',
  },
  oral: {
    key: 'oral', name: 'Oral history', summary: 'The year told afterwards by the people who were there, in their own words, disagreeing.',
    person: 'many', tense: 'past',
    craft: [
      'The chapter is a set of interview excerpts, recorded years later, arranged by an unseen compiler. Each excerpt is headed by the speaker’s name and who they are, in bold, then their words.',
      'Speakers are the protagonist (looking back, older) and the people in the brief. You may add a few unnamed voices described only by job ("a studio executive who asked not to be named", "a camera assistant on the film").',
      'Let accounts disagree about why things happened, about who was difficult, about whether a film was good. The facts of what happened never disagree: only memory and blame do.',
      'Speech here is speech: false starts, asides, people correcting themselves. Each speaker has a distinct way of talking.',
      'Keep the compiler invisible except for an occasional one-line italic note giving a date or a fact from the brief.',
    ],
    dialogue: [
      'Quoted dialogue inside an excerpt is remembered dialogue, and can be wrong in small ways a second speaker corrects.',
    ],
    shape: 'Twenty to forty excerpts, roughly in the order things happened, with an occasional italic compiler’s note.',
  },
  clippings: {
    key: 'clippings', name: 'The paper trail', summary: 'The year as documents: trade stories, memos, a voicemail, a call sheet, a text thread.',
    person: 'many', tense: 'present',
    craft: [
      'Tell the year through artefacts: trade headlines and story excerpts, an agent’s email, a studio coverage note, a voicemail transcript, a call sheet line, a text thread, a review pull quote, a residual statement.',
      'Each document is formatted as itself (headers, subject lines, timestamps) and dated within the year. Its writer has their own purpose and their own blind spots.',
      'The story lives between documents: the reader works out what happened from what each one says and what it leaves out.',
      'Use the brief’s real trade headlines where they fit, and write others in the same register. A document may be gossip, but the outcomes it reports have to be the brief’s.',
    ],
    dialogue: [
      'Talk appears as transcripts: voicemails, texts, a recorded interview. It should sound unrehearsed.',
    ],
    shape: 'Twelve to twenty documents in date order, each with a short bold header saying what it is.',
  },
  second: {
    key: 'second', name: 'You', summary: 'Second person, present tense, the game’s own intimate voice: this is happening to you.',
    person: 'second', tense: 'present',
    craft: [
      'The protagonist is "you", in the present tense. Stay inside their body and their day: what you see, what you hold, what you are not saying.',
      'Short paragraphs. Specific sensory detail from sets, auditions, parties and cars, never generic glamour.',
      'Let the year move fast between moments and slow down for the one or two that matter.',
      'Do not tell the reader what to feel. The second person works only when the reader recognises the feeling without being told.',
    ],
    dialogue: [
      'Others speak to "you"; your own lines are short and often withheld. Use "say" and "ask", present tense.',
      'Subtext over statement: what people mean is under what they say.',
    ],
    shape: 'Four to six movements separated by a blank line and "* * *".',
  },
};

export const VOICE_KEYS = Object.keys(VOICES) as VoiceKey[];

export function voiceOf(key: string): Voice {
  const v = (VOICES as Record<string, Voice>)[key];
  if (!v) throw new Error(`no such voice: ${key}. Voices: ${VOICE_KEYS.join(', ')}`);
  return v;
}
