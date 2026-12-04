/**
 * The development MCP server (mcp/dev/): codebase tools for an assistant, kept apart from the playing server.
 *
 * Two kinds of promise are tested, against this repository itself:
 *   usable   - a realistic question gets the right file/line near the top, in a small reply;
 *   steady   - no argument, however odd, makes a reply huge, makes the server hang, or lets it read outside the repo.
 * Each test names the failure it guards, so a red test says what went wrong for the person using the tool.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEV_TOOLS } from '../mcp/dev/devtools.ts';
import { handle } from '../mcp/dev/server.ts';
import { TOOLS as GAME_TOOLS } from '../mcp/server.ts';

const HARD_CAP = 6_000;
const SLOW_MS = 3_000;
const cpuMs = (): number => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const ENGINE = resolve(import.meta.dirname, '..');

/** search_text groups matches under each file path; this flattens them to "path:line text" for simple assertions. */
const flat = (matches: Record<string, string[]>): string[] => Object.entries(matches).flatMap(([p, lines]) => lines.map((l) => `${p}:${l}`));

const names = DEV_TOOLS.map((t) => t.name);
const run = (name: string, args: unknown = {}) => DEV_TOOLS.find((t) => t.name === name)!.run(args as Record<string, any>) as any;
const call = (name: string, args: unknown) => handle({ method: 'tools/call', params: { name, arguments: args } }) as any;

describe('usable: the right file comes back for a realistic question', () => {
  // [what someone types, a file that must be in the first three results]
  const asks: [string, string][] = [
    ['cli', 'callback/engine/simulation/cli.py'],
    ['play server', 'engine/mcp/play/server.ts'],
    ['shoot style', 'engine/src/director/shoot_style.ts'],
    ['shoot_style py', 'callback/engine/director/shoot_style.py'],
    ['offers', 'callback/engine/actor/offers.py'],
    ['part 06', 'callback/docs/design/part-06-leverage.md'],
    ['test mcp', 'engine/test/mcp.test.ts'],
    ['devtools', 'engine/mcp/dev/devtools.ts'],
    ['dvtls', 'engine/mcp/dev/devtools.ts'], // loose letters
    ['PLAY SERVER', 'engine/mcp/play/server.ts'], // case does not matter
    ['engine\\mcp\\play\\server', 'engine/mcp/play/server.ts'], // Windows slashes
  ];
  for (const [q, want] of asks) {
    it(`find_files "${q}" puts ${want} in the top 3`, () => {
      expect(run('find_files', { query: q, limit: 3 }).files).toContain(want);
    });
  }

  it('find_symbol names the file and line of a definition', () => {
    expect(run('find_symbol', { name: 'offer_board_screen' }).matches[0]).toMatch(/^callback\/engine\/simulation\/cli\.py:\d+ function offer_board_screen$/);
    expect(run('find_symbol', { name: 'fileIndex', kind: 'function' }).matches.some((m: string) => m.startsWith('engine/mcp/dev/devtools.ts:'))).toBe(true);
  });

  it('outline then read_lines lands on the same line the outline gave', () => {
    const line = Number(/^(\d+) function safePath$/.exec(run('outline', { path: 'engine/mcp/dev/devtools.ts', kind: 'function' }).symbols.find((s: string) => s.endsWith(' safePath')))![1]);
    expect(run('read_lines', { path: 'engine/mcp/dev/devtools.ts', from: line, to: line }).text).toContain('function safePath');
  });

  it('read_lines tells you where to continue', () => {
    const first = run('read_lines', { path: 'engine/mcp/play/server.ts', from: 1, to: 30 });
    expect(first.to).toBe(30);
    const next = run('read_lines', { path: 'engine/mcp/play/server.ts', from: first.to + 1, to: 40 });
    expect(next.text.split('\n')[0]).toMatch(/^\s*31 /);
  });

  it('search_text finds a known line and says how many matches there are in total', () => {
    const r = run('search_text', { pattern: 'offer_board_screen', ext: 'py' });
    expect(Object.keys(r.matches)).toContain('callback/engine/simulation/cli.py');
    expect(r.total).toBeGreaterThanOrEqual(flat(r.matches).length);
  });

  it('find_section links a design section to its heading and to citing code', () => {
    const r = run('find_section', { ref: '§6.6' });
    expect(r.docs.some((d: string) => d.startsWith('callback/docs/design/part-06-'))).toBe(true);
    expect(r.docs.every((d: string) => !d.includes('\r'))).toBe(true); // CRLF files must not leak a stray CR
    expect(r.citedBy.every((c: string) => !/devtools|mcp_dev/.test(c))).toBe(true); // this tool's own examples are not citations
  });

  it('section 6.6 does not match 6.60 or 16.6', () => {
    const r = run('find_section', { ref: '6.6', limit: 60 });
    expect([...r.docs, ...r.citedBy].some((l: string) => /§\s*6\.6\d/.test(l) || /§\s*16\.6/.test(l))).toBe(false);
  });

  it('imports and tests_for agree about which tests cover a file', () => {
    expect(run('imports', { path: 'engine/mcp/dev/server.ts' }).imports).toContain('engine/mcp/dev/devtools.ts');
    const t = run('tests_for', { path: 'engine/mcp/dev/devtools.ts' });
    expect(t.run).toMatch(/vitest run test\/mcp_dev\.test\.ts|vitest run/);
  });

  it('a Python file resolves its imports to repo paths', () => {
    const r = run('imports', { path: 'callback/engine/simulation/cli.py' });
    expect(r.imports.some((i: string) => i.startsWith('callback/engine/simulation/session'))).toBe(true);
  });
});

