// web-design/04-casting.md — THE BOARD, THE READ, THE ROOM.
//
// 08 §6 — copy is data, not markup. Nothing player-facing is written in JSX; it is all here, so it
// can be revised as writing by reading it as writing.
//
// Voice (18 §1): second person, present tense. Two beats and a turn. Concrete over abstract.
// Industry register. Never name a stat. The one exception is a mechanical gate, which is plain and
// boring on purpose.

export const CASTING = {
  board: {
    eyebrow: "The board",
    title: "What's out there",
    lede: "Everything anyone will admit to casting this year. The fee is a quote, not a price.",
    unknownNote: "Nobody tells you who else is up for it.",
    empty: "Nothing on the board. Somebody has to generate the year first.",
    passAll: "Pass on all of it",
    keepLooking: "Keep looking",
  },
  listing: {
    eyebrow: "The listing",
    scout: "Read the room first",
    scouted: "You've already read this one",
    goIn: "Go in",
    back: "Back to the board",
    // 01's Ability rule — the three reasons a room is closed are three different sentences, and
    // none of them is a hidden button. 18 §7: not authored upstream, written here in voice.
    directOffer: "They're offering this one outright — there's nothing to audition for.",
    alreadyAttempted: "You've already been in for this one. They only see you once.",
  },
  read: {
    eyebrow: "The read",
    title: "What you're walking into",
    lede: "Six things you can actually find out before you decide. None of them are the odds.",
    unknownTitle: "What you don't get to know",
    unknowns: [
      "Who else is up for it.",
      "Whether anyone has already been offered it.",
    ],
    goIn: "Go in",
    back: "Not this one",
  },
  room: {
    eyebrow: "The room",
    title: "How do you want to play it?",
    lede: "Same part, same people. Three different arguments for you.",
    recommendedTag: "Suggested",
    back: "Wait a minute",
  },
  outcome: {
    offerEyebrow: "You got it",
    callbackEyebrow: "They want you back",
    rememberedEyebrow: "Not this time",
    coldEyebrow: "No",
    accept: "Take the part",
    hold: "Sit on it",
    goBackIn: "Go back in — one quarter",
    letItGo: "Let it go",
    continue: "Back to the board",
  },
  declined: {
    eyebrow: "The board",
    title: "You passed on all of it",
    lede: "The town casts them anyway. Here's who went in your place.",
    continue: "Get on with the year",
    empty: "Nothing left to pass on.",
  },
} as const;

/* ---- Beat 1: the board ----------------------------------------------------------------------- */

/** 04 §Beat 1 — "Keep looking" stops being a free infinite button. The fatigue band goes ON the
 *  button, because generating listings has always taxed you and never once said so.
 *  Keyed by leverage.catalogue.FATIGUE_BAND_THRESHOLDS' own labels. */
export const KEEP_LOOKING_BY_FATIGUE: Record<string, string> = {
  fresh: "Keep looking — nobody's tired of you yet.",
  "getting known": "Keep looking — your name's been coming up.",
  "flooding the market": "Keep looking — you're starting to flood the market.",
  overexposed: "Keep looking — casting directors sigh when they see you.",
};

// 18 §7 — not authored upstream; written here in voice.
export const KEEP_LOOKING_FALLBACK = "Keep looking — every ask costs you a little.";

/** The cost, stated. Generating listings is not free; it moves the fatigue that taxes every
 *  application you make for the rest of the year. */
export const KEEP_LOOKING_COST = "Every listing you turn up is another application against this year.";

// 18 §7 — not authored upstream; written here in voice. The gate is mechanical, so it is flat.
export function quartersGate(required: number, remaining: number): string {
  return `${required} of your quarters, and you have ${remaining} left this year.`;
}

export const LISTING_FEE_PREFIX = "they're saying";

/* ---- Beat 2: the read ------------------------------------------------------------------------ */

/** The six signals, in the order 04's table gives them. `label` is the signal's name; the sentence
 *  comes from the band map below. */
export const READ_SIGNAL_LABELS: { key: string; label: string }[] = [
  { key: "fit", label: "Fit" },
  { key: "bar", label: "The bar" },
  { key: "studio", label: "Your standing here" },
  { key: "name", label: "Your name" },
  { key: "saturation", label: "Saturation" },
  { key: "room", label: "The room" },
];

/** Every band the engine can emit for this signal, as a sentence a person would actually say.
 *  A band arriving that isn't listed falls back to READ_FALLBACK rather than rendering blank —
 *  08 §5.2, a missing field is a stated fallback, never `undefined` reaching a render. */
export const FIT_LINES: Record<string, string> = {
  "exactly your lane": "This is exactly what you're known for.",
  "against your type": "This is not what they hire you for, and everyone will notice.",
  "nobody thinks of you for this": "Nobody thinks of you for this.",
};

