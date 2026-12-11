/**
 * companies-plan §3 ("Running cost"), §4.3 and §4.4: an owner pays to run the companies under it, a cost that grows
 * faster than the empire; a buyer counts that cost in its bid; and an owner offers a company an outsider values more.
 * Bug guarded: before this, a media group paid nothing at all, so one group came to own 25 of a world's 31 companies
 * and sat on $65B nobody could use (2026-12-11, seed 3, 30 years).
 */
import { describe, expect, it } from 'vitest';
import { coordinationCost, worldBooks } from '../src/studio/books.ts';
import { Company, addedRunningCost, coordinationLoads, runningCostWorth, savedRunningCost } from '../src/game/company.ts';
import { breakUps } from '../src/game/buyouts.ts';
import { bestBuyerForStudio } from '../src/game/company_sale.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { worldTurn } from '../src/game/yearly.ts';
import { STUDIO_KINDS } from '../src/studio/studios.ts';
import { ownerOf, topOwner } from '../src/studio/companies.ts';
import { yearOf } from '../src/game/world.ts';

function table(init: Record<number, Record<string, number>> = {}) {
  const rows = new Map<number, Record<string, number>>(Object.entries(init).map(([k, v]) => [Number(k), { ...v }]));
  const count = rows.size ? Math.max(...rows.keys()) + 1 : 0;
  return {
    get count() { return count; },
    get(col: string, k: number) { return rows.get(k)?.[col] ?? 0; },
    set(col: string, k: number, v: number) { (rows.get(k) ?? rows.set(k, {}).get(k)!)[col] = v; },
  };
}

/** Group 0 owns studios 1 and 2; studio 2 owns studio 3; studio 4 is independent, studio 5 a rival buyer. */
function world() {
  const studios = table({
    0: { kind: 5, cash: 1000, owner: 0 },
    1: { kind: 1, cash: 100, owner: 1, spendLast: 200 },
    2: { kind: 1, cash: 100, owner: 1, spendLast: 100 },
    3: { kind: 0, cash: 20, owner: 3, spendLast: 30 },
    4: { kind: 1, cash: 300, library: 20, owner: 0, spendLast: 150 },
    5: { kind: 1, cash: 5000, owner: 0, spendLast: 400 },
  });
  return { studios, franchises: table(), people: table() };
}

describe('the running cost (studio/books.ts coordinationCost)', () => {
  it('is nothing with no companies, and grows faster than the empire', () => {
    const seed = 7;
    expect(coordinationCost(seed, 0, 500)).toBe(0);
    expect(coordinationCost(seed, 3, 0)).toBe(0);
    // Twice the companies spending twice as much costs more than twice as much to run.
    expect(coordinationCost(seed, 10, 2000)).toBeGreaterThan(2 * coordinationCost(seed, 5, 1000));
    // A group of five pays about what a real conglomerate's corporate costs take: 0.8–2.3% of its companies' spend.
    const share = coordinationCost(seed, 5, 1000) / 1000;
    expect(share).toBeGreaterThan(0.007);
    expect(share).toBeLessThan(0.024);
  });

  it('an owner pays for the companies directly under it, each with everything under that one', () => {
    const w = world();
    const loads = coordinationLoads(w);
    // Group 0 coordinates studios 1 and 2; studio 2's spend counts studio 3's under it.
    expect(loads.companies[0]).toBe(2);
    expect(loads.spend[0]).toBe(200 + 100 + 30);
    expect(Company.forRow(w, 0).runningCost(7, loads)).toBeCloseTo(coordinationCost(7, 2, 330), 9);
    // Studio 2 runs studio 3 itself; an independent with nothing under it pays nothing.
    expect(Company.forRow(w, 2).runningCost(7, loads)).toBeCloseTo(coordinationCost(7, 1, 30), 9);
    expect(Company.forRow(w, 4).runningCost(7, loads)).toBe(0);
  });

  it('a closed company is coordinated by nobody', () => {
    const w = world();
    w.studios.set('closed', 1, 2041);
    expect(coordinationLoads(w).companies[0]).toBe(1);
  });

  it('what owning one more adds is what letting it go saves', () => {
    const w = world();
    const added = addedRunningCost(7, coordinationLoads(w), 0, 4);
    w.studios.set('owner', 4, 1);
    expect(savedRunningCost(7, coordinationLoads(w), 0, 4)).toBeCloseTo(added, 9);
  });
});

