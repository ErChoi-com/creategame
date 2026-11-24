/**
 * The shared MCP server builder. Each folder under engine/mcp/ (play/, dev/, ...) is a clean environment: its own
 * config.json (name, tool groups), its own instructions.md, its own tools and its own state. This file is the only thing
 * they share, and it knows nothing about any of them (a test checks that no folder imports another).
 *
 * Lazy loading: a config names GROUPS of tools. A group whose `default` is false is hidden from tools/list, so its
 * schemas cost nothing, until the model calls enable_tools {group}. The server then sends notifications/tools/list_changed
 * and the client re-lists. A call to a hidden tool fails with a message saying which group to enable.
 *
 * Transport: MCP's stdio transport, newline-delimited JSON-RPC 2.0, no dependencies. stdout carries protocol messages
 * only; diagnostics go to stderr.
 */
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Tool { name: string; description: string; inputSchema: Record<string, unknown>; run: (a: Record<string, any>) => unknown }
export interface GroupConfig { about: string; default: boolean; tools: string[] }
export interface ServerConfig { name: string; version: string; groups: Record<string, GroupConfig>; instructions: string }
/** How a tool's result becomes text: the value, and the JSON indent (undefined = one line). */
export interface Reply { value: unknown; indent?: number }

const PROTOCOL = '2024-11-05';
const META_TOOL = 'enable_tools';

/** Reads and checks <dir>/config.json and <dir>/instructions.md. Throws a plain message on anything malformed. */
export function loadConfig(dir: string): ServerConfig {
  const where = join(dir, 'config.json');
  const raw = JSON.parse(readFileSync(where, 'utf-8')) as Record<string, any>;
  const fail = (why: string): never => { throw new Error(`${where}: ${why}`); };
  if (typeof raw.name !== 'string' || !raw.name) fail('"name" must be a non-empty string');
  if (typeof raw.version !== 'string') fail('"version" must be a string');
  if (!raw.groups || typeof raw.groups !== 'object' || Object.keys(raw.groups).length === 0) fail('"groups" must name at least one group');
  for (const [g, c] of Object.entries<any>(raw.groups)) {
    if (typeof c?.about !== 'string' || !c.about) fail(`group "${g}" needs an "about" line`);
    if (typeof c.default !== 'boolean') fail(`group "${g}" needs "default": true or false`);
    if (!Array.isArray(c.tools) || c.tools.length === 0 || c.tools.some((t: unknown) => typeof t !== 'string')) fail(`group "${g}" needs a non-empty "tools" list of names`);
  }
  const instructions = readFileSync(join(dir, 'instructions.md'), 'utf-8').trim();
  if (!instructions) fail('instructions.md is empty');
  return { name: raw.name, version: raw.version, groups: raw.groups, instructions };
}

export interface ServerOptions {
  config: ServerConfig;
  tools: Tool[];
  /** Turns a tool's raw result into the reply text. Default: one line of JSON. */
  reply?: (tool: Tool, args: Record<string, any>, raw: unknown) => Reply;
}

