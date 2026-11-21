/**
 * world-sim-plan §5.0's phase order, run by core's SystemPipeline "until input is needed"
 * (open-calendar §4.1, R13). A quarter runs beats → slate → casting → shoot → release; after the
 * fourth quarter the yearly systems run; then the quarter closes.
 */
import { SystemPipeline, type Outcome, type System } from '../core/interfaces.ts';
import { Purpose, stream } from '../core/rng.ts';
import { WorldDraft } from './draft.ts';
import { player, setPlayer } from './inbox.ts';
import { beats } from './beats.ts';
import { casting, slate } from './market.ts';
import { release, shoot } from './production.ts';
import { stanceQuarter } from './playeractions.ts';
import { agentsTurn, ambitions, awards, contention, life, population, reckoning, worldTurn } from './yearly.ts';
import { quarterOf, yearOf, type World } from './world.ts';
import type { News } from './player.ts';

class Step implements System<World> {
  constructor(readonly key: string, readonly phase: number, readonly cadence: 'quarterly' | 'yearly', private readonly run: (d: WorldDraft, seed: number) => void) {}
  tick(w: World, seed: number): Outcome<World> {
    const d = new WorldDraft(w);
    this.run(d, seed);
    return { state: d.seal(), events: [] };
  }
}

export const SYSTEMS: readonly System<World>[] = [
  new Step('beats', 1, 'quarterly', beats),
  new Step('slate', 2, 'quarterly', slate),
  new Step('casting', 3, 'quarterly', casting),
  new Step('shoot', 4, 'quarterly', shoot),
  new Step('release', 5, 'quarterly', release),
  new Step('contention', 1, 'yearly', contention),
  new Step('awards', 2, 'yearly', awards),
  new Step('life', 3, 'yearly', life),
  new Step('ambitions', 4, 'yearly', (d) => ambitions(d)),
  new Step('population', 5, 'yearly', population),
  new Step('world', 6, 'yearly', worldTurn),
  new Step('agents', 7, 'yearly', agentsTurn),
  new Step('reckoning', 8, 'yearly', (d) => reckoning(d)),
];

const QUARTERLY = new SystemPipeline(SYSTEMS, 'quarterly');
const YEARLY = new SystemPipeline(SYSTEMS, 'yearly');

export const needsInput = (w: World): boolean => w.player.id >= 0 && w.player.endedAt === null && w.player.inbox.length > 0;

/** The free quarter under the stance, the calendar shift, and the next quarter. */
function closeQuarter(w: World): World {
  const d = new WorldDraft(w);
  stanceQuarter(d, stream(w.seed, Purpose.player, 1, w.q));
  const p = d.people;
  const booked = p.write('booked');
  const yq = p.write('yQuarters');
  for (let i = 0; i < p.size; i++) {
    if ((booked[i] as number) & 1) yq[i] = (yq[i] as number) + 1;
    booked[i] = (booked[i] as number) >> 1;
  }
  const pl = player(d);
  if (pl.id >= 0 && pl.endedAt === null) {
    const q = d.field('q');
    const quiet = !pl.news.some((n) => n.q === q) && !pl.bookings.some((b) => q >= b.start && q < b.start + b.quarters);
    if (quiet) {
      const line: News = { q, kind: 'quiet', text: pl.stance === 'side' ? 'side work' : pl.stance === 'low' ? 'lying low' : 'auditions, nothing landed' };
      setPlayer(d, (x) => ({ news: [...x.news, line] }));
    }
  }
  d.set('q', d.field('q') + 1);
  d.set('cursor', null);
  return d.seal();
}

export type StepResult = 'input' | 'quarter' | 'year';

/** Advance until input is needed or one quarter completes. Resumable through `cursor`. */
export function step(w: World): { world: World; result: StepResult } {
  if (needsInput(w)) return { world: w, result: 'input' };
  const c = w.cursor;
  let world = w;
  if (!c || c.cadence === 'quarterly') {
    const out = QUARTERLY.run(world, world.seed, needsInput, c?.next ?? 0);
    world = out.state;
    if (out.stoppedAt !== null || needsInput(world)) return { world: { ...world, cursor: { cadence: 'quarterly', next: out.stoppedAt ?? QUARTERLY.keys().length } }, result: 'input' };
    if (quarterOf(world.q) !== 3) return { world: closeQuarter(world), result: 'quarter' };
    world = { ...world, cursor: { cadence: 'yearly', next: 0 } };
  }
  const yc = world.cursor;
  const out = YEARLY.run(world, world.seed, needsInput, yc?.next ?? 0);
  world = out.state;
  if (out.stoppedAt !== null || needsInput(world)) return { world: { ...world, cursor: { cadence: 'yearly', next: out.stoppedAt ?? YEARLY.keys().length } }, result: 'input' };
  return { world: closeQuarter(world), result: 'year' };
}

/** Run the world on its own for whole years (no player input), for warm-up and benchmarks. */
export function runYears(w: World, years: number): World {
  let world = w;
  const end = world.q + years * 4;
  while (world.q < end) world = step(world).world;
  return world;
}

export { yearOf };
