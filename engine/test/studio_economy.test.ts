/** design/studio-economy-plan.md and part-08 §8.2: studios decide with money in mind. */
import { describe, expect, it } from 'vitest';
import { budgetReach, moveStudioSizes, SIZE_KEEP, SIZE_STEP, slateBudget } from '../src/game/market.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { studioSizes } from '../src/studio/studios.ts';
import { relativeHits } from '../src/world/genres.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { DIRECTORS_PER_SLATE_FILM, STUDIO_KINDS } from '../src/studio/studios.ts';
import { ROLE, FLAG, yearOf } from '../src/game/world.ts';
import { DEBT_SERVICE_RESERVE_FRACTION, worldTurn } from '../src/game/yearly.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { KIND_BOOK_RANGES, kindBooks, libraryDecayFor, libraryStaying, merchShare, payout, studioOverhead, WORLD_BOOK_RANGES, worldBooks } from '../src/studio/books.ts';
import { payoutShare } from '../src/studio/companies.ts';
import { TECH_DECAY, TECH_INVEST_CAP_SCALE, TECH_INVEST_SHARE, TECH_START, techFullCost } from '../src/studio/tech.ts';

describe('studio economy', () => {
  // Budgets were drawn with no look at demand, so a tentpole's genre drew no better than a micro film's.
  it('puts more money into a genre in demand, inside the studio range', () => {
    const heat = [70, 50, 30];
    const weights = [3, 2, 1];
    for (const u of [0.05, 0.25, 0.45]) {
      const [hot, even, cold] = [0, 1, 2].map((g) => slateBudget([8, 70], weights, heat, g, u)) as [number, number, number];
      expect(hot).toBeGreaterThan(even);
      expect(even).toBeGreaterThan(cold);
      expect(cold).toBeGreaterThanOrEqual(8);
      expect(hot).toBeLessThanOrEqual(70);
    }
    expect(slateBudget([8, 70], weights, heat, 2, 0)).toBeCloseTo(8);
  });

  // The first version tilted around the plain mean demand while studios mostly pick hot genres, so every budget
  // crept up: median budgets rose about 40%. Demand may move money between genres, never add any.
  it('spends no more over many films, however lopsided demand and taste are', () => {
    const heat = [95, 40, 38, 38, 5];
    const weights = [8, 0.5, 2, 1, 0.1];
    const total = weights.reduce((a, b) => a + b, 0);
    const draws = 4000;
    for (const place of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const line = 8 * (70 / 8) ** place;
      let under = 0;
      weights.forEach((w, g) => {
        let n = 0;
        for (let k = 0; k < draws; k++) if (slateBudget([8, 70], weights, heat, g, (k + 0.5) / draws) <= line) n++;
        under += (w / total) * (n / draws);
      });
      expect(under).toBeCloseTo(place, 2);
    }
  });

  // Bug: a genre's year was scored against a fixed break-even, and the market earns a little over it, so
  // demand for every genre climbed year after year (about 53 to 62), which lifted every film's run again.
  it('moves demand between genres, not up for all of them', () => {
    // Every genre did equally well: none moves, however well that was.
    expect(relativeHits([2.4, 1.2, 0.6], [8, 4, 2])).toEqual([0, 0, 0]);
    const hits = relativeHits([4, 1, -2, 0], [5, 5, 5, 0]);
    expect(hits[0]).toBeGreaterThan(hits[1] as number);
    expect(hits[1]).toBeGreaterThan(hits[2] as number);
    expect((hits[0] as number) + (hits[1] as number) + (hits[2] as number)).toBeCloseTo(0);
    expect(hits[3]).toBe(0);
  });

  it('measures a budget from the Micro tier to the Tentpole tier', () => {
    expect(budgetReach(0.4)).toBe(0);
    expect(budgetReach(4)).toBe(0);
    expect(budgetReach(170)).toBe(1);
    expect(budgetReach(260)).toBe(1);
    expect(budgetReach(30)).toBeGreaterThan(budgetReach(12));
  });

  // With about one director per film a year, studios had to take whoever was free. A world saved that way catches up.
  it('brings a town short of directors up to a choice for each planned film', () => {
    const w = createWorld(5, SMALL);
    const short = { ...w, targets: { ...w.targets, directors: 1 } };
    const after = runYears(short, 3);
    let slate = 0;
    for (let s = 0; s < after.studios.count; s++) slate += STUDIO_KINDS[after.studios.get('kind', s)]?.filmsPerYear ?? 0;
    let directors = 0;
    for (let i = 0; i < after.people.count; i++) if ((after.people.get('role', i) & ROLE.director) && (after.people.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) directors++;
    expect(directors).toBeGreaterThanOrEqual(DIRECTORS_PER_SLATE_FILM * slate * 0.9);
  });
});

// Bug: every studio's film sizes were a fixed range for the whole century.
describe('a studio’s film sizes follow its results', () => {
  const films = (studio: number, kind: number, ...rois: number[]) => rois.map((roi) => ({ studio, kind, roi }));

  it('grows a studio whose films beat their kind, shrinks one whose films trail, and leaves the rest', () => {
    const d = new WorldDraft(createWorld(3, SMALL));
    const releases = [...films(0, 0, 2, 2), ...films(1, 0, 0.2, 0.2), ...films(3, 0, 1, 1, 1)];
    for (let year = 0; year < 5; year++) moveStudioSizes(d, releases);
    const w = d.seal();
    expect(w.studios.get('sizeShift', 0)).toBeGreaterThan(0);
    expect(w.studios.get('sizeShift', 1)).toBeLessThan(0);
    expect(w.studios.get('sizeShift', 2)).toBe(0); // no release
    expect(w.studios.get('sizeShift', 3)).toBe(0);
  });

  // Bug guarded: a studio with a steady shortfall must not shrink every year without end.
  it('settles a steady winner or loser at a size, the further the bigger its edge', () => {
    const d = new WorldDraft(createWorld(3, SMALL));
    const releases = [...films(0, 0, 2, 2), ...films(1, 0, 0.2, 0.2), ...films(3, 0, 1, 1, 1)];
    const run = (years: number) => { for (let k = 0; k < years; k++) moveStudioSizes(d, releases); return [d.studios.get('sizeShift', 0), d.studios.get('sizeShift', 1)] as const; };
    const [up, down] = run(100);
    const [upLater, downLater] = run(100);
    expect(upLater - up).toBeLessThan(0.1);
    expect(down - downLater).toBeLessThan(0.1);
    expect(upLater).toBeLessThanOrEqual(SIZE_STEP / (1 - SIZE_KEEP) + 1e-4);
    expect(downLater).toBeLessThan(0);
  });

  // Bug: judged against all films together, a studio that made sequels grew just for making them.
  it('judges a film against its own kind, so what a studio makes moves nothing', () => {
    const d = new WorldDraft(createWorld(3, SMALL));
    moveStudioSizes(d, [...films(0, 5, 0.8, 1, 1.2), ...films(1, 3, 1.6, 2, 2.4)]);
    const w = d.seal();
    expect(w.studios.get('sizeShift', 0)).toBeCloseTo(0);
    expect(w.studios.get('sizeShift', 1)).toBeCloseTo(0);
  });

  it('moves both ends together, from the kind’s starting sizes', () => {
    const kind = STUDIO_KINDS[0]!;
    expect(studioSizes(kind, 0).budget).toEqual(kind.budget);
    const [lo, hi] = studioSizes(kind, Math.log(2)).budget;
    expect(lo).toBeCloseTo(kind.budget[0] * 2);
    expect(hi).toBeCloseTo(kind.budget[1] * 2);
  });
});

describe('studio books (studio-economy-plan phase 1, mogul-features step 4)', () => {
  // Bug: every studio drifted to $300M a year through `0.9 × cash + 30`, whatever its films did.
  // 2026-12-07 (overhead): an idle studio no longer ends the year where it began — it pays
  // its overhead floor (0.5% of its kind's starting cash) on zero spend last year.
  it('has no free money: a studio with no films, no library and money in hand pays its overhead floor', () => {
    const w = createWorld(3, SMALL);
    const d = new WorldDraft(w);
    for (let st = 0; st < d.studios.size; st++) d.studios.set('library', st, 0);
    const before = d.studios.get('cash', 0);
    const kind = d.studios.get('kind', 0);
    const floor = STUDIO_KINDS[kind]!.startCash;
    const books = worldBooks(w.seed);
    const overhead = studioOverhead(w.seed, kind, 0, yearOf(w.q), 0, floor);
    worldTurn(d, w.seed);
    // Films released this year in the warm world are the only other change; the first year has none.
    // Tech upkeep comes before the payout (game/tech.ts): a share of the cash above the quarter-reserve cushion.
    const need = 4 * (1 - TECH_START * TECH_DECAY) * techFullCost(floor);
    const tech = Math.min(TECH_INVEST_SHARE * Math.max(0, before - overhead - DEBT_SERVICE_RESERVE_FRACTION * books.reserveYears * floor), TECH_INVEST_CAP_SCALE * floor, need);
    expect(d.studios.get('cash', 0)).toBeCloseTo(before - overhead - tech - payout(before - overhead - tech, 0, floor, books.reserveYears, payoutShare(w.seed, 0, books.payout, w.studios.get('usualRoi', 0), 1 + books.interest)), 6);
  });

  it('pays a library out yearly and lets it fade, and charges interest on money borrowed', () => {
    const w = createWorld(3, SMALL);
    const d = new WorldDraft(w);
    const books = worldBooks(w.seed);
    d.studios.set('library', 0, 50);
    d.studios.set('cash', 1, -100);
    // A library worth more than the debt, so the studio can still borrow (bankruptcy is the next test).
    d.studios.set('library', 1, 30);
    d.studios.set('cash', 0, 0);
    worldTurn(d, w.seed);
    // The library pays 50, less this year's overhead (the floor: no spend last year).
    // It spends tech first (game/tech.ts): a share of its excess cash above the quarter-reserve cushion debt
    // service keeps. Then it pays its own share of what it holds beyond its reserve to its shareholders
    // (studio/companies.ts payoutShare; 2026-12-11, before which an independent paid nothing).
    const floor = STUDIO_KINDS[d.studios.get('kind', 0)]!.startCash;
    const overhead0 = studioOverhead(w.seed, d.studios.get('kind', 0), 0, yearOf(w.q), 0, floor);
    const reserve0 = DEBT_SERVICE_RESERVE_FRACTION * books.reserveYears * Math.max(0, floor);
    const excess0 = Math.max(0, 50 - overhead0 - reserve0);
    const need0 = 4 * (1 - TECH_START * TECH_DECAY) * techFullCost(floor);
    const techInvest0 = Math.min(TECH_INVEST_SHARE * excess0, TECH_INVEST_CAP_SCALE * floor, need0);
    const kept0 = 50 - overhead0 - techInvest0;
    expect(d.studios.get('cash', 0)).toBeCloseTo(kept0 - payout(kept0, 0, floor, books.reserveYears, payoutShare(w.seed, 0, books.payout, w.studios.get('usualRoi', 0), 1 + books.interest)), 3);
    expect(d.studios.get('library', 0)).toBeCloseTo(50 * (1 - books.libraryDecay), 3);
    const floor1 = STUDIO_KINDS[d.studios.get('kind', 1)]!.startCash;
    const overhead1 = studioOverhead(w.seed, d.studios.get('kind', 1), 1, yearOf(w.q), 0, floor1);
    expect(d.studios.get('cash', 1)).toBeCloseTo(-100 + 30 - 100 * books.interest - overhead1, 3);
  });

  // Bug: a studio's debt compounded without end (one indie house reached -$192,000M over 200 years).
  it('makes a studio that owes more than its library will earn bankrupt: the library goes, the debt is written off', () => {
    const w = createWorld(3, SMALL);
    const d = new WorldDraft(w);
    d.studios.set('library', 2, 5);
    d.studios.set('cash', 2, -500);
    // An independent: an owner might pay it off (companies.test.ts).
    d.studios.set('owner', 2, 0);
    worldTurn(d, w.seed);
    expect(d.studios.get('cash', 2)).toBe(0);
    expect(d.studios.get('library', 2)).toBe(0);
    expect(d.seal().log.toArray().some((e) => e.kind === 'studio_bankrupt' && e.data.studio === 2)).toBe(true);
  });

  // 2026-12-07 (library nerf tie-back): staying power depends on the film. An excellent
  // franchise film stays at ~1.8, a mediocre standalone at ~0.8, a typical film at ~1.0.
  it('gives excellent franchise films more staying power than mediocre standalones', () => {
    expect(libraryStaying(85, 85, 85, 3)).toBeCloseTo(1.775, 2);
    expect(libraryStaying(55, 55, 55, -1)).toBeCloseTo(1.06, 2);
    expect(libraryStaying(35, 35, 35, -1)).toBeCloseTo(0.82, 2);
    expect(libraryStaying(85, 85, 85, 3)).toBeGreaterThan(libraryStaying(85, 85, 85, -1));
    expect(libraryStaying(35, 35, 35, 3)).toBeGreaterThan(libraryStaying(35, 35, 35, -1));
  });

  it('decays an excellent franchise library slower and a mediocre standalone one faster', () => {
    const base = 0.17;
    expect(libraryDecayFor(base, 1)).toBeCloseTo(base, 6);
    expect(libraryDecayFor(base, 0)).toBeCloseTo(base, 6);
    expect(libraryDecayFor(base, 1.8)).toBeLessThan(base);
    expect(libraryDecayFor(base, 1.8)).toBeCloseTo(base * 0.6, 6);
    expect(libraryDecayFor(base, 0.8)).toBeGreaterThan(base);
    expect(libraryDecayFor(base, 0.8)).toBeCloseTo(base * 1.1, 6);
    expect(libraryDecayFor(base, 2)).toBeGreaterThanOrEqual(0.05);
    expect(libraryDecayFor(base, 0.2)).toBeLessThanOrEqual(0.35);
  });

  it('decays a library built on excellent franchise films slower than one built on mediocre standalones', () => {
    const w = createWorld(3, SMALL);
    const books = worldBooks(w.seed);
    const d = new WorldDraft(w);
    d.studios.set('library', 0, 50);
    d.studios.set('libraryStay', 0, 1.8);
    d.studios.set('cash', 0, 0);
    d.studios.set('library', 1, 50);
    d.studios.set('libraryStay', 1, 0.8);
    d.studios.set('cash', 1, 0);
    worldTurn(d, w.seed);
    expect(d.studios.get('library', 0)).toBeCloseTo(50 * (1 - libraryDecayFor(books.libraryDecay, 1.8)), 3);
    expect(d.studios.get('library', 1)).toBeCloseTo(50 * (1 - libraryDecayFor(books.libraryDecay, 0.8)), 3);
    expect(d.studios.get('library', 0)).toBeGreaterThan(d.studios.get('library', 1));
  });

  it('draws every rate inside its range, per world and kind', () => {
    for (const seed of [1, 2, 3]) {
      for (let k = 0; k < KIND_BOOK_RANGES.length; k++) {
        const b = kindBooks(seed, k);
        const r = KIND_BOOK_RANGES[k]!;
        expect(b.libraryShare).toBeGreaterThanOrEqual(r.libraryShare[0]);
        expect(b.libraryShare).toBeLessThanOrEqual(r.libraryShare[1]);
        expect(b.overhead).toBeGreaterThanOrEqual(r.overhead[0]);
        expect(b.overhead).toBeLessThanOrEqual(r.overhead[1]);
      }
      for (const [k, [lo, hi]] of Object.entries(WORLD_BOOK_RANGES)) {
        const v = worldBooks(seed)[k as keyof typeof WORLD_BOOK_RANGES];
        expect(v).toBeGreaterThanOrEqual(lo);
        expect(v).toBeLessThanOrEqual(hi);
      }
    }
    expect(kindBooks(1, 0).libraryShare).not.toBe(kindBooks(2, 0).libraryShare);
  });

  it('sells toys on a curve: little for a one-off, much more for a loved series, and nothing with no appeal', () => {
    expect(merchShare(0.25, 0.8, 0.6)).toBeLessThan(merchShare(0.25, 0.8, 2.1));
    expect(merchShare(0.25, 0, 3)).toBe(0);
    expect(merchShare(0.25, 1, 100)).toBeLessThanOrEqual(0.25);
  });

  it('a save from before the books starts each studio again at its kind’s starting cash', () => {
    const w = createWorld(3, SMALL);
    const save = toSave(w) as any;
    const { library: _drop, ...cols } = save.snapshot.studios.cols;
    void _drop;
    const d = new WorldDraft(w);
    d.studios.set('cash', 0, 12345);
    const old = { ...toSave(d.seal()) as any };
    old.snapshot = { ...old.snapshot, studios: { ...old.snapshot.studios, cols: { ...cols, cash: (toSave(d.seal()) as any).snapshot.studios.cols.cash } } };
    const back = fromSave(old);
    expect(back.studios.get('cash', 0)).toBe(STUDIO_KINDS[back.studios.get('kind', 0)]!.startCash);
  });
});
