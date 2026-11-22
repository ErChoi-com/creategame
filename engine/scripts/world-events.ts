// Measurement: what does a headless world log over ten years? Counts events by kind, and the save size.
import { Game } from '../src/game/game.ts';

const seed = Number(process.argv[2] ?? 77);
const years = Number(process.argv[3] ?? 10);
const size = (process.argv[4] ?? 'medium') as 'small' | 'medium' | 'full';

const before = Game.create({ seed, background: 'drama_school', ambition: 'work', size, warmupYears: 0 });
const logged0 = before.save().log.length;
const g = Game.create({ seed, background: 'drama_school', ambition: 'work', size, warmupYears: years });
const save = g.save();
const log = save.log as unknown as { kind: string; actors: number[] }[];
const byKind = new Map<string, number>();
for (const e of log) byKind.set(e.kind, (byKind.get(e.kind) ?? 0) + 1);
const top = [...byKind.entries()].sort((a, b) => b[1] - a[1]);
console.log(JSON.stringify({ seed, years, size, events: log.length, eventsBeforeWarmup: logged0, eventsPerYear: Math.round(log.length / years), saveKB: Math.round(JSON.stringify(save).length / 1024) }));
for (const [k, n] of top.slice(0, 40)) console.log(`${String(n).padStart(8)}  ${k}`);
console.log(`kinds seen: ${byKind.size}`);
