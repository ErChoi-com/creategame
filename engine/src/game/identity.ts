/**
 * The one way what a person does, and who represents them, changes (world-sim-plan §2). No other file writes
 * the `role` or `agent` columns; test/layering.test.ts enforces it.
 */

/** Any draft that holds the people table. */
export interface IdentityDraft {
  readonly people: {
    get(col: 'role', person: number): number;
    set(col: 'role' | 'agent', person: number, value: number): void;
  };
}

/** A new person's jobs (ROLE bits). */
export function setRole(d: IdentityDraft, person: number, roles: number): void {
  d.people.set('role', person, roles);
}

/** Take up a job without giving up the others. */
export function addRole(d: IdentityDraft, person: number, role: number): void {
  setRole(d, person, d.people.get('role', person) | role);
}

/** Who represents them; -1 for nobody. */
export function setAgent(d: IdentityDraft, person: number, agent: number): void {
  d.people.set('agent', person, agent);
}
