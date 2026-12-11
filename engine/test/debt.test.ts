/**
 * One shared debt system (game/debt.ts) for people, studios, companies and media groups:
 * history-based credit limits and rates, never flat; borrowing, interest, repayment,
 * bankruptcy, and founding a studio with borrowed cash.
 */
import { describe, expect, it } from 'vitest';
import { kindOnly } from './helpers.ts';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { life, worldTurn } from '../src/game/yearly.ts';
import { slate } from '../src/game/market.ts';
import { borrow, borrowRate, chargeInterest, creditLimit, decodeRate, RATE_MAX, historyFactor, negotiateLoan, negotiateTerm, personProfile, planAcquisitionBorrow, repossess, repay, serviceDebt, writeOffDebt, studioProfile, type DebtProfile } from '../src/game/debt.ts';
import { companyBidUncapped } from '../src/game/company_sale.ts';
import { studioTendencies } from '../src/studio/tendencies.ts';
import { STUDIO_KINDS } from '../src/studio/studios.ts';
import { worldBooks } from '../src/studio/books.ts';
import { familyValue } from '../src/game/franchise_sale.ts';
import { studioFranchiseValue, studioLibraryValue } from '../src/game/company_sale.ts';
import { yearOf } from '../src/game/world.ts';
import { Company } from '../src/game/company.ts';
import { rootOf } from '../src/game/series.ts';

const BASE_RATE = 0.06;

function profile(over: Partial<DebtProfile> = {}): DebtProfile {
  return {
    libraryValue: 20, standing: 60, cashFlow: 5, starYears: 5,
    borrowedTotal: 0, repaidTotal: 0, defaults: 0, bankruptcies: 0, currentDebt: 0,
    ...over,
  };
}

describe('debt formulas', () => {
  it('a clean repayment history borrows more than a defaulted or bankrupt one', () => {
    const clean = profile({ borrowedTotal: 10, repaidTotal: 10 });
    const neverBorrowed = profile();
    const defaulted = profile({ borrowedTotal: 10, repaidTotal: 2, defaults: 2 });
    const bankrupt = profile({ borrowedTotal: 10, repaidTotal: 0, defaults: 1, bankruptcies: 1 });
    expect(historyFactor(clean)).toBeGreaterThan(historyFactor(neverBorrowed));
    expect(creditLimit(clean)).toBeGreaterThan(creditLimit(neverBorrowed));
    expect(creditLimit(defaulted)).toBeLessThan(creditLimit(neverBorrowed));
    expect(creditLimit(bankrupt)).toBeLessThan(creditLimit(defaulted));
    expect(creditLimit(bankrupt)).toBeGreaterThanOrEqual(0);
  });

  it('a clean borrower pays less than a defaulted or bankrupt one, at the same loan', () => {
    const clean = profile({ borrowedTotal: 10, repaidTotal: 10 });
    const defaulted = profile({ borrowedTotal: 10, repaidTotal: 2, defaults: 2 });
    const bankrupt = profile({ borrowedTotal: 10, repaidTotal: 0, bankruptcies: 1 });
    expect(borrowRate(clean, 5, BASE_RATE)).toBeLessThan(borrowRate(profile(), 5, BASE_RATE));
    expect(borrowRate(defaulted, 5, BASE_RATE)).toBeGreaterThan(borrowRate(profile(), 5, BASE_RATE));
    expect(borrowRate(bankrupt, 5, BASE_RATE)).toBeGreaterThan(borrowRate(defaulted, 5, BASE_RATE));
  });

  it('a large loan costs more than a small one, and pushes the limit down for the next loan', () => {
    const p = profile();
    expect(borrowRate(p, 20, BASE_RATE)).toBeGreaterThan(borrowRate(p, 1, BASE_RATE));
    const afterBigLoan = profile({ currentDebt: 20 });
    expect(creditLimit(afterBigLoan)).toBeLessThan(creditLimit(p));
    expect(creditLimit(afterBigLoan)).toBeCloseTo(creditLimit(p) - 20, 9);
  });

  it('standing, library, cash flow and star years all raise the limit', () => {
    expect(creditLimit(profile({ standing: 90 }))).toBeGreaterThan(creditLimit(profile({ standing: 20 })));
    expect(creditLimit(profile({ libraryValue: 100 }))).toBeGreaterThan(creditLimit(profile({ libraryValue: 0 })));
    expect(creditLimit(profile({ cashFlow: 20 }))).toBeGreaterThan(creditLimit(profile({ cashFlow: 0 })));
    expect(creditLimit(profile({ starYears: 20 }))).toBeGreaterThan(creditLimit(profile({ starYears: 0 })));
  });
});

