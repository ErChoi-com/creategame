// web-design/09-directing.md — the second career, as words.
//
// 08 §6 — COPY IS DATA, NOT MARKUP. Every player-facing string in features/directing/ lives here.
//
// Voice rules (18 §1): second person, present tense. Two beats and a turn. Concrete over abstract.
// Industry register. Never name a stat — except where the text is a mechanical gate, which is
// plain and boring on purpose (the final-cut routes below are exactly that, and 09 §7.2 gives them
// verbatim).

export const BECOME = {
  eyebrow: "The other chair",
  title: "Direct something.",
  // 09 §2 — directing_unlocked() has always returned True. The door was never locked; the client's
  // job is to make it visible without shoving anyone through it.
  lede: "Nobody has to let you. You need a script, a budget, and somebody to say yes — in that order, and the last one takes years.",
  meta: "What you can do in front of a camera counts for nothing here. You start again, at the bottom, with your own name on it.",
  cta: "Step behind the camera",
  // 09 §2's restraint, made clickable: "without shoving anyone through it" needs a door that goes
  // the other way, and the year is the right frame for it — this is a decision you can make later.
  decline: "Not this year",
  already: "You're already directing.",
} as const;

export const SLATE = {
  eyebrow: "The slate",
  title: "What gets this quarter?",
  // 09 §4 — this is the directing game: several projects, one action a quarter, momentum decaying
  // on everything you don't touch.
  lede: "Everything you don't touch this quarter gets a little colder. That is the whole job.",
  empty: "Nothing in development. Pitch something.",
  groups: {
    development: "In development",
    shooting: "Shooting",
    resolved: "Resolved",
  },
  pitch: "Pitch something new",
  checkHire: "Any offers?",
  noHire: "Nobody's called.",
  // 09 §7.2 / §8 — the release tail. These three only mean anything once something of yours has
  // actually come back from the cutting room or opened, so they live on the slate with their own
  // gates rather than appearing and vanishing (12 Class C).
  edit: "The cutting room",
  editMeta: "What came back, and who held the scissors.",
  expansion: "Go wider",
  expansionMeta: "Ask them to widen something that's over-performing.",
  awards: "The season",
  awardsMeta: "Campaign for a finished film.",
  open: "Open",
  quartersLine: (left: number, total: number) => `${left} of ${total} quarters left this year.`,
  quartersSpent: "This year's quarters are spent. Wrap the year.",
  signature: (visual: string, tonal: string, thematic: string) =>
    `You keep making ${visual}, ${tonal}, ${thematic} films.`,
  lateStyle: "Late style. You've stopped explaining yourself.",
} as const;

/** 09 §4 — the card's own reads. Momentum and script quality come from the engine already banded;
 *  these are the sentences that make the numbers around them mean something. */
export const CARD = {
  scriptRead: (band: string) => `You think it's ${band}.`,
  scriptUnknown: "You haven't read it back yet.",
  bankabilityNotApplicable: "Bankability: not applicable — nobody is deciding but you.",
  // 18 §7 — not authored upstream; written here in voice.
  bankabilityGood: "They'd back you at this size on your last few pictures alone.",
  bankabilityEven: "About right for what you're asking, on your recent numbers.",
  bankabilityThin: "You're asking for more than your last few pictures earned back.",
  attachmentsNone: "Nobody attached.",
  attachmentAge: (name: string, quarters: number) =>
    quarters <= 1 ? `${name} — just came on.` : `${name} — waiting ${quarters} quarters.`,
  attachmentAging: (name: string, quarters: number) =>
    `${name} — waiting ${quarters} quarters. Their agent is taking other calls.`,
  inDev: (q: number) => (q === 1 ? "One quarter in development." : `${q} quarters in development.`),
  shootLine: (q: number) =>
    q === 1 ? "One quarter left to shoot." : `${q} quarters left to shoot.`,
  shootLineUnknown: "Shooting.",
  frozen: "In the drawer. Nothing decays, nothing moves.",
  dead: "Gone. Nobody is returning the calls.",
  selfFinanced: "Your money.",
  animation: "Animated.",
  urgent: "This one is cooling with people waiting on it.",
  budget: (m: string) => `Asking ${m}.`,
} as const;

