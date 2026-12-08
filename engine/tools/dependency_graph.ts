/**
 * tools/dependency_graph.ts
 *
 * Scans the Callback engine codebase and builds the canonical two-file directed graph:
 *   1. nodes.csv — one row per module (id, label, package, layer_rank, subsystem, out_degree, in_degree, total_degree, tests, file, design_citation)
 *   2. edges.csv — one row per directed import (source, target, relationship, is_cross_package, source_rank, target_rank, import_specifier)
 *
 * Additional Features:
 *   - Cycle Detection: Guarantees strict Directed Acyclic Graph (DAG) layering.
 *   - Test Association: Maps every source module to its covering test files in test/.
 *   - Impact Analysis CLI: --impact=<module> prints cascading blast radius and tests to run.
 *   - Mermaid Export: Generates architecture.mermaid for visual diagrams.
 *
 * Usage:
 *   npm run dep-graph
 *   npx vite-node tools/dependency_graph.ts --impact=world/genres
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RANK: Record<string, number> = {
  core: 0,
  actor: 1,
  director: 1,
  contacts: 2,
  leverage: 2,
  life: 2,
  awards: 2,
  world: 2,
  studio: 2,
  genre: 2,
  story: 2,
  game: 3,
};

export interface DependencyEdge {
  source: string;
  target: string;
  relationship: 'internal_package' | 'layer_down' | 'same_rank' | 'layer_up_violation';
  isCrossPackage: boolean;
  sourceRank: number;
  targetRank: number;
  importSpecifier: string;
}

export interface ModuleNode {
  id: string;
  label: string;
  package: string;
  layerRank: number;
  subsystem: string;
  outDegree: number;
  inDegree: number;
  totalDegree: number;
  tests: string[];
  file: string;
  designCitation: string;
}

const SRC = resolve(fileURLToPath(new URL('../src', import.meta.url)));
const TEST_DIR = resolve(fileURLToPath(new URL('../test', import.meta.url)));

function getFiles(dir: string, ext = '.ts'): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? getFiles(p, ext) : p.endsWith(ext) ? [p] : [];
  });
}

function cleanPath(p: string): string {
  return p.replace(/\\/g, '/');
}

function inferSubsystem(modulePath: string, text: string): string {
  if (modulePath.includes('genres') || modulePath.includes('genreHeat') || text.includes('nextHeat') || text.includes('turnEra')) {
    return 'genre_cycle';
  }
  if (modulePath.startsWith('core/')) return 'core_foundation';
  if (modulePath.startsWith('director/')) return 'director_auteur';
  if (modulePath.startsWith('actor/standing')) return 'standing_engine';
  if (modulePath.startsWith('actor/')) return 'actor_mechanics';
  if (modulePath.startsWith('awards/')) return 'awards_campaigns';
  if (modulePath.startsWith('leverage/')) return 'leverage_negotiation';
  if (modulePath.startsWith('life/')) return 'life_finances';
  if (modulePath.startsWith('contacts/')) return 'contacts_network';
  if (modulePath.startsWith('studio/')) return 'studio_slates';
  if (modulePath.startsWith('story/')) return 'story_layer';
  if (modulePath.startsWith('game/market') || modulePath.startsWith('game/production')) return 'market_production';
  if (modulePath.startsWith('game/debugger')) return 'debugger_introspection';
  if (modulePath.startsWith('game/')) return 'game_orchestration';
  return 'general';
}

function extractCitation(text: string): string {
  const m = text.match(/design\/[^\s\*\)]+|world-sim[^\s\*\)]+|part-\d\d[^\s\*\)]+|§[\d\.]+/);
  return m ? m[0].replace(/['",]/g, '') : 'unspecified';
}

/** Scans test/ files to map which tests import or reference which source modules. */
function buildTestMap(): Map<string, string[]> {
  const testMap = new Map<string, string[]>();
  const testFiles = getFiles(TEST_DIR);

  for (const tf of testFiles) {
    const testRel = cleanPath(relative(TEST_DIR, tf));
    const content = readFileSync(tf, 'utf-8');
    const importRegex = /(?:import|from)\s+['"](\.[^'"]+)['"]/g;
    let match: RegExpExecArray | null;

    while ((match = importRegex.exec(content)) !== null) {
      const impPath = match[1]!;
      const resolved = cleanPath(relative(SRC, resolve(join(tf, '..', impPath))));
      if (!resolved.startsWith('..')) {
        const mod = resolved.replace(/\.ts$/, '');
        const list = testMap.get(mod) ?? [];
        if (!list.includes(testRel)) list.push(testRel);
        testMap.set(mod, list);
      }
    }
  }

  return testMap;
}

