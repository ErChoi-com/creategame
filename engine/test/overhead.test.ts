/**
 * Overhead (studio/books.ts): a jittered rate on what the studio spent making films LAST
 * year, with a floor. Formula, exactly:
 *   rate(seed, kind, studio, year) = clamp(kindBase + U(-0.04, +0.04), kindRange.lo, kindRange.hi)
 *     kindBase is the kind's overhead rate drawn per world (kindBooks: indie 4–8%, mid 6–10%,
 *     prestige 5–9%, blockbuster 8–12%, streamer 8–12%, group 0%); the jitter is ±4 points,
 *     the 3–4 point band, drawn per studio per year, clamped inside the kind's range — so an
 *     8% base lands between 4% and 12% that year, never outside the kind range.
 *   overhead = max(rate × spendLast, 0.005 × startCash)
 *     spendLast is what the studio spent making films released last year (STUDIOS spendLast,
 *     set at year end); the floor is 0.5% of the kind's starting cash, so a studio that spent
 *     nothing last year still pays a small base. A media group spends nothing, so it pays the
 *     floor only. Charged in yearly.ts, shown in the studio_year lines' overhead field.
 */
import { describe, expect, it } from 'vitest';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { DEBT_SERVICE_RESERVE_FRACTION, worldTurn } from '../src/game/yearly.ts';
import { yearOf } from '../src/game/world.ts';
import { STUDIO_KINDS } from '../src/studio/studios.ts';
import { KIND_BOOK_RANGES, kindBooks, overheadRate, studioOverhead, worldBooks } from '../src/studio/books.ts';
import { TECH_DECAY, TECH_INVEST_CAP_SCALE, TECH_INVEST_SHARE, TECH_START, techFullCost } from '../src/studio/tech.ts';

/** What an idle studio at its starting tech spends on tech upkeep (game/tech.ts techYearStep): a share of its cash
 * above the quarter-reserve cushion, within the yearly cap and what it still needs. */
function techUpkeep(seed: number, cash: number, floor: number): number {
  const reserve = DEBT_SERVICE_RESERVE_FRACTION * worldBooks(seed).reserveYears * floor;
  const need = 4 * (1 - TECH_START * TECH_DECAY) * techFullCost(floor);
  return Math.min(TECH_INVEST_SHARE * Math.max(0, cash - reserve), TECH_INVEST_CAP_SCALE * floor, need);
}

describe('the yearly overhead rate', () => {
  it('varies year to year but stays inside the kind range, never swinging wild', () => {
    let varies = false;
    for (const seed of [1, 2, 3, 7]) {
      for (let kind = 0; kind < 5; kind++) {
        const r = KIND_BOOK_RANGES[kind]!;
        const base = kindBooks(seed, kind).overhead;
        const rates = Array.from({ length: 15 }, (_, y) => overheadRate(seed, kind, 3, 2026 + y));
        for (const rate of rates) {
          expect(rate).toBeGreaterThanOrEqual(r.overhead[0]);
          expect(rate).toBeLessThanOrEqual(r.overhead[1]);
          // Within base ± the 3–4 point jitter band, even before the clamp.
          expect(Math.abs(rate - base)).toBeLessThanOrEqual(0.04 + 1e-9);
        }
        // The whole 15-year spread fits inside the kind range itself (4 points wide).
        expect(Math.max(...rates) - Math.min(...rates)).toBeLessThanOrEqual(0.04 + 1e-9);
        if (new Set(rates).size > 1) varies = true;
      }
    }
    expect(varies).toBe(true);
    // Deterministic: the same studio and year always draws the same rate.
    expect(overheadRate(7, 3, 5, 2031)).toBe(overheadRate(7, 3, 5, 2031));
  });

  it('a media group pays no rate, so it pays the floor only', () => {
    expect(overheadRate(7, 5, 0, 2026)).toBe(0);
    expect(studioOverhead(7, 5, 0, 2026, 0, 2000)).toBeCloseTo(10, 9);
    expect(studioOverhead(7, 5, 0, 2026, 500, 2000)).toBeCloseTo(10, 9);
  });

  it('a big studio pays more than a small one on the floor alone', () => {
    expect(studioOverhead(7, 3, 0, 2026, 0, 1500)).toBeGreaterThan(studioOverhead(7, 0, 0, 2026, 0, 20));
    expect(studioOverhead(7, 3, 0, 2026, 0, 1500)).toBeCloseTo(7.5, 9);
    expect(studioOverhead(7, 0, 0, 2026, 0, 20)).toBeCloseTo(0.1, 9);
  });
});

/** A world with every studio broke and library-less but one, so only that one's books move. */
function isolatedWorld(spendLast: number, target = 0): { d: WorldDraft; kind: number; floor: number; year: number } {
  const w = createWorld(3, SMALL);
  const d = new WorldDraft(w);
  for (let st = 0; st < d.studios.size; st++) {
    d.studios.set('library', st, 0);
    d.studios.set('cash', st, 0);
    d.studios.set('spendLast', st, 0);
  }
  const kind = d.studios.get('kind', target);
  const floor = STUDIO_KINDS[kind]!.startCash;
  d.studios.set('cash', target, floor);
  d.studios.set('spendLast', target, spendLast);
  return { d, kind, floor, year: yearOf(w.q) };
}

describe('overhead in the yearly books', () => {
  it('a studio pays overhead after a big-spend year, on last year’s spend', () => {
    const { d, kind, floor, year } = isolatedWorld(100);
    const expected = studioOverhead(3, kind, 0, year, 100, floor);
    expect(expected).toBeGreaterThan(0.005 * floor);
    worldTurn(d, 3);
    // Cash left is the floor less overhead and its tech upkeep (game/tech.ts), read from its own year line.
    const tech = techUpkeep(3, floor - expected, floor);
    expect(d.studios.get('cash', 0)).toBeCloseTo(floor - expected - tech, 6);
    // This year it spent nothing, so next year's base is 0: the burn does not renew itself.
    expect(d.studios.get('spendLast', 0)).toBe(0);
    const line = d.seal().log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === 0);
    expect(line?.data.overhead).toBeCloseTo(expected, 0);
  });

  it('a studio pays overhead after a zero-spend year, on its floor', () => {
    const { d, kind, floor, year } = isolatedWorld(0);
    const expected = studioOverhead(3, kind, 0, year, 0, floor);
    expect(expected).toBeCloseTo(0.005 * floor, 9);
    worldTurn(d, 3);
    const tech = techUpkeep(3, floor - expected, floor);
    expect(d.studios.get('cash', 0)).toBeCloseTo(floor - expected - tech, 6);
    const line = d.seal().log.toArray().find((e) => e.kind === 'studio_year' && e.data.studio === 0);
    expect(line?.data.overhead).toBeCloseTo(expected, 0);
  });
});
