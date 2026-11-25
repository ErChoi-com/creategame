// web-design/07-the-year.md §Pull navigation — the four tabs behind the year, as words.
//
// 08 §6 — COPY IS DATA, NOT MARKUP. Every player-facing string in features/pull/ lives here.
//
// 07's framing is the thing this copy has to carry: these are not menu items. The Rolodex is a
// relationship game, not a contact list; Leverage is a set of real alternatives to working, and
// "a year without a film is not a wasted year" is the sentence that has to land; Business is where
// a slow money ratchet becomes visible early enough to act on. Every one of these costs quarters,
// and 07 is explicit that a player should never spend one without having known it was a quarter.

/* ---- the Rolodex --------------------------------------------------------------------------------- */

export const ROLODEX = {
  eyebrow: "The rolodex",
  title: "Everyone you know.",
  lede: "None of this is free. A quarter here is a quarter not spent on a film.",
  empty: "Nobody yet. You meet people by working.",
  sharedProjects: (n: number) =>
    n === 0 ? "Never worked together." : n === 1 ? "One film together." : `${n} films together.`,
  loyalty: "On your roster. They take your calls.",
  // §10.0 — careers end. Someone you knew is eventually someone you knew.
  retired: "Retired. Whatever you had with them is what you have.",
  // Their age belongs with what they do, not floating under the bands as a bare number.
  who: (type: string, age: number) => (age > 0 ? `${type}, ${age}` : type),
  noTime: "No quarters left. Everyone waits until next year.",
  open: "Open",
} as const;

/** `interact()`'s four real actions, each with what it costs and what it actually buys (07 §The
 *  Rolodex is a relationship game). The value has to be legible or a quarter here reads as wasted. */
export const INTERACTIONS: { key: string; label: string; read: string }[] = [
  {
    key: "check_in",
    label: "Check in",
    read: "A call, a lunch, nothing asked for. It is the cheapest thing that works.",
  },
  {
    key: "show_up",
    label: "Show up for them",
    read: "Their thing, not yours. You sit through it and they notice you did.",
  },
  {
    key: "read_agenda",
    label: "Work out what they want",
    read: "You guess at what they're really after and act on it. Nobody ever confirms you were right.",
  },
  {
    key: "vouch",
    label: "Vouch for them",
    read: "You put your name on them. It spends something of yours and they owe you for it.",
  },
];

export const INTERACTION_COST = "Costs a quarter.";

/** 07 — the two most "Hollywood" verbs in the game, and they feed the recast path when you decline
 *  a role. Framed with real weight, because one of them has no undo. */
export const VERBS = {
  recommend: "Put them up for it",
  recommendRead: "You hand them something you didn't take. They know where it came from.",
  blacklist: "Blacklist them",
  // The one irreversible action in the game. Said plainly, twice, before it happens.
  blacklistRead: "You make sure they don't work. There is no undoing this one.",
  blacklistConfirm: "This is permanent. There is no version of this you take back later.",
  blacklistDone: "It's done. They'll find out slowly, which is worse.",
  cancel: "Never mind",
} as const;

export const NPC = {
  eyebrow: "",
  relationship: "Where you stand",
  standing: "What they're worth in town",
  directorHeading: "In the chair",
  trust: (band: string, together: number) =>
    together > 0 ? `${together} together. ${band}.` : `Nothing together yet. ${band}.`,
  sharedProfit: (m: string) => `${m} between you, all told.`,
  back: "Back",
} as const;

/* ---- Leverage ------------------------------------------------------------------------------------- */

