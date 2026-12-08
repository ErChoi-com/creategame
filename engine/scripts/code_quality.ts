/**
 * scripts/code_quality.ts: a per-file count ratchet (ported from ErChoi-com/DiscordBot scripts/quality). Every rule
 * is listed in RULES and explained in docs/CODING_STANDARDS.md.
 *
 * quality_baseline.json holds a ceiling for every (file, rule) count. A change may lower a count, never raise one;
 * a file the baseline has never seen has a ceiling of zero. Zero-tolerance rules can fall but never rise, even with
 * --allow-increase. On a whole-repo run, code that moved keeps its ceiling: a new path may take up to what the same
 * rule freed elsewhere (printed as MOVED). Checks report; they never edit code.
 *
 *   npm run quality                              check against the baseline
 *   npm run quality -- --report                  list every finding (file:line), not only what rose
 *   npm run quality -- --list-rules              every rule: id, family, zero tolerance or ratchet, what it checks
 *   npm run quality -- --only hygiene,design     run only these families
 *   npm run quality -- src/game scripts/fuzz.ts  only these paths (relative to engine/)
 *   npm run quality -- --update                  lower the baseline to today's counts (never raises one)
 *   npm run quality -- --update --allow-increase also raise non-zero-tolerance ceilings (say why in the commit)
 *
 * A line that is right as written waives a rule with `// quality: allow RULE (reason)` on that same line.
 *
 * Exit: 0 nothing rose, 1 a count rose, 2 a checker could not run (its family is skipped, never reported clean) or
 * the arguments were wrong.
 *
 * Families reuse the existing tools: layering is tools/dependency_graph.ts (the RANK of test/layering.test.ts), dead
 * is tools/audit_orphans.ts.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const isEntry = !process.env.VITEST; // read before main() sets the flag below

const ENGINE = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASELINE = resolve(ENGINE, 'quality_baseline.json');
const SCANNED = ['src', 'mcp', 'scripts', 'test', 'tools'];
const TEXT = /\.(ts|mts|mjs|js|json|md|sql)$/;
const CODE = /\.(ts|mts|mjs)$/;

/** Every rule: its id is `family.name`; `zero` rules may fall but never rise. Explained in docs/CODING_STANDARDS.md. */
export const RULES: Record<string, { zero: boolean; what: string }> = {
  'hygiene.bom': { zero: true, what: 'file starts with a UTF-8 byte-order mark' },
  'hygiene.eol': { zero: true, what: 'one file mixes line endings (the committed copy; the working copy if untracked)' },
  'hygiene.invisible': { zero: true, what: 'zero-width or bidi control character, or U+FEFF past the start' },
  'hygiene.mojibake': { zero: true, what: 'mojibake (UTF-8 read as cp1252/latin-1) or invalid UTF-8' },
  'names.path': { zero: true, what: 'a home-folder path or a scratch sim outside the repo, in code' },
  'layering.up': { zero: true, what: 'src/ import that points up or across the layer ranks' },
  'layering.node': { zero: true, what: 'Node API (node: import or require) in src/' },
  'invariants.random': { zero: true, what: 'Math.random in src/: randomness goes through the passed Rng' },
  'invariants.clock': { zero: true, what: 'Date.now, new Date or performance.now in src/: the wall clock breaks replays' },
  'invariants.console': { zero: true, what: 'console.* in src/: the engine reports through its return values' },
  'dead.orphan': { zero: false, what: 'export nothing uses (tools/audit_orphans.ts)' },
  'design.file-length': { zero: false, what: 'file over 800 lines, once more per further 400' },
  'design.function-length': { zero: false, what: 'function over 80 lines' },
  'design.exports': { zero: false, what: 'each export past the 25th in one file' },
  'design.complexity': { zero: false, what: 'function with cyclomatic complexity over 15' },
  'design.params': { zero: false, what: 'function with more than 8 parameters' },
  'design.module-state': { zero: false, what: 'module-level mutable state in src/: a top-level let, or a top-level container a function mutates' },
};

