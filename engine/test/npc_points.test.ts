/** NPC backend points (§14.11): stars trading fee for points when they take a role. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { TakeRole, npcBackendPoints, npcPointsAttemptChance } from '../src/game/market.ts';
import { CAST_FLAGS } from '../src/game/world.ts';

const smallGame = (seed: number) => Game.create({ seed, background: 'custom', custom: { age: 22, training: 0, talent: 0, fame: 0, money: 2, connections: 0 }, ambition: 'work', size: 'small', warmupYears: 1 });

/** Every cast row in the world. */
function castRows(d: WorldDraft): number[] {
  const out: number[] = [];
  for (let f = 0; f < d.films.size; f++) {
    const c0 = d.films.get('cast0', f);
    for (let r = c0; r < c0 + d.films.get('castN', f); r++) out.push(r);
  }
  return out;
}

/** Make person a max-standing star with a max-reach agent, or a nobody with neither. */
function setStature(d: WorldDraft, person: number, star: boolean): void {
  const v = star ? 100 : 0;
  d.people.set('heat', person, v);
  d.people.set('affection', person, v);
  d.people.set('prestige', person, v);
  d.people.set('notoriety', person, 0);
  if (star) {
    const agent = (person + 1) % d.people.size;
    d.people.set('heat', agent, 100);
    d.people.set('agent', person, agent);
  } else {
    d.people.set('agent', person, -1);
  }
}

/** Any NPC actor in the world. */
function someNpc(d: WorldDraft, playerId: number): number {
  for (let i = 0; i < d.people.size; i++) if (i !== playerId && (d.people.get('flags', i) & 1) === 1) return i;
  throw new Error('no NPC found');
}

describe('NPC backend points (§14.11)', () => {
  it('attempt chance is zero below leverage 0.8 and caps at 0.6', () => {
    expect(npcPointsAttemptChance(0.5)).toBe(0);
    expect(npcPointsAttemptChance(0.8)).toBe(0);
    expect(npcPointsAttemptChance(1.4)).toBeCloseTo(0.3, 10);
    expect(npcPointsAttemptChance(2.0)).toBe(0.6);
    expect(npcPointsAttemptChance(3.5)).toBe(0.6);
  });

  it('a low-leverage NPC never ends up with points and the fee is untouched', () => {
    const g = smallGame(7);
    const d = new WorldDraft((g as any).w);
    const nobody = someNpc(d, (g as any).w.player.id);
    setStature(d, nobody, false);
    const rows = castRows(d);
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) {
      d.cast.set('fee', row, 5);
      d.cast.set('points', row, 0);
      npcBackendPoints(d, row, nobody);
      expect(d.cast.get('points', row)).toBe(0);
      expect(d.cast.get('fee', row)).toBe(5);
    }
  });

  it('a high-leverage NPC can end up with points, always with a fee cut', () => {
    const g = smallGame(7);
    const d = new WorldDraft((g as any).w);
    const star = someNpc(d, (g as any).w.player.id);
    setStature(d, star, true);
    let withPoints = 0;
    let withGross = 0;
    for (const row of castRows(d)) {
      d.cast.set('fee', row, 5);
      d.cast.set('points', row, 0);
      d.cast.set('flags', row, 0);
      npcBackendPoints(d, row, star);
      const points = d.cast.get('points', row);
      const fee = d.cast.get('fee', row);
      if (points > 0) {
        withPoints++;
        expect(fee).toBeLessThan(5);
        expect(points).toBeGreaterThanOrEqual(2.0);
        expect(points).toBeLessThanOrEqual(8.5);
        if ((d.cast.get('flags', row) & CAST_FLAGS.grossPoints) !== 0) {
          withGross++;
          expect(points).toBeLessThanOrEqual(5.0);
        }
      } else {
        expect(fee).toBe(5);
      }
    }
    expect(withPoints).toBeGreaterThan(0);
    expect(withGross).toBeGreaterThan(0);
  });

  it('TakeRole gives an NPC star points sometimes, and never gives the player any', () => {
    const g = smallGame(7);
    const d = new WorldDraft((g as any).w);
    const star = someNpc(d, (g as any).w.player.id);
    setStature(d, star, true);
    let withPoints = 0;
    let tried = 0;
    for (const row of castRows(d)) {
      if (d.cast.get('person', row) >= 0) continue;
      d.cast.set('fee', row, 5);
      new TakeRole(row, star).apply(d);
      tried++;
      if (d.cast.get('points', row) > 0) {
        withPoints++;
        expect(d.cast.get('fee', row)).toBeLessThan(5);
      }
      if (tried >= 12) break;
    }
    expect(tried).toBeGreaterThan(0);
    expect(withPoints).toBeGreaterThan(0);

    // The player never gets points from taking a role: the deal beats are the only route.
    const d2 = new WorldDraft((g as any).w);
    const me = (g as any).w.player.id;
    for (const row of castRows(d2)) {
      if (d2.cast.get('person', row) >= 0) continue;
      d2.cast.set('fee', row, 5);
      new TakeRole(row, me).apply(d2);
      expect(d2.cast.get('points', row)).toBe(0);
      break;
    }
  });
});