export const LEVERAGE = {
  eyebrow: "Leverage",
  // 07 — the important framing, said at the top where it cannot be missed.
  title: "A year without a film is not a wasted year.",
  // Counted, not enumerated — packaging made it four, and a lede that miscounts the cards under
  // it is the kind of small wrongness that makes a player stop trusting the rest of the screen.
  lede: "What's worth doing with a year that has no picture in it.",
  agentHeading: "Representation",
  agentTier: (tier: string) => `${tier.replace(/_/g, " ")}.`,
  agentNext: (next: string) => `Next up: ${next.replace(/_/g, " ")}.`,
  agentTop: "There is nobody better to be with.",
  agentPush: "Work your agent",
  agentPushRead: "Better representation improves every application you ever make again.",

  // design/part-06 §6.6 — "Ask your agency to package". The payoff for the top rung, and the one
  // action in the game where you stop asking. The copy has to carry two things the mechanic will
  // not say on its own: that the part is deliberately AVERAGE, and that the 15% never stops.
  packageTitle: "Have them package you",
  packageRead: "They stop waiting for you to find something and put you in a picture. It always works.",
  packageCost: "The part will be the middle of what you're worth — not their best call, not their worst. They take 15% of everything you earn from here on, for the rest of your life.",
  packageCommission: (pct: number) => `They already take ${pct}% of everything. That does not stop.`,
  packageResult: (billing: string, genre: string, fee: string, studio: string) =>
    `They read nine scripts and put you in one: ${billing} in a ${genre}, ${fee}, at ${studio}. Nobody asked you to read.`,
  packageMiddle: "It is not the best part they could have got you. It is the middle one, which is what an agency that knows your quote actually sends.",
  packageFirstCut: "The paperwork went out this morning. Fifteen percent, from now on, of everything.",
  scarcity: "How much they want you",
  // 07 §Application fatigue must be visible — the tax is real and was invisible until it hurt.
  fatigueHeading: "How often they're seeing your name",
  fatigueRead: "Scanning the board costs this. Auditioning costs more. The agent approach costs one extra.",
  applications: (n: number) =>
    n === 1 ? "One application this year." : `${n} applications this year.`,

  quiet: "Go quiet",
  quietRead:
    "The whole year, gone. Nobody sees you, and when you come back they want you more — a real bump on the next board, not a feeling.",
  quietCost: "Costs the year.",

  theatre: "A season of theatre",
  theatreRead:
    "Two quarters, no money, and the people who decide what's serious start deciding it about you. Something in the craft stays.",
  theatreCost: "Costs two quarters. No fee.",
  theatreLocked: "Nothing's running that would have you.",

  noTime: "No quarters left this year.",
} as const;

/* ---- Business --------------------------------------------------------------------------------------- */

export const BUSINESS = {
  eyebrow: "Business",
  title: "The paperwork.",
  moneyHeading: "Money",
  // 11 — "the correct move almost nobody makes in time". Present the trend; let them miss it.
  floorLine: (worth: string, floor: string) => `${worth} to your name. ${floor} a year to stay you.`,
  floorRead:
    "The floor goes up when you earn and it does not come down by itself. Bringing it down costs you with the people around you.",
  cutFloor: "Live smaller",
  cutFloorRead: "They notice. Some of them take it personally.",
  cutFloorTo: (m: string) => `Down to ${m} a year.`,

  franchiseHeading: "Franchises",
  franchiseNone: "Nothing running with your name on a number.",
  franchiseLine: (id: string, n: number) => `${id}, number ${n}.`,
  spinoffHeading: "Spin-offs",
  spinoffNone: "Nothing big enough to spin anything off.",
  launchSpinoff: "Launch it",

  dealHeading: "Multi-picture deal",
  dealNone: "Nobody's offering you a slate.",
  dealTerms: (films: number, fee: string) => `${films} pictures at ${fee} each.`,
  dealSign: "Sign it",
  dealActive: (remaining: number) =>
    remaining === 1 ? "One picture left on the deal." : `${remaining} pictures left on the deal.`,
  dealBreak: "Break it",
  dealBreakRead: "You buy your way out. They tell everyone what it cost you.",

  merchHeading: "Merchandising",
  merchNone: "Nothing of yours is on a lunchbox.",
  merchLine: (id: string, m: string) => `${id}: ${m} to you so far.`,

  festivalHeading: "Sold, not out yet",
  festivalNone: "Nothing waiting on a release date.",
  festivalLine: (year: number) => `Opens when you're ${year}.`,

  studioHeading: "The studios",
  studioNone: "You haven't worked for anybody yet. Nobody has an opinion.",
  studioLine: (name: string, band: string, together: number, profit: string) =>
    together > 0
      ? `${name} — ${together} together, ${profit} between you. ${band}.`
      : `${name} — nothing together yet. ${band}.`,
} as const;

/* ---- Trades ------------------------------------------------------------------------------------------- */

export const TRADES = {
  eyebrow: "The trades",
  title: "What the town is saying.",
  // 07 — the world's own voice, and the only place in the client that is not about the player.
  lede: "None of it is about you. That is most of what makes it useful.",
  empty: "A slow week. Nothing worth printing.",
} as const;
