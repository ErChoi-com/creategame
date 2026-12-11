/**
 * One shared debt system for every entity that can owe money — a person, a studio, a
 * company, a media group — instead of a player-only action plus a separate studio path
 * (design/part-08 §8.2: a studio borrows against what its library will still earn).
 *
 * Model: debt is an outstanding borrowed principal, tracked in a `debt` column next to
 * `cash`. Borrowing adds cash now and principal owed; interest is charged yearly on the
 * principal; repaying takes cash down and principal down. Negative cash on its own is
 * still just an overdraft (a film overage, a bad year) — it is not borrowed principal and
 * it earns no interest by itself. That distinction is why the column exists: without it,
 * a borrower who spent the loan would show no debt at all, and interest would have
 * nothing to charge.
 *
 * History tracked per entity (0 defaults on old saves — no history is invented):
 * `borrowedTot` (all principal ever taken), `repaidTot` (all principal ever repaid),
 * `interestPaid`, `debtDefaults` (times a debt was written off / a rescue failed),
 * `debtBankrupt` (times bankruptcy wiped the debt).
 *
 * Credit limit — grounded in what the engine already tracks, never a flat number:
 *   base   = 0.5 × libraryValue + 2 × max(0, cashFlow) + 0.5 × starYears + 0.05 × standing
 *   limit  = max(0, base × standingFactor × historyFactor − currentDebt)
 *   standingFactor = 0.5 + standing/100            (0.5 at standing 0, 1.5 at standing 100)
 *   historyFactor  = (0.6 + 0.4 × repaymentRatio) × 0.75^defaults × 0.5^bankruptcies
 *                    × 0.95^latePayments,
 *                    +0.25 when a real repayment record is clean (ratio ≥ 0.9 on >0 borrowed),
 *                    clamped to [0, 1.25]; repaymentRatio = repaid/borrowed, 1 with no
 *                    borrowing history (neutral — no history is neither clean nor dirty).
 *                    latePayments is the player's cumulative missed scheduled payments
 *                    (game/tendencies.ts): a miss that was later repaid still costs, where the
 *                    dollar totals alone would forget it. 0 for everyone else.
 *   There is NO floor under historyFactor (serial-defaulter fix, companies-plan §3,
 *   studio-economy-plan §3): the old 0.1 clamp let a studio with 26 defaults still borrow
 *   a tenth of a clean studio's limit, loan after loan, at undiminished size. Now the
 *   0.75^defaults decay runs all the way down — 10 defaults leave about 6% of the clean
 *   factor, 26 leave about 0.06% — so a serial defaulter's limit shrinks toward zero
 *   smoothly, never by a binary gate: there is no "N defaults = no loans" cutoff, and a
 *   defaulter that repays and rebuilds its library still borrows again, at the small
 *   limit its record earns. The rate punishment is steepened, not the limit: defaults now
 *   raise the rate much faster (borrowRate) as well as shortening the term (negotiateTerm).
 * libraryValue is what the entity's library will still earn (studios: library/decay plus
 * its universes; people: owned studios' libraries plus owned franchises' value).
 * cashFlow is this year's income (a person's yIncome, a studio's library income).
 * starYears is leadYears for a person, 0 for a studio.
 *
 * Interest rate — also history-based, also never flat, and steepened so a chronic
 * defaulter pays materially more (2026-12-10: studios borrowed $6,193M and repaid $208M
 * in cash in the seed 7 closure sim, one studio borrowing 43 times and repaying $9.3M on
 * schedule, every loan ending in repossession — the old slope barely bit):
 *   rate = baseRate × (1 + 0.5 × utilisation + 0.5 × defaults + 1.5 × bankruptcies
 *                      + 0.05 × latePayments (capped at 20)
 *                      − 0.2 × cleanRecord − 0.2 × standing/100), clamped to [0.03, 0.20]
 *   utilisation = amount / totalLimit (the loan against the whole limit, debt included),
 *   baseRate = this world's studio interest from worldBooks (0.04–0.09, drawn per world).
 * So a clean-history, high-standing borrower pays less; a defaulted or bankrupt borrower
 * pays more — a borrower with about four or five defaults already sits at the 0.20 ceiling,
 * roughly three times the base — and a large loan taken at once costs more than a small
 * one, and — because the limit is net of current debt — pushes the limit down for the next
 * loan. The slope is linear and smooth throughout: no cutoff, no gate, the punishment is
 * the borrower's own history, and a borrower who repays and rebuilds earns the clean rate
 * back. The 0.20 ceiling is the top of distressed high-yield corporate borrowing in the
 * real world (about 15–20%): 50% would be loan-shark territory, not a studio loan, and
 * the punishment for a chronic defaulter is sitting AT that ceiling for years while its
 * credit limit decays toward zero and the closure trigger watches it — not a cartoon
 * rate. 0.20 is well inside what the u8 storage survives (255/500 = 0.51).
 *
 * No binary gate on borrowing beyond the credit limit, and no static chance anywhere: a
 * loan inside the limit always goes through; a loan above it is refused, not rolled for.
 * Bankruptcy stays the exit when debt cannot be covered (playeractions FileBankruptcy,
 * and the studio bust in yearly.ts, which now also clears the studio's debt column and,
 * when there was borrowed principal to write off, counts the default and the bankruptcy).
 *
 * No interest cap — a loan held long enough costs more in interest than the principal
 *   borrowed: chargeInterest charges rate × outstanding balance every year, with no
 *   ceiling on the total, and interest the borrower's cash cannot pay joins the balance,
 *   so it compounds. The $34.3M of interest on an $11.7M loan in one playtest run was
 *   a problem because the loan was never repaid, not because interest was uncapped, so
 *   the fix is scheduled repayment, repossession and the pay-by term — not a cap. A
 *   borrower who pays on schedule amortises to zero by the pay-by year; one who misses
 *   twice is repossessed; one who holds a loan past its term loses the assets that
 *   cover it. The meter runs until the loan ends, one way or another.
 *
 * Term — every loan is negotiated with a pay-by year, never open-ended:
 *   termYears = clamp(5 + round(10 × utilisation) + (clean ? 5 : 0) − 2 × defaults
 *               − 4 × bankruptcies, 5, 20); due = year + termYears.
 *   A bigger loan (more of the limit) gets longer to pay; a clean record gets longer too;
 *   defaults and bankruptcies shorten it. The outstanding balance carries one maturity:
 *   borrowing more while a loan is out never shortens the term (due = max(old due, new due)).
 *   Stored in `debtDue` (0 = no loan outstanding).
 *
 * Rate and term are decided together, at interest time — the moment the loan is taken.
 * negotiateLoan returns the agreed { rate, years, due } in one call, and borrow() stores
 * both: the rate in `debtRate`, the pay-by year in `debtDue`. The yearly interest charge
 * then uses the STORED rate, never a rate re-derived from the borrower's later history:
 * a borrower whose standing falls after borrowing still pays the rate they agreed, and a
 * borrower whose standing rises does not get a cheaper rate on money already taken. The
 * repayment schedule and the repossession trigger follow from that agreed term, and
 * nothing re-decides either after the fact — except the two ways the agreement itself
 * provides: borrowing more re-opens the loan (the new money brings its own agreed rate,
 * blended balance-weighted into the pool's rate, and its own agreed term, the pool's
 * pay-by year becoming the later of the two — the old money is never due sooner than
 * agreed), and a first missed payment renegotiates the term once (+3 years, recorded in
 * `debtReneg`). Paying the debt off clears rate and term with it; the next loan negotiates
 * both fresh.
 *
 * Scheduled repayment — each year the borrower owes interest plus a slice of principal:
 *   scheduled = interest + debt / max(1, due − year).
 *   Paid on time, the loan amortises to zero by the pay-by year. serviceDebt (yearly.ts)
 *   sweeps the borrower's surplus cash — cash above a reserve (a year's living costs for
 *   a person; for a studio, a quarter of its operating reserve, so the lender is paid
 *   before the owner takes a payout — lenders before dividends) — toward the debt, so a
 *   flush borrower pays down early and a loan to found a studio is paid from that studio's
 *   payouts, which the yearly books divert to the owner's debt before they reach the
 *   owner's cash.
 *   A year the payment falls short of the scheduled slice counts as missed (`debtMissed`),
 *   unless the shortfall is dust (DEBT_MISS_DE_MINIMIS): a remainder under $50k or 1% of
 *   the slice is not a miss at all, and the remainder stays owed for next year.
 *
 * Missed payments and the end of the term — renegotiation, then repossession:
 *   1st consecutive miss: the lender renegotiates once — the term extends by
 *   RENEG_EXTENSION_YEARS (3), `debtReneg` is set, and a `debt_renegotiated` event is
 *   logged. No asset is taken yet.
 *   2nd consecutive miss, or the pay-by year arriving with debt still outstanding:
 *   repossession. Assets the borrower owns directly are taken smallest-value first,
 *   one by one, only until the debt is covered, then the taking stops:
 *     - a person: their franchises (familyValue) and their studios (library + franchise
 *       value, subtree included) — a seized franchise reverts to its holding studio
 *       (playerOwned → 0), a seized studio becomes independent (playerOwned → 0,
 *       owner → 0, subtree included), exactly as bankruptcy already loses them;
 *     - a studio: its direct subsidiaries (each valued and taken with its own subtree) and slices of its own library
 *       (library / libraryDecay, taken only as far as the remainder needs — a slice,
 *       not the whole library). A studio's own franchises ride with the studio and are
 *       not picked off one by one: there is no creditor entity in the world to receive
 *       a single franchise, so they stay until the studio itself is taken or busts.
 *   Whatever the seized assets do not cover is written off (a default and a bankruptcy
 *   in the history columns), and a `debt_repossessed` event records what was taken and
 *   what was written off. The borrower keeps everything the small assets covered.
 */
