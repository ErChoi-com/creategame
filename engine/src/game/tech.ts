/**
 * Studio tech investment, application (callback/docs/design/iteration-log.md, 2026-12-10,
 * user direction): decay, yearly NPC reinvestment, and the shared spend function the
 * player InvestTech action uses — one path for both sides, so an NPC studio and a
 * player-owned one buy the same tech at the same price. The pure numbers live in
 * studio/tech.ts; the release wiring reads studioTechForRelease from production.ts.
 */
import { clamp } from '../core/util.ts';
import { isOpen, ownerOf } from '../studio/companies.ts';
import { umbrellaBlend } from '../studio/tendencies.ts';
import { TECH_DECAY, TECH_INVEST_CAP_SCALE, TECH_INVEST_SHARE, techFullCost } from '../studio/tech.ts';
import { insolvencyDeMinimis, studioShortfall } from './insolvency.ts';
import { addCash } from './cash.ts';
import { Company } from './company.ts';
import type { WorldDraft } from './draft.ts';
import { yearOf } from './world.ts';

/** The four tech tracks, in the studios table. */
export const TECH_TRACKS = ['techDist', 'techProd', 'techMkt', 'techMerch'] as const;
export type TechTrack = (typeof TECH_TRACKS)[number];

/**
 * The four tech levels a release from `studio` runs on: the studio's own levels,
 * blended with its media group's the way marketing push and distribution leverage
 * already are (studio/tendencies.ts umbrellaBlend) — a group-owned film releases on
 * the group's terms as well as its own. A studio with no group, or a group itself,
 * reads its own levels. 0 when the studio has no row.
 */
export function studioTechForRelease(
  d: WorldDraft,
  studio: number,
): { dist: number; prod: number; mkt: number; merch: number } {
  const s = d.studios;
  if (studio < 0 || studio >= s.count) return { dist: 0, prod: 0, mkt: 0, merch: 0 };
  const out = { dist: s.get('techDist', studio), prod: s.get('techProd', studio), mkt: s.get('techMkt', studio), merch: s.get('techMerch', studio) };
  const parent = ownerOf(s, studio);
  if (parent >= 0 && s.get('kind', parent) === 5 && isOpen(s, parent)) {
    out.dist = umbrellaBlend(out.dist, s.get('techDist', parent));
    out.prod = umbrellaBlend(out.prod, s.get('techProd', parent));
    out.mkt = umbrellaBlend(out.mkt, s.get('techMkt', parent));
    out.merch = umbrellaBlend(out.merch, s.get('techMerch', parent));
  }
  return out;
}

/**
 * Spend $M on a studio's tech, spread evenly across the four tracks — water-filling:
 * every track that still has room gets an equal share, and when one fills up the
 * leftover redistributes to the rest, so the lowest tracks catch up first and no
 * money is spent past the 1.0 cap. Returns the $M actually spent (0 when the studio
 * is maxed out or the kind has no starting cash to price against). Cash itself is
 * the caller's job: the yearly step and the player action deduct exactly what this
 * returns.
 */
export function investTech(d: WorldDraft, studio: number, amount: number): number {
  const s = d.studios;
  const scale = techFullCost(Company.forRow(d, studio).startCash);
  if (scale <= 0 || amount <= 0) return 0;
  let left = amount;
  let needy = [...TECH_TRACKS];
  while (left > 0 && needy.length > 0) {
    const share = left / needy.length;
    const stillNeedy: TechTrack[] = [];
    for (const track of needy) {
      const need = Math.max(0, (1 - s.get(track, studio)) * scale);
      const spend = Math.min(share, need);
      if (spend > 0) s.set(track, studio, clamp(s.get(track, studio) + spend / scale, 0, 1));
      left -= spend;
      if (s.get(track, studio) < 1) stillNeedy.push(track);
    }
    needy = stillNeedy;
  }
  return amount - left;
}

/**
 * Parent-to-subsidiary tech allocation (user 2026-12-10): a group that hoards cash
 * while its subsidiaries sit at tech 0.02 is not investing — after a studio buys its
 * own tech, it spends a share of its remaining excess cash on its open direct
 * subsidiaries, weighted by factors the engine already tracks (no new state):
 *   weight = (1 − mean tech) × performance,  performance = clamp(usualRoi, 0.5, 1.5)
 * — how far behind the subsidiary is, times how well it performs, so a winner that
 * is behind gets the most and a struggling subsidiary still gets something, never
 * nothing. Scale needs no extra factor: kind startCash already sets the cost
 * (0.5 × startCash per track to full) and the yearly cap (25% of startCash). A
 * subsidiary is skipped when it is deeply insolvent — its studioShortfall above the
 * same de minimis the insolvency trigger uses — because tech money cannot pay off
 * where the company is about to close. The spend comes from the parent's cash
 * before the payout, so it competes with dividends exactly like own investment.
 * Any studio with subsidiaries allocates, not just media groups — a broke non-group
 * parent has no excess anyway — but groups are the case that matters: they hold
 * the cash. Returns the $M actually spent.
 */
