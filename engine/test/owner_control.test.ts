/**
 * Serial defaulters, retrenchment and owner loss-cutting (companies-plan §3 and §4.5,
 * studio-economy-plan §3): the credit floor is gone, a broke studio with no credit cuts
 * its slate, an owner's rescue willingness follows what it has done before, and a
 * distressed seller holds a company less hard — all as shifts to chances and limits,
 * never as binary gates.
 */
import { describe, expect, it } from 'vitest';
import { Purpose, stream } from '../src/core/rng.ts';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { creditLimit, encodeRate, historyFactor, type DebtProfile } from '../src/game/debt.ts';
import { greenlightExpected, slate, type GreenlightInputs } from '../src/game/market.ts';
import { closeStudio, rescueStudio } from '../src/game/insolvency.ts';
import { distressSaleShift, rescueChance, rescueLean } from '../src/game/tendencies.ts';
import { worldTurn } from '../src/game/yearly.ts';
import { Company } from '../src/game/company.ts';
import { STUDIO_KINDS } from '../src/studio/studios.ts';
import { worldBooks } from '../src/studio/books.ts';
import { yearOf } from '../src/game/world.ts';

function profile(over: Partial<DebtProfile> = {}): DebtProfile {
  return {
    libraryValue: 20, standing: 60, cashFlow: 5, starYears: 5,
    borrowedTotal: 0, repaidTotal: 0, defaults: 0, bankruptcies: 0, currentDebt: 0,
    ...over,
  };
}

describe('a serial defaulter loses its credit (game/debt.ts historyFactor)', () => {
  it('ten defaults leave a small fraction of a clean studio\u2019s limit, twenty-six leave almost nothing', () => {
    const clean = creditLimit(profile({ borrowedTotal: 10, repaidTotal: 10 }));
    const ten = creditLimit(profile({ borrowedTotal: 10, repaidTotal: 2, defaults: 10 }));
    const twentySix = creditLimit(profile({ borrowedTotal: 10, repaidTotal: 2, defaults: 26 }));
    expect(ten).toBeLessThan(clean * 0.1);
    expect(ten).toBeGreaterThan(0);
    expect(twentySix).toBeLessThan(clean * 0.01);
    expect(twentySix).toBeGreaterThanOrEqual(0);
    expect(historyFactor(profile({ defaults: 26 }))).toBeLessThan(0.01);
  });

  it('one default still leaves most of the limit: the decay is smooth, not a cutoff', () => {
    const clean = creditLimit(profile());
    expect(creditLimit(profile({ defaults: 1 }))).toBeGreaterThan(clean * 0.5);
    expect(creditLimit(profile({ defaults: 2 }))).toBeLessThan(creditLimit(profile({ defaults: 1 })));
  });
});

describe('a broke studio with no credit cuts its slate (game/market.ts greenlightExpected)', () => {
  // Guards the bankruptcy-cleanout retrenchment, now carried by the greenlight decision:
  // a studio that is broke and cannot borrow cuts its slate on a smooth slope, never to a
  // flat 30% floor it borrows to fill, and never by a gate.
  const healthy: GreenlightInputs = { filmsPerYear: 8, startCash: 20, riskAppetite: 1, cash: 20, backing: 0, usualRoi: 1, libraryValue: 20, debt: 0, creditLimitRemaining: 20, borrowingRate: 0.065, baseRate: 0.065, heatAlignment: 1, prestige: 0 };
  const broke = (overdraft: number): number => greenlightExpected({ ...healthy, cash: -overdraft, debt: 20, creditLimitRemaining: 0, borrowingRate: 0.2, libraryValue: 2 });
  it('the count falls smoothly with the overdraft against the studio\u2019s own scale', () => {
    expect(broke(0)).toBeLessThan(greenlightExpected(healthy));
    expect(broke(10)).toBeLessThan(broke(0));
    expect(broke(20)).toBeLessThan(broke(10));
    expect(broke(100)).toBeLessThan(broke(20));
    // A slope, not a gate: even deep in the red it is never forbidden a film outright.
    expect(broke(100)).toBeGreaterThan(0);
    expect(broke(20)).toBeLessThan(0.25 * greenlightExpected(healthy));
  });

  it('a serial defaulter deep in overdraft borrows almost nothing and slates no films', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
    const d = new WorldDraft(g.state);
    // A film-making studio holding no series (so no sequel can land on it this call).
    let st = -1;
    for (let s = 0; s < d.studios.size; s++) {
      if ((STUDIO_KINDS[d.studios.get('kind', s)]?.filmsPerYear ?? 0) <= 0) continue;
      let holds = false;
      for (let k = 0; k < d.franchises.count; k++) if (d.franchises.get('studio', k) === s) { holds = true; break; }
      if (!holds) { st = s; break; }
    }
    expect(st).toBeGreaterThanOrEqual(0);
    const startCash = STUDIO_KINDS[d.studios.get('kind', st)]!.startCash;
    d.studios.set('cash', st, -2 * startCash);
    d.studios.set('library', st, 20);
    d.studios.set('debtDefaults', st, 26);
    d.studios.set('borrowedTot', st, 100);
    d.studios.set('repaidTot', st, 2);
    const borrowedBefore = d.studios.get('borrowedTot', st);
    const filmsBefore = d.films.size;
    slate(d, 7);
    // The limit is near zero, so the slate's borrow is dust, not a loan.
    expect(d.studios.get('borrowedTot', st) - borrowedBefore).toBeLessThan(1);
    // And with no cash and no credit, its greenlight count is near zero: no new films for it this call.
    let added = 0;
    for (let f = filmsBefore; f < d.films.size; f++) if (d.films.get('studio', f) === st) added++;
    expect(added).toBe(0);
  });
});

