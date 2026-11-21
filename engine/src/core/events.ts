/**
 * design/open-calendar-redesign.md §12.2 — the world event log: every fact that happened, in
 * order, with its causes and the ids of everyone involved. Append-only and the single source of
 * history. Each record is `{v, id, t, kind, actors, data, causes}` (schema/events.schema.json; `id`
 * is added to §12.2's shape so `causes` has something to point at). Events carry ids and numbers
 * only, never prose: names and sentences are derived by the story layer (§12.1).
 *
 * The log is a persistent value: appending copies only the last chunk, so every World snapshot
 * keeps its own log without copying the whole history.
 */

export const EVENT_VERSION = 1;

export type EventValue = number | string | boolean | null | readonly EventValue[] | { readonly [k: string]: EventValue };

export interface WorldEvent {
  readonly v: number;
  readonly id: number;
  /** World quarter index. */
  readonly t: number;
  readonly kind: string;
  readonly actors: readonly number[];
  readonly data: { readonly [k: string]: EventValue };
  readonly causes: readonly number[];
}

export type NewEvent = Omit<WorldEvent, 'v' | 'id'>;

const CHUNK = 512;

export class EventLog {
  private constructor(private readonly chunks: readonly (readonly WorldEvent[])[], readonly size: number) {}

  static empty(): EventLog {
    return new EventLog([], 0);
  }

  static from(events: readonly WorldEvent[]): EventLog {
    let log = EventLog.empty();
    for (const e of events) log = log.appendRecord(e);
    return log;
  }

  /** Append one event; its id is its position. Returns the new log and the id. */
  append(e: NewEvent): { log: EventLog; id: number } {
    const id = this.size;
    return { log: this.appendRecord({ v: EVENT_VERSION, id, ...e }), id };
  }

  private appendRecord(rec: WorldEvent): EventLog {
    const last = this.chunks[this.chunks.length - 1];
    if (!last || last.length >= CHUNK) return new EventLog([...this.chunks, Object.freeze([Object.freeze(rec)])], this.size + 1);
    const chunks = this.chunks.slice(0, -1);
    chunks.push(Object.freeze([...last, Object.freeze(rec)]));
    return new EventLog(chunks, this.size + 1);
  }

  get(id: number): WorldEvent | undefined {
    return this.chunks[Math.floor(id / CHUNK)]?.[id % CHUNK];
  }

  /** Every event from `from` (inclusive), in order. */
  *since(from = 0): Iterable<WorldEvent> {
    for (let c = Math.floor(from / CHUNK); c < this.chunks.length; c++) {
      const chunk = this.chunks[c] as readonly WorldEvent[];
      for (let k = c === Math.floor(from / CHUNK) ? from % CHUNK : 0; k < chunk.length; k++) yield chunk[k] as WorldEvent;
    }
  }

  /** A person's history is the log filtered by their id (§12.2). */
  *about(person: number): Iterable<WorldEvent> {
    for (const e of this.since(0)) if (e.actors.includes(person)) yield e;
  }

  toArray(from = 0): WorldEvent[] {
    return [...this.since(from)];
  }
}