describe('steady: replies stay small and fast whatever is asked', () => {
  // Worst-case versions of each tool's arguments. A tool may answer or throw an Error; it may not return a huge
  // reply, hang, or throw anything that is not an Error.
  const hostile: [string, Record<string, unknown>][] = [
    ['find_files', { query: 'a', limit: 1e9 }], ['find_files', { query: 'e', limit: -5 }], ['find_files', { query: '.' }],
    ['find_files', { query: 'x'.repeat(5000) }], ['find_files', { query: '' }], ['find_files', { query: '   ' }],
    ['find_files', { query: null }], ['find_files', { query: { a: 1 } }], ['find_files', { query: ['a'] }], ['find_files', {}],
    ['find_files', { query: 'ts', ext: '..' }], ['find_files', { query: 'é日本語🙂' }], ['find_files', { query: '(((' }],
    ['find_symbol', { name: 'e', limit: 1e9 }], ['find_symbol', { name: '_' }], ['find_symbol', { name: 'a', kind: 'zzz' }], ['find_symbol', {}],
    ['outline', { path: 'engine/mcp/play/server.ts', limit: 1e9 }], ['outline', { path: 'engine/package-lock.json' }], ['outline', { path: 'engine' }], ['outline', {}],
    ['read_lines', { path: 'engine/mcp/play/server.ts', from: 1, to: 1e9 }], ['read_lines', { path: 'engine/mcp/play/server.ts', from: -9, to: -1 }],
    ['read_lines', { path: 'engine/mcp/play/server.ts', from: 1e9 }], ['read_lines', { path: 'engine/mcp/play/server.ts', from: 'x', to: {} }],
    ['read_lines', { path: 'engine/package-lock.json', from: 1, to: 1e9 }],
    ['search_text', { pattern: 'e', limit: 1e9 }], ['search_text', { pattern: '.', regex: true, limit: 1e9 }], ['search_text', { pattern: '\\s', regex: true }],
    ['search_text', { pattern: '^', regex: true }], ['search_text', { pattern: '[', regex: true }], ['search_text', { pattern: '(?<x', regex: true }],
    ['search_text', { pattern: 'x'.repeat(5000) }], ['search_text', {}],
    ['find_section', { ref: '1' }], ['find_section', { ref: '1.1', limit: 1e9 }], ['find_section', { ref: '§' }], ['find_section', { ref: 'x' }],
    ['imports', { path: 'engine/mcp/play/server.ts', limit: 1e9 }], ['imports', { path: 'engine/nope.ts' }], ['imports', {}],
    ['tests_for', { path: 'engine/src/core/rng.ts' }], ['tests_for', {}],
    ['list_dir', {}], ['list_dir', { path: '.', limit: 1e9 }], ['list_dir', { path: 'callback', limit: 0 }], ['list_dir', { path: 'engine/mcp/play/server.ts' }],
    ['repo_map', {}], ['repo_map', { area: 'x'.repeat(500) }], ['repo_map', { area: 42 }], ['repo_map', { area: '../../etc' }], ['file_index', {}], ['git_log', {}], ['git_log', { limit: 1e9 }], ['git_log', { path: 'engine/mcp/play/server.ts', limit: 5 }],
  ];
  for (const [name, args] of hostile) {
    it(`${name} ${JSON.stringify(args).slice(0, 60)}`, () => {
      // CPU time, not wall time: the full suite runs ~50 files at once, and their load is not this tool's cost.
      const t0 = cpuMs();
      let size = 0;
      try { size = JSON.stringify(run(name, args)).length; }
      catch (e) { expect(e, 'a tool must throw an Error with a message, never something else').toBeInstanceOf(Error); expect((e as Error).message.length).toBeGreaterThan(5); }
      expect(size).toBeLessThanOrEqual(HARD_CAP);
      expect(cpuMs() - t0).toBeLessThan(SLOW_MS);
    });
  }

  it('a catastrophic regex is refused, not run (it would freeze the server)', () => {
    for (const bad of ['(a+)+$', '(.*)*x', '(\\w+\\s?)+$', '([a-z]*)+b']) {
      const t0 = performance.now();
      expect(() => run('search_text', { pattern: bad, regex: true })).toThrow(/repeat inside a repeat/);
      expect(performance.now() - t0).toBeLessThan(200);
    }
    // ...while ordinary regexes, including a group followed by a repeat with nothing repeating inside it, still work.
    expect(run('search_text', { pattern: '(foo|bar)+', regex: true, limit: 1 }).total).toBeGreaterThan(0);
  });

  it('a list that is cut says so, and what is left still fits the budget', () => {
    const r = run('search_text', { pattern: 'e', limit: 60 });
    expect(r.truncated).toBe(true);
    expect(r.total).toBeGreaterThan(flat(r.matches).length);
    expect(JSON.stringify(r).length).toBeLessThanOrEqual(3_400);
    expect(r.topFiles.length).toBeGreaterThan(0); // and it says where to narrow
  });

  it('the default replies are small enough to be cheap', () => {
    expect(JSON.stringify(run('find_files', { query: 'server' })).length).toBeLessThan(900);
    expect(JSON.stringify(run('search_text', { pattern: 'import' })).length).toBeLessThan(3_300);
    expect(JSON.stringify(run('read_lines', { path: 'engine/mcp/play/server.ts' })).length).toBeLessThan(4_200);
    expect(JSON.stringify(run('outline', { path: 'engine/mcp/play/server.ts' })).length).toBeLessThan(3_300);
    expect(JSON.stringify(run('list_dir', { path: 'callback' })).length).toBeLessThan(2_000);
    expect(JSON.stringify(run('imports', { path: 'engine/mcp/play/server.ts' })).length).toBeLessThan(1_500);
    expect(JSON.stringify(run('find_section', { ref: '6.6' })).length).toBeLessThan(1_800);
  });

  it('repeat calls are fast (the index is built once) and give the same answer', () => {
    run('find_files', { query: 'warm' });
    const t0 = performance.now();
    const first = JSON.stringify(run('find_files', { query: 'session' }));
    for (let i = 0; i < 30; i++) expect(JSON.stringify(run('find_files', { query: 'session' }))).toBe(first);
    expect(performance.now() - t0).toBeLessThan(1_000);
  });

  it('imports of a busy file finish quickly (the per-file import scan is cached)', () => {
    run('imports', { path: 'engine/mcp/play/server.ts' });
    const t0 = performance.now();
    run('imports', { path: 'engine/mcp/play/server.ts' });
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('steady: nothing outside the repository can be read', () => {
  const escapes = [
    '../../../../../etc/passwd', '..\\..\\..\\Windows\\win.ini', 'engine/../../../../x', '/etc/passwd', 'C:\\Windows\\win.ini',
    'Z:/anything.txt', '\\\\server\\share\\x', 'engine/mcp/../../../..', 'file:///etc/passwd', 'engine/\0/x', '..',
  ];
  for (const p of escapes) {
    for (const tool of ['read_lines', 'outline', 'imports', 'tests_for']) {
      it(`${tool} refuses ${JSON.stringify(p)}`, () => {
        expect(() => run(tool, { path: p })).toThrow();
      });
    }
  }
  it('dir filters refuse an escape too', () => {
    expect(() => run('find_files', { query: 'a', dir: '../..' })).toThrow(/outside the repository/);
    expect(() => run('search_text', { pattern: 'a', dir: '../..' })).toThrow(/outside the repository/);
  });
  it('a path that merely contains ".." but stays inside is allowed', () => {
    expect(run('outline', { path: 'engine/mcp/../mcp/play/server.ts' }).path).toBe('engine/mcp/play/server.ts');
  });
  it('an error message never echoes a huge input back', () => {
    try { run('read_lines', { path: '../'.repeat(300) }); } catch (e) { expect((e as Error).message.length).toBeLessThan(200); }
  });
});

describe('steady: files that should not be read', () => {
  const made: string[] = [];
  afterEach(() => { for (const f of made.splice(0)) rmSync(f, { force: true }); run('file_index', { refresh: true }); });
  const make = (name: string, body: string) => { const p = resolve(ENGINE, 'test', name); writeFileSync(p, body); made.push(p); return `engine/test/${name}`; };

  it('a file over 1 MB is refused with a clear message, in every reading tool', () => {
    const rel = make('.probe_big.txt', 'x\n'.repeat(600_000));
    run('file_index', { refresh: true });
    for (const tool of ['read_lines', 'outline']) expect(() => run(tool, { path: rel })).toThrow(/over 1 MB/);
    expect(flat(run('search_text', { pattern: 'x', dir: 'engine/test' }).matches).some((m: string) => m.includes('.probe_big'))).toBe(false);
  });

  it('a binary-looking extension is not read', () => {
    const rel = make('.probe_image.png', 'not really a png');
    expect(() => run('read_lines', { path: rel })).toThrow(/cannot read/);
  });

  it('a minified single line of a million characters does not blow up a search', () => {
    make('.probe_min.js', 'a'.repeat(900_000));
    run('file_index', { refresh: true });
    const t0 = performance.now();
    const r = run('search_text', { pattern: 'a', ext: 'js', dir: 'engine/test' });
    expect(JSON.stringify(r).length).toBeLessThan(HARD_CAP);
    expect(performance.now() - t0).toBeLessThan(SLOW_MS);
  });

  it('a new file is found after refresh, and gone again after it is deleted', () => {
    const rel = make('.probe_fresh_name.ts', 'export function probeFreshSymbol() {}\n');
    expect(run('file_index', { refresh: true }).files).toBeGreaterThan(100);
    expect(run('find_files', { query: 'probe_fresh_name' }).files).toContain(rel);
    expect(run('find_symbol', { name: 'probeFreshSymbol' }).matches[0]).toContain(rel);
    rmSync(resolve(ENGINE, 'test', '.probe_fresh_name.ts'));
    run('file_index', { refresh: true });
    expect(run('find_files', { query: 'probe_fresh_name' }).files).not.toContain(rel);
  });

  it('an edit to a file shows up in its outline without a manual refresh', () => {
    const rel = make('.probe_edit.ts', 'export function before() {}\n');
    run('file_index', { refresh: true });
    expect(run('outline', { path: rel }).symbols.join('\n')).toContain('before');
    writeFileSync(resolve(ENGINE, 'test', '.probe_edit.ts'), 'export function after() {}\n');
    const out = run('outline', { path: rel }).symbols.join('\n');
    expect(out).toContain('after');
    expect(out).not.toContain('before');
  });

  it('ignored folders are never searched', () => {
    expect(existsSync(resolve(ENGINE, 'node_modules'))).toBe(true);
    expect(run('find_files', { query: 'package.json', limit: 100 }).files.some((f: string) => f.includes('node_modules/'))).toBe(false);
    // Only the path part (before the first ":line") counts: a matched line may legitimately mention node_modules.
    expect(Object.keys(run('search_text', { pattern: 'vitest', limit: 60 }).matches).some((p: string) => p.includes('node_modules/'))).toBe(false);
  });
});

describe('the dev server is separate from the playing server', () => {
  it('lists the twelve codebase tools and no game tools', () => {
    const listed = (handle({ method: 'tools/list' }) as any).tools.map((t: any) => t.name).sort();
    expect(listed).toEqual([...names].sort());
    expect(listed).toEqual(['file_index', 'find_files', 'find_section', 'find_symbol', 'git_log', 'imports', 'list_dir', 'outline', 'read_lines', 'repo_map', 'search_text', 'tests_for']);
  });
  it('the playing server has none of them, and the two never share a tool name', () => {
    const game = new Set(GAME_TOOLS.map((t) => t.name));
    for (const n of names) expect(game.has(n), `${n} must live only in mcp/dev`).toBe(false);
  });
  it('every tool has a description and a schema with the properties it reads', () => {
    for (const t of (handle({ method: 'tools/list' }) as any).tools) {
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.inputSchema.type).toBe('object');
      for (const req of t.inputSchema.required ?? []) expect(Object.keys(t.inputSchema.properties)).toContain(req);
    }
  });
  it('an unknown tool, a bad method and odd arguments are answered, not thrown', () => {
    expect(call('no_such_tool', {}).isError).toBe(true);
    expect(() => handle({ method: 'bogus' })).toThrow(/method not found/);
    for (const args of [null, undefined, [], 'text', 7, true]) {
      const r = call('find_files', args);
      expect(r.isError).toBe(true); // "query is empty": a clear error, not a crash
      expect(r.content[0].text).toMatch(/query is empty/);
    }
  });
  it('a failing tool comes back as isError with a readable message', () => {
    const r = call('read_lines', { path: '../../x' });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/outside the repository/);
  });
  it('a successful reply is one line of JSON with no indentation', () => {
    const r = call('find_files', { query: 'server' });
    expect(r.isError).toBeUndefined();
    expect(r.content[0].text).not.toContain('\n');
    expect(() => JSON.parse(r.content[0].text)).not.toThrow();
  });
});

describe('over stdio, the way it really runs', () => {
  it('survives junk lines and a burst of calls, answering each one with its own id', async () => {
    const server = spawn('node', ['--experimental-transform-types', '--no-warnings', 'mcp/dev/server.ts'], { cwd: ENGINE });
    const lines = createInterface({ input: server.stdout });
    const replies = new Map<number | null, any>();
    lines.on('line', (l) => { const m = JSON.parse(l); replies.set(m.id, m); });
    const send = (o: unknown) => server.stdin.write((typeof o === 'string' ? o : JSON.stringify(o)) + '\n');

    send('this is not json');
    send('null');
    send('[1,2]');
    send('');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' }); // a notification: no reply
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    const asks = ['server', 'cli', 'session', 'offers', 'readme'];
    for (let i = 0; i < 60; i++) send({ jsonrpc: '2.0', id: 100 + i, method: 'tools/call', params: { name: 'find_files', arguments: { query: asks[i % asks.length] } } });
    send({ jsonrpc: '2.0', id: 999, method: 'tools/call', params: { name: 'search_text', arguments: { pattern: '(a+)+$', regex: true } } });
    send({ jsonrpc: '2.0', id: 1000, method: 'ping' });

    const deadline = Date.now() + 20_000;
    while (!replies.has(1000) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    server.kill();

    expect(replies.get(1000)?.result).toEqual({}); // still alive and answering after all the junk
    expect(replies.get(1).result.serverInfo.name).toBe('callback-dev');
    expect(replies.get(1).result.instructions).toContain('find_files');
    for (let i = 0; i < 60; i++) expect(replies.get(100 + i).result.content[0].text, `reply ${i}`).toContain('"files"');
    expect(replies.get(999).result.isError).toBe(true); // the dangerous regex, refused
    expect(replies.get(null)).toBeDefined(); // parse errors get an id-less error reply
  }, 30_000);

  it('does not start a game or read a save', () => {
    const r = spawnSync('node', ['--experimental-transform-types', '--no-warnings', 'mcp/dev/server.ts'], {
      cwd: ENGINE, encoding: 'utf-8', timeout: 20_000,
      input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'new_game', arguments: {} } }) + '\n',
    });
    expect(JSON.parse(r.stdout.trim()).result.content[0].text).toMatch(/unknown tool new_game/);
  }, 30_000);
});

