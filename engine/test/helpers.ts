import { readFileSync } from 'node:fs';
import { expect } from 'vitest';

/** Load a vector file written by engine/tools/dump_vectors.py. */
export function vectors<T>(name: string): T[] {
  return JSON.parse(readFileSync(new URL(`./vectors/${name}.json`, import.meta.url), 'utf-8')) as T[];
}

/** Relative-or-absolute closeness for parity with the Python reference. */
export function close(actual: number, expected: number, tol = 1e-9): void {
  const scale = Math.max(1, Math.abs(expected));
  if (Math.abs(actual - expected) > tol * scale) {
    expect(actual).toBe(expected);
  }
}

/** A studios table with one kind and no culture moved yet: tendencies read the founding culture. */
export function kindOnly(kind: number): { get(name: string, row: number): number } {
  return { get: (name: string) => (name === 'kind' ? kind : 0) };
}
