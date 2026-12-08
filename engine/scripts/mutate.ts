/**
 * scripts/mutate.ts: mutation testing, change the code a little and see whether the tests notice (ported from
 * ErChoi-com/DiscordBot scripts/quality/mutation.py and agnostic.py; see the callback-code-quality skill).
 *
 *   npm run mutate -- src/game/debt.ts                          the lines changed since HEAD, their tests_for tests
 *   npm run mutate -- src/game/debt.ts --tests test/debt.test.ts,test/formula_properties.test.ts
 *   npm run mutate -- src/game/debt.ts --lines 160-190,240 --max-mutants 40
 *   npm run mutate -- src/game/debt.ts --all-lines
 *
 * Each mutant is one small edit: `>=` to `>`, `===` to `!==`, `&&` to `||`, `+` to `-`, `!x` to `x`, a number plus
 * one, `true` to `false`, `return x` to `return undefined`. Mutants are found on the TypeScript syntax tree, so
 * strings, comments and types (`Record<K, V>`) are never touched. The chosen tests run against each mutant; a
 * failing run kills it, a passing one survived: that line could change and no test would say so.
 *
 * All work happens in a scratch copy of engine/ in the system temp folder, with node_modules linked back, so the
 * real src/ is never edited, even for a moment, and a killed run leaves nothing behind in the repo. It refuses to
 * start when the tests already fail on the unmutated copy.
 *
 * Advisory, not a gate: exit 0 whatever survives (2 on bad arguments or tests that already fail). Some survivors
 * are equivalent mutants (`<` to `<=` on values that are never equal); judging them takes reading the line.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { DEV_TOOLS } from '../mcp/dev/devtools.ts';

// node-shim.d.ts declares only what other scripts use; these two are the scratch copy's.
declare module 'node:fs' {
  export function copyFileSync(src: string, dest: string): void;
  export function symlinkSync(target: string, path: string, type?: 'dir' | 'file' | 'junction'): void;
}

const isEntry = !process.env.VITEST; // read before anything sets it: handoff.ts imports this file with VITEST set
const ENGINE = resolve(fileURLToPath(new URL('..', import.meta.url)));
/** Never copied into the scratch engine: dependencies (linked instead), build output, reports. */
const NOT_COPIED = new Set(['node_modules', 'dist', 'trend-report', 'tmp']);

export interface Mutant { line: number; start: number; end: number; old: string; new: string }

const SWAP: Partial<Record<ts.SyntaxKind, string>> = {
  [ts.SyntaxKind.GreaterThanEqualsToken]: '>', [ts.SyntaxKind.GreaterThanToken]: '>=',
  [ts.SyntaxKind.LessThanEqualsToken]: '<', [ts.SyntaxKind.LessThanToken]: '<=',
  [ts.SyntaxKind.EqualsEqualsEqualsToken]: '!==', [ts.SyntaxKind.ExclamationEqualsEqualsToken]: '===',
  [ts.SyntaxKind.EqualsEqualsToken]: '!=', [ts.SyntaxKind.ExclamationEqualsToken]: '==',
  [ts.SyntaxKind.AmpersandAmpersandToken]: '||', [ts.SyntaxKind.BarBarToken]: '&&',
  [ts.SyntaxKind.PlusToken]: '-', [ts.SyntaxKind.MinusToken]: '+',
  [ts.SyntaxKind.AsteriskToken]: '/', [ts.SyntaxKind.SlashToken]: '*',
};

/** The one mutant a node offers, if any. */
function mutantOf(node: ts.Node, sf: ts.SourceFile): Omit<Mutant, 'line'> | null {
  const at = (n: ts.Node, text: string) => ({ start: n.getStart(sf), end: n.end, old: n.getText(sf), new: text });
  if (ts.isBinaryExpression(node)) {
    const swap = SWAP[node.operatorToken.kind];
    return swap ? at(node.operatorToken, swap) : null;
  }
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
    return { start: node.getStart(sf), end: node.operand.getStart(sf), old: '!', new: '' };
  }
  if (ts.isNumericLiteral(node) && !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)) {
    const n = Number(node.text.replace(/_/g, ''));
    return Number.isFinite(n) ? at(node, String(n + 1)) : null;
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return at(node, 'false');
  if (node.kind === ts.SyntaxKind.FalseKeyword) return at(node, 'true');
  if (ts.isReturnStatement(node) && node.expression && node.expression.getText(sf) !== 'undefined') return at(node.expression, 'undefined');
  return null;
}

