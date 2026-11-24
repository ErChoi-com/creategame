// web-design/07-the-year.md — the container everything else happens inside, as words.
//
// 08 §6 — COPY IS DATA, NOT MARKUP. Every player-facing string in features/year/ lives here.
//
// Voice rules (18 §1): second person, present tense. Two beats and a turn. Concrete over abstract.
// Industry register. Never name a stat — except where the text is a mechanical gate, which is
// plain and boring on purpose.
//
// 07's central claim is that quarters are the game's real currency and the old client surfaced
// them in one line on one screen. So the hub's job is placement, not invention: the year's budget
// is chrome, and every control that spends one says so before it is pressed.

export const HUB = {
  eyebrow: "The year",
  // 18 §7 — not authored upstream; written here in voice.
  title: (age: number) => `You're ${age}.`,
  lede: "Four quarters. That's the whole year, and everything wants one.",
  quartersActor: "Yours",
  quartersDirector: "The slate",
  quartersLine: (left: number, total: number) =>
    left === 0
      ? "Nothing left this year. Wrap it."
      : left === 1
        ? `One quarter left of ${total}.`
        : `${left} of ${total} quarters left.`,
  bothCareers: "One calendar, two things asking for it.",
  standing: "Where you stand",
  money: "Money",
  // 11 — the floor ratchets up and does not come down on its own. Show the trend; never nag.
  floorLine: (floor: string, worth: string) => `${worth} to your name. ${floor} a year to stay you.`,
  floorTight: "The floor is most of what comes in now.",
  // part-03 — the Ambition is the one explicit "what do you want" the game asks, and it was
  // answered once at twenty-two and never mentioned again. This is it read back: a mirror, never
  // a score. 01's rule holds — the game reports and the player decides how to feel about it, so
  // there is no verdict here and deliberately no progress toward anything.
  ambition: (want: string) => `You said you wanted ${want}.`,
  live: "In flight",
  nothingLive: "Nothing in production. That is a position, not a gap.",
  worldLine: "The town, this week",
  actions: {
    board: "Read the board",
    boardMeta: "What's casting. Scanning it costs you standing with the town.",
    directing: "The slate",
    directingMeta: "Your own films, one quarter at a time.",
    become: "Direct something",
    becomeMeta: "Nobody has to let you.",
    pull: "Everything else",
    pullMeta: "The people, the leverage, the business, the work.",
    endYear: "Wrap the year",
    endYearMeta: "The calendar moves once. This is it.",
  },
} as const;

/** 07 §The year's end — the run's rhythm section. What changed, what the world did while you were
 *  busy, and what's waiting. A beat, not a receipt. */
export const RECKONING = {
  eyebrow: "The reckoning",
  title: "That's the year.",
  quiet: "Nothing came out. The year still happened.",
  standingHeading: "Where that leaves you",
  worldHeading: "What the town did without you",
  nextHeading: "Waiting on next year",
  nothingNext: "Nothing scheduled. The board resets in the spring.",
  // 18 §7 — not authored upstream; written here in voice. The engine sweeps every listing you
  // never took and resolves it in the world; 07 wants that visible as a cost, not a footnote.
  passedOn: (n: number) =>
    n === 1
      ? "One thing you never went up for got made anyway."
      : `${n} things you never went up for got made anyway.`,
  wrapped: "Wrapped this year:",
  festivalOpened: "It finally opened.",
  continueLabel: "Next year.",
} as const;

/** 07 §Strikes — LIFT. One of the most dramatic things the world does, and it rendered as a terse
 *  prompt. Three postures, all with lasting Rolodex consequences. Crossing should feel like it. */
export const STRIKE = {
  eyebrow: "The guild",
  title: "They're out.",
  lede: "Nobody is shooting anything. The lots are closed and the picket line is people you know.",
  expected: (quarters: number) =>
    quarters <= 1
      ? "They think it's a matter of weeks. They always think that."
      : `They're saying ${quarters} quarters. Nobody believes the number.`,
  stakes: "It's about what a residual is worth when nobody can tell you how many people watched.",
  choose: "Where are you on this?",
  // The three postures, with their real weight said before the click (01 rule 10). Keyed by
  // world/strikes.py's OWN constants — HOLD is "hold_the_line", not "hold", and a near-miss here
  // is silent: the card renders with no consequence line at all, on the one choice 07 says has to
  // carry weight.
  reads: {
    hold_the_line: "You lose the year and keep the room. They remember who stood there.",
    interim: "You work, quietly, on terms nobody has to defend. No mark either way.",
    cross: "You work. Everybody sees you do it, and nobody forgets it.",
  } as Record<string, string>,
  crossConfirm: "There's no version of this they don't find out about.",
  resolved: "You've made your position clear. It travels ahead of you now.",
  continueLabel: "Continue",
} as const;

/** The year's live state, said as things in flight rather than as a status table. */
/** 17 §1.6 — the client's screen stack lives in memory, so a reload lands on the hub with a
 *  half-shot film still open in the engine. `project_status()` is how the hub finds it again. */
export const RESUME = {
  heading: "You're in the middle of something",
  film: (genre: string, billing: string) => `A ${genre}. You're ${billing.replace(/_/g, " ")}.`,
  series: (genre: string) => `A ${genre} season.`,
  beforeShoot: "You haven't started shooting.",
  midShoot: (played: number, total: number) =>
    played === 0
      ? `Nothing shot yet. ${total} scenes waiting.`
      : `${played} of ${total} scenes in the can.`,
  wrapped: "It's shot. They're waiting on you about the cut.",
  cta: "Back to it",
  // 01 rule 2 — the board is not a real option while a film is open; say why rather than
  // letting a second role be accepted on top of the first.
  boardLocked: "You're already on something. Finish it first.",
} as const;

export const LIVE = {
  project: (genre: string) => `A ${genre} picture, in progress.`,
  series: "A season, shooting.",
  directing: (n: number) =>
    n === 1 ? "One of yours in development." : `${n} of yours in development.`,
  shooting: "One of yours is shooting.",
  festivalPending: (year: number) => `A film of yours sold and opens when you're ${year}.`,
  seriesRenewed: "A season already renewed, waiting on next year's calendar.",
} as const;
