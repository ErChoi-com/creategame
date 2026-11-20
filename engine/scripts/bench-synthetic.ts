/**
 * The T0 gate (world-sim-plan §5.9's cost budget): a synthetic world of 12,000 people with 40
 * columns, 4 quarterly ticks a year that each copy-on-write 20 columns and draw from per-person
 * streams, plus 2,400 castings a year that each score 30 sampled candidates.
 */
import { Table, type Schema } from '../src/core/store.ts';
import { stream } from '../src/core/rng.ts';

const N = 12000;
const schema: Record<string, 'f32'> = {};
for (let i = 0; i < 40; i++) schema[`c${i}`] = 'f32';
let t = Table.empty(schema as Schema, N);
{
  const d = t.draft();
  for (let i = 0; i < N; i++) d.add();
  t = d.seal();
}

function year(y: number): void {
  for (let q = 0; q < 4; q++) {
    const d = t.draft();
    const cols = Array.from({ length: 20 }, (_, k) => d.write(`c${k}`));
    for (let i = 0; i < N; i++) {
      const r = stream(1, 9, i, y * 4 + q);
      for (let k = 0; k < 20; k++) {
        const c = cols[k] as Float32Array;
        c[i] = (c[i] as number) * 0.98 + r.gauss(0, 1) * 0.1;
      }
    }
    t = d.seal();
  }
  const heat = t.col('c0');
  const prestige = t.col('c1');
  for (let slot = 0; slot < 2400; slot++) {
    const r = stream(1, 4, slot, y);
    let best = -Infinity;
    for (let k = 0; k < 30; k++) {
      const p = r.int(0, N - 1);
      const u = 0.4 * (heat[p] as number) + 0.35 * (prestige[p] as number) + r.gumbel();
      if (u > best) best = u;
    }
  }
}

const t0 = performance.now();
for (let y = 0; y < 60; y++) year(y);
const ms = performance.now() - t0;
console.log(`synthetic: 60 years in ${(ms / 1000).toFixed(2)} s, ${(ms / 60).toFixed(1)} ms per year`);
