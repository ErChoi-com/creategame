/** open-calendar-redesign.md §3.1 (applications, and time passed by quarters) and engine/DESIGN.md (one part to a person on a film). */
import { describe, expect, it } from 'vitest';
import { handle } from '../mcp/server.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { standIn } from '../src/game/beats.ts';
import { Game } from '../src/game/index.ts';
import { SYSTEMS } from '../src/game/loop.ts';
import { applications } from '../src/game/market.ts';
import { bookingMask } from '../src/game/world.ts';
import { news, type History } from '../src/story/history.ts';

const life = (seed: number) => Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** How many parts you apply for this quarter, on the world the casting step reads. */
function sent(g: Game): number {
  let w = g.state;
  for (const step of SYSTEMS.slice(0, 2)) w = step.tick(w, w.seed).state;
  return applications(new WorldDraft(w), w.seed).size;
}

describe('applications and your calendar (§3.1)', () => {
  // Bug: a booked quarter sent as many applications as a quarter spent looking for work.
  it('a booked quarter still sends some, and always fewer than actively looking', () => {
    for (const seed of SEEDS) {
      const g = life(seed);
      const looking = sent(g);
      g.perform('small:commercial');
      const booked = sent(g);
      expect(booked).toBeGreaterThan(0);
      expect(booked, `seed ${seed}`).toBeLessThan(looking);
    }
  });
});

describe('a number of quarters is never exceeded (§11.7)', () => {
  // Bug: quiet quarters fold into one Game.advance(), and the MCP tool ran it `steps` times, so steps: 1 could pass a year.
  it('the advance tool passes at most `steps` quarters, and all of them unless something stops it', () => {
    const call = (name: string, args: object): any => {
      const res: any = handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
      expect(res.isError ? res.content[0].text : '').toBe('');
      return JSON.parse(res.content[0].text);
    };
    const quarter = (id: string): number => {
      const s = call('look', { game_id: id }).status;
      return s.year * 4 + Number(s.season.slice(1));
    };
    let uninterrupted = 0;
    for (const seed of SEEDS.slice(0, 4)) {
      const { game_id } = call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed });
      call('set_stance', { game_id, stance: 'low' });
      for (const steps of [1, 2, 1]) {
        const from = quarter(game_id);
        const out = call('advance', { game_id, steps });
        const passed = quarter(game_id) - from;
        expect(passed).toBeLessThanOrEqual(steps);
        if (!out.inbox?.length && !out.recaps?.length && !out.over) {
          expect(passed).toBe(steps);
          uninterrupted++;
        }
        for (const item of out.inbox ?? []) call('answer', { game_id, item_id: item.id, option_id: item.defaultOption });
      }
      call('close_game', { game_id });
    }
    expect(uninterrupted).toBeGreaterThan(0);
  });
});

describe('one part to a person on a film', () => {
  // Bug: a pending offer books nothing, so casting offered the player two small parts in the same film.
  it('nobody is offered or holds two parts in one film', () => {
    for (const seed of SEEDS) {
      const g = life(seed);
      const from = g.state.q;
      for (let k = 0; k < 40 && g.state.q < from + 8; k++) {
        for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
        g.advance();
      }
      const offers = g.events().filter((e) => e.kind === 'offer' && e.t >= from).map((e) => `${e.t}:${e.data.film as number}`);
      expect(offers.length - new Set(offers).size).toBe(0);
      const { cast, films } = g.state;
      for (let f = 0; f < films.count; f++) {
        const held: number[] = [];
        for (let k = 0; k < films.get('castN', f); k++) {
          const who = cast.get('person', films.get('cast0', f) + k);
          if (who >= 0) held.push(who);
        }
        expect(new Set(held).size, `film ${f}`).toBe(held.length);
      }
    }
  });
});

describe('who can step into a part', () => {
  // Bug: a holdout recast seated the alternate without checking their calendar or their other parts.
  it('takes a free alternate, and refuses one who is booked or already on the film', () => {
    const w = life(1).state;
    const d = new WorldDraft(w);
    // A film whose shoot is still ahead, so the calendar has something to say about it.
    const film = w.live.find((f) => w.films.get('castN', f) >= 2 && bookingMask(w.q, w.films.get('start', f), w.films.get('quarters', f)) !== 0)!;
    const row = w.films.get('cast0', film);
    const on = new Set(Array.from({ length: w.films.get('castN', film) }, (_, k) => w.cast.get('person', row + k)));
    const alt = Array.from({ length: w.people.count }, (_, i) => i).find((i) => !on.has(i))!;
    d.people.set('booked', alt, 0);
    expect(standIn(d, row, alt)).toBe(alt);
    d.people.set('booked', alt, 0xff);
    expect(standIn(d, row, alt)).toBe(-1);
    d.people.set('booked', alt, 0);
    d.cast.set('person', row + 1, alt);
    expect(standIn(d, row, alt)).toBe(-1);
  });

  // Bug: a recast with nobody to step in named a made-up person as your replacement.
  it('says you are out, with no name, when nobody steps in', () => {
    const h: History = { seed: 1, titleOf: () => 'The Compass', person: 0, born: 2000, credits: [], years: [], awards: new Map(), events: [{ id: 0, t: 0, kind: 'holdout', actors: [0], causes: [], data: { film: 0, held: true, result: 'recast', tookIt: -1 } } as unknown as History['events'][number]] };
    expect(news(h, 0, 1, 0, 0, 'low', new Set()).map((n) => n.text)).toContain('They called your bluff and recast you. You are out of The Compass.');
  });
});

describe('the debugger counts quarters, not calls', () => {
  // Bug: advanceUntil counted each Game.advance() as one quarter, so max_quarters: 1 could pass a year.
  it('never passes more than max_quarters', () => {
    for (const seed of SEEDS.slice(0, 4)) {
      const g = life(seed);
      g.setStance('low');
      for (const max of [1, 2, 1, 3]) {
        const from = g.state.q;
        const out = g.debugger.advanceUntil({ type: 'metric', metric: 'cash', op: '>', value: 1e9 }, max);
        expect(g.state.q - from).toBeLessThanOrEqual(max);
        expect(out.quartersAdvanced).toBe(g.state.q - from);
      }
    }
  });
});
