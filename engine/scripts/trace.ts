/**
 * Trace one UI-like career year by year (open-calendar §11.8 tuning aid).
 *   npx vite-node scripts/trace.ts [ambition] [seed] [background]
 */
import { Game, type Ambition, type BackgroundKey } from '../src/game/index.ts';
import { playCareer } from './player.ts';

const ambition = (process.argv[2] ?? 'voice') as Ambition;
const seed = Number(process.argv[3] ?? 1005);
const background = (process.argv[4] ?? 'conservatory') as BackgroundKey;
const g = Game.create({ seed, background, ambition, size: 'small' });
const stats = playCareer(g, ambition, background, seed);
const kinds = new Map<string, number>();
for (const e of g.events()) if (e.actors.includes(g.events().find((x) => x.kind === 'debut' && x.data.player === true)?.actors[0] ?? -1)) kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
console.log(stats);
console.log(Object.fromEntries(kinds));
for (const y of g.obituary().eras) console.log(y);
console.log(g.timeline().slice(0, 25));
