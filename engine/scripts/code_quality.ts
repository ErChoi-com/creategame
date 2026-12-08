/**
 * scripts/code_quality.ts: a per-file count ratchet (ported from ErChoi-com/DiscordBot scripts/code_quality.py).
 *
 * quality_baseline.json holds a ceiling for every (file, rule) count. A change may lower a count, never raise one;
 * a file the baseline has never seen has a ceiling of zero. Zero-tolerance rules can fall but never rise, even with
 * --allow-increase. Checks report; they never edit code.
 *
 *   npm run quality                              check against the baseline
 *   npm run quality -- --report                  list every finding (file:line), not only what rose
 *   npm run quality -- --update                  lower the baseline to today's counts (never raises one)
 *   npm run quality -- --update --allow-increase also raise non-zero-tolerance ceilings (say why in the commit)
 *
 * Exit: 0 nothing rose, 1 a count rose, 2 a checker could not run (its family is skipped, never reported clean).
 *
 * Families reuse the existing tools: layering is tools/dependency_graph.ts (the RANK of test/layering.test.ts), dead
 * is tools/audit_orphans.ts.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const isEntry = !process.env.VITEST; // read before main() sets the flag below

const ENGINE = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASELINE = resolve(ENGINE, 'quality_baseline.json');
const SCANNED = ['src', 'mcp', 'scripts', 'test', 'tools'];
const TEXT = /\.(ts|mts|mjs|js|json|md|sql)$/;
const CODE = /\.(ts|mts|mjs)$/;

/** Rules whose count may fall but never rise, even with --allow-increase. */
export const ZERO_TOLERANCE = new Set(['encoding.mojibake', 'layering.up', 'layering.node', 'names.path']);

// design thresholds: a file over FILE_LINES counts 1, and again each further FILE_STEP lines
const FILE_LINES = 800, FILE_STEP = 400, FUNCTION_LINES = 80, EXPORTS = 25;

// UTF-8 read as cp1252 or latin-1 (an e-acute shows as A-tilde plus a copyright sign), or the replacement character
const MOJIBAKE = /\u00c3[\u0080-\u00bf\u0152-\u2122]|\u00e2\u20ac|\u00c2[\u0080-\u00bf]|\ufffd/;
// a home folder on any OS, or the scratch sims kept outside the repo
const LOCAL_PATH = /\b[a-z]:[\\/]+users[\\/]|\/home\/\w|\/Users\/\w|(?:\.\.\/)+sim-[\w.-]*\.ts/i;

export interface Finding { file: string; rule: string; line: number; note: string }
export type Counts = Record<string, Record<string, number>>;

function lineOf(text: string, needle: string): number {
  const i = text.indexOf(needle);
  return i < 0 ? 1 : text.slice(0, i).split('\n').length;
}

function trackedFiles(): string[] {
  return execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...SCANNED], { cwd: ENGINE, encoding: 'utf-8' })
    .split('\n').map((p) => p.trim()).filter((p) => p && TEXT.test(p) && existsSync(resolve(ENGINE, p)));
}

function encoding(files: string[]): Finding[] {
  const out: Finding[] = [];
  for (const file of files) {
    // invalid UTF-8 bytes decode to U+FFFD, so the one pattern catches both
    readFileSync(resolve(ENGINE, file), 'utf-8').split(/\r?\n/).forEach((l, i) => {
      if (MOJIBAKE.test(l)) out.push({ file, rule: 'encoding.mojibake', line: i + 1, note: 'mojibake or invalid UTF-8' });
    });
  }
  return out;
}

function names(files: string[]): Finding[] {
  const out: Finding[] = [];
  for (const file of files) {
    if (!CODE.test(file)) continue;
    readFileSync(resolve(ENGINE, file), 'utf-8').split(/\r?\n/).forEach((l, i) => {
      const m = LOCAL_PATH.exec(l);
      if (m) out.push({ file, rule: 'names.path', line: i + 1, note: m[0] });
    });
  }
  return out;
}

async function layering(): Promise<Finding[]> {
  const { buildDependencyGraph } = await import('../tools/dependency_graph.ts');
  const out: Finding[] = [];
  const text = (file: string) => readFileSync(resolve(ENGINE, file), 'utf-8');
  for (const e of buildDependencyGraph().edges) {
    if (e.relationship !== 'layer_up_violation' && e.relationship !== 'same_rank') continue;
    const file = `src/${e.source}.ts`;
    out.push({ file, rule: 'layering.up', line: lineOf(text(file), `'${e.importSpecifier}'`), note: `imports ${e.target}` });
  }
  // test/layering.test.ts: the simulation uses no Node APIs
  for (const file of trackedFiles().filter((f) => f.startsWith('src/') && CODE.test(f))) {
    text(file).split(/\r?\n/).forEach((l, i) => {
      if (/from 'node:|require\(/.test(l)) out.push({ file, rule: 'layering.node', line: i + 1, note: 'Node API in src/' });
    });
  }
  return out;
}

async function dead(): Promise<Finding[]> {
  const { findOrphans } = await import('../tools/audit_orphans.ts');
  return findOrphans().map((o) => ({ file: o.location, rule: 'dead.orphan', line: o.line, note: o.name }));
}

function design(files: string[]): Finding[] {
  const out: Finding[] = [];
  for (const file of files) {
    if (!CODE.test(file) || file.startsWith('test/')) continue;
    const text = readFileSync(resolve(ENGINE, file), 'utf-8');
    const lines = text.split(/\r?\n/).length;
    for (let n = FILE_LINES; lines > n; n += FILE_STEP) out.push({ file, rule: 'design.file-length', line: n + 1, note: `${lines} lines` });
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const lineAt = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;
    let exported = 0;
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionLike(node) && 'body' in node && node.body) {
        const start = lineAt(node.getStart(sf)), len = lineAt(node.end) - start + 1;
        if (len > FUNCTION_LINES) out.push({ file, rule: 'design.function-length', line: start, note: `${len} lines` });
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    for (const s of sf.statements) {
      const mods = ts.canHaveModifiers(s) ? ts.getModifiers(s) : undefined;
      if (mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
        exported += ts.isVariableStatement(s) ? s.declarationList.declarations.length : 1;
        if (exported > EXPORTS) out.push({ file, rule: 'design.exports', line: lineAt(s.getStart(sf)), note: `export #${exported}` });
      } else if (ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)) {
        for (const _ of s.exportClause.elements) if (++exported > EXPORTS) out.push({ file, rule: 'design.exports', line: lineAt(s.getStart(sf)), note: `export #${exported}` });
      }
    }
  }
  return out;
}

