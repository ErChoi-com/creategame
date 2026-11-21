/**
 * design/open-calendar-redesign.md §3.1 — the inbox: someone asking you. Only inbox items wait for
 * an answer; they are the prompts part-00 §0.2 budgets. Each one is recorded in the log as an
 * `asked` fact, so the prompt count is read from history, not kept as a counter.
 */
import type { WorldDraft } from './draft.ts';
import type { InboxItem, PlayerState } from './player.ts';

export function player(d: WorldDraft): PlayerState {
  return d.field('player');
}

export function setPlayer(d: WorldDraft, f: (p: PlayerState) => Partial<PlayerState>): void {
  const p = player(d);
  d.set('player', Object.freeze({ ...p, ...f(p) }));
}

export function pushItem(d: WorldDraft, item: Omit<InboxItem, 'id' | 'event'>, causes: readonly number[] = []): string {
  const p = player(d);
  if (p.id < 0) return '';
  const id = `i${p.itemSeq}`;
  const event = d.emit('asked', [p.id], { item: id, kind: item.kind, film: item.film, about: item.about, options: item.options.map((o) => o.key) }, causes);
  setPlayer(d, (x) => ({ inbox: [...x.inbox, Object.freeze({ ...item, id, event })], itemSeq: x.itemSeq + 1 }));
  return id;
}

export function isPlayer(d: WorldDraft, person: number): boolean {
  return person >= 0 && person === player(d).id;
}

/** Add a log id to the player's booking for `film` (its release will cite it). */
export function noteOnBooking(d: WorldDraft, film: number, event: number): void {
  setPlayer(d, (p) => ({ bookings: p.bookings.map((b) => (b.film === film ? { ...b, events: [...b.events, event] } : b)) }));
}
