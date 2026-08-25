// web-design/06-the-project.md + 15-the-shoot.md — every player-facing string the project feature
// says out loud.
//
// 08 §6 — COPY IS DATA, NOT MARKUP. Tone is a first-class concern here more than anywhere else in
// the client: 15 §3.1a calls the shoot's flavor text "the highest-value writing surface in the
// game", because the trade it has to make legible (the film gets better / nobody notices you)
// exists in the engine already and is invisible.
//
// Voice (18 §1): second person, present tense. Two beats and a turn. Concrete over abstract.
// Industry register. Never name a stat. Mechanical gate text is plain and boring on purpose.

/* ---- the four positions ---------------------------------------------------------------------
 * actor/positions.PLAYER_LABELS, verbatim. Fixed vocabulary — the client never re-words these,
 * because a position the client re-words is a position two screens can disagree about. */

export const POSITION_LABELS: Record<string, string> = {
  with: "Match it",
  beneath: "Hold back",
  beyond: "Go big",
  against: "Play against it",
};

export const POSITION_ORDER = ["with", "beneath", "beyond", "against"] as const;

/** actor/positions.DIAL_LABELS — engine key to the word the player reads. */
export const DIAL_LABELS: Record<string, string> = {
  energy: "Energy",
  volume: "Size",
  warmth: "Warmth",
  speed: "Tempo",
};

export const DIAL_ORDER = ["energy", "volume", "warmth", "speed"] as const;

/* ---- the escalation line (18 §2.5, verbatim) -------------------------------------------------
 * 16's one genuinely new visual idea: state as A SENTENCE THAT CHANGES, never a gauge that fills.
 * The ladder tells the story of the director's confidence eroding. Index 0 is following the note;
 * index 3 is overspent. */

export const ESCALATION = [
  "The director nods.",
  "He watches you a little longer than he needs to.",
  "You're pulling against the scene now.",
  "This isn't the film he's making.",
] as const;

/* ---- the scene ------------------------------------------------------------------------------- */

export const SHOOT = {
  eyebrow: "The shoot",
  workTheScene: "Work the scene",
  workTheSceneMeta: "Set the four dials yourself. Everything the plays can say, said longhand.",
  backToPlays: "Back to the plays",
  // 18 §7 — not authored upstream; written here in voice.
  noteSource: "The director",
  pivotSource: (dial: string) => `This one lives or dies on ${dial.toLowerCase()}.`,
  // The longhand editor already prints pivotSource above the rows, so the row itself only needs
  // to be marked as the one that matters — repeating the whole sentence in the heading reads as
  // a template that forgot what it had already said.
  pivotMark: "the one this turns on",
  commit: "Print it.",
  takeLink: "That wasn't it.",
  // After a printed scene. "Print it." is the COMMIT line and belongs to the scene itself; reusing
  // it to mean "go to the next setup" says the wrong thing twice.
  nextScene: "Next setup",
  lastScene: "That's the shoot",
  // §5.18 — a season is played as two real passes. The break between them is a real beat, and
  // saying so is what stops the finale reading as three more setups on the same day.
  passBreak: (label: string) =>
    label === "finale"
      ? "That's the premiere. Months later, they call you back for the finale."
      : "They move on to the next block.",
} as const;

/** 18 §2.2 — the note, as what they want plus their reason. Keyed by the position the note asks
 *  for on the scene's pivot dial. A director whose note diverges from the scene reads MORE
 *  confident, not less — that's the tell (18 §2.2, `note_beyond_wrong`). */
export const DIRECTOR_NOTE: Record<string, string> = {
  with: "She wants it exactly as written. No notes, which is its own note.",
  beneath: "He wants it small. Says the room is doing the work.",
  beyond: "He wants it big — says the scene needs to break open here.",
  against: "She wants you to fight it. Play the opposite and let the audience do the math.",
};

