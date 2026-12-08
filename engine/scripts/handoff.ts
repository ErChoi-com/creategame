/**
 * scripts/handoff.ts: the checks to run before handing a change back (ported from ErChoi-com/DiscordBot
 * scripts/quality/handoff.py; see the callback-code-quality skill).
 *
 *   npm run handoff
 *
 * In the order a reviewer would ask:
 *   1. the ratchet over the whole engine (`npm run quality`): no (file, rule) count may rise;
 *   2. the tests the change touches: every changed or new test file, and the tests the dev MCP's tests_for names
 *      for every other changed file (tests named after it, or importing it), in one vitest run.
 *
 * Exits 1 when the ratchet rose or a test failed, 0 otherwise. A ratchet family that could not run (quality exit 2)
 * is printed but does not fail the handoff. Changed-line coverage is not checked: vitest coverage needs a package
 * the engine does not install.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const isEntry = !process.env.VITEST; // read before main() sets the flag below
const ENGINE = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** Engine files changed since HEAD, deleted ones left out, plus untracked ones; paths relative to engine/. */
function changedFiles(): string[] {
  const git = (args: string[]) => execFileSync('git', args, { cwd: ENGINE, encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').map((l) => l.trim()).filter(Boolean);
  return [...new Set([...git(['diff', '--name-only', '--diff-filter=d', '--relative', 'HEAD']), ...git(['ls-files', '--others', '--exclude-standard'])])].sort();
}

/** The tests a change touches: changed test files themselves, and tests_for each other changed code file. */
export async function affectedTests(changed: readonly string[]): Promise<string[]> {
  // the existing pattern (code_quality.ts): VITEST set means mutate.ts does not run its own CLI on import
  process.env.VITEST ??= 'handoff';
  const { testsFor } = await import('./mutate.ts');
  const tests = new Set<string>();
  for (const f of changed) {
    if (/^test\/.*\.test\.ts$/.test(f)) tests.add(f);
    else if (/\.(ts|mts)$/.test(f)) for (const t of testsFor(f)) tests.add(t);
  }
  return [...tests].sort();
}

function run(cmd: string, args: string[]): { status: number | null; output: string } {
  const r = spawnSync(cmd, args, { cwd: ENGINE, shell: true, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, VITEST: undefined } }); // the flag set for mutate.ts must not reach a child
  return { status: r.status, output: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

const tail = (text: string, n: number) => text.trim().split('\n').slice(-n).map((l) => `   ${l}`).join('\n');

export async function main(): Promise<number> {
  let failed = false;
  const t0 = Date.now();
  const quality = run('npm', ['run', '--silent', 'quality']);
  const verdict = quality.status === 0 ? 'nothing rose' : quality.status === 1 ? 'ROSE' : 'could not run every family';
  console.log(`1. ratchet: ${verdict} (${Math.round((Date.now() - t0) / 1000)}s)`);
  if (quality.status !== 0) console.log(tail(quality.output, 12));
  failed ||= quality.status === 1;

  const tests = await affectedTests(changedFiles());
  if (!tests.length) {
    console.log('2. tests: no changed test file, and no test covers a changed file');
  } else {
    const t1 = Date.now();
    const vitest = run('npx', ['vitest', 'run', ...tests]);
    const passed = vitest.status === 0;
    console.log(`2. tests: ${tests.length} file(s) ${passed ? 'passed' : 'FAILED'} (${Math.round((Date.now() - t1) / 1000)}s): ${tests.join(' ')}`);
    if (!passed) console.log(tail(vitest.output, 25));
    failed ||= !passed;
  }
  console.log(`handoff: ${failed ? 'NOT READY' : 'ready'}`);
  return failed ? 1 : 0;
}

if (isEntry) process.exit(await main());