/** Rules whose count may fall but never rise, even with --allow-increase. */
export const ZERO_TOLERANCE = new Set(Object.keys(RULES).filter((r) => RULES[r]!.zero));

// design thresholds: a file over FILE_LINES counts 1, and again each further FILE_STEP lines
const FILE_LINES = 800, FILE_STEP = 400, FUNCTION_LINES = 80, EXPORTS = 25, COMPLEXITY = 15, PARAMS = 8;

// UTF-8 read as cp1252 or latin-1 (an e-acute shows as A-tilde plus a copyright sign), or the replacement character
const MOJIBAKE = /\u00c3[\u0080-\u00bf\u0152-\u2122]|\u00e2\u20ac|\u00c2[\u0080-\u00bf]|\ufffd/;
// zero-width spaces and joiners, LRM/RLM, bidi embeddings and isolates (Trojan Source), a BOM inside the text
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/;
// a home folder on any OS, or the scratch sims kept outside the repo
const LOCAL_PATH = /\b[a-z]:[\\/]+users[\\/]|\/home\/\w|\/Users\/\w|(?:\.\.\/)+sim-[\w.-]*\.ts/i;
// `quality: allow RULE[, RULE] (reason)`; an empty reason waives nothing
const WAIVER = /quality: allow ([\w.-]+(?:\s*,\s*[\w.-]+)*)\s*\(\s*[^)\s][^)]*\)/;

export interface Finding { file: string; rule: string; line: number; note: string }
export type Counts = Record<string, Record<string, number>>;
export type InScope = (file: string, rule: string) => boolean;

/** What every family reads: the scanned files, each read and parsed at most once. */
interface Ctx { files: string[]; text(file: string): string; source(file: string): ts.SourceFile }

const familyOf = (rule: string) => rule.slice(0, rule.indexOf('.'));
const FAMILIES = [...new Set(Object.keys(RULES).map(familyOf))];

function lineOf(text: string, needle: string): number {
  const i = text.indexOf(needle);
  return i < 0 ? 1 : text.slice(0, i).split('\n').length;
}

function git(args: string[]): string {
  return execFileSync('git', [...args, '--', ...SCANNED], { cwd: ENGINE, encoding: 'utf-8', maxBuffer: 64 << 20 });
}

function trackedFiles(): string[] {
  return git(['ls-files', '-co', '--exclude-standard'])
    .split('\n').map((p) => p.trim()).filter((p) => p && TEXT.test(p) && existsSync(resolve(ENGINE, p)));
}

function context(files: string[]): Ctx {
  const texts = new Map<string, string>(), trees = new Map<string, ts.SourceFile>();
  const text = (file: string) => {
    if (!texts.has(file)) texts.set(file, readFileSync(resolve(ENGINE, file), 'utf-8'));
    return texts.get(file)!;
  };
  const source = (file: string) => {
    if (!trees.has(file)) trees.set(file, ts.createSourceFile(file, text(file), ts.ScriptTarget.Latest, true));
    return trees.get(file)!;
  };
  return { files, text, source };
}

/** The 1-based line whose ending first differs from the file's first ending, or 0 when every ending matches. */
export function mixedEol(text: string): number {
  let first = '', line = 1;
  for (const m of text.matchAll(/\r\n|\r|\n/g)) {
    if (!first) first = m[0];
    else if (m[0] !== first) return line;
    line++;
  }
  return 0;
}