function richGame(seed = 7): Game {
  const g = Game.create({ seed, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
  g.adminSetPlayer({ cash: 50, heat: 80, prestige: 80, affection: 70, craft: 80 });
  return g;
}

describe('player borrowing', () => {
  it('borrows up to the limit, is blocked above it, and repays', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const limit = (g.status() as { creditLimit: number }).creditLimit;
    expect(limit).toBeGreaterThan(1);
    const before = g.status().cash;
    g.perform('borrow', 1);
    expect(g.state.people.get('debt', pid)).toBeCloseTo(1, 9);
    expect(g.status().cash).toBeCloseTo(before + 1, 9);
    expect(() => g.perform('borrow', limit + 100)).toThrow();
    expect(g.state.people.get('debt', pid)).toBeCloseTo(1, 9);
    g.perform('repay', 0.5);
    expect(g.state.people.get('debt', pid)).toBeCloseTo(0.5, 9);
    expect(g.state.people.get('repaidTot', pid)).toBeCloseTo(0.5, 9);
    g.perform('repay', 10);
    expect(g.state.people.get('debt', pid)).toBe(0);
  });

  it('charges interest yearly on borrowed principal, and the debt is paid down from cash flow', () => {
    const g = richGame();
    const pid = g.state.player.id;
    g.perform('borrow', 2);
    expect(g.state.people.get('debtDue', pid)).toBeGreaterThan(0);
    const d = new WorldDraft(g.state);
    life(d, 7);
    expect(d.people.get('interestPaid', pid)).toBeGreaterThan(0);
    // Flush with cash, the yearly service pays the loan down instead of letting it sit.
    expect(d.people.get('debt', pid)).toBeLessThan(2);
    expect(d.people.get('cash', pid)).toBeLessThan(g.state.people.get('cash', pid));
  });

  it('bankruptcy wipes the debt and counts against future borrowing', () => {
    const g = richGame();
    const pid = g.state.player.id;
    g.perform('borrow', 2);
    g.adminSetPlayer({ cash: -1 });
    g.perform('bankruptcy');
    expect(g.state.people.get('debt', pid)).toBe(0);
    expect(g.state.people.get('debtBankrupt', pid)).toBe(1);
    expect(g.state.people.get('cash', pid)).toBe(0);
  });

  it('a player in debt can still found a studio if the borrowed cash covers the cost', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
    const pid = g.state.player.id;
    g.adminSetPlayer({ heat: 85, prestige: 85, affection: 80, craft: 85 });
    // A real track record to borrow against: star years and this year's income.
    g.debugger.patchEntity('people', pid, { leadYears: 30, yIncome: 5 });
    const limit = (g.status() as { creditLimit: number }).creditLimit;
    expect(limit).toBeGreaterThan(20);
    g.perform('borrow', 25);
    expect(g.state.people.get('debt', pid)).toBeCloseTo(25, 9);
    g.perform('company:start:0');
    const companies = (g.status() as { companies: { id: number }[] }).companies;
    expect(companies.length).toBe(1);
    // The debt follows the founder: founding spent the borrowed cash, not the debt.
    expect(g.state.people.get('debt', pid)).toBeCloseTo(25, 9);
    expect(g.state.people.get('cash', pid)).toBeLessThan(25);
  });
});