export const PROJECT = {
  eyebrow: "The project",
  takeAction: "Spend a quarter on this",
  signature: "Set the register",
  deal: "The deal",
  casting: "Casting",
  shootStyle: "How you shoot it",
  finalCut: "Final cut",
  score: "The score",
  needleDrops: "Licensed music",
  scriptNote: "Notes on the script",
  release: "How it goes out",
  scrap: "Walk away from it",
  scrapNote: "No cost, no roll. The slot comes back.",
  missing: "That project isn't on the slate any more.",
  registerBreak: "These choices fight the films you're known for. That is the gamble.",
  registerHeld: "These choices are the films you already make.",
} as const;

/* ---- the pitch (09 §3) ----------------------------------------------------------------------- */

export const PITCH = {
  /** The pitch is four steps for an original and five for a franchise sequel — the returning-cast
   *  question only exists when there is a cast to return. Every screen used to be labelled "of
   *  five" unconditionally, so on the common path the player was promised a step that never came
   *  and the flow ended one early. Step one omits the total because that is the answer that
   *  decides it. */
  step: (n: 2 | 3 | 4 | 5, isFranchise: boolean) =>
    `Step ${["two", "three", "four", "five"][n - 2]} of ${isFranchise ? "five" : "four"}`,
  what: {
    eyebrow: "Step one",
    title: "What is it?",
    lede: "Everything downstream is easier or harder because of this answer.",
    original: "An original",
    originalSub: "Nothing to lean on. Nothing owed to anyone either.",
    newProperty: "A new property",
    newPropertySub: "You intend to build on it. It isn't a franchise until the second one lands.",
    sequelHeading: "The next installment",
    sequelSub: (n: number, since: number) =>
      `Installment ${n}. ${since <= 1 ? "Last one is barely cold." : `${since} years since the last one.`}`,
    youDirectedIt: "You directed the last one.",
    noFranchises: "Nothing you're in is live enough to continue.",
    // Two more answers to "what is it?" — both build on a back catalogue you already have, which
    // is what makes your own history an input rather than a record.
    spinoffHeading: "Spin something off",
    spinoffSub: (genre: string) =>
      `Somebody in the ${genre} was more interesting than the lead. Give them their own.`,
    noSpinoffs: "Nothing of yours is big enough for anyone to want more of.",
    rebootHeading: "Bring something back",
    rebootSub: (genre: string, years: number) =>
      `The ${genre}. ${years} years cold — long enough that it might read as new.`,
    noReboots: "Nothing of yours has been dead long enough to be worth reviving.",
    // pitch_reboot() is a real ask against the property's own dormancy and peak, not a formality.
    rebootAsk: "Ask them",
    rebootRefused: "Nobody wants it back yet. It costs nothing to ask again in a few years.",
    rebootGranted: "They'll put it back on the schedule. It's yours to pitch.",
  },
  kind: {
    // Set at the call site via PITCH.step() — the total depends on the branch.
    eyebrow: "",
    title: "What kind of film?",
    lede: "A primary genre, and a second one if you want the hybrid.",
    primary: "Primary",
    // 07 §The hub — the trades already say what the town wants; this is that read put next to the
    // choice it prices, instead of only in a digest you read somewhere else.
    demand: (band: string) => `The town: ${band}.`,
    secondary: "Second genre — optional",
    secondaryNone: "Just the one",
    animation: "Animated",
    animationSub: "A different schedule, a different rating ceiling, a different audience.",
    liveAction: "Live action",
    liveActionSub: "The usual.",
    next: "Budget",
  },
  budget: {
    eyebrow: "",
    title: "How big?",
    // 09 §3 — a tier is a real sampled range, not a fixed number. Say so.
    lede: "A tier is a range, not a price. What you actually get is sampled inside it.",
    range: "You land somewhere in there. You don't pick the number.",
  },
  financing: {
    eyebrow: "",
    title: "Who pays?",
    // 09 §3 / spec §9 — VERBATIM. Both halves of the cliff, stated before the choice.
    cliff:
      "The studio, or you — the entire budget leaves your net worth the moment the film is made, affordable or not, and the very next action resolves the film outright. No runway to attach anyone or rewrite.",
    studio: "The studio pays",
    studioSub: "They finance it, and they hold the scissors unless you take them.",
    self: "You pay",
    selfSub: "Every dollar of it, out of your own money, the moment it's made.",
    // 09 §3 / spec §9 — VERBATIM.
    buyout: "A refusal costs nothing — it's a repeatable long shot.",
    buyoutHeading: "They own this property.",
    buyoutSub:
      "Self-financing it means buying it out at a price set by what it has earned them, and they can simply say no.",
  },
  cast: {
    eyebrow: "",
    title: "The returning cast?",
    lede: "They made the last one work. That is not the same as being free.",
    keep: "Keep them",
    keepSub: "No roll, no cost, no argument.",
    recast: "Recast",
    recastSub: "Someone else in the part. The audience notices.",
    writeOut: "Write them out",
    writeOutSub: "The part goes. So does whatever they brought.",
  },
  blocked: {
    eyebrow: "Not yet",
    title: "You can't pitch this.",
    // spec §9 — VERBATIM.
    slateFull: "You have four projects in development. Finish or scrap one before pitching.",
    inFlight: (franchise: string) =>
      `${franchise} is already in development. Let it resolve before pitching again.`,
    back: "Back to the slate",
  },
  confirm: "Pitch it",
  refused: "It doesn't go through. Nothing is spent — try it again another quarter.",
  back: "Back",
} as const;

