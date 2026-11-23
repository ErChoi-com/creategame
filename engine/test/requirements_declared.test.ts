/**
 * test/requirements_declared.test.ts
 *
 * Scans all source, tools, and script files to ensure all imports are valid,
 * hermetic, and explicitly declared in package.json.
 *
 * Ported from ErChoi-com/DiscordBot (tests/test_requirements_declared.py).
 *
 * In DiscordBot, every third-party import had to be declared in requirements.txt.
 * In Callback:
 *   1. `src/` (the simulation engine) must be 100% dependency-free: no third-party
 *      dependencies and no node:* builtins (so the engine runs universally in browser,
 *      Node, web workers, and mobile).
 *   2. `tools/` and `scripts/` may import Node built-ins or third-party packages,
 *      but every third-party package MUST be explicitly declared in `package.json`
 *      under `dependencies` or `devDependencies`.
 *   3. No invisible dependencies: prevents packages that happen to be installed
 *      locally or globally from silently passing.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PACKAGE_JSON_PATH = resolve(ROOT, 'package.json');
const SRC_DIR = resolve(ROOT, 'src');
const TOOLS_DIR = resolve(ROOT, 'tools');
const SCRIPTS_DIR = resolve(ROOT, 'scripts');

function walk(dir: string, ext = '.ts'): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p, ext) : p.endsWith(ext) ? [p] : [];
  });
}

function getDeclaredPackages(): Set<string> {
  const pkgJson = JSON.parse(readFileSync(PACKAGE_JSON_PATH, 'utf-8'));
  const declared = new Set<string>();
  if (pkgJson.dependencies) {
    for (const k of Object.keys(pkgJson.dependencies)) declared.add(k);
  }
  if (pkgJson.devDependencies) {
    for (const k of Object.keys(pkgJson.devDependencies)) declared.add(k);
  }
  return declared;
}

function extractImports(filePath: string, text: string): string[] {
  const sourceFile = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ false
  );
  const imports: string[] = [];

  for (const stmt of sourceFile.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      imports.push(stmt.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(stmt) &&
      stmt.moduleSpecifier &&
      ts.isStringLiteral(stmt.moduleSpecifier)
    ) {
      imports.push(stmt.moduleSpecifier.text);
    }
  }

  // Also catch dynamic import('...') calls
  const dynamicRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = dynamicRegex.exec(text)) !== null) {
    if (m[1]) imports.push(m[1]);
  }

  return imports;
}

const NODE_BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((m: string) => `node:${m}`),
  'node:test',
]);

describe('requirements_declared', () => {
  it('package.json exists and contains required meta fields', () => {
    expect(existsSync(PACKAGE_JSON_PATH)).toBe(true);
    const pkg = JSON.parse(readFileSync(PACKAGE_JSON_PATH, 'utf-8'));
    expect(pkg.name).toBe('callback-engine');
    expect(pkg.scripts).toHaveProperty('test');
    expect(pkg.scripts).toHaveProperty('dep-graph');
    expect(pkg.devDependencies).toHaveProperty('typescript');
    expect(pkg.devDependencies).toHaveProperty('vitest');
  });

  it('engine src/ is 100% dependency-free (no third-party packages, no node builtins)', () => {
    const srcFiles = walk(SRC_DIR);
    expect(srcFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const file of srcFiles) {
      const text = readFileSync(file, 'utf-8');
      const imports = extractImports(file, text);

      for (const specifier of imports) {
        // Specifier must be relative: start with ./ or ../
        if (!specifier.startsWith('.')) {
          violations.push(`${file}: illegal external import "${specifier}"`);
        }
      }
    }

    expect(
      violations,
      'Callback engine core in src/ must be 100% dependency-free and platform-agnostic'
    ).toEqual([]);
  });

  it('tools and scripts only import declared packages or standard node modules', () => {
    const toolAndScriptFiles = [...walk(TOOLS_DIR), ...walk(SCRIPTS_DIR)];
    const declaredPackages = getDeclaredPackages();
    const undeclared: string[] = [];

    for (const file of toolAndScriptFiles) {
      const text = readFileSync(file, 'utf-8');
      const imports = extractImports(file, text);

      for (const spec of imports) {
        if (spec.startsWith('.')) continue; // Local relative import
        if (NODE_BUILTINS.has(spec)) continue; // Node standard library

        // Extract base package name (e.g. '@types/node' or 'typescript')
        const parts = spec.split('/');
        const pkgName = spec.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]!;

        if (!declaredPackages.has(pkgName)) {
          undeclared.push(`${file} imports undeclared package "${pkgName}"`);
        }
      }
    }

    expect(
      undeclared,
      'Every external package used by tools/scripts must be declared in package.json'
    ).toEqual([]);
  });
});
