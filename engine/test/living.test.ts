/** world-sim-plan §2: the living list (game/identity.ts) is what scans walk, so it must always match the table. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { addRole, livingOf } from '../src/game/identity.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { FLAG, ROLE } from '../src/game/world.ts';

describe('the living list', () => {
  // Bug guarded: picking a writer scanned everyone who ever lived, once per film, so it slowed as the dead piled up.
  it('holds exactly the living, by job, through deaths, debuts and a save', () => {
    const w = Game.create({ seed: 5, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 15 }).state;
    const dead = Array.from({ length: w.people.count }, (_, i) => i).filter((i) => !(w.people.get('flags', i) & FLAG.alive));
    expect(dead.length).toBeGreaterThan(0);
    expect(w.living).toEqual(livingOf(w.people));
    expect(fromSave(toSave(w)).living).toEqual(w.living);
  });

  it('takes in anyone who starts writing, and leaves the world it came from alone', () => {
    const w = Game.create({ seed: 5, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 }).state;
    const actor = w.living.roles[0]!.find((i) => !(w.people.get('role', i) & ROLE.writer))!;
    const d = new WorldDraft(w);
    addRole(d, actor, ROLE.writer);
    const after = d.seal();
    expect(after.living.roles[5]).toContain(actor);
    expect(after.living).toEqual(livingOf(after.people));
    expect(w.living.roles[5]).not.toContain(actor);
  });
});
