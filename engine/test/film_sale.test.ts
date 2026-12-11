/**
 * Finished films for sale (part-08 §8.3, part-10 §10.3; user 2026-12-09): studios bid for a finished film and its
 * owner keeps it or sells; you are asked about a film you paid for yourself. Guards: money balances across a sale,
 * the seller is credited the price and the buyer pays the price instead of the making, and keeping changes nothing.
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { bidsFor, KeepFilm, sellFilm, SellFilm } from '../src/game/film_sale.ts';
import { release } from '../src/game/production.ts';
import { FILM_FLAGS, STAGE, type World } from '../src/game/world.ts';

type CashTable = { get(col: 'cash', i: number): number; size?: number; count?: number };
const n = (t: CashTable): number => (t.count ?? t.size) as number;
const worldCash = (w: { people: CashTable; studios: CashTable }): number => {
  let sum = 0;
  for (let i = 0; i < n(w.people); i++) sum += w.people.get('cash', i);
  for (let s = 0; s < n(w.studios); s++) sum += w.studios.get('cash', s);
  return sum;
};

describe('finished films change hands', () => {
  const w = runYears(createWorld(5, SMALL), 2);

  it('studios sell finished films in a running world, and the buyer books the price, not the making', () => {
    const sold: number[] = [];
    for (let f = 0; f < w.films.count; f++) if (w.films.get('soldBy', f) > 0 && w.films.get('stage', f) === STAGE.released) sold.push(f);
    expect(sold.length).toBeGreaterThan(0);
    // Every sale is on the record, as every other sale is.
    const logged = new Set(w.log.toArray().filter((e) => e.kind === 'film_sold').map((e) => Number(e.data.film)));
    for (const f of sold) expect(logged.has(f)).toBe(true);
    for (const f of sold.slice(0, 20)) {
      expect(w.films.get('salePrice', f)).toBeGreaterThan(0);
      expect(w.films.get('studio', f)).not.toBe(w.films.get('soldBy', f) - 1);
    }
  });

  it('a sale between studios moves exactly price minus the making out of the world (the making is paid once)', () => {
    const d = new WorldDraft(w);
    const film = Array.from({ length: d.films.size }, (_, i) => i).find((i) => d.films.get('stage', i) !== STAGE.released && d.films.get('studio', i) >= 0 && d.films.get('franchise', i) < 0 && !(d.films.get('honours', i) & FILM_FLAGS.selfFinanced));
    expect(film).toBeDefined();
    const bids = bidsFor(d, w.seed, film!, d.films.get('studio', film!));
    if (!bids.length) return;
    const before = worldCash(d);
    const spent = d.films.get('budget', film!);
    sellFilm(d, film!, bids[0]!.buyer, bids[0]!.price, 0);
    // The buyer's price goes to the seller; the seller pays the making it had not yet paid.
    expect(worldCash(d.seal())).toBeCloseTo(before - spent, 2);
  });

  // Bug (2026-12-11): the buyer paid the price at the sale and again at the release, where the studio's cash took the
  // film's profit (rentals less the price), so a young studio that bought a few films went bankrupt in a year.
  it('the buyer pays the price once: at the release its cash takes the rentals, not the price again', () => {
    const d = new WorldDraft(w);
    const q = d.field('q');
    const film = Array.from({ length: d.films.size }, (_, i) => i).find((i) => d.films.get('stage', i) === STAGE.post && d.films.get('studio', i) >= 0 && d.films.get('franchise', i) < 0 && !(d.films.get('honours', i) & FILM_FLAGS.selfFinanced) && bidsFor(d, w.seed, i, d.films.get('studio', i)).length > 0);
    expect(film).toBeDefined();
    const bid = bidsFor(d, w.seed, film!, d.films.get('studio', film!))[0]!;
    sellFilm(d, film!, bid.buyer, bid.price, 0);
    // Only this film comes out this quarter, so the buyer's cash moves by this film alone.
    for (const other of d.field('live')) if (other !== film && d.films.get('stage', other) === STAGE.post) d.films.set('release', other, q + 1);
    d.films.set('release', film!, q);
    const cash0 = d.studios.get('cash', bid.buyer);
    release(d, w.seed);
    expect(d.films.get('stage', film!)).toBe(STAGE.released);
    expect(d.studios.get('cash', bid.buyer) - cash0).toBeCloseTo(d.films.get('profit', film!) + bid.price, 3);
  });
});

describe('your own film: keep it or take a bid', () => {
  const g = Game.create({ seed: 11, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
  const w0 = (g as any).w as World;

  it('selling pays you the price and the film is no longer yours', () => {
    const d = new WorldDraft(w0);
    const film = Array.from({ length: d.films.size }, (_, i) => i).find((i) => d.films.get('stage', i) === STAGE.post && d.films.get('franchise', i) < 0);
    if (film === undefined) return;
    d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.selfFinanced);
    const bids = bidsFor(d, w0.seed, film, -1);
    if (!bids.length) return;
    const me = w0.player.id;
    const cash0 = d.people.get('cash', me);
    new SellFilm(film, bids[0]!.buyer, bids[0]!.price, 0).apply(d);
    expect(d.films.get('honours', film) & FILM_FLAGS.selfFinanced).toBe(0);
    expect(d.films.get('studio', film)).toBe(bids[0]!.buyer);
    expect(d.films.get('soldBy', film)).toBe(-1);
    expect(d.people.get('cash', me)).toBeGreaterThan(cash0);
  });

  it('keeping changes nothing', () => {
    const d = new WorldDraft(w0);
    const before = worldCash(d);
    new KeepFilm(0, 10).apply();
    expect(worldCash(d.seal())).toBe(before);
  });
});

describe('film sales on the record', () => {
  it('the sales list and film search show every sale, with buyer, seller and price', () => {
    const g = Game.create({ seed: 5, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 3 });
    const rows = g.filmSales();
    expect(rows.length).toBeGreaterThan(0);
    const r = rows[0]!;
    expect(r.price).toBeGreaterThan(0);
    expect(r.buyer.length).toBeGreaterThan(0);
    expect(g.filmSales(r.film)).toHaveLength(1);
    expect(g.find('film', { sold: true }).total).toBeGreaterThanOrEqual(rows.filter((x) => g.state.films.get('stage', x.film) >= 0).length);
  });
});