import { clamp } from '../core/util.ts';
import { standingScore } from '../actor/standing.ts';
import { libraryDecayFor, worldBooks } from '../studio/books.ts';
import { ownerOf } from '../studio/companies.ts';
import { studioTendencies } from '../studio/tendencies.ts';
import { STUDIO_KINDS } from '../studio/studios.ts';
import { latePaymentHistoryFactor, latePaymentRateAdd } from './tendencies.ts';
import { addCash } from './cash.ts';
import { Company, type CompanyReads } from './company.ts';
import { isPlayerOwned, studioActors } from './company_sale.ts';
import { familyValue } from './franchise_sale.ts';

export interface DebtProfile {
  /** What the entity's library will still earn, $M (0 for most people). */
  readonly libraryValue: number;
  /** Standing 0–100 (a person's standing score; a studio's prestige shifted to 0–100). */
  readonly standing: number;
  /** This year's income, $M (a person's yIncome; a studio's library income). */
  readonly cashFlow: number;
  /** Years as a star (a person's leadYears; 0 for a studio). */
  readonly starYears: number;
  readonly borrowedTotal: number;
  readonly repaidTotal: number;
  readonly defaults: number;
  readonly bankruptcies: number;
  readonly currentDebt: number;
  /** Scheduled payments missed, cumulative (game/tendencies.ts latePayments): a miss that was
   * later repaid still counts, where repaid/borrowed alone would forget it. 0 when unknown. */
  readonly latePayments?: number;
}

/** Repayment ratio: 1 with no borrowing history (neutral), repaid/borrowed otherwise. */
export function repaymentRatio(p: Pick<DebtProfile, 'borrowedTotal' | 'repaidTotal'>): number {
  return p.borrowedTotal > 0 ? clamp(p.repaidTotal / p.borrowedTotal, 0, 1) : 1;
}

/** A real repayment record that is clean: something borrowed, and at least 90% of it repaid. */
function cleanRecord(p: Pick<DebtProfile, 'borrowedTotal' | 'repaidTotal'>): boolean {
  return p.borrowedTotal > 0 && repaymentRatio(p) >= 0.9;
}