export const BAR_LINES: Record<string, string> = {
  "an ordinary read": "An ordinary read. They need somebody by Friday.",
  "a real room": "A real room. Nobody's walking in and taking it.",
  "a competitive part": "There's a list, and you're on it with other people.",
  "half the town wants this": "Half the town wants this.",
};

export const STUDIO_STANDING_LINES: Record<string, string> = {
  "they trust you": "You've made this studio money, and they haven't forgotten.",
  "good standing": "You're in good standing here.",
  neutral: "No history either way. You're a name on a list.",
  "wary of you": "They're careful with you now.",
  "burned before, and they remember": "You cost them money once. They remember.",
};

/** The key signal (04 §Beat 2): it is what makes the screen test a decision instead of a curiosity,
 *  because it says whether zeroing your name helps or hurts you FOR THIS PART. */
export const YOUR_NAME_LINES: Record<string, string> = {
  "carrying it": "Your name is doing most of the work here.",
  "part of it": "Your name gets you in the room. It doesn't finish the argument.",
  "not the argument": "Your name isn't the argument.",
};

export const SATURATION_LINES: Record<string, string> = {
  fresh: "Nobody's tired of you.",
  "getting known": "Your name's been coming up.",
  "flooding the market": "You've been up for everything this year.",
  overexposed: "You've been everywhere this year, and casting directors sigh when they see you.",
};

// 18 §7 — not authored upstream; written here in voice.
export const ROOM_KNOWN = (name: string) => `You know ${name}. That's worth something.`;
export const ROOM_UNKNOWN = "You don't know anyone in that room.";

export const READ_FALLBACK = "Nothing anyone will tell you.";

/* ---- Beat 3: the room ------------------------------------------------------------------------ */

/** The three approaches, with their real trades stated. The engine's own
 *  `audition_approach_options()` supplies key + label; these are the honest reads on what each one
 *  actually does, keyed by the engine's key so an approach added engine-side falls back to its own
 *  label rather than vanishing. */
export const APPROACH_LINES: Record<string, string> = {
  read: "Walk in as yourself. Everything you've built comes in with you.",
  screen_test: "No name attached. Just the work, against everyone else's work.",
  // 04 §Beat 3 — the agent-call clarification, stated so it can never be misread again.
  agent: "One call, about this one part. It doesn't sweep the board and it doesn't guarantee anything — it costs you an extra ask against the year.",
};

/* ---- the outcome: four results, not two ------------------------------------------------------ */

export const OUTCOME_OFFER = (studio: string) =>
  `${studio} wanted someone they could point at, and right now that's you.`;

export const OUTCOME_CALLBACK =
  "They want to see you again. That's not nothing — most people don't get the second room.";

export const OUTCOME_CALLBACK_COST =
  "Going back in costs you a quarter of the year, and you only get to do it once on this part.";

export const OUTCOME_REMEMBERED_ROOM = (studio: string, director: string) =>
  `${studio} went another way. ${director} asked who you were, though, which is how these things start.`;

export const OUTCOME_REMEMBERED_PLAIN = (studio: string) =>
  `${studio} went another way. Somebody wrote your name down on the way out.`;

/** 04 — every one of the four names a cause. The cold pass draws its reason from the Read's
 *  WEAKEST signal, which is what turns "they went with someone else" into information. */
export const COLD_REASONS: Record<string, string> = {
  cold_name: "They wanted a name. You aren't one yet.",
  cold_lane: "They couldn't see past what you usually do.",
  cold_flooded: "You've been up for everything this year, and it shows.",
  cold_close: "It came down to two. It wasn't you.",
  cold_studio: "That studio has a long memory, and you're in the wrong half of it.",
  // 18 §7 — not authored upstream; written here in voice.
  cold_plain: "They went another way. Nobody says why.",
};

/* ---- casting/declined -------------------------------------------------------------------------
 * You passed; the town made them anyway. 18 §7 — not authored upstream; written here in voice.
 */
export const DECLINED_TITLE = (genre: string) => `The ${genre} one`;

export function DECLINED_DETAIL(criticBand: string, roiBand: string): string {
  const critic = criticBand ? `The reviews said ${criticBand}.` : "Nobody said much about it.";
  const money = roiBand ? `The money said ${roiBand}.` : "Nobody will say what it made.";
  return `${critic} ${money}`;
}

/** The offer's attribution — the Read's STRONGEST positive signal, restated as the reason you got
 *  it. 18 §7 — not authored upstream; written here in voice. */
export const ATTRIBUTIONS: Record<string, string> = {
  name: "Your name did most of that. It won't always.",
  fit: "It's what you do, and they knew it before you opened your mouth.",
  room: "You knew somebody in there. That is how most of this works.",
  studio: "You've made this studio money before. It bought you the benefit of the doubt.",
  bar: "Nobody else was fighting you for it.",
  work: "Nothing carried it but the work. Remember that.",
};
