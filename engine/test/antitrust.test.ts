/**
 * companies-plan §4.7: the regulator reviews a company purchase by what it does to the film business's concentration
 * (owner HHI and how much the deal raises it, the US 2023 merger guidelines' measure). Bug guarded: before this, the
 * richest group won every fair deal, and one group came to own 24 of a world's 28 companies (2026-12-11, seed 3,
 * 50 years) — nothing pushed back on a market leader buying its rivals.
 */
import { describe, expect, it } from 'vitest';
import { blockChance, enforcement, ENFORCEMENT_RANGE, reviewDeal } from '../src/game/antitrust.ts';
import { bestBuyerForStudio, isPlayerOwned, transferStudio } from '../src/game/company_sale.ts';
import { Company, coordinationLoads } from '../src/game/company.ts';
import { PLAYER } from '../src/game/franchise_sale.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { player } from '../src/game/inbox.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { yearOf } from '../src/game/world.ts';
import { Purpose, stream } from '../src/core/rng.ts';
import { isAbove, isOpen, ownerOf } from '../src/studio/companies.ts';

function table(init: Record<number, Record<string, number>> = {}) {
  const rows = new Map<number, Record<string, number>>(Object.entries(init).map(([k, v]) => [Number(k), { ...v }]));
  const count = rows.size ? Math.max(...rows.keys()) + 1 : 0;
  return {
    get count() { return count; },
    get(col: string, k: number) { return rows.get(k)?.[col] ?? 0; },
  };
}

/** `n` independent studios, each spending `spend[i]` (owner column: parent id + 1, 0 for none). */
function market(spend: number[], owners: Record<number, number> = {}, player: number[] = []) {
  const init: Record<number, Record<string, number>> = {};
  spend.forEach((s, i) => { init[i] = { kind: 1, spendLast: s, owner: owners[i] !== undefined ? owners[i] + 1 : 0, playerOwned: player.includes(i) ? 1 : 0 }; });
  return { studios: table(init), franchises: table(), people: table() };
}

describe('the regulator (game/antitrust.ts)', () => {
  const seed = 11;

  it('draws how hard a world enforces once, within its range', () => {
    const e = enforcement(seed);
    expect(e).toBe(enforcement(seed));
    expect(e).toBeGreaterThanOrEqual(ENFORCEMENT_RANGE[0]);
    expect(e).toBeLessThanOrEqual(ENFORCEMENT_RANGE[1]);
  });

  it('reads the HHI by top owner, and how much the deal raises it', () => {
    // Studio 1 belongs to studio 0: owner 0 has 300 of 600, studio 2 has 200, studio 3 has 100.
    const r = market([100, 200, 200, 100], { 1: 0 });
    const review = reviewDeal(r, seed, 2, 3);
    const before = 0.5 ** 2 + (2 / 6) ** 2 + (1 / 6) ** 2;
    expect(review.hhi - review.delta).toBeCloseTo(before, 9);
    // Merging shares a and b raises the HHI by 2ab.
    expect(review.delta).toBeCloseTo(2 * (2 / 6) * (1 / 6), 9);
  });

  it('nothing to review inside one owner, or for a company that spends nothing', () => {
    const r = market([100, 200, 200, 0], { 1: 0, 2: 0 });
    expect(reviewDeal(r, seed, 1, 2).chance).toBe(0);
    expect(reviewDeal(r, seed, 0, 3).chance).toBe(0);
  });

  it('a small deal in an open market almost never, a leader buying its rival usually', () => {
    const open = market(Array.from({ length: 20 }, () => 100));
    expect(reviewDeal(open, seed, 0, 1).chance).toBeLessThan(0.02);
    const tight = market([500, 300, 100, 100]);
    expect(reviewDeal(tight, seed, 0, 1).chance).toBeGreaterThan(0.9 * enforcement(seed));
  });

  it('rises smoothly with concentration and with the change, never past the world enforcement', () => {
    let last = 0;
    for (const delta of [0.001, 0.005, 0.01, 0.02, 0.05, 0.2]) {
      const c = blockChance(seed, 0.25, delta);
      expect(c).toBeGreaterThan(last);
      expect(c).toBeLessThan(enforcement(seed));
      last = c;
    }
    expect(blockChance(seed, 0.3, 0.01)).toBeGreaterThan(blockChance(seed, 0.15, 0.01));
    // Right at both marks of the guidelines: half the most this world ever blocks.
    expect(blockChance(seed, 0.18, 0.01)).toBeCloseTo(enforcement(seed) / 2, 9);
  });

  it('the player counts as one owner across every company they hold', () => {
    // Studios 0 and 1 are both the player's, separately at the top: together 400 of 600.
    const r = market([200, 200, 100, 100], {}, [0, 1]);
    const asPlayer = reviewDeal(r, seed, PLAYER, 2);
    expect(asPlayer.delta).toBeCloseTo(2 * (4 / 6) * (1 / 6), 9);
    // One of the player's studios buying is the player buying.
    expect(reviewDeal(r, seed, 1, 2).delta).toBeCloseTo(asPlayer.delta, 9);
  });
});

