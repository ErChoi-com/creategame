import { GENRES } from '../src/actor/persona.ts';
import { kindOnly } from './helpers.ts';
import { describe, expect, it } from 'vitest';
import { calculateStudioFavorability, evaluateDirectorFriction, studioTendencies } from '../src/studio/tendencies.ts';
import { greenlightProbability, projectDifficulty } from '../src/director/development.ts';
import { calculateMarketingShare, calculateRightsShare } from '../src/actor/reception.ts';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { ownerOf } from '../src/studio/companies.ts';
import { makesFilms } from '../src/studio/studios.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { Purpose, Rng, stream } from '../src/core/rng.ts';
import { FLAG, ROLE, STAGE, yearOf } from '../src/game/world.ts';
import { player, setMomentum, setPlayer, setScript } from '../src/game/inbox.ts';
import { ANIMATION_CHANCE, ANIMATION_DEVELOPMENT_GREENLIGHT_MULT } from '../src/actor/animation.ts';
import { affinity } from '../src/contacts/edges.ts';
import { borrowRate, creditLimit, historyFactor, personProfile, type DebtProfile } from '../src/game/debt.ts';
import { life } from '../src/game/yearly.ts';
import {
  effectiveRiskAppetite, fireChance, fireFactorsFor, newFilm, rewriteDraft, slate, slateBudget,
  type FireFactors,
} from '../src/game/market.ts';
import { BuyStudio, OwnerFireDirector, OwnerKillProject } from '../src/game/playeractions.ts';
import {
  buyableStudio, companyBidFor, isPlayerOwned, ownerReluctance, saleChance, studioValue,
  transferStudio,
} from '../src/game/company_sale.ts';
import { PLAYER } from '../src/game/franchise_sale.ts';
import {
  animationChanceFor, animationGreenlightMult, animationShare, budgetLean, fireRate,
  flipReluctance, meanBudgetLog, NO_TENDENCIES, slateBudgetCentre, slateGenreTilt,
  withTendencies, type PlayerTendencies,
} from '../src/game/tendencies.ts';