/* ---- the dev-action loop (09 §5) -------------------------------------------------------------- */

export const ACTION = {
  eyebrow: "One quarter",
  title: "What do you do with it?",
  lede: "One project, one action. Everything else on the slate keeps cooling.",
  noQuarters: "This year's quarters are gone. Wrap the year and come back.",
  modifierTitle: "How?",
  modifierLede: "The shape of the ask matters as much as the ask.",
  take: "Do it",
  incomplete: "Pick one from each before you go.",
  // 09 §5 — the one action that buys nothing visible. Its value is a risk that doesn't happen, so
  // the screen has to make the risk real.
  reassureNote:
    "No momentum. It buys down the chance the people waiting on this stop waiting.",
  reassureNobody: "Nobody is attached yet. There is nothing here to lose.",
  marketNote: "This is the ask. Five things decide it, and you can see all five.",
  drawerNote: "Nothing decays in the drawer. Nothing moves either.",
  licensing: "How much of the going rate do you offer?",
  licensingLabels: [
    { fraction: 0.25, label: "A quarter of it — cheap, and they know it" },
    { fraction: 0.5, label: "Half — the ordinary offer" },
    { fraction: 0.75, label: "Most of it — they take the call" },
    { fraction: 1.0, label: "The going rate — no argument" },
  ],
  who: "Who?",
  whoKind: "What are you buying?",
  result: {
    eyebrow: "The quarter",
    continue: "Back to the slate",
    momentum: "Momentum",
    walked: (names: string) => `${names} walked. They were tired of waiting.`,
    joined: (name: string) => `${name} says yes.`,
    frozen: "It goes in the drawer.",
    dead: "That's the end of it.",
    blockedOnMoney: (short: string) => `You are ${short} short of making it yourself. Nothing happens.`,
    adaptationCost: (m: string) => `The rights add ${m} to the budget.`,
    favourSpent: (n: number) => `${n} favour spent to get them on.`,
    limbo: "It sat too long. Somebody else moved on it.",
    acquired: "It's yours now.",
    releasedFree: "They let it go for nothing.",
    couldNotAfford: "You couldn't cover the buyout.",
    nothing: "Nothing much moves.",
  },
  greenlight: {
    eyebrow: "The ask",
    yes: "They say yes.",
    no: "Not this time.",
    conditional: "A yes, with conditions.",
    factors: "What decided it",
    shooting: (q: number) => `${q} quarters of shooting, starting now.`,
    againNote: "The project is still alive. Ask again when it's warmer.",
    continue: "Back to the slate",
  },
} as const;

/** 09 §5 — the five factors behind the greenlight roll, named so the outcome is attributable
 *  rather than a coinflip (01 rule 9). */
export const GREENLIGHT_FACTORS = {
  package: "The package",
  difficulty: "How hard a sell it is",
  momentum: "Where it stands",
  bankability: "What your last films earned back",
  signature: "How it fits what you make",
} as const;

/* ---- the director's own script notes and release control -------------------------------------
 * The actor has both of these (06). The director had neither in the client, which made a film you
 * developed, financed and shot something you then handed over at the door. */

export const DIR_SCRIPT_NOTE = {
  eyebrow: "The script",
  title: "What are you pushing it toward?",
  lede: "You're the one who has to shoot it. That is the only authority this gives you.",
  done: "Leave it",
} as const;

