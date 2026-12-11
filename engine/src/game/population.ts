/**
 * world-sim-plan §2 and §0: the population — about 10,000 actors, 1,000 directors and producers,
 * 1,000 agents, critics and executives, at 100 studios. People are created as the world needs
 * them (debuts), with ambition weights drawn from a Dirichlet so most people lean one or two ways
 * (open-calendar §11.1).
 */
import { clamp } from '../core/util.ts';
import { EventLog } from '../core/events.ts';
import { Purpose, stream, type Rng } from '../core/rng.ts';
import { addSlots } from '../contacts/edges.ts';
import { makesFilms, STUDIO_KINDS } from '../studio/studios.ts';
import { TECH_START } from '../studio/tech.ts';
import { COMPANY_RANGES } from '../studio/companies.ts';
import { eraYears, initialHeat } from '../world/genres.ts';
import { WorldDraft } from './draft.ts';
import { emptyTables, FLAG, ROLE, START_YEAR, type PEOPLE, type World } from './world.ts';
import { newPlayerState } from './player.ts';
import { setCash } from './cash.ts';
import { setStat } from './stats.ts';
import { bringToLife, livingOf, setRole, setAgent } from './identity.ts';
import { GENRES } from '../actor/persona.ts';

export interface PersonSpec {
  readonly role: number;
  readonly born: number;
  readonly weights: readonly number[];
  readonly craft: number;
  readonly gift: number;
  readonly heat: number;
  readonly prestige: number;
  readonly affection: number;
  readonly notoriety: number;
  readonly recognition: number;
  readonly cash: number;
  readonly credits: number;
  readonly genreLane: number;
  readonly typeLane: number;
  readonly laneStrength: number;
  readonly drive: number;
  readonly flags?: number;
}

type Col = keyof typeof PEOPLE;

/** Add one person (and their relationship slots); returns the id. */
export function addPerson(d: WorldDraft, s: PersonSpec, year: number): number {
  const p = d.people;
  const i = p.add();
  addSlots(d.edges);
  setRole(d, i, s.role);
  p.set('born', i, s.born);
  p.set('cohort', i, year);
  const flags = s.flags ?? FLAG.alive;
  p.set('flags', i, flags & ~FLAG.alive);
  s.weights.forEach((w, k) => p.set(`w${k}` as Col, i, w));
  setStat(d, i, 'drive', s.drive);
  setStat(d, i, 'craft', s.craft);
  setStat(d, i, 'gift', s.gift);
  setStat(d, i, 'heat', s.heat);
  p.set('heatLast', i, clamp(s.heat, 0, 100));
  setStat(d, i, 'prestige', s.prestige);
  setStat(d, i, 'affection', s.affection);
  setStat(d, i, 'notoriety', s.notoriety);
  setStat(d, i, 'recognition', s.recognition);
  for (let g = 0; g < GENRES.length; g++) p.set(`g${g}` as Col, i, g === s.genreLane ? 20 + s.laneStrength : 20);
  for (let t = 0; t < 6; t++) p.set(`t${t}` as Col, i, t === s.typeLane ? 20 + s.laneStrength : 20);
  for (let k = 0; k < 6; k++) p.set(`k${k}` as Col, i, 20);
  setCash(d, 'person', i, s.cash);
  setAgent(d, i, -1);
  p.set('credits', i, s.credits);
  p.set('lastCredit', i, s.credits > 0 ? year - 1 : 0);
  if (flags & FLAG.alive) bringToLife(d, i);
  return i;
}

/** Most people are unknown; a few are famous (a heavy tail, as the industry is). */
function tailMeter(r: Rng, centre: number, spread: number): number {
  return clamp(Math.exp(r.gauss(Math.log(centre), spread)), 0, 98);
}

function typeForAge(age: number, r: Rng): number {
  if (age < 30) return r.pick([0, 1, 1, 3]);
  if (age < 45) return r.pick([0, 1, 2, 3, 4]);
  return r.pick([2, 4, 4, 5, 5]);
}

