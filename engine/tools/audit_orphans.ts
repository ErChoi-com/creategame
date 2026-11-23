/**
 * tools/audit_orphans.ts
 *
 * Scans the codebase using TypeScript's AST to find public functions, methods,
 * classes, and capabilities that exist but nothing anywhere in the codebase calls.
 *
 * Ported from ErChoi-com/DiscordBot (scripts/audit_orphans.py).
 *
 * Core principles:
 *   1. Tests do NOT count as callers. A function exercised only by its own test
 *      is an orphan.
 *   2. Comments, JSDocs, and docstrings mentioning the name do NOT count as callers.
 *   3. Helpers used only within their own file are fine (not an orphan).
 *   4. Deliberate orphans (e.g. MCP actions, CLI entry points, public API exports)
 *      can be excused with a contiguous `// orphan-ok: <reason>` comment immediately
 *      above the declaration. The reason is strictly mandatory.
 *
 * Usage:
 *   npx vite-node tools/audit_orphans.ts         # report findings, exit 1 if any unexcused
 *   npx vite-node tools/audit_orphans.ts --list  # report findings, exit 0
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const SOURCE_DIRS = ['src'];

// Marker regex: "// orphan-ok: <reason>", "/* orphan-ok: <reason> */", or "# orphan-ok: <reason>"
// The reason must have at least one non-whitespace character.
export const ORPHAN_OK_REGEX = /(?:\/\/|\/\*|\*|#)\s*orphan-ok[:\s]\s*(\S.*)/i;

export interface OrphanFinding {
  location: string;
  name: string;
  line: number;
}

export function cleanPath(p: string): string {
  return p.replace(/\\/g, '/');
}

/**
 * Collect all TypeScript source files under SOURCE_DIRS in the repo.
 */
export function defaultSources(root: string = REPO_ROOT, dirs: string[] = SOURCE_DIRS): Record<string, string> {
  const sources: Record<string, string> = {};
  for (const d of dirs) {
    const dirPath = resolve(root, d);
    try {
      const files = walkDir(dirPath, ['.ts', '.mts']);
      for (const f of files) {
        try {
          sources[f] = readFileSync(f, 'utf-8');
        } catch {
          // Ignore unreadable files
        }
      }
    } catch {
      // Directory doesn't exist
    }
  }
  return sources;
}

function walkDir(dir: string, extensions: string[]): string[] {
  let results: string[] = [];
  const entries = readdirSync(dir);
  for (const entry of entries) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results = results.concat(walkDir(full, extensions));
    } else if (extensions.some((ext) => full.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

/**
 * Inspect contiguous comments above a declaration line (1-indexed) to see if an
 * `// orphan-ok: <reason>` marker is present.
 */
export function getExcusedReason(text: string, lineno: number): string | null {
  const lines = text.split(/\r?\n/);
  let i = lineno - 2; // 0-indexed line above the declaration
  while (i >= 0) {
    const stripped = lines[i]?.trim() ?? '';
    if (
      stripped.startsWith('//') ||
      stripped.startsWith('/*') ||
      stripped.startsWith('*') ||
      stripped.startsWith('#')
    ) {
      const m = ORPHAN_OK_REGEX.exec(stripped);
      if (m && m[1]) {
        const reason = m[1].replace(/\*\/$/, '').trim();
        if (reason.length > 0) {
          return reason;
        }
      }
    } else if (stripped.startsWith('@') || stripped === '' || stripped === '*/') {
      // Pass through decorators, empty lines, or comment closing brackets
    } else {
      break;
    }
    i--;
  }
  return null;
}

export interface DeclaredCapability {
  name: string;
  line: number;
  node: ts.Node;
}

/**
 * Extract public/exported capabilities (functions, classes, const function expressions)
 * from a parsed TypeScript AST. Names beginning with `_` are considered private and skipped.
 */
export function getPublicCapabilities(sourceFile: ts.SourceFile): DeclaredCapability[] {
  const items: DeclaredCapability[] = [];

  for (const stmt of sourceFile.statements) {
    // 1. Function declaration: function foo() {} or export function foo() {}
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      const name = stmt.name.text?.trim() ?? '';
      if (name.length > 0 && !name.startsWith('_')) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile));
        items.push({ name, line: line + 1, node: stmt.name });
      }
    }
    // 2. Class declaration: class Foo {} or export class Foo {}
    else if (ts.isClassDeclaration(stmt) && stmt.name) {
      const name = stmt.name.text?.trim() ?? '';
      if (name.length > 0 && !name.startsWith('_')) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile));
        items.push({ name, line: line + 1, node: stmt.name });
      }
    }
    // 3. Variable statements: const foo = () => {} or export const foo = function() {}
    else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          const name = decl.name.text?.trim() ?? '';
          if (name.length > 0 && !name.startsWith('_')) {
            const init = decl.initializer;
            // Only audit functional capabilities/constructors
            if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
              const { line } = sourceFile.getLineAndCharacterOfPosition(decl.getStart(sourceFile));
              items.push({ name, line: line + 1, node: decl.name });
            }
          }
        }
      }
    }
  }

  return items;
}

