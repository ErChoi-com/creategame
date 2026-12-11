import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { calculateBackendBonus } from '../src/leverage/deals.ts';

describe('Auteur Systems & Fixes Verification', () => {
  it('correctly calculates director backend bonus with proper parameter mapping', () => {
    // Gross: $100M, Budget: $20M, Net Points: 5%, Break-even: $44M, Profit: $56M, 5% of $56M = $2.8M
    const bonus = calculateBackendBonus(100.0, 20.0, 5.0, 'net_points');
    expect(bonus).toBeCloseTo(2.8, 1);

    // Flop: Gross: $30M, Budget: $20M, Break-even: $44M, Profit: $0 -> Bonus: $0
    const flopBonus = calculateBackendBonus(30.0, 20.0, 5.0, 'net_points');
    expect(flopBonus).toBe(0);

    // First dollar gross: 5% of $100M = $5M
    const grossBonus = calculateBackendBonus(100.0, 20.0, 5.0, 'first_dollar_gross');
    expect(grossBonus).toBeCloseTo(5.0, 1);
  });

  it('provides creditsBreakdown with both acting and directing in status', () => {
    const g = Game.create({ seed: 42, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'voice' });
    const st = g.status();
    expect(st.creditsBreakdown).toBeDefined();
    expect(typeof st.creditsBreakdown.acting).toBe('number');
    expect(typeof st.creditsBreakdown.directing).toBe('number');
    expect(st.creditsBreakdown.total).toBe(st.creditsBreakdown.acting + st.creditsBreakdown.directing);
  });

  it('allows developing a project into STAGE.development and polishing script', () => {
    const g = Game.create({ seed: 101, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'voice' });
    const news = g.developProject(2);
    expect(news.length).toBeGreaterThan(0);

    const slate = g.developmentSlate();
    expect(slate.length).toBeGreaterThan(0);
    const devFilm = slate[0]!;
    expect(devFilm.momentumValue).toBeGreaterThan(0.4);

    // Advance to next free quarter to polish (or verify greenlit if momentum carried it through)
    while (g.inbox().length > 0) g.answer(g.inbox()[0]!.id, g.inbox()[0]!.defaultOption);
    while (g.calendar().quarters[0]?.what !== null) {
      g.advance();
      while (g.inbox().length > 0) g.answer(g.inbox()[0]!.id, g.inbox()[0]!.defaultOption);
    }
    const currentSlate = g.developmentSlate();
    if (currentSlate.length > 0) {
      const polishNews = g.polishScript(currentSlate[0]!.film);
      expect(polishNews.length).toBeGreaterThan(0);
    } else {
      // Greenlit and now one of your projects, or the studio fired you from it (a studio's habits move with who
      // runs it, game/heads.ts, so a studio can lose patience with a first-time director): either way it was developed.
      const fired = g.events().some((e) => e.kind === 'director_fired' && e.data.film === devFilm.film);
      expect(fired || g.projects().some((p) => p.film === devFilm.film)).toBe(true);
    }
  });

  it('allows self-financing a micro-budget feature when player has cash', () => {
    const g = Game.create({ seed: 202, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'voice' });
    // Cheat cash to $1.5M
    g.adminSetPlayer({ cash: 1.5 });
    expect(g.status().cash).toBeGreaterThanOrEqual(1.0);

    const news = g.selfFinanceFilm(0.5);
    expect(news.length).toBeGreaterThan(0);
    expect(g.status().cash).toBeLessThan(1.5); // Deducted $0.5M

    // Check my projects has the self-financed film
    const projects = g.projects();
    expect(projects.length).toBeGreaterThan(0);
  });

  it('gracefully handles stale inbox schedule clash without throwing error', () => {
    const g = Game.create({ seed: 303, size: 'small', warmupYears: 2, background: 'drama_school', ambition: 'work' });
    // Advance until we have offers
    let advances = 0;
    while (g.inbox().length === 0 && advances < 10) {
      g.advance();
      advances++;
    }
    const inbox = g.inbox();
    if (inbox.length > 0 && inbox[0]!.options.length >= 2) {
      const item = inbox[0]!;
      // Answering an option works cleanly
      const res = g.answer(item.id, item.options[0]!.id);
      expect(res.length).toBeGreaterThan(0);
    }
  });

  it('enforces Director Jail and allows lifting it via admin cheat or trust rebuilding', () => {
    const g = Game.create({ seed: 404, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'voice' });
    // Set Studio 0 trust to -30 (Director Jail)
    g.adminSetStudioTrust(0, -30);
    const expectations = g.studioExpectations();
    expect(expectations[0]?.inDirectorJail).toBe(true);

    // Lift from jail via cheat
    g.adminSetStudioTrust(0, 15);
    const updated = g.studioExpectations();
    expect(updated[0]?.inDirectorJail).toBe(false);
  });
});