export function allocateTechToSubsidiaries(d: WorldDraft, studio: number, reserve: number, seed: number): number {
  const s = d.studios;
  const subs: number[] = [];
  for (let i = 0; i < s.count; i++) {
    if (i !== studio && isOpen(s, i) && ownerOf(s, i) === studio) subs.push(i);
  }
  if (subs.length === 0) return 0;
  const meanTech = (sub: number): number => TECH_TRACKS.reduce((a, t) => a + s.get(t, sub), 0) / TECH_TRACKS.length;
  const perf = (sub: number): number => clamp(s.get('usualRoi', sub), 0.5, 1.5);
  const scaleOf = (sub: number): number => techFullCost(Company.forRow(d, sub).startCash);
  const needOf = (sub: number): number => TECH_TRACKS.reduce((a, t) => a + Math.max(0, (1 - s.get(t, sub)) * scaleOf(sub)), 0);
  const capLeftOf = (sub: number, given: Map<number, number>): number => TECH_INVEST_CAP_SCALE * Company.forRow(d, sub).startCash - (given.get(sub) ?? 0);
  // A subsidiary whose shortfall is more than dust is about to close, not to benefit
  // from new tech: the insolvency de minimis draws the line.
  const eligible = subs.filter((sub) => studioShortfall(d, sub, seed, yearOf(d.field('q'))).short <= insolvencyDeMinimis(Company.forRow(d, sub).startCash));
  if (eligible.length === 0) return 0;
  let budget = TECH_INVEST_SHARE * Math.max(0, s.get('cash', studio) - reserve);
  const given = new Map<number, number>();
  let spent = 0;
  // Proportional rounds: each round splits what is left by weight among the
  // subsidiaries that still have room under their need and yearly cap, so a capped
  // or finished subsidiary stops taking and the rest absorb the leftover.
  for (let round = 0; round < 8 && budget > 0.01; round++) {
    const needy = eligible.filter((sub) => needOf(sub) > 0 && capLeftOf(sub, given) > 0);
    if (needy.length === 0) break;
    const weights = needy.map((sub) => (1 - meanTech(sub)) * perf(sub));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) break;
    const roundBudget = budget;
    let roundSpent = 0;
    for (let k = 0; k < needy.length; k++) {
      const sub = needy[k]!;
      const give = Math.min(roundBudget * (weights[k]! / total), needOf(sub), capLeftOf(sub, given));
      if (give <= 0) continue;
      const subSpent = investTech(d, sub, give);
      if (subSpent > 0) {
        addCash(d, 'studio', studio, -subSpent);
        spent += subSpent;
        budget -= subSpent;
        roundSpent += subSpent;
        given.set(sub, (given.get(sub) ?? 0) + subSpent);
      }
    }
    if (roundSpent <= 0) break;
  }
  return spent;
}

/**
 * One year's tech step for a studio (yearly.ts, after debt service, before the
 * payout): every track decays, then the studio reinvests a share of its excess cash
 * above `reserve`, the operating cushion it keeps (yearly.ts: the same quarter-reserve debt service keeps) — capped at a share of its kind starting cash a year, and
 * at what it still needs to reach full tech on all four tracks. A rich studio stays
 * sharp; a studio with no excess cash falls behind a little more every year. Then
 * the studio allocates to its subsidiaries (allocateTechToSubsidiaries, user
 * 2026-12-10): own tracks first, subsidiaries from what remains, so neither side
 * starves the other when the parent is cash-rich, and a cash-poor parent spends
 * little on either. Returns the $M actually spent, deducted from the studio's cash here.
 */
export function techYearStep(d: WorldDraft, studio: number, reserve: number, seed: number): number {
  const s = d.studios;
  for (const track of TECH_TRACKS) s.set(track, studio, s.get(track, studio) * TECH_DECAY);
  const startCash = Company.forRow(d, studio).startCash;
  const scale = techFullCost(startCash);
  const excess = Math.max(0, s.get('cash', studio) - reserve);
  const need = TECH_TRACKS.reduce((a, t) => a + Math.max(0, (1 - s.get(t, studio)) * scale), 0);
  const invest = Math.min(TECH_INVEST_SHARE * excess, TECH_INVEST_CAP_SCALE * startCash, need);
  let spent = 0;
  if (invest > 0) {
    spent = investTech(d, studio, invest);
    if (spent > 0) addCash(d, 'studio', studio, -spent);
  }
  // Parent allocation runs after own investment, from the cash that remains: the
  // group's own tracks are maintained first, its subsidiaries are lifted second.
  return spent + allocateTechToSubsidiaries(d, studio, reserve, seed);
}

/** What the player InvestTech action spends from a studio's cash: half its kind starting cash. */
export function playerTechInvestPrice(startCash: number): number {
  return 0.5 * Math.max(0, startCash);
}
