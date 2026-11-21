/**
 * The behaviour interfaces of design/open-calendar-redesign.md §4.1 (R10–R13): classes with
 * behaviour over immutable state. `S` is always the world state; core/ cannot name it because
 * core imports nothing above it.
 */
import type { Rng } from './rng.ts';
import type { WorldEvent } from './events.ts';

/** What an action costs, said out loud before the player commits (§2 goal 1). */
export interface Cost {
  readonly quarters: number;
  readonly money: number;
}

export const FREE: Cost = { quarters: 0, money: 0 };

/**
 * Events are core/events.ts's WorldEvent: typed facts with causes and no prose (§12.1 resolves
 * §4.1's `text()`: the story layer writes the sentence; `describe()` stays on actions because it
 * presents a choice, it doesn't interpret what happened).
 */
export type GameEvent = WorldEvent;

/** Plain data for the UI: everything a screen shows about an action. */
export interface ActionView {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly cost: string;
  readonly group: string;
}

export interface Outcome<S> {
  readonly state: S;
  readonly events: readonly GameEvent[];
}

/**
 * A concrete, already-parameterised choice (TakeRole for offer 17, not "take a role"). Actions
 * are enumerable and immutable; the player's click and an NPC's choice are the same object.
 */
export interface Action<S> {
  readonly key: string;
  /** Stable id for this exact choice, used by Game.perform(id). */
  readonly id: string;
  cost(state: S): Cost;
  describe(state: S): ActionView;
  perform(state: S, rng: Rng): Outcome<S>;
}

/** Lists the concrete actions a person can take right now. */
export interface ActionSource<S> {
  actionsFor(state: S, person: number): readonly Action<S>[];
}

/** A pending decision attached to a booking. Every beat has a default. */
export interface Beat<S> {
  readonly quarter: number;
  readonly deadline: number;
  options(state: S): readonly Action<S>[];
  default(state: S): Action<S>;
}

export type Cadence = 'quarterly' | 'yearly';

/** A part of the world that moves on its own. */
export interface System<S> {
  readonly key: string;
  /** Run order inside a cadence (world-sim §5.0). */
  readonly phase: number;
  readonly cadence: Cadence;
  tick(state: S, seed: number): Outcome<S>;
}

export interface PipelineResult<S> extends Outcome<S> {
  /** Index of the next system to run, or null when the cadence completed. */
  readonly stoppedAt: number | null;
}

/**
 * Runs systems of one cadence in phase order and stops as soon as the state needs input
 * ("run until input", world-sim §5.0). Resuming passes the stoppedAt index back in.
 */
export class SystemPipeline<S> {
  private readonly ordered: readonly System<S>[];

  constructor(systems: readonly System<S>[], readonly cadence: Cadence) {
    this.ordered = systems.filter((s) => s.cadence === cadence).sort((a, b) => a.phase - b.phase || a.key.localeCompare(b.key));
  }

  keys(): readonly string[] {
    return this.ordered.map((s) => s.key);
  }

  run(state: S, seed: number, needsInput: (s: S) => boolean, from = 0): PipelineResult<S> {
    let s = state;
    const events: GameEvent[] = [];
    for (let i = from; i < this.ordered.length; i++) {
      const out = (this.ordered[i] as System<S>).tick(s, seed);
      s = out.state;
      events.push(...out.events);
      if (needsInput(s)) return { state: s, events, stoppedAt: i + 1 < this.ordered.length ? i + 1 : null };
    }
    return { state: s, events, stoppedAt: null };
  }
}
