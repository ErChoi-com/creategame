import { describe, expect, it } from 'vitest';
import { buildDependencyGraph } from '../tools/dependency_graph.ts';

describe('Dependency Graph Autonomous Generator', () => {
  const { nodes, edges } = buildDependencyGraph();

  it('autonomously discovers all active engine modules', () => {
    expect(nodes.length).toBeGreaterThan(40);
    const nodeIds = new Set(nodes.map((n) => n.id));
    expect(nodeIds.has('game/game')).toBe(true);
    expect(nodeIds.has('world/genres')).toBe(true);
    expect(nodeIds.has('core/rng')).toBe(true);
  });

  it('autonomously extracts directed edges from live import statements', () => {
    expect(edges.length).toBeGreaterThan(150);
    // Verify known architectural edges extracted from actual code
    const yearlyToGenres = edges.find((e) => e.source === 'game/yearly' && e.target === 'world/genres');
    expect(yearlyToGenres).toBeDefined();
    expect(yearlyToGenres?.relationship).toBe('layer_down');
  });

  it('guarantees zero layer-up architectural violations in the dependency graph', () => {
    const violations = edges.filter((e) => e.relationship === 'layer_up_violation');
    expect(violations, `Found layer-up violations: ${JSON.stringify(violations)}`).toHaveLength(0);
  });

  it('calculates consistent degree metrics across nodes and edges', () => {
    const totalOutDegree = nodes.reduce((sum, n) => sum + n.outDegree, 0);
    const totalInDegree = nodes.reduce((sum, n) => sum + n.inDegree, 0);
    expect(totalOutDegree).toBe(edges.length);
    expect(totalInDegree).toBe(edges.length);
  });
});