/** The same four notes, said the way a director says them when he is wrong and does not know it. */
export const DIRECTOR_NOTE_CONFIDENT: Record<string, string> = {
  with: "She's certain the page has it. She doesn't want to discuss it.",
  beneath: "He's very sure about this one. He wants almost nothing.",
  beyond: "He's very sure about this one. He wants it enormous.",
  against: "She's decided the scene is a lie. She wants you to play the lie.",
};

/** 18 §2.3 — the three disclosure levels. `note_only` renders NOTHING: silence is the correct UI
 *  for low Instinct, because you don't know that you don't know. */
export const INSTINCT_READ = {
  note_only: null,
  something_off: "Something about that doesn't sit right, and you can't say what.",
  // The full read names the dials the engine says diverge, so it is assembled rather than fixed.
  fullRead: (dials: string[]) =>
    dials.length === 1
      ? `He's wrong about the ${dials[0]!.toLowerCase()}. You can feel where the scene actually turns.`
      : `He's wrong about the ${dials.map((d) => d.toLowerCase()).join(" and the ")}. You can feel where the scene actually turns.`,
  // Disclosure earned, and nothing to disclose: the note and the scene agree.
  agrees: "It's the right note. You'd have found your way to it anyway.",
} as const;

/** 18 §2.4 / 15 §3.1a — the plays. Four concrete acting choices per scene, each internally a
 *  position on the scene's pivot dial. Keyed dial → position.
 *
 *  Two facts the writing has to carry, because the player will otherwise never learn them
 *  (15 §1a): holding back on Size is the best move in the table — as good for the film as
 *  matching, and six times the visibility — and going big is close to a trap. The reads say that
 *  as craft wisdom, never as a stat tip. */
export interface PlayCopy {
  label: string;
  read: string;
}

export const PLAYS: Record<string, Record<string, PlayCopy>> = {
  energy: {
    with: { label: "Run it at the temperature they set.", read: "Nobody will notice it was you. The film won't suffer for that." },
    beneath: { label: "Bank it. Let the scene come to you.", read: "You take the room by refusing to fill it." },
    beyond: { label: "Push it past where it's comfortable.", read: "Sometimes lightning. Mostly a scene somebody has to cut around." },
    against: { label: "Play the opposite and let it sit wrong.", read: "The most visible thing you can do. The film pays for it." },
  },
  volume: {
    with: { label: "Play it the size it's written.", read: "Clean, correct, and the film is better for it." },
    beneath: { label: "Take everything out of it. Barely move.", read: "Stillness reads as certainty. They lean in to find you." },
    beyond: { label: "Fill the whole frame with it.", read: "Big is easy to shoot and hard to watch." },
    against: { label: "Do the opposite of the size they asked for.", read: "They'll talk about it. So will the editor, less kindly." },
  },
  warmth: {
    with: { label: "Give them the warmth the page has.", read: "It fits. Nobody writes anything down about it." },
    beneath: { label: "Withhold it. Make them come and get it.", read: "Cold reads as depth, right up until it doesn't." },
    beyond: { label: "Open all the way up.", read: "Generous, and one degree from sentimental." },
    against: { label: "Play the cruelty under the kindness.", read: "The scene turns into something else. Not the something else he wanted." },
  },
  speed: {
    with: { label: "Take it at the tempo they're cutting to.", read: "It'll cut fine. That is the entire compliment." },
    beneath: { label: "Slow it down until they're waiting on you.", read: "Everyone in the room watches the actor who takes their time." },
    beyond: { label: "Run it faster than anyone's ready for.", read: "Momentum, if it lands. A mess if it doesn't." },
    against: { label: "Break the rhythm on purpose.", read: "You take the scene off him. He'll know you did it." },
  },
};

