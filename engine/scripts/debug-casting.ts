import { Game } from '../src/game/index.ts';
import { DEBUG } from '../src/game/market.ts';
DEBUG.on = true;
const g = Game.create({ seed: 7, background: 'conservatory', ambition: 'prize', size: 'small' });
for (let k = 0; k < 8; k++) { for (const i of g.inbox()) g.answer(i.id, i.defaultOption); g.advance(); }
console.log(DEBUG.rows.length, 'applications');
for (const r of DEBUG.rows.slice(0, 25)) console.log(JSON.stringify({ ...r, pu: +r.pu.toFixed(1), top: +r.top.toFixed(1), difficulty: +r.difficulty.toFixed(1) }));
