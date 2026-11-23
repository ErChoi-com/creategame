/**
 * design/open-calendar-redesign.md §11.1 and §12 — where a life starts. A starting point is only a
 * set of starting values the engine already has (craft, gift, the Standing meters, recognition,
 * cash, age, a Persona lane, an ambition lean) plus **real people you already know**: contacts are
 * existing NPCs, so where you came from is who you can call. Nothing is scripted after the start.
 *
 * Two ways in: one of the presets below, or `custom`, where the player spends a small point budget
 * across five dials (CUSTOM). Both resolve to the same `Start` record.
 */
import type { Rng } from '../core/rng.ts';
import type { Ambition } from '../actor/ambition.ts';
import { standingScore } from '../actor/standing.ts';
import { nudge } from '../contacts/edges.ts';
import type { WorldDraft } from './draft.ts';
import { FLAG, ROLE } from './world.ts';

type Role = 'actor' | 'director' | 'producer';
/** "Who you already know": `count` living people in `role`, aged within `ages`, at `affinity`. `relation` is a code; the story layer words it (history.ts RELATION_WORDS). */
interface Contact { readonly role: Role; readonly count: number; readonly affinity: number; readonly ages: readonly [number, number]; readonly relation: string }

/** A resolved start: what `Game.create` turns into the player's row and first relationships. */
export interface Start {
  readonly age: number;
  readonly craft: number; readonly gift: number;
  readonly recognition: number; readonly heat: number; readonly prestige: number; readonly affection: number; readonly notoriety: number;
  readonly cash: number;
  readonly lean: Ambition | null;
  readonly lane: readonly [string, string] | null; readonly laneStrength: number;
  readonly contacts: readonly Contact[];
  /** A famous parent: the highest-standing living actor or director of the right age becomes family. */
  readonly parent: boolean;
}

interface Preset extends Omit<Start, 'gift' | 'lean'> {
  readonly name: string; readonly tagline: string;
  /** `gift` is a centre; the start rolls ±`spread` around it, so the same preset plays differently. */
  readonly gift: number; readonly spread: number; readonly lean: Ambition;
}

const c = (role: Role, count: number, affinity: number, ages: readonly [number, number], relation: string): Contact => ({ role, count, affinity, ages, relation });

