/**
 * design/open-calendar-redesign.md §11.8 — the fuzzer itself (scripts/fuzz.ts): a short clean run, and planted bugs it
 * must catch and reproduce. The full coverage run is `npm run fuzz`; it is too slow to sit inside `npm test`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game.ts';
import { Coverage, declare, describeFailure, reproduce, run, shapeOf, type RunConfig } from '../scripts/fuzz.ts';

const SHORT: RunConfig = { seeds: [1], profiles: ['plain'], steps: 8, every: 30, forks: 0, replayAll: true };
const short = () => run(SHORT, () => {}, false);

afterEach(() => vi.restoreAllMocks());

describe('the fuzzer', () => {
  it('reads what exists from the code, so nothing has to be listed by hand', () => {
    const cov = new Coverage();
    declare(cov);
    for (const unit of ['action:take_role', 'kind:offers', 'method:advance', 'tool:look', 'tool:history.view=films']) expect(cov.exists).toContain(unit);
    expect(cov.exists).not.toContain('method:rngFor');
  });

  it('tells options apart by their ids, not by the entities in them', () => {
    expect(shapeOf({ key: 'campaign', id: 'campaign:7:0:0', row: 7, spend: 0, fraud: false })).toBe('campaign spend=0 fraud=false');
    expect(shapeOf({ key: 'attach_star', id: 'develop:attach:3:9', film: 3, person: 9 })).toBe('attach_star');
  });

  it('passes a short run on the real engine, and flags a new facade method that nothing calls', () => {
    const proto = Game.prototype as unknown as Record<string, unknown>;
    proto.brandNewFeature = function (_id: number) { return null; };
    try {
      const report = short();
      expect(report.failures).toEqual([]);
      expect(report.gaps).toContain('method:brandNewFeature');
    } finally {
      delete proto.brandNewFeature;
    }
  }, 120_000);

  it('catches a planted bad word in player text, and its seed and moves reproduce it', () => {
    const real = Game.prototype.calendar;
    vi.spyOn(Game.prototype, 'calendar').mockImplementation(function (this: Game) {
      const c = real.call(this);
      return this.state.q > 14 ? { ...c, season: `${undefined} season` } : c;
    });
    const [failure] = short().failures;
    expect(failure?.rule).toBe('bad-text');
    expect(failure!.moves.length).toBeGreaterThan(0);
    expect(describeFailure(failure!)).toContain(`"seed":${failure!.options.seed}`);
    const copy = JSON.parse(JSON.stringify(failure)); // as --replay reads it from its file
    expect(reproduce(copy)?.rule).toBe('bad-text');
    vi.restoreAllMocks();
    expect(reproduce(copy)).toBeNull();
  }, 120_000);

  it('catches a planted query that changes the game', () => {
    const real = Game.prototype.ledger;
    vi.spyOn(Game.prototype, 'ledger').mockImplementation(function (this: Game) {
      this.setStance('low');
      return real.call(this);
    });
    expect(short().failures[0]?.rule).toBe('query-changed-game');
  }, 120_000);

  it('catches a planted default that is not one of the options', () => {
    const real = Game.prototype.inbox;
    vi.spyOn(Game.prototype, 'inbox').mockImplementation(function (this: Game) {
      return real.call(this).map((item) => ({ ...item, defaultOption: 'nothing' }));
    });
    expect(short().failures[0]?.rule).toBe('bad-default');
  }, 120_000);
});
