/**
 * The one way what a person does, who represents them, and whether they are alive changes (world-sim-plan §2).
 * No other file writes the `role` or `agent` columns; test/layering.test.ts enforces it. This file also keeps the
 * world's list of the living (World.living), so a scan for a free writer or director walks the living, not
 * everyone who ever lived: the dead stay in the people table as the record.
 */
import type { WorldDraft } from './draft.ts';
import { FLAG, ROLE, type Living, type World } from './world.ts';

const JOBS = Object.keys(ROLE).length;

/** The living list of a people table, built by one scan: for a new world and a loaded save. */
export function livingOf(people: { readonly count: number; get(col: 'role' | 'flags', person: number): number }): Living {
  const all: number[] = [];
  const roles: number[][] = Array.from({ length: JOBS }, () => []);
  for (let i = 0; i < people.count; i++) {
    if (!(people.get('flags', i) & FLAG.alive)) continue;
    all.push(i);
    const role = people.get('role', i);
    for (let k = 0; k < JOBS; k++) if (role & (1 << k)) (roles[k] as number[]).push(i);
  }
  return { all, roles };
}

/** The living list a world or draft holds. */
export function livingIn(w: World | WorldDraft): Living {
  return 'field' in w ? w.field('living') : w.living;
}

/** The living who do this job (one ROLE bit), in ascending id order. */
export function livingWith(l: Living, role: number): readonly number[] {
  return l.roles[31 - Math.clz32(role)] ?? [];
}

// Each draft copies the list once, on its first change, then edits its own copy; the world it came from never changes.
const owned = new WeakMap<WorldDraft, { all: number[]; roles: number[][] }>();
function own(d: WorldDraft): { all: number[]; roles: number[][] } {
  let m = owned.get(d);
  if (!m) {
    const l = d.field('living');
    m = { all: [...l.all], roles: l.roles.map((ids) => [...ids]) };
    owned.set(d, m);
    d.set('living', m);
  }
  return m;
}

function at(ids: readonly number[], person: number): number {
  let lo = 0, hi = ids.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((ids[mid] as number) < person) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function insert(ids: number[], person: number): void {
  const k = at(ids, person);
  if (ids[k] !== person) ids.splice(k, 0, person);
}

function remove(ids: number[], person: number): void {
  const k = at(ids, person);
  if (ids[k] === person) ids.splice(k, 1);
}

const alive = (d: WorldDraft, person: number): boolean => (d.people.get('flags', person) & FLAG.alive) !== 0;

/** A person's jobs (ROLE bits). */
export function setRole(d: WorldDraft, person: number, roles: number): void {
  const before = d.people.get('role', person);
  d.people.set('role', person, roles);
  if (before === roles || !alive(d, person)) return;
  const m = own(d);
  for (let k = 0; k < JOBS; k++) {
    const bit = 1 << k;
    if (roles & bit && !(before & bit)) insert(m.roles[k] as number[], person);
    else if (!(roles & bit) && before & bit) remove(m.roles[k] as number[], person);
  }
}

/** Take up a job without giving up the others. */
export function addRole(d: WorldDraft, person: number, role: number): void {
  setRole(d, person, d.people.get('role', person) | role);
}

/** Someone new is alive: a debut, or a person at world creation. */
export function bringToLife(d: WorldDraft, person: number): void {
  d.people.set('flags', person, d.people.get('flags', person) | FLAG.alive);
  const m = own(d);
  insert(m.all, person);
  const role = d.people.get('role', person);
  for (let k = 0; k < JOBS; k++) if (role & (1 << k)) insert(m.roles[k] as number[], person);
}

/** A death. The person stays in the table, with their record; they leave the living. */
export function die(d: WorldDraft, person: number): void {
  d.people.set('flags', person, d.people.get('flags', person) & ~FLAG.alive);
  const m = own(d);
  remove(m.all, person);
  for (const ids of m.roles) remove(ids, person);
}

/** Who represents them; -1 for nobody. */
export function setAgent(d: WorldDraft, person: number, agent: number): void {
  d.people.set('agent', person, agent);
}
