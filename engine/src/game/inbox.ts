/**
 * design/open-calendar-redesign.md §3.1 — the inbox (someone asking you) and the news (what
 * happened). Only inbox items wait for an answer; they are the prompts part-00 §0.2 budgets, and
 * every one is counted here.
 */
import type { WorldDraft } from './draft.ts';
import type { InboxItem, News, PlayerState } from './player.ts';

export function player(d: WorldDraft): PlayerState {
  return d.field('player');
}

export function setPlayer(d: WorldDraft, f: (p: PlayerState) => Partial<PlayerState>): void {
  const p = player(d);
  d.set('player', Object.freeze({ ...p, ...f(p) }));
}

export function pushItem(d: WorldDraft, item: Omit<InboxItem, 'id'>): string {
  const p = player(d);
  if (p.id < 0) return '';
  const id = `i${p.itemSeq}`;
  setPlayer(d, (x) => ({ inbox: [...x.inbox, Object.freeze({ ...item, id })], itemSeq: x.itemSeq + 1, promptsThisYear: x.promptsThisYear + 1 }));
  return id;
}

export function removeItem(d: WorldDraft, id: string): void {
  setPlayer(d, (x) => ({ inbox: x.inbox.filter((i) => i.id !== id) }));
}

export function pushNews(d: WorldDraft, n: Omit<News, 'q'>): void {
  const p = player(d);
  if (p.id < 0) return;
  setPlayer(d, (x) => ({ news: [...x.news, Object.freeze({ ...n, q: d.field('q') })] }));
}

export function isPlayer(d: WorldDraft, person: number): boolean {
  return person >= 0 && person === player(d).id;
}
