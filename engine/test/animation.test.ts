/**
 * Animation as a track (actor/animation.ts, game/market.ts, game/production.ts): the flag,
 * the phase split, voice roles, the opening mix, merch, rating, series vs film, and the
 * slate roll — plus the rule that budgets are never gated (the $80–180M norm is typical
 * only: an animated film can be made below it and above it).
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { newFilm, newSequel, slate, fireDirector, fireChance, rewriteDraft, rewriteMomentumDelta, type FireFactors } from '../src/game/market.ts';
import { ANIMATION_CHANCE, ANIMATION_MERCH_MULT, postQuarters, ratingBand, ratingScore, shootQuarters, totalProductionQuarters, voiceQuarters } from '../src/actor/animation.ts';
import { ageMismatchPenalty, ageOdds, ANIMATION_AGE_MISMATCH_MULT, quartersFor } from '../src/actor/casting.ts';
import { expectedOpening } from '../src/actor/reception.ts';
import { merchShare } from '../src/studio/books.ts';
import { Purpose, Rng, stream } from '../src/core/rng.ts';

function smallGame(seed = 7): Game {
  return Game.create({ seed, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
}

describe('animation opening', () => {
  it('is driven by demand, not by one voice star', () => {
    const base = { budget: 100, series: undefined, window: 1 };
    // A huge star, middling demand: animation opens smaller than live action.
    expect(expectedOpening({ ...base, starPower: 90, demand: 50, isAnimation: true }))
      .toBeLessThan(expectedOpening({ ...base, starPower: 90, demand: 50 }));
    // A nobody cast, huge demand: animation opens bigger than live action.
    expect(expectedOpening({ ...base, starPower: 10, demand: 90, isAnimation: true }))
      .toBeGreaterThan(expectedOpening({ ...base, starPower: 10, demand: 90 }));
    // Old callers are unaffected: no flag means live action.
    expect(expectedOpening({ ...base, starPower: 50, demand: 50 }))
      .toBe(expectedOpening({ ...base, starPower: 50, demand: 50, isAnimation: false }));
  });
});

describe('animation merch and rating', () => {
  it('has the biggest merch multiplier, on the existing merchShare path', () => {
    expect(ANIMATION_MERCH_MULT).toBe(1.6);
    const base = merchShare(0.25, 0.8, 2);
    expect(base * ANIMATION_MERCH_MULT).toBeGreaterThan(base);
    expect(base * ANIMATION_MERCH_MULT).toBeCloseTo(0.256, 3);
  });
  it('reads a friendlier content rating at the same critic score', () => {
    expect(ratingScore('action', 70, false)).toBeGreaterThan(ratingScore('action', 70, true));
    expect(ratingBand(ratingScore('action', 70, true))).toBe('PG');
    expect(ratingBand(ratingScore('action', 70, false))).toBe('PG-13');
    expect(ratingScore('family', 50, true)).toBe(-40);
  });
});

describe('animation phases', () => {
  it('shoots shorter, posts longer, and takes longer overall than live action at the same budget', () => {
    for (const budget of [10, 100, 200]) {
      expect(shootQuarters(budget, false, true)).toBeLessThan(quartersFor(budget, false));
      expect(postQuarters(true)).toBeGreaterThan(postQuarters(false));
      expect(postQuarters(true)).toBe(3);
      expect(postQuarters(false)).toBe(1);
      expect(totalProductionQuarters(budget, false, true))
        .toBeGreaterThan(totalProductionQuarters(budget, false, false));
    }
    // At $100M: live 3 shoot + 1 post = 4; animated 2 shoot + 3 post = 5.
    expect(shootQuarters(100, false, false)).toBe(3);
    expect(shootQuarters(100, false, true)).toBe(2);
    expect(totalProductionQuarters(100, false, false)).toBe(4);
    expect(totalProductionQuarters(100, false, true)).toBe(5);
  });
  it('a voice gig costs the actor 1 quarter for a film and 2 for a series season', () => {
    expect(voiceQuarters(3, false, true)).toBe(1);
    expect(voiceQuarters(2, true, true)).toBe(2);
    expect(voiceQuarters(3, false, false)).toBe(3);
  });
});

describe('animation voice roles', () => {
  it('scales the age-mismatch penalty to 0.15, with no Look gate and no age cliff in TS', () => {
    const live = ageMismatchPenalty(20, 30);
    expect(live).toBeGreaterThan(0);
    expect(ageMismatchPenalty(20, 30, true)).toBeCloseTo(live * ANIMATION_AGE_MISMATCH_MULT, 9);
    expect(ageOdds(20, 30, true)).toBeGreaterThan(ageOdds(20, 30));
    // A 10-year gap is still playable in voice, not shut: the odds stay well above zero.
    expect(ageOdds(20, 30, true)).toBeGreaterThan(0.5);
  });
});

describe('animation films in the world', () => {
  it('a new animated film carries the flag, a shorter shoot and a later release', () => {
    const g = smallGame();
    const d = new WorldDraft(g.state);
    const r = stream(7, Purpose.slate, 0, 0);
    const live = newFilm(d, r, 0, 'studio', 8, 100);
    const anim = newFilm(d, r, 0, 'studio', 8, 100, -1, 0, true, true);
    expect(d.films.get('animation', live)).toBe(0);
    expect(d.films.get('animation', anim)).toBe(1);
    expect(d.films.get('quarters', anim)).toBeLessThan(d.films.get('quarters', live));
    expect(d.films.get('release', anim) - d.films.get('start', anim))
      .toBeGreaterThan(d.films.get('release', live) - d.films.get('start', live));
  });

  it('an animated series is a distinct case from a single animated film', () => {
    const g = smallGame();
    const d = new WorldDraft(g.state);
    const r = stream(7, Purpose.slate, 0, 0);
    const series = newFilm(d, r, 0, 'tv', 8, 50, -1, 0, true, true);
    const film = newFilm(d, r, 0, 'studio', 8, 50, -1, 0, true, true);
    expect(d.films.get('animation', series)).toBe(1);
    expect(d.films.get('kind', series)).not.toBe(d.films.get('kind', film));
    // A series season costs its voice actor 2 quarters; a single film costs 1.
    expect(voiceQuarters(d.films.get('quarters', series), true, true)).toBe(2);
    expect(voiceQuarters(d.films.get('quarters', film), false, true)).toBe(1);
  });

  it('a sequel inherits its series medium: animated series stay animated', () => {
    const g = smallGame();
    const d = new WorldDraft(g.state);
    const r = stream(7, Purpose.slate, 0, 0);
    const first = newFilm(d, r, 0, 'studio', 8, 100, -1, 0, true, true);
    const k = d.franchises.add();
    d.franchises.set('studio', k, 0);
    d.franchises.set('genre', k, 8);
    d.franchises.set('alive', k, 1);
    d.franchises.set('last', k, first + 1);
    d.franchises.set('installments', k, 1);
    d.franchises.set('lead', k, -1);
    const sequel = newSequel(d, r, k, 100);
    expect(d.films.get('animation', sequel)).toBe(1);
    expect(d.films.get('franchise', sequel)).toBe(k);
  });

  it('about 10% of fresh slate listings are animation, rolled separately from genre', () => {
    expect(ANIMATION_CHANCE).toBe(0.1);
    const g = smallGame();
    const d = new WorldDraft(g.state);
    const before = d.films.count;
    for (let k = 0; k < 12; k++) slate(d, 7 + k);
    const made = d.films.count - before;
    let animated = 0;
    for (let f = before; f < d.films.count; f++) if (d.films.get('animation', f) === 1) animated++;
    expect(made).toBeGreaterThan(20);
    expect(animated).toBeGreaterThan(0);
    expect(animated / made).toBeLessThan(0.4);
  });

  it('an animated film can be made below the typical $80-180M range: the norm is never a gate', () => {
    const g = smallGame();
    g.adminSetPlayer({ cash: 300 });
    g.perform('pitch:self_finance:animated', 5);
    const cheap = g.projects().at(-1)!;
    expect(g.state.films.get('animation', cheap.film)).toBe(1);
    expect(g.state.films.get('budget', cheap.film)).toBeCloseTo(5, 6);
  });

  it('an animated film can be made above the typical $80-180M range: the norm is never a gate', () => {
    const g = smallGame();
    g.adminSetPlayer({ cash: 300 });
    g.perform('pitch:self_finance:animated', 250);
    const pricey = g.projects().at(-1)!;
    expect(g.state.films.get('animation', pricey.film)).toBe(1);
    expect(g.state.films.get('budget', pricey.film)).toBeCloseTo(250, 6);
  });

  it('a studio can make an animated film, at any budget', () => {
    const g = smallGame();
    g.adminSetPlayer({ cash: 300 });
    g.perform('company:start:0');
    const studio = (g.status() as { companies: { id: number }[] }).companies[0]!.id;
    g.perform(`company:film:${studio}:animated`, 10);
    const film = g.projects().at(-1)!;
    expect(g.state.films.get('animation', film.film)).toBe(1);
    // The studio hires a writer, whose fee sits on the budget: $10M asked, a little over made.
    expect(g.state.films.get('budget', film.film)).toBeGreaterThanOrEqual(10);
    expect(g.state.films.get('budget', film.film)).toBeLessThan(11);
  });
});

describe('development: rewrite gamble and firing', () => {
  const healthy: FireFactors = {
    trust: 30, momentum: 0.8, script: 75, standing: 70, prestige: 70, craft: 70, heat: 50,
    packageStrength: 80, difficulty: 0.5, budget: 10, genreHeat: 60, riskAppetite: 1.2,
    starAttached: true, inDirectorJail: false,
  };
  const troubled: FireFactors = {
    trust: -20, momentum: 0.3, script: 40, standing: 20, prestige: 20, craft: 30, heat: 5,
    packageStrength: 30, difficulty: 1.2, budget: 150, genreHeat: 30, riskAppetite: 0.6,
    starAttached: false, inDirectorJail: true,
  };

  it('fires far more often when many factors are bad at once than when they are good', () => {
    expect(fireChance(healthy)).toBeLessThan(0.08);
    expect(fireChance(troubled)).toBeGreaterThan(0.25);
    // Each bad factor on its own moves the chance up.
    expect(fireChance({ ...healthy, trust: -20 })).toBeGreaterThan(fireChance(healthy));
    expect(fireChance({ ...healthy, script: 40 })).toBeGreaterThan(fireChance(healthy));
    expect(fireChance({ ...healthy, budget: 200 })).toBeGreaterThan(fireChance(healthy));
    expect(fireChance({ ...healthy, starAttached: false })).toBeGreaterThan(fireChance(healthy));
    expect(fireChance({ ...healthy, riskAppetite: 0.5 })).toBeGreaterThan(fireChance(healthy));
    expect(fireChance({ ...healthy, inDirectorJail: true })).toBeGreaterThan(fireChance(healthy));
  });

  it('a fired director is replaced and the project continues without them', () => {
    const g = smallGame();
    g.adminSetPlayer({ cash: 100, prestige: 60, heat: 50, craft: 70 });
    g.perform('develop:project', 20);
    const film = g.developmentSlate()[0]!.film;
    const d = new WorldDraft(g.state);
    const before = d.films.get('director', film);
    expect(before).toBe(g.state.player.id);
    const replacement = fireDirector(d, film, new Rng(3));
    expect(replacement).toBeGreaterThanOrEqual(0);
    expect(replacement).not.toBe(before);
    expect(d.films.get('director', film)).toBe(replacement);
    expect(d.films.get('stage', film)).toBe(6); // still in development, under the replacement
  });

  it('a rewrite is grounded in you first, then the writer, with luck on top', () => {
    const base = { yourCraft: 70, yourPrestige: 60, yourStanding: 55, kindScript: 40, oldScript: 60, addedLoss: 0, z: 0 };
    // The same writer's rewrites vary with the roll.
    const drafts = [-2, -1, 0, 1, 2].map((z) => rewriteDraft({ ...base, writerCraft: 70, z }));
    expect(new Set(drafts).size).toBeGreaterThan(1);
    expect(Math.max(...drafts) - Math.min(...drafts)).toBeGreaterThan(10);
    // A high-craft writer averages better than a low-craft one, at the same you.
    const avg = (writerCraft: number): number => {
      let sum = 0;
      for (let z = -2; z <= 2; z += 0.5) sum += rewriteDraft({ ...base, writerCraft, z });
      return sum / 9;
    };
    expect(avg(90) - avg(40)).toBeGreaterThan(5);
    // A better you also lifts the draft, at the same writer.
    expect(rewriteDraft({ ...base, writerCraft: 70, yourCraft: 90, z: 0 }))
      .toBeGreaterThan(rewriteDraft({ ...base, writerCraft: 70, yourCraft: 40, z: 0 }));
    // Added parts cost the draft.
    expect(rewriteDraft({ ...base, writerCraft: 70, addedLoss: 10 }))
      .toBeLessThan(rewriteDraft({ ...base, writerCraft: 70, addedLoss: 0 }));
  });

  it('a rewrite can make the script worse, and momentum falls with it', () => {
    // A weak writer on a good script, on a bad day: the draft reads worse.
    const bad = rewriteDraft({
      yourCraft: 50, yourPrestige: 40, yourStanding: 40, writerCraft: 30,
      kindScript: 30, oldScript: 80, addedLoss: 5, z: -1.5,
    });
    expect(bad).toBeLessThan(80);
    expect(rewriteMomentumDelta(80, bad, 0)).toBeLessThan(0);
    // A strong writer on a weak script, on a good day: the draft reads better, momentum rises.
    const good = rewriteDraft({
      yourCraft: 80, yourPrestige: 70, yourStanding: 70, writerCraft: 90,
      kindScript: 40, oldScript: 40, addedLoss: 0, z: 1.5,
    });
    expect(good).toBeGreaterThan(40);
    expect(rewriteMomentumDelta(40, good, 0)).toBeGreaterThan(0);
  });
});