describe('smaller replies: what is left out by default, and how to get it back', () => {
  it('search_text leaves planning notes and design docs out, says how many it skipped, and docs:true brings them back', () => {
    const code = run('search_text', { pattern: 'indispensab' });
    expect(Object.keys(code.matches).some((p: string) => p.startsWith('.planning/') || p.startsWith('callback/docs/'))).toBe(false);
    expect(code.inDocs).toBeGreaterThan(0);
    expect(code.note).toContain('docs:true');
    expect(JSON.stringify(code).length).toBeLessThan(3_300); // this exact query used to reply with 5.8 KB
    const withDocs = run('search_text', { pattern: 'indispensab', docs: true, limit: 60 });
    expect(Object.keys(withDocs.matches).some((p: string) => p.startsWith('callback/docs/') || p.startsWith('.planning/'))).toBe(true);
    // pointing dir into the docs is also a request for them
    expect(Object.keys(run('search_text', { pattern: 'indispensab', dir: 'callback/docs' }).matches).length).toBeGreaterThan(0);
  });

  it('search_text groups matches under one path per file instead of repeating it', () => {
    const r = run('search_text', { pattern: 'import', ext: 'ts', limit: 12 });
    for (const [path, lines] of Object.entries(r.matches) as [string, string[]][]) {
      expect(path).toMatch(/\.ts$/);
      for (const l of lines) { expect(l).toMatch(/^\d+ /); expect(l).not.toContain(path); }
    }
  });

  it('an empty search for something that looks like a file name points at find_files', () => {
    const absent = ['zzqq', 'absent'].join('_') + '.json'; // built here so this file never contains the whole string
    expect(run('search_text', { pattern: absent }).hint).toContain('find_files');
    expect(run('search_text', { pattern: 'zzqqxx_not_anywhere' }).hint).toBeUndefined(); // only when it looks like a file name
  });

  it('find_section lists code citations by default and counts the docs that also cite it', () => {
    const r = run('find_section', { ref: '6.4' });
    expect(r.citedBy.every((c: string) => !c.endsWith('.md') && !/\.md:\d+/.test(c))).toBe(true);
    expect(r.docs.length).toBeGreaterThan(0); // the heading itself is always shown
    expect(r.inDocs).toBeGreaterThan(0);
    expect(run('find_section', { ref: '6.4', docs: true, limit: 30 }).citedBy.some((c: string) => /\.md:\d+/.test(c))).toBe(true);
  });

  it('imports lists repo files, and counts library names instead of listing them', () => {
    const r = run('imports', { path: 'callback/engine/actor/offers.py' });
    expect(r.imports.every((i: string) => i.includes('/'))).toBe(true); // no "math" or "dataclasses"
    expect(r.imports.some((i: string) => i.endsWith('core/meters.py'))).toBe(true);
    expect(r.external).toBeGreaterThan(0);
  });

  it('the defaults are small: about ten results, forty lines, and ranges capped near a hundred', () => {
    expect(run('find_files', { query: 'e' }).files.length).toBeLessThanOrEqual(10);
    expect(run('find_symbol', { name: 'e' }).matches.length).toBeLessThanOrEqual(10);
    expect(run('read_lines', { path: 'engine/mcp/play/server.ts' }).text.split('\n').length).toBeLessThanOrEqual(40);
    expect(run('read_lines', { path: 'engine/mcp/play/server.ts', from: 1, to: 9999 }).text.split('\n').length).toBeLessThanOrEqual(100);
  });
});
