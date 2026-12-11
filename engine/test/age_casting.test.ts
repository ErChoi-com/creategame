/** part-04 §4.4 / §4.9: age decides which parts you get, never how many (user's rule, 2026-11). */
import { describe, expect, it } from 'vitest';
import { ageOdds } from '../src/actor/casting.ts';
import { Game } from '../src/game/index.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { fromSave, toSave, type SaveFile } from '../src/game/save.ts';

/** The same game with only the player's birth year moved, so they are `age` now. */
function aged(save: SaveFile, age: number): Game {
  const now = Game.load(structuredClone(save)).status().age;
  const world = fromSave(structuredClone(save));
  const d = new WorldDraft(world);
  d.people.set('born', world.player.id, world.people.get('born', world.player.id) + now - age);
  return Game.load(toSave(d.seal()));
}

/** Every offer in the next two years, declining all of them: [your age gap to the part, billing]. */
function offers(g: Game): [number, number][] {
  const from = g.state.q;
  const age = g.status().age;
  for (let k = 0; k < 40 && g.state.q < from + 8; k++) {
    for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    g.advance();
  }
  return g.events().filter((e) => e.kind === 'offer' && e.t >= from).map((e) => [age - g.state.cast.get('charAge', e.data.row as number), e.data.billing as number]);
}

describe('age and casting', () => {
  it('a part keeps less of your odds the further its age is from yours, and never none', () => {
    expect(ageOdds(40, 40)).toBe(1);
    expect(ageOdds(30, 40)).toBeLessThan(ageOdds(35, 40));
    expect(ageOdds(20, 70)).toBeGreaterThan(0);
    // Playing younger costs more than playing older (§4.4).
    expect(ageOdds(30, 40)).toBeLessThan(ageOdds(50, 40));
  });

  // Bug: age gates shut whole billings to the young, and with them off a star of 70 was offered the same work as at 30.
  it('an older actor is offered older parts, and no fewer of them', () => {
    const count = { 35: 0, 75: 0 };
    const partAge = { 35: 0, 75: 0 };
    for (const seed of [3, 4, 5, 6]) {
      const base = Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
      base.adminSetPlayer({ heat: 45, prestige: 40 });
      for (const age of [35, 75] as const) {
        for (const [gap] of offers(aged(base.save(), age))) {
          count[age]++;
          partAge[age] += age - gap;
        }
      }
    }
    expect(count[75]).toBeGreaterThan(count[35] * 0.75);
    expect(partAge[75] / count[75]).toBeGreaterThan(partAge[35] / count[35] + 15);
  });

  // Bug: no part type but romantic started below 24, so with a public breakdown a 22-year-old drew half the offers.
  it('at the same standing, a 22-year-old is not starved next to a 30-year-old', () => {
    const count = { 22: 0, 30: 0 };
    // Twelve worlds, not four: four drew 20 to 35 offers, few enough that one world's luck crossed the line (2026-12-11).
    for (let seed = 3; seed < 15; seed++) {
      const base = Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
      base.adminSetPlayer({ heat: 45, prestige: 40 });
      for (const age of [22, 30] as const) count[age] += offers(aged(base.save(), age)).length;
    }
    expect(count[22]).toBeGreaterThan(count[30] * 0.6);
  });

  it('a young actor is still offered supporting and small parts', () => {
    const billings = new Set<number>();
    // A beginner's supporting offers are rare, so this looks across ten worlds.
    for (const seed of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const g = Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
      expect(g.status().age).toBeLessThanOrEqual(27);
      for (const [, billing] of offers(g)) billings.add(billing);
    }
    expect([...billings]).toEqual(expect.arrayContaining([1, 2]));
  });
});
