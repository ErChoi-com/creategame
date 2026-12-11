/**
 * design/part-09 §9.4 — adaptations, taken selectively from the legacy Python engine.
 * Five source types only; popularity scales both what a source brings and what it risks.
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { Rng } from '../src/core/rng.ts';
import {
  ADAPTATION_AUDIENCE, ADAPTATION_CHANCE, ADAPTATION_CRITIC, adaptationEffects, drawSourcePop,
  optionMomentum, rightsCost, SOURCE_NAMES, SOURCE_POP_SCALE, SOURCE_POP_WEIGHTS, sourceCode, sourceOf, sourcePopOf,
  type SourceName,
} from '../src/genre/adaptation.ts';

/** Advance to a free quarter, answering what waits. */
function freeQuarter(g: Game): void {
  let guard = 0;
  while (g.calendar().quarters[0]?.what !== null && guard++ < 12) {
    g.advance();
    while (g.inbox().length > 0) g.answer(g.inbox()[0]!.id, g.inbox()[0]!.defaultOption);
  }
}

/** Develop a $20M project and return a film of yours still in development. */
function developFilm(g: Game): number {
  for (let tries = 0; tries < 3; tries++) {
    freeQuarter(g);
    g.developProject(20);
    freeQuarter(g);
    const film = g.developmentSlate()[0]?.film;
    if (film !== undefined) return film;
  }
  throw new Error('no film stayed in development');
}

function momentumOf(g: Game, film: number): number {
  return g.developmentSlate().find((s) => s.film === film)?.momentumValue ?? NaN;
}

describe('adaptations (§9.4)', () => {
  it('has five source types only: the left-out ones are not sources', () => {
    expect([...SOURCE_NAMES]).toEqual(['novel', 'comic', 'true_story', 'video_game', 'stage']);
    for (const left of ['public_domain', 'foreign_remake', 'toy_line']) expect(SOURCE_NAMES).not.toContain(left);
    expect(ADAPTATION_CHANCE).toBe(0.12);
  });

  it('popularity tiers cover every adaptation, and scale both effects', () => {
    expect(SOURCE_POP_WEIGHTS.reduce((s, [, w]) => s + w, 0)).toBeCloseTo(1, 9);
    expect(SOURCE_POP_SCALE).toEqual({ obscure: 0.4, known: 1.0, beloved: 2.0 });
    expect(adaptationEffects('novel', 'obscure')).toEqual({ audience: 0.4 * ADAPTATION_AUDIENCE, critic: 0.4 * ADAPTATION_CRITIC });
    expect(adaptationEffects('novel', 'known')).toEqual({ audience: ADAPTATION_AUDIENCE, critic: ADAPTATION_CRITIC });
    expect(adaptationEffects('novel', 'beloved')).toEqual({ audience: 2 * ADAPTATION_AUDIENCE, critic: 2 * ADAPTATION_CRITIC });
    // A beloved source brings twice the crowd and twice the scrutiny of a known one.
    expect(adaptationEffects('comic', 'beloved').audience).toBe(20);
    expect(adaptationEffects('comic', 'beloved').critic).toBe(-10);
    expect(adaptationEffects('comic', 'obscure').audience).toBe(4);
    expect(adaptationEffects('comic', 'obscure').critic).toBe(-2);
  });

  it('draws every popularity tier, most often obscure', () => {
    const r = new Rng(7);
    const seen = new Map<string, number>();
    for (let k = 0; k < 1000; k++) {
      const pop = drawSourcePop(r);
      seen.set(pop, (seen.get(pop) ?? 0) + 1);
    }
    expect([...seen.keys()].sort()).toEqual(['beloved', 'known', 'obscure']);
    expect(seen.get('obscure')).toBeGreaterThan(seen.get('beloved')!);
    expect(seen.get('obscure')).toBeGreaterThan(seen.get('known')!);
  });

  it('charges the rights ceiling by source: 3% novel/stage, 3.5% true story, 7% comic/video game', () => {
    expect(rightsCost('novel', 20)).toBeCloseTo(0.6, 9);
    expect(rightsCost('stage', 20)).toBeCloseTo(0.6, 9);
    expect(rightsCost('true_story', 20)).toBeCloseTo(0.7, 9);
    expect(rightsCost('comic', 20)).toBeCloseTo(1.4, 9);
    expect(rightsCost('video_game', 20)).toBeCloseTo(1.4, 9);
  });

  it('pulls momentum by source: comics and games pull hardest', () => {
    expect(optionMomentum('novel')).toBeCloseTo(0.18, 9);
    expect(optionMomentum('true_story')).toBeCloseTo(0.18, 9);
    expect(optionMomentum('stage')).toBeCloseTo(0.16, 9);
    expect(optionMomentum('comic')).toBeCloseTo(0.26, 9);
    expect(optionMomentum('video_game')).toBeCloseTo(0.26, 9);
  });

  it('round-trips sources and popularities through the film columns', () => {
    for (const s of SOURCE_NAMES) expect(sourceOf(sourceCode(s))).toBe(s);
    expect(sourceOf(0)).toBeNull();
    expect(sourcePopOf(0)).toBe('obscure');
    expect(sourcePopOf(1)).toBe('known');
    expect(sourcePopOf(2)).toBe('beloved');
  });

  it('options a source on a film in development: rights paid, momentum up, optioned logged', () => {
    const g = Game.create({ seed: 42, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'work' });
    g.adminSetPlayer({ cash: 100 });
    const film = developFilm(g);
    const action = g.availableActions().find((a) => a.id === `develop:option:${film}`);
    expect(action).toBeDefined();
    expect(action?.source).toBe(true);
    const cashBefore = g.status().cash;
    const momBefore = momentumOf(g, film);
    g.perform(`develop:option:${film}`, undefined, 'novel');
    const f = g.state.films;
    expect(sourceOf(f.get('source', film))).toBe('novel');
    expect(g.status().cash).toBeCloseTo(cashBefore - rightsCost('novel' as SourceName, 20), 3);
    expect(momentumOf(g, film)).toBeCloseTo(Math.min(0.98, momBefore + optionMomentum('novel')), 9);
    expect(g.state.log.toArray().some((e) => e.kind === 'optioned' && e.data.film === film)).toBe(true);
    // A sourced film cannot be optioned again: the action stays listed but refuses.
    expect(g.availableActions().find((a) => a.id === `develop:option:${film}`)?.blocked).toMatch(/already has a source/);
  });

  it('refuses to option without a source, with a bad source, or twice', () => {
    const g = Game.create({ seed: 42, size: 'small', warmupYears: 2, background: 'industry_family', ambition: 'work' });
    g.adminSetPlayer({ cash: 100 });
    const film = developFilm(g);
    expect(() => g.perform(`develop:option:${film}`)).toThrow(/needs a source/);
    expect(g.preview(`develop:option:${film}`, undefined, 'toy_line').blocked).toMatch(/No such source/);
    expect(g.preview(`develop:option:${film}`, undefined, 'comic').blocked).toBeNull();
    g.perform(`develop:option:${film}`, undefined, 'comic');
    expect(g.preview(`develop:option:${film}`, undefined, 'novel').blocked).toMatch(/already has a source/);
  });
});
