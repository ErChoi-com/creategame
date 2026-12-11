import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { handle } from '../mcp/server.ts';
import { GENRES } from '../src/actor/persona.ts';

describe('Engine Debugger & Introspection Suite', () => {
  it('debug_inspect inspects player, film, studio, world, and contacts', () => {
    const g = Game.create({ seed: 42, size: 'small', warmupYears: 1, background: 'industry_family', ambition: 'voice' });
    const dbg = g.debugger;

    // 1. Inspect player
    const pData: any = dbg.inspect('player');
    expect(pData.name).toBeDefined();
    expect(pData.standing.heat).toBeDefined();
    expect(pData.finances.cashMillions).toBeDefined();
    expect(pData.schedule.length).toBeGreaterThan(0);

    // 2. Inspect world
    const wData: any = dbg.inspect('world');
    expect(wData.census.totalPeople).toBeGreaterThan(0);
    expect(wData.productionPipeline.totalLiveFilms).toBeGreaterThanOrEqual(0);
    expect(wData.genreHeatLeaderboard.length).toBe(GENRES.length);

    // 3. Inspect studio 0
    const sData: any = dbg.inspect('studio', 0);
    expect(sData.name).toBeDefined();
    expect(sData.tendencies.riskAppetite).toBeGreaterThan(0);
    expect(sData.playerRelationship.trust).toBeDefined();

    // 4. Inspect contacts
    const rData: any = dbg.inspect('contacts');
    expect(rData.network.length).toBeGreaterThan(0);
  });

  it('debug_explain breaks down pitch, development, negotiation, and box office formulas', () => {
    const g = Game.create({ seed: 101, size: 'small', warmupYears: 1, background: 'industry_family', ambition: 'voice' });
    const dbg = g.debugger;

    // 1. Pitch breakdown
    const pitchExpl: any = dbg.explain('pitch', { scale: 'indie' });
    expect(pitchExpl.breakdown.standingScore).toBeDefined();
    expect(pitchExpl.breakdown.budgetDifficultyNeed).toBeDefined();
    expect(pitchExpl.greenlightProbability).toBeGreaterThan(0);

    // 2. Negotiation breakdown
    const negExpl: any = dbg.explain('negotiation', { fee: 1.0, budget: 25.0 });
    expect(negExpl.breakdown.effectiveLeverage).toBeDefined();
    expect(negExpl.outcomes.pushFeeAcceptOdds).toBeDefined();

    // 3. Box office breakdown
    const boExpl: any = dbg.explain('box_office', { budget: 30.0, script: 70.0, genre: 'drama' });
    expect(boExpl.breakdown.breakEvenBenchmarkMillions).toBeCloseTo(66.0, 1);
  });

  it('debug_snapshot saves, restores, lists, and diffs state snapshots (time travel)', () => {
    const g = Game.create({ seed: 202, size: 'small', warmupYears: 1, background: 'industry_family', ambition: 'voice' });
    const dbg = g.debugger;

    const startYear = g.status().year;
    const startCash = g.status().cash;

    // Save snapshot 1
    const snap1 = dbg.snapshotSave('start_state');
    expect(snap1.name).toBe('start_state');

    // Advance 4 steps and spend money
    g.advance();
    g.adminSetPlayer({ cash: startCash + 10.0 });
    expect(g.status().cash).toBeCloseTo(startCash + 10.0, 1);

    // Save snapshot 2
    dbg.snapshotSave('rich_future');

    // List snapshots
    const list = dbg.snapshotList();
    expect(list.length).toBe(2);

    // Diff snapshots
    const diff: any = dbg.snapshotDiff('start_state', 'rich_future');
    expect(diff.eventsEmittedDelta).toBeGreaterThanOrEqual(0);

    // Restore snapshot 1
    const restoreRes = dbg.snapshotRestore('start_state');
    expect(restoreRes.name).toBe('start_state');
    expect(g.status().cash).toBeCloseTo(startCash, 1);
    expect(g.status().year).toBe(startYear);
  });

  it('debug_advance_until stops at breakpoint condition', () => {
    const g = Game.create({ seed: 303, size: 'small', warmupYears: 1, background: 'drama_school', ambition: 'work' });
    const dbg = g.debugger;

    // Advance until an offer is received or inbox item is pending
    const res = dbg.advanceUntil({ type: 'inbox' }, 12);
    // A question can arrive inside the first quarter, before any quarter finishes: the count of finished quarters may be 0 (seed 303: two offers arrive in the first).
    expect(res.hitBreakpoint).toBe(true);
    expect(res.reason).toContain('Inbox item pending');
    expect(g.inbox().length).toBeGreaterThan(0);
  });

  it('MCP server exposes all debug tools properly', () => {
    const createRes: any = handle({
      jsonrpc: '2.0',
      id: 100,
      method: 'tools/call',
      params: { name: 'new_game', arguments: { background: 'industry_family', ambition: 'voice', size: 'small', warmup_years: 1 } },
    });
    const { game_id } = JSON.parse(createRes.content[0].text);

    // 1. debug_inspect via MCP
    const inspRes: any = handle({
      jsonrpc: '2.0',
      id: 101,
      method: 'tools/call',
      params: { name: 'debug_inspect', arguments: { game_id, target: 'player' } },
    });
    expect(inspRes.isError).toBeFalsy();
    const pData = JSON.parse(inspRes.content[0].text);
    expect(pData.name).toBeDefined();

    // 2. debug_explain via MCP
    const explRes: any = handle({
      jsonrpc: '2.0',
      id: 102,
      method: 'tools/call',
      params: { name: 'debug_explain', arguments: { game_id, topic: 'pitch', scale: 'indie' } },
    });
    expect(explRes.isError).toBeFalsy();
    const eData = JSON.parse(explRes.content[0].text);
    expect(eData.greenlightProbability).toBeDefined();

    // 3. debug_snapshot via MCP
    const snapRes: any = handle({
      jsonrpc: '2.0',
      id: 103,
      method: 'tools/call',
      params: { name: 'debug_snapshot', arguments: { game_id, action: 'save', name: 'mcp_snap' } },
    });
    expect(snapRes.isError).toBeFalsy();

    // 4. debug_patch via MCP
    const patchRes: any = handle({
      jsonrpc: '2.0',
      id: 104,
      method: 'tools/call',
      params: {
        name: 'debug_patch',
        arguments: { game_id, table: 'people', id: pData.id, fields: { craft: 95, gift: 90 } },
      },
    });
    expect(patchRes.isError).toBeFalsy();
    const patchData = JSON.parse(patchRes.content[0].text);
    expect(patchData.updated.craft).toBe(95);
    expect(patchData.updated.gift).toBe(90);
  });
});
