/**
 * Codebase tools for the MCP server: find files by name, outline a file, find a symbol, read a line range, search
 * text, look up a design-doc section, and see what imports what. They exist so an assistant can answer "where is X"
 * with one small reply instead of grepping and reading whole files (project rule: tools before grepping).
 *
 * Every reply is bounded: a result cap, a line-length cap, and a `truncated` flag when something was cut.
 * Paths are always relative to the repository root, and nothing outside it can be read.
 *
 * The file index is `git ls-files` (tracked plus untracked, minus ignored), so node_modules and build output are
 * never searched. It rebuilds on its own when older than INDEX_TTL_MS, or on demand with file_index(refresh).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve, relative, sep, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepoMapTool } from './repo_map.ts';

export interface DevTool { name: string; description: string; inputSchema: Record<string, unknown>; run: (a: Record<string, any>) => unknown }

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const INDEX_TTL_MS = 30_000;
const MAX_FILE_BYTES = 1_000_000;
const MAX_LINE_CHARS = 120;
const BUDGET_CHARS = 2_500; // what one list-like reply may spend on its lines; the rest is cut and flagged
const READ_BUDGET_CHARS = 3_500; // read_lines: a few dozen lines of code
const HARD_CAP_CHARS = 6_000; // a reply over this is refused outright: a bug or a hostile argument, never useful
const MAX_QUERY_CHARS = 200;
const SEARCH_DEADLINE_MS = 4_000;
const TEXT_EXT = new Set(['ts', 'tsx', 'js', 'mjs', 'cjs', 'jsx', 'py', 'md', 'json', 'csv', 'mermaid', 'txt', 'yml', 'yaml', 'toml', 'html', 'css', 'diff', 'sh']);

const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra });
const int = (description: string) => ({ type: 'integer', description });
const clip = (s: string, n = MAX_LINE_CHARS) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const posixPath = (p: string) => p.split(sep).join('/');
const extOf = (p: string) => { const m = /\.([A-Za-z0-9]+)$/.exec(p); return m ? m[1]!.toLowerCase() : ''; };
/** Keeps whole lines until the character budget runs out. `cut` is true when anything was dropped. */
function fit(lines: string[], budget = BUDGET_CHARS): { lines: string[]; cut: boolean } {
  const out: string[] = [];
  let used = 0;
  for (const l of lines) {
    used += l.length + 3;
    if (used > budget && out.length > 0) return { lines: out, cut: true };
    out.push(l);
  }
  return { lines: out, cut: false };
}
/** A query: trimmed, never empty, never absurdly long, whatever type the caller sent. */
function queryOf(v: unknown, what = 'query'): string {
  const q = (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '').trim();
  if (!q) throw new Error(`${what} is empty`);
  if (q.length > MAX_QUERY_CHARS) throw new Error(`${what} is too long (${q.length} characters; the limit is ${MAX_QUERY_CHARS})`);
  return q;
}
/** Planning notes and design docs: prose, not code. */
const isDocPath = (p: string) => p.startsWith('.planning/') || p.startsWith('callback/docs/');
const limitOf =(v: unknown, dflt: number, max: number) => Math.max(1, Math.min(max, Number.isInteger(v) ? (v as number) : dflt));

// ---- file index ----------------------------------------------------------------------------------------------

interface Indexed { path: string; name: string; ext: string; lowerPath: string; lowerName: string; words: string[] }
let index: Indexed[] = [];
let indexedAt = 0;

