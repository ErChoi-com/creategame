import fs from 'node:fs';
import path from 'node:path';
import { handle } from '../mcp/server.ts';

const saveFlagIdx = process.argv.indexOf('--save');
const SAVE_PATH = saveFlagIdx !== -1 && process.argv[saveFlagIdx + 1]
  ? path.resolve(process.argv[saveFlagIdx + 1])
  : path.resolve(process.env.CALLBACK_SAVE_PATH ?? 'c:/Users/warfr/callbackgame/save_valen_cross.json');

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
  const cleanArgv = [];
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === '--save') {
      i++; // skip next arg
    } else {
      cleanArgv.push(process.argv[i]);
    }
  }
  const toolName = cleanArgv[0];
  let toolArgs: Record<string, unknown> = {};

  if (cleanArgv.length === 2 && cleanArgv[1].startsWith('{')) {
    toolArgs = JSON.parse(cleanArgv[1]);
  } else if (cleanArgv.length > 1) {
    const rest = cleanArgv.slice(1);
    switch (toolName) {
      case 'answer':
        toolArgs = { item_id: rest[0], option_id: rest[1] };
        break;
      case 'perform':
        toolArgs = { action_id: rest[0] };
        break;
      case 'advance':
        toolArgs = { steps: rest[0] ? Number(rest[0]) : 1 };
        break;
      case 'debug_inspect':
        toolArgs = { target: rest[0], id: rest[1] !== undefined ? Number(rest[1]) : undefined };
        break;
      case 'person':
        toolArgs = { person_id: Number(rest[0]) };
        break;
      case 'history':
        toolArgs = { view: rest[0] };
        break;
      case 'set_stance':
        toolArgs = { stance: rest[0] };
        break;
      case 'set_spending':
        toolArgs = { thousands: Number(rest[0]) };
        break;
      case 'set_shoot_style':
        toolArgs = { film: Number(rest[0]), style: rest[1] };
        break;
      case 'cast':
        toolArgs = { film: Number(rest[0]), billing: Number(rest[1]), person: Number(rest[2]), salary: rest[3] ? Number(rest[3]) : undefined };
        break;
      default:
        // Try parsing as JSON or key:value
        try {
          toolArgs = JSON.parse(rest.join(' '));
        } catch {
          console.error(`Unknown argument format for tool ${toolName}`);
        }
    }
  }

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
  if (['answer', 'perform', 'advance', 'set_stance', 'set_spending', 'debug_patch', 'cast', 'set_shoot_style'].includes(toolName)) {
    call('save_game', { game_id: gameId, path: SAVE_PATH });
  }

  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