describe('studio tendencies (§15.5)', () => {
  it('the same seed and studio gives identical tendencies', () => {
    const a = studioTendencies(42, kindOnly(0), 5);
    const b = studioTendencies(42, kindOnly(0), 5);
    expect(a).toEqual(b);
    expect(a.genreTaste).toEqual(b.genreTaste);
  });

  it('different studios produce different tendencies', () => {
    const a = studioTendencies(42, kindOnly(0), 1);
    const b = studioTendencies(42, kindOnly(0), 2);
    expect(a.riskAppetite !== b.riskAppetite || a.starReliance !== b.starReliance).toBe(true);
    expect(a.genreTaste).not.toEqual(b.genreTaste);
  });

  it('different studio kinds have expected baseline variance', () => {
    const indie = studioTendencies(100, kindOnly(0), 0); // indie
    const blockbuster = studioTendencies(100, kindOnly(3), 10); // blockbuster
    // Blockbusters lean more on stars than indies
    expect(blockbuster.starReliance).toBeGreaterThan(indie.starReliance);
    // Indies have higher risk appetite than blockbusters
    expect(indie.riskAppetite).toBeGreaterThan(blockbuster.riskAppetite);
    // Blockbusters push marketing and command distribution leverage more than indies
    expect(blockbuster.marketingPush).toBeGreaterThan(indie.marketingPush);
    expect(blockbuster.distributionLeverage).toBeGreaterThan(indie.distributionLeverage);
  });

  it('tendencies stay within valid numerical ranges', () => {
    for (let st = 0; st < 20; st++) {
      const t = studioTendencies(999, kindOnly(st % 5), st);
      expect(t.riskAppetite).toBeGreaterThanOrEqual(0.5);
      expect(t.riskAppetite).toBeLessThanOrEqual(1.6);
      expect(t.starReliance).toBeGreaterThanOrEqual(0.4);
      expect(t.starReliance).toBeLessThanOrEqual(1.8);
      expect(t.noteFrequency).toBeGreaterThanOrEqual(0.05);
      expect(t.noteFrequency).toBeLessThanOrEqual(0.6);
      expect(t.noteSeverity).toBeGreaterThanOrEqual(0.5);
      expect(t.noteSeverity).toBeLessThanOrEqual(1.6);
      expect(t.marketingPush).toBeGreaterThanOrEqual(0.65);
      expect(t.marketingPush).toBeLessThanOrEqual(1.45);
      expect(t.distributionLeverage).toBeGreaterThanOrEqual(0.48);
      expect(t.distributionLeverage).toBeLessThanOrEqual(0.72);
      expect(t.genreTaste.length).toBe(GENRES.length);
      for (const gt of t.genreTaste) {
        expect(gt).toBeGreaterThanOrEqual(0.3);
        expect(gt).toBeLessThanOrEqual(2.0);
      }
    }
  });

  it('marketing and studio take are derived organically from tendencies and run dynamics', () => {
    // 1. Marketing spend scales with marketingPush
    const highMkt = calculateMarketingShare(20, 1.35, 0);
    const lowMkt = calculateMarketingShare(20, 0.80, 0);
    expect(highMkt).toBeGreaterThan(lowMkt);

    // 2. Budget scale creates promotional floors on micro budgets and ceilings on tentpoles
    const indieMktShare = calculateMarketingShare(1.5, 1.0, 0);
    const tentpoleMktShare = calculateMarketingShare(150, 1.0, 0);
    expect(indieMktShare).toBeGreaterThan(tentpoleMktShare);

    // 3. Studio take reflects theatrical run dynamics: front-loaded runs yield higher rental splits
    const frontLoadedSplit = calculateRightsShare(20, 0.62, 1.5, 0); // legs = 1.5
    const leggySplit = calculateRightsShare(20, 0.62, 4.5, 0); // legs = 4.5
    expect(frontLoadedSplit).toBeGreaterThan(leggySplit);

    // 4. Studio leverage commands higher baseline split
    const majorTake = calculateRightsShare(50, 0.68, 2.5, 0);
    const indieTake = calculateRightsShare(50, 0.52, 2.5, 0);
    expect(majorTake).toBeGreaterThan(indieTake);
  });

  it('studio favorability scales marketing spend up or down based on excitement vs dumping', () => {
    // 1. High favorability: favourite genre (1.4), great test screening (75), high trust (+20), stars attached
    const enthusiastic = calculateStudioFavorability({
      genreTaste: 1.4,
      previewQuality: 75,
      starPower: 70,
      starReliance: 1.3,
      directorTrust: 20,
      isDisowned: false,
    });
    expect(enthusiastic).toBeGreaterThan(1.25);

    // 2. Low favorability / dump: disfavoured genre (0.7), poor preview (38), director in doghouse (-20)
    const cold = calculateStudioFavorability({
      genreTaste: 0.7,
      previewQuality: 38,
      starPower: 20,
      starReliance: 1.3,
      directorTrust: -20,
      isDisowned: false,
    });
    expect(cold).toBeLessThan(0.85);

    // 3. Disowned cut gets dumped with minimum contractual marketing
    const disowned = calculateStudioFavorability({
      genreTaste: 1.0,
      previewQuality: 40,
      starPower: 30,
      starReliance: 1.0,
      directorTrust: -25,
      isDisowned: true,
    });
    expect(disowned).toBeLessThanOrEqual(0.60);

    // 4. Marketing spend scales with studio favorability
    const enthusiasticMkt = calculateMarketingShare(20, 1.0, 0, enthusiastic);
    const coldMkt = calculateMarketingShare(20, 1.0, 0, cold);
    expect(enthusiasticMkt).toBeGreaterThan(coldMkt);
  });
});

describe('systemic director friction ("hard softness", §14.8)', () => {
  it('director in jail is completely blocked on tentpole budgets without star or prestige', () => {
    // rawTrust = -30, conservative blockbuster studio (riskAppetite = 0.8), budget = $120M
    const f = evaluateDirectorFriction(-30, 0.8, 120, 20, 40, 0);
    expect(f.inDirectorJail).toBe(true);
    expect(f.allowPitch).toBe(false);
    expect(f.effectiveTrust).toBeLessThan(-25);
    expect(f.difficultyPenalty).toBe(25);
  });

  it('director in jail can still pitch indie/micro features under soft resistance', () => {
    // rawTrust = -30, indie studio (riskAppetite = 1.2), budget = $1.5M
    const f = evaluateDirectorFriction(-30, 1.2, 1.5, 20, 40, 0);
    expect(f.inDirectorJail).toBe(true);
    // Softness allows pitching micro/indie budgets
    expect(f.allowPitch).toBe(true);
    expect(f.effectiveTrust).toBeGreaterThan(-25);
    // Coldness imposes harsh terms
    expect(f.feeMultiplier).toBeLessThan(1.0);
    expect(f.feeMultiplier).toBeGreaterThanOrEqual(0.4);
    expect(f.maxPoints).toBeLessThan(8.0);
    expect(f.finalCutAllowed).toBe(false);
    expect(f.noteMultiplier).toBeGreaterThan(1.0);
  });

  it('star packaging shield forces reluctant studios to the table', () => {
    // rawTrust = -30 on $120M tentpole, but with bankable superstar attached (bankability = 85)
    const fNoStar = evaluateDirectorFriction(-30, 0.8, 120, 20, 40, 0);
    const fWithStar = evaluateDirectorFriction(-30, 0.8, 120, 20, 40, 85);
    expect(fNoStar.allowPitch).toBe(false);
    expect(fWithStar.allowPitch).toBe(true);
    expect(fWithStar.effectiveTrust).toBeGreaterThan(fNoStar.effectiveTrust);
  });

  it('prestige auteur shield softens studio resistance', () => {
    // rawTrust = -30, but high prestige (90) and craft (85) on a mid-budget ($20M)
    const f = evaluateDirectorFriction(-30, 1.0, 20, 90, 85, 0);
    expect(f.allowPitch).toBe(true);
    expect(f.effectiveTrust).toBeGreaterThan(-20);
  });

  it('directors with high trust receive full terms and final cut', () => {
    const f = evaluateDirectorFriction(25, 1.0, 25, 60, 65, 0);
    expect(f.inDirectorJail).toBe(false);
    expect(f.allowPitch).toBe(true);
    expect(f.feeMultiplier).toBe(1.0);
    expect(f.maxPoints).toBe(8.0);
    expect(f.finalCutAllowed).toBe(true);
    expect(f.difficultyPenalty).toBe(0);
    expect(f.noteMultiplier).toBe(1.0);
  });

  it('difficulty penalty scales project difficulty in development', () => {
    const diffNormal = projectDifficulty(30, 50, 1.0, 0);
    const diffPenalized = projectDifficulty(30, 50, 1.0, 25);
    expect(diffPenalized).toBeCloseTo(diffNormal + 0.25, 2);
  });
});

