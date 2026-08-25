// web-design/02-engine-surface-ledger.md — "from typed id to a tappable name".
//
// The engine hands every person across the seam as a bare id: `n_012`. That is deliberate —
// rolodex/npc.py says so outright ("a naming/generation layer is a UI concern, not this engine's")
// and 02's ledger lists the lift on the client side. So this is that layer.
//
// It matters more than a cosmetic. 07 calls the Rolodex "a relationship game, not a contact list",
// and 10 makes `collaborators` one of the five emotionally load-bearing obituary fields. "n_012, 3
// times." is not a relationship, and a career whose closest collaborator is a slug does not read
// as a life.
//
// TWO RULES hold this to being presentation rather than invention:
//
//   1. DETERMINISTIC. The name is a pure function of the id, so the same person is the same person
//      across every screen, every read, and every reload. No RNG, no module-level cache to fall
//      out of step — a Map keyed by id would be one more thing that can disagree with itself.
//   2. THE ID STAYS THE KEY. Nothing here is ever passed back to the engine. `interact()`,
//      `blacklist()` and `request_director()` all take the id; this only decides what is printed.
//
// The pools are ordinary Anglophone screen names on purpose: the game is a Hollywood career sim,
// and a name that draws attention to itself would be a character the copy never wrote.

const FIRST = [
  "Ava", "Marcus", "Delia", "Roy", "Nadia", "Hal", "Corinne", "Desmond",
  "Junie", "Walter", "Simone", "Arthur", "Bess", "Ivan", "Lorraine", "Cyrus",
  "Maeve", "Otis", "Rosalind", "Emmett", "Thea", "Clyde", "Vera", "Nathaniel",
  "Isla", "Rufus", "Greta", "Solomon", "Pearl", "August", "Marlow", "Edith",
];

const LAST = [
  "Reyes", "Okonkwo", "Vandermeer", "Kaplan", "Ashworth", "Nakamura", "Boone", "Delgado",
  "Farrow", "Mbeki", "Cortland", "Sinclair", "Rasmussen", "Achebe", "Whitlock", "Ferraro",
  "Osei", "Lindqvist", "Marchetti", "Dubois", "Haddad", "Stavros", "Ellery", "Nakashima",
  "Brannigan", "Adeyemi", "Kowalski", "Vasquez", "Thornbury", "Rezaei", "Calloway", "Yamada",
];

/** FNV-1a, 32-bit. Any stable hash would do; this one is four lines and has no dependencies. */
function hash(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * The name to print for an engine person id.
 *
 * Falls back to whatever it was given when the id is empty or unrecognisably shaped, so a screen
 * shows *something* rather than a blank where a person should be — the same stated-fallback rule
 * the view models follow.
 */
export function personName(id: string | null | undefined): string {
  const key = (id ?? "").trim();
  if (!key) return "Someone";
  const h = hash(key);
  // Two independent slices of the hash, so first and last names don't move in lockstep.
  const first = FIRST[h % FIRST.length]!;
  const last = LAST[Math.floor(h / FIRST.length) % LAST.length]!;
  return `${first} ${last}`;
}

/**
 * The same substitution, applied to a string the ENGINE already assembled.
 *
 * `trades()` returns finished sentences with a person baked in ("NPC-n_014 is having a moment —
 * and it isn't yours"), so there is no id for a screen to pass through personName(). The engine's
 * own placeholder is exactly `NPC-{npc_id}` (rolodex/npc.py's stub, sitting under the comment that
 * calls naming a UI concern), which makes it recoverable: match the placeholder, recover the id,
 * and substitute. That is this layer doing its job on the one surface that hands it prose instead
 * of data — not a hack, but it does depend on that stub format, so it is asserted in the tests.
 */
export function nameInText(text: string): string {
  return text.replace(/NPC-(n_\d+)/g, (_match, id: string) => personName(id));
}

/** How many distinct names this layer can produce. A run tracks far fewer people than this, but
 *  the number is worth stating: it is the ceiling on "two people with the same name". */
export const NAME_SPACE = FIRST.length * LAST.length;
