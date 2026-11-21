/**
 * A quick seeded playthrough through the Game facade (design/open-calendar-redesign.md §11.8's
 * UI-like player, minimal): takes the first offer, accepts defaults, prints the hub each year.
 *   npx vite-node scripts/play.ts [seed] [small|full] [years]
 */
import { Game } from '../src/game/index.ts';

const seed = Number(process.argv[2] ?? 7);
const size = (process.argv[3] ?? 'small') as 'small' | 'full';
const years = Number(process.argv[4] ?? 10);
const t0 = performance.now();
const g = Game.create({ seed, background: 'conservatory', ambition: 'prize', size });
console.log(`created in ${((performance.now() - t0) / 1000).toFixed(2)} s`, g.debug());
let shown = 0;
for (let guard = 0; guard < years * 40 && !g.isOver() && shown < years; guard++) {
  for (const item of g.inbox()) {
    const pick = item.kind === 'offers' ? item.options.find((o) => !o.blocked && o.group === 'offer' && !o.id.startsWith('pass')) ?? item.options.find((o) => o.id === item.defaultOption) : item.options.find((o) => o.id === item.defaultOption);
    console.log(`  ? ${item.title} -> ${pick?.label}`);
    g.answer(item.id, pick?.id ?? item.defaultOption);
  }
  const out = g.advance();
  for (const n of out.news) console.log(`  · ${n.text}${n.lines.length ? ' ' + n.lines.map(([k, v]) => `[${k}: ${v}]`).join(' ') : ''}`);
  if (out.reckoning) {
    shown++;
    const r = out.reckoning;
    console.log(`== ${r.year}, age ${r.age}: ${r.standing} (${r.movement}). ${r.money} ${r.ambition}. ${r.drive} prompts=${r.prompts}${r.extra ? ' ' + r.extra : ''}`);
  }
}
console.log(g.status());
console.log(`total ${((performance.now() - t0) / 1000).toFixed(2)} s`);
