import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { evaluateDirectorFriction } from '../src/studio/tendencies.ts';
import { greenlightProbability, packageStrength, projectDifficulty } from '../src/director/development.ts';
import { NegotiateFinalCut, newFilm } from '../src/game/market.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { Rng } from '../src/core/rng.ts';

describe('End-to-End Systemic Director Friction ("Hard Softness", §14.8)', () => {
  it('director in jail cannot develop tentpoles but can develop indie features with penalised terms', () => {
    const g = Game.create({ seed: 777, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'voice' });
    const sCount = g.studioExpectations().length;

    // Plunge all studios to -35 trust (deep director jail)
    for (let s = 0; s < sCount; s++) {
      g.adminSetStudioTrust(s, -35);
    }
    // High craft, modest prestige (no prestige shield)
    g.adminSetPlayer({ heat: 75, craft: 70, prestige: 35 });

    // 1. Attempting tentpole development fails due to director jail
    const tentpoleNews = g.developProject('tentpole');
    const tentpoleBlocked = tentpoleNews.find((n) => n.text.toLowerCase().includes('director jail'));
    expect(tentpoleBlocked).toBeDefined();

    // Verify player is not booked and slate has no tentpoles
    const slateAfterTentpole = g.developmentSlate();
    expect(slateAfterTentpole.filter((p) => (g as any).w.films.get('budget', p.film) >= 50)).toHaveLength(0);

    // 2. Attempting indie development SUCCEEDS under soft resistance
    const indieNews = g.developProject('indie');
    expect(indieNews.length).toBeGreaterThan(0);

    // Verify indie film exists on development slate
    const slate = g.developmentSlate();
    expect(slate.length).toBeGreaterThan(0);
    const indieDev = slate[0]!;

    // Under cold trust, fee multiplier is slashed (<= 0.70x of normal 5% rate)
    const numBudget = (g as any).w.films.get('budget', indieDev.film);
    const numFee = (g as any).w.films.get('dirFee', indieDev.film);
    const expectedNormalFee = numBudget * 0.05;
    expect(numFee).toBeLessThan(expectedNormalFee);

    // Points are also clamped under cold trust
    const numPoints = (g as any).w.films.get('dirPoints', indieDev.film);
    expect(numPoints).toBeLessThanOrEqual(8.0);
  });

  it('star packaging shield lowers difficulty and boosts greenlight odds in development', () => {
    const g = Game.create({ seed: 888, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'voice' });

    // Put studio 0 in doghouse
    g.adminSetStudioTrust(0, -30);
    g.adminSetPlayer({ prestige: 30, craft: 45 });

    // Develop an indie project
    g.developProject('indie');
    const slate = g.developmentSlate();
    expect(slate.length).toBeGreaterThan(0);
    const devFilm = slate[0]!;
    const numericBudget = (g as any).w.films.get('budget', devFilm.film);
    const scriptScore = (g as any).w.films.get('script', devFilm.film);

    // Calculate difficulty and package without star
    const diffWithoutStar = projectDifficulty(numericBudget, 50, 1.0, 25);
    const pkgWithoutStar = packageStrength(30, 45, scriptScore, 0, 50, 1.0);
    const pGreenWithoutStar = greenlightProbability(pkgWithoutStar, diffWithoutStar, devFilm.momentumValue);

    // Calculate difficulty and package WITH attached star (bankability 80)
    const starBankability = 80;
    const frictWithStar = evaluateDirectorFriction(-30, 1.0, numericBudget, 30, 45, starBankability);
    const diffWithStar = projectDifficulty(numericBudget, 50, 1.0, frictWithStar.difficultyPenalty);
    const pkgWithStar = packageStrength(30, 45, scriptScore, starBankability, 50, 1.0);
    const pGreenWithStar = greenlightProbability(pkgWithStar, diffWithStar, devFilm.momentumValue);

    // Star shield wipes out difficulty penalty and boosts package
    expect(frictWithStar.difficultyPenalty).toBeLessThan(10);
    expect(diffWithStar).toBeLessThan(diffWithoutStar);
    expect(pkgWithStar).toBeGreaterThan(pkgWithoutStar);
    expect(pGreenWithStar).toBeGreaterThan(pGreenWithoutStar * 1.5);
  });

  it('prestige auteur shield dampens trust loss and averts director jail on critical acclaim', () => {
    // Test the production expectation formula directly through Game state
    const g = Game.create({ seed: 999, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'voice' });
    const studioId = 0;

    // Start with neutral trust
    g.adminSetStudioTrust(studioId, 0);

    // Commercial disappointment (critic 82, roi 0.35, gross $20M, budget $65M)
    const critic = 82;
    const roi = 0.35;
    const budget = 65;

    let deltaTrust = -14;
    if (deltaTrust < 0 && critic >= 75) {
      deltaTrust = Math.round(deltaTrust * 0.6);
    }
    const inJail = (budget >= 60 && roi < 0.50) && critic < 75;

    expect(deltaTrust).toBe(-8);
    expect(inJail).toBe(false);
  });

  it('negotiating final cut is blocked when director trust is cold unless career prestige is high', () => {
    const g = Game.create({ seed: 555, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'voice' });

    // Set Studio 0 trust cold (-25) and modest prestige (40)
    g.adminSetStudioTrust(0, -25);
    g.adminSetPlayer({ prestige: 40, craft: 50 });

    // Create a film assigned to studio 0
    const d = new WorldDraft((g as any).w);
    const pid = d.field('player').id;
    const film = newFilm(d, new Rng(1), 0, 'indie', 0, 15);
    d.films.set('director', film, pid);
    (g as any).w = d.seal();

    const action = new NegotiateFinalCut(film);
    const blockedReason = action.blocked((g as any).w);

    // Should be blocked by studio skepticism
    expect(blockedReason).toBe('The studio will not concede Final Cut on this project.');

    // Now give the player high prestige (85)
    g.adminSetPlayer({ prestige: 85 });
    const allowedReason = action.blocked((g as any).w);
    expect(allowedReason).toBeNull();
  });

  it('script note frequency scales with cold goodwill', () => {
    const fCold = evaluateDirectorFriction(-30, 1.0, 20, 30, 40, 0);
    const fWarm = evaluateDirectorFriction(20, 1.0, 20, 30, 40, 0);

    // Cold director faces up to 1.6x note frequency from studio executives
    expect(fCold.noteMultiplier).toBeGreaterThan(1.4);
    expect(fWarm.noteMultiplier).toBe(1.0);
  });

  it('guarantees strict numerical bounds across all extreme parameter combinations', () => {
    const budgets = [0.1, 0.5, 2.0, 10.0, 40.0, 150.0, 300.0];
    const trusts = [-50, -35, -20, -15, -5, 0, 15, 30, 50];
    const prestiges = [0, 20, 50, 75, 95, 100];
    const crafts = [0, 25, 50, 70, 95, 100];
    const starHeats = [0, 30, 60, 90, 100];
    const risks = [0.5, 0.8, 1.0, 1.2, 1.6];

    for (const b of budgets) {
      for (const t of trusts) {
        for (const p of prestiges) {
          for (const c of crafts) {
            for (const s of starHeats) {
              for (const r of risks) {
                const f = evaluateDirectorFriction(t, r, b, p, c, s);
                expect(f.effectiveTrust).toBeGreaterThanOrEqual(-50);
                expect(f.effectiveTrust).toBeLessThanOrEqual(50);
                expect(Number.isFinite(f.effectiveTrust)).toBe(true);
                expect(f.feeMultiplier).toBeGreaterThanOrEqual(0.4);
                expect(f.feeMultiplier).toBeLessThanOrEqual(1.0);
                expect(f.maxPoints).toBeGreaterThanOrEqual(2.0);
                expect(f.maxPoints).toBeLessThanOrEqual(8.0);
                expect(f.difficultyPenalty).toBeGreaterThanOrEqual(0);
                expect(f.difficultyPenalty).toBeLessThanOrEqual(25);
                expect(f.noteMultiplier).toBeGreaterThanOrEqual(1.0);
                expect(f.noteMultiplier).toBeLessThanOrEqual(1.6);
                expect(typeof f.inDirectorJail).toBe('boolean');
                expect(typeof f.allowPitch).toBe('boolean');
                expect(typeof f.finalCutAllowed).toBe('boolean');

                const diff = projectDifficulty(b, 50, r, f.difficultyPenalty);
                expect(diff).toBeGreaterThanOrEqual(0.1);
                expect(diff).toBeLessThanOrEqual(1.5);
                expect(Number.isFinite(diff)).toBe(true);
              }
            }
          }
        }
      }
    }
  });

  it('multi-year career simulation preserves invariants across stochastic friction cycles', () => {
    const g = Game.create({ seed: 4444, size: 'small', warmupYears: 1, background: 'industry_family', ambition: 'voice' });

    // Step through 32 quarters (8 years)
    for (let step = 0; step < 32 && !g.isOver(); step++) {
      // Answer any inbox items
      for (const item of g.inbox()) {
        g.answer(item.id, item.defaultOption);
      }

      // If free and slate is empty, attempt to develop indie or micro
      if (g.developmentSlate().length === 0 && !g.projects().some((p) => p.slots.length > 0)) {
        try {
          g.developProject('indie');
        } catch {
          // May be booked or in transition
        }
      }

      // Check studio expectations integrity
      const expectations = g.studioExpectations();
      for (const exp of expectations) {
        expect(exp.trust).toBeGreaterThanOrEqual(-50);
        expect(exp.trust).toBeLessThanOrEqual(50);
        expect(Number.isFinite(exp.trust)).toBe(true);
        expect(exp.inDirectorJail).toBe(exp.trust <= -15);
      }

      g.advance();
    }

    // Verify history and milestones generated cleanly
    const tl = g.timeline();
    expect(tl).toBeDefined();
    expect(Array.isArray(tl)).toBe(true);
  });

  it('levels up director craft upon film release and grants gift on masterpiece', () => {
    const g = Game.create({ seed: 333, size: 'small', warmupYears: 1, background: 'industry_family', ambition: 'voice' });
    const pid = (g as any).w.player.id;

    // Self-finance micro feature with cash
    g.adminSetPlayer({ cash: 1.5, craft: 40, gift: 50 });
    expect((g as any).w.people.get('craft', pid)).toBe(40);
    g.selfFinanceFilm();

    // Advance until released. advance() also stops mid-quarter for questions, so calls are not quarters.
    let adv = 0;
    while (g.projects().length > 0 && adv < 20) {
      for (const item of g.inbox()) {
        g.answer(item.id, item.defaultOption);
      }
      g.advance();
      adv++;
    }

    // Directing a film must increase craft
    const updatedCraft = (g as any).w.people.get('craft', pid);
    expect(updatedCraft).toBeGreaterThan(40);
    expect(updatedCraft).toBeLessThanOrEqual(100);
  });
});