/** A new actor entering the industry, or (at world creation) one already in it. */
export function actorSpec(r: Rng, year: number, age: number, established: boolean): PersonSpec {
  const years = established ? Math.max(0, age - 22) : 0;
  const heat = established ? tailMeter(r, 9, 0.95) : r.uniform(1, 6);
  const prestige = established ? tailMeter(r, 10, 0.9) : r.uniform(1, 6);
  const credits = established ? Math.round(years * clamp(0.15 + heat / 60, 0, 1.5) * r.uniform(0.5, 1.3)) : 0;
  return {
    role: ROLE.actor, born: year - age, weights: r.dirichlet(6, 0.6),
    craft: r.gauss(38, 13) + Math.min(years, 25) * 0.9, gift: r.gauss(45, 15),
    heat, prestige, affection: established ? tailMeter(r, 9, 0.9) : r.uniform(1, 6), notoriety: tailMeter(r, 4, 0.9),
    recognition: established ? clamp(heat * 0.6 + r.uniform(0, 10), 0, 60) : r.uniform(0, 4),
    cash: established ? Math.exp(r.gauss(Math.log(0.05 + heat * 0.08), 0.8)) : r.uniform(0.005, 0.04), credits,
    genreLane: r.int(0, GENRES.length - 1), typeLane: typeForAge(age, r), laneStrength: Math.min(60, credits * 3), drive: clamp(r.gauss(58, 12), 10, 95),
  };
}

export function directorSpec(r: Rng, year: number, age: number, established: boolean): PersonSpec {
  const prestige = established ? tailMeter(r, 18, 0.8) : r.uniform(3, 12);
  const w = r.dirichlet(6, 0.6);
  w[5] = (w[5] as number) + 0.3; // directors lean toward The Voice
  const s = w.reduce((a, b) => a + b, 0);
  return {
    role: ROLE.director, born: year - age, weights: w.map((x) => x / s),
    craft: r.gauss(52, 14) + (established ? Math.min(age - 30, 20) * 0.5 : 0), gift: r.gauss(50, 15),
    heat: established ? tailMeter(r, 12, 0.8) : r.uniform(2, 8), prestige, affection: r.uniform(5, 30), notoriety: tailMeter(r, 4, 0.8),
    recognition: 10, cash: r.uniform(0.1, 3), credits: established ? r.int(0, 15) : 0,
    genreLane: r.int(0, GENRES.length - 1), typeLane: 0, laneStrength: 20, drive: clamp(r.gauss(60, 10), 10, 95),
  };
}

export function otherSpec(r: Rng, year: number, role: number, age = r.int(28, 70)): PersonSpec {
  return {
    role, born: year - age, weights: r.dirichlet(6, 0.6), craft: r.gauss(50, 12), gift: r.gauss(50, 12),
    heat: tailMeter(r, 15, 0.8), prestige: tailMeter(r, 20, 0.7), affection: r.uniform(5, 30), notoriety: tailMeter(r, 3, 0.7),
    recognition: 0, cash: r.uniform(0.2, 4), credits: 0, genreLane: r.int(0, GENRES.length - 1), typeLane: 0, laneStrength: 0, drive: clamp(r.gauss(60, 10), 10, 95),
  };
}

/** A screenwriter (§7.4). Craft is the page: it sets how good their scripts are. */
export function writerSpec(r: Rng, year: number, age: number, established: boolean): PersonSpec {
  return {
    role: ROLE.writer, born: year - age, weights: r.dirichlet(6, 0.6), craft: r.gauss(60, 12), gift: r.gauss(50, 15),
    heat: tailMeter(r, 6, 0.8), prestige: established ? tailMeter(r, 14, 0.8) : r.uniform(2, 10), affection: r.uniform(5, 30), notoriety: tailMeter(r, 3, 0.7),
    recognition: 0, cash: r.uniform(0.05, 1.5), credits: established ? r.int(0, 12) : 0, genreLane: r.int(0, GENRES.length - 1), typeLane: 0, laneStrength: 20, drive: clamp(r.gauss(60, 10), 10, 95),
  };
}

export interface WorldSize {
  readonly actors: number;
  readonly directors: number;
  readonly writers: number;
  readonly producers: number;
  readonly agents: number;
  readonly critics: number;
  readonly execs: number;
  /** Fraction of each studio kind's count to create (1 = the full 100 studios). */
  readonly studios: number;
}

export const FULL: WorldSize = { actors: 10000, directors: 1200, writers: 800, producers: 400, agents: 300, critics: 100, execs: 600, studios: 1 };
/** About 180 films a year for 3,000 actors: the same competition per part as FULL, at a quarter of the cost. */
export const MEDIUM: WorldSize = { actors: 3000, directors: 360, writers: 240, producers: 120, agents: 90, critics: 30, execs: 180, studios: 0.3 };
export const SMALL: WorldSize = { actors: 1200, directors: 180, writers: 100, producers: 40, agents: 40, critics: 15, execs: 40, studios: 0.15 };

