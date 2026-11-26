/**
 * design/open-calendar-redesign.md §12.2 — the playing server keeps each game in its own folder:
 * every change is saved there, snapshots with it, and nothing is written when storage is off.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { handle, useGameFolders } from '../mcp/server.ts';

const root = mkdtempSync(join(tmpdir(), 'callback-games-'));
afterAll(() => { useGameFolders(null); rmSync(root, { recursive: true, force: true }); });

function call(name: string, args: Record<string, unknown> = {}): any {
  const out = handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) as any;
  const text = out.content[0].text as string;
  if (out.isError) throw new Error(text);
  return JSON.parse(text);
}
const start = () => call('new_game', { background: 'drama_school', ambition: 'work', size: 'small', seed: 7 });

describe('game folders', () => {
  it('writes nothing while storage is off', () => {
    const made = start();
    expect(made.folder).toBeUndefined();
    call('close_game', { game_id: made.game_id });
    expect(readdirSync(root)).toEqual([]);
  }, 60000);

  it('saves every change, keeps snapshots with the game and reopens both', () => {
    useGameFolders(root);
    const made = start();
    expect(existsSync(join(made.folder, 'game.db'))).toBe(true);
    call('debug_snapshot', { game_id: made.game_id, action: 'save', name: 'start' });
    expect(existsSync(join(made.folder, 'snapshots', 'start.db'))).toBe(true);
    call('set_stance', { game_id: made.game_id, stance: 'low' });
    call('advance', { game_id: made.game_id });
    const moved = call('history', { game_id: made.game_id, view: 'events', limit: 1 }).total;
    expect(() => call('load_game', { path: made.folder })).toThrow(/already open/);
    call('close_game', { game_id: made.game_id });

    const again = call('load_game', { path: made.folder });
    expect(again.folder.toLowerCase()).toBe(made.folder.toLowerCase());
    expect(again.stance.key ?? again.stance).toBe('low');
    expect(call('history', { game_id: again.game_id, view: 'events', limit: 1 }).total).toBe(moved);
    expect(call('debug_snapshot', { game_id: again.game_id, action: 'list' }).snapshots.map((s: any) => s.name)).toEqual(['start']);
    expect(call('debug_snapshot', { game_id: again.game_id, action: 'diff', name: 'start', name_b: 'live' }).eventsEmittedDelta).toBeGreaterThan(0);
    call('debug_snapshot', { game_id: again.game_id, action: 'restore', name: 'start' });
    const back = call('history', { game_id: again.game_id, view: 'events', limit: 1 }).total;
    expect(back).toBeLessThan(moved);
    call('close_game', { game_id: again.game_id });

    const third = call('load_game', { path: made.folder });
    expect(call('history', { game_id: third.game_id, view: 'events', limit: 1 }).total).toBe(back);
    call('close_game', { game_id: third.game_id });
    expect(call('list_games').map((f: any) => f.folder.toLowerCase())).toContain(made.folder.toLowerCase());
  }, 120000);

  it('gives an imported JSON save a folder of its own', () => {
    useGameFolders(root);
    const made = start();
    const file = join(root, 'export.json');
    call('save_game', { game_id: made.game_id, path: file });
    const copy = call('load_game', { path: file });
    expect(copy.folder).not.toBe(made.folder);
    expect(existsSync(join(copy.folder, 'game.db'))).toBe(true);
    for (const id of [made.game_id, copy.game_id]) call('close_game', { game_id: id });
  }, 60000);
});
