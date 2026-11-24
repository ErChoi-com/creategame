/**
 * Call any MCP tool from the shell, for either server, with every tool group on. Same tools and same reply text as the
 * server sends; nothing needs to be registered with a client.
 *
 *   npm run mcp -- dev list                         the tools (name, first sentence, required arguments)
 *   npm run mcp -- dev list --full                  ...with their full descriptions and argument schemas
 *   npm run mcp -- dev find_files '{"query":"cli"}'
 *   npm run mcp -- play options
 *
 * Games live in memory, so a play call starts from nothing: use it for options/list and for one-shot checks, or write a
 * script (see mcp-player.ts) that makes several calls in one process.
 * Exit code is 1 when the tool reports an error.
 */
import type { McpServer } from '../mcp/core/server.ts';

const SERVERS: Record<string, () => Promise<{ server: McpServer }>> = {
  play: () => import('../mcp/play/server.ts'),
  dev: () => import('../mcp/dev/server.ts'),
};

const [, , which, tool, rawArgs, flag] = process.argv;

async function main(): Promise<number> {
  const load = which ? SERVERS[which] : undefined;
  if (!load) {
    console.error(`usage: npm run mcp -- <${Object.keys(SERVERS).join('|')}> <list | tool_name> ['{"json":"arguments"}']`);
    return 2;
  }
  const { server } = await load();
  server.enableAll(); // a script wants every tool, whatever the config hides from an assistant
  if (!tool || tool === 'list') {
    const full = rawArgs === '--full' || flag === '--full';
    for (const t of (server.handle({ method: 'tools/list' }) as any).tools) {
      const required = (t.inputSchema.required ?? []).join(', ');
      console.log(full ? `${t.name}: ${t.description}\n  ${JSON.stringify(t.inputSchema)}` : `${t.name}${required ? ` (${required})` : ''} - ${String(t.description).split(/(?<=\.)\s+(?=[A-Z])/)[0]}`);
    }
    return 0;
  }
  let args: unknown = {};
  if (rawArgs !== undefined) {
    try { args = JSON.parse(rawArgs); } catch { console.error(`arguments must be one JSON object, e.g. '{"query":"x"}'. Got: ${rawArgs}`); return 2; }
  }
  const r = server.handle({ method: 'tools/call', params: { name: tool, arguments: args } }) as any;
  console.log(r.content[0].text);
  return r.isError ? 1 : 0;
}

process.exitCode = await main();
