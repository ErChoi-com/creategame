/**
 * Production build for the Callback engine.
 *
 * Bundles TypeScript source to plain JavaScript in dist/ with esbuild, so sims,
 * bench, play, query and the MCP server run on node directly instead of through
 * vite-node. tsc stays the typechecker (npm run typecheck); this script is the
 * only emit step. esbuild is a direct devDependency, pinned to the version
 * already in node_modules via Vite.
 *
 *   npm run build            bundles dist/index.js, dist/bench.js, dist/play.js,
 *                            dist/query.js, dist/mcp-server.js, and, when it
 *                            exists, dist/sim-disney-immortal-uncapped.js
 *   npm run bench:prod -- 10 runs the bench from the built output
 *   npm run play:prod -- 7 10 runs a playthrough from the built output
 *
 * Notes: bundles are self-contained ESM for node 20+. Paths that are resolved
 * from import.meta.url at runtime (queries/, games/) are resolved relative to
 * the bundle location, so run built scripts with CALLBACK_GAMES_DIR set when
 * the default games folder matters; the sim drivers pass an explicit games
 * dir and are unaffected.
 */
import * as esbuild from 'esbuild';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const engineDir = dirname(dirname(fileURLToPath(import.meta.url)));
const entries = {
  index: join(engineDir, 'src/game/index.ts'),
  bench: join(engineDir, 'scripts/bench.ts'),
  play: join(engineDir, 'scripts/play.ts'),
  query: join(engineDir, 'scripts/query.ts'),
  'mcp-server': join(engineDir, 'mcp/play/server.ts'),
};
const uncappedDriver = join(engineDir, '..', '..', 'sim-disney-immortal-uncapped.ts');
if (existsSync(uncappedDriver)) {
  entries['sim-disney-immortal-uncapped'] = uncappedDriver;
} else {
  console.log('note: sim-disney-immortal-uncapped.ts not found, skipping driver bundle');
}
const mediaGroupDriver = join(engineDir, '..', '..', 'sim-media-group-buy.ts');
if (existsSync(mediaGroupDriver)) {
  entries['sim-media-group-buy'] = mediaGroupDriver;
} else {
  console.log('note: sim-media-group-buy.ts not found, skipping driver bundle');
}

const result = await esbuild.build({
  entryPoints: entries,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  outdir: join(engineDir, 'dist'),
  sourcemap: true,
  logLevel: 'info',
});

for (const [name, out] of Object.entries(result.metafile?.outputs ?? {})) {
  console.log(`built ${name} ${(out.bytes / 1024).toFixed(0)} KB`);
}
console.log('prod build done: dist/');
