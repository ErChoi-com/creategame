// The copy tables that are KEYED BY AN ENGINE VOCABULARY, checked against the real keys.
//
// This file exists because of two bugs that both survived reading the code:
//
//   · 06 §The Cut mapped its two rating stances by LIST POSITION. `rating_cut_options()` returns
//     [cut, release_as_shot], so the card titled "Make the case. Keep it as shot." was calling
//     choose_rating_stance("cut"). The player made the case to keep their film and the game took
//     the trim. Both keys were valid, so nothing raised — it just did the opposite thing.
//
//   · 07 §Strikes keyed its posture reads `hold` when world/strikes.py calls it "hold_the_line".
//     A near-miss on a key is SILENT: the lookup returns undefined and the card renders with no
//     consequence line at all, on the one choice 07 says most has to carry weight.
//
// Both are invisible to the type checker — `Record<string, string>` accepts any key, and a missing
// one is just `undefined`. So the vocabularies get asserted here instead. The lists below are the
// engine's own constants; when one changes, this fails with the name of the table that drifted
// rather than a screen quietly losing a line.
import { describe, expect, it } from "vitest";

import { STRIKE } from "./year";
import { RATING, PREP_OPTIONS, POSITION_LABELS, DIAL_LABELS, DIAL_ORDER } from "./project";
import { ACTION_TRADES, DEAL } from "./directing";
import { INTERACTIONS } from "./pull";

/** Session's own option-list methods, captured from a running engine. Update deliberately. */
const ENGINE_KEYS = {
  // world/strikes.py — HOLD, INTERIM, CROSS
  strike_choice_options: ["hold_the_line", "interim", "cross"],
  // actor/rating.py — RATING_CUT, RATING_RELEASE_AS_SHOT
  rating_cut_options: ["cut", "release_as_shot"],
  // actor/offers.py — NEGOTIATION_STANCES
  negotiation_stance_options: ["accept", "counter", "push"],
  prep_options: ["table_work", "research", "dialect", "physical_transformation", "live_it"],
  director_dev_action_options: [
    "rewrite",
    "attach_star",
    "cut_budget",
    "new_financier",
    "take_to_market",
    "self_finance",
    "drawer",
    "call_in_favour",
    "option_adaptation",
    "reassure_talent",
  ],
  // Session.interact()'s own four actions.
  interact: ["check_in", "show_up", "read_agenda", "vouch"],
  // actor/positions.py — the four dials and four positions the whole shoot is built on.
  dials: ["energy", "volume", "warmth", "speed"],
  positions: ["with", "beneath", "beyond", "against"],
};

/** Every key the engine offers must have copy, and the table must not invent keys of its own. */
function expectExactKeys(table: Record<string, unknown>, keys: string[], name: string): void {
  for (const key of keys) {
    expect(table[key], `${name} has no entry for the engine's "${key}"`).toBeDefined();
  }
  const extra = Object.keys(table).filter((k) => !keys.includes(k));
  expect(extra, `${name} defines keys the engine never sends`).toEqual([]);
}

describe("08 §6 — copy keyed by an engine vocabulary matches it exactly", () => {
  it("07 §Strikes — the three postures", () => {
    expectExactKeys(STRIKE.reads, ENGINE_KEYS.strike_choice_options, "STRIKE.reads");
  });

  it("06 §The Cut — the two rating stances", () => {
    expectExactKeys(RATING.stances, ENGINE_KEYS.rating_cut_options, "RATING.stances");
  });

  it("06 §Prep — the five preparations", () => {
    expectExactKeys(PREP_OPTIONS, ENGINE_KEYS.prep_options, "PREP_OPTIONS");
  });

  it("09 §5 — the ten dev actions", () => {
    expectExactKeys(ACTION_TRADES, ENGINE_KEYS.director_dev_action_options, "ACTION_TRADES");
  });

  it("09 §11 — the director's fee stances share the actor's vocabulary", () => {
    const keys = DEAL.stances.map((s) => s.key);
    expect(keys).toEqual(ENGINE_KEYS.negotiation_stance_options);
  });

  it("07 §The Rolodex — the four interactions", () => {
    expect(INTERACTIONS.map((a) => a.key)).toEqual(ENGINE_KEYS.interact);
  });

  it("15 — the four dials and four positions", () => {
    expectExactKeys(DIAL_LABELS, ENGINE_KEYS.dials, "DIAL_LABELS");
    expectExactKeys(POSITION_LABELS, ENGINE_KEYS.positions, "POSITION_LABELS");
    // DIAL_ORDER is what every screen iterates; it must be the same set, in a fixed order.
    expect([...DIAL_ORDER]).toEqual(ENGINE_KEYS.dials);
  });
});
