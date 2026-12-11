// part-11 §11 and mogul-features step 2: whoever dies or retires before a film is shot leaves it, and casting refills the part.
import { describe, expect, it } from 'vitest';
import { WorldDraft } from '../src/game/draft.ts';
import { Game } from '../src/game/index.ts';
import { casting, leaveFilm } from '../src/game/market.ts';
import { extendShoot, loseFromFilm } from '../src/game/production.ts';
import { player, setPlayer } from '../src/game/inbox.ts';
import { bookQuarters } from '../src/game/calendar.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { fromBase64, toBase64 } from '../src/core/store.ts';
import { bookingMask, CAST_FLAGS, FLAG, STAGE, type World } from '../src/game/world.ts';
import { die } from '../src/game/identity.ts';
import { Rng } from '../src/core/rng.ts';

/** A booked film with a filled supporting part, and the person in it. */
function bookedPart(w: World): { film: number; row: number; person: number } | null {
  for (const film of w.live) {
    if (w.films.get('stage', film) !== STAGE.booked) continue;
    for (let row = w.films.get('cast0', film), end = row + w.films.get('castN', film); row < end; row++) {
      const person = w.cast.get('person', row);
      if (person >= 0 && w.cast.get('billing', row) === 1 && person !== w.player.id) return { film, row, person };
    }
  }
  return null;
}

