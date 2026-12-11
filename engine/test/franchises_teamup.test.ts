/** part-09 §9.6 — team-ups: the head of a universe brings the other series' leads into one film. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Purpose, stream } from '../src/core/rng.ts';
import { Game } from '../src/game/index.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { buildPool, castFilm, newSequel } from '../src/game/market.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { crossoverMembers, familyOf, forecastSequel, leadAsk, pickTeam, seriesPull, seriesReads, teamOf } from '../src/game/series.ts';
import { CAST_FLAGS, FILM_FLAGS, FLAG, ROLE, STAGE, titleOf, type World } from '../src/game/world.ts';

let world: World;
let head: number;
/** A team-up of the head's, cast, with at least one visitor signed. */
let cast: { d: WorldDraft; film: number; visitors: number[]; beforeCasting: number };

const rowsOf = (w: { films: { get(c: 'cast0' | 'castN', i: number): number } }, film: number): number[] =>
  Array.from({ length: w.films.get('castN', film) }, (_, i) => w.films.get('cast0', film) + i);

/** Greenlight and cast a team-up of `k`; everyone who could visit has a free calendar. */
function teamUp(k: number, salt: number): typeof cast {
  const d = new WorldDraft(world);
  const directors: number[] = [];
  for (let i = 0; i < d.people.size; i++) if (d.people.get('role', i) & ROLE.director && (d.people.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) directors.push(i);
  for (const m of familyOf(d, k)) {
    const who = d.franchises.get('lead', m);
    if (who >= 0) d.people.set('booked', who, 0);
  }
  const film = newSequel(d, stream(world.seed, Purpose.franchise, k, salt), k, 150, 'teamup');
  const beforeCasting = d.films.get('extraPay', film);
  castFilm(d, world.seed, film, buildPool(d), directors);
  return { d, film, beforeCasting, visitors: rowsOf(d, film).filter((row) => d.cast.get('flags', row) & CAST_FLAGS.crossover && d.cast.get('person', row) >= 0) };
}

beforeAll(() => {
  // Team-ups are rare (a universe whose other series still have their leads), so look through worlds until one has one.
  for (let seed = 7; seed < 40 && !cast; seed++) {
  world = Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 20 }).state;
  for (let salt = 1; salt < 20 && !cast; salt++) {
    for (let k = 0; k < world.franchises.count && !cast; k++) {
      if (!crossoverMembers(world, k).length || world.franchises.get('last', k) === 0) continue;
      const tried = teamUp(k, salt);
      if (tried.visitors.length && tried.d.films.get('stage', tried.film) !== STAGE.dead) { cast = tried; head = k; }
    }
  }
  }
}, 300_000);

