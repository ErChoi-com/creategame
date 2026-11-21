import { createWorld, FULL } from '../src/game/population.ts';
import { runYears } from '../src/game/loop.ts';
import { STAGE } from '../src/game/world.ts';
let w = createWorld(1, FULL);
w = runYears(w, 4);
const c: Record<string, number> = {};
let noDirector = 0;
let noLead = 0;
for (let f = 0; f < w.films.count; f++) {
  const s = w.films.get('stage', f);
  c[s] = (c[s] ?? 0) + 1;
  if (s === STAGE.dead) {
    if (w.films.get('director', f) < 0) noDirector++;
    else noLead++;
  }
}
console.log('stages', c, { noDirector, noLead });
