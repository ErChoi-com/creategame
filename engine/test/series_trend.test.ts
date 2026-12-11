/** design/part-09-genres-franchises-and-tie-ins.md §9.5 — the margin trend: what a series' last result changes. */
import { isOpen } from '../src/studio/companies.ts';
import { describe, expect, it } from 'vitest';
import { trendBacking } from '../src/genre/franchise.ts';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { buildPool, castFilm, newSequel } from '../src/game/market.ts';
import { leadAsk, seriesBacking, setSeriesLead } from '../src/game/series.ts';
import { toSave, fromSave } from '../src/game/save.ts';
import { stream, Purpose } from '../src/core/rng.ts';
import { CAST_FLAGS, FILM_FLAGS, FLAG, ROLE } from '../src/game/world.ts';

describe('the margin trend (§9.5)', () => {
  it('backs a rise and cuts a fall, more when the result is big for the studio', () => {
    expect(trendBacking(1, 3)).toBe(1);
    expect(trendBacking(2, 0)).toBe(1);
    expect(trendBacking(2, 1)).toBeGreaterThan(1);
    expect(trendBacking(2, 5)).toBeGreaterThan(trendBacking(2, 1));
    expect(trendBacking(0.5, 5)).toBeLessThan(trendBacking(0.5, 1));
    expect(trendBacking(0.5, 1)).toBeLessThan(1);
  });

  // Guards the lead's ask: it follows the trend, is cost and not scale, and no other part gets it.
  it('a series lead who signs again is paid by the trend, off screen', () => {
    const world = Game.create({ seed: 3, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 12 }).state;
    // Every series has a last film; make that one a big rise, so a lead's ask is clearly above 1.
    const base = new WorldDraft(world);
    const people = base.people;
    const directors: number[] = [];
    for (let i = 0; i < people.size; i++) if (people.get('role', i) & ROLE.director && (people.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) directors.push(i);
    let signed = 0;
    for (let k = 0; k < world.franchises.count && signed < 3; k++) {
      const last = world.franchises.get('last', k) - 1;
      // A closed studio's row takes no writes (core/store.ts freeze), so the setup below needs an open one.
      if (last < 0 || world.franchises.get('lead', k) < 0 || !isOpen(world.studios, world.franchises.get('studio', k))) continue;
      const d = new WorldDraft(world);
      const studio = d.franchises.get('studio', k);
      setSeriesLead(d, k, d.franchises.get('lead', k), 100);
      d.franchises.set('prev', k, 0);
      d.studios.set('usualRoi', studio, d.films.get('roi', last) / 3);
      d.studios.set('usualResult', studio, 0.01);
      d.films.set('profit', last, 100);
      expect(seriesBacking(d, k, studio)).toBeGreaterThan(1.4);
      const film = newSequel(d, stream(world.seed, Purpose.franchise, k, 1), k, 40, 'main');
      const screen = d.films.get('budget', film) - d.films.get('extraPay', film);
      castFilm(d, world.seed, film, buildPool(d), directors);
      const row = d.films.get('cast0', film);
      if (d.films.get('castN', film) === 0 || d.cast.get('person', row) !== d.franchises.get('lead', k)) continue;
      signed++;
      const ask = leadAsk(d, row, d.cast.get('person', row), world.player.id);
      expect(ask).toBeGreaterThan(1.4);
      expect(leadAsk(d, row + 1, d.cast.get('person', row + 1), world.player.id)).toBe(1);
      // On a film you pay for, you do not bill yourself an ask.
      const lead = d.cast.get('person', row);
      d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.selfFinanced);
      expect(leadAsk(d, row, lead, lead)).toBe(1);
      // Besides the ask, the studio may have added parts (market.ts studioAddsParts): their fees, and the rewrite they bring.
      let added = 0;
      for (let r = row; r < row + d.films.get('castN', film); r++) if (d.cast.get('flags', r) & CAST_FLAGS.added && d.cast.get('person', r) >= 0) added += d.cast.get('fee', r);
      const rewrite = d.seal().log.toArray().filter((e) => e.kind === 'script_rewrite' && e.data.film === film).reduce((s, e) => s + (e.data.fee as number), 0);
      expect(d.films.get('extraPay', film)).toBeCloseTo(d.cast.get('fee', row) * (1 - 1 / ask) + added + rewrite, 2);
      expect(d.films.get('budget', film) - d.films.get('extraPay', film)).toBeCloseTo(screen, 2);
    }
    expect(signed).toBeGreaterThan(0);
  }, 120_000);

  it('keeps what the trend reads through a save', () => {
    const world = Game.create({ seed: 3, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 20 }).state;
    const back = fromSave(JSON.parse(JSON.stringify(toSave(world))));
    let compared = 0;
    for (let k = 0; k < world.franchises.count; k++) {
      expect(back.franchises.get('prev', k)).toBe(world.franchises.get('prev', k));
      if (world.franchises.get('prev', k) > 0) compared++;
    }
    expect(compared).toBeGreaterThan(0);
    expect(back.studios.get('usualResult', 0)).toBeGreaterThan(0);
    expect(back.studios.get('usualRoi', 0)).toBe(world.studios.get('usualRoi', 0));
    const film = world.franchises.get('last', 0) - 1;
    expect(back.films.get('profit', film)).toBe(world.films.get('profit', film));
  }, 120_000);
});
