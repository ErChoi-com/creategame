/**
 * The cult film (part-09 §9.9, .planning/09-CULT-FILMS-PLAN.md): a flop with something in it finds its audience
 * years later, the world decides how fast, and the reappraisal pays its people without rewriting what it scored.
 */
import { describe, expect, it } from 'vitest';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { cultYear, promiseOf } from '../src/game/cult.ts';
import { FLAG, STAGE, yearOf } from '../src/game/world.ts';
import {
  CULT_THRESHOLD, REAPPRAISED_BASE, cultGrowth, cultLines, cultPromise, encodeFollowing, followingOf, isReappraised,
} from '../src/world/cult.ts';

const scale = { audience: 54, audienceSpread: 7, critic: 51, criticSpread: 9 };
const world = { genreHeat: 50, meanHeat: 50, studioOpen: true, bestPrestige: 40, luck: 0.5 };

describe('which films can become cult films (§9.9)', () => {
  it('a film its audience liked has nothing to be found', () => {
    expect(cultPromise(60, 80, true, true, scale)).toBe(0);
  });

  it('a flop the critics liked has a chance, and a deeper flop more of one', () => {
    const shallow = cultPromise(46, 66, false, false, scale);
    const deep = cultPromise(38, 66, false, false, scale);
    expect(shallow).toBeGreaterThan(0);
    expect(deep).toBeGreaterThan(shallow);
  });

  it('a cut the studio took away, or a performance past the film, is a reason to go back even when critics shrugged', () => {
    const plain = cultPromise(40, 45, false, false, scale);
    expect(cultPromise(40, 45, true, false, scale)).toBeGreaterThan(plain);
    expect(cultPromise(40, 45, false, true, scale)).toBeGreaterThan(plain);
  });

  it('with no measured scale the doc’s own lines stand (45 and 62)', () => {
    expect(cultLines(null)).toMatchObject({ audience: 45, critic: 62 });
  });
});

describe('how fast a following grows: the world decides (plan 09 §2)', () => {
  it('nobody looks back in the first years, and after long enough nobody new does', () => {
    expect(cultGrowth(1, 1, world)).toBe(0);
    expect(cultGrowth(1, 10, world)).toBeGreaterThan(0);
    expect(cultGrowth(1, 60, world)).toBe(0);
  });

  it('its genre booming again, its studio still open and its people famous now each speed it up', () => {
    const base = cultGrowth(1, 10, world);
    expect(cultGrowth(1, 10, { ...world, genreHeat: 75 })).toBeGreaterThan(base);
    expect(cultGrowth(1, 10, { ...world, studioOpen: false })).toBeLessThan(base);
    expect(cultGrowth(1, 10, { ...world, bestPrestige: 80 })).toBeGreaterThan(base);
  });

  it('the byte that stores it keeps half points and marks a reappraised film', () => {
    expect(followingOf(encodeFollowing(33.5))).toBe(33.5);
    expect(isReappraised(encodeFollowing(100))).toBe(false);
    expect(isReappraised(REAPPRAISED_BASE)).toBe(true);
  });
});

describe('a reappraisal (§9.9)', () => {
  const w0 = runYears(createWorld(21, SMALL), 3);
  // Pick a released studio film with a living director and cast, and make it a flop the critics liked.
  const pick = (): number => {
    for (let film = 0; film < w0.films.count; film++) {
      if (w0.films.get('stage', film) !== STAGE.released || w0.films.get('castN', film) < 2) continue;
      const dir = w0.films.get('director', film);
      if (dir < 0 || (w0.people.get('flags', dir) & FLAG.alive) === 0 || w0.films.get('studio', film) < 0) continue;
      return film;
    }
    throw new Error('no film');
  };
  const film = pick();
  const setUp = (): WorldDraft => {
    const d = new WorldDraft(w0);
    d.films.set('audience', film, 36);
    d.films.set('critic', film, 70);
    d.films.set('release', film, d.field('q') - 4 * 15);
    d.films.set('cult', film, encodeFollowing(CULT_THRESHOLD - 0.5));
    return new WorldDraft(d.seal());
  };

  it('pushes a film near the line over it, logs it, and lifts the people who made it', () => {
    const d = setUp();
    expect(promiseOf(d, film)).toBeGreaterThan(0);
    const dir = d.films.get('director', film);
    const before = d.people.get('prestige', dir);
    cultYear(d, w0.seed);
    const w = d.seal();
    expect(isReappraised(w.films.get('cult', film))).toBe(true);
    expect(w.people.get('prestige', dir)).toBeGreaterThan(before);
    const ev = [...w.log.since(w0.log.size)].find((e) => e.kind === 'reappraised');
    expect(ev?.data.film).toBe(film);
    expect(ev?.actors).toContain(dir);
  });

  it('never rewrites what the film scored', () => {
    const d = setUp();
    cultYear(d, w0.seed);
    const w = d.seal();
    expect(w.films.get('critic', film)).toBeCloseTo(70, 3);
    expect(w.films.get('audience', film)).toBeCloseTo(36, 3);
  });

  it('pays its people again the next year, out of its studio’s money', () => {
    const d = setUp();
    cultYear(d, w0.seed);
    const d2 = new WorldDraft(d.seal());
    const studio = d2.films.get('studio', film);
    const studioCash = d2.studios.get('cash', studio);
    const first = d2.films.get('cast0', film);
    const people: number[] = [];
    for (let k = 0; k < d2.films.get('castN', film); k++) {
      const person = d2.cast.get('person', first + k);
      if (d2.cast.get('film', first + k) === film && person >= 0 && (d2.people.get('flags', person) & FLAG.alive) !== 0) people.push(person);
    }
    const income = (): number => people.reduce((s, p) => s + d2.people.get('yIncome', p), 0);
    const pay = income();
    cultYear(d2, w0.seed);
    const after = income();
    expect(after).toBeGreaterThan(pay);
    expect(d2.studios.get('cash', studio)).toBeLessThan(studioCash);
    expect(d2.films.get('cult', film)).toBe(REAPPRAISED_BASE + 1);
  });

  it('happens on its own in a world left to run, years after release', () => {
    const w = runYears(createWorld(5, SMALL), 30);
    const found = [...w.log.since(0)].filter((e) => e.kind === 'reappraised');
    expect(found.length).toBeGreaterThan(0);
    for (const e of found) expect(Number(e.data.years)).toBeGreaterThanOrEqual(3);
    expect(yearOf(w.q)).toBeGreaterThan(2050);
  }, 120000);
});