describe('studios and NPCs borrow on the same system', () => {
  it('a solvent studio borrows in the slate to cover a shortfall, up to its library-backed limit', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    const st = 0;
    d.studios.set('cash', st, -30);
    d.studios.set('library', st, 20);
    const before = d.studios.get('borrowedTot', st);
    slate(d, 7);
    expect(d.studios.get('borrowedTot', st)).toBeGreaterThan(before);
    expect(d.studios.get('debt', st)).toBeGreaterThan(0);
    expect(d.studios.get('cash', st)).toBeGreaterThanOrEqual(-0.001);
  });

  // Internal financing (market.ts slate): a studio under a media group is covered
  // out of the group's cash before it borrows outside, and only the remainder is
  // borrowed. The group's cash is the constraint — a broke group covers nothing.
  it('a subsidiary short of cash is covered by its rich media-group parent before borrowing outside', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    const st = 0;
    const group = Array.from({ length: d.studios.size }, (_, i) => i).find((i) => d.studios.get('kind', i) === STUDIO_KINDS.findIndex((k) => k.key === 'group'))!;
    expect(group).toBeGreaterThanOrEqual(0);
    // No other studio may draw on the group first: keep every other cash non-negative.
    for (let i = 0; i < d.studios.size; i++) if (i !== st && d.studios.get('cash', i) < 0) d.studios.set('cash', i, 50);
    d.studios.set('owner', st, group + 1);
    d.studios.set('cash', st, -30);
    d.studios.set('library', st, 20);
    d.studios.set('cash', group, 100);
    const before = d.studios.get('borrowedTot', st);
    slate(d, 7);
    expect(d.studios.get('cash', group)).toBeCloseTo(70, 6);
    expect(d.studios.get('borrowedTot', st)).toBeCloseTo(before, 6);
    expect(d.studios.get('cash', st)).toBeGreaterThanOrEqual(-0.001);
    const covered = d.seal().log.toArray().find((e) => e.kind === 'group_covered' && e.data.studio === st);
    expect(covered?.data.group).toBe(group);
    expect(covered?.data.amount).toBeCloseTo(30, 6);
  });

  it('a subsidiary borrows only the remainder when its media-group parent can cover just part', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    const st = 0;
    const group = Array.from({ length: d.studios.size }, (_, i) => i).find((i) => d.studios.get('kind', i) === STUDIO_KINDS.findIndex((k) => k.key === 'group'))!;
    expect(group).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < d.studios.size; i++) if (i !== st && d.studios.get('cash', i) < 0) d.studios.set('cash', i, 50);
    d.studios.set('owner', st, group + 1);
    d.studios.set('cash', st, -30);
    d.studios.set('library', st, 20);
    d.studios.set('cash', group, 10);
    const before = d.studios.get('borrowedTot', st);
    slate(d, 7);
    expect(d.studios.get('cash', group)).toBeCloseTo(0, 6);
    const borrowed = d.studios.get('borrowedTot', st) - before;
    expect(borrowed).toBeGreaterThan(19);
    expect(borrowed).toBeLessThan(21);
    expect(d.studios.get('cash', st)).toBeGreaterThanOrEqual(-0.001);
    const covered = d.seal().log.toArray().find((e) => e.kind === 'group_covered' && e.data.studio === st);
    expect(covered?.data.amount).toBeCloseTo(10, 6);
  });

  it('a subsidiary borrows the whole shortfall when its media-group parent is broke', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    const st = 0;
    const group = Array.from({ length: d.studios.size }, (_, i) => i).find((i) => d.studios.get('kind', i) === STUDIO_KINDS.findIndex((k) => k.key === 'group'))!;
    expect(group).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < d.studios.size; i++) if (i !== st && d.studios.get('cash', i) < 0) d.studios.set('cash', i, 50);
    d.studios.set('owner', st, group + 1);
    d.studios.set('cash', st, -30);
    d.studios.set('library', st, 20);
    d.studios.set('cash', group, 0);
    const before = d.studios.get('borrowedTot', st);
    slate(d, 7);
    const borrowed = d.studios.get('borrowedTot', st) - before;
    expect(borrowed).toBeGreaterThan(29);
    expect(borrowed).toBeLessThan(31);
    expect(d.studios.get('cash', st)).toBeGreaterThanOrEqual(-0.001);
    expect(d.seal().log.toArray().some((e) => e.kind === 'group_covered' && e.data.studio === st)).toBe(false);
  });

  it('a studio with a borrowed principal pays interest on it in the yearly books', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    const st = 0;
    d.studios.set('cash', st, 50);
    d.studios.set('library', st, 20);
    d.studios.set('debt', st, 10);
    d.studios.set('borrowedTot', st, 10);
    const prof = studioProfile(d, st, 2032, 7);
    expect(creditLimit(prof)).toBeGreaterThanOrEqual(0);
    worldTurn(d, 7);
    expect(d.studios.get('interestPaid', st)).toBeGreaterThan(0);
  });

  // Guards the old two-test bust: a principal above the library's worth busted the studio
  // and wiped its cash even when that cash covered the principal. Solvency is one net test.
  it('a studio whose cash covers its principal is not busted, however small its library', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    const st = 0;
    const floor = Company.forRow(d, st).operatingFloor;
    expect(floor).toBeGreaterThan(4);
    const year = yearOf(g.state.q);
    // Cash at the operating floor: nothing above the reserve, so no sweep and no payout.
    d.studios.set('cash', st, floor);
    d.studios.set('library', st, 0.01);
    d.studios.set('debt', st, floor / 4);
    d.studios.set('borrowedTot', st, floor / 4);
    d.studios.set('debtDue', st, year + 10);
    worldTurn(d, 7);
    expect(d.studios.get('cash', st)).toBeGreaterThan(0);
    // Not busted: still open, no default on its record. Lenders come before dividends now
    // (yearly.ts DEBT_SERVICE_RESERVE_FRACTION), so cash above a quarter of the reserve
    // repays the principal instead of the loan sitting untouched.
    expect(d.studios.get('closed', st)).toBe(0);
    expect(d.studios.get('debtDefaults', st)).toBe(0);
    expect(d.studios.get('debt', st)).toBeLessThan(floor / 4);
  });

    it('an NPC person in trouble borrows to cover the shortfall', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    // A working actor with standing but no cash: pick one with heat, set them broke.
    let npc = -1;
    for (let i = 0; i < d.people.size; i++) {
      if (i !== g.state.player.id && d.people.get('heat', i) > 40 && d.people.get('flags', i) === 1) { npc = i; break; }
    }
    expect(npc).toBeGreaterThanOrEqual(0);
    d.people.set('cash', npc, -1);
    d.people.set('yIncome', npc, 0);
    life(d, 7);
    expect(d.people.get('borrowedTot', npc)).toBeGreaterThan(0);
    expect(d.people.get('debt', npc)).toBeGreaterThan(0);
  });

  it('repaying through the shared path records the history', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    const pid = g.state.player.id;
    d.people.set('cash', pid, 10);
    d.people.set('debt', pid, 4);
    d.people.set('borrowedTot', pid, 4);
    const paid = repay(d, 'person', pid, 3);
    expect(paid).toBeCloseTo(3, 9);
    expect(d.people.get('debt', pid)).toBeCloseTo(1, 9);
    expect(d.people.get('repaidTot', pid)).toBeCloseTo(3, 9);
    // Repaying more than owed pays only what is owed.
    expect(repay(d, 'person', pid, 99)).toBeCloseTo(1, 9);
    expect(d.people.get('debt', pid)).toBe(0);
  });
});

