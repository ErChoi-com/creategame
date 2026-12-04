/**
 * design/part-04-the-actor.md §4.12 and part-10 §10.0 — Contacts: the people you know, as a living graph (the design docs call it the "Rolodex"); stored as
 * world-sim-plan §2.6's sparse edges: 24 slots per person, the weakest evicted. Each side keeps its
 * own view (affinity, favours owed, clashes). Most relationships form on set.
 */
import { clamp } from '../core/util.ts';
import type { ReadColumn, Schema, TableDraft } from '../core/store.ts';

export const EDGE_SCHEMA = { other: 'i32', aff: 'f32', shared: 'u8', last: 'i16', owed: 'i16', clash: 'u8' } as const satisfies Schema;
export const SLOTS = 24;

type EdgeDraft = TableDraft<typeof EDGE_SCHEMA>;
interface EdgeReader { read(c: keyof typeof EDGE_SCHEMA): ReadColumn; get(c: keyof typeof EDGE_SCHEMA, r: number): number }

/** Every new person gets SLOTS empty rows. */
export function addSlots(e: EdgeDraft): void {
  for (let k = 0; k < SLOTS; k++) {
    const r = e.add();
    e.set('other', r, -1);
  }
}

export function slotOf(e: EdgeReader, person: number, other: number): number {
  const o = e.read('other');
  const base = person * SLOTS;
  for (let k = 0; k < SLOTS; k++) if (o[base + k] === other) return base + k;
  return -1;
}

/** How much a slot is worth keeping: strong feelings, shared work, recency. */
function keepScore(e: EdgeReader, r: number, year: number): number {
  if (e.get('other', r) < 0) return -1e9;
  return Math.abs(e.get('aff', r)) + 8 * e.get('shared', r) + 6 * e.get('clash', r) + 10 * Math.abs(e.get('owed', r)) - 2 * (year - e.get('last', r));
}

/** Find or make the slot for person→other, evicting the weakest if full. */
export function ensure(e: EdgeDraft, person: number, other: number, year: number): number {
  const found = slotOf(e, person, other);
  if (found >= 0) return found;
  const base = person * SLOTS;
  let worst = base;
  let worstScore = Infinity;
  for (let k = 0; k < SLOTS; k++) {
    const r = base + k;
    const s = keepScore(e, r, year);
    if (s < worstScore) { worstScore = s; worst = r; }
  }
  e.set('other', worst, other);
  e.set('aff', worst, 0);
  e.set('shared', worst, 0);
  e.set('owed', worst, 0);
  e.set('clash', worst, 0);
  e.set('last', worst, year);
  return worst;
}

/** Working together: both sides remember it, warmly or not. */
export function workedTogether(e: EdgeDraft, a: number, b: number, dAff: number, year: number): void {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const r = ensure(e, x, y, year);
    e.set('aff', r, clamp(e.get('aff', r) + dAff, -100, 100));
    e.set('shared', r, Math.min(255, e.get('shared', r) + 1));
    e.set('last', r, year);
  }
}

export function nudge(e: EdgeDraft, a: number, b: number, dAff: number, year: number): void {
  const r = ensure(e, a, b, year);
  e.set('aff', r, clamp(e.get('aff', r) + dAff, -100, 100));
  e.set('last', r, year);
}

/** A clash: you both went for the same thing and one of you got it. */
export function clashed(e: EdgeDraft, a: number, b: number, year: number): void {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const r = ensure(e, x, y, year);
    e.set('clash', r, Math.min(255, e.get('clash', r) + 1));
    e.set('aff', r, clamp(e.get('aff', r) - 3, -100, 100));
    e.set('last', r, year);
  }
}

export function affinity(e: EdgeReader, a: number, b: number): number {
  const r = slotOf(e, a, b);
  return r < 0 ? 0 : e.get('aff', r);
}

export function hasClash(e: EdgeReader, a: number, b: number): boolean {
  const r = slotOf(e, a, b);
  return r >= 0 && e.get('clash', r) > 0;
}

export function favoursOwed(e: EdgeReader, debtor: number, creditor: number): number {
  const r = slotOf(e, debtor, creditor);
  return r >= 0 ? e.get('owed', r) : 0;
}

export type EdgeWord = 'stranger' | 'familiar' | 'ally' | 'loyal' | 'rival' | 'estranged';

export function edgeWord(aff: number, shared: number, clash: number): EdgeWord {
  if (clash >= 2 && aff < 25) return 'rival';
  if (aff <= -25) return 'estranged';
  if (aff >= 70) return 'loyal';
  if (aff >= 40) return 'ally';
  if (aff >= 12 || shared > 0) return 'familiar';
  return 'stranger';
}

export const EDGE_WORDS: Record<EdgeWord, string> = {
  stranger: 'someone you haven’t really met', familiar: 'someone you know', ally: 'someone in your corner',
  loyal: 'someone who’d cast you sight unseen', rival: 'someone whose career keeps crossing yours', estranged: 'someone who isn’t returning your calls',
};

/** A person's slots, strongest first. */
export function slotsOf(e: EdgeReader, person: number): number[] {
  const rows: number[] = [];
  const base = person * SLOTS;
  for (let k = 0; k < SLOTS; k++) if (e.get('other', base + k) >= 0) rows.push(base + k);
  return rows.sort((x, y) => Math.abs(e.get('aff', y)) + 8 * e.get('shared', y) - (Math.abs(e.get('aff', x)) + 8 * e.get('shared', x)));
}

/** The one way a favour is earned (+) or called in (-). Nobody is owed more than three. */
export function changeOwed(e: EdgeDraft, row: number, delta: number): void {
  e.set('owed', row, Math.min(3, e.get('owed', row) + delta));
}