/** BOM, mixed endings, invisible characters and mojibake in one file's text. */
export function hygieneText(file: string, text: string, mixedLine = mixedEol(text)): Finding[] {
  const out: Finding[] = [];
  if (text.startsWith('\ufeff')) out.push({ file, rule: 'hygiene.bom', line: 1, note: 'UTF-8 BOM' });
  if (mixedLine) out.push({ file, rule: 'hygiene.eol', line: mixedLine, note: 'mixed line endings' });
  text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/).forEach((l, i) => {
    // invalid UTF-8 bytes decode to U+FFFD, so the one pattern catches both
    if (MOJIBAKE.test(l)) out.push({ file, rule: 'hygiene.mojibake', line: i + 1, note: 'mojibake or invalid UTF-8' });
    const m = INVISIBLE.exec(l);
    if (m) out.push({ file, rule: 'hygiene.invisible', line: i + 1, note: `U+${m[0].charCodeAt(0).toString(16).toUpperCase()}` });
  });
  return out;
}

function hygiene(ctx: Ctx): Finding[] {
  // the committed copy decides: core.autocrlf rewrites working copies, and git normalizes them back on add
  const index = new Map<string, string>();
  for (const entry of git(['ls-files', '--eol', '-z', '-co', '--exclude-standard']).split('\0')) {
    const tab = entry.indexOf('\t');
    if (tab > 0) index.set(entry.slice(tab + 1), /^i\/(\S*)/.exec(entry)?.[1] ?? '');
  }
  return ctx.files.flatMap((file) => {
    const text = ctx.text(file), eol = index.get(file);
    const mixed = !eol ? mixedEol(text) : eol === 'mixed' ? mixedEol(text) || 1 : 0;
    return hygieneText(file, text, mixed);
  });
}

function names(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  for (const file of ctx.files) {
    if (!CODE.test(file)) continue;
    ctx.text(file).split(/\r?\n/).forEach((l, i) => {
      const m = LOCAL_PATH.exec(l);
      if (m) out.push({ file, rule: 'names.path', line: i + 1, note: m[0] });
    });
  }
  return out;
}

