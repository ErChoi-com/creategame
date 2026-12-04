/**
 * The player's calendar has one owner (the booking helpers in beats.ts), and a series has one name
 * and one numbering. Each test names the bug it guards.
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { NameCast } from '../src/game/market.ts';
import { titleOf, bookingMask, FILM_FLAGS, STAGE } from '../src/game/world.ts';

const start = (seed: number): Game => Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
const strong = (g: Game): void => { g.debugger.patchEntity('people', g.state.player.id, { cash: 500, prestige: 90, heat: 90, craft: 90, dirCredits: 5 }); };
const answerDefaults = (g: Game): void => { for (const item of g.inbox()) g.answer(item.id, item.defaultOption); };

/** No two films' jobs share a quarter, and every job is covered by the booked bits. */
const calendarProblems = (g: Game): string[] => {
  const w = g.state;
  const bits = w.people.get('booked', w.player.id);
  const out: string[] = [];
  const list = w.player.bookings.filter((b) => w.films.get('stage', b.film) !== STAGE.dead);
  list.forEach((a, i) => {
    const mask = bookingMask(w.q, a.start, a.quarters);
    if ((bits & mask) !== mask) out.push(`film ${a.film} is on the list but its quarters are free`);
    for (const b of list.slice(i + 1)) if (a.film !== b.film && (bookingMask(w.q, b.start, b.quarters) & mask) !== 0) out.push(`films ${a.film} and ${b.film} overlap`);
  });
  return out;
};

/** Develop a script and push it until it gets the green light. */
const greenLit = (g: Game): number | null => {
  const develop = g.availableActions().find((a) => a.id === 'develop:project' && !a.blocked);
  if (!develop) return null;
  g.perform(develop.id, 2);
  const film = g.developmentSlate()[0]!.film;
  for (let k = 0; k < 40 && g.state.films.get('stage', film) === STAGE.development; k++) {
    answerDefaults(g);
    g.debugger.patchEntity('films', film, { momentum: 0.98 });
    g.advance();
  }
  return g.state.films.get('stage', film) === STAGE.casting ? film : null;
};

describe('the player calendar', () => {
  it('a developed film that gets the green light is booked, shown, and asks how you want to shoot it', () => {
    for (let seed = 1; seed < 20; seed++) {
      const g = start(seed);
      strong(g);
      const film = greenLit(g);
      if (film === null) continue;
      expect(g.state.player.bookings.filter((b) => b.film === film && b.directing)).toHaveLength(1);
      expect(calendarProblems(g)).toEqual([]);
      expect(g.calendar().quarters.some((q) => q.what?.startsWith('Directing'))).toBe(true);
      const asked = new Set<string>();
      for (let k = 0; k < 10; k++) {
        for (const item of g.inbox()) asked.add(item.kind);
        answerDefaults(g);
        g.advance();
        if (g.state.films.get('stage', film) === STAGE.dead) break;
      }
      if (g.state.films.get('stage', film) === STAGE.dead) continue;
      expect(asked).toContain('shoot_style');
      return;
    }
    throw new Error('no seed reached a green light');
  });

  it('a pitch made while later quarters are booked shoots after them', () => {
    const g = start(1);
    strong(g);
    answerDefaults(g);
    // This quarter is free; the next five are taken.
    g.debugger.patchEntity('people', g.state.player.id, { booked: 0b111110 });
    g.perform('pitch:self_finance', 0.5);
    const job = g.state.player.bookings.at(-1)!;
    expect(job.start - g.state.q).toBeGreaterThanOrEqual(6);
    expect(g.state.films.get('release', job.film)).toBe(job.start + job.quarters + 1);
  });

  it('a pitch is refused when no later quarters could hold the shoot', () => {
    const g = start(1);
    strong(g);
    answerDefaults(g);
    g.debugger.patchEntity('people', g.state.player.id, { booked: 0xfffe });
    expect(g.availableActions().find((a) => a.id === 'pitch:self_finance')?.blocked).toBe('Your calendar has no room for another shoot.');
  });

  it('you cannot cast yourself over another job, but you can act in the film you direct', () => {
    const g = start(1);
    strong(g);
    answerDefaults(g);
    g.perform('pitch:self_finance', 0.5);
    const film = g.state.player.bookings.at(-1)!.film;
    const self = new NameCast(film, 0, g.state.player.id);
    // Your own directing job is the only thing on those quarters.
    expect(self.blocked(g.state)).toBeNull();
    const shoot = bookingMask(g.state.q, g.state.films.get('start', film), g.state.films.get('quarters', film));
    // Something else takes those quarters too: here, the directing entry is gone and the bits stay.
    const w = g.state;
    (g as any).w = { ...w, player: { ...w.player, bookings: [] } };
    expect(shoot).not.toBe(0);
    expect(self.blocked(g.state)).toMatch(/^You’re booked in Q\d \d{4}, when this one shoots\.$/);
    expect(() => g.castNamed(film, 0, g.state.player.id)).toThrow(/You’re booked/);
  });

  it('a directed film that falls apart leaves your calendar', () => {
    const g = start(1);
    strong(g);
    answerDefaults(g);
    g.perform('pitch:self_finance', 0.5);
    const film = g.state.player.bookings.at(-1)!.film;
    const job = g.state.player.bookings.at(-1)!;
    const end = job.start + job.quarters;
    g.debugger.patchEntity('films', film, { stage: STAGE.dead });
    // The quarter can pause for a question before it reaches the step that clears dead films.
    const from = g.state.q;
    while (g.state.q === from) { answerDefaults(g); g.advance(); }
    expect(g.state.player.bookings.some((b) => b.film === film)).toBe(false);
    // Its quarters are free again, not only gone from the list.
    expect(end).toBeGreaterThan(g.state.q);
    expect(g.state.people.get('booked', g.state.player.id) & bookingMask(g.state.q, job.start, job.quarters)).toBe(0);
    expect(g.calendar().quarters.some((q) => q.what?.includes(titleOf(g.state, film)))).toBe(false);
  });

  it('over careers of pitching, casting yourself and taking parts, the calendar never double-books', () => {
    for (const seed of [2, 4, 8, 15]) {
      const g = start(seed);
      strong(g);
      for (let turn = 0; turn < 80; turn++) {
        // Read the inbox again after each answer: one answer can block an option on the next.
        for (let item = g.inbox()[0]; item; item = g.inbox()[0]) {
          const take = item.options.find((o) => o.id.startsWith('take:') && !o.blocked) ?? item.options.find((o) => o.id.startsWith('direct:yes') && !o.blocked);
          g.answer(item.id, take?.id ?? item.defaultOption);
          expect(calendarProblems(g)).toEqual([]);
        }
        const budget = [0.5, 2, 12, 30, 120][turn % 5]!;
        const pitches = g.availableActions().filter((a) => /^(pitch$|pitch:|sequel:|develop:project$)/.test(a.id) && !a.blocked && !g.preview(a.id, budget).blocked);
        if (pitches.length && turn % 2 === 0) g.perform(pitches[turn % pitches.length]!.id, budget);
        for (const p of g.projects()) {
          if (g.state.films.get('stage', p.film) !== STAGE.casting) continue;
          if (!new NameCast(p.film, 0, g.state.player.id).blocked(g.state)) g.castNamed(p.film, 0, g.state.player.id);
        }
        expect(calendarProblems(g)).toEqual([]);
        if (g.state.player.endedAt !== null) break;
        g.advance();
        expect(calendarProblems(g)).toEqual([]);
      }
    }
  }, 120000);
});

