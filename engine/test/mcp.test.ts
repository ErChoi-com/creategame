/**
 * Tests for MCP tools and extended Game facade methods:
 * studioTendencies, developmentSlate, shootStyles, setShootStyle (§14.2, §14.3, §15.5).
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { SHOOT_STYLES } from '../src/director/shoot_style.ts';

describe('studio tendencies and Game facade extensions (§15.5)', () => {
  it('studioTendencies returns taste and risk parameters for all studios', () => {
    const g = Game.create({ seed: 42, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    const studios = g.studioTendencies();
    expect(studios.length).toBeGreaterThan(0);
    for (const s of studios) {
      expect(typeof s.id).toBe('number');
      expect(typeof s.kind).toBe('string');
      expect(s.riskAppetite).toBeGreaterThanOrEqual(0.4);
      expect(s.riskAppetite).toBeLessThanOrEqual(1.8);
      expect(s.starReliance).toBeGreaterThanOrEqual(0.3);
      expect(s.starReliance).toBeLessThanOrEqual(2.0);
      expect(s.noteFrequency).toBeGreaterThan(0);
      expect(s.noteSeverity).toBeGreaterThan(0);
    }
  });

  it('shoot styles list is exposed with all 5 styles and descriptions', () => {
    const keys = Object.keys(SHOOT_STYLES);
    expect(keys).toEqual(['heavy_coverage', 'long_takes', 'many_takes', 'improvisation', 'lean_and_fast']);
    for (const style of Object.values(SHOOT_STYLES)) {
      expect(style.label.length).toBeGreaterThan(0);
      expect(style.detail.length).toBeGreaterThan(0);
    }
  });

  it('crew departments MCP tool lists 3 single-responsibility aspects (one lead per aspect)', async () => {
    const { handle } = await import('../mcp/server.ts');
    const res: any = handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'crew_departments', arguments: {} },
    });
    expect(res.isError).toBeFalsy();
    const data = JSON.parse(res.content[0].text);
    expect(data.length).toBe(3);
    expect(data.map((d: any) => d.department)).toEqual([
      'cinematographer',
      'editor',
      'composer',
    ]);
  });

  it('studio expectations and director jail MCP tool works', async () => {
    const { handle } = await import('../mcp/server.ts');
    const createRes: any = handle({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'new_game', arguments: { background: 'drama_school', ambition: 'work', size: 'small', warmup_years: 1 } },
    });
    const { game_id } = JSON.parse(createRes.content[0].text);
    const expRes: any = handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'studio_expectations', arguments: { game_id } },
    });
    expect(expRes.isError).toBeFalsy();
    const { expectations } = JSON.parse(expRes.content[0].text);
    expect(expectations.length).toBeGreaterThan(0);
    expect(expectations[0]).toHaveProperty('studioId');
    expect(expectations[0]).toHaveProperty('trust');
    expect(expectations[0]).toHaveProperty('inDirectorJail');
  });

  it('quarter naming uses Q1, Q2, Q3, Q4 instead of seasonal names', () => {
    const g = Game.create({ seed: 42, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 0 });
    const status = g.status();
    const calendar = g.calendar();
    expect(['Q1', 'Q2', 'Q3', 'Q4']).toContain(status.season);
    expect(['Q1', 'Q2', 'Q3', 'Q4']).toContain(calendar.season);
    expect(calendar.quarters[0].label).toMatch(/^Q[1-4] \d{4}$/);
  });

  it('world_log and career_review MCP tools provide full access to history and logs', async () => {
    const { handle } = await import('../mcp/server.ts');
    const createRes: any = handle({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'new_game', arguments: { background: 'stunt_performer', ambition: 'franchise', size: 'small', warmup_years: 1 } },
    });
    const { game_id } = JSON.parse(createRes.content[0].text);

    // Test world_log
    const logRes: any = handle({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'world_log', arguments: { game_id, limit: 10 } },
    });
    expect(logRes.isError).toBeFalsy();
    const logData = JSON.parse(logRes.content[0].text);
    expect(logData.total).toBeGreaterThan(0);
    expect(logData.events.length).toBeLessThanOrEqual(10);
    expect(logData.events[0]).toHaveProperty('kind');
    expect(logData.events[0]).toHaveProperty('t');

    // Test career_review
    const reviewRes: any = handle({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'career_review', arguments: { game_id } },
    });
    expect(reviewRes.isError).toBeFalsy();
    const reviewData = JSON.parse(reviewRes.content[0].text);
    expect(reviewData).toHaveProperty('filmography');
    expect(reviewData).toHaveProperty('timeline');
    expect(reviewData).toHaveProperty('milestones');
    expect(reviewData).toHaveProperty('obituary');

    // Test history with view='events' and view='milestones'
    const histEventsRes: any = handle({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'history', arguments: { game_id, view: 'events' } },
    });
    expect(histEventsRes.isError).toBeFalsy();
    const events = JSON.parse(histEventsRes.content[0].text);
    expect(Array.isArray(events)).toBe(true);
    expect(events.length).toBeGreaterThan(0);
  });

  it('admin cheat mode allows direct state modification across player, films, studios and rolodex', async () => {
    const { handle } = await import('../mcp/server.ts');
    const createRes: any = handle({
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: { name: 'new_game', arguments: { background: 'drama_school', ambition: 'work', size: 'small', warmup_years: 0 } },
    });
    const { game_id } = JSON.parse(createRes.content[0].text);

    // 1. Cheat player cash & prestige
    const cheatPlayerRes: any = handle({
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: {
        name: 'admin_cheat_player',
        arguments: { game_id, cash: 50.0, prestige: 99, heat: 95 },
      },
    });
    expect(cheatPlayerRes.isError).toBeFalsy();
    const pData = JSON.parse(cheatPlayerRes.content[0].text);
    expect(pData.player.cash).toBe(50.0);
    expect(pData.player.prestige).toBe(99);
    expect(pData.player.heat).toBe(95);

    // 2. Cheat studio trust
    const cheatStudioRes: any = handle({
      jsonrpc: '2.0',
      id: 22,
      method: 'tools/call',
      params: { name: 'admin_cheat_studio', arguments: { game_id, studio_id: 0, trust: 45 } },
    });
    expect(cheatStudioRes.isError).toBeFalsy();
    const sData = JSON.parse(cheatStudioRes.content[0].text);
    expect(sData.studio.trust).toBe(45);

    // 3. Cheat relationship
    const cheatRelRes: any = handle({
      jsonrpc: '2.0',
      id: 23,
      method: 'tools/call',
      params: { name: 'admin_cheat_relationship', arguments: { game_id, person_id: 1, affinity: 85, favours_owed: 3 } },
    });
    expect(cheatRelRes.isError).toBeFalsy();
    const rData = JSON.parse(cheatRelRes.content[0].text);
    expect(rData.relationship.affinity).toBe(85);
    expect(rData.relationship.owed).toBe(3);

    // 4. Raw set
    const rawRes: any = handle({
      jsonrpc: '2.0',
      id: 24,
      method: 'tools/call',
      params: { name: 'admin_raw_set', arguments: { game_id, table: 'people', col: 'craft', row: 0, value: 100 } },
    });
    expect(rawRes.isError).toBeFalsy();
    const rawData = JSON.parse(rawRes.content[0].text);
    expect(rawData.raw.value).toBe(100);
  });
});