function words(s: string): string[] {
  return s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

function listFiles(): string[] {
  try {
    const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
    return out.split('\0').filter(Boolean).map(posixPath);
  } catch {
    return [];
  }
}

function fileIndex(refresh = false): Indexed[] {
  if (!refresh && index.length > 0 && Date.now() - indexedAt < INDEX_TTL_MS) return index;
  index = listFiles()
    .filter((p) => existsSync(resolve(ROOT, p)))
    .map((p) => {
      const name = p.slice(p.lastIndexOf('/') + 1);
      return { path: p, name, ext: extOf(name), lowerPath: p.toLowerCase(), lowerName: name.toLowerCase(), words: words(p) };
    });
  indexedAt = Date.now();
  symbolCache.clear();
  return index;
}

/** A path inside the repo, or an error. Accepts forward or back slashes. */
function safePath(p: unknown): string {
  const raw = (typeof p === 'string' ? p : '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!raw.trim()) throw new Error('path is empty');
  if (raw.includes('\0') || raw.length > 400) throw new Error('not a usable path');
  const abs = resolve(ROOT, raw);
  const rel = relative(ROOT, abs);
  // `relative` returns an absolute path when the target is on another drive, so check for that as well as "..".
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw new Error(`path is outside the repository: ${raw.slice(0, 80)}`);
  return posixPath(rel);
}

function readText(rel: string): string | null {
  const abs = resolve(ROOT, rel);
  try {
    const st = statSync(abs);
    if (!st.isFile() || st.size > MAX_FILE_BYTES) return null;
    if (!TEXT_EXT.has(extOf(rel)) && extOf(rel) !== '') return null;
    return readFileSync(abs, 'utf-8').replaceAll(String.fromCharCode(13), ''); // Windows line endings would leave a stray CR on every line
  } catch {
    return null;
  }
}

/** Score a file against a query: higher is better, 0 means no match. */
function score(f: Indexed, q: string, qWords: string[]): number {
  if (f.lowerName === q) return 1000;
  if (f.lowerName.replace(/\.[^.]+$/, '') === q) return 900;
  let s = 0;
  if (f.lowerName.startsWith(q)) s = Math.max(s, 700);
  if (f.lowerName.includes(q)) s = Math.max(s, 600);
  if (f.lowerPath.includes(q)) s = Math.max(s, 400);
  if (qWords.length > 0 && qWords.every((w) => f.words.some((fw) => fw === w))) s = Math.max(s, 500);
  else if (qWords.length > 0 && qWords.every((w) => f.words.some((fw) => fw.startsWith(w)))) s = Math.max(s, 350);
  if (s === 0) { // a subsequence match on the file name: "kybnd" finds "keybindings"
    let i = 0;
    for (const ch of f.lowerName) if (ch === q[i]) i++;
    if (q.length >= 3 && i === q.length) s = 100;
  }
  return s === 0 ? 0 : s - Math.min(99, f.path.length / 4); // shorter paths win ties
}

// ---- symbols -------------------------------------------------------------------------------------------------

interface Sym { name: string; kind: string; line: number }
const symbolCache = new Map<string, { mtime: number; syms: Sym[] }>();

function symbolsOf(rel: string): Sym[] {
  const abs = resolve(ROOT, rel);
  let mtime = 0;
  try { mtime = statSync(abs).mtimeMs; } catch { return []; }
  const hit = symbolCache.get(rel);
  if (hit && hit.mtime === mtime) return hit.syms;
  const text = readText(rel);
  const syms: Sym[] = [];
  if (text !== null) {
    const ext = extOf(rel);
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      let m: RegExpExecArray | null;
      if (['ts', 'tsx', 'js', 'mjs', 'cjs', 'jsx'].includes(ext)) {
        if ((m = /^( {0,2})(?:export\s+)?(?:default\s+)?(?:async\s+)?(function\*?|class|interface|type|enum|const|let)\s+([A-Za-z_$][\w$]*)/.exec(line))) {
          const kind = m[2] === 'function*' ? 'function' : m[2]!;
          if ((kind === 'const' || kind === 'let') && m[1]!.length > 0) continue; // a local, not a declaration
          syms.push({ name: m[3]!, kind, line: i + 1 });
        } else if ((m = /^\s*(describe|it|test)\(\s*(['"`])(.+?)\2/.exec(line))) {
          syms.push({ name: m[3]!, kind: m[1]!, line: i + 1 });
        }
      } else if (ext === 'py') {
        if ((m = /^class\s+(\w+)/.exec(line))) syms.push({ name: m[1]!, kind: 'class', line: i + 1 });
        else if ((m = /^( {0,4})(?:async\s+)?def\s+(\w+)/.exec(line))) syms.push({ name: m[2]!, kind: m[1]!.length ? 'method' : 'function', line: i + 1 });
        else if ((m = /^([A-Z][A-Z0-9_]{2,})\s*(?::[^=]+)?=/.exec(line))) syms.push({ name: m[1]!, kind: 'const', line: i + 1 });
      } else if (ext === 'md') {
        if ((m = /^(#{1,6})\s+(.*\S)/.exec(line))) syms.push({ name: m[2]!, kind: 'h' + m[1]!.length, line: i + 1 });
      }
    }
  }
  symbolCache.set(rel, { mtime, syms });
  return syms;
}

const CODE_EXT = new Set(['ts', 'tsx', 'js', 'mjs', 'py']);

// ---- imports -------------------------------------------------------------------------------------------------

/** What a file imports, as repo paths where they resolve, else the raw module name. */
const importCache = new Map<string, { mtime: number; builtAt: number; list: string[] }>();
let pathSet: { builtAt: number; files: Set<string> } = { builtAt: -1, files: new Set() };

function importsOf(rel: string): string[] {
  let mtime = 0;
  try { mtime = statSync(resolve(ROOT, rel)).mtimeMs; } catch { return []; }
  fileIndex();
  const hit = importCache.get(rel);
  if (hit && hit.mtime === mtime && hit.builtAt === indexedAt) return hit.list; // a rebuilt index may resolve paths differently
  const list = scanImports(rel);
  importCache.set(rel, { mtime, builtAt: indexedAt, list });
  return list;
}

function scanImports(rel: string): string[] {
  const text = readText(rel);
  if (text === null) return [];
  const found = new Set<string>();
  const ext = extOf(rel);
  if (pathSet.builtAt !== indexedAt) pathSet = { builtAt: indexedAt, files: new Set(index.map((f) => f.path)) };
  const files = pathSet.files;
  if (ext === 'py') {
    for (const m of text.matchAll(/^\s*(?:from\s+([\w.]+)\s+import\s+([\w, ()*]+)|import\s+([\w.]+))/gm)) {
      const mod = m[1] ?? m[3]!;
      const base = mod.replace(/\./g, '/');
      const candidates = [`${base}.py`, `${base}/__init__.py`];
      // `from pkg import name` may name a submodule file.
      if (m[2]) for (const n of m[2].replace(/[()]/g, '').split(',').map((s) => s.trim().split(/\s+as\s+/)[0]!).filter(Boolean)) candidates.push(`${base}/${n}.py`);
      const hits = candidates.filter((c) => files.has(c));
      if (hits.length) hits.forEach((h) => found.add(h)); else found.add(mod);
    }
  } else if (CODE_EXT.has(ext)) {
    for (const m of text.matchAll(/(?:import|export)\s[^'"`;]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const spec = m[1] ?? m[2] ?? m[3]!;
      if (spec.startsWith('.')) {
        const joined = posix.normalize(posix.join(posix.dirname(rel), spec));
        const hit = [joined, `${joined}.ts`, `${joined}.tsx`, `${joined}.js`, `${joined}/index.ts`].find((c) => files.has(c));
        found.add(hit ?? joined);
      } else found.add(spec);
    }
  }
  return [...found].sort();
}

// ---- tools ---------------------------------------------------------------------------------------------------

function refToRegexSrc(ref: string): string {
  return ref.replace(/^\s*§\s*/, '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const RAW_TOOLS: DevTool[] = [
  {
    name: 'find_files',
    description: 'Search the repository by file NAME, using an index of every tracked and untracked file (ignored files such as node_modules are never indexed). Matches an exact name, a name prefix or part, camelCase or snake_case words ("shoot style"), path parts ("engine director"), and loose letter sequences ("kybnd"). Best match first.',
    inputSchema: { type: 'object', properties: { query: str('Part of a file name or path.'), ext: str('Only this extension, e.g. "ts" or "py".'), dir: str('Only files under this directory, e.g. "engine/src".'), limit: int('Max results (default 10, max 50).') }, required: ['query'] },
    run: (a) => {
      const q = queryOf(a.query).toLowerCase().replace(/\\/g, '/');
      const qWords = words(q);
      const dir = a.dir ? safePath(a.dir) + '/' : '';
      const ext = a.ext ? String(a.ext).replace(/^\./, '').toLowerCase() : '';
      const limit = limitOf(a.limit, 10, 50);
      const hits = fileIndex()
        .filter((f) => (!ext || f.ext === ext) && (!dir || f.path.startsWith(dir)))
        .map((f) => ({ f, s: score(f, q, qWords) }))
        .filter((x) => x.s > 0)
        .sort((x, y) => y.s - x.s || x.f.path.localeCompare(y.f.path));
      return { total: hits.length, files: hits.slice(0, limit).map((x) => x.f.path), ...(hits.length > limit ? { truncated: true } : {}) };
    },
  },
  {
    name: 'file_index',
    description: 'How big the file index is and what is in it: file counts by top-level folder and by extension. Pass refresh to rebuild it after files were added or removed outside this server.',
    inputSchema: { type: 'object', properties: { refresh: { type: 'boolean', description: 'Rebuild the index now.' } } },
    run: (a) => {
      const idx = fileIndex(a.refresh === true);
      const tally = (key: (f: Indexed) => string) => {
        const m: Record<string, number> = {};
        for (const f of idx) { const k = key(f); m[k] = (m[k] ?? 0) + 1; }
        return Object.fromEntries(Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, 15));
      };
      return { root: ROOT, files: idx.length, byFolder: tally((f) => (f.path.includes('/') ? f.path.slice(0, f.path.indexOf('/')) : '.')), byExt: tally((f) => f.ext || '(none)'), indexedSecondsAgo: Math.round((Date.now() - indexedAt) / 1000) };
    },
  },
  {
    name: 'list_dir',
    description: 'List one directory of the indexed repository: sub-folders (with file counts) and files. Use find_files when you know part of a name; use this to see how a folder is laid out.',
    inputSchema: { type: 'object', properties: { path: str('Directory, relative to the repo root. Default: the root.'), limit: int('Max entries (default 40, max 100).') } },
    run: (a) => {
      const dir = a.path ? safePath(a.path).replace(/\/$/, '') : '';
      const prefix = dir ? dir + '/' : '';
      const dirs = new Map<string, number>();
      const files: string[] = [];
      for (const f of fileIndex()) {
        if (!f.path.startsWith(prefix)) continue;
        const rest = f.path.slice(prefix.length);
        const slash = rest.indexOf('/');
        if (slash === -1) files.push(rest); else { const d = rest.slice(0, slash); dirs.set(d, (dirs.get(d) ?? 0) + 1); }
      }
      if (dirs.size === 0 && files.length === 0) throw new Error(`no indexed files under "${dir || '.'}"`);
      const limit = limitOf(a.limit, 40, 100);
      const entries = [...[...dirs.entries()].sort().map(([d, n]) => `${d}/ (${n})`), ...files.sort()];
      return { path: dir || '.', entries: entries.slice(0, limit), ...(entries.length > limit ? { truncated: true, total: entries.length } : {}) };
    },
  },
  {
    name: 'outline',
    description: 'The shape of one file without reading it: functions, classes, types, constants, test names (TypeScript and Python) or headings (Markdown), each with its line number. Follow with read_lines for the part you need.',
    inputSchema: { type: 'object', properties: { path: str('File path.'), kind: str('Only this kind, e.g. "function", "class", "describe", "h2".'), limit: int('Max symbols (default 40, max 150).') }, required: ['path'] },
    run: (a) => {
      const rel = safePath(a.path);
      if (readText(rel) === null) throw new Error(`cannot read ${rel} (missing, binary or over 1 MB)`);
      const limit = limitOf(a.limit, 40, 150);
      const syms = symbolsOf(rel).filter((s) => !a.kind || s.kind === a.kind);
      const shown = fit(syms.slice(0, limit).map((s) => `${s.line} ${s.kind} ${clip(s.name, 100)}`));
      return { path: rel, lines: readText(rel)!.split('\n').length, symbols: shown.lines, ...(syms.length > shown.lines.length ? { truncated: true, total: syms.length } : {}) };
    },
  },
  {
    name: 'find_symbol',
    description: 'Find where a function, class, type, constant, test or heading is DEFINED, across every TypeScript, Python and Markdown file. Matches the name exactly first, then as a prefix, then as a part.',
    inputSchema: { type: 'object', properties: { name: str('Symbol name or part of one.'), kind: str('Only this kind: function, class, interface, type, enum, const, method, describe, it, h1..h6.'), dir: str('Only files under this directory.'), limit: int('Max results (default 10, max 50).') }, required: ['name'] },
    run: (a) => {
      const q = queryOf(a.name, 'name').toLowerCase();
      const dir = a.dir ? safePath(a.dir) + '/' : '';
      const found: { s: number; text: string }[] = [];
      for (const f of fileIndex()) {
        if (!(CODE_EXT.has(f.ext) || f.ext === 'md') || (dir && !f.path.startsWith(dir))) continue;
        for (const sym of symbolsOf(f.path)) {
          if (a.kind && sym.kind !== a.kind) continue;
          const n = sym.name.toLowerCase();
          const s = n === q ? 3 : n.startsWith(q) ? 2 : n.includes(q) ? 1 : 0;
          if (s > 0) found.push({ s, text: `${f.path}:${sym.line} ${sym.kind} ${clip(sym.name, 90)}` });
        }
      }
      found.sort((x, y) => y.s - x.s || x.text.localeCompare(y.text));
      const limit = limitOf(a.limit, 10, 50);
      const shown = fit(found.slice(0, limit).map((x) => x.text));
      return { total: found.length, matches: shown.lines, ...(found.length > shown.lines.length ? { truncated: true } : {}) };
    },
  },
  {
    name: 'read_lines',
    description: 'Read a range of lines from one file, numbered. Capped at about 100 lines per call; ask for the next range to continue. Use outline or search_text first to know which lines.',
    inputSchema: { type: 'object', properties: { path: str('File path.'), from: int('First line (1-based). Default 1.'), to: int('Last line. Default from+39. At most 100 lines are returned.') }, required: ['path'] },
    run: (a) => {
      const rel = safePath(a.path);
      const text = readText(rel);
      if (text === null) throw new Error(`cannot read ${rel} (missing, binary or over 1 MB)`);
      const lines = text.split('\n');
      const from = Math.max(1, Number.isInteger(a.from) ? a.from : 1);
      if (from > lines.length) throw new Error(`${rel} has only ${lines.length} lines`);
      const want = Math.max(from, Math.min(lines.length, from + 99, Number.isInteger(a.to) ? a.to : from + 39));
      const width = String(want).length;
      const shown = fit(lines.slice(from - 1, want).map((l, i) => `${String(from + i).padStart(width)} ${clip(l, 160)}`), READ_BUDGET_CHARS); // code lines run longer than list entries, so reading gets a larger budget
      const to = from + shown.lines.length - 1; // the budget can stop short of `want`; `to` says where the next call should start
      return { path: rel, from, to, of: lines.length, text: shown.lines.join('\n'), ...(shown.cut ? { truncated: true } : {}) };
    },
  },
  {
    name: 'search_text',
    description: 'Search file CONTENTS for a word, phrase or regular expression. Replies with file:line and the matching line only, capped, with the total count. For a name or a definition use find_files or find_symbol instead; they are cheaper.',
    inputSchema: { type: 'object', properties: { pattern: str('Text to find. Case-insensitive unless caseSensitive.'), regex: { type: 'boolean', description: 'Treat the pattern as a regular expression.' }, caseSensitive: { type: 'boolean' }, ext: str('Only this extension.'), dir: str('Only files under this directory.'), docs: { type: 'boolean', description: 'Also search planning notes and design docs (.planning/, callback/docs/). Default false: code only.' }, limit: int('Max matching lines (default 12, max 60).') }, required: ['pattern'] },
    run: (a) => {
      const pat = queryOf(a.pattern, 'pattern');
      if (a.regex === true && /\([^)]*[+*][^)]*\)\s*[+*{]/.test(pat)) {
        // A group with a repeat inside, repeated again, can take forever on a near-miss line ("(a+)+$"). Refuse it
        // up front: one stuck search would freeze the whole server.
        throw new Error('this regex has a repeat inside a repeat, which can hang; simplify it or search for plain text');
      }
      const flags = a.caseSensitive === true ? '' : 'i';
      const re = new RegExp(a.regex === true ? pat : pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
      const deadline = Date.now() + SEARCH_DEADLINE_MS;
      let timedOut = false;
      const dir = a.dir ? safePath(a.dir) + '/' : '';
      const ext = a.ext ? String(a.ext).replace(/^\./, '').toLowerCase() : '';
      const limit = limitOf(a.limit, 12, 60);
      // Planning notes and design docs are prose that repeats every concept; they bury the code. They are searched only
      // when asked for (docs:true) or when `dir` points into them, and otherwise just counted so nothing is hidden.
      const includeDocs = a.docs === true || (dir !== '' && isDocPath(dir));
      const out: { path: string; line: number; text: string }[] = [];
      let total = 0;
      let inDocs = 0;
      const perFile = new Map<string, number>();
      for (const f of fileIndex()) {
        if ((ext && f.ext !== ext) || (dir && !f.path.startsWith(dir)) || (!TEXT_EXT.has(f.ext) && f.ext !== '')) continue;
        if (/(^|\/)package-lock\.json$/.test(f.path)) continue;
        if (Date.now() > deadline) { timedOut = true; break; }
        const text = readText(f.path);
        if (text === null) continue;
        const skip = !includeDocs && isDocPath(f.path);
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
          // A minified or generated line can be megabytes long; only its first 2,000 characters are searched.
          const line = lines[i]!.length > 2000 ? lines[i]!.slice(0, 2000) : lines[i]!;
          if (!re.test(line)) continue;
          if (skip) { inDocs++; continue; }
          total++;
          perFile.set(f.path, (perFile.get(f.path) ?? 0) + 1);
          if (out.length < limit) out.push({ path: f.path, line: i + 1, text: clip(line.trim(), 100) });
        }
      }
      // Budget the reply, then group what is left under each file so a path is written once, not once per match.
      const kept = fit(out.map((m) => `${m.path} ${m.line} ${m.text}`)).lines.length;
      const matches: Record<string, string[]> = {};
      for (const m of out.slice(0, kept)) (matches[m.path] ??= []).push(`${m.line} ${m.text}`);
      const files = [...perFile.entries()].sort((x, y) => y[1] - x[1]);
      return {
        total, files: perFile.size, matches,
        ...(total > kept ? { truncated: true, topFiles: files.slice(0, 5).map(([p, n]) => `${p} (${n})`) } : {}),
        ...(inDocs > 0 ? { inDocs, note: 'more matches in planning notes and design docs; docs:true to include them' } : {}),
        ...(total === 0 && inDocs === 0 && /[./\\]\w{1,5}$/.test(pat) ? { hint: 'this searches file CONTENTS; for a file name use find_files' } : {}),
        ...(timedOut ? { timedOut: true, note: `stopped after ${SEARCH_DEADLINE_MS / 1000}s; narrow with ext or dir` } : {}),
      };
    },
  },
  {
    name: 'find_section',
    description: 'Look up a design-doc section by its number, e.g. "14.3" or "§6.6". Returns the heading in the design docs and the code that cites that section (module docstrings and comments cite "§x.y"), so you can go from rule to code and back.',
    inputSchema: { type: 'object', properties: { ref: str('Section number such as "14.3" or "§14.3".'), docs: { type: 'boolean', description: 'Also list the .md files that cite it. Default false: code only.' }, limit: int('Max citing lines (default 8, max 30).') }, required: ['ref'] },
    run: (a) => {
      const src = refToRegexSrc(queryOf(a.ref, 'ref'));
      if (!/^\d/.test(src)) throw new Error('ref should look like "14.3" or "§14.3"');
      const heading = new RegExp(`^#{1,6}\\s*(?:§\\s*)?${src}(?![\\d])`);
      const cite = new RegExp(`§\\s*${src}(?![\\d])`);
      const limit = limitOf(a.limit, 8, 30);
      const docs: string[] = [];
      const cites: string[] = [];
      let totalCites = 0;
      let docCites = 0; // citations in .md files: counted, and listed only with docs:true (they are mostly cross-references)
      for (const f of fileIndex()) {
        if ((f.ext !== 'md' && !CODE_EXT.has(f.ext)) || /(^|\/)(devtools|mcp_dev\.test)\.ts$/.test(f.path)) continue; // this tool's own examples are not citations
        const text = readText(f.path);
        if (text === null) continue;
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i]!;
          if (f.ext === 'md' && heading.test(line)) docs.push(`${f.path}:${i + 1} ${clip(line.replace(/^#+\s*/, ''), 80)}`);
          else if (cite.test(line)) {
            if (f.ext === 'md' && a.docs !== true) { docCites++; continue; }
            totalCites++;
            if (cites.length < limit) cites.push(`${f.path}:${i + 1} ${clip(line.trim(), 90)}`);
          }
        }
      }
      const shown = fit(cites);
      return {
        ref: src.replace(/\\/g, ''), docs: fit(docs, 600).lines, citedBy: shown.lines,
        ...(totalCites > shown.lines.length ? { truncated: true, totalCites } : {}),
        ...(docCites > 0 ? { inDocs: docCites, note: 'docs also cite it; docs:true to list them' } : {}),
      };
    },
  },
  {
    name: 'imports',
    description: 'What one file imports, and which files import it. Use it to check the one-way dependency rule (core imports nothing; simulation composes public functions only) or to see what a change could affect.',
    inputSchema: { type: 'object', properties: { path: str('File path.'), limit: int('Max importers listed (default 15, max 50).') }, required: ['path'] },
    run: (a) => {
      const rel = safePath(a.path);
      if (!fileIndex().some((f) => f.path === rel)) throw new Error(`${rel} is not in the file index`);
      const limit = limitOf(a.limit, 15, 50);
      const importers: string[] = [];
      for (const f of fileIndex()) {
        if (f.path === rel || !CODE_EXT.has(f.ext)) continue;
        if (importsOf(f.path).includes(rel)) importers.push(f.path);
      }
      // Repo files are listed; library and standard-library names (math, dataclasses, node:fs) are only counted, since
      // they never help with "what does this touch".
      const all = importsOf(rel);
      const repo = all.filter((i) => index.some((f) => f.path === i));
      const shown = fit(importers.slice(0, limit), 1200);
      return {
        path: rel, imports: repo, ...(all.length > repo.length ? { external: all.length - repo.length } : {}),
        importedBy: shown.lines, ...(importers.length > shown.lines.length ? { truncated: true, totalImporters: importers.length } : {}),
      };
    },
  },
  {
    name: 'tests_for',
    description: 'Find the test files that cover a source file: tests named after it, and tests that import it. Gives the next command to run them.',
    inputSchema: { type: 'object', properties: { path: str('Source file path.') }, required: ['path'] },
    run: (a) => {
      const rel = safePath(a.path);
      if (!fileIndex().some((f) => f.path === rel)) throw new Error(`${rel} is not in the file index (typo? try find_files)`);
      const stem =rel.slice(rel.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
      const isTest = (p: string) => /(^|\/)(test|tests)\//.test(p) || /\.test\.[jt]sx?$/.test(p) || /(^|\/)test_[^/]*\.py$/.test(p);
      const byName: string[] = [];
      const byImport: string[] = [];
      for (const f of fileIndex()) {
        if (!isTest(f.path) || !CODE_EXT.has(f.ext)) continue;
        if (f.lowerName.includes(stem.toLowerCase())) byName.push(f.path);
        else if (importsOf(f.path).includes(rel)) byImport.push(f.path);
      }
      const all = [...byName, ...byImport];
      const first = all[0];
      const run = first === undefined ? null : first.endsWith('.py') ? `python -m unittest ${first.replace(/\.py$/, '').replace(/\//g, '.')}` : `cd engine && npx vitest run ${first.replace(/^engine\//, '')}`;
      return { path: rel, namedAfterIt: byName.slice(0, 15), importIt: byImport.slice(0, 15), ...(run ? { run } : {}) };
    },
  },
  {
    name: 'git_log',
    description: 'Recent commits, optionally for one file, plus the working-tree status. One line per commit.',
    inputSchema: { type: 'object', properties: { path: str('Only commits touching this file.'), limit: int('Commits (default 10, max 40).') } },
    run: (a) => {
      const limit = limitOf(a.limit, 10, 40);
      const git = (args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf-8', maxBuffer: 8 * 1024 * 1024 }).trimEnd();
      const rel = a.path ? safePath(a.path) : null;
      const log = git(['log', `-n${limit}`, '--format=%h %ad %s', '--date=short', ...(rel ? ['--', rel] : [])]).split('\n').filter(Boolean).map((l) => clip(l, 120));
      const status = git(['status', '--short']).split('\n').filter(Boolean);
      return { log, ...(rel ? {} : { branch: git(['branch', '--show-current']), changed: status.length, status: status.slice(0, 25), ...(status.length > 25 ? { truncated: true } : {}) }) };
    },
  },
];

/**
 * The same tools with a safety net: a reply over HARD_CAP_CHARS is replaced by an error that says how to narrow it.
 * Every tool already budgets its own output, so this only fires on a bug or an argument nobody planned for.
 */
const REPO_MAP = makeRepoMapTool({ files: () => fileIndex(), fit });

export const DEV_TOOLS: DevTool[] = [...RAW_TOOLS, REPO_MAP].map((t) => ({
  ...t,
  run: (a) => {
    const result = t.run(a);
    const size = JSON.stringify(result).length;
    if (size > HARD_CAP_CHARS) throw new Error(`${t.name} reply would be ${size} characters (limit ${HARD_CAP_CHARS}); narrow the query with ext, dir, a longer name or a smaller limit`);
    return result;
  },
}));