async function layering(ctx: Ctx): Promise<Finding[]> {
  const { buildDependencyGraph } = await import('../tools/dependency_graph.ts');
  const out: Finding[] = [];
  for (const e of buildDependencyGraph().edges) {
    if (e.relationship !== 'layer_up_violation' && e.relationship !== 'same_rank') continue;
    const file = `src/${e.source}.ts`;
    out.push({ file, rule: 'layering.up', line: lineOf(ctx.text(file), `'${e.importSpecifier}'`), note: `imports ${e.target}` });
  }
  // test/layering.test.ts: the simulation uses no Node APIs
  for (const file of ctx.files.filter((f) => f.startsWith('src/') && CODE.test(f))) {
    ctx.text(file).split(/\r?\n/).forEach((l, i) => {
      if (/from 'node:|require\(/.test(l)) out.push({ file, rule: 'layering.node', line: i + 1, note: 'Node API in src/' });
    });
  }
  return out;
}

async function dead(): Promise<Finding[]> {
  const { findOrphans } = await import('../tools/audit_orphans.ts');
  return findOrphans().map((o) => ({ file: o.location, rule: 'dead.orphan', line: o.line, note: o.name }));
}

/** Wall clock, Math.random and console in one parsed src/ file. Nodes, not text, so comments and strings never count. */
export function invariantsSource(sf: ts.SourceFile): Finding[] {
  const out: Finding[] = [];
  const hit = (rule: string, node: ts.Node) =>
    out.push({ file: sf.fileName, rule, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, note: node.getText(sf) });
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
      const owner = node.expression.text, name = `${owner}.${node.name.text}`;
      if (name === 'Math.random') hit('invariants.random', node);
      else if (name === 'Date.now' || name === 'performance.now') hit('invariants.clock', node);
      else if (owner === 'console') hit('invariants.console', node);
    } else if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Date') {
      hit('invariants.clock', node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function invariants(ctx: Ctx): Finding[] {
  return ctx.files.filter((f) => f.startsWith('src/') && CODE.test(f)).flatMap((f) => invariantsSource(ctx.source(f)));
}

const BRANCHES = new Set([
  ts.SyntaxKind.IfStatement, ts.SyntaxKind.ConditionalExpression, ts.SyntaxKind.ForStatement, ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement, ts.SyntaxKind.WhileStatement, ts.SyntaxKind.DoStatement, ts.SyntaxKind.CaseClause,
  ts.SyntaxKind.CatchClause,
]);
const LOGICAL = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken, ts.SyntaxKind.BarBarEqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

/** McCabe complexity of one function: 1, plus each branch, loop, case, catch and short-circuit; nested functions count on their own. */
export function complexity(fn: ts.Node): number {
  let n = 1;
  const walk = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    if (BRANCHES.has(node.kind) || (ts.isBinaryExpression(node) && LOGICAL.has(node.operatorToken.kind))) n++;
    ts.forEachChild(node, walk);
  };
  ts.forEachChild(fn, walk);
  return n;
}

const MUTATORS = new Set(['set', 'add', 'delete', 'clear', 'push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin']);
const CONTAINERS = new Set(['Map', 'Set', 'WeakMap', 'WeakSet', 'Array']);

function mutableInit(e: ts.Expression): boolean {
  while (ts.isParenthesizedExpression(e) || ts.isSatisfiesExpression(e) || ts.isAsExpression(e)) {
    if (ts.isAsExpression(e) && ts.isConstTypeReference(e.type)) return false;
    e = e.expression;
  }
  return ts.isArrayLiteralExpression(e) || ts.isObjectLiteralExpression(e)
    || (ts.isNewExpression(e) && ts.isIdentifier(e.expression) && CONTAINERS.has(e.expression.text));
}

/** The identifier an access chain starts from: `a` for `a.b[c].d`. */
function rootOf(e: ts.Expression): string | undefined {
  while (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isNonNullExpression(e) || ts.isParenthesizedExpression(e)) e = e.expression;
  return ts.isIdentifier(e) ? e.text : undefined;
}

/** The container a node writes to, if it is a mutating call, an assignment, ++/-- or delete on a member. */
function mutated(node: ts.Node): string | undefined {
  const member = (e: ts.Expression) => (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) ? rootOf(e) : undefined);
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && MUTATORS.has(node.expression.name.text)) return rootOf(node.expression.expression);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) return member(node.left);
  if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)) return member(node.operand);
  if (ts.isDeleteExpression(node)) return member(node.expression);
  return undefined;
}

/**
 * Hidden shared state: each top-level `let`/`var`, and each top-level const container (array, object, Map, Set) that a
 * function body mutates. shortcut: matches by name, so a local that shadows the container counts too; resolve
 * symbols with a type checker if that ever misfires.
 */
export function moduleState(sf: ts.SourceFile): Finding[] {
  const out: Finding[] = [], watched = new Map<string, number>();
  const lineAt = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  for (const s of sf.statements) {
    if (!ts.isVariableStatement(s)) continue;
    const isConst = (s.declarationList.flags & ts.NodeFlags.Const) !== 0;
    for (const d of s.declarationList.declarations) {
      if (!ts.isIdentifier(d.name)) continue;
      if (!isConst) out.push({ file: sf.fileName, rule: 'design.module-state', line: lineAt(d), note: `let ${d.name.text}` });
      else if (d.initializer && mutableInit(d.initializer)) watched.set(d.name.text, lineAt(d));
    }
  }
  const hits = new Set<string>();
  const visit = (node: ts.Node, inFunction: boolean): void => {
    const name = inFunction ? mutated(node) : undefined;
    if (name && watched.has(name)) hits.add(name);
    ts.forEachChild(node, (c) => visit(c, inFunction || ts.isFunctionLike(node)));
  };
  if (watched.size) visit(sf, false);
  for (const name of hits) out.push({ file: sf.fileName, rule: 'design.module-state', line: watched.get(name)!, note: `${name} mutated by a function` });
  return out;
}

