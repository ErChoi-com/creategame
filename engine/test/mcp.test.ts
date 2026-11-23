/**
 * Tests for MCP tools and extended Game facade methods:
 * studioTendencies, developmentSlate, shootStyles, setShootStyle (§14.2, §14.3, §15.5).
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { SHOOT_STYLES } from '../src/director/shoot_style.ts';
import { handle } from '../mcp/server.ts';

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

  it('MCP server registers exactly the 25 essential tools with zero redundant bloat', async () => {
    const { TOOLS } = await import('../mcp/server.ts');
    expect(TOOLS.length).toBe(25);
    const names = TOOLS.map((t) => t.name).sort();
    expect(names).toEqual([
      'advance',
      'answer',
      'cast',
      'close_game',
      'debug_advance_until',
      'debug_explain',
      'debug_inspect',
      'debug_patch',
      'debug_snapshot',
      'development_slate',
      'find_person',
      'history',
      'list_games',
      'load_game',
      'look',
      'my_projects',
      'new_game',
      'obituary',
      'options',
      'perform',
      'person',
      'save_game',
      'set_shoot_style',
      'set_spending',
      'set_stance',
    ].sort());
  });

  it('studio inspection and director jail status is inspectable via debug_inspect', async () => {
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
      params: { name: 'debug_inspect', arguments: { game_id, target: 'studio', id: 0 } },
    });
    expect(expRes.isError).toBeFalsy();
    const studio = JSON.parse(expRes.content[0].text);
    expect(studio).toHaveProperty('name');
    expect(studio).toHaveProperty('tendencies');
    expect(studio).toHaveProperty('playerRelationship');
    expect(studio.playerRelationship).toHaveProperty('trust');
    expect(studio.playerRelationship).toHaveProperty('inDirectorJail');
  });

  it('quarter naming uses Q1, Q2, Q3, Q4 instead of seasonal names', () => {
    const g = Game.create({ seed: 42, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 0 });
    const status = g.status();
    const calendar = g.calendar();
    expect(['Q1', 'Q2', 'Q3', 'Q4']).toContain(status.season);
    expect(['Q1', 'Q2', 'Q3', 'Q4']).toContain(calendar.season);
    expect(calendar.quarters[0].label).toMatch(/^Q[1-4] \d{4}$/);
  });

  it('history and obituary MCP tools provide full access to events, milestones, and retrospective', async () => {
    const { handle } = await import('../mcp/server.ts');
    const createRes: any = handle({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'new_game', arguments: { background: 'stunt_performer', ambition: 'franchise', size: 'small', warmup_years: 1 } },
    });
    const { game_id } = JSON.parse(createRes.content[0].text);

    // Test history view='events'
    const histEventsRes: any = handle({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'history', arguments: { game_id, view: 'events' } },
    });
    expect(histEventsRes.isError).toBeFalsy();
    const events = JSON.parse(histEventsRes.content[0].text);
    expect(Array.isArray(events)).toBe(true);
    expect(events.length).toBeGreaterThan(0);
    expect(events[0]).toHaveProperty('kind');
    expect(events[0]).toHaveProperty('t');

    // Test history view='milestones'
    const histMilestonesRes: any = handle({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'history', arguments: { game_id, view: 'milestones' } },
    });
    expect(histMilestonesRes.isError).toBeFalsy();
    const milestones = JSON.parse(histMilestonesRes.content[0].text);
    expect(Array.isArray(milestones)).toBe(true);

    // Test history view='trades' (default headlines and rich articles format)
    const tradesHeadlinesRes: any = handle({
      jsonrpc: '2.0',
      id: 121,
      method: 'tools/call',
      params: { name: 'history', arguments: { game_id, view: 'trades' } },
    });
    expect(tradesHeadlinesRes.isError).toBeFalsy();
    const headlines = JSON.parse(tradesHeadlinesRes.content[0].text);
    expect(Array.isArray(headlines)).toBe(true);

    const tradesArticlesRes: any = handle({
      jsonrpc: '2.0',
      id: 122,
      method: 'tools/call',
      params: { name: 'history', arguments: { game_id, view: 'trades', format: 'articles' } },
    });
    expect(tradesArticlesRes.isError).toBeFalsy();
    const articles = JSON.parse(tradesArticlesRes.content[0].text);
    expect(Array.isArray(articles)).toBe(true);

    // Test obituary
    const obitRes: any = handle({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'obituary', arguments: { game_id } },
    });
    expect(obitRes.isError).toBeFalsy();
    const obit = JSON.parse(obitRes.content[0].text);
    expect(obit).toHaveProperty('ambition');
    expect(obit).toHaveProperty('credits');
    expect(obit).toHaveProperty('money');
  });

  it('debug_patch provides surgical state modification across people, films, studios and edges', async () => {
    const { handle } = await import('../mcp/server.ts');
    const createRes: any = handle({
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: { name: 'new_game', arguments: { background: 'drama_school', ambition: 'work', size: 'small', warmup_years: 0 } },
    });
    const { game_id } = JSON.parse(createRes.content[0].text);
    const inspRes: any = handle({ jsonrpc: '2.0', id: 21, method: 'tools/call', params: { name: 'debug_inspect', arguments: { game_id, target: 'player' } } });
    const playerId = JSON.parse(inspRes.content[0].text).id;

    // 1. Patch player cash, prestige, heat
    const patchPlayerRes: any = handle({
      jsonrpc: '2.0',
      id: 22,
      method: 'tools/call',
      params: {
        name: 'debug_patch',
        arguments: { game_id, table: 'people', id: playerId, fields: { cash: 50.0, prestige: 99, heat: 95 } },
      },
    });
    expect(patchPlayerRes.isError).toBeFalsy();
    const pData = JSON.parse(patchPlayerRes.content[0].text);
    expect(pData.updated.cash).toBe(50.0);
    expect(pData.updated.prestige).toBe(99);
    expect(pData.updated.heat).toBe(95);

    // 2. Patch studio
    const patchStudioRes: any = handle({
      jsonrpc: '2.0',
      id: 23,
      method: 'tools/call',
      params: { name: 'debug_patch', arguments: { game_id, table: 'studios', id: 0, fields: { cash: 500 } } },
    });
    expect(patchStudioRes.isError).toBeFalsy();
    const sData = JSON.parse(patchStudioRes.content[0].text);
    expect(sData.updated.cash).toBe(500);
  });

  it('development slate and perform actions function smoothly', async () => {
    const { handle } = await import('../mcp/server.ts');
    const createRes: any = handle({
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: { name: 'new_game', arguments: { background: 'industry_family', ambition: 'voice', size: 'small', warmup_years: 1 } },
    });
    const { game_id } = JSON.parse(createRes.content[0].text);

    // Develop project via perform
    const devRes: any = handle({
      jsonrpc: '2.0',
      id: 31,
      method: 'tools/call',
      params: { name: 'perform', arguments: { game_id, action_id: 'develop:project:indie' } },
    });
    expect(devRes.isError).toBeFalsy();

    // Check development slate
    const slateRes: any = handle({
      jsonrpc: '2.0',
      id: 32,
      method: 'tools/call',
      params: { name: 'development_slate', arguments: { game_id } },
    });
    expect(slateRes.isError).toBeFalsy();
    const slateData = JSON.parse(slateRes.content[0].text);
    expect(slateData.slate.length).toBeGreaterThan(0);
    expect(slateData.slate[0].film).toBeGreaterThanOrEqual(0);

    // Advance to next free quarter (answering any inbox items)
    for (let i = 0; i < 5; i++) {
      const adv: any = handle({
        jsonrpc: '2.0',
        id: 33 + i,
        method: 'tools/call',
        params: { name: 'advance', arguments: { game_id, steps: 1 } },
      });
      const advData = JSON.parse(adv.content[0].text);
      if (advData.inbox?.length > 0) {
        for (const item of advData.inbox) {
          handle({
            jsonrpc: '2.0',
            id: 134 + i,
            method: 'tools/call',
            params: { name: 'answer', arguments: { game_id, item_id: item.id, option_id: item.defaultOption } },
          });
        }
      }
      if (advData.calendar?.[0]?.free) {
        break;
      }
    }

    // Check if project is still in development or already greenlit
    const slateCallResult = handle({
      jsonrpc: '2.0',
      id: 34,
      method: 'tools/call',
      params: { name: 'development_slate', arguments: { game_id } },
    }) as any;
    const currentSlate: any = JSON.parse(slateCallResult.content[0].text);
    if (currentSlate.slate.length > 0) {
      const polishRes: any = handle({
        jsonrpc: '2.0',
        id: 36,
        method: 'tools/call',
        params: { name: 'perform', arguments: { game_id, action_id: `develop:polish:${currentSlate.slate[0].film}` } },
      });
      expect(polishRes.isError ? polishRes.content[0].text : '').toBe('');
    }

    // Patch cash and perform self-finance on a fresh quarter
    const lookRes2: any = handle({ jsonrpc: '2.0', id: 37, method: 'tools/call', params: { name: 'look', arguments: { game_id } } });
    const pid = JSON.parse(lookRes2.content[0].text).status.id;
    handle({
      jsonrpc: '2.0',
      id: 38,
      method: 'tools/call',
      params: { name: 'debug_patch', arguments: { game_id, table: 'people', id: pid, fields: { cash: 2.0 } } },
    });
    // Clear any bookings by advancing to free quarter
    for (let i = 0; i < 5; i++) {
      const adv: any = handle({
        jsonrpc: '2.0',
        id: 39 + i,
        method: 'tools/call',
        params: { name: 'advance', arguments: { game_id, steps: 1 } },
      });
      const advData = JSON.parse(adv.content[0].text);
      if (advData.inbox?.length > 0) {
        // Answer default to clear inbox
        handle({
          jsonrpc: '2.0',
          id: 50 + i,
          method: 'tools/call',
          params: { name: 'answer', arguments: { game_id, item_id: advData.inbox[0].id, option_id: advData.inbox[0].defaultOption } },
        });
      }
      if (advData.actions?.some((a: any) => a.id === 'pitch:self_finance' && !a.blocked)) {
        break;
      }
    }
    const selfRes: any = handle({
      jsonrpc: '2.0',
      id: 60,
      method: 'tools/call',
      params: { name: 'perform', arguments: { game_id, action_id: 'pitch:self_finance' } },
    });
    expect(selfRes.isError).toBeFalsy();
  });
});

describe('compact hub (the `compact` flag)', () => {
  const call = (name: string, args: Record<string, unknown> = {}): any => {
    const res: any = handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
    expect(res.isError).toBeFalsy();
    return JSON.parse(res.content[0].text);
  };

  it('is smaller than the full hub and keeps everything you decide with', () => {
    const made = call('new_game', { background: 'off_the_bus', ambition: 'work', size: 'small', seed: 7 });
    const id: string = made.game_id;
    // A fresh start has nothing blocked to group, so compact is never larger but only slightly smaller.
    const fresh = JSON.stringify(call('look', { game_id: id, compact: true })).length;
    expect(fresh).toBeLessThanOrEqual(JSON.stringify(call('look', { game_id: id })).length);
    // Booked for a quarter, most actions are blocked and grouped by reason: a large saving.
    call('perform', { game_id: id, action_id: 'small:commercial' });
    const full = call('look', { game_id: id });
    const compact = call('look', { game_id: id, compact: true });
    expect(JSON.stringify(compact).length).toBeLessThan(JSON.stringify(full).length * 0.6);
    // A missing key means none: every value the full status has that is not empty is the same in compact.
    for (const [k, v] of Object.entries(full.status)) {
      if (k === 'people') continue;
      if (v === null || (Array.isArray(v) && v.length === 0)) expect(compact.status[k]).toBeUndefined();
      else expect(compact.status[k]).toEqual(v);
    }
    expect((compact.status.people ?? []).map((p: any) => p.id)).toEqual(full.status.people.map((p: any) => p.id));
    expect(compact.ledger).toEqual(full.ledger);
    expect(compact.stance).toEqual(full.stance);
    expect((compact.inbox ?? []).map((i: any) => i.id)).toEqual(full.inbox.map((i: any) => i.id));
    const open = full.actions.filter((a: any) => !a.blocked).map((a: any) => a.id).sort();
    expect(Object.values(compact.actions).flat().map((a: any) => a.id).sort()).toEqual(open);
    for (const a of Object.values(compact.actions).flat() as any[]) expect(a.detail.length).toBeGreaterThan(0);
    const blockedIds = Object.values(compact.blocked).flat() as string[];
    expect(blockedIds.sort()).toEqual(full.actions.filter((a: any) => a.blocked).map((a: any) => a.id).sort());
    expect(compact.calendar.length).toBeLessThanOrEqual(full.calendar.quarters.length);
    call('close_game', { game_id: id });
  });

  it('has a ledger that adds up: bank now plus year-end net, less spending, is the projected bank', () => {
    const made = call('new_game', { background: 'child_star', ambition: 'prize', size: 'small', seed: 5 });
    const before = made.ledger;
    expect(before.bankAtYearEnd).toBe(before.bankNow - before.spendPerYear);
    call('perform', { game_id: made.game_id, action_id: 'small:commercial' });
    const after = call('look', { game_id: made.game_id }).ledger;
    expect(after.earnedThisYear).toBeGreaterThan(0);
    expect(Math.abs(after.bankAtYearEnd - (after.bankNow + after.earnedThisYear - after.teamCut - after.tax - after.spendPerYear))).toBeLessThanOrEqual(1);
    call('close_game', { game_id: made.game_id });
  });

  it('is off by default, so existing callers see the full hub', () => {
    const made = call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed: 8 });
    expect(made.calendar).toBeDefined();
    expect(made.actions[0].detail).toBeDefined();
    call('close_game', { game_id: made.game_id });
  });
});