describe('a buyer counts the running cost in its bid (§4.3)', () => {
  /** A seed where studio 5 would run studio 4 clearly better (a gain of 1.1 or more), so it bids at all. */
  function seedWhereGain(): number {
    for (let seed = 1; seed < 500; seed++) if (Company.forRow(world(), 4).gain(5, seed) >= 1.1) return seed;
    throw new Error('no such seed');
  }

  it('a buyer that already runs companies bids less, by what running one more would cost for as long as it owns it', () => {
    const seed = seedWhereGain();
    const w = world();
    const target = Company.forRow(w, 4);
    const alone = target.uncappedBidFor(5, 2041, seed);
    expect(alone).toBeGreaterThan(0);
    // Studio 5 takes over the group's two studios: now it has companies to coordinate with the new one.
    w.studios.set('owner', 1, 6);
    w.studios.set('owner', 2, 6);
    const added = addedRunningCost(seed, coordinationLoads(w), 5, 4);
    const before = addedRunningCost(seed, coordinationLoads(world()), 5, 4);
    expect(added).toBeGreaterThan(before);
    expect(target.uncappedBidFor(5, 2041, seed)).toBeCloseTo(Math.max(0, alone + runningCostWorth(seed, before) - runningCostWorth(seed, added)), 6);
    expect(runningCostWorth(seed, 1)).toBeCloseTo(1 / worldBooks(seed).interest, 9);
  });
});

describe('the yearly books charge an owner its running cost (game/yearly.ts)', () => {
  it('a media group with companies under it pays, an independent with none does not', () => {
    // Last year's spend, so the group's companies have films for it to coordinate (a world's first year has none yet).
    const start = new WorldDraft(createWorld(3, SMALL));
    for (let i = 0; i < start.studios.size; i++) if (ownerOf(start.studios, i) >= 0) start.studios.set('spendLast', i, 300);
    const w = start.seal();
    const d = new WorldDraft(w);
    worldTurn(d, w.seed);
    const lines = d.seal().log.toArray().slice(w.log.size).filter((e) => e.kind === 'studio_year');
    const loads = coordinationLoads(w);
    const group = lines.find((e) => (loads.companies[e.data.studio as number] ?? 0) > 0 && (loads.spend[e.data.studio as number] ?? 0) > 0);
    expect(group).toBeDefined();
    expect(group!.data.running as number).toBeGreaterThan(0);
    const alone = lines.filter((e) => (loads.companies[e.data.studio as number] ?? 0) === 0);
    expect(alone.length).toBeGreaterThan(0);
    for (const e of alone) expect(e.data.running).toBeUndefined();
  });
});

describe('break-ups (game/buyouts.ts breakUps, §4.4)', () => {
  /** A world where one media group owns every film studio but a few rich independents. */
  function empire(seed: number) {
    const w = createWorld(seed, SMALL);
    const d = new WorldDraft(w);
    const s = d.studios;
    const GROUP = STUDIO_KINDS.findIndex((k) => k.key === 'group');
    const group = Array.from({ length: s.size }, (_, i) => i).find((i) => s.get('kind', i) === GROUP)!;
    const free: number[] = [];
    for (let i = 0; i < s.size; i++) {
      if (i === group || s.get('kind', i) === GROUP) continue;
      if (free.length < 8) { free.push(i); s.set('cash', i, 20000); s.set('owner', i, 0); continue; }
      s.set('owner', i, group + 1);
      s.set('spendLast', i, 300);
    }
    return { w, d, group, free };
  }

  it('offers only a company an outsider values more than its owner does, one per owner a year, through the one sale path', () => {
    let offered = 0;
    for (const seed of [3, 5, 8, 13, 21, 34]) {
      const { w, d } = empire(seed);
      const year = yearOf(w.q);
      // What each owner's companies are worth to it and to the best outsider, before anything moves.
      const loads = coordinationLoads(d);
      const view = new Map<number, number>();
      for (let c = 0; c < d.studios.size; c++) {
        if (ownerOf(d.studios, c) < 0) continue;
        const best = bestBuyerForStudio(d, c, year, w.seed, true);
        const company = Company.forRow(d, c);
        if (best) view.set(c, best.bid - company.worthToOwner(company.worth(year, w.seed), w.seed, loads));
      }
      const before = d.field('log').size;
      breakUps(d, w.seed, year, -1);
      const events = d.field('log').toArray().slice(before);
      const offers = events.filter((e) => e.kind === 'company_offered');
      const owners = new Set<number>();
      for (const o of offers) {
        const c = o.data.studio as number;
        expect(view.get(c) ?? 0).toBeGreaterThan(0);
        expect(owners.has(o.data.owner as number)).toBe(false);
        // A break-up sells out of the empire, never to a sister company under the same top owner.
        expect(topOwner(d.studios, o.data.buyer as number)).not.toBe(topOwner(d.studios, o.data.owner as number));
        owners.add(o.data.owner as number);
        // The sale path answers every offer: sold, declined or blocked, caused by the offer.
        expect(events.some((e) => (e.kind === 'company_sold' || e.kind === 'company_sale_declined' || e.kind === 'deal_blocked') && e.data.studio === c && e.causes.includes(o.id))).toBe(true);
      }
      offered += offers.length;
      // A company nobody outside values more is never offered.
      for (const [c, margin] of view) if (margin <= 0) expect(offers.some((o) => o.data.studio === c)).toBe(false);
    }
    expect(offered).toBeGreaterThan(0);
  });
});
