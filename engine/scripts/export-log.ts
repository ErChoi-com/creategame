/**
 * design/open-calendar-redesign.md §12.2 — in Node the world event log is written as JSON Lines,
 * one file per world-year: <game folder>/exports/<year>.jsonl, in a new game folder. This plays a career with a simple policy (take
 * the first offer, otherwise small work) and writes its log; it also reports the bytes per year.
 *   npx vite-node scripts/export-log.ts [seed] [years] [small|full]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGameDir, DB_FILE, gamesRoot, GameStore } from '../node/gamedb.ts';
import { Game, type WorldEvent } from '../src/game/index.ts';

const seed = Number(process.argv[2] ?? 1);
const years = Number(process.argv[3] ?? 10);
const size = (process.argv[4] ?? 'full') as 'small' | 'full';
const g = Game.create({ seed, background: 'drama_school', ambition: 'work', size });
const startLog = g.logSize();
let n = 0;
for (let guard = 0; guard < years * 60 && n < years && !g.isOver(); guard++) {
  for (const item of g.inbox()) {
    const offer = item.options.find((o) => o.group === 'offer' && !o.id.startsWith('pass') && !o.blocked);
    g.answer(item.id, item.kind === 'offers' && offer ? offer.id : item.defaultOption);
  }
  const free = g.availableActions().find((a) => a.id === 'small:theatre' && !a.blocked);
  if (free && g.status().credits < 3) g.perform(free.id);
  if (g.advance().recap) n++;
}
const byYear = new Map<number, WorldEvent[]>();
for (const e of g.events()) {
  const y = 2026 + Math.floor(e.t / 4);
  byYear.set(y, [...(byYear.get(y) ?? []), e]);
}
const folder = createGameDir(gamesRoot(), g.status().name, seed);
new GameStore(join(folder, DB_FILE)).save(g.state);
const dir = join(folder, 'exports');
mkdirSync(dir, { recursive: true });
const sizes: number[] = [];
for (const [y, events] of byYear) {
  const text = events.map((e) => JSON.stringify(e)).join('\n') + '\n';
  writeFileSync(join(dir, `${y}.jsonl`), text, 'utf-8');
  sizes.push(text.length);
}
const played = g.events(startLog);
const playedYears = Math.max(1, n);
const bytes = played.map((e) => JSON.stringify(e).length + 1).reduce((a, b) => a + b, 0);
const kinds = new Map<string, number>();
for (const e of played) kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
console.log(`wrote ${byYear.size} files to ${dir}`);
console.log(`${size} world: ${played.length} events over ${playedYears} played years = ${Math.round(played.length / playedYears)} events and ${(bytes / playedYears / 1024).toFixed(0)} KB per world-year`);
console.log('per year by kind:', Object.fromEntries([...kinds.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v / playedYears)])));