describe('an owner\u2019s rescue willingness follows what it has done before (game/tendencies.ts)', () => {
  it('a rescuer pays more readily than an owner with no history, which pays more readily than one that always let studios close', () => {
    expect(rescueLean(10, 0)).toBe(1);
    expect(rescueLean(0, 10)).toBe(-1);
    expect(rescueLean(0, 0)).toBe(0);
    expect(rescueChance(10, 0)).toBeCloseTo(0.95, 9);
    expect(rescueChance(0, 0)).toBeCloseTo(0.85, 9);
    expect(rescueChance(0, 10)).toBeCloseTo(0.75, 9);
  });

  it('a distressed seller holds a company less hard, by the same 0.02-per-count shape as flipReluctance', () => {
    expect(distressSaleShift(0)).toBe(0);
    expect(distressSaleShift(10)).toBeCloseTo(0.2, 9);
    expect(distressSaleShift(100)).toBeCloseTo(0.2, 9);
    const w = createWorld(3, SMALL);
    const st = 0;
    const company = Company.forRow(w, st);
    const value = company.value(yearOf(w.q), w.seed);
    if (value > 0) {
      expect(company.saleChanceAt(value, value, 0, 10)).toBeGreaterThan(company.saleChanceAt(value, value, 0, 0));
    }
  });

  it('a rescue counts on the owner\u2019s row, and letting a studio close counts too', () => {
    const w = createWorld(3, SMALL);
    const d = new WorldDraft(w);
    const s = d.studios;
    const group = Array.from({ length: s.size }, (_, i) => i).find((i) => s.get('kind', i) === STUDIO_KINDS.findIndex((k) => k.key === 'group'))!;
    const st = 2;
    s.set('owner', st, group + 1);
    s.set('cash', group, 10000);
    const year = yearOf(w.q);
    rescueStudio(d, st, group, 5, year);
    expect(s.get('ownerRescues', group)).toBe(1);
    expect(s.get('ownerLetClose', group)).toBe(0);
    closeStudio(d, st, year, w.seed, 10, 0);
    expect(s.get('ownerLetClose', group)).toBe(1);
  });
});

describe('the player can close a studio of theirs (game/playeractions.ts CloseCompany)', () => {
  it('closing a solvent studio of yours closes it, with no insolvency needed', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
    g.adminSetPlayer({ cash: 5000 });
    g.perform('company:start:0');
    const s = (g.status() as { companies: { id: number }[] }).companies[0]!.id;
    expect(g.state.studios.get('closed', s)).toBe(0);
    g.perform(`company:close-now:${s}`);
    expect(g.state.studios.get('closed', s)).toBeGreaterThan(0);
    expect(g.state.studios.get('playerOwned', s)).toBe(0);
  });
});

const GROUP_KIND = STUDIO_KINDS.findIndex((k) => k.key === 'group');

/** An NPC-owned studio that owes more than its library will earn, owned by a group that cannot pay the gap, with a positive value so a buyer can bid for it: debt principal with cash in hand. */
function insolventNpcStudio(seed: number) {
  const w = createWorld(seed, SMALL);
  const d = new WorldDraft(w);
  const s = d.studios;
  const group = Array.from({ length: s.size }, (_, i) => i).find((i) => s.get('kind', i) === GROUP_KIND)!;
  const st = 2;
  s.set('owner', st, group + 1);
  s.set('cash', group, 0);
  s.set('library', group, 0);
  s.set('debt', group, 0);
  s.set('library', st, 50);
  s.set('cash', st, 100);
  // Debt just past cash plus everything the studio owns, so it cannot pay (game/insolvency.ts
  // studioShortfall) yet a better owner still bids for it (companies-plan §4.1: a buyer takes
  // the debt with the company, and pays for what its own distribution adds to the holdings).
  // Bug guarded: the old fixture owed 400 more than a 34 library, and sold only because the
  // price ignored the debt the buyer would take on.
  const holdings = Company.forRow(d, st).holdings(yearOf(w.q), w.seed);
  const debt = Math.round(100 + holdings + 20);
  s.set('debt', st, debt);
  s.set('debtDue', st, 2040);
  s.set('debtRate', st, encodeRate(0.05));
  return { w, d, group, st };
}

