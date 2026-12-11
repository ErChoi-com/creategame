/**
 * Studio tech investment (callback/docs/design/iteration-log.md, 2026-12-10, user direction):
 * a studio's distribution, production, marketing and merchandising tech. Invest or fall
 * behind: every track decays each year the world moves on, and a studio that reinvests
 * stays sharp while one with no spare cash falls behind. Pure functions only — the
 * application (decay, yearly investment, the player action) lives in game/tech.ts, and
 * the release wiring reads these through production.ts. No world imports: this stays
 * in the studio layer.
 */
import { clamp } from '../core/util.ts';

/** Tech level a new studio opens at: the world's current state of the art is middling; the frontier is 1.0. */
export const TECH_START = 0.5;
/** Each year without investment, every track is multiplied by this: the world moves on. */
export const TECH_DECAY = 0.96;
/** What it costs, in $M, to raise one track by 1.0 (0 to full): half the kind's starting cash. */
export const TECH_FULL_COST_SCALE = 0.5;
/** Share of a studio's excess cash above its payout reserve it reinvests in tech each year. */
export const TECH_INVEST_SHARE = 0.15;
/** No studio invests more than this share of its kind starting cash in tech in one year. */
export const TECH_INVEST_CAP_SCALE = 0.25;
/** Extra rights share a fully teched-up studio takes home on a tentpole (scaled down for smaller budgets). */
export const TECH_RIGHTS_MAX = 0.10;

/**
 * Effective spend factor at tech level t for a film of this budget ($M) — the
 * sharpened pyramid curve (2026-12-10, user direction): low investment is a
 * decent baseline that is nearly full value for a cheap film but far below it
 * for a tentpole, and the top is hard — the dropoff is sharper than the first
 * pyramid and the returns flatten late, so tech 0.8 still sits meaningfully
 * below 1.0. One simple multiplier: factor = 1 − shortfall(budget) × (1 − t²).
 * The shortfall is 0.05 at $5M, 0.31 at $50M and 0.45 at $180M, log-interpolated
 * in budget and clamped to [0.05, 0.45]; t² is the diminishing return — tech 0.5
 * is only 25% of the way there, tech 0.8 only 64%, so reaching the top costs
 * real investment and holding it matters. A cheap film at zero tech still
 * performs at 0.95, so the flat-floor poverty trap for low-budget films stays
 * fixed; the sharpness belongs on the budget scaling and the top end.
 *
 *                   $5M     $50M    $180M
 *   tech 0.0       0.95    0.693   0.55
 *   tech 0.5       0.963   0.77    0.663
 *   tech 0.8       0.982   0.889   0.838
 *   tech 1.0       1.0     1.0     1.0
 *
 * A $180M film at zero tech now performs like $99M (180 × 0.55), sharper than
 * the first pyramid's $120M — while a $5M film at zero tech still performs at
 * 0.95, so a poor studio making cheap films is not pushed underwater.
 */
export function techFactor(tech: number, budget: number): number {
  const t = clamp(tech, 0, 1);
  const shortfall = clamp(
    0.05 + 0.40 * (Math.log10(Math.max(budget, 0.5) / 5) / Math.log10(36)),
    0.05,
    0.45,
  );
  return 1 - shortfall * (1 - t * t);
}

/**
 * Extra rights share from distribution tech, scaled by budget level: tentpoles gain
 * the full TECH_RIGHTS_MAX at tech 1.0, a $10M film gains half that, a micro-budget
 * film about two-fifths. Distribution is a bigger lever the bigger the release.
 */
export function techRightsBonus(tech: number, budget: number): number {
  const scale = clamp(0.5 + 0.4 * Math.log10(Math.max(budget, 0.5) / 10), 0.4, 1.0);
  return TECH_RIGHTS_MAX * clamp(tech, 0, 1) * scale;
}

/**
 * Merch multiplier from merchandising tech: 1.0 at zero investment (no bonus, no
 * penalty — merchandising only adds), 1.6 at full, the same uplift animation gets.
 */
export function techMerchMult(tech: number): number {
  return 1 + 0.6 * clamp(tech, 0, 1);
}

/** $M to raise one track by 1.0 for a studio whose kind starts with this much cash. */
export function techFullCost(startCash: number): number {
  return TECH_FULL_COST_SCALE * Math.max(0, startCash);
}
