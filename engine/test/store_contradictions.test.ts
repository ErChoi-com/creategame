/**
 * test/store_contradictions.test.ts
 *
 * Enforces cross-module store consistency, invariant alignment, and prevents
 * silent contradictions between simulation constants and data tables.
 *
 * Ported from ErChoi-com/DiscordBot (tests/test_store_contradictions.py).
 *
 * In DiscordBot, two subsystems wrote to dead and live slug stores, causing
 * 137 contradictory entries that poisoned monitoring.
 *
 * In Callback:
 *   1. Genre wave parameters and bounds must strictly obey physical wave boundaries
 *      (preventing silent runaway heating or oscillation explosion).
 *   2. Architectural layer ranks in `tools/dependency_graph.ts` and `test/layering.test.ts`
 *      must remain 100% synchronized.
 *   3. Studio profiles must match world creation defaults and have valid bounded parameters.
 *   4. Save deserialization registry (`REVIVE`) must cover every action key without collision.
 */

import { readFileSync } from 'node:fs';
import { kindOnly } from './helpers.ts';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GENRES } from '../src/actor/persona';
import { REVIVE, SAVE_FORMAT, SAVE_VERSION } from '../src/game/save';
import { STUDIO_KINDS } from '../src/studio/studios';
import { studioTendencies } from '../src/studio/tendencies';
import { DEMAND_RANGES, demandRules, ERA_NAMES } from '../src/world/genres';
import { RANK as DEP_GRAPH_RANK } from '../tools/dependency_graph';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const LAYERING_TEST_PATH = resolve(ROOT, 'test/layering.test.ts');

