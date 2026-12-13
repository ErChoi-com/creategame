/**
 * Tests for MCP tools and extended Game facade methods:
 * studioTendencies, developmentSlate, shootStyles, setShootStyle (§14.2, §14.3, §15.5).
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { SHOOT_STYLES } from '../src/director/shoot_style.ts';
import { handle } from '../mcp/server.ts';
import { living } from '../src/game/market.ts';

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

  it('MCP server registers exactly the 26 essential tools with zero redundant bloat', async () => {
    const { TOOLS } = await import('../mcp/server.ts');
    expect(TOOLS.length).toBe(27); // codebase tools live in mcp/dev/, a separate server (test/mcp_dev.test.ts)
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
      'find',
      'hire_writer',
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
      'story_brief',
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
    // Events are paged: { total, offset, next_offset, items }. Pages must not overlap.
    const page1 = JSON.parse(histEventsRes.content[0].text);
    expect(Array.isArray(page1.items)).toBe(true);
    expect(page1.items.length).toBeGreaterThan(0);
    expect(page1.items.length).toBeLessThanOrEqual(50);
    expect(page1.items[0]).toHaveProperty('kind');
    expect(page1.items[0]).toHaveProperty('t');
    if (page1.total > page1.items.length) {
      expect(page1.next_offset).toBe(page1.items.length);
      const page2: any = handle({
        jsonrpc: '2.0', id: 12, method: 'tools/call',
        params: { name: 'history', arguments: { game_id, view: 'events', offset: page1.next_offset } },
      });
      const p2 = JSON.parse(page2.content[0].text);
      expect(p2.offset).toBe(page1.next_offset);
      expect(JSON.stringify(p2.items[0])).not.toBe(JSON.stringify(page1.items[0]));
    }

    // Test history view='milestones'
    const histMilestonesRes: any = handle({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'history', arguments: { game_id, view: 'milestones' } },
    });
    expect(histMilestonesRes.isError).toBeFalsy();
    const milestonesPage = JSON.parse(histMilestonesRes.content[0].text); // paged: { total, items, ... }
    expect(Array.isArray(milestonesPage.items)).toBe(true);
    expect(milestonesPage.total).toBeGreaterThanOrEqual(0);

    // Test history view='trades' (default headlines and rich articles format)
    const tradesHeadlinesRes: any = handle({
      jsonrpc: '2.0',
      id: 121,
      method: 'tools/call',
      params: { name: 'history', arguments: { game_id, view: 'trades' } },
    });
    expect(tradesHeadlinesRes.isError).toBeFalsy();
    const headlines = JSON.parse(tradesHeadlinesRes.content[0].text).items; // paged: { total, items, ... }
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

    // Narrative mode: a year as a story brief
    const briefRes: any = handle({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: { name: 'story_brief', arguments: { game_id } },
    });
    expect(briefRes.isError).toBeFalsy();
    const brief = JSON.parse(briefRes.content[0].text);
    expect(brief.format).toBe('callback-story-brief');
    expect(Array.isArray(brief.beats)).toBe(true);
    expect(brief.protagonist).toHaveProperty('name');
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
      params: { name: 'perform', arguments: { game_id, action_id: 'develop:project', budget: 2 } },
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
      params: { name: 'perform', arguments: { game_id, action_id: 'pitch:self_finance', budget: 0.5 } },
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

// The stdio server is read by an assistant, so its replies default to the lean hub (see leanHub in the server for what
// is left out and where to get it). Direct handle() callers - the scripts above - keep the full shape, so these run the
// real server as a child process and play a game through it.
describe('lean replies over stdio', () => {
  async function playSession() {
    const { spawn } = await import('node:child_process');
    const { createInterface } = await import('node:readline');
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    // The real server keeps each game in a folder: give it a throwaway one.
    const games = mkdtempSync(`${tmpdir()}/callback-games-`);
    const server = spawn('node', ['--experimental-transform-types', '--no-warnings', 'mcp/server.ts'], { env: { ...process.env, CALLBACK_GAMES_DIR: games } });
    const waiting = new Map<number, (m: any) => void>();
    createInterface({ input: server.stdout }).on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m); });
    let n = 0;
    const call = (name: string, args: Record<string, unknown> = {}) => new Promise<{ json: any; bytes: number; text: string }>((resolve) => {
      const id = ++n;
      waiting.set(id, (m) => { const text = m.result.content[0].text as string; resolve({ json: JSON.parse(text), bytes: text.length, text }); });
      server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) + '\n');
    });
    return { call, close: () => { server.on('close', () => rmSync(games, { recursive: true, force: true })); server.kill(); } };
  }
  /** "pitch:{a|b} - Pitch {x|y} to direct - a quarter" -> ["pitch:a", "pitch:b"]; a plain line gives its id. */
  const idsOf = (line: string): string[] => {
    const id = line.split(' — ')[0]!;
    const m = /^(.*)\{([^}]*)\}(.*)$/.exec(id);
    return m ? m[2]!.split('|').map((v) => m[1]! + v + m[3]!) : [id];
  };

  it('look sends far less than the full hub, but every open action is still there', async () => {
    const s = await playSession();
    try {
      const made = await s.call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed: 7 });
      const id = made.json.game_id;
      // Play on until variants exist to fold: three actions that differ only in a choice (changing your ambition).
      let lean = await s.call('look', { game_id: id });
      for (let k = 0; k < 30 && !(Object.values(lean.json.actions) as string[][]).flat().some((l) => l.includes('{')); k++) {
        const now = await s.call('look', { game_id: id, full: true });
        for (const item of now.json.inbox ?? []) await s.call('answer', { game_id: id, item_id: item.id, option_id: item.defaultOption, compact: true });
        await s.call('advance', { game_id: id });
        lean = await s.call('look', { game_id: id });
      }
      const full = await s.call('look', { game_id: id, full: true });
      expect(lean.bytes).toBeLessThan(full.bytes * 0.25);
      expect(lean.text).not.toContain('\n'); // no indentation
      const open = full.json.actions.filter((a: any) => a.blocked === null).map((a: any) => a.id).sort();
      const listed = (Object.values(lean.json.actions) as string[][]).flat().flatMap(idsOf).sort();
      expect(listed).toEqual(open); // folding variants never hides an action
      expect((Object.values(lean.json.actions) as string[][]).flat().length).toBeLessThan(open.length); // and it did fold some
      for (const line of (Object.values(lean.json.actions) as string[][]).flat()) expect(line).toMatch(/^\S+ — .+ — .+$|^\S+ — .+$/); // id, label, cost
      expect(lean.json.status.contacts).toBe(full.json.status.people.length);
      expect(lean.json.status.people).toBeUndefined();
      const detail = await s.call('look', { game_id: id, detail: true });
      expect(detail.json.ledger).toBeDefined();
      expect(detail.json.actions['small work'][0].detail.length).toBeGreaterThan(0); // descriptions are one flag away
      const peoplePage = (await s.call('history', { game_id: id, view: 'people' })).json; // paged: { total, items, ... }
      expect(peoplePage.total).toBe(full.json.status.people.length);
      expect(peoplePage.items.length).toBe(full.json.status.people.length);
    } finally { s.close(); }
  }, 60_000);

  it('a move sends only what changed: no name, persona or action list after the first look', async () => {
    const s = await playSession();
    try {
      const born = (await s.call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed: 7 })).json;
      const id = born.game_id;
      const firstSeason = born.status.season;
      expect(firstSeason).toMatch(/^Q[1-4]$/);
      const adv = (await s.call('advance', { game_id: id })).json;
      expect(adv.actions).toBeUndefined();
      expect(adv.calendar).toBeUndefined();
      expect(adv.status?.name).toBeUndefined();
      expect(adv.status?.persona).toBeUndefined();
      // Taking the offer: the news says what happened, and nothing else is repeated.
      // Any offer will do: which kind arrives first depends on the seed's events. What must hold is that
      // answering sends the news and nothing that did not change (no actions, no calendar, no persona).
      let offer: any = adv.inbox?.find((item: any) => item.options?.length);
      for (let i = 0; !offer && i < 12; i++) offer = ((await s.call('advance', { game_id: id })).json.inbox ?? []).find((item: any) => item.options?.length);
      expect(offer).toBeDefined();
      const took = (await s.call('answer', { game_id: id, item_id: offer.id, option_id: offer.options[0].id })).json;
      expect(took.news.length).toBeGreaterThan(0);
      expect(took.actions).toBeUndefined();
      expect(took.calendar).toBeUndefined();
      expect(took.status?.persona).toBeUndefined();
      expect(JSON.stringify(took).length).toBeLessThan(400);
      // Time moving on must be sent: within a few moves a reply carries a different season.
      let reply: any = took;
      let season = adv.status?.season ?? took.status?.season ?? firstSeason;
      for (let i = 0; season === firstSeason && i < 12; i++) {
        for (const item of reply.inbox ?? []) reply = (await s.call('answer', { game_id: id, item_id: item.id, option_id: item.defaultOption })).json;
        reply = (await s.call('advance', { game_id: id })).json;
        season = reply.status?.season ?? season;
      }
      expect(season).not.toBe(firstSeason);
    } finally { s.close(); }
  }, 60_000);

  it('a move that changes nothing you can see still says it worked', async () => {
    const s = await playSession();
    try {
      const id = (await s.call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed: 7 })).json.game_id;
      // A quarter can pass with nobody asking anything: wait for the first question (bug: this assumed quarter one had one).
      let offer = (await s.call('advance', { game_id: id })).json.inbox?.[0];
      for (let i = 0; !offer && i < 12; i++) offer = (await s.call('advance', { game_id: id })).json.inbox?.[0];
      const passed = (await s.call('answer', { game_id: id, item_id: offer.id, option_id: offer.defaultOption })).json;
      expect(passed.news !== undefined || passed.ok === true).toBe(true);
    } finally { s.close(); }
  }, 60_000);

  it('inbox options drop the fixed parts: no group, a bare Pass, no cost when free', async () => {
    const s = await playSession();
    try {
      const id = (await s.call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed: 7 })).json.game_id;
      let reply = (await s.call('advance', { game_id: id })).json;
      for (let i = 0; i < 12 && !reply.inbox; i++) reply = (await s.call('advance', { game_id: id })).json;
      const options = reply.inbox.flatMap((item: any) => item.options);
      expect(options.length).toBeGreaterThan(1);
      for (const o of options) { expect(o.group).toBeUndefined(); expect(o.cost).not.toBe('free'); expect(o.id).toBeTruthy(); expect(o.label).toBeTruthy(); }
      const pass = options.find((o: any) => o.id.startsWith('pass')); // not every inbox item has a Pass; check the shape when one does
      if (pass) expect(pass).toEqual({ id: pass.id, label: expect.stringMatching(/^Pass( on all of them)?$/) });
      expect(reply.inbox[0].defaultOption).toBeTruthy(); // the default still names an option that exists
      expect(options.some((o: any) => o.id === reply.inbox[0].defaultOption)).toBe(true);
    } finally { s.close(); }
  }, 60_000);

  it('a stretch of ordinary play stays cheap: small average, small worst case', async () => {
    const s = await playSession();
    try {
      let reply = (await s.call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed: 7 })).json;
      const id = reply.game_id;
      const sizes: number[] = [];
      let looks = 0;
      for (let i = 0; i < 50 && !reply.status?.isOver; i++) {
        let r;
        if (reply.inbox?.length) {
          const item = reply.inbox[0];
          r = await s.call('answer', { game_id: id, item_id: item.id, option_id: item.defaultOption });
        } else if (i % 7 === 0) { r = await s.call('look', { game_id: id }); looks++; }
        else r = await s.call('advance', { game_id: id });
        if (!r.json.actions) sizes.push(r.bytes); // moves only; look has its own ceiling below
        else expect(r.bytes).toBeLessThan(1_800);
        reply = r.json;
        if (!reply.inbox && !reply.actions) reply = { ...reply, inbox: undefined };
      }
      expect(looks).toBeGreaterThan(0);
      expect(sizes.length).toBeGreaterThan(20);
      expect(sizes.reduce((a, b) => a + b, 0) / sizes.length).toBeLessThan(550); // before this change the average was about 900
      expect(Math.max(...sizes)).toBeLessThan(1_500);
    } finally { s.close(); }
  }, 120_000);

  it('full:true still gives the complete old reply', async () => {
    const s = await playSession();
    try {
      const id = (await s.call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed: 7 })).json.game_id;
      const full = (await s.call('advance', { game_id: id, full: true })).json;
      expect(full.status.name).toBeDefined();
      expect(full.calendar.quarters.length).toBeGreaterThan(0);
      expect(Array.isArray(full.actions)).toBe(true);
    } finally { s.close(); }
  }, 60_000);

  it('looks up a film\'s reviews, the studios and every ambition score', async () => {
    const s = await playSession();
    try {
      const id = (await s.call('new_game', { background: 'industry_family', ambition: 'voice', size: 'small', seed: 7 })).json.game_id;
      const studios = await s.call('find', { game_id: id, kind: 'studio', limit: 5 });
      expect((await s.call('find', { game_id: id, kind: 'film', fields: true })).json.genre).toMatch(/^text; drama\|/);
      expect(studios.json.items[0]).toMatchObject({ id: expect.any(Number), name: expect.any(String), trust: expect.any(Number), risk: expect.any(Number) });
      expect(studios.bytes).toBeLessThan(1_500);
      const scores = await s.call('history', { game_id: id, view: 'ambitions' });
      expect(Object.keys(scores.json).length).toBe(6);
      for (let k = 0; k < 30; k++) {
        const films = (await s.call('history', { game_id: id, view: 'films' })).json.items;
        if (films.length > 0) {
          const reviews = await s.call('history', { game_id: id, view: 'reviews', film: films[0].film });
          expect(reviews.json).toMatchObject({ filmId: films[0].film, tomatometer: expect.any(Number) });
          expect(reviews.json.items.length).toBeLessThanOrEqual(5);
          return;
        }
        // Take whatever comes first: an offer taken becomes a film.
        const turn = (await s.call('advance', { game_id: id, steps: 4 })).json;
        for (const item of turn.inbox ?? []) await s.call('answer', { game_id: id, item_id: item.id, option_id: item.options[0].id });
      }
      throw new Error('no film was released in this life, so reviews were never read');
    } finally { s.close(); }
  }, 60_000);

  // Bug: a search needed a name, so an assistant could not find anyone it had not already heard of.
  it('browses working people with no name, dearest first, with a price limit, their skill and their record', async () => {
    const s = await playSession();
    try {
      const id = (await s.call('new_game', { background: 'drama_school', ambition: 'voice', size: 'small', seed: 7 })).json.game_id;
      const found = await s.call('find', { game_id: id, kind: 'person', where: { role: 'actor', salary: { max: 1 } } });
      const rows = found.json.items as { id: number; salary: number; skill: number; alive: boolean; credits: number; noms: number; wins: number }[];
      expect(rows.length).toBe(10);
      expect(rows.every((r) => r.alive && r.salary <= 1 && r.credits >= 0 && r.noms >= r.wins)).toBe(true);
      expect(rows.map((r) => r.salary)).toEqual([...rows.map((r) => r.salary)].sort((a, b) => b - a));
      expect(rows.every((r) => r.skill >= 0 && r.skill <= 100)).toBe(true);
      expect((await s.call('person', { game_id: id, person_id: rows[0]!.id })).json.skill).toBe(rows[0]!.skill);
      expect(found.bytes).toBeLessThan(2_000);
      const next = await s.call('find', { game_id: id, kind: 'person', where: { role: 'actor', salary: { max: 1 } }, offset: found.json.next_offset });
      expect((next.json.items as { id: number }[]).some((r) => rows.some((x) => x.id === r.id))).toBe(false);
    } finally { s.close(); }
  }, 60_000);

  // Bug: only people could be searched, so a film or a franchise had no way to be found by what it is.
  it('searches every kind by any mix of criteria, and hides how an unreleased film turned out', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'voice', size: 'small', warmupYears: 8 });
    const all = (kind: Parameters<Game['find']>[0], where = {}, options = {}) => g.find(kind, where, { limit: 100_000, ...options });
    const out = all('film', { stage: 'released', genre: ['drama', 'crime'], critic: { min: 60 } }, { sort: '-critic,gross' });
    expect(out.total).toBeGreaterThan(0);
    expect(out.rows.every((r) => ['drama', 'crime'].includes(String(r.genre)) && Number(r.critic) >= 60)).toBe(true);
    expect(out.rows.map((r) => r.critic)).toEqual([...out.rows.map((r) => r.critic)].sort((a, b) => Number(b) - Number(a)));
    // A film with someone since gone from the business in it, so the link searches below have one to find.
    const first = out.rows.find((f) => all('person', { filmId: f.id }).rows.some((r) => !living(g.state.people, Number(r.id))))!;
    expect(all('film', { title: String(first.title).toUpperCase(), directorId: first.directorId }).rows.map((r) => r.id)).toContain(first.id);

    // Unreleased films carry no results, and none slips through a score filter.
    const unreleased = all('film', { stage: { not: 'released' } }, { show: ['roi'] });
    expect(unreleased.total).toBeGreaterThan(0);
    for (const hidden of ['critic', 'audience', 'gross', 'roi', 'quality', 'script']) expect(unreleased.rows.filter((r) => hidden in r)).toEqual([]);
    expect(all('film', { stage: { not: 'released' }, critic: { min: 0 } }).total).toBe(0);
    expect(all('film', { critic: { exists: false } }).total).toBe(unreleased.total);

    // Groups: any, all and not split the same set cleanly.
    const films = all('film').total;
    const a = { genre: 'drama' }, b = { budget: { min: 20 } };
    expect(all('film', { any: [a, b] }).total).toBe(all('film', a).total + all('film', b).total - all('film', { all: [a, b] }).total);
    expect(all('film', { not: a }).total).toBe(films - all('film', a).total);
    // A yes/no field matches false as well as true.
    expect(all('film', { sequel: false }).total + all('film', { sequel: true }).total).toBe(films);

    // Links between kinds.
    const cast = all('person', { filmId: first.id, working: [true, false] }).rows;
    expect(cast.length).toBeGreaterThan(1);
    const actor = cast.find((p) => all('film', { castId: p.id }).total > 0)!;
    expect(all('film', { castId: actor.id }).rows.map((r) => r.id)).toContain(first.id);
    expect(all('film', { personId: actor.id }).total).toBeGreaterThanOrEqual(all('film', { castId: actor.id }).total);
    // Bug: a search by link left out everyone who had since died or retired, without saying so.
    expect(all('person', { filmId: first.id }).rows.map((r) => r.id)).toEqual(cast.map((r) => r.id));
    expect(all('person', { any: [{ filmId: first.id }] }).total).toBe(cast.length);
    expect(cast.some((r) => !living(g.state.people, Number(r.id)))).toBe(true);
    const colleagues = all('person', { workedWith: actor.id }).rows.map((r) => r.id);
    expect(colleagues).toEqual(all('person', { workedWith: actor.id, working: [true, false] }).rows.map((r) => r.id));
    for (const other of cast) if (other.id !== actor.id) expect(colleagues).toContain(other.id);
    expect(colleagues).not.toContain(actor.id);

    const studio = g.find('studio', {}, { sort: '-released', limit: 1 }).rows[0]!;
    expect(all('film', { studioId: studio.id, stage: 'released' }).total).toBe(studio.released);
    expect(all('film', { studio: String(studio.name) }).total).toBe(all('film', { studioId: studio.id }).total);
    const series = all('franchise', { films: { min: 2 } });
    expect(series.total).toBeGreaterThan(0);
    expect(series.rows.every((r) => Number(r.films) >= 2 && typeof r.title === 'string')).toBe(true);
    expect(all('film', { franchiseId: series.rows[0]!.id }).total).toBeGreaterThanOrEqual(1);

    // Every listed field can be searched, sorted and shown.
    for (const kind of ['person', 'film', 'studio', 'franchise'] as const) {
      for (const [field, about] of Object.entries(g.findFields(kind))) {
        expect(() => g.find(kind, { [field]: about.startsWith('number') || about.startsWith('link') ? 1 : about.startsWith('yes') ? true : 'a' }, { limit: 1 }), `${kind}.${field}`).not.toThrow();
        if (!about.startsWith('link')) expect(() => g.find(kind, {}, { sort: `-${field}`, show: [field], limit: 3 }), `${kind}.${field}`).not.toThrow();
      }
    }

    // Mistakes are refused, never silently matching everything or nothing.
    expect(() => g.find('film', { quality: { min: 1 } })).toThrow(/no field "quality": use one of .*title/);
    expect(() => g.find('film', {}, { sort: '-salary' })).toThrow(/no field "salary"/);
    expect(() => g.find('film', { budget: { mn: 5 } as never })).toThrow(/not "mn"/);
    expect(() => g.find('film', { title: { min: 5 } })).toThrow(/needs a number/);
    expect(() => g.find('film', { budget: 'cheap' })).toThrow(/is a number/);
    expect(() => g.find('film', { any: [] })).toThrow(/list of criteria/);
    expect(() => g.find('planet' as never)).toThrow(/unknown kind/);
    expect(() => g.find('film', { genre: [] })).toThrow(/empty list/);
    expect(() => g.find('film', {}, { sort: ['year'] as never })).toThrow(/sort is text/);
    expect(() => g.find('film', {}, { show: 5 as never })).toThrow(/show is a list/);
    // Whatever is typed in, the answer is rows or a plain error that says why, never a crash.
    const junk: unknown[] = [null, '', 'zz', -1, 1e12, Number.NaN, true, [], [null], {}, { min: 'x' }, { max: null }, { not: null }, { not: [] }, { contains: 5 }, { exists: 'maybe' }, { toString: 1 }, [[['drama']]], { any: 1 }];
    for (const kind of ['person', 'film', 'studio', 'franchise'] as const) {
      for (const key of [...Object.keys(g.findFields(kind)), 'any', 'all', 'not', '__proto__', 'constructor']) {
        for (const value of junk) {
          try { g.find(kind, JSON.parse(`{${JSON.stringify(key)}:${JSON.stringify(value) ?? 'null'}}`), { limit: 1 }); }
          catch (e) { expect((e as Error).constructor.name, `${kind}.${key} ${JSON.stringify(value)}: ${(e as Error).message}`).toBe('Error'); }
        }
      }
    }

    // A search for someone to hire lists only those still working, whatever else is asked.
    for (const where of [{ role: 'actor' }, { role: 'actor', alive: true }, { any: [{ age: { min: 60 } }, { skill: { min: 70 } }] }]) {
      expect(all('person', where).rows.filter((r) => !living(g.state.people, Number(r.id)))).toEqual([]);
    }
    expect(all('person', { alive: false }).total).toBeGreaterThan(0);
    expect(all('person', { working: false }).total).toBeGreaterThan(0);
  }, 60_000);

  // Bug guard: the tool list is sent with every request, so what it costs is a budget.
  // 2026-12-10 (adaptations + time package): 9,000 → 9,100 for perform's new source parameter.
  // 2026-12-13 (narrative mode): 9,100 → 9,400 for story_brief, the one core tool a narrator needs.
  it('keeps the tool list small', async () => {
    const { server } = await import('../mcp/play/server.ts');
    const size = () => JSON.stringify((server.handle({ method: 'tools/list' }) as any).tools).length;
    try {
      server.lazy('');
      expect(size()).toBeLessThan(9_400);
      server.lazy('directing');
      expect(size()).toBeLessThan(13_000);
    } finally { server.enableAll(); }
  });
});

