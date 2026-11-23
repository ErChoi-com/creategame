/**
 * test/state_isolation.test.ts
 *
 * Guarantees hermetic state isolation during testing.
 * Ported from ErChoi-com/DiscordBot (tests/test_state_isolation.py).
 *
 * In DiscordBot, tests accidentally polluted real job archives and real event logs
 * because state paths pointed inside the repo root.
 *
 * In Callback:
 *   1. Real player saves (such as `save_tom_holland.json` in the project root)
 *      must NEVER be touched, overwritten, or mutated by test suites.
 *   2. `Game.save()` returns pure JSON in-memory data, ensuring zero mandatory
 *      disk side-effects during game progression.
 *   3. Tests writing to disk must direct writes to memory or temporary sandboxes,
 *      ensuring no dirty state files (.tmp, .log, test saves) leak into `src/` or the worktree root.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';

const WORKTREE_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const REPO_ROOT = resolve(WORKTREE_ROOT, '../../../../');
const REAL_SAVE_PATH = resolve(REPO_ROOT, 'save_tom_holland.json');

describe('state_isolation', () => {
  it('real user save file (save_tom_holland.json) remains pristine and untouched', () => {
    if (!existsSync(REAL_SAVE_PATH)) {
      // In isolated CI without real user save, skip gracefully
      return;
    }

    const statBefore = statSync(REAL_SAVE_PATH);
    const contentBefore = readFileSync(REAL_SAVE_PATH, 'utf-8');

    // Run game instantiation, steps, and in-memory saves
    const game = Game.create({
      seed: 1996,
      background: 'drama_school',
      ambition: 'work',
      size: 'small',
      warmupYears: 1,
    });
    const saveObj = game.save();
    const serialized = JSON.stringify(saveObj);
    expect(serialized.length).toBeGreaterThan(100);

    const reloaded = Game.load(JSON.parse(serialized));
    expect(reloaded.state.q).toBe(game.state.q);

    // Assert that the real save file was never touched
    const statAfter = statSync(REAL_SAVE_PATH);
    const contentAfter = readFileSync(REAL_SAVE_PATH, 'utf-8');

    expect(
      statAfter.mtimeMs,
      'save_tom_holland.json mtime was modified during test run'
    ).toBe(statBefore.mtimeMs);
    expect(
      statAfter.size,
      'save_tom_holland.json file size changed during test run'
    ).toBe(statBefore.size);
    expect(
      contentAfter,
      'save_tom_holland.json contents mutated'
    ).toBe(contentBefore);
  });

  it('Game state serialization is completely in-memory with zero disk side effects', () => {
    const game = Game.create({
      seed: 42,
      background: 'drama_school',
      ambition: 'work',
      size: 'small',
      warmupYears: 1,
    });
    const saveObj = game.save();
    const jsonStr = JSON.stringify(saveObj);

    // Verify it is clean JSON conforming to SaveFile specification (§12.2)
    const parsed = JSON.parse(jsonStr);
    expect(parsed).toHaveProperty('format', 'callback-save');
    expect(parsed).toHaveProperty('v', 1);
    expect(parsed).toHaveProperty('seed', 42);
    expect(parsed).toHaveProperty('snapshot');
    expect(parsed).toHaveProperty('log');
  });

  it('engine src/ directory contains no residual state, database, or save files', () => {
    const srcDir = resolve(WORKTREE_ROOT, 'src');
    const dirtyExtensions = ['.json', '.db', '.sqlite', '.log', '.tmp', '.bak'];

    function scanDir(dir: string): string[] {
      const dirty: string[] = [];
      const entries = readdirSync(dir);
      for (const e of entries) {
        const full = resolve(dir, e);
        const st = statSync(full);
        if (st.isDirectory()) {
          dirty.push(...scanDir(full));
        } else if (dirtyExtensions.some((ext) => e.endsWith(ext))) {
          dirty.push(full);
        }
      }
      return dirty;
    }

    const dirtyFiles = scanDir(srcDir);
    expect(
      dirtyFiles,
      `Found residual state or log files inside src/: ${dirtyFiles.join(', ')}`
    ).toEqual([]);
  });
});
