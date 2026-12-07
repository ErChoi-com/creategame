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
import { addCash, setFloor } from './cash.ts';
import { addStat } from './stats.ts';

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

/** The one write of a script's quality, held to 5–98: a new or replaced draft. */
export function setScript(d: WorldDraft, film: number, value: number): void {
  d.films.set('script', film, clamp(value, 5, 98));
}

/** The one write of a film's momentum; each cause keeps its own limits. */
export function setMomentum(d: WorldDraft, film: number, value: number): void {
  d.films.set('momentum', film, value);
}

/** The one way a finished draft gets better or worse. Added parts slow every gain; a loss counts in full. Returns what moved. */
export function changeScript(d: WorldDraft, film: number, delta: number): number {
  const from = d.films.get('script', film);
  setScript(d, film, from + (delta > 0 ? delta * scriptGainShare(d, film) : delta));
  return d.films.get('script', film) - from;
}

/** The one write of a budget. A film already cast moves through changeBudget, which also bills you. */
export function setBudget(d: WorldDraft, film: number, value: number): void {
  d.films.set('budget', film, value);
}

/** A film's budget moves (overrun, a salary you offered). If you paid for the film, you pay the difference. */
export function changeBudget(d: WorldDraft, film: number, to: number): void {
  const extra = to - d.films.get('budget', film);
  setBudget(d, film, to);
  if (!paidYourself(d.films.get('honours', film)) || extra === 0) return;
  const i = player(d).id;
  addCash(d, 'person', i, -extra);
  d.emit('own_money', [i], { film, amount: Math.round(extra * 1000) / 1000 });
}

/** Pay that is cost and not scale (or, below 0, a saving): the budget moves and what is on screen does not. */
export function payOffScreen(d: WorldDraft, film: number, amount: number): void {
  changeBudget(d, film, d.films.get('budget', film) + amount);
  d.films.set('extraPay', film, d.films.get('extraPay', film) + amount);
}

/**
 * Pay a part you named (§14.11). Whoever pays for the film covers the person's usual fee and no more:
 * nobody spends another's money on a raise they did not agree. What you offer above it comes from you,
 * paid straight to them, so it is never scale. On a film you pay for, all of it is yours anyway.
 * `inBudget` is the fee already in the budget (a usual part's standard fee; 0 for an added part).
 * Returns the fee the person is paid: a raise you give yourself on another's film is no raise at all.
 */
export function payNamed(d: WorldDraft, film: number, person: number, offer: number, theFee: number, inBudget: number): number {
  if (paidYourself(d.films.get('honours', film))) { payOffScreen(d, film, offer - inBudget); return offer; }
  payOffScreen(d, film, Math.min(offer, theFee) - inBudget);
  const above = offer - theFee;
  const i = player(d).id;
  if (!(above > 0)) return offer;
  if (person === i) return theFee;
  addCash(d, 'person', i, -above);
  d.emit('own_money', [i, person], { film, amount: Math.round(above * 1000) / 1000, person });
  return offer;
}

/**
 * The one way the player's yearly spending changes: your own choice, a creditor, or a court
 * (§11.6). Whoever makes the cut, your people feel it by how deep it goes.
 */
export function changeLiving(d: WorldDraft, to: number): void {
  const i = player(d).id;
  const p = d.people;
  const cost = cutAffectionCost(p.get('floor', i), to);
  setFloor(d, i, to);
  addStat(d, i, 'affection', -cost);
}
