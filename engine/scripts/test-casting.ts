import { handle } from '../mcp/server.ts';

function callMCP(name: string, args: Record<string, unknown> = {}): any {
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
  return JSON.parse(res.content[0]?.text ?? '{}');
}

export function testCastingSystem() {
  console.log('Testing director casting and naming system...');
  const start = callMCP('new_game', { background: 'industry_family', ambition: 'voice', size: 'small', seed: 101 });
  const gameId = start.game_id;
  const playerId = start.status.id;
  const playerName = start.status.name;

  // Let's force pitch or advance until we direct
  let pitched = false;
  for (let turn = 0; turn < 20; turn++) {
    const state = callMCP('look', { game_id: gameId });
    if (state.inbox?.length > 0) {
      callMCP('answer', { game_id: gameId, item_id: state.inbox[0].id, option_id: state.inbox[0].defaultOption });
    }
    const actions = state.actions ?? [];
    const pitch = actions.find((a: any) => a.id.startsWith('pitch:') && !a.blocked);
    if (pitch) {
      const res = callMCP('perform', { game_id: gameId, action_id: pitch.id });
      if (res.news?.some((n: any) => n.text?.includes('directing'))) {
        pitched = true;
        console.log(`Pitched successfully on turn ${turn}!`);
        break;
      }
    }
    callMCP('advance', { game_id: gameId, steps: 1 });
  }

  const projs = callMCP('my_projects', { game_id: gameId }).projects;
  console.log('My Projects:', JSON.stringify(projs, null, 2));

  if (projs.length > 0) {
    const film = projs[0].film;
    console.log(`Attempting to cast player (${playerName}, id ${playerId}) in film ${film} as lead (billing 0)...`);
    try {
      const castRes = callMCP('cast', { game_id: gameId, film, billing: 0, person: playerId });
      console.log('Cast result news:', castRes.news);
    } catch (e: any) {
      console.error('Cast failed:', e.message);
    }
  }

  callMCP('close_game', { game_id: gameId });
}

testCastingSystem();
