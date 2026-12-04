/**
 * The one way anyone's money changes, person or studio (§11.6). No other file writes the
 * `cash`, `yIncome` (this year's pay) or `floor` (yearly spending) columns; test/layering.test.ts enforces it. How much to move is decided by the caller
 * (the money rules live in life/money.ts). This file only moves it.
 */

/** Whose money. Person and studio ids overlap, so the caller always says which. */
export type Holder = 'person' | 'studio';

interface CashColumn {
  get(col: 'cash', row: number): number;
  set(col: 'cash', row: number, value: number): void;
}

/** Any draft that holds both money columns. */
export interface CashDraft {
  readonly people: CashColumn;
  readonly studios: CashColumn;
}

/** Replace a balance: a new holder, a settled year, a cleared debt. */
export function setCash(d: CashDraft, who: Holder, id: number, amount: number): void {
  (who === 'person' ? d.people : d.studios).set('cash', id, amount);
}

/** Pay in (positive) or take out (negative). */
export function addCash(d: CashDraft, who: Holder, id: number, delta: number): void {
  setCash(d, who, id, (who === 'person' ? d.people : d.studios).get('cash', id) + delta);
}

/**
 * What a person spends in a year. Only writes it: the player's own changes go through
 * changeLiving (inbox.ts), which also charges what a cut costs.
 */
export function setFloor(d: { readonly people: { set(col: 'floor', person: number, value: number): void } }, person: number, amount: number): void {
  d.people.set('floor', person, amount);
}

/** Pay for work. It builds up over the year; the yearly settle taxes it and turns it into cash. */
export function earn(d: { readonly people: { get(col: 'yIncome', person: number): number; set(col: 'yIncome', person: number, value: number): void } }, person: number, amount: number): void {
  d.people.set('yIncome', person, d.people.get('yIncome', person) + amount);
}
