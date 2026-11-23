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
