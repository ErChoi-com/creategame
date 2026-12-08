// part-08 §8.6 and mogul-features step 3: a film's date matters. Seasons and the films out with it move its opening,
// studios pick the date, you pick it on a film that is yours, and voters forget early films.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { release, shoot } from '../src/game/production.ts';
import { player } from '../src/game/inbox.ts';
import { awardsMemory, crowdFactor, MARKET_RANGES, releaseMarket, SEASON_RANGES, seasonFactor, seasonShape, SPAN_YEARS } from '../src/world/seasons.ts';
import { FILM_FLAGS, STAGE } from '../src/game/world.ts';
import { Rng } from '../src/core/rng.ts';

describe('the season is a fact about each world', () => {
  it('averages exactly 1 over a year, so it moves money between quarters and never adds any', () => {
    for (const seed of [1, 2, 3]) for (const y of [0, 7, 23]) {
      const year = [0, 1, 2, 3].map((k) => seasonFactor(seed, 4 * y + k));
      expect(year.reduce((a, b) => a + b, 0) / 4).toBeCloseTo(1, 9);
    }
  });

  // Bug: every swing in moviegoing took exactly ten years, because each span was a decade (user 2026-12-04).
  it('swings moviegoing over spans of different lengths, the same however the years are read', () => {
    const line = Array.from({ length: 201 }, (_, y) => seasonShape(7, y).audience);
    const slopes = line.slice(1).map((x, y) => x - (line[y] as number));
    const kinks: number[] = [];
    for (let y = 1; y < slopes.length; y++) if (Math.abs((slopes[y] as number) - (slopes[y - 1] as number)) > 1e-9) kinks.push(y);
    const gaps = kinks.slice(1).map((k, i) => k - (kinks[i] as number)).filter((g) => g > 1);
    expect(new Set(gaps).size).toBeGreaterThan(2);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(SPAN_YEARS[0] - 1);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(SPAN_YEARS[1] + 1);
    // Another world read in between, and the years read backwards, change nothing.
    seasonShape(8, 150);
    expect(Array.from({ length: 201 }, (_, y) => seasonShape(7, 200 - y).audience).reverse()).toEqual(line);
  });

  it('every world draws its own shape inside the ranges, and it drifts from decade to decade', () => {
    // Bug guard: no season number is fixed; each is a range drawn per world (user, 2026-12-03).
    const shapes = [1, 2, 3, 4].map((seed) => seasonShape(seed, 0));
    for (const s of shapes) for (const [k, [lo, hi]] of Object.entries(SEASON_RANGES)) {
      expect(s[k as keyof typeof SEASON_RANGES]).toBeGreaterThanOrEqual(lo);
      expect(s[k as keyof typeof SEASON_RANGES]).toBeLessThanOrEqual(hi);
    }
    expect(new Set(shapes.map((s) => s.summer)).size).toBe(4);
    expect(seasonShape(1, 0).summer).not.toBe(seasonShape(1, 25).summer);
    for (const [k, [lo, hi]] of Object.entries(MARKET_RANGES)) {
      const v = releaseMarket(5)[k as keyof typeof MARKET_RANGES];
      expect(v).toBeGreaterThanOrEqual(lo);
      expect(v).toBeLessThanOrEqual(hi);
    }
  });

  it('a crowded quarter cuts an opening, an empty one lifts it, and a typical one leaves it alone', () => {
    expect(crowdFactor(100, 100, 0.3)).toBeCloseTo(1, 9);
    expect(crowdFactor(0, 100, 0.3)).toBeGreaterThan(1);
    expect(crowdFactor(300, 100, 0.3)).toBeLessThan(1);
    expect(crowdFactor(300, undefined, 0.3)).toBe(1);
  });

  it('voters remember a year-end film in full and an early one less', () => {
    expect(awardsMemory(0.05, 3)).toBe(1);
    expect(awardsMemory(0.05, 0)).toBeLessThan(awardsMemory(0.05, 2));
  });
});

describe('every film gets a date', () => {
  it('a film that wraps is dated within the window, and its release reports the date it had', () => {
    let g = Game.create({ seed: 5, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
    let checked = 0;
    for (let k = 0; k < 6 && checked === 0; k++) {
      const w = g.state;
      const wrapping = w.live.filter((x) => w.films.get('stage', x) === STAGE.shooting && w.films.get('start', x) + w.films.get('quarters', x) - 1 === w.q);
      const d = new WorldDraft(w);
      shoot(d, w.seed);
      for (const film of wrapping) {
        if (d.films.get('stage', film) !== STAGE.post) continue;
        const was = w.films.get('release', film);
        expect(d.films.get('release', film)).toBeGreaterThanOrEqual(Math.max(was, w.q + 1));
        expect(d.films.get('release', film)).toBeLessThan(Math.max(was, w.q + 1) + 4);
        checked++;
      }
      g.advance();
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('you choose the date of a film you paid for: one question, the studio’s pick first', () => {
    let g = Game.create({ seed: 5, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
    for (let k = 0; k < 6; k++) {
      const w = g.state;
      const film = w.live.find((x) => w.films.get('stage', x) === STAGE.shooting && w.films.get('start', x) + w.films.get('quarters', x) - 1 === w.q);
      if (film !== undefined) {
        const d = new WorldDraft(w);
        d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.selfFinanced);
        shoot(d, w.seed);
        const item = player(d).inbox.find((x) => x.kind === 'release_date' && x.film === film);
        expect(item).toBeDefined();
        expect(item!.options.length).toBe(4);
        const later = item!.options[item!.options.length - 1]!;
        later.apply(d, new Rng(1));
        expect(d.films.get('release', film)).toBe(Number(later.id.split(':')[2]));
        // It does not come out before that date.
        release(d, w.seed);
        expect(d.films.get('stage', film)).toBe(STAGE.post);
        return;
      }
      g.advance();
    }
    throw new Error('no film wrapped');
  });
});
