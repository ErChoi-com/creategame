/**
 * design/open-calendar-redesign.md §3.1 — the inbox: someone asking you. Only inbox items wait for
 * an answer; they are the prompts part-00 §0.2 budgets. Each one is recorded in the log as an
 * `asked` fact, so the prompt count is read from history, not kept as a counter.
 */
import { clamp } from '../core/util.ts';
import { KINDS, type FilmKind } from '../actor/ambition.ts';
import { BILLING_WEIGHT } from '../actor/standing.ts';
import { KIND_SLOTS } from '../studio/studios.ts';
import { cutAffectionCost } from '../life/money.ts';
import { BILLING, paidYourself } from './world.ts';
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

type CastView = {
  readonly films: { get(c: 'cast0' | 'castN' | 'kind', i: number): number };
  readonly cast: { get(c: 'person' | 'billing', i: number): number };
};

/**
 * open-calendar §14.11: the size of a film's usual cast and of the signed parts added to it, each part weighing
 * what its billing weighs. Added parts come after the usual rows.
 */
export function partSizes(w: CastView, film: number): { usual: number; added: number } {
  const slots = KIND_SLOTS[KINDS[w.films.get('kind', film)] as FilmKind];
  const usualRows = slots[0] + slots[1] + slots[2];
  const from = w.films.get('cast0', film);
  let added = 0;
  for (let k = usualRows; k < w.films.get('castN', film); k++) {
    if (w.cast.get('person', from + k) >= 0) added += BILLING_WEIGHT[BILLING[w.cast.get('billing', from + k)]!];
  }
  return { usual: slots.reduce((s, n, b) => s + n * BILLING_WEIGHT[BILLING[b]!], 0), added };
}

/** The share of any later script gain a film keeps: the more it carries past its usual cast, the less (§14.11). */
export function scriptGainShare(w: CastView, film: number): number {
  const { usual, added } = partSizes(w, film);
  return usual / (usual + added);
}

/** The one way a finished draft gets better or worse. Added parts slow every gain; a loss counts in full. Returns what moved. */
export function changeScript(d: WorldDraft, film: number, delta: number): number {
  const from = d.films.get('script', film);
  d.films.set('script', film, clamp(from + (delta > 0 ? delta * scriptGainShare(d, film) : delta), 5, 98));
  return d.films.get('script', film) - from;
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