describe('a sale the regulator reviews (company_sale.ts transferStudio)', () => {
  /** The player owns most of the business already and bids for the biggest independent left. */
  function deal(seed: number) {
    const d = new WorldDraft(createWorld(seed, SMALL));
    const s = d.studios;
    const tops: number[] = [];
    for (let i = 0; i < s.size; i++) if (ownerOf(s, i) < 0) tops.push(i);
    const [mine, target] = tops;
    for (const t of tops) s.set('spendLast', t, 10);
    s.set('spendLast', mine!, 1000);
    s.set('spendLast', target!, 500);
    s.set('playerOwned', mine!, 1);
    d.people.set('cash', player(d).id, 1e7);
    return { d, target: target!, year: yearOf(d.field('q')) };
  }

  it('can block the player, and a failing company is never blocked', () => {
    let blocked = 0;
    for (let k = 0; k < 40; k++) {
      const { d, target, year } = deal(5);
      const rng = stream(5, Purpose.companies, target, year, 100 + k);
      const before = d.field('log').size;
      const res = transferStudio(d, target, PLAYER, year, rng, { playerId: player(d).id, cause: -1, seed: d.field('seed') });
      if (res === 'blocked') {
        blocked++;
        const ev = d.field('log').toArray().slice(before).find((e) => e.kind === 'deal_blocked')!;
        expect(ev.data.player).toBe(1);
        expect(ev.actors).toContain(player(d).id);
        expect(ownerOf(d.studios, target)).toBeLessThan(0);
        expect(d.studios.get('playerOwned', target)).toBe(0);
      }
      const again = deal(5);
      const failing = transferStudio(again.d, again.target, PLAYER, again.year, stream(5, Purpose.companies, target, year, 100 + k), { playerId: player(again.d).id, cause: -1, seed: again.d.field('seed'), failing: true });
      expect(failing).not.toBe('blocked');
    }
    expect(blocked).toBeGreaterThan(0);
  });
});

describe('a seller weighs each bid by the regulator (company_sale.ts bestBuyerForStudio)', () => {
  it('picks the bid most worth having once the chance of a block is counted, and says when a safer buyer exists', () => {
    let checked = 0;
    for (const seed of [2, 5, 9]) {
      const d = new WorldDraft(createWorld(seed, SMALL));
      const s = d.studios;
      // Concentrate the business so reviews bite: the first top owner spends most of it.
      const tops: number[] = [];
      for (let i = 0; i < s.size; i++) if (ownerOf(s, i) < 0) { tops.push(i); s.set('spendLast', i, 20); s.set('cash', i, 20000); }
      s.set('spendLast', tops[0]!, 800);
      const year = yearOf(d.field('q'));
      const loads = coordinationLoads(d);
      for (const t of tops) {
        const best = bestBuyerForStudio(d, t, year, seed);
        if (!best) continue;
        const company = Company.forRow(d, t);
        const worth = company.worth(year, seed);
        let top = 0, safest = Infinity;
        for (let b = 0; b < s.size; b++) {
          if (b === t || isPlayerOwned(s, b) || !isOpen(s, b) || isAbove(s, b, t) || isAbove(s, t, b)) continue;
          const bid = company.bidAt(b, worth, seed, loads);
          if (!(bid > 0)) continue;
          const chance = reviewDeal(d, seed, b, t, loads).chance;
          top = Math.max(top, bid * (1 - chance));
          safest = Math.min(safest, chance);
        }
        expect(best.bid * (1 - best.chance)).toBeCloseTo(top, 9);
        expect(best.alternative).toBe(safest < best.chance);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