/* ---- who you play it toward (§A.4 E6) ----------------------------------------------------------
 * The shoot's SECOND axis, and the one that connects it to the Rolodex. The four dials are how you
 * play the scene; this is who you play it at. Generosity costs you the moment, makes the FILM
 * better, and puts a scene partner in your debt. Upstaging takes the moment, costs the film, and
 * costs you them.
 *
 * Asked per scene, because that is where the decision lives — the same actor is generous in one
 * scene and takes the next one outright, and a stance chosen once for a whole film is not a
 * decision, it is a setting. */

export const ORIENTATION = {
  heading: "And who are you playing it toward?",
  nobody: "Nobody in particular",
  nobodyRead: "You play the scene, not the room.",
  // Keyed by Session.orientation_options()'s own keys.
  reads: {
    neutral: "You play the scene, not the room.",
    generous: "You give them the moment. The film is better for it, and they owe you one.",
    upstage: "You take the moment. It is yours, the film is worse, and they were there.",
  } as Record<string, string>,
  partner: (name: string, band: string) => `${name} — ${band}.`,
  none: "Nobody you know is in this one.",
  // Naming who is not decoration: generosity's favour is credited to a named co-star, so a stance
  // with nobody attached buys nothing at all.
  whoHeading: "Toward who?",
  whoNobody: "The room in general",
} as const;

/** The read shown when a play is exactly what was asked for — free, whatever was asked (15 §3.3). */
export const PLAY_AS_ASKED_READ = "It's what he asked for. It'll cut fine.";

/* ---- takes (18 §2.6, verbatim where authored) ------------------------------------------------- */

export const TAKE = {
  eyebrow: "Another take",
  ask: "That wasn't it. Ask for another?",
  askLabel: "Ask for another.",
  declineLabel: "Let it go.",
  granted: "He gives you one more.",
  refused: '"We have it." You know he doesn\'t.',
  last: "Last one. He says it kindly, which is worse.",
  // Mechanical gate text — plain and boring on purpose (18 §1 exception).
  exhausted: (max: number) => `You've had ${max}. There isn't another one in this setup.`,
  cost: "Asking costs you something with him, whatever he says.",
} as const;

/* ---- scene outcomes (18 §2.7, verbatim) ------------------------------------------------------- */

export const SCENE_OUTCOME: Record<string, string> = {
  matched_right: "It plays. Clean, correct, and no one will remember it was you.",
  matched_wrong:
    "You did what he asked. Watching it back, you can see the scene wanting something else.",
  diverged_right: "He doesn't say anything. He also doesn't move on.",
  diverged_wrong: "It doesn't fit. It'll be in the film anyway.",
  transcendent:
    "Something happens in the third take that nobody planned. The room stays quiet after he calls it.",
  // 18 §7 — not authored upstream; written here in voice. The honest line for a scene played by an
  // actor with no read on it: nothing in the room tells you which of the four you just got.
  unread: "They move on to the next setup. Nobody tells you anything.",
};

/* ---- prep (06 §Prep — 18 §7 flags the descriptions as NOT WRITTEN) ---------------------------- */
// 18 §7 — not authored upstream; written here in voice. Each line states the trade and the ONE
// durable consequence the engine actually applies (career.py's craft_delta / resilience_delta), in
// the register 06 asks for: "you'll be better at this for the rest of your life."

/* ---- stepping out (07 / the sandbox rule) ------------------------------------------------------
 * Accepting a role used to enter a corridor: twelve screens with no exit, so a film was a MODE you
 * entered rather than a thing you were doing. Every screen up to and including the cut can now be
 * left, and the hub brings you back — a film keeps its place while you go and be a person. */

export const LEAVE = {
  label: "Leave it for now",
  // 01's Connection rule — say what leaving does, because a player who fears losing a half-shot
  // film will never use the door.
  read: "Nothing is lost. It's waiting where you left it.",
} as const;

export const PREP = {
  eyebrow: "Before the shoot",
  title: "How do you get ready?",
  lede: "Weeks you'll never get back, spent one way or another.",
} as const;