/** Every mutant of `source` on the given lines (1-based; null: every line), in reading order. */
export function mutants(source: string, lines: ReadonlySet<number> | null, fileName = 'target.ts'): Mutant[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const found: Mutant[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) || ts.isImportDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) return;
    const m = mutantOf(node, sf);
    if (m) {
      const line = sf.getLineAndCharacterOfPosition(m.start).line + 1;
      if (!lines || lines.has(line)) found.push({ line, ...m });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found.sort((a, b) => a.start - b.start);
}

export function applyMutant(source: string, m: Mutant): string {
  return source.slice(0, m.start) + m.new + source.slice(m.end);
}

/** "10-40,55" -> {10..40, 55}. */
export function parseLines(spec: string): Set<number> {
  const out = new Set<number>();
  for (const part of spec.split(',').map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) throw new Error(`bad --lines part "${part}" (want 10-40,55)`);
    for (let i = Number(m[1]); i <= Number(m[2] ?? m[1]); i++) out.add(i);
  }
  return out;
}

/** Lines changed since HEAD (git diff -U0), or null for a file git does not track yet (every line is new). */
export function changedLines(rel: string): Set<number> | null {
  const git = (args: string[]) => execFileSync('git', args, { cwd: ENGINE, encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024 });
  if (!git(['ls-files', '--', rel]).trim()) return null;
  const out = new Set<number>();
  for (const m of git(['diff', '-U0', 'HEAD', '--', rel]).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    const from = Number(m[1]), count = m[2] === undefined ? 1 : Number(m[2]);
    for (let i = from; i < from + count; i++) out.add(i);
  }
  return out;
}

/** The test files the dev MCP's tests_for names for an engine file (named after it, or importing it). */
export function testsFor(rel: string): string[] {
  const tool = DEV_TOOLS.find((t) => t.name === 'tests_for');
  try {
    const got = tool?.run({ path: `engine/${rel}` }) as { namedAfterIt: string[]; importIt: string[] } | undefined;
    return [...(got?.namedAfterIt ?? []), ...(got?.importIt ?? [])]
      .filter((p) => p.startsWith('engine/test/') && p.endsWith('.test.ts')).map((p) => p.slice('engine/'.length));
  } catch {
    return []; // a file the index does not hold (deleted, ignored) has no tests to find
  }
}

interface Run { passed: boolean; ms: number; timedOut: boolean; output: string }

function runTests(cwd: string, tests: string[], timeoutMs?: number): Run {
  const t0 = Date.now();
  // node itself, no shell, workers as threads: a timeout kills one process and every worker goes with it (through
  // npx and a shell, a mutant stuck in a loop left its vitest workers spinning and the scratch folder locked)
  const node = (process as unknown as { execPath: string }).execPath;
  const vitest = join(ENGINE, 'node_modules', 'vitest', 'vitest.mjs');
  const r = spawnSync(node, [vitest, 'run', '--pool=threads', ...tests], { cwd, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024, ...(timeoutMs ? { timeout: timeoutMs } : {}) });
  const ms = Date.now() - t0;
  return { passed: r.status === 0, ms, timedOut: r.status === null && timeoutMs !== undefined && ms >= timeoutMs, output: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    if (name.startsWith('.') || NOT_COPIED.has(name)) continue;
    const src = join(from, name), dst = join(to, name);
    if (statSync(src).isDirectory()) copyTree(src, dst); else copyFileSync(src, dst);
  }
}

/** Run `body` in a scratch copy of engine/; the node_modules link is removed on its own first, so cleanup never walks into it. */
function inScratch<T>(body: (work: string) => T): T {
  const work = mkdtempSync(join(tmpdir(), 'callback-mutate-'));
  const link = join(work, 'node_modules');
  try {
    copyTree(ENGINE, work);
    symlinkSync(join(ENGINE, 'node_modules'), link, 'junction'); // 'junction' needs no admin on Windows; ignored elsewhere
    return body(work);
  } finally {
    if (existsSync(link)) rmSync(link);
    if (existsSync(link)) console.error(`[mutate] could not unlink ${link}; scratch copy left at ${work}`);
    else rmSync(work, { recursive: true, force: true });
  }
}

