/**
 * The development-process MCP server: tools for working ON the codebase (find a file by name, outline it, find a
 * symbol, read a line range, search text, look up a design-doc section, see imports and tests). It is a clean
 * environment of its own: it never touches a game and imports nothing from the play server.
 *
 * Config: ./config.json (tool groups) and ./instructions.md. Built by ../core/server.ts.
 * Run:      node --experimental-transform-types --no-warnings engine/mcp/dev/server.ts
 * Register: claude mcp add callback-dev -- node --experimental-transform-types --no-warnings <repo>/engine/mcp/dev/server.ts
 */
import { createServer, isEntry, loadConfig, runStdio } from '../core/server.ts';
import { DEV_TOOLS } from './devtools.ts';

export const server = createServer({ config: loadConfig(import.meta.dirname), tools: DEV_TOOLS });

/** One JSON-RPC request in, one result out. Exported so tests can drive it without a child process. */
export const handle = server.handle;

if (isEntry('engine/mcp/dev/server.ts')) { server.lazy(); runStdio(server); }