export const DIR_RELEASE = {
  eyebrow: "The release",
  title: "How does it go out?",
  // 09 §11 — same request-vs-outcome rule the actor's release runs on: you ask, they decide.
  lede: "You ask for a shape. What they actually do with it is theirs, and you find out on the day.",
  marketing: "Ask them to spend on it",
  marketingRead: "A bigger campaign is a phone call. Whether anyone picks up depends on what you're worth to them.",
  marketingAsked: "You've made the call.",
  done: "Leave it",
} as const;

/* ---- signature (09 §6) ------------------------------------------------------------------------ */

export const SIGNATURE = {
  eyebrow: "The register",
  title: "What kind of film is this, really?",
  // 09 §6 — the default IS the mechanic: never engaging keeps making the same film.
  lede: "Leave these alone and you make the film you always make. That is a choice too.",
  visual: "How it looks",
  tonal: "How it feels",
  thematic: "What it's about",
  current: (band: string) => `Your signature reads ${band}.`,
  consequences: [
    "Critics reward a legible signature.",
    "Studios narrow around it — the offers start looking the same.",
    "Festivals open up for it.",
  ],
  breakLive: "As set, these fight your signature. That is the gamble, and you can see it now.",
  holdLive: "As set, this is the film you already make.",
  lateStyle: "Late style. You've stopped explaining yourself, and it reads.",
  done: "That's the film",
} as const;

/* ---- the deal (09 §11, shares 05's stance model) ---------------------------------------------- */

export const DEAL = {
  eyebrow: "The deal",
  title: "Your end of it.",
  lede: "The studio already put a number on the table. You can leave it there.",
  closed: "There is no studio fee to argue about on this one.",
  feeLine: (pct: string) => `Your fee is ${pct} of the picture.`,
  feeUnknown: "No fee has been set on this one.",
  stances: [
    { key: "accept", label: "Take it as offered", sub: "They remember that you were easy." },
    { key: "counter", label: "Counter", sub: "Meet in the middle, probably." },
    { key: "push", label: "Push", sub: "More money, and a real chance they walk and it dies." },
  ],
  backend: "Trade the fee for backend",
  backendSub: "Your fee down to the floor for a real share of what it takes.",
  backendLocked: "Backend is for directors the studio is afraid to lose. Not yet.",
  backendGranted: (pct: string, bonus: string) => `Fee at ${pct}. You're in for ${bonus} of the gross.`,
  refused: "They won't reopen it.",
} as const;

/* ---- casting and the shoot (09 §7.1) ---------------------------------------------------------- */

export const CASTING = {
  eyebrow: "Casting",
  title: "Who's in it?",
  lede: "Four of these put you in your own film. That has gone badly for better directors.",
  chosen: (label: string) => `Cast: ${label}`,
  done: "That's the cast",
} as const;

export const SHOOT_STYLE = {
  eyebrow: "The shoot",
  title: "How do you shoot it?",
  lede: "Some of these reward what you're actually good at. Some of them expose it.",
  done: "That's how we shoot it",
} as const;

/* ---- final cut (09 §7.2) ---------------------------------------------------------------------- */

export const FINAL_CUT = {
  eyebrow: "Before the shoot",
  // 09 §7.2 / spec §9 — VERBATIM.
  title: "Final cut.",
  feeCut: "Take a fee cut for it — you give up real money; the film is yours.",
  without: "Shoot without it — keep the fee; the studio holds the scissors.",
  overage: "Either way, running long takes it back.",
  hasIt: (route: string) => `You have final cut. ${route}`,
  routeLabels: {
    prestige: "Your standing carried it.",
    streak: "The last few made money. That bought it.",
    fee_cut: "You paid for it.",
  } as Record<string, string>,
  // 12 Class C — a threshold must be shown LOCKED WITH ITS BAR NAMED, never hidden.
  prestigeRoute: "Standing",
  prestigeMet: (band: string) => `Your standing reads ${band}. That carries it.`,
  prestigeShort: (band: string) => `Your standing reads ${band}. It doesn't carry it.`,
  streakRoute: "Profitable films in a row",
  streakLine: (now: number, need: number) =>
    now >= need
      ? `${now} of ${need}. That carries it.`
      : `${now} of ${need}. ${need - now} more profitable ${need - now === 1 ? "film" : "films"} would carry it.`,
  feeCutRoute: "Pay for it",
  feeCutLine: "Give up the fee. The film is yours.",
  feeCutSelfFinanced: "There's no studio fee to trade away on a project you're paying for.",
  feeCutHaveIt: "You already have it. Keep the fee.",
  took: "You give up the fee. The film is yours.",
  shootWithout: "Shoot without it",
  done: "Go to work",
} as const;