describe('loan terms and scheduled repayment', () => {
  it('every loan is negotiated with a pay-by year: bigger loans and clean records get longer', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const year = yearOf(g.state.q);
    const prof = personProfile(g.state, pid, year, 7, pid);
    expect(negotiateTerm(prof, 1).years).toBeGreaterThanOrEqual(5);
    expect(negotiateTerm(prof, 1).years).toBeLessThanOrEqual(20);
    expect(negotiateTerm(prof, 20).years).toBeGreaterThanOrEqual(negotiateTerm(prof, 1).years);
    expect(negotiateTerm({ ...prof, borrowedTotal: 10, repaidTotal: 10 }, 5).years)
      .toBeGreaterThanOrEqual(negotiateTerm({ ...prof, defaults: 2 }, 5).years);
    g.perform('borrow', 2);
    const due = g.state.people.get('debtDue', pid);
    expect(due).toBeGreaterThanOrEqual(year + 5);
    expect(due).toBeLessThanOrEqual(year + 20);
    // Borrowing more extends the term, never shortens it.
    g.perform('borrow', 0.5);
    expect(g.state.people.get('debtDue', pid)).toBeGreaterThanOrEqual(due);
    g.perform('repay', 2.5);
    expect(g.state.people.get('debt', pid)).toBe(0);
    expect(g.state.people.get('debtDue', pid)).toBe(0);
  });

  it('a loan\u2019s term and rate are fixed together at borrowing time', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const year = yearOf(g.state.q);
    const prof = personProfile(g.state, pid, year, 7, pid);
    const loan = negotiateLoan(prof, 2, worldBooks(7).interest, year);
    g.perform('borrow', 2);
    // Both numbers are stored on the loan, agreed in the one negotiateLoan call.
    expect(g.state.people.get('debtDue', pid)).toBe(loan.due);
    expect(decodeRate(g.state.people.get('debtRate', pid))).toBeCloseTo(loan.rate, 2);
    // Then the borrower's history gets much worse — and the loan does not move with it.
    g.debugger.patchEntity('people', pid, { heat: 10, prestige: 10, affection: 5, debtDefaults: 2 });
    const worse = personProfile(g.state, pid, year, 7, pid);
    expect(borrowRate(worse, 2, worldBooks(7).interest)).toBeGreaterThan(loan.rate);
    const d = new WorldDraft(g.state);
    d.people.set('cash', pid, 1);
    const res = serviceDebt(d, 'person', pid, () => worse, worldBooks(7).interest, year, 7, 0, pid);
    expect(res.renegotiated).toBe(false);
    expect(res.repossessed).toBe(false);
    // The term is the agreed one, and the interest is the agreed rate — not the worse
    // rate the borrower's new history would negotiate.
    expect(d.people.get('debtDue', pid)).toBe(loan.due);
    expect(decodeRate(d.people.get('debtRate', pid))).toBeCloseTo(loan.rate, 2);
    expect(d.people.get('interestPaid', pid)).toBeCloseTo(2 * loan.rate, 2);
    expect(d.people.get('debt', pid)).toBeLessThan(2);
  });

  it('borrowing $11.7M and holding it for a career costs more in interest than the principal: no cap', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    // The Disney run's loan: $11.7M borrowed, never repaid, 60+ years of interest.
    // 2026-12-07: the 1x interest cap is removed — the fix for a $34.3M interest bill on
    // an $11.7M loan is scheduled repayment, repossession and the pay-by term, not a cap,
    // so a loan held long enough now costs more than its principal, as it should.
    d.people.set('debt', pid, 11.7);
    d.people.set('borrowedTot', pid, 11.7);
    // Cash for every year's interest: a borrower who pays it keeps the principal where it is (no compounding).
    d.people.set('cash', pid, 1000);
    const prof = personProfile(d, pid, 2032, 7, pid);
    const rate = borrowRate({ ...prof, currentDebt: 11.7 }, 11.7, BASE_RATE);
    for (let y = 0; y < 65; y++) chargeInterest(d, 'person', pid, () => prof, BASE_RATE);
    // Yearly interest on the outstanding principal at the agreed rate, every year, no ceiling.
    expect(d.people.get('interestPaid', pid)).toBeCloseTo(65 * 11.7 * rate, 2);
    expect(d.people.get('interestPaid', pid)).toBeGreaterThan(11.7);
    expect(d.people.get('debt', pid)).toBeCloseTo(11.7, 3);
  });

  // Guards user 2026-12-09: interest was simple. Unpaid interest went to an overdraft that earned
  // nothing, so a borrower with no cash paid the same interest every year on the same principal.
  it('interest the borrower cannot pay joins the loan and compounds', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    d.people.set('cash', pid, 0);
    d.people.set('debt', pid, 10);
    d.people.set('borrowedTot', pid, 10);
    const prof = personProfile(d, pid, 2032, 7, pid);
    const rate = borrowRate({ ...prof, currentDebt: 10 }, 10, BASE_RATE);
    for (let y = 0; y < 3; y++) chargeInterest(d, 'person', pid, () => prof, BASE_RATE);
    expect(d.people.get('debt', pid)).toBeCloseTo(10 * (1 + rate) ** 3, 3);
    expect(d.people.get('cash', pid)).toBe(0);
    expect(d.people.get('borrowedTot', pid)).toBeCloseTo(10 * (1 + rate) ** 3, 3);
    // With cash on hand, the interest is paid and the loan stays where it was.
    d.people.set('cash', pid, 100);
    const before = d.people.get('debt', pid);
    chargeInterest(d, 'person', pid, () => prof, BASE_RATE);
    expect(d.people.get('debt', pid)).toBeCloseTo(before, 5);
  });

  it('rate and term vary by borrower: a clean high-standing borrower pays less, for longer, than a defaulted low-standing one', () => {
    // Exact formulas (game/debt.ts):
    //   rate = baseRate × (1 + 0.5×utilisation + 0.5×defaults + 1.5×bankruptcies
    //                     + latePaymentRateAdd − 0.2×clean − 0.2×standing/100),
    //          clamped to [RATE_MIN, RATE_MAX]; utilisation = amount / (creditLimit + currentDebt);
    //          clean = 1 when borrowed > 0 and repaid/borrowed ≥ 0.9.
    //   years = clamp(5 + round(10×utilisation) + 5×clean − 2×defaults − 4×bankruptcies, 5, 20).
    //   negotiateLoan agrees rate and term together at borrowing time; borrow() stores both.
    const clean = profile({ borrowedTotal: 10, repaidTotal: 10, standing: 90 });
    const defaulted = profile({ borrowedTotal: 10, repaidTotal: 2, standing: 20, defaults: 2, bankruptcies: 1 });
    const cleanRate = borrowRate(clean, 5, BASE_RATE);
    const defaultedRate = borrowRate(defaulted, 5, BASE_RATE);
    expect(cleanRate).toBeLessThan(defaultedRate);
    expect(cleanRate).toBeCloseTo(0.04, 2);
    // Two defaults and a bankruptcy: the steepened punishment puts it at the distressed ceiling.
    expect(defaultedRate).toBe(RATE_MAX);
    expect(negotiateTerm(clean, 5).years).toBe(11);
    expect(negotiateTerm(defaulted, 5).years).toBe(7);
    // The same pair, agreed together in one negotiateLoan call.
    const year = 2032;
    const cleanLoan = negotiateLoan(clean, 5, BASE_RATE, year);
    const defaultedLoan = negotiateLoan(defaulted, 5, BASE_RATE, year);
    expect(cleanLoan.rate).toBe(cleanRate);
    expect(defaultedLoan.rate).toBe(defaultedRate);
    expect(cleanLoan.years).toBeGreaterThan(defaultedLoan.years);
    expect(cleanLoan.due).toBe(year + cleanLoan.years);
    expect(defaultedLoan.due).toBe(year + defaultedLoan.years);
    // The other inputs move the same formulas: a bigger library lowers the rate (more
    // limit, less utilisation), a bigger loan raises it.
    expect(borrowRate(profile({ libraryValue: 100, borrowedTotal: 10, repaidTotal: 10, standing: 90 }), 5, BASE_RATE))
      .toBeLessThan(cleanRate);
    expect(borrowRate(clean, 20, BASE_RATE)).toBeGreaterThan(borrowRate(clean, 1, BASE_RATE));
  });

  it('a loan paid on schedule meets its slice, misses nothing, and keeps its term', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    d.people.set('cash', pid, 3);
    d.people.set('debt', pid, 10);
    d.people.set('borrowedTot', pid, 10);
    d.people.set('debtDue', pid, year + 10);
    const res = serviceDebt(d, 'person', pid, () => personProfile(d, pid, year, 7, pid), BASE_RATE, year, 7, 0, pid);
    expect(res.missed).toBe(0);
    expect(res.renegotiated).toBe(false);
    expect(res.repossessed).toBe(false);
    expect(d.people.get('debt', pid)).toBeGreaterThan(7);
    expect(d.people.get('debt', pid)).toBeLessThan(9);
    expect(d.people.get('debtDue', pid)).toBe(year + 10);
    expect(d.people.get('debtMissed', pid)).toBe(0);
  });

  it('a first missed payment renegotiates the term once; a second one repossesses', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    d.people.set('cash', pid, 0);
    d.people.set('debt', pid, 5);
    d.people.set('borrowedTot', pid, 5);
    d.people.set('debtDue', pid, year + 10);
    const first = serviceDebt(d, 'person', pid, () => personProfile(d, pid, year, 7, pid), BASE_RATE, year, 7, 0, pid);
    expect(first.missed).toBe(1);
    expect(first.renegotiated).toBe(true);
    expect(first.repossessed).toBe(false);
    expect(d.people.get('debtDue', pid)).toBe(year + 13);
    // No cash, so the year's interest joined the loan (compounding, 2026-12-09).
    expect(d.people.get('debt', pid)).toBeCloseTo(5 + d.people.get('interestPaid', pid), 5);
    const second = serviceDebt(d, 'person', pid, () => personProfile(d, pid, year, 7, pid), BASE_RATE, year, 7, 0, pid);
    expect(second.missed).toBe(2);
    expect(second.repossessed).toBe(true);
    // Nothing to seize, so the whole debt is written off as a default and a bankruptcy.
    expect(d.people.get('debt', pid)).toBe(0);
    expect(d.people.get('debtDefaults', pid)).toBe(1);
    expect(d.people.get('debtBankrupt', pid)).toBe(1);
    const kinds = d.seal().log.toArray().map((e) => e.kind);
    expect(kinds).toContain('debt_renegotiated');
    expect(kinds).toContain('debt_repossessed');
  });

  it('the pay-by year arriving with debt still outstanding repossesses at once', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    d.people.set('cash', pid, 0);
    d.people.set('debt', pid, 5);
    d.people.set('borrowedTot', pid, 5);
    d.people.set('debtDue', pid, year);
    life(d, 7);
    expect(d.people.get('debt', pid)).toBe(0);
    expect(d.people.get('debtDefaults', pid)).toBeGreaterThanOrEqual(1);
    expect(d.seal().log.toArray().map((e) => e.kind)).toContain('debt_repossessed');
  });
});