/**
 * Traverse the AST and collect all referenced names, excluding definition name nodes themselves.
 * Comments and docstrings are trivia and automatically omitted by TypeScript AST traversal.
 */
export function getReferencedNames(
  sourceFile: ts.SourceFile,
  declaredNodesInFile: Set<ts.Node>
): Map<string, number> {
  const used = new Map<string, number>();

  function add(name: string) {
    if (!name) return;
    used.set(name, (used.get(name) || 0) + 1);
  }

  function visit(node: ts.Node) {
    // 1. Identifier references
    if (ts.isIdentifier(node)) {
      if (!declaredNodesInFile.has(node)) {
        add(node.text);
      }
    }
    // 2. Property accesses (e.g. obj.myFunction)
    else if (ts.isPropertyAccessExpression(node)) {
      add(node.name.text);
    }
    // 3. String literals (e.g. dynamic dispatch obj['myFunction'])
    else if (ts.isStringLiteral(node)) {
      const val = node.text.trim();
      if (val) add(val);
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return used;
}

/**
 * Audit orphans across given sources or the default codebase.
 */
export function findOrphans(
  sources?: Record<string, string>,
  root: string = REPO_ROOT
): OrphanFinding[] {
  const sourceMap = sources ?? defaultSources(root);
  const parsedFiles: Map<string, { sourceFile: ts.SourceFile; caps: DeclaredCapability[] }> = new Map();
  const globalReferences = new Map<string, number>();

  // Pass 1: Parse and find declarations
  for (const [filePath, content] of Object.entries(sourceMap)) {
    try {
      const sourceFile = ts.createSourceFile(
        filePath,
        content,
        ts.ScriptTarget.Latest,
        /* setParentNodes */ true
      );
      const caps = getPublicCapabilities(sourceFile);
      parsedFiles.set(filePath, { sourceFile, caps });

      const declaredNodes = new Set<ts.Node>(caps.map((c) => c.node));
      const refs = getReferencedNames(sourceFile, declaredNodes);
      for (const [name, count] of refs.entries()) {
        globalReferences.set(name, (globalReferences.get(name) || 0) + count);
      }
    } catch {
      // Syntax errors in individual files do not abort the audit
      continue;
    }
  }

  // Pass 2: Identify unreferenced, unexcused capabilities
  const orphans: OrphanFinding[] = [];

  for (const [filePath, { caps }] of parsedFiles.entries()) {
    const content = sourceMap[filePath] as string;
    const rel = cleanPath(relative(root, filePath));

    for (const cap of caps) {
      const callCount = globalReferences.get(cap.name) || 0;
      if (callCount === 0) {
        const excusedReason = getExcusedReason(content, cap.line);
        if (!excusedReason) {
          orphans.push({
            location: rel,
            name: cap.name,
            line: cap.line,
          });
        }
      }
    }
  }

  // Sorted deterministically by location and line
  orphans.sort((a, b) => {
    if (a.location !== b.location) return a.location.localeCompare(b.location);
    if (a.line !== b.line) return a.line - b.line;
    return a.name.localeCompare(b.name);
  });

  return orphans;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const listOnly = argv.includes('--list') || process.argv.includes('--list');
  const orphans = findOrphans();

  if (orphans.length === 0) {
    console.log('[orphans] none — every public capability has a caller or justified marker');
    return 0;
  }

  console.log(`[orphans] ${orphans.length} public capability(ies) nothing calls:`);
  for (const o of orphans) {
    console.log(`  ${o.location}:${o.line} ${o.name}`);
  }
  console.log('\nEither wire it up, delete it, or record why it is deliberate with');
  console.log('an `// orphan-ok: <reason>` comment on the line immediately above its declaration.');

  return listOnly ? 0 : 1;
}

// Auto-run if executed directly as a script (and not under vitest)
if (!process.env.VITEST) {
  process.exit(main());
}