interface Args { target: string; tests: string[]; lines: Set<number> | null; maxMutants: number }

function parseArgs(argv: string[]): Args | string {
  const flag = (name: string) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const target = argv.find((a, i) => !a.startsWith('--') && (i === 0 || !['--tests', '--lines', '--max-mutants'].includes(argv[i - 1]!)));
  if (!target) return 'usage: npm run mutate -- <src file> [--tests a.test.ts,b.test.ts] [--lines 10-40,55 | --all-lines] [--max-mutants N]';
  const rel = target.replace(/\\/g, '/').replace(/^(\.\/)?(engine\/)?/, '');
  if (!existsSync(join(ENGINE, rel))) return `no such file: ${rel} (paths are relative to engine/)`;
  const tests = flag('--tests')?.split(',').map((t) => t.trim()).filter(Boolean) ?? testsFor(rel);
  if (!tests.length) return `no tests found for ${rel}; name them with --tests`;
  const lineSpec = flag('--lines');
  const lines = argv.includes('--all-lines') ? null : lineSpec ? parseLines(lineSpec) : changedLines(rel);
  const maxMutants = Number(flag('--max-mutants') ?? 100);
  if (!Number.isInteger(maxMutants) || maxMutants < 1) return '--max-mutants wants a whole number above 0';
  return { target: rel, tests, lines, maxMutants };
}

type Outcome = 'killed' | 'survived' | 'timeout';

function report(a: Args, chosen: Mutant[], results: Outcome[], capped: number, baseMs: number, source: string): void {
  const rows = source.split(/\r?\n/);
  const count = (k: Outcome) => results.filter((r) => r === k).length;
  const judged = results.length, survived = count('survived');
  console.log(`${a.target}: ${judged} mutants, baseline ${(baseMs / 1000).toFixed(1)}s`);
  const parts = (['killed', 'survived', 'timeout'] as const).filter((k) => count(k)).map((k) => `${count(k)} ${k}`);
  console.log(`  ${parts.join(', ')}${judged ? `; score ${Math.round((100 * (judged - survived)) / judged)}%` : ''}${capped ? `; ${capped} more left out (--max-mutants)` : ''}`);
  chosen.forEach((m, i) => {
    if (results[i] !== 'survived') return;
    const col = m.start - source.lastIndexOf('\n', m.start - 1);
    console.log(`  survived  ${a.target}:${m.line}:${col}  ${`${m.old} -> ${m.new || '(removed)'}`.padEnd(18)} ${rows[m.line - 1]!.trim().slice(0, 90)}`);
  });
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const a = parseArgs(argv);
  if (typeof a === 'string') { console.error(a); return 2; }
  const source = readFileSync(join(ENGINE, a.target), 'utf-8');
  const all = mutants(source, a.lines, a.target);
  if (!all.length) {
    console.log(`${a.target}: nothing to mutate on ${a.lines ? `the ${a.lines.size} chosen line(s)` : 'any line'}${a.lines?.size === 0 ? ' (no lines changed since HEAD: pass --lines or --all-lines)' : ''}`);
    return 0;
  }
  const chosen = all.slice(0, a.maxMutants);
  console.log(`[mutate] ${chosen.length} mutant(s) of ${a.target} against ${a.tests.join(', ')}, in a scratch copy of engine/`);
  return inScratch((work) => {
    const base = runTests(work, a.tests);
    if (!base.passed) {
      console.log(`[mutate] the tests fail on the unmutated copy, so no mutant can be judged:\n${base.output.split('\n').slice(-30).join('\n')}`);
      return 2;
    }
    const copy = join(work, a.target);
    const results: Outcome[] = chosen.map((m, i) => {
      writeFileSync(copy, applyMutant(source, m), 'utf-8');
      const r = runTests(work, a.tests, base.ms * 3 + 10_000);
      const outcome: Outcome = r.timedOut ? 'timeout' : r.passed ? 'survived' : 'killed';
      if (outcome === 'survived' || (i + 1) % 25 === 0 || i + 1 === chosen.length) console.log(`  [${i + 1}/${chosen.length}] line ${m.line} ${m.old} -> ${m.new || '(removed)'}: ${outcome}`);
      return outcome;
    });
    report(a, chosen, results, all.length - chosen.length, base.ms, source);
    return 0;
  });
}

if (isEntry) process.exit(main());
