/** Regressions for the flaws the three agent playtests reported. Each test names the bug it guards. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';

const start = (seed = 3): Game => Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });

describe('playtest fixes', () => {
  it('a booked calendar and a refused action both say why and when you are free', () => {
    const g = start();
    g.perform('small:theatre');
    expect(g.calendar().quarters[1]?.what).toBe('A theatre run');
    const blocked = g.availableActions().find((a) => a.id === 'small:background')?.blocked;
    expect(blocked).toMatch(/^You’re booked\. Free from Q\d \d{4}\.$/);
  });

  it('box_office uses the named film’s own budget, script and genre', () => {
    const g = start();
    const film = g.state.live[0] as number;
    const real: any = g.debugger.inspect('film', film);
    const out: any = g.debugger.explain('box_office', { film });
    expect(out.budgetMillions).toBeCloseTo(real.production.budgetMillions, 2);
    expect(out.genre).toBe(real.genre);
  });

  it('patching a calculated field names the column to write, and changes nothing', () => {
    const g = start();
    const id = g.state.player.id;
    const before = g.state.people.get('heat', id);
    expect(() => g.debugger.patchEntity('people', id, { heat: 90, scandal: 1 })).toThrow(/calculated.*notoriety.*Nothing was changed/);
    expect(g.state.people.get('heat', id)).toBe(before);
    expect(() => g.debugger.patchEntity('people', id, { nonsense: 1 })).toThrow(/not a numeric column/);
  });

  it('a metric breakpoint refuses an operator it does not know', () => {
    expect(() => start().debugger.advanceUntil({ type: 'metric', metric: 'cash', op: '&lt;' as any, value: 0 }, 2)).toThrow(/Unknown op/);
  });

  it('a clashing take is refused and the offer stays, so it never turns into a silent pass', () => {
    const g = start();
    const offerItem = () => g.inbox().find((i) => i.kind === 'offers');
    for (let guard = 0; guard < 100 && !offerItem(); guard++) {
      for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
      g.advance();
    }
    const item = offerItem();
    expect(item).toBeDefined();
    // Book every quarter ahead, so any offer clashes.
    g.debugger.patchEntity('people', g.state.player.id, { booked: 0xffff });
    const take = offerItem()?.options.find((o) => o.id.startsWith('take:'));
    expect(take?.blocked).toBeTruthy();
    expect(() => g.answer(item!.id, take!.id)).toThrow(take!.blocked as string);
    expect(g.inbox().map((x) => x.id)).toContain(item!.id);
  });

  it('person search filters before it cuts the list, so paging reaches every match', () => {
    const g = start();
    const all = g.findPeople('a', Infinity);
    expect(all.length).toBeGreaterThan(25);
    const some = g.findPeople('a', Infinity, { role: 'director', alive: true, maxAge: 60 });
    expect(some.length).toBeGreaterThan(0);
    expect(some.every((p) => p.role === 'director' && p.alive && p.age <= 60)).toBe(true);
    expect(some.length).toBe(all.filter((p) => p.role === 'director' && p.alive && p.age <= 60).length);
  });

  it('a pitch that lands warns you to cast it, and you still can', () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = start(seed);
      g.debugger.patchEntity('people', g.state.player.id, { cash: 500, prestige: 90, heat: 90, craft: 90, dirCredits: 5 });
      const pitch = g.availableActions().find((a) => a.id.startsWith('pitch:') && !a.blocked && a.id !== 'pitch:development');
      if (!pitch) continue;
      const news = g.perform(pitch.id);
      if (!news.some((n) => n.text.startsWith('Someone said yes'))) continue;
      expect(news.some((n) => n.text.includes('Name your cast before you move time on'))).toBe(true);
      const film = g.projects()[0]!.film;
      const me = g.status().name;
      g.castNamed(film, 0, g.findPeople(me, Infinity).find((p) => p.name === me)!.id);
      return;
    }
    throw new Error('no pitch landed on any seed');
  });

  it('one shoot never repeats a moment', () => {
    const seen = new Map<string, number>();
    for (const seed of [3, 5, 9]) {
      const g = start(seed);
      for (let guard = 0; guard < 150 && !g.isOver(); guard++) {
        for (const item of g.inbox()) {
          const offer = item.options.find((o) => o.group === 'offer' && !o.id.startsWith('pass') && !o.blocked);
          if (item.kind === 'moment') {
            const raw = (g as any).w.player.inbox.find((x: any) => x.id === item.id);
            const key = `${seed}:${raw.film}:${raw.about}`; // one film is one shoot
            seen.set(key, (seen.get(key) ?? 0) + 1);
          }
          g.answer(item.id, offer ? offer.id : item.defaultOption);
        }
        g.advance();
      }
    }
    expect(seen.size).toBeGreaterThan(0);
    expect([...seen.values()].filter((n) => n > 1)).toEqual([]);
  });
});