/**
 * Player tendencies (game/tendencies.ts): what the player actually does, learned from their own
 * history and fed back into credit, animation/genre offers, slate taste, firing, rewrites and
 * company actions. The full audit lives in game/tendencies.ts; the short version:
 * - Already tied back: ambition weights and genre affinities drive offers; standing drives the
 *   credit limit, the rate and the rewrite centre; debt history columns drive the limit, rate
 *   and term; riskShift drives greenlight difficulty and the firing temper.
 * - Missing before this module: no record of whether the player works in animation, how often
 *   they fire, how many rewrites they order, how often they interfere or kill, what budgets
 *   they pick, or how many companies they flip — so none of it fed back anywhere.
 * - Still not tied back: the interference count moves nothing but the firing/rewriting loops
 *   and the counters themselves; NPCs keep no cumulative late-payment count; the animation
 *   share changes the player's own studio slate and animated greenlights, not acting offers.
 * Every test below varies the tendency, not the underlying stat: same dollars, same craft,
 * same film, different history, different outcome. Luck stays on top throughout — a tendency
 * shifts a percentage chance or a centre, never a verdict.
 */

function ownedGame(seed = 7): { g: Game; studio: number } {
  const g = Game.create({ seed, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
  g.adminSetPlayer({ cash: 300 });
  g.perform('company:start:0');
  const studio = (g.status() as { companies: { id: number }[] }).companies[0]!.id;
  return { g, studio };
}

function richGame(seed = 7): Game {
  const g = Game.create({ seed, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
  g.adminSetPlayer({ cash: 50, heat: 80, prestige: 80, affection: 70, craft: 80 });
  return g;
}

function npcDirector(g: Game): number {
  const p = g.state.people;
  const pid = g.state.player.id;
  for (let k = 0; k < p.count; k++) {
    if (k === pid) continue;
    if (!(p.get('role', k) & ROLE.director)) continue;
    if ((p.get('flags', k) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    return k;
  }
  throw new Error('no npc director');
}

/** A development film at the player's studio, directed by an NPC, script 50, momentum 0.5. */
function devFilm(g: Game, studio: number, script = 50, momentum = 0.5): { g: Game; film: number; director: number } {
  const d = new WorldDraft(g.state);
  const r = stream(7, Purpose.slate, 0, 0);
  const film = newFilm(d, r, studio, 'studio', 8, 50, -1, 0, true, false);
  const director = npcDirector(g);
  d.films.set('stage', film, STAGE.development);
  d.films.set('director', film, director);
  setScript(d, film, script);
  setMomentum(d, film, momentum);
  return { g: Game.load(toSave(d.seal())), film, director };
}

function setTendencies(d: WorldDraft, patch: Partial<PlayerTendencies>): void {
  setPlayer(d, (x) => ({ tendencies: withTendencies(x.tendencies, patch) }));
}

/** An Rng seed whose first chance() call lands the way the test needs. */
function seedWhere(chance: number, want: boolean): number {
  for (let s = 1; s < 2000; s++) if (new Rng(s).chance(chance) === want) return s;
  throw new Error('no such seed');
}

/** An Rng seed whose first float() lands in [lo, hi): fires at hi, fails at lo. */
function seedWhereFirstDraw(lo: number, hi: number): number {
  for (let s = 1; s < 20000; s++) {
    const u = new Rng(s).float();
    if (u >= lo && u < hi) return s;
  }
  throw new Error('no such seed');
}

function profile(over: Partial<DebtProfile> = {}): DebtProfile {
  return {
    libraryValue: 20, standing: 60, cashFlow: 5, starYears: 5,
    borrowedTotal: 0, repaidTotal: 0, defaults: 0, bankruptcies: 0, currentDebt: 0,
    ...over,
  };
}

/** What a player-owned mid studio slates over 60 quarters, for one tendency and one family affinity. */
function slateMix(animTaken: number, filmsTaken: number, familyAff: number, quarters = 60): { total: number; anim: number; family: number } {
  const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
  g.adminSetPlayer({ cash: 500 });
  g.perform('company:start:1');
  const studio = (g.status() as { companies: { id: number }[] }).companies[0]!.id;
  const d0 = new WorldDraft(g.state);
  const pid = g.state.player.id;
  for (let k = 0; k < 10; k++) d0.people.set(`g${k}` as never, pid, k === 8 ? familyAff : 10);
  setPlayer(d0, (x) => ({ tendencies: withTendencies(x.tendencies, { animTaken, filmsTaken }) }));
  const g2 = Game.load(toSave(d0.seal()));
  const d = new WorldDraft(g2.state);
  const q0 = d.field('q');
  let total = 0, anim = 0, family = 0;
  for (let k = 0; k < quarters; k++) {
    const before = d.films.count;
    d.set('q', q0 + k);
    slate(d, 7);
    for (let f = before; f < d.films.count; f++) {
      if (d.films.get('studio', f) !== studio) continue;
      total++;
      if (d.films.get('animation', f) === 1) anim++;
      if (d.films.get('genre', f) === 8) family++;
    }
  }
  return { total, anim, family };
}

// A tiny in-memory world: enough columns to exercise the valuation and the one sale path.
function saleTable(init: Record<number, Record<string, number>> = {}) {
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

function saleWorld() {
  const franchises = saleTable({ 0: { studio: 1, parent: 0, installments: 4, audience: 75, indisp: 60, lastYear: 2040, trailing: 20, playerOwned: 0, alive: 1 } });
  const studios = saleTable({
    0: { kind: 3, cash: 500, library: 10, playerOwned: 0, owner: 0 },
    1: { kind: 1, cash: 900, library: 20, playerOwned: 0, owner: 0 },
    2: { kind: 0, cash: 5, library: 0, playerOwned: 0, owner: 0 },
  });
  const people = saleTable({ 9: { cash: 100000 } });
  const events: Array<{ kind: string; data: Record<string, unknown> }> = [];
  return {
    franchises, studios, people, events,
    emit(kind: string, _actors: number[], data: Record<string, unknown>) { events.push({ kind, data }); return events.length; },
  };
}

describe('player tendencies: credit', () => {
  it('a borrower who missed payments and repaid anyway borrows less, at a higher rate, than one who never missed', () => {
    const base = { borrowedTotal: 10, repaidTotal: 10 };
    const neverMissed = profile({ ...base, latePayments: 0 });
    const missedFive = profile({ ...base, latePayments: 5 });
    const missedTen = profile({ ...base, latePayments: 10 });
    // The same dollars, the same repayment: only the misses differ.
    expect(historyFactor(neverMissed)).toBeCloseTo(1.25, 9);
    expect(historyFactor(missedFive)).toBeCloseTo(1.25 * 0.95 ** 5, 9);
    expect(historyFactor(missedFive)).toBeLessThan(historyFactor(neverMissed));
    expect(historyFactor(missedTen)).toBeLessThan(historyFactor(missedFive));
    expect(creditLimit(missedFive)).toBeLessThan(creditLimit(neverMissed));
    expect(creditLimit(missedTen)).toBeLessThan(creditLimit(missedFive));
    expect(borrowRate(missedFive, 5, 0.06)).toBeGreaterThan(borrowRate(neverMissed, 5, 0.06));
    expect(borrowRate(missedTen, 5, 0.06)).toBeGreaterThan(borrowRate(missedFive, 5, 0.06));
  });

  it('a missed payment in life() is recorded in the tendency, and a second one costs again', () => {
    const g = richGame();
    const pid = g.state.player.id;
    g.perform('borrow', 1);
    expect(g.state.people.get('debt', pid)).toBeCloseTo(1, 9);
    g.adminSetPlayer({ cash: 0 });
    const d = new WorldDraft(g.state);
    d.people.set('yIncome', pid, 0);
    life(d, 7);
    expect(d.people.get('debtMissed', pid)).toBe(1);
    expect(player(d).tendencies.latePayments).toBe(1);
    life(d, 7);
    expect(player(d).tendencies.latePayments).toBe(2);
    // The second miss repossesses: nothing to seize, so the debt is written off.
    expect(d.people.get('debt', pid)).toBe(0);
    expect(d.people.get('debtDefaults', pid)).toBe(1);
  });

  it('personProfile carries the player’s late payments into the limit and the rate', () => {
    const g = richGame();
    const pid = g.state.player.id;
    const d = new WorldDraft(g.state);
    const year = yearOf(g.state.q);
    const clean = personProfile(d, pid, year, 7, pid, 0);
    const late = personProfile(d, pid, year, 7, pid, 4);
    expect(clean.latePayments).toBe(0);
    expect(late.latePayments).toBe(4);
    expect(creditLimit(late)).toBeLessThan(creditLimit(clean));
    expect(borrowRate(late, 5, 0.06)).toBeGreaterThan(borrowRate(clean, 5, 0.06));
    // An NPC’s profile never carries the player’s count.
    expect(personProfile(d, npcDirector(g), year, 7, pid, 4).latePayments).toBe(0);
  });
});

describe('player tendencies: animation and genre offers', () => {
  it('the pure helpers: share, chance and greenlight mult move with history, other studios stay flat', () => {
    expect(animationShare(NO_TENDENCIES)).toBe(0);
    expect(animationShare({ ...NO_TENDENCIES, animTaken: 8, filmsTaken: 10 })).toBe(0.8);
    expect(animationChanceFor(0, false)).toBe(ANIMATION_CHANCE);
    expect(animationChanceFor(1, false)).toBe(ANIMATION_CHANCE);
    expect(animationChanceFor(0, true)).toBeLessThan(ANIMATION_CHANCE);
    expect(animationChanceFor(1, true)).toBeGreaterThan(ANIMATION_CHANCE);
    expect(animationChanceFor(1, true)).toBeLessThanOrEqual(0.45);
    expect(animationGreenlightMult(0)).toBe(ANIMATION_DEVELOPMENT_GREENLIGHT_MULT);
    expect(animationGreenlightMult(1)).toBe(1);
    expect(animationGreenlightMult(0.5)).toBeCloseTo(0.85, 9);
  });

  it('an animation-heavy player’s own studio slates far more animation than an animation-free player’s', () => {
    const heavy = slateMix(10, 10, 10);
    const free = slateMix(0, 10, 10);
    expect(heavy.total).toBeGreaterThan(50);
    expect(free.total).toBeGreaterThan(50);
    expect(heavy.anim).toBeGreaterThan(30);
    expect(free.anim).toBeLessThan(15);
  }, 120000);

  it('a player-owned studio slates more of the genres its owner lives in', () => {
    const tilted = slateMix(0, 10, 100);
    const flat = slateMix(0, 10, 10);
    expect(tilted.family).toBeGreaterThan(flat.family * 2);
  }, 120000);
});

/** Same-quarter genre collisions among one parent's studios over 60 quarters of slate(). */
function siblingCollisions(seed: number, coordinated: boolean, quarters = 60): { collisions: number; films: number; genres: Set<number> } | null {
  const w = createWorld(seed, SMALL);
  const d = new WorldDraft(w);
  const s = d.studios;
  // The parent with the most film-making subsidiaries.
  const byParent = new Map<number, number[]>();
  for (let i = 0; i < s.size; i++) {
    const o = ownerOf(s, i);
    if (o >= 0 && makesFilms(s.get('kind', i))) {
      const arr = byParent.get(o) ?? [];
      arr.push(i);
      byParent.set(o, arr);
    }
  }
  const subs = [...byParent.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  if (subs.length < 3) return null;
  const q0 = d.field('q');
  // Cash is comfortable everywhere, so no borrow or group cover moves any slate.
  for (let i = 0; i < s.size; i++) s.set('cash', i, 500);
  let collisions = 0, films = 0;
  const genres = new Set<number>();
  for (let k = 0; k < quarters; k++) {
    // Identical tastes in both twins: the coordinated twin's `since` is reset to
    // this year every quarter, so the owner's taste pull stays zero; the
    // uncoordinated twin frees the studios outright. Only the nudge differs.
    if (coordinated) for (const i of subs) s.set('since', i, yearOf(q0 + k));
    else if (k === 0) for (const i of subs) s.set('owner', i, 0);
    const before = d.films.count;
    d.set('q', q0 + k);
    slate(d, seed);
    const seen = new Map<number, number>();
    for (let f = before; f < d.films.count; f++) {
      if (!subs.includes(d.films.get('studio', f))) continue;
      films++;
      const g = d.films.get('genre', f);
      genres.add(g);
      collisions += seen.get(g) ?? 0;
      seen.set(g, (seen.get(g) ?? 0) + 1);
    }
  }
  return { collisions, films, genres };
}

describe('slate coordination under one parent', () => {
  // A tendency, not an exact count: the same worlds, the same quarters, the same
  // tastes — the only difference is the 0.8-per-sibling nudge on a genre already
  // picked this quarter. Aggregated over five worlds so one quarter's luck cannot
  // carry it. Nothing is banned: every genre still gets picked, and output holds up.
  it('siblings under one parent collide on genre less than the same studios freed', () => {
    let coord = { collisions: 0, films: 0, genres: new Set<number>() };
    let free = { collisions: 0, films: 0, genres: new Set<number>() };
    let worlds = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const c = siblingCollisions(seed, true);
      const f = siblingCollisions(seed, false);
      if (!c || !f) continue;
      worlds++;
      coord.collisions += c.collisions; coord.films += c.films; c.genres.forEach((g) => coord.genres.add(g));
      free.collisions += f.collisions; free.films += f.films; f.genres.forEach((g) => free.genres.add(g));
    }
    expect(worlds).toBeGreaterThan(0);
    expect(coord.films).toBeGreaterThan(100);
    expect(free.collisions).toBeGreaterThan(0);
    expect(coord.collisions).toBeLessThan(free.collisions);
    expect(coord.films).toBeGreaterThanOrEqual(free.films * 0.8);
    expect(coord.genres.size).toBe(GENRES.length);
  }, 180000);
});

describe('player tendencies: firing', () => {
  const healthy: FireFactors = {
    trust: 20, momentum: 0.9, script: 85, standing: 70, prestige: 70, craft: 70, heat: 60,
    packageStrength: 80, difficulty: 0.5, budget: 20, genreHeat: 60, riskAppetite: 1.0,
    starAttached: true, inDirectorJail: false,
  };
  const troubled: FireFactors = {
    ...healthy, trust: -20, momentum: 0.3, script: 35, standing: 40, prestige: 40, craft: 40,
    heat: 30, packageStrength: 50, difficulty: 0.6, budget: 20, genreHeat: 40,
    riskAppetite: 0.9, starAttached: false, inDirectorJail: true,
  };

  it('a firing-happy boss meets resistance, but never a zero chance', () => {
    expect(fireChance({ ...troubled, ownerFireRate: 0 })).toBeGreaterThan(0.25);
    expect(fireChance({ ...troubled, ownerFireRate: 0.5 })).toBeCloseTo(fireChance({ ...troubled, ownerFireRate: 0 }) - 0.06, 9);
    expect(fireChance({ ...troubled, ownerFireRate: 1 })).toBeCloseTo(fireChance({ ...troubled, ownerFireRate: 0 }) - 0.12, 9);
    expect(fireChance({ ...healthy, ownerFireRate: 0 })).toBe(0.01);
    expect(fireChance({ ...healthy, ownerFireRate: 1 })).toBe(0.01);
    expect(fireRate(NO_TENDENCIES)).toBe(0);
    expect(fireRate({ ...NO_TENDENCIES, fireAttempts: 10, fires: 7 })).toBeCloseTo(0.7, 9);
  });

  it('the same roll fires for a boss who never fires and fails for one who always does', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film, director } = devFilm(g, studio);
    const pid = g2.state.player.id;
    const d0 = new WorldDraft(g2.state);
    const chance0 = fireChance(fireFactorsFor(d0, film, 0));
    const chance1 = fireChance(fireFactorsFor(d0, film, 1));
    expect(chance0).toBeGreaterThan(chance1);
    const seed = seedWhereFirstDraw(chance1, chance0);
    // Never fired: the roll goes through, the firing counts, and the director holds it against you.
    const dA = new WorldDraft(fromSave(structuredClone(g2.save())));
    new OwnerFireDirector(film).apply(dA, new Rng(seed));
    const gA = Game.load(toSave(dA.seal()));
    expect(gA.state.films.get('director', film)).not.toBe(director);
    expect(gA.state.player.tendencies.fires).toBe(1);
    expect(gA.state.player.tendencies.fireAttempts).toBe(1);
    expect(affinity(gA.state.edges, director, pid)).toBeLessThan(0);
    // Fired ten of ten: the same roll fails, the director stays, the attempt still counts.
    const dB = new WorldDraft(fromSave(structuredClone(g2.save())));
    setTendencies(dB, { fireAttempts: 10, fires: 10 });
    new OwnerFireDirector(film).apply(dB, new Rng(seed));
    const gB = Game.load(toSave(dB.seal()));
    expect(gB.state.films.get('director', film)).toBe(director);
    expect(gB.state.player.tendencies.fires).toBe(10);
    expect(gB.state.player.tendencies.fireAttempts).toBe(11);
    expect(gB.events().some((e) => e.kind === 'director_fire_failed' && e.data.film === film)).toBe(true);
  });

  it('a failed firing sours the production more the more directors the boss has already sacked', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const d0 = new WorldDraft(g2.state);
    const chance0 = fireChance(fireFactorsFor(d0, film, 0));
    const seed = seedWhere(chance0, false);
    const dA = new WorldDraft(fromSave(structuredClone(g2.save())));
    new OwnerFireDirector(film).apply(dA, new Rng(seed));
    // f32-stored momentum: 0.45 reads back as 0.44999998…, so 6 digits, not 9.
    expect(Game.load(toSave(dA.seal())).state.films.get('momentum', film)).toBeCloseTo(0.45, 6);
    const dB = new WorldDraft(fromSave(structuredClone(g2.save())));
    setTendencies(dB, { fireAttempts: 10, fires: 10 });
    new OwnerFireDirector(film).apply(dB, new Rng(seed));
    expect(Game.load(toSave(dB.seal())).state.films.get('momentum', film)).toBeCloseTo(0.40, 6);
  });
});

describe('player tendencies: rewrites', () => {
  it('each rewrite already ordered drags the next draft’s centre down, capped', () => {
    const base = { yourCraft: 60, yourPrestige: 60, yourStanding: 60, writerCraft: 60, kindScript: 50, oldScript: 50, addedLoss: 0, z: 0 };
    expect(rewriteDraft({ ...base, rewrites: 0 })).toBeCloseTo(55.7, 9);
    expect(rewriteDraft({ ...base, rewrites: 10 })).toBeCloseTo(rewriteDraft({ ...base, rewrites: 0 }) - 2.4, 9);
    expect(rewriteDraft({ ...base, rewrites: 20 })).toBeCloseTo(rewriteDraft({ ...base, rewrites: 10 }), 9);
  });

  it('an owner script note records the rewrite and the interference', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const note = g2.availableActions().find((a) => a.id.startsWith(`owner:note:${film}:`) && a.blocked === null);
    expect(note).toBeDefined();
    g2.perform(note!.id);
    expect(g2.state.player.tendencies.rewrites).toBe(1);
    expect(g2.state.player.tendencies.interferes).toBe(1);
    expect(g2.events().some((e) => e.kind === 'writer_hired' && e.data.film === film)).toBe(true);
  });
});

describe('player tendencies: company actions', () => {
  it('a flipper pays in reluctance: the same price sells less often', () => {
    expect(flipReluctance(0)).toBe(0);
    expect(flipReluctance(10)).toBe(0.2);
    expect(flipReluctance(20)).toBe(0.2);
    expect(saleChance(100, 100, 0.15 + flipReluctance(0))).toBeCloseTo(0.85, 9);
    expect(saleChance(100, 100, 0.15 + flipReluctance(10))).toBeCloseTo(0.65, 9);
  });

  it('the same roll sells to a first-time buyer and is refused to a flipper', () => {
    const w0 = saleWorld();
    const value = studioValue(w0, 1, 2041);
    const reluctance = ownerReluctance(w0, 1);
    const chance0 = saleChance(value, value, reluctance);
    const chance10 = saleChance(value, value, reluctance + flipReluctance(10));
    expect(chance0).toBeGreaterThan(chance10);
    const seed = seedWhereFirstDraw(chance10, chance0);
    expect(transferStudio(saleWorld(), 1, PLAYER, 2041, new Rng(seed), { playerId: 9, cause: -1, flips: 0 })).toBe('sold');
    expect(transferStudio(saleWorld(), 1, PLAYER, 2041, new Rng(seed), { playerId: 9, cause: -1, flips: 10 })).toBe('declined');
  });

  it('buying a company records the flip, and the next buy shows a worse chance', () => {
    const g = richGame();
    g.adminSetPlayer({ cash: 5000 });
    const year = yearOf(g.state.q);
    const w = g.state;
    let target = -1, cheapest = Infinity;
    for (let s = 0; s < w.studios.count; s++) {
      if (isPlayerOwned(w.studios, s) || !buyableStudio(w, s)) continue;
      const price = companyBidFor(w, s, year, PLAYER, w.seed);
      if (price > 0 && price < cheapest && price < 5000) { cheapest = price; target = s; }
    }
    expect(target).toBeGreaterThanOrEqual(0);
    const value = studioValue(w, target, year, w.seed);
    const chance = saleChance(cheapest, value, ownerReluctance(w, target));
    const seed = seedWhere(chance, true);
    const d = new WorldDraft(g.state);
    new BuyStudio(target).apply(d, new Rng(seed));
    const g2 = Game.load(toSave(d.seal()));
    expect(isPlayerOwned(g2.state.studios, target)).toBe(true);
    expect(g2.state.player.tendencies.companiesBought).toBe(1);
    // The same studio, offered again after one flip, would show a worse chance.
    expect(chance).toBeGreaterThan(saleChance(cheapest, value, ownerReluctance(w, target) + flipReluctance(1)));
  });
});

describe('player tendencies: budgets', () => {
  it('the pure helpers: usual budget, lean and slate centre move with the budgets picked', () => {
    expect(meanBudgetLog(NO_TENDENCIES)).toBeNull();
    expect(budgetLean(NO_TENDENCIES)).toBe(0);
    const big = { ...NO_TENDENCIES, budgetLogSum: Math.log10(60), budgetN: 1 };
    const small = { ...NO_TENDENCIES, budgetLogSum: Math.log10(9), budgetN: 1 };
    expect(meanBudgetLog(big)).toBeCloseTo(Math.log10(60), 9);
    expect(budgetLean(big)).toBeGreaterThan(0);
    expect(budgetLean(small)).toBeLessThan(0);
    expect(slateGenreTilt(0)).toBe(0.5);
    expect(slateGenreTilt(50)).toBe(1.5);
    expect(slateGenreTilt(100)).toBe(2);
    const weights = Array(10).fill(1);
    const heat = Array(10).fill(50);
    const plain = slateBudget([10, 100], weights, heat, 0, 0.75);
    const bigCentre = slateBudget([10, 100], weights, heat, 0, 0.75, Math.log10(60));
    const smallCentre = slateBudget([10, 100], weights, heat, 0, 0.75, Math.log10(9));
    expect(bigCentre).toBeGreaterThan(plain);
    expect(plain).toBeGreaterThan(smallCentre);
    expect(slateBudgetCentre(0.5, null, 10, 100)).toBe(0.5);
  });

  it('self-financing a film records the budget picked', () => {
    const g = richGame();
    g.perform('pitch:self_finance', 2);
    expect(g.state.player.tendencies.budgetN).toBe(1);
    expect(g.state.player.tendencies.budgetLogSum).toBeCloseTo(Math.log10(2), 9);
  });
});

describe('player tendencies: bold vs cautious strategy', () => {
  it('a bold riskShift runs a hotter appetite, an easier greenlight and a cooler firing temper than a cautious one', () => {
    const { g, studio } = ownedGame();
    const dBold = new WorldDraft(g.state);
    dBold.studios.set('riskShift', studio, 0.4);
    const bold = effectiveRiskAppetite(dBold, studio);
    const dCautious = new WorldDraft(g.state);
    dCautious.studios.set('riskShift', studio, -0.4);
    const cautious = effectiveRiskAppetite(dCautious, studio);
    expect(bold).toBeGreaterThan(cautious);
    expect(bold - cautious).toBeGreaterThan(0.5);
    expect(projectDifficulty(30, 50, bold)).toBeLessThan(projectDifficulty(30, 50, cautious));
    expect(greenlightProbability(60, projectDifficulty(30, 50, bold), 0.5))
      .toBeGreaterThan(greenlightProbability(60, projectDifficulty(30, 50, cautious), 0.5));
    // The same troubled film is more likely to lose its director under a cautious owner.
    const { g: g2, film } = devFilm(g, studio);
    const d0 = new WorldDraft(g2.state);
    const boldFire = fireChance(fireFactorsFor(d0, film));
    const d1 = new WorldDraft(g2.state);
    d1.studios.set('riskShift', studio, -0.4);
    const cautiousFire = fireChance(fireFactorsFor(d1, film));
    expect(cautiousFire).toBeGreaterThan(boldFire);
  });
});

describe('player tendencies: recording and saves', () => {
  it('killing a project as owner records the kill and the interference', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const d = new WorldDraft(g2.state);
    new OwnerKillProject(film).apply(d);
    const g3 = Game.load(toSave(d.seal()));
    expect(g3.state.films.get('stage', film)).toBe(STAGE.dead);
    expect(g3.state.player.tendencies.kills).toBe(1);
    expect(g3.state.player.tendencies.interferes).toBe(1);
  });

  it('tendencies survive a save round-trip, and an old save without them starts at zero', () => {
    const g = richGame();
    const d = new WorldDraft(g.state);
    setTendencies(d, { animTaken: 3, filmsTaken: 5, latePayments: 2, fires: 1, fireAttempts: 4 });
    const g2 = Game.load(toSave(d.seal()));
    expect(g2.state.player.tendencies.animTaken).toBe(3);
    expect(g2.state.player.tendencies.filmsTaken).toBe(5);
    expect(g2.state.player.tendencies.latePayments).toBe(2);
    expect(g2.state.player.tendencies.fires).toBe(1);
    const snap = structuredClone(toSave(g2.state));
    delete (snap.snapshot as Record<string, Record<string, unknown>>).player.tendencies;
    const g3 = Game.load(snap);
    expect(g3.state.player.tendencies).toEqual(NO_TENDENCIES);
  });
});