export function historyFactor(p: Pick<DebtProfile, 'borrowedTotal' | 'repaidTotal' | 'defaults' | 'bankruptcies'> & { latePayments?: number }): number {
  let f = 0.6 + 0.4 * repaymentRatio(p);
  if (cleanRecord(p)) f += 0.25;
  f *= Math.pow(0.75, p.defaults) * Math.pow(0.5, p.bankruptcies);
  // A miss that was later repaid still counts: each late payment costs 5% of the factor.
  f *= latePaymentHistoryFactor(p.latePayments ?? 0);
  // No floor: the 0.75^defaults decay runs to zero, so a serial defaulter's limit
  // shrinks toward zero smoothly (see the header). The factor is never negative, and
  // the 1.25 ceiling for a clean record is unchanged.
  return clamp(f, 0, 1.25);
}

export function standingFactor(standing: number): number {
  return 0.5 + clamp(standing, 0, 100) / 100;
}

/** The most this entity can still borrow, $M, net of what it already owes. */
export function creditLimit(p: DebtProfile): number {
  const base = 0.5 * Math.max(0, p.libraryValue) + 2 * Math.max(0, p.cashFlow)
    + 0.5 * Math.max(0, p.starYears) + 0.05 * clamp(p.standing, 0, 100);
  return Math.max(0, base * standingFactor(p.standing) * historyFactor(p) - Math.max(0, p.currentDebt));
}

/** How much of the whole limit (debt included) a loan of `amount` takes, 0–1: 1 with no limit at all. */
function utilisation(p: DebtProfile, amount: number): number {
  const totalLimit = creditLimit(p) + Math.max(0, p.currentDebt);
  return totalLimit > 0 ? clamp(amount / totalLimit, 0, 1) : 1;
}

/** Ceiling on the negotiated rate: 0.20, the top of distressed high-yield corporate
 * borrowing in the real world (about 15–20%). The old 0.50 was loan-shark territory, not
 * a studio loan: a chronic defaulter's punishment is sitting at this ceiling for years
 * while its credit limit decays toward zero, not a cartoon rate. 0.20 is well inside what
 * the u8 storage (RATE_SCALE 500) survives (255/500 = 0.51). */
export const RATE_MAX = 0.20;
/** Floor on the negotiated rate: a clean borrower never pays less than this. */
export const RATE_MIN = 0.03;

/** The yearly rate on a loan of `amount`, as a fraction (0.04–0.09 base, per world). */
export function borrowRate(p: DebtProfile, amount: number, baseRate: number): number {
  const util = utilisation(p, amount);
  const clean = cleanRecord(p) ? 1 : 0;
  // History bites hard: each default adds half the base again, each bankruptcy one and a
  // half times it, each late payment 0.05 (up to 20 counted) — so a 10-default borrower
  // pays several times the base while a clean borrower stays near it. Linear and smooth
  // throughout: no cutoff, no gate, just a steeper slope on the borrower's own record.
  const raw = baseRate * (1 + 0.5 * util + 0.5 * p.defaults + 1.5 * p.bankruptcies
    + latePaymentRateAdd(p.latePayments ?? 0)
    - 0.2 * clean - 0.2 * clamp(p.standing, 0, 100) / 100);
  return clamp(raw, RATE_MIN, RATE_MAX);
}

/** The stored loan rate is a u8 scaled by this (rate × 500): 0.03–0.20 fits in 15–100, precision 0.002, and a byte a row instead of four — the save budget (§16.5) is that tight. */
export const RATE_SCALE = 500;
export function encodeRate(rate: number): number { return clamp(Math.round(rate * RATE_SCALE), 1, 255); }
export function decodeRate(stored: number): number { return stored / RATE_SCALE; }
/** How many years a renegotiation adds to the term after a first missed payment. */
export const RENEG_EXTENSION_YEARS = 3;
/** Consecutive missed scheduled payments before repossession (the first miss renegotiates). */
export const MAX_MISSED = 2;
/** A shortfall is dust, not a default (borrowing-cycle fix, 2026-12-10): the unpaid
 * remainder of a scheduled principal slice counts as a miss only when it is more than
 * $50k AND more than 1% of the slice, whichever is larger. Real loans have grace periods
 * and materiality — a $30k remainder on a $10M slice is not a default event, and neither
 * is a studio dying in its founding year on a sub-$50k shortfall (the same family as that
 * wart). The remainder stays owed — it is not written off, it just does not count as a
 * miss, so it is picked up by next year's scheduled slice. Small and smooth: a shortfall
 * just over the line still counts in full, there is no cliff in how much is owed. */
export const DEBT_MISS_DE_MINIMIS = 0.05;
export const DEBT_MISS_DE_MINIMIS_FRACTION = 0.01;
/** Shortest and longest negotiated loan term, in years. */
export const TERM_MIN_YEARS = 5;
export const TERM_MAX_YEARS = 20;

/** Minimal table surface a borrower needs: cash, debt, and the history columns. */
export interface DebtTable {
  get(col: 'cash' | 'debt' | 'borrowedTot' | 'repaidTot' | 'interestPaid' | 'debtDefaults' | 'debtBankrupt' | 'debtDue' | 'debtMissed' | 'debtReneg' | 'debtRate', row: number): number;
  set(col: 'cash' | 'debt' | 'borrowedTot' | 'repaidTot' | 'interestPaid' | 'debtDefaults' | 'debtBankrupt' | 'debtDue' | 'debtMissed' | 'debtReneg' | 'debtRate', row: number, value: number): void;
}

export interface DebtDraft {
  readonly people: DebtTable;
  readonly studios: DebtTable;
}

function tableOf(d: DebtDraft, who: 'person' | 'studio'): DebtTable {
  return who === 'person' ? d.people : d.studios;
}

/** Clear a loan's agreed terms (pay-by year, rate, misses, renegotiation): the next loan negotiates them fresh. */
function clearTerms(t: DebtTable, id: number): void {
  t.set('debtDue', id, 0);
  t.set('debtRate', id, 0);
  t.set('debtMissed', id, 0);
  t.set('debtReneg', id, 0);
}