export function tally(findings: Finding[]): Counts {
  const c: Counts = {};
  for (const f of findings) (c[f.file] ??= {})[f.rule] = (c[f.file]![f.rule] ?? 0) + 1;
  return c;
}

/** Every (file, rule) whose count is above its ceiling. A file or rule the baseline lacks has a ceiling of zero. */
export function compare(baseline: Counts, counts: Counts): { file: string; rule: string; was: number; now: number }[] {
  const rose = [];
  for (const [file, rules] of Object.entries(counts)) {
    for (const [rule, now] of Object.entries(rules)) {
      const was = baseline[file]?.[rule] ?? 0;
      if (now > was) rose.push({ file, rule, was, now });
    }
  }
  return rose.sort((a, b) => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule));
}

/**
 * The next baseline: each ceiling lowered to today's count. A rise is kept at the old ceiling unless allowIncrease,
 * and a zero-tolerance rule never rises. Rules of a family that could not run (`skipped` prefixes) keep their entries.
 */
export function update(baseline: Counts, counts: Counts, allowIncrease: boolean, skipped: string[] = []): Counts {
  const next: Counts = {};
  const keep = (rule: string) => skipped.some((s) => rule.startsWith(`${s}.`));
  const files = new Set([...Object.keys(baseline), ...Object.keys(counts)]);
  for (const file of [...files].sort()) {
    const rules = new Set([...Object.keys(baseline[file] ?? {}), ...Object.keys(counts[file] ?? {})]);
    for (const rule of [...rules].sort()) {
      const was = baseline[file]?.[rule] ?? 0, now = counts[file]?.[rule] ?? 0;
      const n = keep(rule) ? was : now <= was || (allowIncrease && !ZERO_TOLERANCE.has(rule)) ? now : was;
      if (n > 0) (next[file] ??= {})[rule] = n;
    }
  }
  return next;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  // shortcut: the two tools run their own CLI on import unless VITEST is set; make them import-safe and drop this.
  process.env.VITEST ??= 'code_quality';
  const findings: Finding[] = [];
  const skipped: string[] = [];
  const families: [string, (files: string[]) => Finding[] | Promise<Finding[]>][] = [
    ['encoding', encoding], ['names', names], ['layering', layering], ['dead', dead], ['design', design],
  ];
  let files: string[] = [];
  try { files = trackedFiles(); } catch (e) { console.error(`[quality] git ls-files failed: ${e}`); return 2; }
  for (const [name, run] of families) {
    try { findings.push(...(await run(files))); } catch (e) { skipped.push(name); console.error(`[quality] ${name} could not run: ${e}`); }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  const counts = tally(findings);

  if (argv.includes('--report')) for (const f of findings) console.log(`${f.file}:${f.line} ${f.rule} ${f.note}`);

  const recorded = existsSync(BASELINE);
  let baseline: Counts = recorded ? JSON.parse(readFileSync(BASELINE, 'utf-8')).counts : {};
  if (argv.includes('--update')) {
    // no baseline yet: record everything as found, zero-tolerance hits included
    const next = recorded ? update(baseline, counts, argv.includes('--allow-increase'), skipped) : counts;
    const about = 'Ceilings per (file, rule) for scripts/code_quality.ts. Lower them with --update; never raise them by hand.';
    writeFileSync(BASELINE, JSON.stringify({ about, zeroTolerance: [...ZERO_TOLERANCE], counts: next }, null, 1) + '\n');
    console.log(`[quality] baseline ${recorded ? 'updated' : 'recorded'}: ${BASELINE}`);
    baseline = next;
  }

  const rose = compare(baseline, counts);
  for (const r of rose) console.log(`ROSE ${r.file} ${r.rule} ${r.was} -> ${r.now}${ZERO_TOLERANCE.has(r.rule) ? ' (zero tolerance)' : ''}`);
  const total = (rule: string) => findings.filter((f) => f.rule === rule).length;
  console.log(`[quality] ${[...new Set(findings.map((f) => f.rule))].sort().map((r) => `${r}=${total(r)}`).join(' ') || 'no findings'}`);
  if (skipped.length) { console.log(`[quality] skipped: ${skipped.join(', ')}`); return 2; }
  if (!recorded && !argv.includes('--update')) { console.log('[quality] no baseline: record one with --update'); return 2; }
  if (rose.length) return 1;
  console.log('[quality] nothing rose');
  return 0;
}

if (isEntry) process.exit(await main());
