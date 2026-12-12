/** part-09 §9.12–§9.12a — what a series is worth to whoever holds it, and how a rival buys it. */
import { goalValue } from '../src/studio/goals.ts';
import { seriesLean } from '../src/game/studio_goals.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { askingPrice } from '../src/game/franchise_sale.ts';
import { familyOf, forecastSequel, isShow, seriesReads } from '../src/game/series.ts';
import { bestBid, endOdds, sequelBudget, seriesWorth } from '../src/game/series_worth.ts';
import { makesFilms } from '../src/studio/studios.ts';
import { yearOf, type World } from '../src/game/world.ts';

let world: World;
/** Living film series (not shows) held by an open studio, worth something, most valuable first. */
let films: number[];

beforeAll(() => {
  world = Game.create({ seed: 11, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 15 }).state;
  const fr = world.franchises;
  films = [];
  for (let k = 0; k < fr.count; k++) {
    const st = fr.get('studio', k);
    if (fr.get('alive', k) && st >= 0 && !world.studios.get('closed', st) && !isShow(world, k) && fr.get('worth', k) > 1) films.push(k);
  }
  films.sort((a, b) => fr.get('worth', b) - fr.get('worth', a));
}, 120_000);

describe('a series’ worth', () => {
  it('is worked out for the series a world has', () => {
    expect(films.length).toBeGreaterThan(0);
  });

  it('falls the longer the series has gone without a film', () => {
    const k = films[0]!;
    const d = new WorldDraft(world);
    const fresh = seriesWorth(d, k);
    d.franchises.set('lastYear', k, yearOf(world.q) - 8);
    expect(seriesWorth(d, k)).toBeLessThan(fresh);
  });

  // Bug (2026-12-11): every film down the line was priced as if it were the next one, so a strong series was worth a
  // run of fifteen films where it really had two or three. Each film further on pulls less (sequelPull).
  // Bug (2026-12-11, later): a film four ahead still read the last real film's opening and reception, skipping the three
  // between, so a hit's pull never faded; real series open about a fifth lower with each film from the third on. Each
  // film is now read from the one before it as that one is expected to land.
  it('counts films further down the line for less than the next one, each read from the one before', () => {
    const k = films[0]!;
    const st = world.franchises.get('studio', k);
    const reads = seriesReads(new WorldDraft(world));
    const budget = sequelBudget(new WorldDraft(world), k);
    const next = forecastSequel(reads, k, st, budget);
    let later = next;
    for (let n = 0; n < 4; n++) later = forecastSequel(reads, k, st, budget, [], later);
    expect(later.installment).toBe(next.installment + 4);
    expect(later.release).toBeGreaterThan(next.release);
    expect(later.edge).toBeLessThan(next.edge);
    expect(later.profit).toBeLessThan(next.profit);
  });

  it('a series whose studio has closed keeps the worth it had; to any other closed studio it is worth nothing', () => {
    const k = films[0]!;
    const d = new WorldDraft(world);
    const st = d.franchises.get('studio', k);
    const other = (st + 1) % d.studios.size;
    d.studios.set('closed', st, yearOf(world.q));
    d.studios.set('closed', other, yearOf(world.q));
    expect(seriesWorth(d, k)).toBe(d.franchises.get('worth', k));
    expect(seriesWorth(d, k, other)).toBe(0);
  });

  it('a film is likelier to end its series the less the audience is expected to like it, and nothing ends one before a world has measured how films land', () => {
    const k = films[0]!;
    const st = world.franchises.get('studio', k);
    const d = new WorldDraft(world);
    const f = forecastSequel(seriesReads(d), k, st, sequelBudget(d, k));
    expect(world.norms?.spread).toBeDefined();
    const odds = endOdds(world.norms, f, 20);
    expect(odds).toBeGreaterThan(0);
    expect(odds).toBeLessThan(1);
    expect(endOdds(world.norms, { ...f, audience: f.audience - 10 }, 20)).toBeGreaterThan(odds);
    expect(endOdds({ ...world.norms!, spread: undefined }, f, 20)).toBe(0);
  });
});

describe('a rival buying a series', () => {
  // Bug (2026-12-11): a rival paid the holder's worth times a taste ratio that never showed up in its films, and
  // paid away all of it, so nine sales in ten lost money. It now bids what the series would earn in its own hands
  // and pays only what it takes to beat the asking price and the next rival. Since 2026-12-12 'its own hands' include
  // its goals: a rival in the business of series values one past its money (open-calendar §15.5a).
  it('wins only when the series is worth more to it than the asking price, pays no more than that, and is never the holder or a group', () => {
    const d = new WorldDraft(world);
    for (let s = 0; s < d.studios.size; s++) d.studios.set('cash', s, 1e6);
    for (let k = 0; k < d.franchises.size; k++) {
      if (d.franchises.get('parent', k) || !d.franchises.get('alive', k)) continue;
      const won = bestBid(d, k);
      if (!won) continue;
      // What it is worth to the buyer: its money, as the buyer's goals value it (studio goals, §15.5a).
      const theirs = familyOf(d, k).filter((m) => d.franchises.get('alive', m)).reduce((sum, m) => sum + goalValue(seriesWorth(d, m, won.buyer), seriesLean(d, d.field('seed'), m, won.buyer)), 0);
      expect(won.buyer).not.toBe(d.franchises.get('studio', k));
      expect(makesFilms(d.studios.get('kind', won.buyer))).toBe(true);
      expect(won.price).toBeGreaterThanOrEqual(askingPrice(d, k) - 1e-9);
      expect(won.price).toBeLessThanOrEqual(theirs + 1e-9);
    }
  });

  it('nobody buys when no rival can pay the asking price', () => {
    const d = new WorldDraft(world);
    for (let s = 0; s < d.studios.size; s++) d.studios.set('cash', s, 0);
    for (const k of films) expect(bestBid(d, k)).toBeNull();
  });
});