/**
 * Take a loan: cash now, principal owed, and the agreed rate and pay-by year, both fixed
 * at this moment by negotiateLoan. The caller has already checked the amount against
 * creditLimit; this only moves the money, records the history, and stores the agreement.
 * A fresh loan (no debt outstanding) starts its own rate and term; borrowing more while
 * a loan is out re-opens it — the new money's agreed rate and pay-by year both blend
 * balance-weighted into the pool's, and the pay-by year never moves earlier, so the old
 * money is never due sooner than agreed.
 */
export function borrow(d: DebtDraft, who: 'person' | 'studio', id: number, amount: number, term: { year: number; years: number; rate: number }): void {
  if (!(amount > 0)) return;
  const t = tableOf(d, who);
  const oldDebt = Math.max(0, t.get('debt', id));
  addCash(d, who, id, amount);
  t.set('debt', id, oldDebt + amount);
  t.set('borrowedTot', id, t.get('borrowedTot', id) + amount);
  if (oldDebt <= 0) {
    clearTerms(t, id);
    t.set('debtDue', id, term.year + term.years);
    t.set('debtRate', id, encodeRate(term.rate));
  } else {
    // Pay-by year blends balance-weighted like the rate, so a small top-up moves it a little,
    // never the whole pool to a fresh term; old money is still never due sooner than agreed.
    const oldDue = t.get('debtDue', id);
    const blendedDue = Math.ceil((oldDebt * oldDue + amount * (term.year + term.years)) / (oldDebt + amount));
    t.set('debtDue', id, Math.max(oldDue, blendedDue));
    const oldRate = decodeRate(t.get('debtRate', id));
    t.set('debtRate', id, oldRate > 0
      ? encodeRate((oldDebt * oldRate + amount * term.rate) / (oldDebt + amount))
      : encodeRate(term.rate));
  }
}

/**
 * Negotiate a loan's term, in years, from the same history the limit and rate use: a
 * bigger loan (more of the limit taken at once) gets longer to pay, a clean repayment
 * record gets longer too, and defaults and bankruptcies shorten it. Never a flat term.
 */
export function negotiateTerm(p: DebtProfile, amount: number): { years: number } {
  const clean = cleanRecord(p) ? 1 : 0;
  const years = 5 + Math.round(10 * utilisation(p, amount)) + 5 * clean - 2 * p.defaults - 4 * p.bankruptcies;
  return { years: clamp(years, TERM_MIN_YEARS, TERM_MAX_YEARS) };
}

/**
 * Agree a loan: rate and term together, at interest time. One call, one moment — the
 * borrower agrees the rate (history-based, for this amount) and the pay-by year together,
 * and both are stored on the loan by borrow(). Nothing re-decides either after the fact.
 */
export function negotiateLoan(p: DebtProfile, amount: number, baseRate: number, year: number): { rate: number; years: number; due: number } {
  const { years } = negotiateTerm(p, amount);
  return { rate: borrowRate(p, amount, baseRate), years, due: year + years };
}

// ---- acquisition borrowing: a studio buying another company on credit -----------------
//
// A studio buyer used to pay cash only (company_sale.ts: the bid is capped at its cash),
// so a studio that was short never bought, however good the deal: 3 NPC studio buys in
// 40 years in the seed 202 nerfed sim, 3 of 60 attempts. A studio may now borrow the
// shortfall to its uncapped bid, under the same debt rules as a person, but borrowing for
// an acquisition is balanced, not a spam tap:
//
// Hard caps, checked first, in planAcquisitionBorrow:
//   gain >= 1.1 (the bid itself is 0 below that, so nothing to borrow for);
//   utilisation after the loan stays under 50% of the total credit limit;
//   the new loan's yearly service (interest + principal slice) is covered by the buyer's
//   library income plus its usual film profit (usualResult per film x films a year);
//   at most one acquisition borrow per studio per year (STUDIOS acqYear).
//
// Then a score, a lightweight version of the embeddings idea: a feature vector for the
// candidate — cash cover, the target's library against the price, its film profit trend,
// the genre fit already inside the gain, the debt utilisation after borrowing, the rate
// the loan would charge, and the buyer's risk appetite — scored against the buyer's goal
// (growth, profit or prestige, from its kind), with weights per goal. No neural net, no
// ML stack, deterministic: the same world scores the same deal the same way. The score
// must clear ACQUISITION_SCORE_MIN to borrow.
//
// Learning without a neural net: STUDIOS acqLearn is a running adjustment to the score,
// -0.3 to +0.3, starting at 0. yearly.ts moves it after a bought studio's first year
// under new ownership: +0.05 when it made money, -0.05 when it lost money. A studio
// whose buys paid off trusts similar deals more; one whose buys lost money trusts them
// less. The weights themselves do not move — the learned adjustment does, from outcomes.

/** A borrow for an acquisition must score at least this to go ahead. */
export const ACQUISITION_SCORE_MIN = 0.30;
/** Utilisation after an acquisition loan must stay under this of the total limit. */
export const ACQUISITION_MAX_UTIL = 0.50;
/** How far one year's outcome moves the learned acquisition weight, and its clamp. */
export const ACQUISITION_LEARN_STEP = 0.05;
export const ACQUISITION_LEARN_MAX = 0.30;

export type AcquisitionGoal = 'growth' | 'profit' | 'prestige';

/** A studio's acquisition goal, from its kind: indies and mid-majors buy for profit,
 * prestige houses buy for prestige, blockbusters, streamers and groups buy for growth. */
export function acquisitionGoal(kind: number): AcquisitionGoal {
  if (kind === 2) return 'prestige';
  if (kind === 0 || kind === 1) return 'profit';
  return 'growth';
}