describe('an assistant can reach the whole game', () => {
  // Bug: browsing listed retired stars first, and a film cannot cast them.
  it('browses only people who can still be hired', () => {
    const g = Game.create({ seed: 7, background: 'drama_school', ambition: 'voice', size: 'small', warmupYears: 8 });
    const rows = g.findPeople('', Infinity, { role: 'actor' });
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.filter((r) => !living(g.state.people, r.id))).toEqual([]);
  });

  /** Public Game methods with no call in the play server, each with how the player gets there or why they do not. */
  const NOT_CALLED: Record<string, string> = {
    selfFinanceFilm: 'perform: it is in the action list',
    findPeople: 'find, kind person',
    findFields: 'find, fields:true',
    studioExpectations: 'find, kind studio',
    studioTendencies: 'find, kind studio',
    developProject: 'perform: it is in the action list',
    polishScript: 'perform: it is in the action list',
    attachStar: 'perform: it is in the action list',
    adminSetPlayer: 'cheat, for tests; debug_patch does this',
    adminSetStudioTrust: 'cheat, for tests; debug_patch does this',
    adopt: 'used by the debugger',
    logSize: 'bookkeeping, not part of play',
    debug: 'the debug tools reach the same thing through g.debugger',
  };

  // Bug guard: reviews, studio trust and ambition scores existed in the game with no way for an assistant to read them.
  it('every public Game method is used by the play server, or says why not', async () => {
    const { readFileSync } = await import('node:fs');
    const game = readFileSync('src/game/game.ts', 'utf-8');
    const server = readFileSync('mcp/play/server.ts', 'utf-8');
    const methods = [...game.slice(game.indexOf('export class Game')).matchAll(/^  (?:static |async )?([a-zA-Z]\w*)\(.*\{\r?$/gm)].map((m) => m[1]!).filter((m) => m !== 'constructor');
    expect(methods.length).toBeGreaterThan(30);
    const unreached = methods.filter((m) => !(m in NOT_CALLED) && !new RegExp(`(?:\\bg|Game|\\)|game\\(a\\.game_id\\))\\.${m}\\b`).test(server));
    expect(unreached).toEqual([]);
  });
});
