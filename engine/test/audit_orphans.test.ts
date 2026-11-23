/**
 * test/audit_orphans.test.ts
 *
 * Hermetic test suite for the orphan capability auditor.
 * Ported from ErChoi-com/DiscordBot (tests/test_audit_orphans.py).
 *
 * Tests the audit against the exact regressions documented in the DiscordBot suite:
 *   - The audit must survive being written about: writing a function name in a comment
 *     or docstring must NOT count as a caller.
 *   - Comments above defs must require a non-empty explanation, not just a bare tag.
 *   - Contiguous comment blocks and decorators must be respected.
 *   - Multi-module calling vs internal module usage vs private functions.
 */

import { describe, expect, it } from 'vitest';
import {
  findOrphans,
  getExcusedReason,
  REPO_ROOT,
} from '../tools/audit_orphans';

const SRC = `${REPO_ROOT}/src/fake_module.ts`;
const OTHER = `${REPO_ROOT}/src/other_module.ts`;

function names(sources: Record<string, string>): string[] {
  return findOrphans(sources, REPO_ROOT).map((o) => o.name);
}

describe('audit_orphans', () => {
  describe('the basic question', () => {
    it('a function nothing calls is reported', () => {
      const sources = {
        [SRC]: 'export function widget() {\n  return 1;\n}\n',
      };
      expect(names(sources)).toEqual(['widget']);
    });

    it('a function called from another module is not reported', () => {
      const sources = {
        [SRC]: 'export function widget() {\n  return 1;\n}\n',
        [OTHER]: "import { widget } from './fake_module';\n\nwidget();\n",
      };
      expect(names(sources)).toEqual([]);
    });

    it('a function used only inside its own module is not reported', () => {
      const sources = {
        [SRC]: 'export function helper() {\n  return 1;\n}\n\nexport function top() {\n  return helper();\n}\n',
      };
      expect(names(sources)).toEqual(['top']);
    });

    it('private functions (_ prefix) are not reported', () => {
      const sources = {
        [SRC]: 'function _internal() {\n  return 1;\n}\n',
      };
      expect(names(sources)).toEqual([]);
    });

    it('class declarations nothing references are reported', () => {
      const sources = {
        [SRC]: 'export class UnusedService {\n  execute() {}\n}\n',
      };
      expect(names(sources)).toEqual(['UnusedService']);
    });

    it('const arrow function declarations nothing references are reported', () => {
      const sources = {
        [SRC]: 'export const calculateQuote = () => 42;\n',
      };
      expect(names(sources)).toEqual(['calculateQuote']);
    });
  });

  describe('regressions that made the tool lie', () => {
    it('a comment mentioning the name does not count as a caller', () => {
      // The bug the tool shipped with: writing "// widget is unused" made widget stop being reported
      const sources = {
        [SRC]: 'export function widget() {\n  return 1;\n}\n',
        [OTHER]: '// widget is unwired on purpose, see the note there\n',
      };
      expect(names(sources)).toEqual(['widget']);
    });

    it('a JSDoc docstring mentioning the name does not count as a caller', () => {
      const sources = {
        [SRC]: '/** This module owns widget. */\nexport function widget() {\n  return 1;\n}\n',
      };
      expect(names(sources)).toEqual(['widget']);
    });

    it('the orphans own explanation does not silence the next one', () => {
      // Two orphans, one documented and one not. The documented one's note names the other.
      const source =
        '// orphan-ok: kept beside releaseSlot, which nothing calls either\n' +
        'export function acquireSlot() {\n  return 1;\n}\n\n' +
        'export function releaseSlot() {\n  return 2;\n}\n';
      expect(names({ [SRC]: source })).toEqual(['releaseSlot']);
    });

    it('a name dispatched by string counts as used', () => {
      // obj['handler']() or dispatch('handler') is a real caller
      const sources = {
        [SRC]: 'export function handler() {\n  return 1;\n}\n',
        [OTHER]: "import * as m from './fake_module';\n\nconst fn = m['handler'];\n",
      };
      expect(names(sources)).toEqual([]);
    });
  });

  describe('the marker', () => {
    it('a marker on the line immediately above excuses it', () => {
      const source = '// orphan-ok: kept for CLI interface\nexport function widget() {\n  return 1;\n}\n';
      expect(names({ [SRC]: source })).toEqual([]);
    });

    it('a marker at the top of a long comment block still excuses it', () => {
      const padding = Array.from({ length: 8 }, (_, i) => `// padding line ${i}\n`).join('');
      const source =
        '// orphan-ok: the last caller was deliberately removed\n' +
        padding +
        'export function widget() {\n  return 1;\n}\n';
      expect(names({ [SRC]: source })).toEqual([]);
    });

    it('a marker above a decorator still excuses it', () => {
      const source =
        '// orphan-ok: registered by reflection\n' +
        '@injectable()\n' +
        'export function widget() {\n  return 1;\n}\n';
      expect(names({ [SRC]: source })).toEqual([]);
    });

    it('a comment block without the marker does not excuse it', () => {
      const source =
        '// this one is fine honestly\n// nothing to see\nexport function widget() {\n  return 1;\n}\n';
      expect(names({ [SRC]: source })).toEqual(['widget']);
    });

    it('a marker further up the file does not excuse an unrelated function', () => {
      const source =
        '// orphan-ok: this is about excused\n' +
        'export function excused() {\n  return 1;\n}\n\n' +
        'export function widget() {\n  return 2;\n}\n';
      expect(names({ [SRC]: source })).toEqual(['widget']);
    });

    it('the reason is required, not just the marker word', () => {
      expect(names({ [SRC]: '// orphan-ok\nexport function widget() {\n  return 1;\n}\n' })).toEqual(['widget']);
      expect(names({ [SRC]: '// orphan-ok:\nexport function widget() {\n  return 1;\n}\n' })).toEqual(['widget']);
      expect(names({ [SRC]: '// orphan-ok:   \nexport function widget() {\n  return 1;\n}\n' })).toEqual(['widget']);
    });

    it('the colon is optional but the reason is not', () => {
      const source = '// orphan-ok kept for future CLI\nexport function widget() {\n  return 1;\n}\n';
      expect(names({ [SRC]: source })).toEqual([]);
    });

    it('a word that merely starts with the marker is not one', () => {
      const source = '// orphan-okay whatever\nexport function widget() {\n  return 1;\n}\n';
      expect(names({ [SRC]: source })).toEqual(['widget']);
    });

    it('supports block comment syntax /* orphan-ok: <reason> */', () => {
      const source = '/* orphan-ok: needed for browser runtime */\nexport function widget() {\n  return 1;\n}\n';
      expect(names({ [SRC]: source })).toEqual([]);
    });
  });

  describe('robustness', () => {
    it('a file with invalid syntax does not crash the audit', () => {
      const sources = {
        [`${REPO_ROOT}/src/broken.ts`]: 'export function ((( {\n',
        [SRC]: 'export function widget() {\n  return 1;\n}\n',
      };
      expect(names(sources)).toEqual(['widget']);
    });

    it('findings are sorted deterministically so reports are diffable', () => {
      const sources = {
        [OTHER]: 'export function zeta() { return 1; }\n',
        [SRC]: 'export function alpha() { return 1; }\n',
      };
      const found = findOrphans(sources, REPO_ROOT);
      const namesList = found.map((f) => f.name);
      expect(namesList).toEqual(['alpha', 'zeta']);
    });
  });

  describe('cli and exit codes', () => {
    it('returns 0 when clean', () => {
      const sources = {
        [SRC]: 'export function helper() { return 1; }\nexport function top() { return helper(); }\n',
        [OTHER]: "import { top } from './fake_module';\ntop();\n",
      };
      const found = findOrphans(sources, REPO_ROOT);
      expect(found.length).toBe(0);
    });

    it('reason parser extracts the precise explanation', () => {
      const text = '// orphan-ok: custom engine hook for mcp inspector\nexport function inspect() {}';
      expect(getExcusedReason(text, 2)).toBe('custom engine hook for mcp inspector');
    });
  });
});