/** The function-level and file-level design findings of one parsed file. */
export function designSource(sf: ts.SourceFile): Finding[] {
  const file = sf.fileName, out: Finding[] = [];
  const lineAt = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const lines = sf.text.split(/\r?\n/).length;
  for (let n = FILE_LINES; lines > n; n += FILE_STEP) out.push({ file, rule: 'design.file-length', line: n + 1, note: `${lines} lines` });
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && 'body' in node && node.body) {
      const start = lineAt(node.getStart(sf)), len = lineAt(node.end) - start + 1, cc = complexity(node);
      if (len > FUNCTION_LINES) out.push({ file, rule: 'design.function-length', line: start, note: `${len} lines` });
      if (cc > COMPLEXITY) out.push({ file, rule: 'design.complexity', line: start, note: `complexity ${cc}` });
      if (node.parameters.length > PARAMS) out.push({ file, rule: 'design.params', line: start, note: `${node.parameters.length} parameters` });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  let exported = 0;
  const exportAt = (s: ts.Statement) => { if (++exported > EXPORTS) out.push({ file, rule: 'design.exports', line: lineAt(s.getStart(sf)), note: `export #${exported}` }); };
  for (const s of sf.statements) {
    const mods = ts.canHaveModifiers(s) ? ts.getModifiers(s) : undefined;
    if (mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      for (let i = ts.isVariableStatement(s) ? s.declarationList.declarations.length : 1; i > 0; i--) exportAt(s);
    } else if (ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)) {
      for (const _ of s.exportClause.elements) exportAt(s);
    }
  }
  if (file.startsWith('src/')) out.push(...moduleState(sf));
  return out;
}

function design(ctx: Ctx): Finding[] {
  return ctx.files.filter((f) => CODE.test(f) && !f.startsWith('test/')).flatMap((f) => designSource(ctx.source(f)));
}

/** True when `line` carries a waiver naming `rule` with a reason. */
export function waives(line: string, rule: string): boolean {
  const m = WAIVER.exec(line);
  return !!m && m[1]!.split(/\s*,\s*/).includes(rule);
}

export function tally(findings: Finding[]): Counts {
  const c: Counts = {};
  for (const f of findings) (c[f.file] ??= {})[f.rule] = (c[f.file]![f.rule] ?? 0) + 1;
  return c;
}

const everywhere: InScope = () => true;

/** Every (file, rule) whose count is above its ceiling. A file or rule the baseline lacks has a ceiling of zero. */
export function compare(baseline: Counts, counts: Counts, inScope: InScope = everywhere): { file: string; rule: string; was: number; now: number }[] {
  const rose = [];
  for (const [file, rules] of Object.entries(counts)) {
    for (const [rule, now] of Object.entries(rules)) {
      const was = baseline[file]?.[rule] ?? 0;
      if (now > was && inScope(file, rule)) rose.push({ file, rule, was, now });
    }
  }
  return rose.sort((a, b) => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule));
}

/**
 * The baseline with ceilings carried to paths it has never seen, for code that moved rather than grew. A new path
 * may take up to what the same rule freed elsewhere (baseline minus today, over the files that dropped), so a rule's
 * total still cannot rise. Only for a whole-repo run of every family, which sees both ends of the move; never for a
 * zero-tolerance rule, which has no ceiling to move.
 */
export function carried(baseline: Counts, counts: Counts): { effective: Counts; moves: { file: string; rule: string; n: number; from: string[] }[] } {
  const freed = new Map<string, number>(), donors = new Map<string, string[]>();
  for (const [file, rules] of Object.entries(baseline)) {
    for (const [rule, was] of Object.entries(rules)) {
      const drop = was - (counts[file]?.[rule] ?? 0);
      if (drop <= 0) continue;
      freed.set(rule, (freed.get(rule) ?? 0) + drop);
      donors.set(rule, [...(donors.get(rule) ?? []), file]);
    }
  }
  const effective: Counts = Object.fromEntries(Object.entries(baseline).map(([f, r]) => [f, { ...r }]));
  const moves = [];
  for (const file of Object.keys(counts).filter((f) => !(f in baseline)).sort()) {
    for (const [rule, now] of Object.entries(counts[file]!).sort()) {
      const n = Math.min(now, freed.get(rule) ?? 0);
      if (n <= 0 || ZERO_TOLERANCE.has(rule)) continue;
      freed.set(rule, freed.get(rule)! - n);
      (effective[file] ??= {})[rule] = n;
      moves.push({ file, rule, n, from: donors.get(rule)! });
    }
  }
  return { effective, moves };
}

