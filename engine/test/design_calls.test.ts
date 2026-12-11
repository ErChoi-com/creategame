/** Design calls: film size labels (§8.2), loved flops and Heat (§4.3), self-financed money (§7.10), bankruptcy (§11.6). */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { slate } from '../src/game/market.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { changeBudget } from '../src/game/inbox.ts';
import { release } from '../src/game/production.ts';
import { Purpose } from '../src/core/rng.ts';
import { evaluateDirectorFriction, JOBS, studioHolds } from '../src/studio/tendencies.ts';
import { writerFee } from '../src/game/market.ts';
import { CAST_FLAGS, FILM_FLAGS, ROLE, STAGE, yearOf } from '../src/game/world.ts';
import { deltaAffection, deltaHeat, deltaHeatNotices, deltaPrestige, HEAT_KEEP, reach } from '../src/actor/standing.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { filmWord } from '../src/story/words.ts';

const start = (seed: number): Game => Game.create({ seed, background: 'drama_school', ambition: 'voice', size: 'small', warmupYears: 2 });
const rich = (g: Game, cash: number): void => { g.adminSetPlayer({ cash }); };
const adopt = (g: Game, d: WorldDraft): void => { g.debugger['g'].adopt(d.seal()); };
const selfFinance = (g: Game): number => { rich(g, 5); g.perform('pitch:self_finance', 0.5); return g.state.player.bookings.find((b) => b.directing)!.film; };
/** Answers everything by default until the film is out (or has fallen apart). */
const playOut = (g: Game, film: number): void => {
  for (let k = 0; k < 24 && g.state.live.includes(film); k++) {
    for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    g.advance();
  }
};