export interface AcquisitionFeatures {
  /** Buyer's cash against the price, 0..1. */
  cashCover: number;
  /** Target's library value against the price, 0..1. */
  libraryRatio: number;
  /** Target's usual film ROI, -1..1 (0 when it has never released). */
  profitTrend: number;
  /** Gain against the price, 0..1 (gain >= 1.1 already, so this starts at 0.55). */
  genreFit: number;
  /** Debt utilisation after the loan, 0..1. */
  debtUtil: number;
  /** The loan's rate against the RATE_MAX ceiling, 0..1. */
  rate: number;
  /** Risk appetite for growth/profit, caution for prestige, 0..1. */
  risk: number;
  /** The buyer's learned weight from past buys, -0.3..0.3. */
  learned: number;
}

export interface AcquisitionPlan {
  allowed: boolean;
  reason: string;
  /** How much to borrow, $M: 0 when not allowed, or when cash already covers the price. */
  amount: number;
  score: number;
  goal: AcquisitionGoal;
  features: AcquisitionFeatures;
}

const ACQUISITION_WEIGHTS: Record<AcquisitionGoal, { cash: number; lib: number; profit: number; fit: number; debt: number; rate: number; risk: number }> = {
  // Cash cover and the target's library are weak signals for a leveraged purchase —
  // a studio borrows precisely because its cash is short, and the target's library is
  // already inside its value and gain. The real quality signals are the target's film
  // profit trend and the genre fit already inside the gain; debt utilisation and the
  // rate are the affordability brakes. The hard caps, not the score, police those.
  growth: { cash: 0.05, lib: 0.10, profit: 0.25, fit: 0.30, debt: 0.15, rate: 0.10, risk: 0.05 },
  profit: { cash: 0.10, lib: 0.10, profit: 0.40, fit: 0.15, debt: 0.15, rate: 0.10, risk: 0 },
  prestige: { cash: 0.05, lib: 0.15, profit: 0.25, fit: 0.30, debt: 0.10, rate: 0.10, risk: 0.05 },
};

/**
 * Plan a studio's borrow to buy another company: the hard caps first, then the score.
 * Returns amount 0 with allowed false when any cap or the score fails, and the reason
 * why; amount > 0 with allowed true when the loan may be taken. Cash already covering
 * the price is not a failure: amount 0, allowed false, reason 'cash covers it', and the
 * caller buys with cash. Nothing here moves money: the caller borrows the amount, then
 * attempts the sale, and instantly repays it if the sale does not go through.
 */
export function planAcquisitionBorrow(r: CompanyReads, buyer: number, target: number, year: number, seed: number, baseRate: number): AcquisitionPlan {
  const goal = acquisitionGoal(r.studios.get('kind', buyer));
  const no = (reason: string, score = 0, amount = 0, features?: AcquisitionFeatures): AcquisitionPlan => ({
    allowed: false, reason, amount, score, goal,
    features: features ?? { cashCover: 0, libraryRatio: 0, profitTrend: 0, genreFit: 0, debtUtil: 0, rate: 0, risk: 0, learned: 0 },
  });
  // The gain does not depend on the value, so a deal with no gain is refused before the
  // subtree is priced; the price is then Company.uncappedBidFor's, the one bid rule.
  const company = Company.forRow(r, target);
  const gain = company.gain(buyer, seed);
  if (gain < 1.1) return no('gain below 1.1');
  const price = company.uncappedBidFor(buyer, year, seed);
  if (!(price > 0)) return no('nothing to buy');
  const cash = Math.max(0, r.studios.get('cash', buyer));
  const shortfall = price - cash;
  if (shortfall <= 0) return no('cash covers it');
  if (r.studios.get('acqYear', buyer) === year) return no('already borrowed for an acquisition this year');
  const profile = studioProfile(r, buyer, year, seed);
  const limit = creditLimit(profile);
  const totalLimit = limit + Math.max(0, profile.currentDebt);
  if (!(totalLimit > 0)) return no('no credit headroom');
  // Utilisation cap first: the whole shortfall must fit under 50% of the total limit, or
  // there is no loan at all — a part-loan would not buy the company either.
  if (ACQUISITION_MAX_UTIL * totalLimit - Math.max(0, profile.currentDebt) < shortfall) return no('utilisation would exceed 50%');
  const amount = shortfall;
  const loan = negotiateLoan(profile, amount, baseRate, year);
  const annualService = scheduledPayment(amount, loan.due, year, amount * loan.rate).total;
  const filmsPerYear = STUDIO_KINDS[r.studios.get('kind', buyer)]?.filmsPerYear ?? 3;
  const cover = Math.max(0, r.studios.get('library', buyer)) + Math.max(0, r.studios.get('usualResult', buyer)) * filmsPerYear;
  if (annualService > cover) return no('debt service not covered by library plus film profit');
  const tend = studioTendencies(seed, buyer, r.studios.get('kind', buyer));
  const features: AcquisitionFeatures = {
    cashCover: clamp(cash / price, 0, 1),
    libraryRatio: clamp(company.libraryValue(seed) / Math.max(1, price), 0, 1),
    profitTrend: r.studios.get('usualRoi', target) > 0 ? clamp(r.studios.get('usualRoi', target) - 1, -1, 1) : 0,
    genreFit: clamp(gain / 2, 0, 1),
    debtUtil: clamp((Math.max(0, profile.currentDebt) + amount) / totalLimit, 0, 1),
    rate: clamp(loan.rate / RATE_MAX, 0, 1),
    risk: goal === 'prestige' ? 1 - clamp(tend.riskAppetite / 1.6, 0, 1) : clamp(tend.riskAppetite / 1.6, 0, 1),
    learned: clamp(r.studios.get('acqLearn', buyer), -ACQUISITION_LEARN_MAX, ACQUISITION_LEARN_MAX),
  };
  const w = ACQUISITION_WEIGHTS[goal];
  const score = w.cash * features.cashCover + w.lib * features.libraryRatio
    + w.profit * ((features.profitTrend + 1) / 2) + w.fit * features.genreFit
    + w.risk * features.risk - w.debt * features.debtUtil - w.rate * features.rate
    + features.learned;
  if (score < ACQUISITION_SCORE_MIN) return no('score below threshold', score, 0, features);
  return { allowed: true, reason: 'ok', amount, score, goal, features };
}