export function buildDependencyGraph(): { nodes: ModuleNode[]; edges: DependencyEdge[]; cycles: string[][] } {
  const allFiles = getFiles(SRC);
  const edges: DependencyEdge[] = [];
  const inDegreeMap = new Map<string, number>();
  const outDegreeMap = new Map<string, number>();
  const testMap = buildTestMap();

  for (const f of allFiles) {
    const rel = cleanPath(relative(SRC, f));
    const mod = rel.replace(/\.ts$/, '');
    inDegreeMap.set(mod, 0);
    outDegreeMap.set(mod, 0);
  }

  for (const f of allFiles) {
    const relSource = cleanPath(relative(SRC, f));
    const srcMod = relSource.replace(/\.ts$/, '');
    const srcPkg = relSource.split('/')[0]!;
    const srcRank = RANK[srcPkg] ?? -1;
    const text = readFileSync(f, 'utf-8');

    const importRegex = /(?:import|from)\s+['"](\.[^'"]+)['"]/g;
    let match: RegExpExecArray | null;

    while ((match = importRegex.exec(text)) !== null) {
      const impPath = match[1]!;
      const resolvedTarget = cleanPath(relative(SRC, resolve(join(f, '..', impPath))));
      const targetMod = resolvedTarget.replace(/\.ts$/, '');
      const targetPkg = resolvedTarget.split('/')[0]!;
      const targetRank = RANK[targetPkg] ?? -1;
      const isCross = srcPkg !== targetPkg;

      let relationship: DependencyEdge['relationship'];
      if (!isCross) {
        relationship = 'internal_package';
      } else if (targetRank < srcRank) {
        relationship = 'layer_down';
      } else if (targetRank === srcRank) {
        relationship = 'same_rank';
      } else {
        relationship = 'layer_up_violation';
      }

      edges.push({
        source: srcMod,
        target: targetMod,
        relationship,
        isCrossPackage: isCross,
        sourceRank: srcRank,
        targetRank: targetRank,
        importSpecifier: impPath,
      });

      outDegreeMap.set(srcMod, (outDegreeMap.get(srcMod) ?? 0) + 1);
      inDegreeMap.set(targetMod, (inDegreeMap.get(targetMod) ?? 0) + 1);
    }
  }

  // Cycle detection (Tarjan/DFS)
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.source) ?? [];
    list.push(e.target);
    adj.set(e.source, list);
  }

  const visited = new Set<string>();
  const recStack = new Set<string>();
  const cycles: string[][] = [];

  function dfs(u: string, path: string[]) {
    visited.add(u);
    recStack.add(u);
    for (const v of adj.get(u) ?? []) {
      if (!visited.has(v)) {
        dfs(v, [...path, v]);
      } else if (recStack.has(v)) {
        const cycleStart = path.indexOf(v);
        cycles.push(cycleStart !== -1 ? path.slice(cycleStart) : [v, u]);
      }
    }
    recStack.delete(u);
  }

  for (const f of allFiles) {
    const mod = cleanPath(relative(SRC, f)).replace(/\.ts$/, '');
    if (!visited.has(mod)) dfs(mod, [mod]);
  }

  const nodes: ModuleNode[] = allFiles.map((f) => {
    const rel = cleanPath(relative(SRC, f));
    const mod = rel.replace(/\.ts$/, '');
    const pkg = rel.split('/')[0]!;
    const rank = RANK[pkg] ?? -1;
    const text = readFileSync(f, 'utf-8');
    const outD = outDegreeMap.get(mod) ?? 0;
    const inD = inDegreeMap.get(mod) ?? 0;

    return {
      id: mod,
      label: mod,
      package: pkg,
      layerRank: rank,
      subsystem: inferSubsystem(rel, text),
      outDegree: outD,
      inDegree: inD,
      totalDegree: outD + inD,
      tests: testMap.get(mod) ?? [],
      file: rel,
      designCitation: extractCitation(text),
    };
  });

  return { nodes, edges, cycles };
}

