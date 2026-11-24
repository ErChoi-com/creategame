// web-design/08-frontend-architecture.md §6 — COPY IS DATA, NOT MARKUP.
//
// Tone is a first-class concern in this game. Keeping copy out of markup means it can be revised
// as writing, by reading it as writing.
//
// Voice rules (18 §1): second person, present tense. Two beats and a turn. Concrete over abstract.
// Industry register — never "quest", never "unlock". Never name a stat.

/** 03 §1 — the background stops being a dropdown row and becomes a formative fact. The engine's
 *  own `background_options()` supplies key/name/tagline; these are the vignettes that make the
 *  choice mean something. Keyed by the engine's key, so a background added engine-side surfaces
 *  with its tagline as a fallback rather than vanishing. */
export const BACKGROUND_VIGNETTES: Record<string, string> = {
  conservatory: "Three years of technique. No credits, no money, and you are twenty-two.",
  discovered: "Someone saw you in a coffee shop. You have a manager and no idea what you're doing.",
  regional_stage: "Eleven years of real parts nobody in this city saw. You are thirty-three.",
  family_money: "Rent has never once been the problem. Everyone in the room knows it.",
};

export const ORIGIN = {
  where: {
    eyebrow: "Before any of it",
    title: "Where did you learn?",
    lede: "Everyone in this town came from somewhere. It shows for years.",
  },
  sacrifice: {
    eyebrow: "The cost",
    title: "What did you give up to be here?",
    lede: "Nobody arrives without having paid. Some people just haven't been billed yet.",
  },
  ambition: {
    eyebrow: "The want",
    title: "What do you actually want?",
    // 03 §3 — this is a read on your career, not a rule about it. Saying so removes the fear that
    // a wrong pick locks you out of something, which is what made the old dropdown feel heavier
    // than it was.
    lede: "This shapes how the game reads your career, not what you're allowed to do. You can want something else later.",
  },
  attributes: {
    eyebrow: "The truth",
    title: "What are you best at, really?",
    lede: "Four things. You get to be genuinely good at some of them.",
    // Physicality and Look are dealt, never assigned — they model something you did not choose,
    // and letting a player author them would make them mean something different (03 §4).
    footnote: "How you look and how you move aren't up to you. They never were.",
  },
  confirm: {
    eyebrow: "The person you made",
    title: "",
  },
} as const;

/** 03 §4 — the four attributes, as statements you agree with rather than bars you drag. */
export const ATTRIBUTE_STATEMENTS: { key: string; statement: string; short: string }[] = [
  { key: "craft", statement: "I can do it the same way twice.", short: "Craft" },
  { key: "instinct", statement: "I know what a scene needs before anyone explains it.", short: "Instinct" },
  { key: "presence", statement: "People look at me when I walk in.", short: "Presence" },
  { key: "resilience", statement: "I don't break.", short: "Resilience" },
];

/** 03 §2 — the sacrifice. Client content: the engine has no notion of it, so this is the one place
 *  in the Origin where the client authors a real trade rather than presenting an engine one.
 *
 *  Each option is genuinely attractive, and "Nothing yet" is deliberately viable AND genuinely
 *  worse — a real choice needs a defensible wrong answer, not a trap and three obvious picks. */
export interface SacrificeOption {
  key: string;
  title: string;
  line: string;
  /** Applied to the attribute pool before `start()`. The engine sees only the resulting attrs. */
  attrDeltas: Record<string, number>;
  consequence: string;
}

export const SACRIFICES: SacrificeOption[] = [
  {
    key: "stability",
    title: "Something safe",
    line: "You left a job that would still be there. People still ask about it.",
    attrDeltas: { resilience: 6 },
    consequence: "You're harder to knock down. You have no cushion at all.",
  },
  {
    key: "people",
    title: "Everyone you knew",
    line: "You moved. The people who'd have picked up the phone are three time zones away.",
    attrDeltas: { craft: 6 },
    consequence: "You got very good alone. You know almost nobody here.",
  },
  {
    key: "time",
    title: "Years of it",
    line: "You spent your twenties getting good instead of getting seen.",
    attrDeltas: { craft: 4, instinct: 4 },
    consequence: "You know exactly what you're doing. You started late.",
  },
  {
    key: "nothing_yet",
    title: "Nothing yet",
    line: "You haven't paid for any of this. Not one thing.",
    attrDeltas: {},
    // 03 flags this as the open question: the engine can't currently represent a deferred,
    // client-owned cost. Rather than invent one, the honest move is to say so in the fiction and
    // let the life layer's own money and health pressure be the bill — which it now genuinely is,
    // since R3 made working cost something.
    consequence: "Nothing is owed. That has never once meant nothing is coming.",
  },
];

/** 03 §4 — the live one-sentence read on the person being assembled. Never a stat readout: it
 *  says what a person like this IS, which is the whole difference between authoring a character
 *  and filling in a form. */
export function summaryLine(attrs: Record<string, number>): string {
  const entries = Object.entries(attrs);
  if (!entries.length) return "Nobody in particular. Yet.";
  const sorted = [...entries].sort((a, b) => b[1] - a[1]);
  const [topKey, topVal] = sorted[0]!;
  const [lowKey, lowVal] = sorted[sorted.length - 1]!;

  const strong: Record<string, string> = {
    craft: "a technician",
    instinct: "a natural",
    presence: "someone the room turns toward",
    resilience: "someone who does not break",
  };
  const weak: Record<string, string> = {
    craft: "who can't hit it twice",
    instinct: "who needs to be told",
    presence: "nobody notices yet",
    resilience: "with no stamina",
  };

  if (topVal - lowVal < 3) return "Even, all the way across. Nothing obvious to sell yet.";
  return `${strong[topKey] ?? "someone"} ${weak[lowKey] ?? "with a gap"}.`;
}

/** 03 §5 — the confirmation prose, and the one deliberately understated line the obituary echoes
 *  back decades later (10). Built from what the player actually chose, never generic. */
export function confirmProse(opts: {
  backgroundName: string;
  backgroundTagline: string;
  sacrifice: SacrificeOption | null;
  ambitionLabel: string;
  attrs: Record<string, number>;
}): { body: string[]; originLine: string } {
  const top = Object.entries(opts.attrs).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "craft";
  const craftLine: Record<string, string> = {
    craft: "You can hit the same mark twice, every time.",
    instinct: "You read a room before anyone tells you what's in it.",
    presence: "People look up when you come in. They always have.",
    resilience: "Whatever this costs, you can take it.",
  };
  return {
    body: [
      `${opts.backgroundName}. ${opts.backgroundTagline}`,
      craftLine[top] ?? craftLine.craft!,
      opts.sacrifice ? opts.sacrifice.consequence : "",
      "Nobody in this town knows your face.",
    ].filter(Boolean),
    // Short, flat, and unsentimental on purpose — it has to still land after sixty years.
    originLine: opts.sacrifice
      ? `You came here having given up ${opts.sacrifice.title.toLowerCase()}.`
      : "You came here with nothing owed.",
  };
}