describe('a part someone leaves is recast', () => {
  it('the part goes empty, their quarters free up, and the next casting step fills it with someone else', () => {
    // Bug: the dead and the retired stayed cast and were paid and credited for films shot after they were gone.
    const g = Game.create({ seed: 4, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    const found = bookedPart(g.state);
    expect(found).not.toBeNull();
    const { film, row, person } = found!;
    const d = new WorldDraft(g.state);
    // They retire, so casting cannot pick them again for the part they left.
    d.people.set('flags', person, d.people.get('flags', person) | FLAG.retired);
    expect(leaveFilm(d, film, person, 'retired')).toBe(true);
    expect(d.cast.get('person', row)).toBe(-1);
    expect(d.cast.get('flags', row) & CAST_FLAGS.vacant).toBeTruthy();
    casting(d, g.state.seed);
    expect(d.cast.get('flags', row) & CAST_FLAGS.vacant).toBe(0);
    expect(d.cast.get('person', row)).not.toBe(person);
  });

  it('nobody dead is still cast on a film that has not started shooting', () => {
    const g = Game.create({ seed: 6, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 6 });
    const w = g.state;
    for (const film of w.live) {
      if (w.films.get('stage', film) !== STAGE.booked) continue;
      for (let row = w.films.get('cast0', film), end = row + w.films.get('castN', film); row < end; row++) {
        const i = w.cast.get('person', row);
        if (i >= 0) expect(w.people.get('flags', i) & FLAG.alive, `film ${film} row ${row}`).toBeTruthy();
      }
    }
  });

  it('a lead who dies mid-shoot stops the film a quarter, the shot scenes are paid again, and the part is recast', () => {
    // Bug: a lead who died mid-shoot stayed cast, acted after death and was paid for it.
    let g = Game.create({ seed: 8, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    let hit: { film: number; row: number; person: number } | null = null;
    for (let k = 0; k < 8 && !hit; k++) {
      const w = g.state;
      for (const film of w.live) {
        const row = w.films.get('cast0', film);
        if (w.films.get('stage', film) === STAGE.shooting && w.films.get('castN', film) > 0 && w.cast.get('person', row) >= 0 && w.cast.get('person', row) !== w.player.id) { hit = { film, row, person: w.cast.get('person', row) }; break; }
      }
      if (!hit) g.advance();
    }
    expect(hit).not.toBeNull();
    const { film, row, person } = hit!;
    const w = g.state;
    const d = new WorldDraft(w);
    loseFromFilm(d, film, person, 'died');
    // The lead actually dies: casting must not be able to pick them again for the
    // part they left. (loseFromFilm only frees the part; the death itself is die().)
    die(d, person);
    expect(d.films.get('quarters', film)).toBe(w.films.get('quarters', film) + 1);
    expect(d.films.get('release', film)).toBe(w.films.get('release', film) + 1);
    expect(d.films.get('budget', film)).toBeGreaterThan(w.films.get('budget', film));
    expect(d.cast.get('person', row)).toBe(-1);
    casting(d, w.seed);
    // A film already shooting is finished, recast or not.
    expect(d.films.get('stage', film)).toBe(STAGE.shooting);
    expect(d.cast.get('person', row)).not.toBe(person);
  });

  it('a retiree mid-shoot finishes the job', () => {
    const g = Game.create({ seed: 8, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    const w = g.state;
    const film = w.live.find((x) => w.films.get('stage', x) === STAGE.shooting && w.films.get('director', x) >= 0);
    if (film === undefined) return;
    const d = new WorldDraft(w);
    loseFromFilm(d, film, w.films.get('director', film), 'retired');
    expect(d.films.get('director', film)).toBe(w.films.get('director', film));
    expect(d.films.get('quarters', film)).toBe(w.films.get('quarters', film));
  });
});

/**
 * A shoot `film` with a supporting part, and a later booked film whose next part is given to the same person, starting
 * the quarter after the shoot ends, so a one-quarter overrun runs into it.
 */
function clashing(seed: number): { d: WorldDraft; film: number; row: number; later: number; laterRow: number; person: number } {
  let g = Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
  for (let k = 0; k < 8; k++) {
    const w = g.state;
    const film = w.live.find((x) => w.films.get('stage', x) === STAGE.shooting && w.films.get('director', x) >= 0 && w.films.get('castN', x) > 1 && w.cast.get('person', w.films.get('cast0', x) + 1) >= 0);
    const later = w.live.find((x) => w.films.get('stage', x) === STAGE.booked && w.films.get('castN', x) > 1);
    if (film !== undefined && later !== undefined) {
      const d = new WorldDraft(w);
      const row = d.films.get('cast0', film) + 1;
      const laterRow = d.films.get('cast0', later) + 1;
      const person = d.cast.get('person', row);
      d.cast.set('person', laterRow, person);
      d.films.set('start', later, d.films.get('start', film) + d.films.get('quarters', film));
      bookQuarters(d, person, bookingMask(d.field('q'), d.films.get('start', later), d.films.get('quarters', later)));
      return { d, film, row, later, laterRow, person };
    }
    g.advance();
  }
  throw new Error('no shoot and later film found');
}

describe('a shoot that runs long runs into later jobs', () => {
  it('someone with a later part either drops it and stays, or leaves on schedule and their part here suffers', () => {
    // Bug: everyone booked elsewhere left on schedule, whatever the parts meant to them (§5.12).
    const { d, film, row, later, laterRow, person } = clashing(8);
    const mod = d.cast.get('mod', row);
    const extra = bookingMask(d.field('q'), d.films.get('start', film) + d.films.get('quarters', film), 1);
    extendShoot(d, film, 1, 'setback');
    const stayed = d.cast.get('person', laterRow) === -1;
    if (stayed) {
      expect(d.cast.get('flags', laterRow) & CAST_FLAGS.vacant).toBeTruthy();
      expect(d.people.get('booked', person) & extra).toBeTruthy();
      expect(d.cast.get('mod', row)).toBe(mod);
    } else {
      expect(d.cast.get('person', laterRow)).toBe(person);
      expect(d.cast.get('mod', row)).toBeLessThan(mod);
    }
    expect(d.films.get('stage', later)).toBe(STAGE.booked);
  });

  it('you are asked; staying drops your later part, leaving on schedule weakens this one', () => {
    for (const choice of ['stay', 'leave'] as const) {
      const { d, film, row, later, laterRow, person } = clashing(8);
      // Put you in both parts, in place of the person the setup chose.
      const pid = player(d).id;
      for (const r of [row, laterRow]) d.cast.set('person', r, pid);
      const job = (f: number, r: number) => ({ film: f, castRow: r, start: d.films.get('start', f), quarters: d.films.get('quarters', f), directing: false, momentsAsked: 0, prepAsked: false, events: [] });
      setPlayer(d, () => ({ bookings: [job(film, row), job(later, laterRow)] }));
      bookQuarters(d, pid, bookingMask(d.field('q'), d.films.get('start', film), d.films.get('quarters', film)) | bookingMask(d.field('q'), d.films.get('start', later), d.films.get('quarters', later)));
      expect(person).not.toBe(pid);
      const mod = d.cast.get('mod', row);
      extendShoot(d, film, 1, 'setback');
      const item = player(d).inbox.find((x) => x.kind === 'overrun');
      expect(item).toBeDefined();
      expect(d.cast.get('mod', row)).toBe(mod); // nothing happens until you answer
      item!.options.find((o) => o.key === `overrun_${choice}`)!.apply(d, new Rng(1));
      if (choice === 'stay') {
        expect(d.cast.get('person', laterRow)).toBe(-1);
        expect(player(d).bookings.some((b) => b.film === later)).toBe(false);
        expect(player(d).bookings.find((b) => b.film === film)!.quarters).toBe(d.films.get('quarters', film));
      } else {
        expect(d.cast.get('person', laterRow)).toBe(pid);
        expect(d.cast.get('mod', row)).toBeLessThan(mod);
        // Bug: the booking grew by the overrun even when you left, double-booking you with the next film.
        expect(player(d).bookings.find((b) => b.film === film)!.quarters).toBe(d.films.get('quarters', film) - 1);
      }
    }
  });
});

describe('cast flags have a bit for every meaning', () => {
  it('a save written with one-byte cast flags loads with every flag kept', () => {
    // Bug: breaking type wrote bit 2, the "they came to you" bit, because the byte had no room left (audit F21).
    const g = Game.create({ seed: 4, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
    const save = toSave(g.state) as any;
    const snap = save.snapshot.cast;
    const wide = fromBase64(snap.cols.flags);
    const narrow = new Uint8Array(snap.count);
    for (let i = 0; i < snap.count; i++) narrow[i] = wide[2 * i]!;
    const old = { ...save, snapshot: { ...save.snapshot, cast: { ...snap, cols: { ...snap.cols, flags: toBase64(narrow) } } } };
    const w = fromSave(old);
    for (let row = 0; row < g.state.cast.count; row++) expect(w.cast.get('flags', row)).toBe(g.state.cast.get('flags', row) & 255);
    expect(CAST_FLAGS.brokeType).toBeGreaterThan(255);
  });
});

