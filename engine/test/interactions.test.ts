import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { resolveScriptNote } from '../src/director/notes.ts';
import { hasClash, clashed } from '../src/contacts/edges.ts';

describe('entity interactions and script notes (§15, §15.7)', () => {
  it('script notes trade off clarity vs ambiguity vs individual focus', () => {
    const clarity = resolveScriptNote('clarity', 0.5);
    expect(clarity.option.scriptDelta).toBe(5);
    expect(clarity.goodwillDelta).toBe(2);
    expect(clarity.newMomentum).toBeCloseTo(0.58, 2);

    const ambiguity = resolveScriptNote('ambiguity', 0.5);
    expect(ambiguity.option.scriptDelta).toBe(0);
    expect(ambiguity.goodwillDelta).toBe(-2);
    expect(ambiguity.prestigeDelta).toBe(3);

    const yourPart = resolveScriptNote('your_part', 0.5);
    expect(yourPart.noticesDelta).toBe(5);
    expect(yourPart.option.scriptDelta).toBe(-2);
  });

  it('clashed edges register in contacts and are detected by hasClash', () => {
    const g = Game.create({ seed: 777, background: 'drama_school', ambition: 'work', size: 'small' });
    const w = (g as any).w;
    const p1 = 0;
    const p2 = 1;
    expect(hasClash(w.edges, p1, p2)).toBe(false);

    const d = w.edges.draft();
    clashed(d, p1, p2, 2026);
    const sealed = d.seal();
    expect(hasClash(sealed, p1, p2)).toBe(true);
    expect(hasClash(sealed, p2, p1)).toBe(true);
  });
});
