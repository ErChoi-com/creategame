// web-design/08-frontend-architecture.md §5.3 — BANDS LIVE IN ONE PLACE.
//
// The engine returns bands as strings (trust_band, critic_band, roi_band, fatigue_band,
// legibility_band, momentum_band, …). This module owns every band → label/tone mapping, so adding
// a band is a one-line change and no two screens can disagree about what "wary of you" looks like.
//
// Tone is direction, never judgment (16): --good and --bad are desaturated on purpose because the
// game does not tell you how to feel about an outcome. A flop rendered in alarm red is the game
// editorializing, and 10 forbids that in colour as much as in prose.

export type Tone = "neutral" | "good" | "bad" | "warm";

/** Bands the engine emits that carry a clear direction. Anything not listed is neutral — which is
 *  the correct default, not an omission: most bands are descriptions, not verdicts. */
const TONES: Record<string, Tone> = {
  // trust (simulation/_relationships.trust_band)
  "they trust you": "good",
  "good standing": "good",
  neutral: "neutral",
  "wary of you": "bad",
  burned: "bad",
  "burned before, and they remember": "bad",

  // application fatigue (leverage/catalogue.fatigue_band)
  fresh: "good",
  "getting known": "neutral",
  "flooding the market": "bad",
  overexposed: "bad",

  // directing momentum (simulation/_director.momentum_band)
  dead: "bad",
  fading: "bad",
  building: "neutral",
  "real heat": "good",
  "can't-miss": "good",

  // the audition read (Session.audition_read)
  "exactly your lane": "good",
  "against your type": "warm",
  "nobody thinks of you for this": "bad",
  "carrying it": "good",
  "part of it": "neutral",
  "not the argument": "bad",
  "an ordinary read": "good",
  "a real room": "neutral",
  "a competitive part": "warm",
  "half the town wants this": "bad",

  // reception, as the filmography reads it back years later (simulation/bands.ROI_BANDS,
  // CRITIC_BANDS, AUDIENCE_BANDS, PERFORMANCE_BANDS). Direction only — 10 forbids the obituary
  // from tinting a career, so the obituary renders these as prose and never as a chip.
  "a loss": "bad",
  "close to even": "neutral",
  profitable: "good",
  "a hit": "good",
  "a runaway hit": "good",
  savaged: "bad",
  cold: "bad",
  mixed: "neutral",
  warm: "good",
  raves: "good",
  "nobody came": "bad",
  soft: "bad",
  steady: "neutral",
  "a real draw": "good",
  "a phenomenon": "good",
  "a rough one": "bad",
  uneven: "bad",
  solid: "neutral",
  strong: "good",
  extraordinary: "good",

  // negotiation leverage (Session.negotiation_context)
  "you are a name they want": "good",
  "you are one of several options": "neutral",
  "you need this more than they do": "bad",
};

/** 09 §4 — the director's momentum bands, strongest first. Ordering a band is band knowledge, so
 *  it lives here with the tone map rather than in the one feature that happens to sort by it. */
export const MOMENTUM_ORDER = ["can't-miss", "real heat", "building", "fading", "dead"];

/** Rank within MOMENTUM_ORDER. An unrecognised band sorts last rather than colliding with the
 *  strongest band at 0. */
export function momentumRank(band: string | null | undefined): number {
  const i = MOMENTUM_ORDER.indexOf((band ?? "").toLowerCase().trim());
  return i < 0 ? MOMENTUM_ORDER.length : i;
}

export function toneFor(band: string | null | undefined): Tone {
  if (!band) return "neutral";
  return TONES[band.toLowerCase().trim()] ?? "neutral";
}

/** Bands arrive from the engine already written as prose ("wary of you", "flooding the market") —
 *  which is the point of banding, so this is presentational tidying only, never a re-wording. A
 *  band the client re-words is a band two screens can disagree about. */
export function labelFor(band: string | null | undefined): string {
  if (!band) return "—";
  return band.trim();
}

/** 16 — never colour alone. Every tone carries a word or a sign with it, so the meaning survives
 *  for a reader who cannot distinguish the two. */
export function signFor(tone: Tone): string {
  switch (tone) {
    case "good":
      return "▲";
    case "bad":
      return "▼";
    default:
      return "";
  }
}

/** A signed number rendered with its direction stated, not merely coloured. */
export function delta(value: number, unit = ""): { text: string; tone: Tone } {
  if (Math.abs(value) < 0.005) return { text: `no change`, tone: "neutral" };
  const tone: Tone = value > 0 ? "good" : "bad";
  const sign = value > 0 ? "+" : "−";
  return { text: `${sign}${Math.abs(value).toFixed(2)}${unit}`, tone };
}

/** $M, written the way the game talks about money rather than as a raw float. */
export function money(millions: number | null | undefined): string {
  if (millions === null || millions === undefined || !Number.isFinite(millions)) return "—";
  if (Math.abs(millions) >= 1000) return `$${(millions / 1000).toFixed(1)}B`;
  if (Math.abs(millions) >= 1) return `$${millions.toFixed(1)}M`;
  return `$${Math.round(millions * 1000)}K`;
}
