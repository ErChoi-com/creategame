/**
 * The one way anyone's calendar changes (open-calendar §3.3). `booked` is a bit per quarter, bit 0
 * being this quarter. No other file writes it; test/layering.test.ts enforces it. The player's job
 * list, which says what the booked quarters hold, stays with the booking helpers in beats.ts.
 */

/** Any draft that holds the people table. */
export interface CalendarDraft {
  readonly people: {
    get(col: 'booked', person: number): number;
    set(col: 'booked', person: number, value: number): void;
  };
}

/** Take the quarters in `mask`. */
export function bookQuarters(d: CalendarDraft, person: number, mask: number): void {
  d.people.set('booked', person, d.people.get('booked', person) | mask);
}

/** Give the quarters in `mask` back. */
export function freeQuarters(d: CalendarDraft, person: number, mask: number): void {
  d.people.set('booked', person, d.people.get('booked', person) & ~mask);
}

/** A quarter passes: everyone's calendar moves up by one. */
export function passQuarter(d: { readonly people: { readonly size: number; write(col: 'booked'): { [i: number]: number } } }): void {
  const booked = d.people.write('booked');
  for (let i = 0; i < d.people.size; i++) booked[i] = (booked[i] as number) >> 1;
}
