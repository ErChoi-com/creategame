/**
 * repo_map (mcp/dev/repo_map.ts): the codebase as a list of areas with purposes and ways to check on each.
 *
 * The map is written by hand, so these tests are what stop it rotting: every path in it must exist, and every file in
 * the repo must belong to some area. Add a package or a script and forget the map, and a test names the file.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEV_TOOLS } from '../mcp/dev/devtools.ts';
import { AREAS } from '../mcp/dev/repo_map.ts';
import { handle } from '../mcp/dev/server.ts';

const ENGINE = resolve(import.meta.dirname, '..');
const REPO = resolve(ENGINE, '..');
const run = (args: Record<string, unknown>) => DEV_TOOLS.find((t) => t.name === 'repo_map')!.run(args) as any;

const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: REPO, encoding: 'utf-8' })
  .split('\n').filter(Boolean).filter((p) => existsSync(resolve(REPO, p)));
const claimed = (p: string) => AREAS.some((a) => a.paths.some((x) => (x.endsWith('/') ? p.startsWith(x) : p === x)));
const isTestFile = (p: string) => p.startsWith('callback/engine/tests/') || p.startsWith('engine/test/');
const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1).toLowerCase();

describe('the map stays true to the repository', () => {
  it('has unique ids, a short purpose, keywords, and at least one way to check each area', () => {
    expect(new Set(AREAS.map((a) => a.id)).size).toBe(AREAS.length);
    for (const a of AREAS) {
      expect(a.purpose.length, a.id).toBeLessThanOrEqual(140);
      expect(a.keywords.length, a.id).toBeGreaterThan(2);
      expect(a.check.length, `${a.id} needs a way to check on it`).toBeGreaterThan(0);
      for (const c of a.check) { expect(c.use.length).toBeGreaterThan(3); expect(c.for.length).toBeGreaterThan(8); }
    }
  });

  it('every path and design doc it names still exists', () => {
    for (const a of AREAS) {
      for (const p of [...a.paths, ...a.design]) {
        const hit = p.endsWith('/') ? tracked.some((t) => t.startsWith(p)) : tracked.includes(p);
        expect(hit, `${a.id}: "${p}" is in the map but not in the repo`).toBe(true);
      }
    }
  });

  it('every file in the repo belongs to an area (tests belong through their names)', () => {
    const engineConfig = /^engine\/(package(-lock)?\.json|tsconfig[^/]*\.json|vitest\.config\.ts|node-shim\.d\.ts)$/;
    const unclaimed = tracked.filter((p) => !isTestFile(p) && !claimed(p) && !engineConfig.test(p));
    expect(unclaimed, 'add these to an area in mcp/dev/repo_map.ts').toEqual([]);
  });

  it('every test file is picked up by some area', () => {
    const orphan = tracked.filter((p) => isTestFile(p) && /\.(py|ts)$/.test(p) && !p.endsWith('__init__.py') && !p.endsWith('helpers.ts')
      && !AREAS.some((a) => a.testWords.some((w) => baseName(p).includes(w))));
    expect(orphan, 'add a testWord for these to an area in mcp/dev/repo_map.ts').toEqual([]);
  });

  it('every command it recommends points at something real', () => {
    const scripts = JSON.parse(readFileSync(resolve(ENGINE, 'package.json'), 'utf-8')).scripts as Record<string, string>;
    for (const a of AREAS) {
      for (const c of a.check) {
        // `python -m a.b.c` runs a module; `python -m unittest a.b.c ...` runs test modules. Either way a.b.c must exist.
        for (const m of c.use.matchAll(/python3? -m (?:unittest )?([\w.]+)/g)) {
          const file = m[1]!.split('.').join('/') + '.py';
          expect(tracked.includes(file), `${a.id}: ${m[0]} -> ${file} does not exist`).toBe(true);
        }
        for (const m of c.use.matchAll(/vite-node (scripts\/[\w.-]+\.ts)/g)) expect(tracked.includes('engine/' + m[1]!), `${a.id}: ${m[1]}`).toBe(true);
        for (const m of c.use.matchAll(/vitest run (test\/[\w.-]+\.ts)/g)) expect(tracked.includes('engine/' + m[1]!), `${a.id}: ${m[1]}`).toBe(true);
        for (const m of c.use.matchAll(/npm run ([\w:-]+)/g)) expect(scripts[m[1]!], `${a.id}: npm run ${m[1]} is not in package.json`).toBeDefined();
        for (const m of c.use.matchAll(/(engine\/mcp\/(?:dev\/)?server\.ts)/g)) expect(tracked.includes(m[1]!), `${a.id}: ${m[1]}`).toBe(true);
      }
    }
  });
});

describe('asking it', () => {
  // [what someone types, the area it should land on]
  const asks: [string, string][] = [
    ['director', 'director'], ['pitch', 'director'], ['shoot style', 'director'], ['money', 'life'], ['obituary', 'life'],
    ['balance', 'balance-playtest'], ['playtest', 'balance-playtest'], ['sweep', 'balance-playtest'],
    ['web client', 'play-surfaces'], ['cli', 'play-surfaces'], ['awards', 'awards'], ['oscar nomination', 'awards'],
    ['rolodex', 'contacts'], ['agent', 'leverage'], ['studio', 'studio'], ['strike', 'world'], ['franchise', 'genre-franchise'],
    ['rng', 'core'], ['check dependency direction', 'core'], ['parity', 'parity'], ['design section', 'design-docs'], ['roadmap', 'planning'],
  ];
  for (const [q, want] of asks) {
    it(`"${q}" -> ${want}`, () => expect(run({ area: q }).id).toBe(want));
  }

  it('with no arguments it lists every area, one line each, in a small reply', () => {
    const r = run({});
    expect(r.areas.length).toBe(AREAS.length);
    for (const l of r.areas) { expect(l).not.toContain('\n'); expect(l.length).toBeLessThan(200); }
    expect(JSON.stringify(r).length).toBeLessThan(1_700);
  });

  it('every area, in detail, stays small and says what to run', () => {
    for (const a of AREAS) {
      const r = run({ area: a.id });
      expect(r.id).toBe(a.id);
      expect(JSON.stringify(r).length, `${a.id} reply`).toBeLessThan(5_000);
      expect(r.check.length).toBeGreaterThan(0);
      for (const t of r.tests) expect(t).toMatch(/(callback\/engine\/tests\/|engine\/test\/)/);
    }
  });

  it('computes the run commands from the tests that really exist', () => {
    const r = run({ area: 'director' });
    expect(r.run.some((c: string) => c.startsWith('python -m unittest callback.engine.tests.test_director'))).toBe(true);
    expect(r.run.some((c: string) => c.startsWith('cd engine && npx vitest run test/'))).toBe(true);
  });

  it('says so when nothing fits, instead of guessing, and always lists what to pick from', () => {
    const none = run({ area: 'zzzz' });
    expect(none.match).toBe('none');
    expect(none.areas.length).toBe(AREAS.length);
  });

  it('refuses an over-long question and ignores a non-text one', () => {
    expect(() => run({ area: 'x'.repeat(500) })).toThrow(/too long/);
    expect(run({ area: 42 }).areas.length).toBe(AREAS.length); // not text: same as asking for the list
  });

  it('is the tool the server tells you to start with', () => {
    expect((handle({ method: 'initialize', params: {} }) as any).instructions).toContain('repo_map');
  });
});
