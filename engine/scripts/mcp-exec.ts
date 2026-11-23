import fs from 'node:fs';
import path from 'node:path';
import { handle } from '../mcp/server.ts';

const SAVE_PATH = path.resolve('c:/Users/warfr/callbackgame/save_tom_holland.json');

function call(name: string, args: Record<string, unknown> = {}): any {
  const req = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  };
  const res: any = handle(req);
  if (res.isError) {
    throw new Error(`MCP tool ${name} failed: ${res.content?.[0]?.text}`);
  }
  return JSON.parse(res.content?.[0]?.text ?? '{}');
}

async function main() {
  const toolName = process.argv[2];
  const toolArgsRaw = process.argv[3];
  const toolArgs = toolArgsRaw ? JSON.parse(toolArgsRaw) : {};

  // If new_game is called, run it and save
  if (toolName === 'new_game') {
    const result = call('new_game', toolArgs);
    call('save_game', { game_id: result.game_id, path: SAVE_PATH });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  // Otherwise, ensure game is loaded from SAVE_PATH
  if (!fs.existsSync(SAVE_PATH)) {
    throw new Error(`Save file ${SAVE_PATH} does not exist. Call new_game first.`);
  }

  const loaded = call('load_game', { path: SAVE_PATH });
  const gameId = loaded.game_id;

  // Inject game_id if not present
  if (toolArgs.game_id === undefined) {
    toolArgs.game_id = gameId;
  }

  const result = call(toolName, toolArgs);

  // If state-modifying tool, save state back
  if (['answer', 'perform', 'advance', 'set_stance', 'set_spending', 'admin_cheat_player', 'debug_patch'].includes(toolName)) {
    call('save_game', { game_id: gameId, path: SAVE_PATH });
  }

  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