describe('design calls', () => {
  // Bug: a streamer's $70M film was called "an indie".
  it('names a film by what it costs, and limits nothing', () => {
    expect(filmWord('indie', 2)).toBe('an indie');
    expect(filmWord('indie', 12)).toBe('an indie');
    expect(filmWord('indie', 30)).toBe('a mid-budget picture');
    expect(filmWord('indie', 70)).toBe('a big-budget picture');
    expect(filmWord('tentpole', 2)).toBe('a tentpole');
  });

  // The user's design call (2026-12-04, replacing "losses never cost Heat"): a flop can cool a known actor, but the
  // audience's love softens it. A loved flop costs a veteran far less than a shrugged-at one and can still warm them.
  it('a flop the audience loved costs far less Heat than one they shrugged at', () => {
    expect(deltaHeat(1, 20, 30, 0.5, 80)).toBeGreaterThan(0);
    expect(deltaHeat(1, 20, 30, 0.4, 45)).toBeLessThan(0);
    expect(deltaHeat(1, 20, 30, 0.4, 70)).toBeGreaterThan(deltaHeat(1, 20, 30, 0.4, 45) + 5);
  });

  // Bug: working at all added the same Heat to a veteran on every release, so one ordinary lead a year held Heat
  // above 100 and every working career ran hot (acceptance: Heat over 80 in 100% of careers, target ~18%).
  it('makes a new face news and a known one hot only by a hit', () => {
    const ordinary = (credits: number): number => deltaHeat(1, credits, 30, 0.9, 52);
    expect(ordinary(0)).toBeCloseTo(8.6 * 2.4 * reach(30), 6);
    expect(ordinary(4)).toBeGreaterThan(0);
    expect(ordinary(9)).toBeCloseTo(0, 6);
    let heat = 0;
    for (let year = 0; year < 40; year++) heat = (heat + ordinary(20 + year)) * HEAT_KEEP.lead;
    expect(heat).toBeLessThan(1);
    let hot = 0;
    for (let year = 0; year < 40; year++) hot = (hot + deltaHeat(1, 20, 30, 2.5, 75)) * HEAT_KEEP.lead;
    expect(hot).toBeGreaterThan(80);
  });

  // The user's design call: you can be great in a bad film. The film dampens it, but your work still counts.
  it('in the same flop, the standout gets more Heat than a weak co-star, and less than in a hit', () => {
    const heat = (nt: number, roi: number, audience: number): number => deltaHeat(1, 20, 30, roi, audience) + deltaHeatNotices(1, 20, 30, nt);
    expect(heat(75, 0.5, 40)).toBeGreaterThan(heat(42, 0.5, 40));
    expect(heat(75, 0.5, 40)).toBeLessThan(heat(75, 2.5, 70));
    expect(deltaHeatNotices(1, 20, 30, 50)).toBe(0);
  });

  // Bug: on a film you paid for, the studio took the profit or loss and overruns cost you nothing.
  it('a film you pay for is your money both ways', () => {
    const g = start(3);
    rich(g, 5);
    g.perform('pitch:self_finance', 0.5);
    const film = g.state.player.bookings.find((b) => b.directing)!.film;
    const budget = g.state.films.get('budget', film);
    expect(g.status().cash).toBeCloseTo(5 - budget, 2);

    const d = new WorldDraft(g.state);
    const me = g.state.player.id;
    const cash = d.people.get('cash', me);
    changeBudget(d, film, budget + 0.2);
    expect(d.people.get('cash', me)).toBeCloseTo(cash - 0.2, 4);
    // Bug: an overrun on your own film took your money with no news.
    expect(d.seal().log.toArray(0).at(-1)).toMatchObject({ kind: 'own_money', data: { film, amount: 0.2 } });

    let row = g.filmography().find((r) => r.finance.some(([k]) => k === 'Your profit'));
    for (let k = 0; k < 16 && !row; k++) {
      for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
      g.advance();
      row = g.filmography().find((r) => r.finance.some(([key]) => key === 'Your profit'));
    }
    expect(row).toBeDefined();
    expect(JSON.stringify(row!.reveal)).toContain('for you');
  });

  // Bug: a studio that paid nothing judged your self-financed film, cutting your trust or jailing you.
  it('no studio judges a film you paid for', () => {
    const g = start(3);
    const film = selfFinance(g);
    playOut(g, film);
    expect(g.events().some((e) => e.kind === 'released' && e.data.film === film)).toBe(true);
    expect(g.events().some((e) => e.kind === 'studio_expectation' && e.data.film === film)).toBe(false);
  });

  // Bug: a self-financed film that fell apart before cameras rolled kept your money and said nothing about it.
  it('a film you paid for that falls apart gives the money back, once, and says so', () => {
    const g = start(3);
    const film = selfFinance(g);
    const me = g.state.player.id;
    const d = new WorldDraft(g.state);
    const cash = d.people.get('cash', me);
    const budget = d.films.get('budget', film);
    d.films.set('stage', film, STAGE.dead);
    release(d, d.field('seed'));
    expect(d.people.get('cash', me)).toBeCloseTo(cash + budget, 4);
    adopt(g, d);
    const collapsed = g.events().filter((e) => e.kind === 'collapsed' && e.data.film === film);
    expect(collapsed.map((e) => e.data.refund)).toEqual([Math.round(budget * 1000) / 1000]);
  });

  // Bug: three parts in your own film gave you its Heat, Prestige and credit three times, and the filmography named none of them.
  it('several parts in one film: every part is listed, and the film counts for your career once', () => {
    const g = start(3);
    const film = selfFinance(g);
    const me = g.state.player.id;
    for (const billing of [2, 1, 0]) g.castNamed(film, billing, me);
    const before = g.state.people.get('credits', me);
    playOut(g, film);
    const out = g.events().find((e) => e.kind === 'released' && e.data.film === film)!;
    const mine = (out.data.cast as number[][]).filter((x) => x[0] === me);
    expect(mine.length).toBeGreaterThan(1);
    expect(g.state.people.get('credits', me)).toBe(before + 1);
    expect(mine.filter((x) => x[1] !== 0).map((x) => x[7])).toEqual(mine.slice(1).map(() => 0));
    const row = g.filmography().at(-1)!;
    expect(row.part).toContain('the lead');
    expect(row.part).toContain('a supporting');
  });

  // Bug: with two parts in one film, each part asked the same on-set questions, and the acting
  // questions used up the director's: no final cut question on a film you directed and acted in.
  it('two parts in one film are one shoot: each question comes once, and you still get the director questions', () => {
    let creative = 0;
    // creative_input comes up about one shoot in four, so enough worlds to see it: with five it missed by chance
    // about one run in eight (it did, 2026-12-11, when the company sale draws moved).
    for (const seed of [3, 5, 7, 11, 23, 2, 13, 17, 19, 29, 31, 37]) {
      const g = start(seed);
      g.adminSetPlayer({ craft: 95 });
      const film = selfFinance(g);
      for (const billing of [2, 1]) g.castNamed(film, billing, g.state.player.id);
      playOut(g, film);
      const asked = g.events().filter((e) => e.kind === 'asked' && e.data.film === film).map((e) => String(e.data.about));
      expect(new Set(asked).size).toBe(asked.length);
      expect(asked).toContain('edit_cut');
      creative += asked.filter((a) => a === 'creative_input').length;
    }
    expect(creative).toBeGreaterThan(0);
  });

  // Bug: acting in your own self-financed sequel asked you to negotiate pay and points with yourself.
  it('there is no deal to cut on a film you pay for', () => {
    const g = start(3);
    for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    const d = new WorldDraft(g.state);
    const me = g.state.player.id;
    d.franchises.set('alive', 0, 1);
    d.franchises.set('playerOwned', 0, 1);
    d.franchises.set('audience', 0, 80);
    d.franchises.set('lastYear', 0, yearOf(g.state.q) - 3);
    d.people.set('cash', me, 500);
    d.people.set('heat', me, 70);
    d.people.set('prestige', me, 70);
    adopt(g, d);
    g.perform('sequel:self_finance:0', 20);
    const film = g.state.player.bookings.at(-1)!.film;
    g.castNamed(film, 0, me);
    const asked: string[] = [];
    for (let k = 0; k < 24 && g.state.live.includes(film); k++) {
      for (const item of g.inbox()) { asked.push(item.kind); g.answer(item.id, item.defaultOption); }
      g.advance();
    }
    expect(g.events().some((e) => e.kind === 'released' && e.data.film === film && (e.data.cast as number[][]).some((x) => x[0] === me))).toBe(true);
    expect(asked).not.toContain('deal');
  });

  // Bug: back-end points were paid to the actor but never came out of the studio's money, so money appeared from nowhere.
  it('back-end pay comes out of the studio profit', () => {
    const g = start(3);
    const seed = g.state.seed;
    const run = (points: number): { profit: number; studio: number; bonus: number } => {
      const d = new WorldDraft(g.state);
      const film = d.field('live').find((f) => d.films.get('castN', f) > 0 && d.films.get('studio', f) >= 0 && !(d.films.get('honours', f) & FILM_FLAGS.selfFinanced) && d.cast.get('person', d.films.get('cast0', f)) >= 0)!;
      expect(film).toBeDefined();
      d.films.set('stage', film, STAGE.post);
      d.films.set('release', film, d.field('q'));
      const row = d.films.get('cast0', film);
      d.cast.set('points', row, points);
      d.cast.set('flags', row, d.cast.get('flags', row) | CAST_FLAGS.grossPoints);
      const studio = d.films.get('studio', film);
      const cash = d.studios.get('cash', studio);
      release(d, seed);
      const after = d.studios.get('cash', studio) - cash;
      const e = d.seal().log.toArray(0).find((x) => x.kind === 'released' && x.data.film === film)!;
      return { profit: e.data.profit as number, studio: after, bonus: (e.data.cast as number[][])[0]![8]! };
    };
    const none = run(0);
    const paid = run(0.1);
    expect(paid.bonus).toBeGreaterThan(0);
    expect(none.profit - paid.profit).toBeCloseTo(paid.bonus, 2);
    expect(none.studio - paid.studio).toBeCloseTo(paid.bonus, 2);
  });

  // The user's design call: writers are people. Every new film has one, and the release credits them.
  it('a film has a writer who is a real person, and it is on their record', () => {
    const g = start(3);
    const film = selfFinance(g);
    // Bug: the game picked a writer for your own film, unasked and unpaid. Nobody is on it until you hire.
    expect(g.state.films.get('writer', film)).toBe(-1);
    expect(g.projects().find((p) => p.film === film)!.writer).toBeNull();
    const me = g.state.player.id;
    const hire = g.availableActions().find((a) => a.id.startsWith(`writer:${film}:`) && !a.blocked && a.id !== `writer:${film}:${me}`)!;
    g.perform(hire.id);
    const writer = g.state.films.get('writer', film);
    expect(g.state.people.get('role', writer) & ROLE.writer).toBeTruthy();
    expect(g.projects().find((p) => p.film === film)!.writer).toBeTruthy();
    playOut(g, film);
    expect(g.filmography().at(-1)!.writer).toBeTruthy();
    expect(g.filmography().at(-1)!.roles.writing).toBe(false);
    expect(g.person(writer).films.some((r) => r.roles.writing)).toBe(true);
  });

  // The user's design call: bring in your own writer, or write it yourself.
  it('you can hire your own writer or write the script, and your own film charges you the fee', () => {
    const g = start(3);
    const film = selfFinance(g);
    const me = g.state.player.id;
    const listed = g.availableActions().filter((a) => a.id.startsWith(`writer:${film}:`) && !a.blocked && a.id !== `writer:${film}:${me}`);
    expect(listed.length).toBeGreaterThan(0);
    const writer = Number(listed[0]!.id.split(':')[2]);
    const budget = g.state.films.get('budget', film);
    const cash = g.state.people.get('cash', me);
    const fee = writerFee(g.state.people.get('craft', writer), budget);
    g.hireWriter(film, writer);
    expect(g.state.films.get('writer', film)).toBe(writer);
    expect(g.state.films.get('budget', film)).toBeCloseTo(budget + fee, 3);
    expect(g.state.people.get('cash', me)).toBeCloseTo(cash - fee, 3);
    expect(() => g.hireWriter(film, me)).toThrow(/already had a new draft/); // one draft a year: no free rerolls
    const h = start(3);
    const mine = selfFinance(h);
    h.hireWriter(mine, h.state.player.id);
    playOut(h, mine);
    const row = h.filmography().at(-1)!;
    expect(row.writer).toBe('you');
    expect(row.roles).toMatchObject({ writing: true, directing: true });
    expect(row.part.startsWith('writer')).toBe(true);
  });

  // Bug: once you had written something, the game could hand you other studios' films to write.
  it('the game never makes you the writer of a film you did not choose to write', () => {
    const g = start(3);
    rich(g, 5);
    g.adminSetPlayer({ prestige: 60, heat: 60 });
    g.perform('develop:project', 2);
    const me = g.state.player.id;
    const own = g.state.live.find((f) => g.state.films.get('writer', f) === me)!;
    const before = g.state.films.count;
    for (let k = 0; k < 12; k++) { for (const item of g.inbox()) g.answer(item.id, item.defaultOption); g.advance(); }
    const films = g.state.films;
    expect(films.count).toBeGreaterThan(before + 20);
    for (let f = 0; f < films.count; f++) if (f !== own) expect(films.get('writer', f)).not.toBe(me);
    // Writer calendars free up again: the newest films still find a writer.
    for (let f = films.count - 10; f < films.count; f++) expect(films.get('writer', f)).toBeGreaterThanOrEqual(0);
  });

  // Bug: every random stream needs its own number, or two systems draw the same dice.
  it('no two random streams share a number', () => {
    expect(new Set(Object.values(Purpose)).size).toBe(Object.values(Purpose).length);
  });

  // The user's design call: writers are people, with one calendar like everyone else.
  it('a writer takes one script a quarter', () => {
    const g = start(3);
    const before = g.state.films.count;
    // One quarter's slate, run on its own: advancing the game may cross into the next quarter, where a writer is free again.
    const d = new WorldDraft(g.state);
    slate(d, g.state.seed);
    const writers: number[] = [];
    for (let f = before; f < d.films.size; f++) if (d.films.get('writer', f) >= 0) writers.push(d.films.get('writer', f));
    expect(writers.length).toBeGreaterThan(1);
    expect(new Set(writers).size).toBe(writers.length);
  });

  // The user's design call: leave any job, or all of them, to autofill.
  it('you can hand back a part or every job, and a writer left open is filled and charged', () => {
    const g = start(3);
    rich(g, 5);
    const film = selfFinance(g);
    const me = g.state.player.id;
    g.castNamed(film, 1, me);
    g.perform(`autofill:${film}:supporting`);
    expect(g.state.player.named.some((n) => n.film === film)).toBe(false);
    g.castNamed(film, 1, me);
    const cash = g.state.people.get('cash', me);
    g.perform(`autofill:${film}:all`);
    expect(g.state.player.named.some((n) => n.film === film)).toBe(false);
    expect(g.state.films.get('writer', film)).toBeGreaterThanOrEqual(0);
    expect(g.state.people.get('cash', me)).toBeLessThan(cash);
    // Left alone, the writer is filled when casting runs, once.
    const h = start(3);
    const other = selfFinance(h);
    playOut(h, other);
    expect(h.events().filter((e) => e.kind === 'writer_hired' && e.data.film === other).length).toBe(1);
    expect(h.state.films.get('writer', other)).toBeGreaterThanOrEqual(0);
  });

  // The user's design call: depending on your Standing, the studio casts or hires for you.
  it('the lower your Standing and the bigger the film, the more the studio picks', () => {
    const say = (standing: number, budget: number, more: { trust?: number; prestige?: number; yours?: boolean; studioOffer?: boolean } = {}) =>
      studioHolds({ yours: more.yours ?? false, studioOffer: more.studioOffer ?? false, standing, prestige: more.prestige ?? 20, friction: evaluateDirectorFriction(more.trust ?? 0, 1, budget, more.prestige ?? 20, 50), budget });
    const all = JOBS.lead | JOBS.supporting | JOBS.bit | JOBS.writer;
    expect(say(10, 5)).toBe(0); // a small film is yours
    expect(say(55, 30)).toBe(JOBS.lead); // it casts the lead for you
    expect(say(30, 30)).toBe(JOBS.lead | JOBS.supporting | JOBS.writer);
    expect(say(10, 90)).toBe(all); // all of it
    expect(say(80, 90)).toBe(0); // Standing earns the say
    expect(say(10, 90, { yours: true })).toBe(0); // your money or your final cut
    expect(say(40, 5, { studioOffer: true })).toBe(JOBS.writer); // their offer, their script
    expect(say(55, 90, { prestige: 65 }) & JOBS.writer).toBe(0); // script approval
    expect(say(10, 5, { trust: -40 })).toBe(all); // a cold studio raises every bar
  });

  // A held job is refused with the way out; your own money never has one.
  it('a job the studio holds is refused with a reason', () => {
    const g = start(3);
    const film = selfFinance(g);
    expect(g.projects().find((p) => p.film === film)!.studioPicks).toEqual([]);
    g.debugger.patchEntity('films', film, { studioPicks: JOBS.lead | JOBS.writer });
    const held = g;
    expect(() => held.castNamed(film, 0, held.state.player.id)).toThrow(/studio is picking the lead/);
    expect(() => held.hireWriter(film, held.state.player.id)).toThrow(/studio is picking the writer/);
    expect(held.projects().find((p) => p.film === film)!.studioPicks).toEqual(['lead', 'writer']);
    expect(() => held.castNamed(film, 1, held.state.player.id)).not.toThrow();
  });

  // Bug: loading a save reordered a field, so a restored game no longer saved the same bytes.
  it('save, load and save again gives the same bytes', () => {
    const g = start(3);
    const first = JSON.stringify(g.save());
    expect(JSON.stringify(Game.load(g.save()).save())).toBe(first);
  });

  // Old saves have no writer column. Zero is a real person, so their films must load with no writer.
  it('a save from before writers loads with no writer on its films', () => {
    const save = start(3).save() as any;
    const old = JSON.parse(JSON.stringify(save));
    delete old.snapshot.films.cols.writer;
    delete old.snapshot.targets.writers;
    const g = Game.load(old);
    expect(g.state.films.get('writer', 0)).toBe(-1);
    expect(g.state.targets.writers).toBeGreaterThan(0);
  });

  // Bug: debt had no way out you could see or choose.
  it('bankruptcy is offered only in real debt, and it clears the debt', () => {
    const g = start(5);
    expect(g.status().cash).toBeLessThan(0); // you start owing a little: not a case for a court
    expect(g.availableActions().some((a) => a.id === 'bankruptcy')).toBe(false);
    rich(g, -2);
    expect(g.status().money).toContain('bankruptcy');
    const news = g.perform('bankruptcy');
    expect(news.some((n) => n.text.includes('filed for bankruptcy'))).toBe(true);
    expect(g.status().cash).toBe(0);
    expect(g.availableActions().some((a) => a.id === 'bankruptcy')).toBe(false);
  });

  // Bug: side-work news never said what it paid.
  it('side work says what it paid', () => {
    const g = start(7);
    const news = g.perform('small:commercial');
    expect(news.some((n) => /It paid \$/.test(n.text))).toBe(true);
  });

  // Bug: Prestige and Affection were measured from review scores this world never reaches (films average about
  // 48, the fixed centres were 54 to 57), so an ordinary lead role drained both until Affection sat near zero.
  it('measures Prestige and Affection from what the films of this world score', () => {
    const fresh = createWorld(5, SMALL);
    expect(fresh.norms).toBeNull();
    const w = runYears(fresh, 3);
    const n = w.norms!;
    let films = 0, critic = 0, audience = 0;
    for (let k = 0; k < w.films.count; k++) {
      if (w.films.get('stage', k) !== STAGE.released) continue;
      films++;
      critic += w.films.get('critic', k);
      audience += w.films.get('audience', k);
    }
    expect(Math.abs(n.critic - critic / films)).toBeLessThan(5);
    expect(Math.abs(n.audience - audience / films)).toBeLessThan(5);
    // An ordinary part holds level; a better one gains and a worse one loses.
    expect(deltaPrestige(1, 20, n.critic, n.notices, n)).toBeCloseTo(0);
    expect(deltaAffection(1, 20, 30, n.audience, n)).toBeCloseTo(0);
    expect(deltaPrestige(1, 20, n.critic + 10, n.notices + 10, n)).toBeGreaterThan(0);
    expect(deltaAffection(1, 20, 30, n.audience - 10, n)).toBeLessThan(0);
    const save = toSave(w);
    expect(fromSave(save).norms).toEqual(n);
    const { norms: _, ...older } = save.snapshot;
    expect(fromSave({ ...save, snapshot: older }).norms).toBeNull();
  });
});
