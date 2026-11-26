import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { FLAG, MAX_AGE, yearOf } from '../src/game/world.ts';

function play(seed: number, years: number, pickFirstOffer = true): Game {
  const g = Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
  let recaps = 0;
  for (let guard = 0; guard < years * 50 && recaps < years && !g.isOver(); guard++) {
    for (const item of g.inbox()) {
      const offer = item.options.find((o) => o.group === 'offer' && !o.id.startsWith('pass') && !o.blocked);
      g.answer(item.id, pickFirstOffer && item.kind === 'offers' && offer ? offer.id : item.defaultOption);
    }
    if (g.status().credits === 0 && g.availableActions().some((a) => a.id === 'small:theatre' && !a.blocked)) g.perform('small:theatre');
    if (g.advance().recap) recaps++;
  }
  return g;
}

/** Plain data only: no class instances, typed arrays or functions cross the facade. */
function isPlain(v: unknown): boolean {
  if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return true;
  if (Array.isArray(v)) return v.every(isPlain);
  if (typeof v === 'object') return Object.getPrototypeOf(v) === Object.prototype && Object.values(v as object).every(isPlain);
  return false;
}

describe('Game facade', () => {
  it('the same seed plays the same game', () => {
    const a = play(11, 4);
    const b = play(11, 4);
    expect(a.status()).toEqual(b.status());
    expect(a.obituary()).toEqual(b.obituary());
  });

  it('returns plain data everywhere', () => {
    const g = play(12, 3);
    for (const v of [g.status(), g.calendar(), g.inbox(), g.availableActions(), g.stance(), g.obituary(), Game.options()]) expect(isPlain(v)).toBe(true);
  });

  it('every inbox item has a default that is one of its options', () => {
    const g = Game.create({ seed: 13, background: 'internet_famous', ambition: 'fortune', size: 'small', warmupYears: 2 });
    for (let k = 0; k < 40 && !g.isOver(); k++) {
      for (const item of g.inbox()) {
        expect(item.options.map((o) => o.id)).toContain(item.defaultOption);
        expect(item.options.find((o) => o.id === item.defaultOption)?.blocked).toBeNull();
        g.answer(item.id, item.defaultOption);
      }
      g.advance();
    }
  });

  it('small work is always available to someone with a free quarter (§11.2)', () => {
    const g = Game.create({ seed: 14, background: 'stage_veteran', ambition: 'run', size: 'small', warmupYears: 2 });
    const ids = g.availableActions().map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['small:background', 'small:commercial', 'small:theatre', 'small:student', 'short', 'seek_agent', 'pitch:indie']));
  });

  it('enforces one booking per quarter', () => {
    const g = Game.create({ seed: 15, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
    g.perform('small:theatre');
    expect(() => g.perform('small:commercial')).toThrow();
    expect(g.calendar().quarters[1]?.state).toBe('booked');
  });

  it('a stance is sticky and changes nothing else', () => {
    const g = Game.create({ seed: 16, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
    g.setStance('side');
    expect(g.stance().key).toBe('side');
    expect(() => g.setStance('nonsense' as 'side')).toThrow();
  });

  it('a career reaches an obituary', () => {
    const g = play(17, 90);
    expect(g.isOver()).toBe(true);
    const ob = g.obituary();
    expect(ob.ambition.verdict.length).toBeGreaterThan(0);
    // Bug: the game stopped on the 90th birthday, before the yearly death, so the obituary said 'still working'.
    const w = g.state;
    const you = w.player.id;
    expect(ob.ended).toBe('age');
    expect(ob.age).toBe(MAX_AGE);
    expect(w.people.get('flags', you) & FLAG.alive).toBe(0);
    expect([...w.log.since(0)].some((e) => e.kind === 'died' && e.actors[0] === you)).toBe(true);
    // Bug: the yearly death skipped the retired, so they lived past 100. The last year-end ran in year - 1.
    const lastYearEnd = yearOf(w.q) - 1;
    for (let i = 0; i < w.people.count; i++) {
      if (w.people.get('flags', i) & FLAG.alive) expect(lastYearEnd - w.people.get('born', i)).toBeLessThan(MAX_AGE);
    }
  });
});

describe('starting points (start.ts)', () => {
  it('every preset starts, and its contacts are real people who know you', () => {
    for (const key of Object.keys(Game.options().backgrounds.reduce((m, b) => ({ ...m, [b.key]: 1 }), {}))) {
      const g = Game.create({ seed: 31, background: key as never, ambition: 'run', size: 'small', warmupYears: 1 });
      const s = g.status();
      expect(s.age).toBeGreaterThanOrEqual(19);
      for (const p of s.people) expect(p.met.length).toBeGreaterThan(0);
    }
  });
  it('a custom start spends its budget and no more', () => {
    const ok = Game.create({ seed: 32, background: 'custom', custom: { age: 30, training: 2, talent: 3, fame: 1, money: 1, connections: 4 }, ambition: 'work', size: 'small', warmupYears: 1 });
    expect(ok.status().age).toBe(30);
    expect(() => Game.create({ seed: 32, background: 'custom', custom: { age: 22, training: 4, talent: 4, fame: 4, money: 4, connections: 4 }, ambition: 'work', size: 'small', warmupYears: 1 })).toThrow(/points/);
  });
});