describe('an NPC-owned insolvency goes through the distressed-sale path (game/yearly.ts)', () => {
  it('sells to the best buyer when the sale chance passes: the studio stays open under new ownership', () => {
    const { w, d, group, st } = insolventNpcStudio(3);
    const year = yearOf(w.q);
    const draw = stream(w.seed, Purpose.companies, st, year, 4).float();
    worldTurn(d, w.seed);
    const after = d.seal();
    const log = after.log.toArray();
    const sold = log.find((e) => e.kind === 'company_sold' && e.data.studio === st);
    expect(sold).toBeDefined();
    // The sale follows the same draw the yearly books used: the draw beats the chance the
    // sale was offered at, recomputed from the sale's own price and value and the seller's
    // own default count. On this seed the draw is 0.890 against a 0.90 chance.
    const price = sold!.data.price as number;
    const value = sold!.data.value as number;
    const seller = sold!.data.seller as number;
    const buyer = sold!.data.buyer as number;
    const chance = Company.forRow(after, st).saleChanceAt(price, value, 0, after.studios.get('debtDefaults', seller));
    expect(draw).toBeLessThan(chance);
    expect(after.studios.get('closed', st)).toBe(0);
    expect(after.studios.get('owner', st)).toBe(buyer + 1);
    expect(after.studios.get('owner', st)).not.toBe(group + 1);
    expect(log.some((e) => e.kind === 'studio_bankrupt' && e.data.studio === st)).toBe(false);
  });

  it('closes when the sale chance fails: the refusal is logged and the lenders take it', () => {
    const { w, d, st } = insolventNpcStudio(49);
    const year = yearOf(w.q);
    const draw = stream(w.seed, Purpose.companies, st, year, 4).float();
    worldTurn(d, w.seed);
    const after = d.seal();
    const log = after.log.toArray();
    const declined = log.find((e) => e.kind === 'company_sale_declined' && e.data.studio === st);
    expect(declined).toBeDefined();
    // The same draw the yearly books used, against the chance the refusal itself logged:
    // on this seed the draw is 0.956 against a 0.90 chance, so the sale is refused.
    expect(draw).toBeGreaterThanOrEqual(declined!.data.chance as number);
    expect(log.some((e) => e.kind === 'studio_bankrupt' && e.data.studio === st)).toBe(true);
    expect(after.studios.get('closed', st)).toBeGreaterThan(0);
    expect(after.studios.get('playerOwned', st)).toBe(0);
  });
});

/** An NPC-owned studio that cannot repay, but whose library is worth more than the gap and whose owner can cover it: affordability holds, so the rescue-chance roll decides. */
function affordableNpcStudio(seed: number) {
  const w = createWorld(seed, SMALL);
  const d = new WorldDraft(w);
  const s = d.studios;
  const group = Array.from({ length: s.size }, (_, i) => i).find((i) => s.get('kind', i) === GROUP_KIND)!;
  const st = 2;
  s.set('owner', st, group + 1);
  s.set('cash', group, 10000);
  s.set('library', st, 5);
  const worth = (5 * (1 - worldBooks(w.seed).libraryDecay)) / worldBooks(w.seed).libraryDecay;
  // Debt past the library's worth by 15: worth paying off, and the owner can cover it.
  expect(worth).toBeGreaterThan(15);
  s.set('cash', st, -(worth + 5 + 10));
  return { w, d, group, st };
}

describe('an NPC owner\u2019s rescue follows its rescue-chance roll (game/yearly.ts)', () => {
  it('rescues when the roll passes, and counts it on the owner\u2019s row', () => {
    const { w, d, group, st } = affordableNpcStudio(3);
    const draw = stream(w.seed, Purpose.companies, st, yearOf(w.q), 1).float();
    // With no rescue history the chance is rescueChance(0, 0); on this seed the draw is
    // 0.233 against 0.85, so the roll passes — asserted against the draw, not the seed.
    expect(draw).toBeLessThan(rescueChance(0, 0));
    worldTurn(d, w.seed);
    const after = d.seal();
    expect(after.log.toArray().some((e) => e.kind === 'company_rescued' && e.data.studio === st)).toBe(true);
    expect(after.studios.get('closed', st)).toBe(0);
    expect(after.studios.get('ownerRescues', group)).toBe(1);
  });

  it('lets it fall when the roll fails, and counts that on the owner\u2019s row', () => {
    const { w, d, group, st } = affordableNpcStudio(6);
    const draw = stream(w.seed, Purpose.companies, st, yearOf(w.q), 1).float();
    // On this seed the draw is 0.921 against 0.85, so the roll fails: no rescue, and with
    // no value to sell the studio closes instead.
    expect(draw).toBeGreaterThanOrEqual(rescueChance(0, 0));
    worldTurn(d, w.seed);
    const after = d.seal();
    const log = after.log.toArray();
    expect(log.some((e) => e.kind === 'company_rescued' && e.data.studio === st)).toBe(false);
    expect(log.some((e) => e.kind === 'studio_bankrupt' && e.data.studio === st)).toBe(true);
    expect(after.studios.get('closed', st)).toBeGreaterThan(0);
    expect(after.studios.get('ownerLetClose', group)).toBe(1);
  });
});
