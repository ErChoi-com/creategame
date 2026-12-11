/**
 * design/companies-plan.md §4.5, iteration-log 2026-12-10 (user 2026-12-10): dead means frozen, and at
 * collapse everything a studio has is sold off or discarded. A closed studio starts nothing — no new
 * films, no sequels, no series born from its in-flight films — and its row takes no more money: an
 * in-flight film still finishes and releases, but its profit and library never land on the dead row.
 * Its subsidiaries go up for sale through the one company-sale path first, and what finds no buyer
 * goes free; the price goes to the lenders offstage, never to the player.
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { casting, newFilm, newSequel, slate } from '../src/game/market.ts';
import { release } from '../src/game/production.ts';
import { closeStudio } from '../src/game/insolvency.ts';
import { bestBuyerForStudio, transferStudio } from '../src/game/company_sale.ts';
import { CallInFavour, SelfFinanceFilm } from '../src/game/playeractions.ts';
import { Company } from '../src/game/company.ts';
import { isOpen, ownerOf } from '../src/studio/companies.ts';
import { makesFilms } from '../src/studio/studios.ts';
import { STAGE, yearOf } from '../src/game/world.ts';
import { Purpose, Rng, stream } from '../src/core/rng.ts';

const filmStudios = (w: { studios: { count: number; get(c: 'kind', i: number): number } }): number[] =>
  Array.from({ length: w.studios.count }, (_, i) => i).filter((i) => makesFilms(w.studios.get('kind', i)));

const answerDefaults = (g: Game): void => { for (const item of g.inbox()) g.answer(item.id, item.defaultOption); };

/** A world with series in it: one year is not enough for any to be born. */
const worldWithSeries = () => runYears(createWorld(3, SMALL), 2);
const liveHead = (w: { franchises: { count: number; get(c: string, i: number): number } }): { k: number; studio: number } => {
  for (let k = 0; k < w.franchises.count; k++) {
    if (w.franchises.get('alive', k) && !w.franchises.get('playerOwned', k) && !w.franchises.get('parent', k)) {
      return { k, studio: w.franchises.get('studio', k) };
    }
  }
  return { k: -1, studio: -1 };
};

describe('the freeze: a closed studio starts nothing', () => {
  it('newFilm refuses a closed studio, and an open studio still works', () => {
    const w = runYears(createWorld(3, SMALL), 1);
    const st = filmStudios(w)[0] as number;
    const other = filmStudios(w).find((i) => i !== st) as number;
    const d = new WorldDraft(w);
    const r = stream(w.seed, Purpose.slate, 0, 0);
    expect(newFilm(d, r, st, 'studio', 8, 50)).toBeGreaterThanOrEqual(0);
    closeStudio(d, st, yearOf(w.q), w.seed, 10, 0);
    expect(newFilm(d, r, st, 'studio', 8, 50)).toBe(-1);
    expect(newFilm(d, r, other, 'studio', 8, 50)).toBeGreaterThanOrEqual(0);
  });

  it('a series left on a closed studio gets no sequel from the slate, and no direct sequel either', () => {
    const w = worldWithSeries();
    const { k, studio: st } = liveHead(w);
    expect(k).toBeGreaterThanOrEqual(0);
    const d = new WorldDraft(w);
    const year = yearOf(w.q);
    // Stamped closed directly: a series left on a dead studio, as in a pre-fix save.
    d.studios.set('closed', st, year);
    const filmsBefore = d.films.size;
    const lastYearBefore = d.franchises.get('lastYear', k);
    // Winter quarter, when the yearly sequel loop runs.
    d.set('q', w.q - (w.q % 4));
    slate(d, w.seed);
    const after = d.seal();
    for (let f = filmsBefore; f < after.films.count; f++) {
      expect(after.films.get('studio', f)).not.toBe(st);
      expect(after.films.get('franchise', f)).not.toBe(k);
    }
    expect(after.franchises.get('lastYear', k)).toBe(lastYearBefore);
    const d2 = new WorldDraft(w);
    d2.studios.set('closed', st, year);
    expect(newSequel(d2, stream(w.seed, Purpose.franchise, k, year), k, 50)).toBe(-1);
  });
});

