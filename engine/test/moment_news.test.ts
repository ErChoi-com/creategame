// part-05 §5.12: after an on-set moment the player hears what their choice did, not "Done."
import { describe, expect, it } from 'vitest';
import { MOMENTS, momentAfter } from '../src/actor/onset.ts';

describe('on-set moments say how it went', () => {
  it('every option has its own line', () => {
    // Bug: every choice shared three generic lines ("Done.", "Something happened on that take.").
    for (const m of MOMENTS) for (const o of m.options) expect(o.after.good.length).toBeGreaterThan(10);
  });

  it('a lost argument, a flat gamble and a win read differently', () => {
    expect(momentAfter('note', 'argue', false, false, -5)).toContain('lost');
    expect(momentAfter('note', 'argue', true, false, 3)).toContain('won');
    expect(momentAfter('discovery', 'keep', true, true, 0.5)).toContain('didn’t surprise');
    expect(momentAfter('discovery', 'keep', true, true, 6)).toContain('It’s in');
    expect(momentAfter('nope', 'nope', true, false, 0)).toBeNull();
  });
});
