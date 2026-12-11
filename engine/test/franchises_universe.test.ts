/** part-09 §9.6 — shared universes: a spin-off that works becomes a series of its own under the first one. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng.ts';
import { spinoffChance } from '../src/genre/franchise.ts';
import { Game } from '../src/game/index.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { playerActions } from '../src/game/playeractions.ts';
import { askingPrice, familyValue, franchiseValue, PLAYER, transferFranchise } from '../src/game/franchise_sale.ts';
import { familyOf, rootOf, universeAlive } from '../src/game/series.ts';
import { FILM_FLAGS, type World } from '../src/game/world.ts';

let world: World;
/** Every sub-series in the world, with the head of its universe. */
let subs: { child: number; head: number }[];

beforeAll(() => {
  world = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 20 }).state;
  subs = [];
  for (let k = 0; k < world.franchises.count; k++) {
    const head = world.franchises.get('parent', k) - 1;
    if (head >= 0) subs.push({ child: k, head });
  }
}, 120_000);

describe('sub-series', () => {
  it('a spin-off is likelier the better its character and film landed, and never certain or impossible', () => {
    expect(spinoffChance(90, 60)).toBeGreaterThan(spinoffChance(60, 60));
    expect(spinoffChance(70, 80)).toBeGreaterThan(spinoffChance(70, 40));
    expect(spinoffChance(0, 0)).toBeGreaterThan(0);
    expect(spinoffChance(100, 100)).toBeLessThan(1);
  });

  it('hang one level under the head of their universe, and each is listed once', () => {
    expect(subs.length).toBeGreaterThan(0);
    for (const { child, head } of subs) {
      expect(world.franchises.get('parent', head)).toBe(0);
      expect(rootOf(world, child)).toBe(head);
      const family = familyOf(world, child);
      expect(family[0]).toBe(head);
      expect(family.filter((m) => m === child)).toHaveLength(1);
      expect(new Set(family).size).toBe(family.length);
      expect(family.length).toBe(1 + subs.filter((s) => s.head === head).length);
    }
  });

  // Bug guarded: the spin-off that made a new series was also counted as an installment of the old one.
  it('start with a spin-off film that only the new series takes credit for', () => {
    const log = world.log.toArray();
    for (const { child, head } of subs) {
      const film = world.franchises.get('first', child);
      expect(world.films.get('honours', film) & FILM_FLAGS.spinoff).toBeTruthy();
      expect(log.find((e) => e.kind === 'franchise_started' && e.data.franchise === child)?.data).toEqual({ franchise: child, film, parent: head });
      expect(log.some((e) => e.kind === 'franchise_installment' && e.data.film === film)).toBe(false);
    }
  });

  it('belong to whoever holds the universe, and are never sold on their own', () => {
    for (const { child, head } of subs) {
      expect(world.franchises.get('studio', child)).toBe(world.franchises.get('studio', head));
    }
    const sold = world.log.toArray().filter((e) => e.kind.startsWith('buyout_') || e.kind === 'franchise_sold');
    for (const e of sold) expect(world.franchises.get('parent', e.data.franchise as number)).toBe(0);
  });

  it('change hands with their head, for what the living series are worth together', () => {
    const { child, head } = subs[0]!;
    const d = new WorldDraft(world);
    for (const m of familyOf(d, head)) d.franchises.set('alive', m, 1);
    const whole = familyValue(d, head);
    expect(whole).toBeCloseTo(familyOf(d, head).reduce((sum, m) => sum + franchiseValue(d, m), 0), 6);
    const ask = askingPrice(d, head);
    d.people.set('cash', world.player.id, 1e6);
    let result = 'refused';
    // A bid made on the sub-series is a bid for the whole. Try until the owner's refusal roll passes.
    for (let s = 0; s < 80 && result !== 'sold'; s++) result = transferFranchise(d, child, PLAYER, new Rng(s), { playerId: world.player.id, cause: -1 });
    expect(result).toBe('sold');
    for (const m of familyOf(d, head)) expect(d.franchises.get('playerOwned', m)).toBe(1);
    expect(d.people.get('cash', world.player.id)).toBeCloseTo(1e6 - ask, 1);
  });

  // Bug guarded: when the head series died, the whole universe could never be sold again.
  it('can still be bought when only a sub-series is alive, by someone who directed it', () => {
    const { child, head } = subs[0]!;
    const d = new WorldDraft(world);
    d.franchises.set('alive', head, 0);
    d.franchises.set('alive', child, 1);
    d.franchises.set('playerOwned', head, 0);
    d.films.set('director', world.franchises.get('first', child), world.player.id);
    const after = d.seal();
    expect(universeAlive(after, head)).toBe(true);
    const buy = playerActions(after).filter((a) => a.id.includes('franchise') && a.describe(after).label.startsWith('Buy'));
    expect(buy.map((a) => (a as unknown as { franchise: number }).franchise)).toEqual([head]);
    expect(buy[0]!.blocked(after) ?? '').not.toContain('dead');
    expect(familyValue(after, head)).toBeGreaterThan(0);
  });
});