export const BACKGROUNDS = {
  drama_school: {
    name: 'Drama school', tagline: 'Three years of voice and movement, and the student loans to prove it.', age: 22,
    craft: 62, gift: 45, spread: 10, recognition: 2, heat: 3, prestige: 6, affection: 3, notoriety: 0, cash: -0.04, lean: 'work',
    lane: null, laneStrength: 0, parent: false,
    contacts: [c('actor', 3, 35, [20, 26], 'classmate'), c('director', 1, 20, [30, 70], 'teacher')],
  },
  child_star: {
    name: 'Former child star', tagline: 'Everyone knows your face from a sitcom you can’t stand to watch.', age: 22,
    craft: 40, gift: 55, spread: 10, recognition: 40, heat: 8, prestige: 0, affection: 18, notoriety: 14, cash: 0.35, lean: 'fortune',
    lane: ['comedy', 'everyman'], laneStrength: 45, parent: false,
    contacts: [c('actor', 2, 40, [18, 60], 'castmate'), c('producer', 1, 25, [35, 70], 'show_producer')],
  },
  internet_famous: {
    name: 'Internet famous', tagline: 'Two million followers, zero credits, and critics who already hate you.', age: 21,
    craft: 18, gift: 58, spread: 15, recognition: 32, heat: 14, prestige: 0, affection: 10, notoriety: 12, cash: 0.15, lean: 'fortune',
    lane: ['comedy', 'romantic'], laneStrength: 15, parent: false, contacts: [],
  },
  industry_family: {
    name: 'Industry family', tagline: 'Your parent’s name opens every door. It follows you through them, too.', age: 22,
    craft: 45, gift: 42, spread: 12, recognition: 10, heat: 5, prestige: 3, affection: 2, notoriety: 6, cash: 2, lean: 'voice',
    lane: null, laneStrength: 0, parent: true,
    contacts: [c('producer', 2, 20, [35, 75], 'family_friend')],
  },
  stage_veteran: {
    name: 'Stage veteran', tagline: 'Fifteen years of eight shows a week. The camera has never met you.', age: 34,
    craft: 74, gift: 50, spread: 8, recognition: 6, heat: 2, prestige: 10, affection: 4, notoriety: 0, cash: 0.05, lean: 'run',
    lane: ['drama', 'authority'], laneStrength: 15, parent: false,
    contacts: [c('director', 2, 30, [35, 75], 'theatre_director'), c('actor', 1, 30, [28, 60], 'stage_partner')],
  },
  stunt_performer: {
    name: 'Stunt performer', tagline: 'You’ve been set on fire for other people’s close-ups.', age: 26,
    craft: 35, gift: 45, spread: 10, recognition: 4, heat: 3, prestige: 0, affection: 6, notoriety: 0, cash: 0.08, lean: 'franchise',
    lane: ['action', 'hero'], laneStrength: 25, parent: false,
    contacts: [c('actor', 3, 25, [25, 55], 'doubled'), c('director', 1, 25, [30, 65], 'action_director')],
  },
  second_career: {
    name: 'Second career', tagline: 'You quit the law at forty-one. Your family thinks you’ve lost your mind.', age: 41,
    craft: 30, gift: 55, spread: 15, recognition: 1, heat: 2, prestige: 2, affection: 2, notoriety: 0, cash: 0.6, lean: 'prize',
    lane: ['drama', 'authority'], laneStrength: 10, parent: false,
    contacts: [c('producer', 1, 15, [40, 70], 'client')],
  },
  off_the_bus: {
    name: 'Off the bus', tagline: 'No training, no money, no one. A face, and a feeling you can’t explain.', age: 19,
    craft: 12, gift: 52, spread: 30, recognition: 0, heat: 2, prestige: 0, affection: 2, notoriety: 0, cash: 0.006, lean: 'prize',
    lane: null, laneStrength: 0, parent: false, contacts: [],
  },
} as const satisfies Record<string, Preset>;
export type BackgroundKey = keyof typeof BACKGROUNDS;

/**
 * Build your own start: five dials, 0–4 each, from a budget of 10 points. Starting older buys
 * experience: +1 point from 30, +2 from 38 (you trade years of career for a head start). Each dial
 * level is described in words, the same words the UI shows.
 */
export const CUSTOM = {
  budget: 10,
  ageRange: [19, 45] as const,
  ageBonus: [[30, 1], [38, 2]] as const,
  dials: {
    training: { label: 'Training', levels: ['None at all', 'A few classes', 'A good program', 'Years of serious work', 'The best schools, and it shows'] },
    talent: { label: 'Natural talent', levels: ['You work for every frame', 'Some days it’s there', 'The camera likes you', 'People stop and watch', 'Once in a generation'] },
    fame: { label: 'Already known', levels: ['Nobody', 'A local face', 'Recognised online', 'Famous for something else', 'A household name, for better or worse'] },
    money: { label: 'Money', levels: ['Nothing', 'A few months of rent', 'A cushion', 'Comfortable', 'You’ll never need to work'] },
    connections: { label: 'Connections', levels: ['You know no one', 'A friend in the business', 'A few people', 'A real circle', 'Everyone takes your call'] },
  },
} as const;
type Dial = keyof typeof CUSTOM.dials;
export interface CustomStart {
  readonly age: number;
  readonly training: number; readonly talent: number; readonly fame: number; readonly money: number; readonly connections: number;
  /** Optional Persona lane, e.g. ['action', 'hero']; omitted means the town has no read on you yet. */
  readonly lane?: readonly [string, string];
}

const CRAFT = [15, 30, 45, 60, 75];
const GIFT = [35, 45, 55, 65, 75];
const RECOGNITION = [0, 8, 18, 30, 42];
const HEAT = [2, 4, 7, 10, 14];
const NOTORIETY = [0, 1, 4, 8, 12]; // fame has a cost: being known for something else follows you
const CASH = [0.005, 0.03, 0.15, 0.6, 2];
const CONNECTIONS: readonly (readonly Contact[])[] = [
  [],
  [c('actor', 1, 35, [18, 60], 'friend')],
  [c('actor', 2, 30, [18, 60], 'friend'), c('director', 1, 20, [28, 70], 'acquaintance')],
  [c('actor', 2, 35, [18, 60], 'friend'), c('director', 1, 30, [28, 70], 'acquaintance'), c('producer', 1, 25, [30, 75], 'acquaintance')],
  [c('actor', 3, 40, [18, 60], 'friend'), c('director', 2, 35, [28, 75], 'friend'), c('producer', 2, 30, [30, 75], 'friend')],
];