describe('repossession takes the smallest assets first, and only enough to cover the debt', () => {
  function ownedFranchises(d: WorldDraft, _pid: number, n: number): number[] {
    const year = yearOf(d.field('q'));
    const out: number[] = [];
    for (let k = 0; k < d.franchises.count && out.length < n; k++) {
      if (d.franchises.get('alive', k) === 1 && familyValue(d, k, year) > 0.5) {
        d.franchises.set('playerOwned', k, 1);
        out.push(k);
      }
    }
    return out;
  }

  it('a default with small and large franchises loses the small ones and keeps the large one', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    const owned = ownedFranchises(d, pid, 3);
    expect(owned.length).toBe(3);
    const valued = owned.map((k) => ({ k, v: familyValue(d, k, year) })).sort((a, b) => a.v - b.v);
    const [small, mid, large] = valued as [{ k: number; v: number }, { k: number; v: number }, { k: number; v: number }];
    // The debt is exactly what the two smallest cover: they go, the large one stays.
    const debt = small.v + mid.v;
    d.people.set('debt', pid, debt);
    d.people.set('borrowedTot', pid, debt);
    const out = repossess(d, 'person', pid, year, 7, pid);
    expect(out.covered).toBeCloseTo(debt, 3);
    expect(out.writtenOff).toBe(0);
    expect(out.franchisesLost).toBe(2);
    expect(d.franchises.get('playerOwned', small.k)).toBe(0);
    expect(d.franchises.get('playerOwned', mid.k)).toBe(0);
    expect(d.franchises.get('playerOwned', large.k)).toBe(1);
    expect(d.people.get('debt', pid)).toBe(0);
  });

  // Guards a pay-by year that rolled forward forever: a small top-up used to move the whole
  // pool's due date to the new loan's term, so a borrower could keep a big debt from ever
  // coming due by borrowing a little each year. The due year now blends balance-weighted.
  // Guards a bust on an overdraft alone that left no mark: writeOffDebt counted only borrowed
  // principal, so a studio or player who went under on spending past zero kept a clean record.
  it('writing off an overdraft alone counts as a default and a bankruptcy', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    d.people.set('debt', pid, 0);
    d.people.set('cash', pid, -3);
    const before = d.people.get('debtBankrupt', pid);
    expect(writeOffDebt(d, 'person', pid)).toBeCloseTo(3, 6);
    expect(d.people.get('cash', pid)).toBeCloseTo(0, 6);
    expect(d.people.get('debtBankrupt', pid)).toBe(before + 1);
    // Nothing owed: nothing to write off, and nothing on the record.
    expect(writeOffDebt(d, 'person', pid)).toBe(0);
    expect(d.people.get('debtBankrupt', pid)).toBe(before + 1);
  });

  it('a small top-up moves the pay-by year a little, never the whole pool to a fresh term', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    borrow(d, 'person', pid, 10, { year, years: 5, rate: 0.06 });
    expect(d.people.get('debtDue', pid)).toBe(year + 5);
    borrow(d, 'person', pid, 0.1, { year, years: 15, rate: 0.06 });
    const due = d.people.get('debtDue', pid);
    expect(due).toBeGreaterThanOrEqual(year + 5);
    expect(due).toBeLessThanOrEqual(year + 6);
    // A shorter new loan never brings the old money's date forward.
    borrow(d, 'person', pid, 50, { year, years: 1, rate: 0.06 });
    expect(d.people.get('debtDue', pid)).toBe(due);
  });

  // Guards a player's studio whose loan events named nobody: history shows only events that
  // name the player, so its interest, repayments and missed payments never reached them.
  it('a studio the player owns names the player on its debt events', () => {
    const g = richGame();
    const pid = g.state.player.id;
    g.perform('company:start:0');
    const s = (g.status() as { companies: { id: number }[] }).companies[0]!.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    borrow(d, 'studio', s, 5, { year, years: 5, rate: 0.06 });
    d.studios.set('cash', s, 100);
    serviceDebt(d, 'studio', s, () => studioProfile(d, s, year, 7), worldBooks(7).interest, year, 7, 0, pid);
    const mine = d.seal().log.toArray().filter((e) => (e.kind === 'interest' || e.kind === 'repaid') && e.data.studio === s);
    expect(mine.map((e) => e.kind).sort()).toEqual(['interest', 'repaid']);
    for (const e of mine) expect(e.actors).toEqual([pid]);
  });

  it('a default repossesses a studio the player owns, subtree included', () => {
    const g = richGame();
    const pid = g.state.player.id;
    g.perform('company:start:0');
    const companies = (g.status() as { companies: { id: number }[] }).companies;
    expect(companies.length).toBe(1);
    const s = companies[0]!.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    d.studios.set('library', s, 20);
    const value = studioLibraryValue(d, s, 7) + studioFranchiseValue(d, s, year);
    expect(value).toBeGreaterThan(0);
    d.people.set('debt', pid, value);
    d.people.set('borrowedTot', pid, value);
    const out = repossess(d, 'person', pid, year, 7, pid);
    expect(out.companiesLost).toBe(1);
    expect(out.writtenOff).toBeCloseTo(0, 3);
    expect(d.studios.get('playerOwned', s)).toBe(0);
    expect(d.studios.get('owner', s)).toBe(0);
    expect(d.people.get('debt', pid)).toBe(0);
  });

  // Guards a double count: a franchise the player owns that their own studio holds is inside
  // that studio's value, so it must not be added to their credit a second time.
  it("a franchise the player's own studio holds counts once in their credit", () => {
    const g = richGame();
    const pid = g.state.player.id;
    g.perform('company:start:0');
    const s = (g.status() as { companies: { id: number }[] }).companies[0]!.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    let k = -1;
    for (let j = 0; j < d.franchises.count; j++) {
      if (rootOf(d, j) === j && familyValue(d, j, year) > 0.5) { k = j; break; }
    }
    expect(k).toBeGreaterThanOrEqual(0);
    d.franchises.set('studio', k, s);
    d.franchises.set('playerOwned', k, 1);
    const own = studioLibraryValue(d, s, 7) + studioFranchiseValue(d, s, year);
    let others = 0;
    for (let j = 0; j < d.franchises.count; j++) {
      if (j !== k && d.franchises.get('playerOwned', j) === 1 && d.franchises.get('studio', j) !== s) others += familyValue(d, j, year);
    }
    expect(personProfile(d, pid, year, 7, pid).libraryValue).toBeCloseTo(own + others, 6);
  });

    it('a studio in default loses slices of its own library, not the whole library', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    const st = 0;
    d.studios.set('library', st, 20);
    d.studios.set('debt', st, 2);
    d.studios.set('borrowedTot', st, 2);
    const before = d.studios.get('library', st);
    const out = repossess(d, 'studio', st, year, 7, -1);
    expect(out.covered).toBeCloseTo(2, 3);
    expect(out.libraryTaken).toBeCloseTo(2, 3);
    expect(out.writtenOff).toBe(0);
    expect(d.studios.get('library', st)).toBeGreaterThan(0);
    expect(d.studios.get('library', st)).toBeLessThan(before);
    expect(d.studios.get('debt', st)).toBe(0);
  });

  it("a studio's payout goes to its owner's debt before it reaches their cash", () => {
    const g = richGame();
    const pid = g.state.player.id;
    g.perform('company:start:0');
    const s = (g.status() as { companies: { id: number }[] }).companies[0]!.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    d.people.set('debt', pid, 5);
    d.people.set('borrowedTot', pid, 5);
    d.people.set('debtDue', pid, year + 10);
    d.studios.set('cash', s, 100);
    d.studios.set('library', s, 20);
    worldTurn(d, 7);
    // The payout was more than the $5M owed: the debt is gone and the rest reached cash.
    expect(d.people.get('debt', pid)).toBe(0);
    expect(d.people.get('repaidTot', pid)).toBeCloseTo(5, 3);
  });
});