export interface PrepCopy {
  label: string;
  description: string;
  /** The permanent consequence, stated as a life change rather than a number. */
  durable: string;
}

export const PREP_OPTIONS: Record<string, PrepCopy> = {
  table_work: {
    label: "Table work",
    description: "Two weeks in a room with the script and the other actors. Unglamorous.",
    durable: "You'll be better at this for the rest of your life. A little. Permanently.",
  },
  research: {
    label: "Research",
    description: "Three weeks finding out what the person you're playing actually did all day.",
    durable: "Nothing permanent. The part is simply less of a guess.",
  },
  dialect: {
    label: "Dialect",
    description: "A month with a coach until the vowels stop being a decision.",
    durable: "Nothing permanent. It will be the thing everyone mentions.",
  },
  physical_transformation: {
    label: "Physical transformation",
    description: "Two months of it. Your body becomes a production department.",
    durable: "Something in you doesn't come all the way back. It never does.",
  },
  live_it: {
    label: "Live it",
    description: "You don't go home. For eight weeks there is no version of you that isn't him.",
    durable: "This is the one that takes years off you, and everybody knows it, and they do it anyway.",
  },
};

/* ---- script notes (§5.15) --------------------------------------------------------------------- */

export const SCRIPT_NOTES = {
  // The eyebrow is a claim about the deal you actually signed, so it cannot be a constant: the
  // screen renders the same four options either way (12 Class C — locked is not hidden), and an
  // eyebrow reading "You have script approval" over four options that say you'd need it is the
  // screen contradicting itself in the player's own deal terms.
  eyebrow: "You have script approval",
  eyebrowWithout: "Notes you can't give",
  title: "What do you push for?",
  lede: "They have to listen. That is different from agreeing.",
  ledeWithout: "You didn't get approval on this one. This is what it would have bought.",
  lockedReason: "You'd need script approval in the deal for this.",
  skip: "Nothing to say",
} as const;

/* ---- requesting a director -------------------------------------------------------------------- */

export const DIRECTOR = {
  eyebrow: "The chair",
  title: "Who's directing?",
  lede: "You can spend what somebody owes you and put your own person behind the camera.",
  skip: "Take whoever they've got.",
  cost: (n: number) => `Costs ${n} favours.`,
  notEnough: (have: number, need: number) =>
    `They owe you ${have}. This costs ${need}.`,
  noneTracked: "You don't know a director well enough to ask for one yet.",
  // 15 §4.3 — what requesting a director actually buys, said as character rather than as stats.
  trustLine: (band: string, together: number) =>
    together > 0 ? `${together} together. ${band}.` : `No films together yet. ${band}.`,
} as const;

/* ---- marketing --------------------------------------------------------------------------------- */

export const MARKETING = {
  eyebrow: "The campaign",
  title: "Ask them to spend on it?",
  lede: "A bigger campaign is a phone call you can make. Whether they make it is theirs.",
  ask: "Ask for the push.",
  skip: "Leave it alone.",
  read: "They honor it if you're big enough to be worth honoring. You'll find out at release.",
} as const;

/* ---- the rating (06 §The Cut / 14 B.2) -------------------------------------------------------- */
// The reframe: the rating was fixed the moment you accepted, off the palette, and nothing in prep
// or the shoot moved it. The client SAYS SO, because players reasonably assume otherwise. What you
// get is a case to make, not a choice to take.

export const RATING = {
  eyebrow: "The cut",
  title: "They want it trimmed.",
  fixedLine:
    "The rating was decided the day you signed, off the film this was always going to be. Nothing you did on set moved it.",
  band: (band: string) => `As shot, it lands at ${band}.`,
  prompt: "Push to keep it as shot?",
  // Keyed by actor/rating.py's own RATING_CUT / RATING_RELEASE_AS_SHOT, NOT by the order
  // rating_cut_options() happens to return them in. Reading these off the list position had the
  // two cards showing each other's engine label, so the card that said "keep it as shot" sent the
  // cut — the player getting the opposite of what they picked, silently.
  stances: {
    release_as_shot: {
      label: "Make the case. Keep it as shot.",
      read: "You spend what standing you have. Mostly, an actor doesn't win this one.",
    },
    cut: {
      label: "Let it go.",
      read: "You agree, and you spend nothing, and it's a slightly softer film.",
    },
  } as Record<string, { label: string; read: string }>,
  noPressure: "Nobody's asking for a trim. It goes out the way you shot it.",
} as const;