/* ---- the score (09 §7.3) ---------------------------------------------------------------------- */

export const SCORE = {
  eyebrow: "After the shoot",
  title: "Who writes the music?",
  lede: "Pick the sound first. The right composer for the wrong sound is the wrong composer.",
  genreHeading: "The sound",
  composerHeading: "The composer",
  pickGenreFirst: "Pick a sound and the fits resolve.",
  tier: (t: string) => `${t.replace(/_/g, " ")} scene`,
  salary: (m: string) => `Asking ${m}.`,
  unaffordable: "More than you have.",
  fit: (read: string) => read,
  hire: "Hire them",
  hired: (name: string, genre: string) => `${name} is writing your ${genre} score.`,
  effect: (critic: string, audience: string) =>
    `Critics: it ${critic}. Audiences: it ${audience}.`,
  slotsLine: (n: number) => (n === 1 ? "One licensed track available." : `${n} licensed tracks available.`),
  toNeedleDrops: "Licensed music",
  done: "That's the score",
} as const;

export const NEEDLE_DROPS = {
  eyebrow: "Licensed music",
  title: "Needle drops.",
  lede: "A song everyone already knows, in the trailer and in the film.",
  spend: "Use a slot",
  used: (used: number, total: number) => `${used} of ${total} used.`,
  none: "No slots.",
  // spec §9 — the reason is always stated plainly, never a vanished option (12 Class C).
  pickGenreFirst: "Pick a score genre first.",
  done: "Back",
} as const;

/* ---- the edit (09 §7.2) ----------------------------------------------------------------------- */

export const EDIT = {
  eyebrow: "The edit",
  none: "No film has come back from the cutting room yet.",
  reshotNote: "It went back for reshoots after a bad screening.",
  continue: "Continue",
} as const;

/* ---- release, awards, after ------------------------------------------------------------------- */

export const HIRE_OFFER = {
  eyebrow: "They called you",
  title: "A studio wants you for something.",
  // 09 §9 — the moment the career flips from asking to being asked. And the two flags are
  // independent: guaranteed greenlight is NOT final cut.
  lede: "No development, no pitch, no roll. It's greenlit the day you say yes.",
  terms: (studio: string, genre: string, budget: string) => `${studio}. A ${genre} picture at ${budget}.`,
  finalCutWarning:
    "They finance it, so they hold the scissors. Greenlit is not the same as yours.",
  accept: "Take it",
  decline: "Pass",
  declined: "You pass. They'll find somebody by Friday.",
  none: "Nobody's called.",
} as const;

export const EXPANSION = {
  eyebrow: "It's playing",
  title: "Go wider?",
  lede: "It over-performed where it opened. You can ask them to widen it.",
  locked: "Nothing of yours is playing small enough, or well enough, to widen.",
  ask: "Ask for the wider release",
  granted: (studio: string, gross: string, marketing: string) =>
    `${studio} widens it. ${gross} more at the box office against ${marketing} more in prints and ads.`,
  refused: "They leave it where it is.",
  continue: "Continue",
} as const;

export const AWARDS = {
  eyebrow: "The season",
  title: "Campaign for it?",
  lede: "Six categories, judged on the film you actually made.",
  // 12 Class C — the gate, named rather than hidden.
  locked: "There is no finished film of yours in play this season.",
  spendHeading: "How hard do you push?",
  run: "Run the campaign",
  continue: "Continue",
} as const;

/** 09 §5 — the ten dev actions, in the order the engine lists them, with the trade said in a few
 *  words (01 rule 8: seven words). The engine's own labels are longer than a card wants. */
export const ACTION_TRADES: Record<string, string> = {
  rewrite: "Better script. One quarter gone.",
  attach_star: "Somebody real, and their price.",
  cut_budget: "Easier yes, smaller film.",
  new_financier: "Start the studio relationship over.",
  take_to_market: "The ask itself. Yes, no, or conditions.",
  self_finance: "Buy it out. Your money, your film.",
  drawer: "Freeze it. No decay, no cost.",
  call_in_favour: "Momentum now, a relationship spent.",
  option_adaptation: "Built-in audience, real rights money.",
  reassure_talent: "Nothing gained. Nobody leaves.",
};
