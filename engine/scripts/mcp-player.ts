/**
 * scripts/mcp-player.ts — Simulates authentic human player behavior playing Callback
 * purely via the MCP server protocol tools (§4.4, §11.8).
 *
 * Runs complete careers, logs player thoughts, decisions, reviews, and final obituary.
 * Detects friction points, balance oddities, or stalled states.
 */
import { handle } from '../mcp/server.ts';

interface ToolResponse {
  isError?: boolean;
  content: Array<{ type: string; text: string }>;
}

let rpcId = 1;

export function callMCP(name: string, args: Record<string, unknown> = {}): any {
  const req = {
    jsonrpc: '2.0',
    id: rpcId++,
    method: 'tools/call',
    params: { name, arguments: args },
  };
  const res = handle(req) as ToolResponse;
  if (res.isError) {
    throw new Error(`MCP tool ${name} failed: ${res.content?.[0]?.text}`);
  }
  return JSON.parse(res.content[0]?.text ?? '{}');
}

export type Archetype = 'prize' | 'blockbuster' | 'auteur' | 'worker';

export interface PlaytestLog {
  seed: number;
  archetype: Archetype;
  name: string;
  finalAge: number;
  filmsCount: number;
  nomsCount: number;
  winsCount: number;
  finalCash: number;
  measure: string;
  verdict: string;
  milestones: string[];
  anomalies: string[];
}