/** This year's scheduled payment: interest plus a slice of principal that clears the loan by the pay-by year. */
export function scheduledPayment(debt: number, due: number, year: number, interest: number): { principal: number; interest: number; total: number } {
  const yearsLeft = due > 0 ? Math.max(1, due - year) : 0;
  const principal = yearsLeft > 0 ? debt / yearsLeft : 0;
  return { principal, interest, total: principal + interest };
}

/**
 * Apply an incoming amount to a debt before it reaches cash: a studio payout to an owner
 * who owes, or a parent's share of one. Returns what went to the debt; the caller adds
 * the remainder to cash. The money never lands in cash first, so it cannot be spent twice.
 */
export function payToDebt(d: DebtDraft, who: 'person' | 'studio', id: number, amount: number): number {
  const t = tableOf(d, who);
  const paid = Math.max(0, Math.min(amount, t.get('debt', id)));
  if (paid <= 0) return 0;
  t.set('debt', id, t.get('debt', id) - paid);
  t.set('repaidTot', id, t.get('repaidTot', id) + paid);
  if (t.get('debt', id) <= 0) clearTerms(t, id);
  return paid;
}

/**
 * Pay debt down: any amount up to cash on hand and up to what is owed. Returns what was paid.
 * Clearing the debt clears the term with it: the next loan negotiates a fresh one.
 */
export function repay(d: DebtDraft, who: 'person' | 'studio', id: number, amount: number): number {
  const paid = payToDebt(d, who, id, Math.min(amount, tableOf(d, who).get('cash', id)));
  if (paid > 0) addCash(d, who, id, -paid);
  return paid;
}

/**
 * One year of interest on the outstanding balance, at the rate agreed when the loan
 * was taken — the stored rate, not a rate re-derived from the borrower's later history.
 * Compounding (user 2026-12-09): the interest is paid from the cash the borrower has;
 * whatever its cash cannot cover is added to the balance, as a lender capitalises unpaid
 * interest, so next year's interest is charged on it too. A borrower who pays every year
 * pays the same as before; one who cannot sees the balance grow by (1 + rate) a year.
 * The capitalised interest counts as borrowed (borrowedTot), so a later repayment of it
 * does not read as more than was lent.
 * No cap: a loan held long enough costs more in interest than the principal borrowed;
 * what stops the meter is the loan ending — repaid on schedule, or repossessed at the
 * second miss or the pay-by year — not a ceiling on the total.
 * A debt with no stored rate (an old save, or a test that set the column directly) falls
 * back to the history-based rate for the year; the profile is only built then, so a world
 * of borrowers on stored rates never prices anyone's holdings. Returns the interest charged, $M.
 */
export function chargeInterest(d: DebtDraft, who: 'person' | 'studio', id: number, profile: () => DebtProfile, baseRate: number): number {
  const t = tableOf(d, who);
  const debt = Math.max(0, t.get('debt', id));
  if (debt <= 0) return 0;
  const stored = t.get('debtRate', id);
  const rate = stored > 0 ? decodeRate(stored) : borrowRate({ ...profile(), currentDebt: debt }, debt, baseRate);
  const interest = debt * rate;
  if (!(interest > 0)) return 0;
  const fromCash = Math.min(interest, Math.max(0, t.get('cash', id)));
  addCash(d, who, id, -fromCash);
  const unpaid = interest - fromCash;
  if (unpaid > 0) {
    t.set('debt', id, debt + unpaid);
    t.set('borrowedTot', id, t.get('borrowedTot', id) + unpaid);
  }
  t.set('interestPaid', id, t.get('interestPaid', id) + interest);
  return interest;
}

/**
 * Wipe the debts the entity cannot cover: borrowed principal and any overdraft (cash below zero) alike,
 * so a bust on an overdraft alone is on the record too. Anything written off counts as a default and a
 * bankruptcy, and the loan's agreed rate and term clear with it. Returns the total wiped.
 */
export function writeOffDebt(d: DebtDraft, who: 'person' | 'studio', id: number): number {
  const t = tableOf(d, who);
  const principal = Math.max(0, t.get('debt', id));
  const overdraft = Math.max(0, -t.get('cash', id));
  if (principal > 0) {
    t.set('debt', id, 0);
    clearTerms(t, id);
  }
  if (overdraft > 0) addCash(d, who, id, overdraft);
  if (principal + overdraft > 0) {
    t.set('debtDefaults', id, t.get('debtDefaults', id) + 1);
    t.set('debtBankrupt', id, t.get('debtBankrupt', id) + 1);
  }
  return principal + overdraft;
}

/** What serviceDebt and repossession need beyond the debt columns: the asset tables and the log. */
export interface RepossessDraft extends DebtDraft {
  readonly people: DebtTable & { count: number };
  readonly franchises: { get(col: string, k: number): number; count: number; set(col: string, k: number, v: number): void };
  readonly studios: DebtTable & { get(col: string, s: number): number; count: number; set(col: string, s: number, v: number): void };
  emit(kind: string, actors: readonly number[], data: { readonly [k: string]: unknown }): void;
  near?(person: number): boolean;
}

export interface RepossessResult {
  covered: number;
  writtenOff: number;
  franchisesLost: number;
  companiesLost: number;
  libraryTaken: number;
}

/**
 * Seize what the borrower owns, smallest-value first, only until the debt is covered.
 * A person loses their franchises (each reverts to its holding studio) and their studios
 * (each becomes independent, subtree included). A studio loses its direct subsidiaries (each
 * with its subtree) and slices
 * of its own library — the library is divisible, so only the slice the remainder needs is
 * taken, never the whole library when a slice covers it. Whatever the seized assets do not
 * cover is written off. Repossession itself counts as a default; a write-off on top of it
 * counts as a bankruptcy too. Seizure is not voluntary repayment: repaidTot does not move.
 */
/** The rounding an f32 money column can hide at `amount`: a few units in its last place, never under 1e-6. */
function f32Dust(amount: number): number {
  return Math.max(1e-6, 4 * Math.abs(amount) * 2 ** -24);
}

