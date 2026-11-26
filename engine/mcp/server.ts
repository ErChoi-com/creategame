/**
 * The playing MCP server now lives in mcp/play/ (its own config.json, instructions.md and tools). This file stays so
 * the registered command, tests and scripts that point at engine/mcp/server.ts keep working.
 */
import { isEntry } from './core/server.ts';
import { start } from './play/server.ts';

export { TOOLS, handle, server, useGameFolders } from './play/server.ts';

if (isEntry('engine/mcp/server.ts')) start();