describe('team-ups', () => {
  it('can be cast in a grown world', () => {
    expect(cast).toBeDefined();
  });

  it('go out under their own name, with visitors as extra leads', () => {
    const { d, film, visitors } = cast;
    expect(d.films.get('honours', film) & FILM_FLAGS.teamup).toBeTruthy();
    const w = d.seal();
    expect(titleOf(w, film)).not.toBe(`${titleOf(w, w.franchises.get('first', head))} ${w.films.get('installment', film)}`);
    for (const row of visitors) expect(w.cast.get('billing', row)).toBe(0);
    expect(teamOf(w, film)).toHaveLength(visitors.length);
  });

  // One fee rule: a visitor is paid their usual fee, moved by the series they lead, all of it past the usual cast.
  // Bug (2026-12-11): a visitor who then traded part of the fee for points kept the whole fee on the budget.
  it('charge each visitor in full, at the price of the series they lead', () => {
    const { d, film, visitors, beforeCasting } = cast;
    const rewrites = d.seal().log.toArray().filter((e) => e.kind === 'script_rewrite' && e.data.film === film);
    expect(rewrites).toHaveLength(1);
    let paid = beforeCasting + (rewrites[0]!.data.fee as number);
    for (const row of visitors) {
      const who = d.cast.get('person', row);
      // Their own series prices them, not the head's: they are not its lead, so the head's rule alone would give 1.
      expect(who).not.toBe(d.franchises.get('lead', head));
      paid += d.cast.get('fee', row);
    }
    // The film's off-screen pay covers that, plus what its own lead's ask adds to (or takes from) the usual fee.
    // The rest is the one rewrite every added part brings, at the fee its event records.
    for (const row of rowsOf(d, film)) {
      const who = d.cast.get('person', row);
      if (who < 0 || visitors.includes(row)) continue;
      // A part the studio added beside the visitors is paid in full too (market.ts studioAddsParts).
      if (d.cast.get('flags', row) & CAST_FLAGS.added) { paid += d.cast.get('fee', row); continue; }
      paid += d.cast.get('fee', row) * (1 - 1 / leadAsk(d, row, who, world.player.id));
    }
    expect(d.films.get('extraPay', film)).toBeCloseTo(paid, 2);
  });

  // Bug guarded: every studio's team-up asked you who should rewrite its script, and named you on the rewrite.
  it('rewrite another studio’s script without asking you about it', () => {
    const w = cast.d.seal();
    const rewrite = w.log.toArray().filter((e) => e.kind === 'script_rewrite' && e.data.film === cast.film);
    expect(rewrite).toHaveLength(1);
    expect(rewrite[0]!.actors).not.toContain(world.player.id);
    expect(rewrite[0]!.actors).toContain(w.films.get('director', cast.film));
    expect(Game.load(toSave(w)).inbox().filter((item) => item.kind === 'rewrite')).toEqual([]);
  });

  it('are forecast with the visitors’ fees in their cost, and open on more of the universe’s people', () => {
    const reads = seriesReads(new WorldDraft(world));
    const studio = world.franchises.get('studio', head);
    const members = crossoverMembers(world, head);
    const alone = forecastSequel(reads, head, studio, 100);
    const together = forecastSequel(reads, head, studio, 100, members);
    expect(together.visitors).toBeGreaterThan(0);
    expect(together.cost).toBeCloseTo(alone.cost + together.visitors, 6);
    const next = { installment: world.franchises.get('installments', head) + 1, release: world.q + 6, budget: 100, lead: world.franchises.get('lead', head), spinoff: false };
    const solo = seriesPull(reads, head, next)!;
    const joined = seriesPull(reads, head, { ...next, team: members })!;
    expect(joined.record).toBeGreaterThan(solo.record * 0.9);
    const picked = pickTeam(reads, head, studio, 100);
    expect(picked.forecast.profit).toBeGreaterThanOrEqual(alone.profit);
    expect(picked.ranked).toHaveLength(members.length);
  });

  // Bugs guarded: a visiting star took over the head series, and visitors came back in every sequel after.
  it('leave the head its own lead, and visitors go home afterwards', () => {
    const { d, film, visitors } = cast;
    const own = d.franchises.get('lead', head);
    const guests = visitors.map((row) => d.cast.get('person', row));
    const g = Game.load(toSave(d.seal()));
    for (let k = 0; k < 40 && g.state.films.get('stage', film) !== STAGE.released && g.state.films.get('stage', film) !== STAGE.dead; k++) {
      for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
      g.advance();
    }
    const after = fromSave(toSave(g.state));
    expect(after.films.get('stage', film)).toBe(STAGE.released);
    expect(guests).not.toContain(after.franchises.get('lead', head));
    // Another installment of the series can come out after the team-up, with its own lead (the head's lead was busy
    // on the team-up): the series takes the lead of whichever came out last — while the series is still alive. A
    // series that died before the team-up released keeps the face it closed with (production.ts: a film finished
    // after its series ended does not change who led it), so this only asserts on a living series. (2026-12-10:
    // the adaptations + time package's world search picks a team-up whose head series dies on the installment
    // before it, so the dead-series case now shows up here.)
    const lastOut = after.log.toArray().filter((e) => e.kind === 'franchise_installment' && e.data.franchise === head).at(-1)!;
    if (lastOut.data.film === film && after.franchises.get('alive', head) && rowsOf(after, film).some((row) => after.cast.get('person', row) === own)) expect(after.franchises.get('lead', head)).toBe(own);
    const next = new WorldDraft(after);
    const sequel = newSequel(next, stream(world.seed, Purpose.franchise, head, 99), head, 100);
    const directors: number[] = [];
    for (let i = 0; i < next.people.size; i++) if (next.people.get('role', i) & ROLE.director && (next.people.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) directors.push(i);
    castFilm(next, world.seed, sequel, buildPool(next), directors);
    for (const row of rowsOf(next, sequel)) expect(next.cast.get('flags', row) & CAST_FLAGS.crossover).toBe(0);
  }, 120_000);

  it('are just the next sequel when nobody from the other series signs', () => {
    const d = new WorldDraft(world);
    for (const m of crossoverMembers(world, head)) d.people.set('booked', world.franchises.get('lead', m), 0xffff);
    const directors: number[] = [];
    for (let i = 0; i < d.people.size; i++) if (d.people.get('role', i) & ROLE.director && (d.people.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) directors.push(i);
    const film = newSequel(d, stream(world.seed, Purpose.franchise, head, 1), head, 150, 'teamup');
    castFilm(d, world.seed, film, buildPool(d), directors);
    expect(d.films.get('honours', film) & FILM_FLAGS.teamup).toBe(0);
  }, 120_000);
});