function escapeCsv(val: string | number | boolean): string {
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportNodesCsv(nodes: ModuleNode[], outputPath: string): void {
  const header = [
    'id',
    'label',
    'package',
    'layer_rank',
    'subsystem',
    'out_degree',
    'in_degree',
    'total_degree',
    'covering_tests',
    'file',
    'design_citation',
  ];

  const lines = [header.join(',')];
  for (const n of nodes) {
    lines.push([
      escapeCsv(n.id),
      escapeCsv(n.label),
      escapeCsv(n.package),
      escapeCsv(n.layerRank),
      escapeCsv(n.subsystem),
      escapeCsv(n.outDegree),
      escapeCsv(n.inDegree),
      escapeCsv(n.totalDegree),
      escapeCsv(n.tests.join('; ')),
      escapeCsv(n.file),
      escapeCsv(n.designCitation),
    ].join(','));
  }

  writeFileSync(outputPath, lines.join('\n'), 'utf-8');
}

export function exportEdgesCsv(edges: DependencyEdge[], outputPath: string): void {
  const header = [
    'source',
    'target',
    'relationship',
    'is_cross_package',
    'source_rank',
    'target_rank',
    'import_specifier',
  ];

  const lines = [header.join(',')];
  for (const e of edges) {
    lines.push([
      escapeCsv(e.source),
      escapeCsv(e.target),
      escapeCsv(e.relationship),
      escapeCsv(e.isCrossPackage),
      escapeCsv(e.sourceRank),
      escapeCsv(e.targetRank),
      escapeCsv(e.importSpecifier),
    ].join(','));
  }

  writeFileSync(outputPath, lines.join('\n'), 'utf-8');
}

export function exportMermaid(edges: DependencyEdge[], outputPath: string): void {
  const lines = ['flowchart TD'];
  const packages = new Map<string, string[]>();

  for (const e of edges) {
    const srcPkg = e.source.split('/')[0]!;
    const tgtPkg = e.target.split('/')[0]!;
    if (srcPkg !== tgtPkg) {
      const list = packages.get(srcPkg) ?? [];
      if (!list.includes(tgtPkg)) list.push(tgtPkg);
      packages.set(srcPkg, list);
    }
  }

  for (const [src, targets] of packages.entries()) {
    for (const tgt of targets) {
      lines.push(`  ${src} --> ${tgt}`);
    }
  }

  writeFileSync(outputPath, lines.join('\n'), 'utf-8');
}

/** Traces downstream impact of modifying a specific module. */
export function analyzeImpact(targetModule: string, nodes: ModuleNode[], edges: DependencyEdge[]): void {
  console.log(`\n======================================================`);
  console.log(`🎯 IMPACT & BLAST RADIUS ANALYSIS FOR: ${targetModule}`);
  console.log(`======================================================`);

  const node = nodes.find((n) => n.id === targetModule);
  if (!node) {
    console.error(`Error: Module ${targetModule} not found.`);
    return;
  }

  console.log(`Package: ${node.package} (Rank: ${node.layerRank}) | Subsystem: ${node.subsystem}`);
  console.log(`Design Citation: ${node.designCitation}`);

  // Find direct dependents (who imports targetModule)
  const directDependents = edges.filter((e) => e.target === targetModule).map((e) => e.source);
  console.log(`\nDirect Consumers (${directDependents.length}):`);
  for (const d of directDependents) {
    console.log(`  • ${d}`);
  }

  // Transitive dependents (BFS)
  const allDependents = new Set<string>();
  const queue = [...directDependents];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (!allDependents.has(curr)) {
      allDependents.add(curr);
      const upstream = edges.filter((e) => e.target === curr).map((e) => e.source);
      queue.push(...upstream);
    }
  }

  console.log(`\nTotal Transitive Impact (Cascade): ${allDependents.size} modules affected.`);

  // Associated tests to run
  const testSet = new Set<string>(node.tests);
  for (const dep of allDependents) {
    const depNode = nodes.find((n) => n.id === dep);
    if (depNode) {
      depNode.tests.forEach((t) => testSet.add(t));
    }
  }

  console.log(`\nRecommended Tests to Run (${testSet.size} test files):`);
  for (const t of testSet) {
    console.log(`  ✓ npx vitest run test/${t}`);
  }
  console.log(`======================================================\n`);
}

function main(): void {
  const impactArg = process.argv.find((a) => a.startsWith('--impact='));
  const dirArg = process.argv.find((a) => a.startsWith('--dir='));
  const outDir = dirArg ? resolve(dirArg.split('=')[1]!) : resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const nodesPath = join(outDir, 'nodes.csv');
  const edgesPath = join(outDir, 'edges.csv');
  const mermaidPath = join(outDir, 'architecture.mermaid');

  console.log(`Scanning Callback engine in: ${SRC}...`);
  const { nodes, edges, cycles } = buildDependencyGraph();

  exportNodesCsv(nodes, nodesPath);
  exportEdgesCsv(edges, edgesPath);
  exportMermaid(edges, mermaidPath);

  console.log(`✓ Dependency graph generated successfully!`);
  console.log(`  • Nodes (${nodes.length} entities): ${nodesPath}`);
  console.log(`  • Edges (${edges.length} connections): ${edgesPath}`);
  console.log(`  • Mermaid Package Flow: ${mermaidPath}`);
  console.log(`  • Cycle Check: ${cycles.length === 0 ? 'CLEAN (Strict DAG - 0 cycles)' : `WARNING: ${cycles.length} cycles detected`}`);
  if (cycles.length > 0) {
    for (const c of cycles) {
      console.log(`    ⚠️  Cycle: ${c.join(' -> ')}`);
    }
  }

  if (impactArg) {
    const target = impactArg.split('=')[1]!;
    analyzeImpact(target, nodes, edges);
  }
}

// CLI Execution: runs when invoked as a script, but not when imported in vitest
if (!process.env.VITEST) {
  main();
}
