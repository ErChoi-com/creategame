/**
 * Property tests on the pure money formulas: the debt system (game/debt.ts, studio-economy-plan §6) and a
 * company's sale chance (game/company.ts). Each rule is checked on 200 generated profiles, not three examples.
 */
import { describe, expect, it } from 'vitest';
import type { Rng } from '../src/core/rng.ts';
import { borrowRate, creditLimit, decodeRate, encodeRate, historyFactor, negotiateLoan, type DebtProfile } from '../src/game/debt.ts';
import { saleChance } from '../src/game/company.ts';
import { bounded, metamorphic, monotonic, postcondition, roundTrip } from './properties.ts';

/** A profile anywhere in the real domain: money $M, counts >= 0, standing 0-100, some with no history at all. */
function profile(r: Rng): DebtProfile {
  const borrowedTotal = r.chance(0.3) ? 0 : r.uniform(0, 200);
  return {
    libraryValue: r.chance(0.5) ? 0 : r.uniform(0, 2000), standing: r.uniform(0, 100), cashFlow: r.uniform(-20, 150),
    starYears: r.int(0, 40), borrowedTotal, repaidTotal: r.uniform(0, borrowedTotal * 1.1), defaults: r.int(0, 4),
    bankruptcies: r.int(0, 2), currentDebt: r.chance(0.5) ? 0 : r.uniform(0, 300), latePayments: r.int(0, 6),
  };
}
const loan = (r: Rng) => ({ p: profile(r), amount: r.uniform(0, 500), base: r.uniform(0.04, 0.09) });

describe('debt formulas hold for every profile', () => {
  it('a credit limit is never negative', () => {
    bounded(creditLimit, profile, { lo: () => 0 });
  });

  it('the history factor stays within 0.1-1.25', () => {
    bounded(historyFactor, profile, { lo: () => 0.1, hi: () => 1.25 });
  });

  it('a yearly rate stays within 3%-30%', () => {
    bounded((x: ReturnType<typeof loan>) => borrowRate(x.p, x.amount, x.base), loan, { lo: () => 0.03, hi: () => 0.3 });
  });

  it('a bigger library never lowers the limit', () => {
    monotonic(creditLimit, (r) => { const p = profile(r); return [p, { ...p, libraryValue: p.libraryValue + r.uniform(0, 500) }] as const; });
  });

  it('a bigger loan never gets a lower rate', () => {
    monotonic((x: ReturnType<typeof loan>) => borrowRate(x.p, x.amount, x.base), (r) => {
      const a = loan(r);
      return [a, { ...a, amount: a.amount + r.uniform(0, 200) }] as const;
    });
  });

  it('a default on the record never raises the limit', () => {
    metamorphic(creditLimit, profile, { change: (p) => ({ ...p, defaults: p.defaults + 1 }), expect: (before, after) => after <= before });
  });

  it('a stored rate reads back within half its 0.002 step', () => {
    roundTrip(encodeRate, decodeRate, (r) => r.uniform(0.03, 0.3), { eq: (back, x) => Math.abs(back - x) <= 1 / 1000 + 1e-12 });
  });

  it('a negotiated loan is due after it starts, at a rate that can be stored', () => {
    postcondition((x: ReturnType<typeof loan> & { year: number }) => negotiateLoan(x.p, x.amount, x.base, x.year),
      (r) => ({ ...loan(r), year: r.int(1960, 2060) }),
      (x, out) => {
        expect(out.due).toBeGreaterThan(x.year);
        expect(out.rate).toBeGreaterThanOrEqual(0.03);
        expect(out.rate).toBeLessThanOrEqual(0.3);
      });
  });
});

describe('a company sale chance', () => {
  const offer = (r: Rng) => ({ price: r.uniform(-50, 3000), value: r.chance(0.1) ? 0 : r.uniform(0, 2000), reluctance: r.uniform(0, 1) });
  type Offer = ReturnType<typeof offer>;
  const chance = (x: Offer) => saleChance(x.price, x.value, x.reluctance);

  it('is a probability', () => {
    bounded(chance, offer, { lo: () => 0, hi: () => 1 });
  });

  it('never falls as the price rises', () => {
    monotonic(chance, (r) => { const a = offer(r); return [a, { ...a, price: a.price + r.uniform(0, 1000) }] as const; });
  });

  it('never rises as the owner grows more reluctant', () => {
    metamorphic(chance, offer, { change: (x) => ({ ...x, reluctance: Math.min(1, x.reluctance + 0.2) }), expect: (before, after) => after <= before });
  });
});