// A studio buying another company on credit (game/debt.ts planAcquisitionBorrow): the
// hard caps first, then the feature-vector score against the buyer's goal.
describe('acquisition borrowing is scored and capped', () => {
  function table(init: Record<number, Record<string, number>> = {}) {
    const rows = new Map<number, Record<string, number>>(Object.entries(init).map(([k, v]) => [Number(k), { ...v }]));
    let count = rows.size ? Math.max(...rows.keys()) + 1 : 0;
    return {
      rows,
      get count() { return count; },
      get(col: string, k: number) { return rows.get(k)?.[col] ?? 0; },
      set(col: string, k: number, v: number) { (rows.get(k) ?? rows.set(k, {}).get(k)!)[col] = v; },
      add() { const id = count; count++; rows.set(id, {}); return id; },
    };
  }

  // Buyer 0 is a blockbuster machine (goal: growth) with a big library, so its credit
  // limit and its debt-service cover are both large; target 1 is a mid-major with one
  // franchise. Only the columns the plan reads are set; the rest read as 0.
  function acqWorld(opts: { buyerCash?: number; buyerLibrary?: number; buyerUsualResult?: number; targetCash?: number; targetUsualRoi?: number; acqYear?: number; extraFranchise?: boolean } = {}) {
    const frInit: Record<number, Record<string, number>> = {
      0: { studio: 1, parent: 0, installments: 4, audience: 75, indisp: 60, lastYear: 2040, trailing: 20, playerOwned: 0, alive: 1 },
    };
    if (opts.extraFranchise) frInit[1] = { studio: 0, parent: 0, installments: 2, audience: 70, indisp: 50, lastYear: 2040, trailing: 5000, playerOwned: 0, alive: 1 };
    const franchises = table(frInit);
    const studios = table({
      0: { kind: 3, cash: opts.buyerCash ?? 100, library: opts.buyerLibrary ?? 5000, playerOwned: 1, owner: 0, usualResult: opts.buyerUsualResult ?? 0, acqYear: opts.acqYear ?? 0 },
      1: { kind: 1, cash: opts.targetCash ?? 100, library: 10, playerOwned: 0, owner: 0, usualRoi: opts.targetUsualRoi ?? 2 },
      2: { kind: 0, cash: 5, library: 0, playerOwned: 0, owner: 0 },
    });
    const people = table({ 9: { cash: 100000 } });
    const events: Array<{ kind: string; data: Record<string, unknown> }> = [];
    return {
      franchises, studios, people, events,
      emit(kind: string, _actors: number[], data: Record<string, unknown>) { events.push({ kind, data }); return events.length; },
    };
  }

  /** A seed where buyer 0's gain on target 1 is at least 1.2, and one where it is just above 1.1. */
  function seedWhereGain(min: number, max = 99): number {
    for (let seed = 1; seed < 2000; seed++) {
      const bt = studioTendencies(seed, kindOnly(3), 0);
      const ht = studioTendencies(seed, kindOnly(1), 1);
      const gain = (bt.distributionLeverage * Math.pow(bt.marketingPush, 0.25)) / (ht.distributionLeverage * Math.pow(ht.marketingPush, 0.25));
      if (gain >= min && gain < max) return seed;
    }
    throw new Error('no such seed');
  }

  it('a good deal is planned: the amount is the shortfall, and the score clears the threshold', () => {
    const w = acqWorld();
    const seed = seedWhereGain(1.2);
    const price = companyBidUncapped(w, 1, 2041, 0, seed);
    expect(price).toBeGreaterThan(100);
    const plan = planAcquisitionBorrow(w, 0, 1, 2041, seed, BASE_RATE);
    expect(plan.allowed).toBe(true);
    expect(plan.reason).toBe('ok');
    expect(plan.goal).toBe('growth');
    expect(plan.amount).toBeCloseTo(price - 100, 3);
    expect(plan.score).toBeGreaterThanOrEqual(0.30);
  });

  it('gain below 1.1 refuses to borrow, whatever the cash', () => {
    const w = acqWorld();
    let seed = 1;
    for (let s = 1; s < 500; s++) {
      const bt = studioTendencies(s, kindOnly(3), 0);
      const ht = studioTendencies(s, kindOnly(1), 1);
      if ((bt.distributionLeverage * Math.pow(bt.marketingPush, 0.25)) / (ht.distributionLeverage * Math.pow(ht.marketingPush, 0.25)) < 1.05) { seed = s; break; }
    }
    expect(companyBidUncapped(w, 1, 2041, 0, seed)).toBe(0);
    const plan = planAcquisitionBorrow(w, 0, 1, 2041, seed, BASE_RATE);
    expect(plan.allowed).toBe(false);
    expect(plan.reason).toBe('gain below 1.1');
    expect(plan.amount).toBe(0);
  });

  it('utilisation over 50% refuses: a studio with almost no credit cannot borrow a big shortfall', () => {
    const w = acqWorld({ buyerCash: 0, buyerLibrary: 0 });
    const seed = seedWhereGain(1.2);
    const plan = planAcquisitionBorrow(w, 0, 1, 2041, seed, BASE_RATE);
    expect(plan.allowed).toBe(false);
    expect(plan.reason).toBe('utilisation would exceed 50%');
    expect(plan.amount).toBe(0);
  });

  it('a second acquisition borrow in the same year is refused', () => {
    const w = acqWorld({ acqYear: 2041 });
    const seed = seedWhereGain(1.2);
    const plan = planAcquisitionBorrow(w, 0, 1, 2041, seed, BASE_RATE);
    expect(plan.allowed).toBe(false);
    expect(plan.reason).toBe('already borrowed for an acquisition this year');
  });

  it('debt service not covered by library plus film profit refuses, even with credit headroom', () => {
    // The buyer's credit comes from a franchise, not from library cash flow, so its
    // library income is 0 and its usual film profit is 0: nothing covers the service.
    const w = acqWorld({ buyerCash: 0, buyerLibrary: 0, extraFranchise: true });
    const seed = seedWhereGain(1.2);
    const plan = planAcquisitionBorrow(w, 0, 1, 2041, seed, BASE_RATE);
    expect(plan.allowed).toBe(false);
    expect(plan.reason).toBe('debt service not covered by library plus film profit');
  });

  it('a low score refuses even when every hard cap passes', () => {
    // Gain just above 1.1, no cash in hand, a target whose films lose money: the caps
    // pass, the score does not.
    const w = acqWorld({ buyerCash: 0, targetUsualRoi: 0.5 });
    const seed = seedWhereGain(1.1, 1.15);
    const plan = planAcquisitionBorrow(w, 0, 1, 2041, seed, BASE_RATE);
    expect(plan.allowed).toBe(false);
    expect(plan.reason).toBe('score below threshold');
    expect(plan.score).toBeLessThan(0.30);
  });

  it('cash covering the price needs no borrow at all', () => {
    const w = acqWorld({ buyerCash: 100000 });
    const seed = seedWhereGain(1.2);
    const plan = planAcquisitionBorrow(w, 0, 1, 2041, seed, BASE_RATE);
    expect(plan.allowed).toBe(false);
    expect(plan.reason).toBe('cash covers it');
    expect(plan.amount).toBe(0);
  });
});


