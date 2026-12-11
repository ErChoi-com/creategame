/** Regressions for the findings of the review of the playtest fixes. Each test names the bug it guards. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { pushItem, setPlayer } from '../src/game/inbox.ts';
import { AcceptDirecting, DeclineDirecting } from '../src/game/market.ts';
import { ROLE, STAGE } from '../src/game/world.ts';

const start = (seed = 3): Game => Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
/** A player a studio will say yes to. */
const strong = (g: Game): void => { g.debugger.patchEntity('people', g.state.player.id, { cash: 500, prestige: 90, heat: 90, craft: 90, dirCredits: 5 }); };
const myName = (g: Game): string => g.status().name;
const answerDefaults = (g: Game): void => { for (const item of g.inbox()) g.answer(item.id, item.defaultOption); };

/** Between turns no film is mid-casting, so put a live one back to the start of casting, shooting in three quarters. */
const castingFilm = (g: Game): number => {
  const w = g.state;
  const film = w.live.find((f) => w.films.get('stage', f) === STAGE.booked && w.films.get('franchise', f) < 0)!;
  g.debugger.patchEntity('films', film, { stage: STAGE.casting, castN: 0, start: w.q + 3 });
  return film;
};

describe('playtest review fixes', () => {
  it('searching for actors still finds someone who has also directed', () => {
    const g = start();
    const id = g.state.player.id;
    g.debugger.patchEntity('people', id, { role: ROLE.actor | ROLE.director });
    for (const role of ['actor', 'director'] as const) expect(g.findPeople(myName(g), Infinity, { role }).map((p) => p.id)).toContain(id);
  });

  it('a quarter spent polishing a script says so on the calendar', () => {
    for (let seed = 1; seed < 20; seed++) {
      const g = start(seed);
      strong(g);
      const develop = g.availableActions().find((a) => a.id === 'develop:project' && !a.blocked);
      if (!develop) continue;
      g.perform(develop.id, 2);
      for (let guard = 0; guard < 6; guard++) {
        const polish = g.availableActions().find((a) => a.id.startsWith('develop:polish:') && !a.blocked);
        if (polish) {
          g.perform(polish.id);
          expect(g.calendar().quarters[0]?.what).toBe('Polishing a script');
          return;
        }
        answerDefaults(g);
        g.advance();
      }
    }
    throw new Error('no seed reached a script polish');
  });

  it('a developed film that gets a green light waits for you before it is cast', () => {
    for (let seed = 1; seed < 30; seed++) {
      const g = start(seed);
      strong(g);
      const develop = g.availableActions().find((a) => a.id === 'develop:project' && !a.blocked);
      if (!develop) continue;
      g.perform(develop.id, 2);
      const film = g.developmentSlate()[0]!.film;
      const news: string[] = [];
      for (let guard = 0; guard < 40 && g.state.films.get('stage', film) === STAGE.development; guard++) {
        answerDefaults(g);
        g.debugger.patchEntity('films', film, { momentum: 0.98 });
        news.push(...g.advance().news.map((n) => n.text));
      }
      if (g.state.films.get('stage', film) === STAGE.dead) continue;
      expect(news.some((t) => t.startsWith('Someone said yes') && t.includes('Name your cast'))).toBe(true);
      expect(g.state.films.get('stage', film)).toBe(STAGE.casting);
      expect(g.inbox().map((i) => i.kind)).toContain('casting');
      g.castNamed(film, 0, g.state.player.id);
      const copy = Game.load(g.save()); // the waiting item survives a save
      answerDefaults(copy);
      copy.advance();
      expect(copy.state.cast.get('person', copy.state.films.get('cast0', film))).toBe(copy.state.player.id);
      return;
    }
    throw new Error('no seed reached a green light');
  });

  it('accepting a studio’s film warns you to cast it, and your pick holds', () => {
    const g = start();
    strong(g);
    const film = castingFilm(g);
    const w = g.state;
    // Put the studio's offer in front of the player the way casting does: no director yet, an item waiting.
    const d = new WorldDraft(w);
    d.films.set('director', film, -1);
    pushItem(d, { kind: 'directing', film, about: String(film), options: [new AcceptDirecting(film), new DeclineDirecting(film)], defaultIndex: 1, deadline: w.q }, []);
    setPlayer(d, (x) => ({ directing: [...x.directing, { film, state: 'asked' as const, year: 0 }] }));
    (g as any).w = d.seal();
    const item = g.inbox().find((i) => i.kind === 'directing')!;
    const news = g.answer(item.id, `direct:yes:${film}`);
    expect(news.some((n) => n.text.includes('Name your cast before you move time on'))).toBe(true);
    g.castNamed(film, 0, g.state.player.id);
    answerDefaults(g);
    g.advance();
    expect(g.state.films.get('director', film)).toBe(g.state.player.id);
    if (g.state.films.get('stage', film) !== STAGE.dead) expect(g.state.cast.get('person', g.state.films.get('cast0', film))).toBe(g.state.player.id);
  });

  // Bug: "The studio remembers who said no" was untrue. A decline only marked the ask, so a fortune-seeking actor who
  // never directs was asked 53 times in one career at no cost. Part-07 §7.13: the first no to a studio is free, a repeat costs trust.
  it('turning a studio down a second time costs its trust, the first time does not', () => {
    const g = start();
    const w = g.state;
    const [a, b] = w.live.filter((f) => w.films.get('stage', f) === STAGE.booked);
    const studio = w.films.get('studio', a!);
    const ask = (film: number): void => {
      const d = new WorldDraft(g.state);
      d.films.set('studio', film, studio);
      pushItem(d, { kind: 'directing', film, about: String(film), options: [new AcceptDirecting(film), new DeclineDirecting(film)], defaultIndex: 1, deadline: g.state.q }, []);
      setPlayer(d, (x) => ({ directing: [...x.directing, { film, state: 'asked' as const, year: 0, studio }] }));
      (g as any).w = d.seal();
      g.answer(g.inbox().find((i) => i.kind === 'directing')!.id, `direct:no:${film}`);
    };
    const before = g.state.player.goodwill[studio] ?? 0;
    ask(a!);
    expect(g.state.player.goodwill[studio] ?? 0).toBe(before);
    ask(b!);
    expect(g.state.player.goodwill[studio] ?? 0).toBeLessThan(before);
  });

  it('a metric breakpoint reads the column you name, not craft', () => {
    for (const metric of ['affection', 'notoriety', 'drive'] as const) {
      const g = start();
      g.debugger.patchEntity('people', g.state.player.id, { craft: 0, [metric]: 100 }); // a wide gap: some of these fade over the quarters one advance can span
      expect(g.debugger.advanceUntil({ type: 'metric', metric, op: '>=', value: 40 }, 1).hitBreakpoint).toBe(true);
    }
  });

  // ---- guards for earlier fixes that had no test -------------------------------------------------

  it('an agent who leaves the business is reported to you, once', () => {
    const g = start();
    const pl = g.state.player.id;
    const w = g.state;
    let agent = -1;
    for (let i = 0; i < w.people.count && agent < 0; i++) if ((w.people.get('role', i) & ROLE.agent) && (w.people.get('flags', i) & 3) === 1) agent = i;
    g.debugger.patchEntity('people', pl, { agent });
    g.debugger.patchEntity('people', agent, { flags: 3 }); // alive and retired
    const texts: string[] = [];
    for (let guard = 0; guard < 24; guard++) {
      answerDefaults(g);
      texts.push(...g.advance().news.map((n) => n.text));
    }
    expect(texts.filter((t) => t.includes('has left the business'))).toHaveLength(1);
  });

  it('a snapshot can be compared with the live game', () => {
    const g = start();
    g.debugger.snapshotSave('before');
    answerDefaults(g);
    g.advance();
    expect(Object.keys(g.debugger.snapshotDiff('before', 'live')).length).toBeGreaterThan(0);
  });

  it('a film-stage breakpoint refuses a stage that does not exist or is already true', () => {
    const g = start();
    const film = castingFilm(g);
    expect(() => g.debugger.advanceUntil({ type: 'film_stage', film, stage: 'wrapped' } as any, 2)).toThrow(/Unknown stage/);
    expect(() => g.debugger.advanceUntil({ type: 'film_stage', film, stage: 'casting' } as any, 2)).toThrow(/already/);
  });

  it('a studio film that clashes with your calendar says which quarter', () => {
    const g = start();
    const film = castingFilm(g);
    g.debugger.patchEntity('people', g.state.player.id, { booked: 0xffff });
    expect(new AcceptDirecting(film).blocked(g.state)).toMatch(/^You’re booked in Q\d \d{4}, when this one shoots\.$/);
  });
});