export function customBudget(age: number): number {
  return CUSTOM.budget + CUSTOM.ageBonus.reduce((n, [from, bonus]) => (age >= from ? bonus : n), 0);
}

function customStart(s: CustomStart | undefined, r: Rng): Start {
  if (!s) throw new Error('background "custom" needs custom starting values');
  const [lo, hi] = CUSTOM.ageRange;
  if (!Number.isInteger(s.age) || s.age < lo || s.age > hi) throw new Error(`age must be a whole number from ${lo} to ${hi}`);
  const dials = Object.keys(CUSTOM.dials) as Dial[];
  for (const k of dials) if (!Number.isInteger(s[k]) || s[k] < 0 || s[k] > 4) throw new Error(`${k} must be 0–4`);
  const spent = dials.reduce((n, k) => n + s[k], 0);
  const budget = customBudget(s.age);
  if (spent > budget) throw new Error(`that's ${spent} points; you have ${budget} at age ${s.age}`);
  return {
    age: s.age, craft: CRAFT[s.training]!, gift: GIFT[s.talent]! + (r.float() * 2 - 1) * 6,
    recognition: RECOGNITION[s.fame]!, heat: HEAT[s.fame]!, prestige: 2, affection: 3 + 2 * s.fame, notoriety: NOTORIETY[s.fame]!,
    cash: CASH[s.money]!, lean: null, lane: s.lane ?? null, laneStrength: s.lane ? 15 : 0, contacts: CONNECTIONS[s.connections]!, parent: false,
  };
}

/** A preset or a custom start, resolved to plain starting values. */
export function resolveStart(key: string, custom: CustomStart | undefined, r: Rng): Start {
  if (key === 'custom') return customStart(custom, r);
  const b = (BACKGROUNDS as Record<string, Preset>)[key];
  if (!b) throw new Error(`unknown background: ${key}`);
  return { ...b, gift: b.gift + (r.float() * 2 - 1) * b.spread };
}

const ROLE_BIT: Record<Role, number> = { actor: ROLE.actor, director: ROLE.director, producer: ROLE.producer };

/** Make the start's contacts real: existing NPCs who already know the player, both ways. */
export function connectStart(d: WorldDraft, s: Start, player: number, year: number, r: Rng): void {
  const p = d.people;
  const living = (i: number) => i !== player && (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive;
  const ageOf = (i: number) => year - p.get('born', i);
  const taken = new Set<number>([player]);
  const link = (other: number, affinity: number, relation: string) => {
    taken.add(other);
    nudge(d.edges, player, other, affinity, year);
    nudge(d.edges, other, player, affinity, year);
    d.emit('connected', [player, other], { relation });
  };
  if (s.parent) {
    let best = -1;
    let bestScore = -1;
    for (let i = 0; i < p.size; i++) {
      if (!living(i) || !(p.get('role', i) & (ROLE.actor | ROLE.director))) continue;
      const a = ageOf(i);
      if (a < 45 || a > 80) continue;
      const sc = standingScore({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
      if (sc > bestScore) { bestScore = sc; best = i; }
    }
    if (best >= 0) link(best, 60, 'parent');
  }
  for (const k of s.contacts) {
    const pool: number[] = [];
    for (let i = 0; i < p.size; i++) {
      if (taken.has(i) || !living(i) || !(p.get('role', i) & ROLE_BIT[k.role])) continue;
      const a = ageOf(i);
      if (a >= k.ages[0] && a <= k.ages[1]) pool.push(i);
    }
    for (let n = 0; n < k.count && pool.length > 0; n++) {
      const at = r.int(0, pool.length - 1);
      link(pool[at]!, k.affinity, k.relation);
      pool.splice(at, 1);
    }
  }
}