describe('the sale-off: a closed studio’s series are sold or ended', () => {
  it('closeStudio sells a live series to an open buyer or ends it', () => {
    const w = worldWithSeries();
    const { k, studio: st } = liveHead(w);
    expect(k).toBeGreaterThanOrEqual(0);
    const d = new WorldDraft(w);
    closeStudio(d, st, yearOf(w.q), w.seed, 10, 0);
    const after = d.seal();
    const sold = after.franchises.get('studio', k) !== st;
    const ended = after.franchises.get('alive', k) === 0;
    expect(sold || ended).toBe(true);
    if (sold) expect(isOpen(after.studios, after.franchises.get('studio', k))).toBe(true);
    expect(after.studios.get('cash', st)).toBe(0);
    expect(after.studios.get('library', st)).toBe(0);
  });

  it('a film finishing after its studio closed starts no series — a TV film proves it, since one always would', () => {
    const w = runYears(createWorld(3, SMALL), 1);
    // A TV film with a lead always becomes a series on release: no chance roll in the way.
    const setupTv = () => {
      const d = new WorldDraft(w);
      const st = filmStudios(w)[0] as number;
      const film = newFilm(d, stream(w.seed, Purpose.slate, 0, 0), st, 'tv', 8, 50);
      expect(film).toBeGreaterThanOrEqual(0);
      casting(d, w.seed);
      const c0 = d.films.get('cast0', film);
      let lead = -1;
      for (let k = 0; k < d.films.get('castN', film); k++) {
        if (d.cast.get('billing', c0 + k) === 0 && d.cast.get('person', c0 + k) >= 0) lead = d.cast.get('person', c0 + k);
      }
      expect(lead).toBeGreaterThanOrEqual(0);
      d.films.set('stage', film, STAGE.post);
      d.films.set('release', film, d.field('q'));
      return { d, st, film };
    };
    // Control: open, the film becomes a series of its studio.
    const open = setupTv();
    release(open.d, w.seed);
    const openAfter = open.d.seal();
    const born = openAfter.films.get('franchise', open.film);
    expect(born).toBeGreaterThanOrEqual(0);
    expect(openAfter.franchises.get('studio', born)).toBe(open.st);
    // Closed before the release: no series, and the dead row stays at zero.
    const closed = setupTv();
    closeStudio(closed.d, closed.st, yearOf(w.q), w.seed, 10, 0);
    release(closed.d, w.seed);
    const after = closed.d.seal();
    expect(after.films.get('franchise', closed.film)).toBe(-1);
    for (let k = 0; k < after.franchises.count; k++) expect(after.franchises.get('studio', k)).not.toBe(closed.st);
    expect(after.studios.get('cash', closed.st)).toBe(0);
    expect(after.studios.get('library', closed.st)).toBe(0);
  });
});

describe('the sale-off: subsidiaries go up for sale before they go free', () => {
  /** A world where a subsidiary of a closing studio has a buyer: the sale follows the draw, as the yearly books do. */
  const findSale = () => {
    for (let seed = 3; seed < 60; seed++) {
      const w = createWorld(seed, SMALL);
      const year = yearOf(w.q);
      const sts = filmStudios(w);
      if (sts.length < 2) continue;
      const [st, sub] = sts as [number, number];
      const d = new WorldDraft(w);
      d.studios.set('owner', sub, st + 1);
      d.studios.set('cash', sub, 500);
      d.studios.set('library', sub, 20);
      const best = bestBuyerForStudio(d, sub, year, seed);
      if (best) return { w, d, st, sub, best, year, seed };
    }
    throw new Error('no seed with a subsidiary buyer');
  };

  it('a subsidiary with a buyer is sold, the buyer pays, and no collapse proceeds reach the player', () => {
    const { w, d, st, sub, best, year, seed } = findSale();
    // A bare world has no player (id -1): stand a real person in as the player, so the
    // collapse sale's wasPlayerOwned branch would have somewhere to pay — and must not.
    const pid = 0;
    d.set('player', { ...w.player, id: pid });
    d.studios.set('playerOwned', st, 1);
    d.studios.set('playerOwned', sub, 1);
    d.people.set('cash', pid, 1000);
    const buyerCashBefore = d.studios.get('cash', best.buyer);
    const value = Company.forRow(d, sub).value(year, seed);
    const chance = Company.forRow(d, sub).saleChanceAt(best.bid, value);
    const draw = stream(seed, Purpose.companies, sub, year, 7).float();
    const sold = draw < chance;
    closeStudio(d, st, year, seed, 10, 0);
    const after = d.seal();
    expect(after.studios.get('closed', st)).toBeGreaterThan(0);
    expect(after.studios.get('cash', st)).toBe(0);
    expect(after.studios.get('library', st)).toBe(0);
    expect(after.people.get('cash', pid)).toBe(1000);
    if (sold) {
      expect(ownerOf(after.studios, sub)).toBe(best.buyer);
      expect(after.studios.get('cash', best.buyer)).toBeCloseTo(buyerCashBefore - best.bid, 5);
      expect(after.studios.get('cash', sub)).toBe(500);
    } else {
      expect(ownerOf(after.studios, sub)).toBe(-1);
    }
  });

  it('transferStudio with collapse:true pays the parent nothing — the flag is the only thing stopping it', () => {
    const { w, d, st, sub, best, year, seed } = findSale();
    const pid = 0;
    d.set('player', { ...w.player, id: pid });
    d.studios.set('playerOwned', st, 1);
    d.studios.set('playerOwned', sub, 1);
    d.people.set('cash', pid, 1000);
    // The seller credit's destination: the sub's owner is the player-owned parent, so
    // without collapse:true the price lands on the parent's cash. The closeStudio test
    // above cannot prove the flag — closeStudio zeroes the parent's cash right after —
    // so this calls transferStudio directly, with a rigged draw so the sale goes through.
    const parentCashBefore = 777;
    d.studios.set('cash', st, parentCashBefore);
    const buyerCashBefore = d.studios.get('cash', best.buyer);
    const res = transferStudio(d, sub, best.buyer, year, { chance: () => true } as unknown as Rng, { playerId: pid, cause: -1, seed, collapse: true });
    expect(res).toBe('sold');
    const after = d.seal();
    expect(ownerOf(after.studios, sub)).toBe(best.buyer);
    expect(after.studios.get('cash', best.buyer)).toBeCloseTo(buyerCashBefore - best.bid, 5);
    expect(after.studios.get('cash', st)).toBe(parentCashBefore);
    expect(after.people.get('cash', pid)).toBe(1000);
    expect(after.studios.get('cash', sub)).toBe(500);
  });

  it('a subsidiary with no buyer goes free', () => {
    const w = createWorld(3, SMALL);
    const year = yearOf(w.q);
    const sts = filmStudios(w);
    const st = sts[0] as number;
    const sub = sts.find((i) => i !== st) as number;
    const d = new WorldDraft(w);
    // Worthless: no cash, no library, no living series.
    d.studios.set('cash', sub, 0);
    d.studios.set('library', sub, 0);
    for (let k = 0; k < d.franchises.size; k++) if (d.franchises.get('studio', k) === sub) d.franchises.set('alive', k, 0);
    expect(Company.forRow(d, sub).value(year, w.seed)).toBe(0);
    d.studios.set('owner', sub, st + 1);
    expect(bestBuyerForStudio(d, sub, year, w.seed)).toBeNull();
    closeStudio(d, st, year, w.seed, 10, 0);
    const after = d.seal();
    expect(after.studios.get('closed', st)).toBeGreaterThan(0);
    expect(ownerOf(after.studios, sub)).toBe(-1);
  });
});

