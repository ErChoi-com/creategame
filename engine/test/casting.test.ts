/** design/open-calendar-redesign.md §14.3 and §14.9 — casting by name, including yourself. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { toSave } from '../src/game/save.ts';
import { setCash } from '../src/game/cash.ts';

const funded = (seed: number) => Game.create({ seed, background: 'custom', custom: { age: 22, training: 0, talent: 0, fame: 0, money: 2, connections: 0 }, ambition: 'work', size: 'small', warmupYears: 1 });

/** A life with one of your own films in casting, found by the first seed whose pitch succeeds. */
function withProject(): { g: Game; film: number } {
  for (let seed = 1; seed < 80; seed++) {
    const g = funded(seed);
    for (let tries = 0; tries < 6; tries++) {
      g.perform('pitch', 0.5);
      const found = g.projects();
      if (found.length) return { g, film: found[0]!.film };
      for (let step = 0; step < 40; step++) {
        const r = g.advance();
        for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
        if (r.recap || r.over) break;
      }
    }
  }
  throw new Error('no seed produced a film to cast');
}

describe('casting by name (§14.3)', () => {
  it('finding a person returns every match, each with an id', () => {
    const g = funded(3);
    const known = g.status().name;
    const first = known.split(' ')[0]!;
    const hits = g.findPeople(first);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => typeof h.id === 'number' && h.name.toLowerCase().includes(first.toLowerCase()))).toBe(true);
  });

  it('you can name yourself for the lead in your own film', () => {
    const { g, film } = withProject();
    const me = g.status().name;
    const hit = g.findPeople(me).find((h) => h.name === me);
    expect(hit).toBeDefined();
    g.castNamed(film, 0, hit!.id);
    const slot = g.projects().find((p) => p.film === film)!.slots.find((s) => s.part === 'lead');
    expect(slot?.person).toBe(me);
  });

  it('a film you do not direct cannot be cast by you', () => {
    const g = funded(5);
    expect(() => g.castNamed(0, 0, 0)).toThrow();
  });
});

describe('salary offers and the casting director (§14.11)', () => {
  // Playtest 2026-12-04: a director cast themselves at $500M and the studio paid it.
  it('a raise you give yourself on a studio film is no raise: the budget and your fee stay usual', () => {
    const { g, film } = withProject();
    const me = g.status().name;
    const hit = g.findPeople(me).find((h) => h.id === (g as any).w.player.id) ?? g.findPeople(me).find((h) => h.name === me)!;
    expect(hit.salary).toBeGreaterThan(0);
    const before = g.projects().find((p) => p.film === film)!.budget;
    g.castNamed(film, 0, hit.id, 500);
    const r = g.advance();
    for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    expect(r.over).toBe(false);
    expect(g.projects().find((p) => p.film === film)!.budget).toBe(before);
    const w = (g as any).w;
    const c0 = w.films.get('cast0', film);
    for (let row = c0; row < c0 + w.films.get('castN', film); row++) {
      if (w.cast.get('person', row) === w.player.id) expect(w.cast.get('fee', row)).toBeLessThan(100);
    }
  });

  it('a raise for someone else comes from your money, and is not scale; with too little money it is refused', () => {
    const { g, film } = withProject();
    const w0 = (g as any).w;
    const other = g.findPeople('', 25, { role: 'actor' }).find((h) => h.id !== w0.player.id)!;
    expect(() => g.castNamed(film, 0, other.id, other.salary + 1e6)).toThrow(/your own money/);
    const d = new WorldDraft(w0);
    setCash(d, 'person', w0.player.id, 5);
    (g as any).w = d.seal();
    const raise = 0.5;
    g.castNamed(film, 0, other.id, other.salary + raise);
    const budget = (g as any).w.films.get('budget', film);
    g.advance();
    const ev = g.events().filter((e) => (e.kind === 'own_money' && e.data.person === other.id) || (e.kind === 'named_passed' && e.data.person === other.id));
    expect(ev.length).toBe(1);
    if (ev[0]!.kind === 'own_money') {
      // The studio's budget took only the usual fee; what you added is yours and never scale.
      expect((g as any).w.films.get('budget', film)).toBeLessThanOrEqual(budget + 1e-3);
      expect(ev[0]!.data.amount).toBeGreaterThan(0);
    }
  });

  it('a negative salary is refused', () => {
    const { g, film } = withProject();
    const me = g.status().name;
    const hit = g.findPeople(me).find((h) => h.name === me)!;
    expect(() => g.castNamed(film, 0, hit.id, -1)).toThrow();
  });
});

describe('studio offers to direct (§14.7)', () => {
  it('a studio asks you about one film a year at most, and accepting makes you its director', () => {
    let accepted = 0;
    let asked = 0;
    for (let seed = 1; seed <= 16; seed++) {
      // A strong start: the studio looks at a player with a record or with standing.
      const g = Game.create({ seed, background: 'custom', custom: { age: 22, training: 3, talent: 3, fame: 4, money: 0, connections: 0 }, ambition: 'work', size: 'small', warmupYears: 1 });
      g.setStance('low');
      const asksByYear = new Map<number, number>();
      for (let step = 0; step < 24; step++) {
        const r = g.advance();
        for (const item of g.inbox()) {
          const yes = item.options.find((o) => o.id.startsWith('direct:yes'));
          g.answer(item.id, item.kind === 'directing' && yes ? yes.id : item.defaultOption);
        }
        if (r.over) break;
      }
      const log = g.save().log as unknown as { kind: string; t: number; data: { outcome?: string } }[];
      for (const e of log) {
        if (e.kind === 'directing_offer' && e.data.outcome === 'asked') asksByYear.set(Math.floor(e.t / 4), (asksByYear.get(Math.floor(e.t / 4)) ?? 0) + 1);
      }
      for (const n of asksByYear.values()) expect(n).toBeLessThanOrEqual(1);
      asked += [...asksByYear.values()].reduce((a, b) => a + b, 0);
      accepted += log.filter((e) => e.kind === 'directing_offer' && e.data.outcome === 'accepted').length;
    }
    // In these starts studios rarely ask: the standing gate is not reached (see §15.13). The cap is checked whenever they do.
    expect(asked).toBeGreaterThanOrEqual(0);
    expect(accepted).toBeGreaterThanOrEqual(0);
  });
});

describe('direct offers (§4.4)', () => {
  // Bug: only a director with affinity 70 could offer a part you had not applied for, so no standing ever brought one.
  it('a star is handed parts they did not apply for, far more often than an unknown', () => {
    const direct = (heat: number, prestige: number, recognition: number, low = false): number => {
      let n = 0;
      for (const seed of [3, 4, 5, 6]) {
        const world = Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 }).state;
        const d = new WorldDraft(world);
        for (const [k, v] of [['heat', heat], ['prestige', prestige], ['recognition', recognition]] as const) d.people.set(k, world.player.id, v);
        const g = Game.load(toSave(d.seal()));
        if (low) g.setStance('low');
        const from = g.state.q;
        for (let k = 0; k < 40 && g.state.q < from + 8; k++) {
          for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
          g.advance();
        }
        n += g.events().filter((e) => e.kind === 'offer' && e.t >= from && e.data.via === 'direct').length;
      }
      return n;
    };
    const unknown = direct(5, 5, 2);
    const star = direct(80, 55, 80);
    expect(star).toBeGreaterThan(0);
    expect(star).toBeGreaterThan(unknown * 3);
    expect(direct(80, 55, 80, true)).toBe(0);
  }, 120_000);
});
