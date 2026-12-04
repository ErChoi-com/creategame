/** Regressions for the second playtest. Each test names the bug it guards. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { NameCast } from '../src/game/market.ts';
import { NoAgent, SignAgent } from '../src/game/playeractions.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { pushItem } from '../src/game/inbox.ts';
import { ROLE } from '../src/game/world.ts';

const start = (seed: number): Game => Game.create({ seed, background: 'industry_family', ambition: 'voice', size: 'small', warmupYears: 2 });
const strong = (g: Game): void => { g.debugger.patchEntity('people', g.state.player.id, { cash: 500, prestige: 90, heat: 90, craft: 90, dirCredits: 5 }); };
const answerDefaults = (g: Game): void => { for (const item of g.inbox()) g.answer(item.id, item.defaultOption); };

describe('second playtest fixes', () => {
  it('a film you paid for gets no studio notes, and a test screening is not reported as giving in', () => {
    let screened = 0;
    for (let seed = 1; seed < 25 && screened < 6; seed++) {
      const g = start(seed);
      strong(g);
      g.perform('pitch:self_finance', 0.5);
      const film = g.state.player.bookings.at(-1)!.film;
      for (let k = 0; k < 12; k++) {
        for (const item of g.inbox()) {
          const raw = g.state.player.inbox.find((x) => x.id === item.id)!;
          if (raw.film === film) expect(item.kind).not.toBe('script_note');
          const screen = raw.film === film ? item.options.find((o) => o.id.endsWith(':test_screen')) : undefined;
          const news = g.answer(item.id, screen?.id ?? item.defaultOption);
          if (screen) {
            screened++;
            expect(news.some((n) => n.text.startsWith('You test screened your cut of'))).toBe(true);
            expect(news.some((n) => n.text.includes('yielded'))).toBe(false);
          }
        }
        g.advance();
      }
    }
    expect(screened).toBeGreaterThan(0);
  }, 120000);

  it('starting to develop a script does not say you are directing yet', () => {
    for (let seed = 1; seed < 20; seed++) {
      const g = start(seed);
      strong(g);
      const develop = g.availableActions().find((a) => a.id === 'develop:project' && !a.blocked);
      if (!develop) continue;
      const texts = g.perform(develop.id, 2).map((n) => n.text);
      if (!texts.some((t) => t.startsWith('Someone said yes'))) continue;
      expect(texts.some((t) => t.includes('is in development with you to direct'))).toBe(true);
      expect(texts.some((t) => t.includes('You’re directing'))).toBe(false);
      return;
    }
    throw new Error('no seed started a development');
  });

  it('changing what you want leaves the recap of an earlier year alone', () => {
    const g = start(1);
    // Changing your mind is only offered from age 25.
    for (let k = 0; k < 80 && !(g.status().lastYear && g.availableActions().some((a) => a.id === 'refocus:franchise')); k++) { answerDefaults(g); g.advance(); }
    const before = g.status().lastYear!.ambition;
    expect(before.startsWith('The Voice')).toBe(true);
    answerDefaults(g);
    g.perform('refocus:franchise');
    expect(g.status().lastYear!.ambition).toBe(before);
  });

  it('the money peak counts what you started with and what you hold now', () => {
    const g = start(1);
    const opening = g.state.people.get('cash', g.state.player.id);
    expect(g.obituary().peakMoney).toBeGreaterThanOrEqual(Math.round(opening * 10) / 10);
    g.debugger.patchEntity('people', g.state.player.id, { cash: 77 });
    expect(g.obituary().peakMoney).toBe(77);
  });

  it('setting your spending says what was set, and says so when you asked for too little', () => {
    const g = start(1);
    g.debugger.patchEntity('people', g.state.player.id, { cash: 500 });
    const text = g.setSpending(10).map((n) => n.text).join(' ');
    expect(text).toMatch(/a year is less than a life costs\. You settle on living on .+ a year: living lean\./);
    expect(g.setSpending(100).map((n) => n.text).join(' ')).toMatch(/^You settle on living on .+ a year: .+\.$/);
  });

  it('the casting director only reports parts that someone actually took', () => {
    let checked = 0;
    // Only a film with a part nobody took can tell "left open" from "filled".
    for (let seed = 1; seed < 150 && checked < 1; seed++) {
      const g = start(seed);
      strong(g);
      const texts = g.perform('pitch:self_finance', 0.5).map((n) => n.text);
      const film = g.state.player.bookings.at(-1)!.film;
      answerDefaults(g);
      texts.push(...g.advance().news.map((n) => n.text));
      const said = texts.map((t) => /^The casting director filled (\d+) part/.exec(t)?.[1]).find(Boolean);
      if (!said) continue;
      const first = g.state.films.get('cast0', film);
      let people = 0;
      for (let k = 0; k < g.state.films.get('castN', film); k++) if (g.state.cast.get('person', first + k) >= 0) people++;
      if (people === g.state.films.get('castN', film)) continue;
      expect(Number(said)).toBe(people);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  }, 120000);

  it('casting someone who does not exist says so', () => {
    const g = start(1);
    strong(g);
    g.perform('pitch:self_finance', 0.5);
    const film = g.state.player.bookings.at(-1)!.film;
    expect(new NameCast(film, 0, 99_999_999).blocked(g.state)).toBe('No such person.');
  });

  it('an agent’s own offer is never turned down by that agent', () => {
    const g = start(1);
    const w = g.state;
    let agent = -1;
    for (let i = 0; i < w.people.count && agent < 0; i++) if ((w.people.get('role', i) & ROLE.agent) && (w.people.get('flags', i) & 3) === 1) agent = i;
    // A far better agent than you: the old roll refused this offer most of the time.
    g.debugger.patchEntity('people', agent, { heat: 100, prestige: 100, affection: 100 });
    for (let k = 0; k < 20; k++) {
      const copy = Game.load(g.save());
      for (let step = 0; step < k; step++) { answerDefaults(copy); copy.advance(); }
      answerDefaults(copy);
      copy.debugger.patchEntity('people', copy.state.player.id, { agent: -1 });
      // Put the agent's approach in the inbox, the way the yearly step does.
      const d = new WorldDraft(copy.state);
      pushItem(d, { kind: 'agent', film: -1, about: String(agent), options: [new SignAgent(agent), new NoAgent(agent)], defaultIndex: 1, deadline: copy.state.q }, []);
      (copy as any).w = d.seal();
      const item = copy.inbox().find((i) => i.kind === 'agent')!;
      const news = copy.answer(item.id, `agent:${agent}`).map((n) => n.text);
      expect(news.some((t) => t.includes('turned down'))).toBe(false);
      expect(copy.state.people.get('agent', copy.state.player.id)).toBe(agent);
    }
  }, 120000);

  it('after a debugger restore, history shows nothing from the undone future', () => {
    const g = start(1);
    g.debugger.snapshotSave('before');
    const saved = Game.load(g.save());
    // Read history as you go, so it is cached, and play until something has happened that the snapshot lacks.
    for (let k = 0; k < 60 && g.filmography().length === saved.filmography().length; k++) {
      for (const item of g.inbox()) g.answer(item.id, item.options.find((o) => o.id.startsWith('take:') && !o.blocked)?.id ?? item.defaultOption);
      g.advance();
    }
    expect(g.filmography().length).toBeGreaterThan(saved.filmography().length);
    g.debugger.snapshotRestore('before');
    expect(g.filmography()).toEqual(saved.filmography());
    expect(g.obituary()).toEqual(saved.obituary());
  }, 120000);
});
