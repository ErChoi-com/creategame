/** design/part-09 §9.5: a spin-off is a sequel in every way except its name. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { FILM_FLAGS, STAGE, titleOf, yearOf } from '../src/game/world.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { casting, newSequel, offerFacts } from '../src/game/market.ts';
import { Purpose, stream } from '../src/core/rng.ts';
import { filmTitle } from '../src/core/names.ts';
import { GENRES } from '../src/actor/persona.ts';
import { isOpen } from '../src/studio/companies.ts';
import { postQuarters } from '../src/actor/animation.ts';

const start = (seed: number): Game => Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
const answerDefaults = (g: Game): void => { for (const item of g.inbox()) g.answer(item.id, item.defaultOption); };

describe('spin-offs', () => {
  it('studios release some sequels under their own name, and offers say which series they belong to', () => {
    const g = start(3);
    for (let k = 0; k < 120; k++) { answerDefaults(g); g.advance(); }
    const w = g.state;
    let spinoffs = 0, sequels = 0;
    for (let film = 0; film < w.films.count; film++) {
      const series = w.films.get('franchise', film);
      if (series < 0 || w.films.get('installment', film) < 2) continue;
      sequels++;
      if (!(w.films.get('honours', film) & FILM_FLAGS.spinoff)) continue;
      spinoffs++;
      const first = titleOf(w, w.franchises.get('first', series));
      // Its own name: the film's own title, in its own genre, never its series' name.
      expect(titleOf(w, film)).toBe(filmTitle(w.seed, film, 0, GENRES[w.films.get('genre', film)]));
      expect(titleOf(w, film).startsWith(first)).toBe(false);
      if (w.films.get('stage', film) === STAGE.released) expect(JSON.stringify(g.filmReviews(film) ?? titleOf(w, film))).toContain(titleOf(w, film));
      const row = w.films.get('cast0', film);
      if (row >= 0) expect(offerFacts(w, row).spinoffOf).toBe(first);
    }
    expect(spinoffs).toBeGreaterThan(0);
    expect(spinoffs).toBeLessThan(sequels / 2);
  }, 120000);

  it('an owner can make a spin-off: it takes the next number, has its own name, and survives a save', () => {
    const g = start(3);
    answerDefaults(g);
    const d = new WorldDraft(g.state);
    const k = 0;
    d.franchises.set('alive', k, 1);
    d.franchises.set('playerOwned', k, 1);
    d.franchises.set('audience', k, 80);
    d.franchises.set('lastYear', k, yearOf(g.state.q) - 3);
    d.people.set('cash', g.state.player.id, 500);
    g.debugger['g'].adopt(d.seal());
    const offered = g.availableActions().filter((a) => a.id === `sequel:self_finance:${k}` || a.id === `spinoff:self_finance:${k}`);
    expect(offered.map((a) => a.label)).toEqual(['Make the next sequel yourself', 'Make a spin-off yourself']);
    g.perform(`spinoff:self_finance:${k}`, 20);
    const w = g.state;
    const film = w.player.bookings.at(-1)!.film;
    expect(w.films.get('franchise', film)).toBe(k);
    expect(w.films.get('installment', film)).toBeGreaterThan(w.franchises.get('installments', k));
    const title = titleOf(w, film);
    expect(title).toBe(filmTitle(w.seed, film, 0, GENRES[w.films.get('genre', film)]));
    expect(title).not.toBe(titleOf(w, w.franchises.get('first', k)));
    expect(g.calendar().quarters.some((x) => x.what?.includes(title))).toBe(true);
    expect(titleOf(Game.load(g.save()).state, film)).toBe(title);
  });
});

/** §9.5: a sequel keeps its characters. Before this, 4% of sequels kept their lead, free ones included. */
describe('returning cast', () => {
  /** A world where you played `billing` in the last film of a series, and that series is making another. */
  function nextFilm(billing: number, spinoff: boolean, bookedBits = 0, indisp = 12) {
    const g = start(3);
    for (let k = 0; k < 60; k++) { answerDefaults(g); g.advance(); }
    const d = new WorldDraft(g.state);
    const pid = g.state.player.id;
    const c = d.cast;
    let k = -1, old = -1;
    for (let i = 0; i < d.franchises.size && k < 0; i++) {
      const last = d.franchises.get('last', i) - 1;
      if (last < 0) continue;
      // Only a living series at an open studio can make another film: a closed studio starts nothing.
      if (d.franchises.get('alive', i) !== 1 || !isOpen(d.studios, d.franchises.get('studio', i))) continue;
      const from = d.films.get('cast0', last);
      for (let row = from; row < from + d.films.get('castN', last); row++) if (c.get('billing', row) === billing && c.get('person', row) >= 0) { k = i; old = row; break; }
    }
    expect(k).toBeGreaterThanOrEqual(0);
    const last = d.franchises.get('last', k) - 1;
    const from = d.films.get('cast0', last);
    // You are the only one of that billing with notices worth a spin-off.
    for (let row = from; row < from + d.films.get('castN', last); row++) c.set('notices', row, 1);
    c.set('person', old, pid);
    c.set('notices', old, 99);
    if (billing === 0) d.franchises.set('lead', k, pid);
    d.people.set('booked', pid, bookedBits);
    d.franchises.set('indisp', k, indisp);
    for (const film of d.field('live')) if (d.films.get('stage', film) === STAGE.casting) d.films.set('stage', film, STAGE.dead);
    const film = newSequel(d, stream(g.state.seed, Purpose.casting, 999999, 1), k, 60, spinoff ? 'spinoff' : 'main');
    casting(d, g.state.seed);
    const w = d.seal();
    const rows = Array.from({ length: w.films.get('castN', film) }, (_, i) => w.films.get('cast0', film) + i);
    const mine = rows.filter((row) => w.cast.get('person', row) === pid);
    // Your own applications can bring other offers on the same film; `back` is the part you are asked back to.
    return { w, film, mine, back: mine.filter((row) => offerFacts(w, row).returning) };
  }

  it('asks you back as your character, and says so', () => {
    const { w, back } = nextFilm(0, false);
    expect(back).toHaveLength(1);
    expect(w.cast.get('billing', back[0]!)).toBe(0);
    expect(w.cast.get('pending', back[0]!)).toBe(1);
  }, 120000);

  it('recasts a character whose actor is booked', () => {
    expect(nextFilm(0, false, 0xffff).mine).toHaveLength(0);
  }, 120000);

  it('pushes the dates to fit a returning lead, further for one the series needs', () => {
    const sixBusy = 0b111111; // booked this quarter and the next five
    const needed = nextFilm(0, false, sixBusy, 100);
    expect(needed.back).toHaveLength(1);
    const f = needed.w.films;
    expect(f.get('start', needed.film)).toBe(needed.w.q + 6);
    // The post that follows depends on the medium (an animated sequel has a longer post).
    expect(f.get('release', needed.film)).toBe(f.get('start', needed.film) + f.get('quarters', needed.film) + postQuarters(f.get('animation', needed.film) === 1));
    expect(nextFilm(0, false, sixBusy, 12).back).toHaveLength(0);
  }, 240000);

  it('gives the best-reviewed supporting character the lead of a spin-off', () => {
    const { w, back } = nextFilm(1, true);
    expect(back).toHaveLength(1);
    expect(w.cast.get('billing', back[0]!)).toBe(0);
  }, 120000);
});
