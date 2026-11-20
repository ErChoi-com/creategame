import type { GameApi, Options, Status } from '../api';

/** Dev tools (the seed field, skip-ahead auto-play) render only with ?dev in the URL (scope item S1). */
export const DEV_MODE = new URLSearchParams(window.location.search).has('dev');

/** Everything a screen or flow step needs to talk about the current run. */
export interface Game {
  id: string;
  seed: number;
  intro: string;
  ambition: string;
  /** The age the career began at: 22, or 33 for regional stage. Decides the first year. */
  startAge: number;
  api: GameApi;
}

export interface FlowBase {
  game: Game;
  options: Options;
  status: Status;
  /** One line for the hub's "what's happening" card once the flow ends. */
  outcome?: string;
}