/**
 * The next baseline: each ceiling lowered to today's count. A rise is kept at the old ceiling unless allowIncrease,
 * and a zero-tolerance rule never rises. Rules of a family that could not run (`skipped` prefixes) and entries
 * outside `inScope` keep their entries.
 */
export function update(baseline: Counts, counts: Counts, allowIncrease: boolean, skipped: string[] = [], inScope: InScope = everywhere): Counts {
  const next: Counts = {};
  const keep = (file: string, rule: string) => skipped.includes(familyOf(rule)) || !inScope(file, rule);
  const files = new Set([...Object.keys(baseline), ...Object.keys(counts)]);
  for (const file of [...files].sort()) {
    const rules = new Set([...Object.keys(baseline[file] ?? {}), ...Object.keys(counts[file] ?? {})]);
    for (const rule of [...rules].sort()) {
      const was = baseline[file]?.[rule] ?? 0, now = counts[file]?.[rule] ?? 0;
      const n = keep(file, rule) ? was : now <= was || (allowIncrease && !ZERO_TOLERANCE.has(rule)) ? now : was;
      if (n > 0) (next[file] ??= {})[rule] = n;
    }
  }
  return next;
}

export interface Args { report: boolean; update: boolean; allowIncrease: boolean; listRules: boolean; only: string[]; paths: string[] }

/** The command line. Paths are made relative to engine/; an unknown flag or family throws. */
export function parseArgs(argv: string[]): Args {
  const args: Args = { report: false, update: false, allowIncrease: false, listRules: false, only: [], paths: [] };
  const flags: Record<string, keyof Args> = { '--report': 'report', '--update': 'update', '--allow-increase': 'allowIncrease', '--list-rules': 'listRules' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a in flags) (args[flags[a]!] as boolean) = true;
    else if (a === '--only' || a.startsWith('--only=')) args.only.push(...(a === '--only' ? argv[++i] ?? '' : a.slice(7)).split(',').filter(Boolean));
    else if (a.startsWith('-')) throw new Error(`unknown flag ${a}`);
    else args.paths.push(relative(ENGINE, resolve(a)).replaceAll('\\', '/'));
  }
  const unknown = args.only.filter((f) => !FAMILIES.includes(f));
  if (unknown.length) throw new Error(`unknown family ${unknown.join(', ')} (families: ${FAMILIES.join(', ')})`);
  return args;
}

/** Which (file, rule) pairs this run judges: the families asked for that ran, under the paths asked for. */
export function scopeOf(args: Pick<Args, 'only' | 'paths'>, skipped: string[] = []): InScope {
  const under = (file: string) => args.paths.some((p) => !p || file === p || file.startsWith(`${p}/`));
  return (file, rule) => (!args.only.length || args.only.includes(familyOf(rule))) && !skipped.includes(familyOf(rule)) && (!args.paths.length || under(file));
}

type Family = (ctx: Ctx) => Finding[] | Promise<Finding[]>;
const RUNNERS: Record<string, Family> = { hygiene, names, layering, dead, design, invariants };