export function createServer(opts: ServerOptions) {
  const { config, tools } = opts;
  const byName = new Map(tools.map((t) => [t.name, t]));
  if (byName.size !== tools.length) throw new Error(`${config.name}: two tools share a name`);
  const groupOf = new Map<string, string>();
  for (const [g, c] of Object.entries(config.groups)) {
    for (const name of c.tools) {
      if (!byName.has(name)) throw new Error(`${config.name}: group "${g}" names "${name}", which is not a tool`);
      if (groupOf.has(name)) throw new Error(`${config.name}: "${name}" is in both "${groupOf.get(name)}" and "${g}"`);
      groupOf.set(name, g);
    }
  }
  for (const t of tools) if (!groupOf.has(t.name)) throw new Error(`${config.name}: tool "${t.name}" is in no group`);
  if (byName.has(META_TOOL)) throw new Error(`${config.name}: "${META_TOOL}" is reserved`);

  // Called directly (tests, scripts), every group is on. lazy() applies the config's defaults for a real session.
  const enabled = new Set(Object.keys(config.groups));
  let notify: (method: string) => void = () => {};

  const metaTool = (): Tool => {
    const off = Object.entries(config.groups).filter(([g]) => !enabled.has(g));
    return {
      name: META_TOOL,
      description: `Turn on a hidden group of tools. Off now: ${off.map(([g, c]) => `${g} (${c.tools.length} tools: ${c.about})`).join('; ')}. Use 'all' for every group.`,
      inputSchema: { type: 'object', properties: { group: { type: 'string', description: 'Group name, or "all".', enum: [...off.map(([g]) => g), 'all'] } }, required: ['group'] },
      run: (a) => {
        const g = String(a.group ?? '');
        const names = g === 'all' ? off.map(([n]) => n) : [g];
        for (const n of names) if (!(n in config.groups)) throw new Error(`no group "${g}"; groups: ${Object.keys(config.groups).join(', ')}`);
        const added = names.filter((n) => !enabled.has(n));
        for (const n of added) enabled.add(n);
        if (added.length) notify('notifications/tools/list_changed');
        return { enabled: added.flatMap((n) => config.groups[n]!.tools), note: added.length ? 'the tool list changed; re-list to see their schemas' : 'already on' };
      },
    };
  };
  const hidden = () => tools.some((t) => !enabled.has(groupOf.get(t.name)!));
  const listed = (): Tool[] => [...tools.filter((t) => enabled.has(groupOf.get(t.name)!)), ...(hidden() ? [metaTool()] : [])];
  const text = (s: string, isError = false) => ({ ...(isError ? { isError: true } : {}), content: [{ type: 'text', text: s }] });

  function handle(msg: any): unknown {
    switch (msg.method) {
      case 'initialize':
        return { protocolVersion: msg.params?.protocolVersion ?? PROTOCOL, capabilities: { tools: { listChanged: true } }, serverInfo: { name: config.name, version: config.version }, instructions: config.instructions };
      case 'ping':
        return {};
      case 'tools/list':
        return { tools: listed().map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
      case 'tools/call': {
        const name = msg.params?.name;
        const args = msg.params?.arguments && typeof msg.params.arguments === 'object' && !Array.isArray(msg.params.arguments) ? msg.params.arguments : {};
        try {
          if (name === META_TOOL && hidden()) return text(JSON.stringify(metaTool().run(args)));
          const tool = byName.get(name);
          if (!tool) return text(`unknown tool ${name}`, true);
          const group = groupOf.get(tool.name)!;
          if (!enabled.has(group)) return text(`${name} is in the "${group}" group, which is off. Call ${META_TOOL} {"group":"${group}"} first.`, true);
          const raw = tool.run(args);
          const r = opts.reply ? opts.reply(tool, args, raw) : { value: raw };
          return text(JSON.stringify(r.value, null, r.indent));
        } catch (e) {
          return text(e instanceof Error ? e.message : String(e), true);
        }
      }
      default:
        throw Object.assign(new Error(`method not found: ${msg.method}`), { code: -32601 });
    }
  }

  return {
    config, tools, handle,
    /** Apply the config's defaults (hidden groups off). CALLBACK_MCP_GROUPS=all, or a comma list, overrides them. */
    lazy(env: string | undefined = process.env.CALLBACK_MCP_GROUPS) {
      enabled.clear();
      const wanted = env === 'all' ? Object.keys(config.groups) : env ? env.split(',').map((s) => s.trim()).filter((s) => s in config.groups) : [];
      for (const [g, c] of Object.entries(config.groups)) if (c.default || wanted.includes(g)) enabled.add(g);
    },
    enableAll() { for (const g of Object.keys(config.groups)) enabled.add(g); },
    /** Names of the tools tools/list shows now (the meta tool included). */
    listedNames: () => listed().map((t) => t.name),
    setNotifier(fn: (method: string) => void) { notify = fn; },
  };
}

export type McpServer = ReturnType<typeof createServer>;

/** True when this file was started directly, e.g. isEntry('engine/mcp/dev/server.ts'). */
export function isEntry(suffix: string): boolean {
  return !!process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith(suffix);
}

/** Serves one server over stdio until stdin closes. Junk lines get an error reply; they never stop the loop. */
export function runStdio(server: McpServer): void {
  const send = (obj: unknown) => process.stdout.write(JSON.stringify(obj) + '\n');
  server.setNotifier((method) => send({ jsonrpc: '2.0', method }));
  createInterface({ input: process.stdin }).on('line', (line) => {
    if (!line.trim()) return;
    let msg: any;
    try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
    if (msg === null || typeof msg !== 'object') return send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } });
    if (msg.id === undefined || msg.id === null) return; // a notification (e.g. notifications/initialized): no reply
    try {
      send({ jsonrpc: '2.0', id: msg.id, result: server.handle(msg) });
    } catch (e: any) {
      send({ jsonrpc: '2.0', id: msg.id, error: { code: e?.code ?? -32603, message: e?.message ?? String(e) } });
    }
  });
  process.stderr?.write(`${server.config.name} MCP server ready\n`);
}