describe('film names and series', () => {
  it('the shoot style line needs no article', () => {
    for (let seed = 1; seed < 20; seed++) {
      const g = start(seed);
      strong(g);
      g.perform('pitch:self_finance', 0.5);
      for (let k = 0; k < 10; k++) {
        const item = g.inbox().find((i) => i.kind === 'shoot_style');
        if (!item) { answerDefaults(g); g.advance(); continue; }
        const option = item.options.find((o) => o.id.endsWith(':improvisation'))!;
        const lines = g.answer(item.id, option.id).map((n) => n.text);
        expect(lines.some((t) => /^Shoot style for .+: improvisation\.$/.test(t))).toBe(true);
        return;
      }
    }
    throw new Error('no seed reached a shoot style');
  });

  it('no two films in a world share a title, apart from the numbered parts of a series', () => {
    const w = start(14).state;
    const own = Array.from({ length: w.films.count }, (_, k) => k).filter((k) => w.films.get('franchise', k) < 0 || w.films.get('installment', k) < 2);
    expect(own.length).toBeGreaterThan(100);
    expect(new Set(own.map((k) => titleOf(w, k))).size).toBe(own.length);
  });

  it('a series keeps its first title, and no two of its released films share a number', () => {
    const g = start(3);
    for (let k = 0; k < 120; k++) { answerDefaults(g); g.advance(); }
    const w = g.state;
    const numbers = new Set<string>();
    let sequels = 0;
    for (let film = 0; film < w.films.count; film++) {
      const series = w.films.get('franchise', film);
      if (series < 0 || w.films.get('stage', film) !== STAGE.released) continue;
      const key = `${series}:${w.films.get('installment', film)}`;
      expect(numbers.has(key), `two released films are number ${key}`).toBe(false);
      numbers.add(key);
      const review = g.filmReviews(film);
      // A spin-off and a team-up have their own names (spinoff.test.ts, franchises_teamup.test.ts).
      if (review && w.films.get('installment', film) >= 2 && !(w.films.get('honours', film) & (FILM_FLAGS.spinoff | FILM_FLAGS.teamup))) {
        sequels++;
        const first = titleOf(w, w.franchises.get('first', series));
        expect(JSON.stringify(review)).toContain(first);
      }
    }
    expect(sequels).toBeGreaterThan(5);
  }, 120000);
});