export function repossess(d: RepossessDraft, who: 'person' | 'studio', id: number, year: number, seed: number, playerId: number): RepossessResult {
  const t = tableOf(d, who);
  const debt = Math.max(0, t.get('debt', id));
  const done = { covered: 0, writtenOff: 0, franchisesLost: 0, companiesLost: 0, libraryTaken: 0 };
  if (debt <= 0) return done;
  // Only the player owns franchises or studios directly; an NPC's assets are none, so
  // their default goes straight to the write-off below.
  const assets: Asset[] = who === 'person' ? (id === playerId ? playerAssets(d, year, seed) : []) : [];
  if (who === 'studio') {
    // Its direct subsidiaries, each with its own subtree riding with it, so no studio is
    // listed (or counted) twice; then slices of its own library.
    for (let s = 0; s < d.studios.count; s++) {
      if (ownerOf(d.studios, s) !== id) continue;
      const v = holdingsValue(d, s, year, seed);
      if (v > 0) assets.push({ kind: 'studio', id: s, value: v });
    }
    const libValue = Company.forRow(d, id).libraryValue(seed);
    if (libValue > 0) assets.push({ kind: 'library', id, value: libValue });
  }
  assets.sort((a, b) => a.value - b.value);
  for (const a of assets) {
    // Money is f32 in the tables and f64 in the sums: a hair of rounding dust must not
    // take one more asset than the debt needs. f32 keeps 24 bits, so the dust grows with
    // the amount (about 8e-6 at $81M): a fixed 1e-6 took a third franchise for it.
    if (done.covered >= debt - f32Dust(debt)) break;
    if (a.kind === 'franchise') {
      d.franchises.set('playerOwned', a.id, 0);
      done.covered += a.value;
      done.franchisesLost++;
    } else if (a.kind === 'studio') {
      d.studios.set('playerOwned', a.id, 0);
      d.studios.set('owner', a.id, 0);
      for (const sub of Company.forRow(d, a.id).subsidiaries) d.studios.set('playerOwned', sub.id, 0);
      done.covered += a.value;
      done.companiesLost++;
    } else {
      const take = Math.min(a.value, debt - done.covered);
      const decay = libraryDecayFor(worldBooks(seed).libraryDecay, d.studios.get('libraryStay', a.id));
      d.studios.set('library', a.id, Math.max(0, d.studios.get('library', a.id) - take * decay));
      done.covered += take;
      done.libraryTaken += take;
    }
  }
  done.writtenOff = Math.max(0, debt - done.covered);
  if (done.writtenOff < f32Dust(debt)) done.writtenOff = 0;
  t.set('debt', id, 0);
  clearTerms(t, id);
  t.set('debtDefaults', id, t.get('debtDefaults', id) + 1);
  if (done.writtenOff > 0) t.set('debtBankrupt', id, t.get('debtBankrupt', id) + 1);
  const visible = who === 'studio' || id === playerId || (d.near?.(id) ?? false);
  if (visible) {
    d.emit('debt_repossessed', who === 'person' ? [id] : studioActors(d.studios, id, playerId), {
      ...(who === 'studio' ? { studio: id } : {}),
      debt: Math.round(debt * 1000) / 1000, covered: Math.round(done.covered * 1000) / 1000,
      writtenOff: Math.round(done.writtenOff * 1000) / 1000, franchisesLost: done.franchisesLost,
      companiesLost: done.companiesLost, libraryTaken: Math.round(done.libraryTaken * 1000) / 1000,
    });
  }
  return done;
}

export interface ServiceResult {
  interest: number;
  paid: number;
  scheduled: number;
  missed: number;
  renegotiated: boolean;
  repossessed: boolean;
}

/**
 * One year of debt service for one borrower: interest at the agreed rate (no cap), then the scheduled payment
 * from surplus cash (cash above `reserve`), then the consequences of a shortfall. A payment
 * that meets the scheduled principal slice is on time and clears the miss count; a shortfall
 * counts as missed. The first miss renegotiates the term once (three more years, no asset
 * taken); the second miss, or the pay-by year arriving with debt still outstanding,
 * repossesses. Paying the debt off clears the term with it. Returns what happened, for the
 * caller to log; the interest, repayment and repossession events are emitted here, for the
 * player always and for an NPC only when they are near the player (studios are world-level
 * and always logged, as their busts are).
 */
