import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * One-way imports (the Python engine's README rule, carried over): a module may import only from
 * its own layer or a lower one. Lower index = lower layer. Packages on the same rank may not import
 * each other; they meet in `game`.
 */
const RANK: Record<string, number> = {
  core: 0,
  actor: 1, director: 1,
  contacts: 2, leverage: 2, life: 2, awards: 2, world: 2, studio: 2, genre: 2,
  // The story layer reads the log and never the simulation (§12.1): it may not import game.
  story: 2,
  game: 3,
};

const SRC = fileURLToPath(new URL('../src', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('layering', () => {
  const all = files(SRC);
  it('every module sits in a known package and cites its design section', () => {
    for (const f of all) {
      const pkg = relative(SRC, f).split(sep)[0] as string;
      expect(RANK, f).toHaveProperty(pkg);
      const head = readFileSync(f, 'utf-8').slice(0, 600);
      expect(head, `${f} needs a header citing its design section`).toMatch(/design\/|world-sim|part-\d\d|§/);
    }
  });

  it('imports only go down (or stay inside the same package)', () => {
    for (const f of all) {
      const pkg = relative(SRC, f).split(sep)[0] as string;
      const text = readFileSync(f, 'utf-8');
      for (const m of text.matchAll(/from '(\.[^']+)'/g)) {
        const target = relative(SRC, join(f, '..', m[1] as string)).split(sep)[0] as string;
        if (target === pkg) continue;
        expect(RANK[target], `${f} imports ${m[1]}`).toBeLessThan(RANK[pkg] as number);
      }
      expect(text, `${f} must not use Node APIs`).not.toMatch(/from 'node:|require\(/);
    }
  });
});

/**
 * Shared values have one writer, so a rule added there reaches every change. A new door is a new
 * line here. Not seen: a write whose column is a variable, which two places do to these
 * columns: the debug path (game/debugger.ts patchEntity) and the year-end reset of the year totals
 * in game/yearly.ts. Only src/ is searched.
 */
const OWNERS: Record<string, string> = {
  cash: 'game/cash.ts',
  craft: 'game/stats.ts', gift: 'game/stats.ts', heat: 'game/stats.ts', prestige: 'game/stats.ts',
  affection: 'game/stats.ts', notoriety: 'game/stats.ts', recognition: 'game/stats.ts', drive: 'game/stats.ts',
  yIncome: 'game/cash.ts', floor: 'game/cash.ts', booked: 'game/calendar.ts',
  role: 'game/identity.ts', agent: 'game/identity.ts', owed: 'contacts/edges.ts',
  script: 'game/inbox.ts', momentum: 'game/inbox.ts', budget: 'game/inbox.ts', lastYear: 'game/franchise_sale.ts', parent: 'game/series.ts', child: 'game/series.ts', sibling: 'game/series.ts', goodwill: 'game/series.ts',
  // box office results, from the one formula in actor/reception.ts
  opening: 'game/production.ts', quality: 'game/production.ts', critic: 'game/production.ts', audience: 'game/production.ts',
  gross: 'game/production.ts', roi: 'game/production.ts', profit: 'game/production.ts',
  // what a series' margin trend is measured against (§9.5)
  prev: 'game/production.ts', usualRoi: 'game/production.ts', usualResult: 'game/production.ts', sizeShift: 'game/market.ts',
  usualReach: 'game/studio_goals.ts', usualSeries: 'game/studio_goals.ts',
  extraPay: 'game/inbox.ts',
};

describe('shared values have one writer', () => {
  const sources = files(SRC).map((f) => [relative(SRC, f).split(sep).join('/'), readFileSync(f, 'utf-8')] as const);
  for (const [column, owner] of Object.entries(OWNERS)) {
    it(`only ${owner} writes ${column}`, () => {
      // the column set by name, or its whole array taken with .write(); the owner itself passes a variable
      const write = new RegExp(`\\b(set|write)\\(\\s*['"]${column}['"]`);
      expect(sources.filter(([name, text]) => name !== owner && write.test(text)).map(([name]) => name)).toEqual([]);
    });
  }
});