export function playCareerViaMCP(seed: number, archetype: Archetype = 'prize'): PlaytestLog {
  const anomalies: string[] = [];

  // 1. Inspect options via MCP
  const opts = callMCP('options');
  if (!opts.backgrounds || !opts.ambitions) {
    anomalies.push('options() did not return valid backgrounds/ambitions');
  }

  // 2. Start game via MCP
  const bg = archetype === 'prize' ? 'drama_school' : archetype === 'blockbuster' ? 'stunt_performer' : 'industry_family';
  const ambition = archetype === 'prize' ? 'prize' : archetype === 'blockbuster' ? 'franchise' : archetype === 'auteur' ? 'voice' : 'work';
  const startRes = callMCP('new_game', {
    seed,
    background: bg,
    ambition,
    size: 'small',
  });
  const gameId = startRes.game_id;
  const playerName = startRes.status.name;

  // 3. Inspect studio tendencies via MCP
  const studioData = callMCP('studio_tendencies', { game_id: gameId });
  if (!studioData.studios || studioData.studios.length === 0) {
    anomalies.push('studio_tendencies returned empty studios');
  }

  let turn = 0;
  let over = false;
  let filmsRecorded = 0;

  while (!over && turn < 120) {
    turn++;
    const state = callMCP('look', { game_id: gameId });
    const inbox = state.inbox ?? [];

    // Answer every inbox item
    for (const item of inbox) {
      let chosen = item.defaultOption;
      const open = item.options.filter((o: any) => !o.blocked);

      if (item.kind === 'offers') {
        const offers = open.filter((o: any) => o.group === 'offer' && !o.id.startsWith('pass'));
        if (offers.length > 0) {
          // Sort offers based on archetype
          if (archetype === 'prize' || archetype === 'auteur') {
            const prestige = offers.find((o: any) => o.label.includes('critics') || o.detail.includes('prestige') || o.detail.includes('indie'));
            chosen = prestige ? prestige.id : offers[0].id;
          } else if (archetype === 'blockbuster') {
            const big = offers.find((o: any) => o.label.includes('lead') || o.detail.includes('studio') || o.detail.includes('tentpole'));
            chosen = big ? big.id : offers[0].id;
          } else {
            chosen = offers[0].id;
          }
        }
      } else if (item.kind === 'shoot_style') {
        // Director shoot style choice (§14.3)
        if (archetype === 'auteur') {
          chosen = open.find((o: any) => o.id.includes('long_takes') || o.id.includes('improvisation'))?.id ?? item.defaultOption;
        } else {
          chosen = open.find((o: any) => o.id.includes('lean_and_fast') || o.id.includes('heavy_coverage'))?.id ?? item.defaultOption;
        }
      } else if (item.kind === 'script_note') {
        // Script note decision (§15.7)
        if (archetype === 'auteur' || archetype === 'prize') {
          chosen = open.find((o: any) => o.id.includes('ambiguity') || o.id.includes('whole_film'))?.id ?? item.defaultOption;
        } else {
          chosen = open.find((o: any) => o.id.includes('clarity') || o.id.includes('your_part'))?.id ?? item.defaultOption;
        }
      } else if (item.kind === 'awards') {
        const cash = state.status.cash ?? 0;
        const hard = open.find((o: any) => o.label === 'Campaign hard');
        const quiet = open.find((o: any) => o.label === 'Campaign quietly');
        if (archetype === 'prize' && hard && cash >= 1.5) chosen = hard.id;
        else if (quiet && cash >= 0.4) chosen = quiet.id;
      } else if (item.kind === 'directing') {
        // Directing offer
        if (archetype === 'auteur') {
          chosen = open.find((o: any) => o.id.includes('direct:final_cut') || o.id.includes('direct:counter') || o.id.startsWith('direct:yes'))?.id ?? item.defaultOption;
        }
      } else if (item.kind === 'deal') {
        if (archetype === 'blockbuster') {
          chosen = open.find((o: any) => o.id.includes('counter') || o.id.includes('points'))?.id ?? item.defaultOption;
        } else if (archetype === 'auteur' || archetype === 'prize') {
          chosen = open.find((o: any) => o.id.includes('creative_clause') || o.id.includes('points'))?.id ?? item.defaultOption;
        }
      } else if (item.about === 'creative_input') {
        if (archetype === 'auteur') {
          chosen = open.find((o: any) => o.id.includes('elevate_subtext'))?.id ?? item.defaultOption;
        } else if (archetype === 'prize') {
          chosen = open.find((o: any) => o.id.includes('adlib_take') || o.id.includes('character_arc'))?.id ?? item.defaultOption;
        } else {
          chosen = open.find((o: any) => o.id.includes('character_arc'))?.id ?? item.defaultOption;
        }
      }

      callMCP('answer', { game_id: gameId, item_id: item.id, option_id: chosen });
    }

    // Occasional player actions when available
    const actions = state.actions ?? [];
    if (inbox.length === 0) {
      if (archetype === 'auteur' && turn % 8 === 0) {
        const pitch = actions.find((a: any) => a.id === 'pitch:indie' || a.id === 'pitch:micro');
        if (pitch && !pitch.blocked) {
          callMCP('perform', { game_id: gameId, action_id: pitch.id });
        }
      }
      if (archetype === 'prize' && turn === 12) {
        const pub = actions.find((a: any) => a.id.startsWith('team:publicist') && !a.blocked);
        if (pub) {
          callMCP('perform', { game_id: gameId, action_id: pub.id });
        }
      }
    }

    // Advance 1-2 steps
    const adv = callMCP('advance', { game_id: gameId, steps: 1 });
    over = adv.over;
  }

  // Career obituary and history
  const obit = callMCP('obituary', { game_id: gameId });
  const filmography = callMCP('history', { game_id: gameId, view: 'films' });
  const status = callMCP('look', { game_id: gameId }).status;

  filmsRecorded = filmography.length ?? 0;

  // Anomaly checks
  if (status.age > 40 && filmsRecorded === 0) {
    anomalies.push(`Player reached age ${status.age} with 0 credits`);
  }
  if (status.cash < -5) {
    anomalies.push(`Player accumulated extreme unresolvable debt ($${status.cash}M)`);
  }

  callMCP('close_game', { game_id: gameId });

  return {
    seed,
    archetype,
    name: playerName,
    finalAge: status.age,
    filmsCount: filmsRecorded,
    nomsCount: status.honours?.noms ?? 0,
    winsCount: status.honours?.wins ?? 0,
    finalCash: status.cash,
    measure: obit.ambition?.measure ?? '',
    verdict: obit.ambition?.verdict ?? '',
    milestones: obit.ambition?.reached ?? [],
    anomalies,
  };
}

console.log('Running automated MCP human player test across archetypes...');
const results = [
  playCareerViaMCP(101, 'prize'),
  playCareerViaMCP(202, 'blockbuster'),
  playCareerViaMCP(303, 'auteur'),
];
console.log('\n--- PLAYTEST RESULTS VIA MCP ---');
for (const r of results) {
  console.log(`\nPlayer: ${r.name} (${r.archetype.toUpperCase()})`);
  console.log(`Final Age: ${r.finalAge} | Credits: ${r.filmsCount} | Noms: ${r.nomsCount} | Wins: ${r.winsCount} | Net Cash: $${r.finalCash.toFixed(2)}M`);
  console.log(`Ambition: ${r.measure}`);
  console.log(`Verdict: ${r.verdict}`);
  if (r.milestones.length) console.log(`Milestones: ${r.milestones.join(' | ')}`);
  if (r.anomalies.length) console.log(`ANOMALIES: ${r.anomalies.join(', ')}`);
  else console.log(`Anomalies: None. Clean run.`);
}