/** A young age, skewed toward the twenties and thirties. */
function actorAge(r: Rng): number {
  return Math.round(clamp(18 + Math.abs(r.gauss(0, 18)), 18, 85));
}

export function createWorld(seed: number, size: WorldSize): World {
  const r = stream(seed, Purpose.world);
  const tables = emptyTables();
  const base: World = {
    seed, q: 0, ...tables, living: livingOf(tables.people), live: [], genreHeat: initialHeat(r, GENRES.length), norms: null, era: 0, nextEraYear: START_YEAR + eraYears(r),
    log: EventLog.empty(), player: newPlayerState(-1, '', '', 'work'), cursor: null, targets: { actors: size.actors, directors: size.directors, writers: size.writers, agents: size.agents, producers: size.producers + size.execs, critics: size.critics },
  };
  const d = new WorldDraft(base);
  // How many companies of each kind: each world draws its own (companies-plan §2), on a stream of its own so the
  // people drawn below stay the same. Media groups come last, then take their share of the studios.
  const rc = stream(seed, Purpose.companies, 0, 0);
  const groups: number[] = [];
  for (const kind of STUDIO_KINDS) {
    const n = Math.max(1, Math.round(rc.uniform(kind.count[0], kind.count[1]) * size.studios));
    const k = STUDIO_KINDS.indexOf(kind);
    for (let j = 0; j < n; j++) {
      const s = d.studios.add();
      d.studios.set('kind', s, k);
      setCash(d, 'studio', s, kind.startCash * (makesFilms(k) ? r : rc).uniform(0.6, 1.4));
      // Tech (game/tech.ts): a world is born at the current state of the art, middling
      // on all four tracks — studios must invest to reach the frontier, and fall behind
      // when they stop.
      for (const track of ['techDist', 'techProd', 'techMkt', 'techMerch'] as const) d.studios.set(track, s, TECH_START);
      if (!makesFilms(k)) groups.push(s);
    }
  }
  // Some studios already belong to a group, bought some years before the game begins; the richer groups own more.
  const owned = rc.uniform(...COMPANY_RANGES.ownedShare);
  const groupCash = groups.reduce((a, g) => a + d.studios.get('cash', g), 0);
  for (let s = 0; s < d.studios.size && groupCash > 0; s++) {
    if (!makesFilms(d.studios.get('kind', s)) || !rc.chance(owned)) continue;
    let at = rc.float() * groupCash, g = 0;
    while (g < groups.length - 1 && (at -= d.studios.get('cash', groups[g]!)) > 0) g++;
    d.studios.set('owner', s, groups[g]! + 1);
    d.studios.set('since', s, START_YEAR - Math.round(rc.uniform(...COMPANY_RANGES.heldYears)));
  }
  const year = START_YEAR;
  for (let k = 0; k < size.actors; k++) addPerson(d, actorSpec(r, year, actorAge(r), true), year);
  for (let k = 0; k < size.directors; k++) addPerson(d, directorSpec(r, year, r.int(28, 72), true), year);
  for (let k = 0; k < size.producers; k++) addPerson(d, otherSpec(r, year, ROLE.producer), year);
  for (let k = 0; k < size.agents; k++) addPerson(d, otherSpec(r, year, ROLE.agent), year);
  for (let k = 0; k < size.critics; k++) addPerson(d, otherSpec(r, year, ROLE.critic), year);
  for (let k = 0; k < size.execs; k++) addPerson(d, otherSpec(r, year, ROLE.producer), year);
  // Established actors already have agents.
  const p = d.people;
  const agents: number[] = [];
  for (let i = 0; i < p.size; i++) if (p.get('role', i) === ROLE.agent) agents.push(i);
  for (let i = 0; i < p.size; i++) {
    if (p.get('role', i) !== ROLE.actor) continue;
    const visible = p.get('heat', i) + p.get('recognition', i);
    if (agents.length && r.chance(clamp(visible / 50, 0.05, 0.95))) setAgent(d, i, r.pick(agents));
  }
  // Writers come last and on their own stream, so everyone drawn above stays the same person.
  const rw = stream(seed, Purpose.writer);
  for (let k = 0; k < size.writers; k++) addPerson(d, writerSpec(rw, year, rw.int(26, 70), true), year);
  return d.seal();
}

