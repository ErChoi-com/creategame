/**
 * The bloat budget (iteration-log: world events, design §16.5). A medium world, ten years, no player
 * input, must stay under these limits. Raise a limit only with an entry in the iteration log.
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';

// 2026-12-11: 550 → 650. Studios add parts past the usual cast (market.ts studioAddsParts), and each such film's
// rewrite is logged: about 110 events a year in a medium world (iteration log, "studios add parts too").
const MAX_EVENTS_PER_YEAR = 650;
const MAX_SAVE_MB = 6.5;

describe('the world stays inside its budget (§16.5)', () => {
  it('a ten-year medium world logs at most 650 events a year and saves under 6.5 MB', () => {
    const years = 10;
    const g = Game.create({ seed: 77, background: 'drama_school', ambition: 'work', size: 'medium', warmupYears: years });
    const save = g.save();
    const perYear = save.log.length / years;
    const megabytes = JSON.stringify(save).length / (1024 * 1024);
    expect(perYear).toBeLessThanOrEqual(MAX_EVENTS_PER_YEAR);
    expect(megabytes).toBeLessThan(MAX_SAVE_MB);
  }, 600000);
});