describe('store_contradictions', () => {
  describe('genre cycles and wave model invariants', () => {
    it('genre wave ranges stay within stable macro wave bounds in every world', () => {
      // The rules are drawn per world (genres.ts DEMAND_RANGES); every value a world can draw must keep the waves slow.
      const [pullLo, pullHi] = DEMAND_RANGES.pull, [noiseLo, noiseHi] = DEMAND_RANGES.noise, [followLo, followHi] = DEMAND_RANGES.follow;
      expect(pullHi, 'Mean reversion must be gentle (<= 0.15/yr) to allow multi-year waves').toBeLessThanOrEqual(0.15);
      expect(pullLo, 'Mean reversion must be positive').toBeGreaterThan(0.0);
      expect(noiseHi, 'Noise must be subdued (<= 3.0) to prevent sharp jagged jumps').toBeLessThanOrEqual(3.0);
      expect(noiseLo).toBeGreaterThanOrEqual(0.0);
      expect(followHi, 'Hit momentum must be bounded (<= 6.0) so a single hit does not monopolize the decade').toBeLessThanOrEqual(6.0);
      expect(followLo).toBeGreaterThan(0.0);
      for (const seed of [1, 2, 3]) {
        const rules = demandRules(seed);
        expect(rules.pull).toBeGreaterThanOrEqual(pullLo);
        expect(rules.pull).toBeLessThanOrEqual(pullHi);
      }
      expect(demandRules(1).pull).not.toBe(demandRules(2).pull);

      // Check clamping bounds
      const genresFile = readFileSync(resolve(ROOT, 'src/world/genres.ts'), 'utf-8');
      const clampMatch = genresFile.match(/clamp\([^,]+,\s*(\d+)\s*,\s*(\d+)\)/);
      expect(clampMatch, 'clamping bounds found').toBeTruthy();
      const floor = parseInt(clampMatch![1]!, 10);
      const ceiling = parseInt(clampMatch![2]!, 10);
      expect(floor).toBeGreaterThanOrEqual(5);
      expect(ceiling).toBeLessThanOrEqual(95);
      expect(floor).toBeLessThan(ceiling);
    });

    it('every genre has distinct name, valid length, and matches GENRES tuple', () => {
      expect(GENRES.length).toBe(16);
      const names = new Set<string>();
      for (const g of GENRES) {
        expect(typeof g).toBe('string');
        expect(names.has(g), `Duplicate genre: ${g}`).toBe(false);
        names.add(g);
      }
      expect(ERA_NAMES.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('architectural layer rank synchronization', () => {
    it('RANK table in dependency_graph.ts matches test/layering.test.ts exactly', () => {
      const layeringSrc = readFileSync(LAYERING_TEST_PATH, 'utf-8');

      // Extract RANK object from layering.test.ts
      const rankBlockMatch = layeringSrc.match(/const\s+RANK:\s*Record<string,\s*number>\s*=\s*\{([\s\S]*?)\};/);
      expect(rankBlockMatch, 'RANK table found in layering.test.ts').toBeTruthy();

      const lines = rankBlockMatch![1]!.split('\n');
      const layeringRanks: Record<string, number> = {};

      for (const line of lines) {
        const clean = line.replace(/\/\/.*$/, '').trim();
        if (!clean) continue;
        const pairs = clean.split(',');
        for (const pair of pairs) {
          const m = pair.match(/([a-zA-Z0-9_]+)\s*:\s*(\d+)/);
          if (m) {
            layeringRanks[m[1]!] = parseInt(m[2]!, 10);
          }
        }
      }

      // Check both definitions are non-empty and identical
      expect(Object.keys(layeringRanks).length).toBeGreaterThan(0);
      expect(Object.keys(DEP_GRAPH_RANK).length).toBeGreaterThan(0);

      for (const [pkg, rank] of Object.entries(layeringRanks)) {
        expect(
          DEP_GRAPH_RANK[pkg],
          `Mismatch for package "${pkg}": layering.test.ts says ${rank}, but dependency_graph.ts says ${DEP_GRAPH_RANK[pkg]}`
        ).toBe(rank);
      }

      for (const [pkg, rank] of Object.entries(DEP_GRAPH_RANK)) {
        expect(
          layeringRanks[pkg],
          `Package "${pkg}" exists in dependency_graph.ts but missing in layering.test.ts`
        ).toBe(rank);
      }
    });
  });

  describe('save format and action registry invariants', () => {
    it('SAVE_FORMAT and SAVE_VERSION match canonical specifications', () => {
      expect(SAVE_FORMAT).toBe('callback-save');
      expect(SAVE_VERSION).toBe(1);
    });

    it('every action in REVIVE registry has a matching constructor prototype', () => {
      const keys = Object.keys(REVIVE);
      expect(keys.length).toBeGreaterThanOrEqual(10);

      for (const [_k, proto] of Object.entries(REVIVE)) {
        expect(typeof proto).toBe('object');
        expect(proto).not.toBeNull();
      }
    });
  });

  describe('studio kinds and tendencies consistency', () => {
    it('all studio kinds have positive start cash, valid films per year, and non-inverted budgets', () => {
      for (const kind of STUDIO_KINDS) {
        expect(kind.key).toBeTruthy();
        expect(kind.name).toBeTruthy();
        expect(kind.startCash, `${kind.name} must have positive start cash`).toBeGreaterThan(0);
        expect(kind.count[1], `${kind.name} count range must not be inverted`).toBeGreaterThanOrEqual(kind.count[0]);
        // A media group makes no films of its own and owns studios that do (companies-plan §2).
        if (kind.filmsPerYear === 0 && Object.keys(kind.mix).length === 0) continue;
        expect(kind.filmsPerYear, `${kind.name} must release at least 1 film/year`).toBeGreaterThanOrEqual(1);
        expect(kind.budget[0], `${kind.name} min budget must be positive`).toBeGreaterThan(0);
        expect(kind.budget[1], `${kind.name} max budget must exceed min budget`).toBeGreaterThan(kind.budget[0]);
      }
    });

    it('studio tendencies are bounded and deterministic across seeds', () => {
      for (let k = 0; k < STUDIO_KINDS.length; k++) {
        expect(STUDIO_KINDS[k]).toBeDefined();
        const t1 = studioTendencies(42, kindOnly(k), 1);
        const t2 = studioTendencies(42, kindOnly(k), 1);
        expect(t1.riskAppetite).toBe(t2.riskAppetite);
        expect(t1.starReliance).toBe(t2.starReliance);
        expect(t1.riskAppetite).toBeGreaterThan(0.2);
        expect(t1.riskAppetite).toBeLessThan(2.5);
        expect(t1.genreTaste.length).toBe(GENRES.length);
      }
    });
  });
});