describe('the -1 edge: no outlet when every studio is closed', () => {
  /** A world with every studio stamped closed and a real player standing in it. */
  const closedWorld = () => {
    const w = createWorld(3, SMALL);
    const year = yearOf(w.q);
    const pid = 0;
    const d = new WorldDraft(w);
    d.set('player', { ...w.player, id: pid });
    d.people.set('cash', pid, 1000);
    for (let s = 0; s < d.studios.size; s++) d.studios.set('closed', s, year);
    return d.seal();
  };

  it('SelfFinanceFilm with no outlet is blocked, and apply charges nothing and makes no film', () => {
    const closed = closedWorld();
    const pid = 0;
    expect(new SelfFinanceFilm(50).blocked(closed)).toBe('No studio is open to put it out.');
    const d = new WorldDraft(closed);
    const filmsBefore = d.films.size;
    const bookedBefore = d.people.get('booked', pid);
    new SelfFinanceFilm(50).apply(d, stream(closed.seed, Purpose.slate, 0, 0));
    expect(d.people.get('cash', pid)).toBe(1000);
    expect(d.people.get('booked', pid)).toBe(bookedBefore);
    expect(d.films.size).toBe(filmsBefore);
  });

  it('CallInFavour with no outlet spends no favour and makes no film', () => {
    const closed = closedWorld();
    const from = 1;
    const d = new WorldDraft(closed);
    const filmsBefore = d.films.size;
    const edgesBefore = d.edges.size;
    const bookedBefore = d.people.get('booked', from);
    new CallInFavour(from).apply(d, stream(closed.seed, Purpose.slate, 0, 0));
    expect(d.people.get('booked', from)).toBe(bookedBefore);
    expect(d.films.size).toBe(filmsBefore);
    // The favour was never spent: the guard returns before ensure/changeOwed, so no
    // edge row is even created.
    expect(d.edges.size).toBe(edgesBefore);
  });
});

describe('the freeze in a real game: in-flight films still finish', () => {
  it('a film shooting when its studio closes still releases, and the dead row stays at zero', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g.adminSetPlayer({ cash: 100 });
    g.perform('company:start:0');
    const studio = (g.status() as any).companies[0].id as number;
    g.perform(`company:film:${studio}`, 5);
    const film = (g as any).w.player.bookings.at(-1)?.film as number;
    expect(film).toBeGreaterThanOrEqual(0);
    // Advance until it is shooting or in post: still unmade before that, it would collapse.
    for (let k = 0; k < 12; k++) {
      const stage = (g as any).w.films.get('stage', film);
      if (stage === STAGE.shooting || stage === STAGE.post) break;
      answerDefaults(g);
      g.advance();
    }
    const stage = (g as any).w.films.get('stage', film);
    expect(stage === STAGE.shooting || stage === STAGE.post).toBe(true);
    g.perform(`company:close-now:${studio}`);
    expect((g as any).w.studios.get('closed', studio)).toBeGreaterThan(0);
    for (let k = 0; k < 16; k++) {
      if ((g as any).w.films.get('stage', film) === STAGE.released) break;
      answerDefaults(g);
      g.advance();
    }
    const after = (g as any).w;
    expect(after.films.get('stage', film)).toBe(STAGE.released);
    expect(after.studios.get('cash', studio)).toBe(0);
    expect(after.studios.get('library', studio)).toBe(0);
    for (let k = 0; k < after.franchises.count; k++) expect(after.franchises.get('studio', k)).not.toBe(studio);
  }, 120000);
});