/** Run the families asked for; drop waived findings and those outside the paths. */
async function collect(args: Args): Promise<{ findings: Finding[]; skipped: string[] }> {
  const ctx = context(trackedFiles());
  const inPaths = scopeOf({ only: [], paths: args.paths });
  const narrowed = { ...ctx, files: ctx.files.filter((f) => inPaths(f, '')) };
  const findings: Finding[] = [], skipped: string[] = [];
  for (const name of FAMILIES.filter((f) => !args.only.length || args.only.includes(f))) {
    try { findings.push(...(await RUNNERS[name]!(narrowed))); } catch (e) { skipped.push(name); console.error(`[quality] ${name} could not run: ${e}`); }
  }
  const line = (f: Finding) => { try { return ctx.text(f.file).split('\n')[f.line - 1] ?? ''; } catch { return ''; } };
  const kept = findings.filter((f) => inPaths(f.file, f.rule) && !waives(line(f), f.rule));
  kept.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { findings: kept, skipped };
}

function writeBaseline(counts: Counts): void {
  const about = 'Ceilings per (file, rule) for scripts/code_quality.ts. Lower them with --update; never raise them by hand.';
  writeFileSync(BASELINE, JSON.stringify({ about, zeroTolerance: [...ZERO_TOLERANCE], counts }, null, 1) + '\n');
}

/** The baseline to judge against: carried for moved code on a whole run, then updated if asked. Null: refuse the run. */
function baselineFor(args: Args, counts: Counts, skipped: string[]): Counts | null {
  const whole = !args.only.length && !args.paths.length, recorded = existsSync(BASELINE);
  if (!recorded && (!whole || !args.update)) { console.log('[quality] no baseline: record one with --update on a whole run (no paths, no --only)'); return null; }
  // no baseline yet: record everything as found, zero-tolerance hits included
  let baseline: Counts = recorded ? JSON.parse(readFileSync(BASELINE, 'utf-8')).counts : counts;
  if (whole && !skipped.length) {
    const c = carried(baseline, counts);
    for (const m of c.moves) console.log(`MOVED ${m.n} ${m.rule} to ${m.file} (from ${m.from.join(', ')})`);
    baseline = c.effective;
  }
  if (args.update) {
    if (recorded) baseline = update(baseline, counts, args.allowIncrease, skipped, scopeOf(args, skipped));
    writeBaseline(baseline);
    console.log(`[quality] baseline ${recorded ? 'updated' : 'recorded'}: ${BASELINE}`);
  }
  return baseline;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  // shortcut: the two tools run their own CLI on import unless VITEST is set; make them import-safe and drop this.
  process.env.VITEST ??= 'code_quality';
  let args: Args;
  try { args = parseArgs(argv); } catch (e) { console.error(`[quality] ${(e as Error).message}`); return 2; }
  if (args.listRules) {
    for (const [id, r] of Object.entries(RULES)) console.log(`${id.padEnd(24)} ${r.zero ? 'zero    ' : 'ratchet '} ${r.what}`);
    return 0;
  }
  let run: Awaited<ReturnType<typeof collect>>;
  try { run = await collect(args); } catch (e) { console.error(`[quality] git ls-files failed: ${e}`); return 2; }
  const { findings, skipped } = run, counts = tally(findings);
  if (args.report) for (const f of findings) console.log(`${f.file}:${f.line} ${f.rule} ${f.note}`);
  const baseline = baselineFor(args, counts, skipped);
  if (!baseline) return 2;

  const rose = compare(baseline, counts, scopeOf(args, skipped));
  for (const r of rose) console.log(`ROSE ${r.file} ${r.rule} ${r.was} -> ${r.now}${ZERO_TOLERANCE.has(r.rule) ? ' (zero tolerance)' : ''}`);
  const total = (rule: string) => findings.filter((f) => f.rule === rule).length;
  console.log(`[quality] ${[...new Set(findings.map((f) => f.rule))].sort().map((r) => `${r}=${total(r)}`).join(' ') || 'no findings'}`);
  if (skipped.length) { console.log(`[quality] skipped: ${skipped.join(', ')}`); return 2; }
  if (rose.length) return 1;
  console.log('[quality] nothing rose');
  return 0;
}

if (isEntry) process.exit(await main());