export function serviceDebt(d: RepossessDraft, who: 'person' | 'studio', id: number, profile: () => DebtProfile, baseRate: number, year: number, seed: number, reserve: number, playerId: number): ServiceResult {
  const t = tableOf(d, who);
  const debt0 = Math.max(0, t.get('debt', id));
  const none: ServiceResult = { interest: 0, paid: 0, scheduled: 0, missed: 0, renegotiated: false, repossessed: false };
  if (debt0 <= 0) {
    if (t.get('debtDue', id) !== 0 || t.get('debtRate', id) !== 0 || t.get('debtMissed', id) !== 0 || t.get('debtReneg', id) !== 0) clearTerms(t, id);
    return none;
  }
  const isPlayer = who === 'person' && id === playerId;
  const nearPerson = who === 'person' && (d.near?.(id) ?? false);
  // A studio the player owns is theirs to watch: its interest and repayments show in their history too.
  const actors = who === 'person' ? [id] : studioActors(d.studios, id, playerId);
  const tag = who === 'studio' ? { studio: id } : {};
  const mine = isPlayer || (who === 'studio' && actors.length > 0);
  const interest = chargeInterest(d, who, id, profile, baseRate);
  if (mine && interest > 0) {
    d.emit('interest', actors, { ...tag, interest: Math.round(interest * 1000) / 1000, debt: Math.round(t.get('debt', id) * 1000) / 1000 });
  }
  const due = t.get('debtDue', id);
  const sched = scheduledPayment(debt0, due, year, interest);
  const available = Math.max(0, t.get('cash', id) - reserve);
  const paid = repay(d, who, id, Math.min(t.get('debt', id), available));
  if (paid > 0 && (mine || nearPerson)) {
    d.emit('repaid', actors, { ...tag, amount: Math.round(paid * 1000) / 1000, debt: Math.round(t.get('debt', id) * 1000) / 1000 });
  }
  if (t.get('debt', id) <= 0) return { ...none, interest, paid, scheduled: sched.total };
  if (paid >= sched.principal - 1e-9) {
    t.set('debtMissed', id, 0);
    return { ...none, interest, paid, scheduled: sched.total };
  }
  // De minimis (DEBT_MISS_DE_MINIMIS, above): a dust remainder is not a miss at all — the
  // payment counts as on time, the miss count resets, and there is no renegotiation and
  // no repossession trigger. The remainder stays in the debt and is picked up next year.
  // This is what stops the nonsense defaults: a profitable studio whose cash ran $30k
  // short of a $10M slice is not in distress, and the engine must not say it is.
  const shortfall = sched.principal - paid;
  if (shortfall <= Math.max(DEBT_MISS_DE_MINIMIS, DEBT_MISS_DE_MINIMIS_FRACTION * sched.principal)) {
    t.set('debtMissed', id, 0);
    return { ...none, interest, paid, scheduled: sched.total };
  }
  const missed = t.get('debtMissed', id) + 1;
  t.set('debtMissed', id, missed);
  const atTerm = due > 0 && year >= due;
  if (missed < MAX_MISSED && !atTerm && t.get('debtReneg', id) === 0) {
    const newDue = (due > 0 ? due : year) + RENEG_EXTENSION_YEARS;
    t.set('debtDue', id, newDue);
    t.set('debtReneg', id, 1);
    if (isPlayer || nearPerson || who === 'studio') {
      d.emit('debt_renegotiated', actors, {
        ...tag, debt: Math.round(t.get('debt', id) * 1000) / 1000, due: newDue, missed,
      });
    }
    return { ...none, interest, paid, scheduled: sched.total, missed, renegotiated: true };
  }
  repossess(d, who, id, year, seed, playerId);
  return { ...none, interest, paid, scheduled: sched.total, missed, repossessed: true };
}

// ---- profiles: the same shape, filled from each entity's own tracked facts ----------

type Asset = { kind: 'franchise' | 'studio' | 'library'; id: number; value: number };

/**
 * What a company and everything under it hold beyond cash: every row's library present value
 * plus the universes anywhere in the subtree, read in one pass over the franchises. This is
 * what a lender lends against and seizes; cash is not counted.
 */
function holdingsValue(r: CompanyReads, s: number, year: number, seed: number): number {
  const c = Company.forRow(r, s);
  return c.subtree.reduce((sum, x) => sum + x.libraryValue(seed), 0)
    + c.subtreeHeads.reduce((sum, k) => sum + familyValue(r, k, year), 0);
}

/**
 * What the player owns directly, each valued once: the top studio of every chain they own
 * (its subtree rides with it, so a subsidiary is never a second asset), and every franchise
 * they own that none of their studios holds (one a studio holds is inside that studio's value).
 */
function playerAssets(r: CompanyReads, year: number, seed: number): Asset[] {
  const out: Asset[] = [];
  for (let s = 0; s < r.studios.count; s++) {
    if (!isPlayerOwned(r.studios, s)) continue;
    const up = ownerOf(r.studios, s);
    if (up >= 0 && isPlayerOwned(r.studios, up)) continue;
    const v = holdingsValue(r, s, year, seed);
    if (v > 0) out.push({ kind: 'studio', id: s, value: v });
  }
  for (let k = 0; k < r.franchises.count; k++) {
    if (r.franchises.get('playerOwned', k) !== 1) continue;
    const holder = r.franchises.get('studio', k);
    if (holder >= 0 && holder < r.studios.count && isPlayerOwned(r.studios, holder)) continue;
    const v = familyValue(r, k, year);
    if (v > 0) out.push({ kind: 'franchise', id: k, value: v });
  }
  return out;
}

function history(t: Pick<DebtTable, 'get'>, id: number): Pick<DebtProfile, 'borrowedTotal' | 'repaidTotal' | 'defaults' | 'bankruptcies' | 'currentDebt'> {
  return {
    borrowedTotal: t.get('borrowedTot', id), repaidTotal: t.get('repaidTot', id),
    defaults: t.get('debtDefaults', id), bankruptcies: t.get('debtBankrupt', id),
    currentDebt: Math.max(0, t.get('debt', id)),
  };
}

/**
 * A person's profile. Library value is what they own, each asset once (playerAssets): their
 * studio chains and the franchises none of those studios hold. Ownership is a player-only flag
 * in this engine, so an NPC borrows on standing, cash flow and star years alone. Cash flow is
 * this year's income.
 */
export function personProfile(r: CompanyReads, id: number, year: number, seed = 0, playerId = -1, latePayments = 0): DebtProfile {
  const p = r.people;
  const libraryValue = id === playerId ? playerAssets(r, year, seed).reduce((sum, a) => sum + a.value, 0) : 0;
  return {
    libraryValue,
    standing: standingScore({ heat: p.get('heat', id), prestige: p.get('prestige', id), affection: p.get('affection', id), notoriety: p.get('notoriety', id) }),
    cashFlow: Math.max(0, p.get('yIncome', id)),
    starYears: p.get('leadYears', id),
    latePayments: id === playerId ? latePayments : 0,
    ...history(p, id),
  };
}

/**
 * A studio's (or media group's, or company's) profile. Library value is its holdings: its own
 * library and universes plus everything under it in the owner chain (holdingsValue); a media
 * group with no library of its own still borrows on its subsidiaries. Standing is its prestige
 * shifted onto 0–100; cash flow is its library income.
 */
export function studioProfile(r: CompanyReads, s: number, year: number, seed = 0): DebtProfile {
  return {
    libraryValue: holdingsValue(r, s, year, seed),
    standing: clamp(50 + r.studios.get('prestige', s), 0, 100),
    cashFlow: Math.max(0, r.studios.get('library', s)),
    starYears: 0,
    ...history(r.studios, s),
  };
}
