/**
 * design/open-calendar-redesign.md §3.1 — the inbox: someone asking you. Only inbox items wait for
 * an answer; they are the prompts part-00 §0.2 budgets. Each one is recorded in the log as an
 * `asked` fact, so the prompt count is read from history, not kept as a counter.
 */
import { clamp } from '../core/util.ts';
import { cutAffectionCost } from '../life/money.ts';
import { paidYourself } from './world.ts';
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

/** A film's budget moves (overrun, a salary you offered). If you paid for the film, you pay the difference. */
export function changeBudget(d: WorldDraft, film: number, to: number): void {
  const extra = to - d.films.get('budget', film);
  d.films.set('budget', film, to);
  if (!paidYourself(d.films.get('honours', film)) || extra === 0) return;
  const i = player(d).id;
  d.people.set('cash', i, d.people.get('cash', i) - extra);
  d.emit('own_money', [i], { film, amount: Math.round(extra * 1000) / 1000 });
}

/**
 * The one way the player's yearly spending changes: your own choice, a creditor, or a court
 * (§11.6). Whoever makes the cut, your people feel it by how deep it goes.
 */
export function changeLiving(d: WorldDraft, to: number): void {
  const i = player(d).id;
  const p = d.people;
  const cost = cutAffectionCost(p.get('floor', i), to);
  p.set('floor', i, to);
  p.set('affection', i, clamp(p.get('affection', i) - cost, 0, 100));
}
