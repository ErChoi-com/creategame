// web-design/10-legacy.md — what a run leaves behind, as words.
//
// 08 §6 — COPY IS DATA, NOT MARKUP. Every player-facing string in features/legacy/ lives here.
//
// 10's one hard rule, and the reason this file is longer than the feature that reads it: THE
// OBITUARY MUST NOT EDITORIALIZE ABOUT WHETHER THE CAREER WAS GOOD. It reports. A player who made
// ten flops and kept every friendship should be able to read that as a triumph if they want to,
// and the game does not argue. That constrains every line below — no adjectives of judgment, no
// "sadly", no "at least". Facts in the game's voice, and the reader does the rest.

/** "a action" is the kind of seam that makes prose read as generated. Genres come off the engine
 *  as bare nouns, so the article is the client's to get right. */
export function article(noun: string): string {
  return `${/^[aeiou]/i.test(noun.trim()) ? "An" : "A"} ${noun}`;
}

export const FILMOGRAPHY = {
  eyebrow: "The work",
  title: "Everything you made.",
  empty: "Nothing yet. That is also a career, so far.",
  // Grouping the whole career by era means acted and directed credits sit together, so which one
  // a film was is a fact about the CREDIT — marked on it the way 10 already asks series and
  // animated work to be marked.
  directed: "You directed it.",
  // Grouped by era, so the SHAPE of a career is visible at a glance — the run of hits, the
  // wilderness years, the late-career pivot (10 §Filmography).
  era: (from: number, to: number) => (from === to ? `At ${from}` : `${from} to ${to}`),
  entry: (genre: string) => genre.charAt(0).toUpperCase() + genre.slice(1),
  bands: (critic: string, audience: string, roi: string) =>
    `Critics: ${critic}. Audiences: ${audience}. It made ${roi}.`,
  gross: (m: string) => `${m} at the box office.`,
  animation: "Animated.",
  series: "A season.",
  selfFinanced: "Your money.",
  franchise: (name: string, n: number) => `${name}, number ${n}.`,
  billing: (b: string) => b.replace(/_/g, " "),
  continueLabel: "Back",
} as const;

/* ---- the obituary (10 §The obituary) -----------------------------------------------------------
 * Prose, not a stat dump. Bands and counts are the raw material; the screen's job is to make a
 * life out of them. */

export const OBITUARY = {
  eyebrow: "",
  title: "That's the whole thing.",
  credits: (n: number) =>
    n === 0
      ? "You never got one made."
      : n === 1
        ? "One film with your name on it."
        : `${n} films with your name on them.`,

  /** 10 — "the single most affecting piece of data the game produces", and it gets the most space.
   *  Not a list — a reckoning. Each is one sentence about a film that happened without you. */
  declinedHeading: "What you passed on",
  declinedNone: "You took everything anyone offered you.",
  declined: (genre: string, roi: string, critic: string) =>
    `${article(genre)} you turned down. It made ${roi}, and the critics called it ${critic}.`,
  // The engine sweeps every board listing you never took, every year, so across a full career this
  // runs to four figures. It reads as the size of a life rather than a tally, which is why it is a
  // sentence with a grouped number and not "1682 of them".
  declinedMany: (n: number) =>
    n === 1
      ? "There was one more."
      : `There were ${n.toLocaleString("en-US")} more. You don't think about most of them.`,

  keptHeading: "Who stayed",
  kept: (n: number) =>
    n === 0
      ? "Nobody from the work is still in your life."
      : n === 1
        ? "One person from all of it is still in your life."
        : `${n} people from all of it are still in your life.`,
  lost: (n: number) =>
    n === 0
      ? "You didn't lose anybody along the way."
      : n === 1
        ? "One you don't speak to any more."
        : `${n} you don't speak to any more.`,

  collaboratorsHeading: "Who you kept working with",
  collaborator: (id: string, n: number) =>
    n === 1 ? `${id}, once.` : `${id}, ${n} times.`,
  collaboratorsNone: "Nobody twice.",

  /** 10 — the second most affecting field, and the _sim_policy_shared trade made visible at last:
   *  every scene where you matched the director instead of taking the moment. */
  hiddenHeading: "The one nobody saw",
  hidden: (genre: string, band: string) =>
    `Your best work is in ${article(genre).toLowerCase()} almost nobody watched. It was ${band}.`,
  hiddenNone: "Everything good you did, somebody saw.",

  /** 10 §Callback to the Origin — the Connection pillar operating across an entire run, and the
   *  reason the Origin is worth redesigning at all. The obituary closes on the sentence the player
   *  wrote at twenty-two, set against what actually happened. No comment attached to it. */
  originHeading: "At twenty-two, this was the plan",
  originMissing: "Nobody wrote down what you came here for.",

  restart: "Again",
} as const;