/* ---- release ------------------------------------------------------------------------------------ */

export const RELEASE = {
  eyebrow: "Release",
  title: "What do you ask them for?",
  // 06 — the request-vs-outcome distinction is the whole screen.
  lede: "You ask. They decide. Which of those two happens is mostly about what you're worth to them.",
} as const;

export const STREAMING_BIDS = {
  eyebrow: "Streaming",
  title: "Who buys it?",
  lede: "A flat number, paid whatever happens after. Nobody will ever tell you how many people watched.",
  selfDistribute: "Their own service. You get the budget back and not one dollar more.",
  payout: (m: string) => `${m} flat.`,
} as const;

export const FESTIVAL_BIDS = {
  eyebrow: "Festival",
  title: "Who's in the room?",
  lede: "These are the buyers who show up for a film this size. None of them have seen it yet.",
  // Mechanical gate text, plain on purpose — the engine resolves the actual sale itself.
  gate: "Who actually buys it gets decided on the night, against the film you made. This is the pool, not the deal.",
  payout: (m: string) => `Around ${m}, if they bite.`,
  selfRelease: "They put it out themselves.",
} as const;

/* ---- aftermath ----------------------------------------------------------------------------------- */

export const AFTERMATH_FILM = {
  eyebrow: "It's out",
  title: "The world has seen it.",
  overruled: (asked: string, got: string) => `You asked for ${asked}. They went with ${got}.`,
  asAsked: (got: string) => `${got}, the way you asked for it.`,
  pushHonored: "They spent on the campaign after you asked. That happens when you're worth it.",
  pushIgnored: "You asked for a bigger campaign. Nobody upstairs picked up.",
  ratingForced: "They took the trim. You made the case and lost it.",
  ratingHeld: "It went out as shot. They stopped asking.",
  festivalPending: (year: number) =>
    `It sold. It doesn't come out until you're ${year}, and none of the above has happened yet.`,
  noteChoice: (n: number) =>
    n === 0
      ? "You gave him exactly what he asked for, every scene."
      : `You pulled against the note ${n === 1 ? "once" : `${n} times`}.`,
  curve: "Week by week:",
  continueLabel: "Next.",
} as const;

export const AFTERMATH_SERIES = {
  eyebrow: "The season aired",
  title: "All of it, one week at a time.",
  // 15 §8 / §5.18 — stated plainly so the player understands why two episodes decide a season.
  echoLine:
    "You played the premiere and the finale. Everything between is a discounted echo of those two, which is exactly how a season actually gets judged.",
  license: (m: string) => `${m} licensed for the season.`,
  retention: (final: string, avg: string) =>
    `${final} of the premiere audience was still there at the end. ${avg} on average across the run.`,
  renewedYes: "It's coming back. Same part, same number, already locked.",
  renewedNo: "That's it. Nobody calls to tell you; you read it in the trades.",
  notRenewable: "It was always one season. It did what it was for.",
  chance: (pct: string) => `They put your odds at ${pct}.`,
  continueLabel: "Next.",
} as const;

/* ---- the landmark (A.7 / B.4) ------------------------------------------------------------------- */
// A rare, NAMED outcome — a sentence, not a stat. 18 §7 — not authored upstream; written here in
// voice. The counterweight to transcendence: one is the film becoming great, the other is you.

