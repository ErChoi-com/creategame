/**
 * companies-plan §3 ("Up"): every company pays out what it holds beyond its reserve, and a company at the top of its
 * chain that the player does not own pays its outside shareholders, the same people its sale price goes to. And a
 * parent backs a studio's slate as far as the studio's films earn (studio/companies.ts parentBacking).
 * Bug guarded: before this a top company paid nobody, so across six worlds groups ended at $22B and streamers at $35B
 * each, still rising, and a group's cash kept its studios at the capacity ceiling while their films returned 0.89 of
 * their cost (2026-12-11, seed 3, year 30).
 */
import { describe, expect, it } from 'vitest';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { worldTurn } from '../src/game/yearly.ts';
import { COMPANY_RANGES, ownerOf, parentBacking, payoutShare } from '../src/studio/companies.ts';
import { isPlayerOwned } from '../src/game/company_sale.ts';

describe('dividends to outside shareholders (game/yearly.ts)', () => {
  it('a rich company at the top of its chain pays its shareholders, and only such a company does', () => {
    const start = new WorldDraft(createWorld(3, SMALL));
    const s = start.studios;
    for (let i = 0; i < s.size; i++) s.set('cash', i, s.get('cash', i) + 50000);
    const w = start.seal();
    const d = new WorldDraft(w);
    worldTurn(d, w.seed);
    const lines = d.seal().log.toArray().slice(w.log.size).filter((e) => e.kind === 'studio_year');
    const paying = lines.filter((e) => (e.data.dividend as number | undefined) ?? 0);
    expect(paying.length).toBeGreaterThan(0);
    for (const e of lines) {
      const st = e.data.studio as number;
      const top = ownerOf(w.studios, st) < 0 && !isPlayerOwned(w.studios, st);
      if (!top) expect(e.data.dividend).toBeUndefined();
      // A shareholder dividend is the whole payout of a top company: nothing of it reaches anyone in the world.
      if (e.data.dividend !== undefined) expect(e.data.dividend).toBe(e.data.payout);
    }
  });
});

describe('a parent backs a studio by its returns (studio/companies.ts parentBacking)', () => {
  it('gives more to a studio whose films earn past the cost of money, half on trust to one with no record', () => {
    const hurdle = 1.06;
    expect(parentBacking(1000, 0, hurdle)).toBeCloseTo(500, 9);
    expect(parentBacking(1000, hurdle, hurdle)).toBeCloseTo(500, 9);
    let last = 0;
    for (const roi of [0.3, 0.7, 0.9, 1.1, 1.5, 3]) {
      const b = parentBacking(1000, roi, hurdle);
      expect(b).toBeGreaterThan(last);
      expect(b).toBeLessThan(1000);
      last = b;
    }
    expect(parentBacking(0, 2, hurdle)).toBe(0);
  });
});

describe('each company has its own payout habit, and it moves (studio/companies.ts payoutShare)', () => {
  it('differs between companies, keeps more while films earn, hands more back while they lose', () => {
    const seed = 7, norm = 0.45, hurdle = 1.06;
    const habits = new Set(Array.from({ length: 10 }, (_, c) => payoutShare(seed, c, norm, 0, hurdle).toFixed(4)));
    expect(habits.size).toBe(10);
    for (let c = 0; c < 10; c++) {
      const habit = payoutShare(seed, c, norm, 0, hurdle);
      expect(habit).toBeGreaterThanOrEqual(norm * COMPANY_RANGES.payoutTilt[0]);
      expect(habit).toBeLessThanOrEqual(norm * COMPANY_RANGES.payoutTilt[1]);
      expect(payoutShare(seed, c, norm, 1.6, hurdle)).toBeLessThan(habit);
      expect(payoutShare(seed, c, norm, 0.7, hurdle)).toBeGreaterThan(habit);
    }
  });
});