export const LANDMARK = {
  eyebrow: "",
  line: "It shouldn't have worked. Somebody will still be showing it to a class in forty years.",
  second: "You were in it. That's the whole sentence, and it's enough.",
  continueLabel: "Next.",
} as const;

/* ---- awards --------------------------------------------------------------------------------------- */

export const AWARDS = {
  offer: {
    eyebrow: "Awards",
    title: "There's a campaign in this.",
    lede: "Somebody thinks you're in it. Running at it costs real money and there are four other people.",
    campaign: "Run at it.",
    skip: "Sit this one out.",
    eligible: (n: number) => (n === 1 ? "One lane you can honestly campaign in." : `${n} lanes you can honestly campaign in.`),
    none: "Nothing to campaign this year. It happens to almost everyone, almost always.",
  },
  campaign: {
    eyebrow: "The campaign",
    title: "Which lane, and how hard?",
    lede: "The lane matters more than the money. Some rooms were never going to give it to a film like this.",
    fraudLabel: "Campaign it as supporting.",
    // Both halves stated before choosing (06 §Awards).
    fraudRead:
      "You played the lead. Running it in the smaller room is a real advantage and a real chance of getting caught, and getting caught is the kind of thing people repeat.",
    fraudUnavailable: "Only worth it when you carried the film and want the smaller room.",
    run: "Run it.",
  },
  result: {
    eyebrow: "The night",
    won: "They call your name.",
    nominated: "Nominated. You clap for someone else and mean about half of it.",
    lost: "Nothing. You sit through all of it anyway.",
    continueLabel: "Next.",
  },
} as const;

/** The categories, said as rooms rather than as keys. 06 asks for the ceiling shown AS A READ so
 *  category choice is a decision rather than a guess. */
export const AWARD_CATEGORY: Record<string, { name: string; read: string }> = {
  lead_drama: {
    name: "Lead — drama",
    read: "The big room. It goes to a serious film with a serious part, and everyone knows it.",
  },
  lead_comedy: {
    name: "Lead — comedy or musical",
    read: "A softer field, and the trophy is worth slightly less to everyone including you.",
  },
  supporting: {
    name: "Supporting",
    read: "Winnable on one scene. Whole careers have turned on eleven minutes.",
  },
  ensemble: {
    name: "Ensemble",
    read: "They're judging the cast, not you. A great film carries you into this one.",
  },
  breakthrough: {
    name: "Breakthrough",
    read: "The genuinely easier lane, and you only get to be new once.",
  },
  director: { name: "Director", read: "Not your room." },
};

/** 18 §7 — not authored upstream; written here in voice. awards.narrative_bonus fires off real
 *  career history; naming it when it lands is the whole point (06 §Awards). */
export const NARRATIVE_BONUS_LINE = "The story writes itself, and the story is helping.";

/** The win bonus moves exactly one Standing meter. Say which — as a consequence, never as a stat
 *  (18 §1: never name a stat). */
export const WIN_BONUS_LINE: Record<string, string> = {
  prestige: "The people who decide what's serious have decided you are.",
  affection: "The town likes you. That is not the same as respecting you and it spends better.",
  heat: "Everybody wants the meeting now. It will not last.",
  notoriety: "People who don't watch your films know your name now.",
};

export const FRAUD_CAUGHT_LINE =
  "Somebody ran the numbers and said it out loud. It followed you into the next three rooms.";

/* ---- franchise ------------------------------------------------------------------------------------ */

export const FRANCHISE = {
  eyebrow: "The franchise",
  title: "You're in one of these now.",
  installment: (n: number) => `Number ${n}.`,
  lead: "You're still the one they build it around.",
  notLead: "It goes on without you in the middle of it.",
  exit: (type: string, year: number) =>
    type === "recast"
      ? `They recast you at ${year}. The films kept coming out.`
      : `They wrote you out at ${year}. Cleanly, which is its own insult.`,
  none: "Nothing running that has your name attached to a number.",
  continueLabel: "Next.",
} as const;
