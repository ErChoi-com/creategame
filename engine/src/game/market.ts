/**
 * world-sim-plan §5.1–§5.2 and open-calendar §3.3–§3.4, §12.3: the slate and the casting market.
 * Studios greenlight films. For every part, the production's people choose by their own utility
 * (part-04 §4.4): who they can see (exposure), how well each fits, and how likely each is to say
 * yes, which they learn from what that person has taken and turned down (the Persona's third
 * vector, never a declared ambition). The chosen person answers with the same TakeRole/PassRole
 * actions, player or NPC; a person wants a role by their own ambition weights over its facts.
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream, type Rng } from '../core/rng.ts';
import type { ActionView } from '../core/interfaces.ts';
import { appeal, KINDS, type FilmKind, type RoleFacts } from '../actor/ambition.ts';
import { fee, fitScore, offerProbability, quartersFor, utility, DIRECT_OFFER_MARGIN, roleVolume, BREAKING_TYPE_THRESHOLD, typecastingPenalty } from '../actor/casting.ts';
import { legibility, TYPES, GENRE_WORDS, GENRES, TYPE_WORDS } from '../actor/persona.ts';
import { quote, standingScore, type Standing } from '../actor/standing.ts';
import { directorSkill } from '../director/director.ts';
import { agencyKind, agentBlend, agentReach } from '../leverage/agents.ts';
import { calculateNegotiationLeverage, evaluateCounterOffer } from '../leverage/deals.ts';
import { affinity, hasClash, slotsOf } from '../contacts/edges.ts';
import { KIND_GATEKEEPER, KIND_SCRIPT, KIND_SLOTS, KIND_WORDS, STUDIO_KINDS } from '../studio/studios.ts';
import { sequelChance } from '../genre/franchise.ts';
import { bidFor, transferFranchise } from './franchise_sale.ts';
import { greenlightProbability, MOMENTUM_DEATH_FLOOR, MOMENTUM_DECAY, packageStrength, projectDifficulty } from '../director/development.ts';
import { evaluateDirectorFriction, studioTendencies } from '../studio/tendencies.ts';
import { filmTitle, personName, studioName } from '../core/names.ts';
import { quarterWords } from '../story/words.ts';
import { WorldAction, costWords, money } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { isPlayer, player, pushItem, setPlayer } from './inbox.ts';
import { bookingMask, BILLING, FILM_FLAGS, FILMS, FLAG, quarterOf, ROLE, STAGE, yearOf, type PEOPLE, type World } from './world.ts';
import type { TableDraft } from '../core/store.ts';
import { onBooked } from './beats.ts';

/** Affinity a director needs before handing you a part outright (§4.4). */
const DIRECTOR_AFFINITY_OFFER = 70;
/**
 * §4.4 / §4.9 age gates, switched off for a playtest pass (2026-11-22): the player's ±9-year
 * application window and the role-volume multiplier on Utility. With both on, anyone 27 or under
 * scored 0 on most supporting and bit parts (the character lane's volume is 0 there, and 0 ** 0.3
 * is still 0), and 78% of a young player's applications missed on age alone. Python's aging.py
 * uses role volume to thin listings, never to scale Utility. Fit's ageMismatchPenalty still
 * prices a part far from your age while this is off.
 */
const AGE_GATES = false;
/** CAST flags bit: this offer came without an application. */
const DIRECT_FLAG = 2;
/** Chance a studio looks at you for a film you did not pitch (§14.7). */
const STUDIO_DIRECT_ODDS = 0.25;
/** Standing a studio needs to think of you as a director, if you have not directed before (§14.7). */
const DIRECTING_STANDING = 35;

type PD = TableDraft<typeof PEOPLE>;
type Col = keyof typeof PEOPLE;
type Reader = { get(c: Col, i: number): number };

function standing(p: Reader, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

function weights(p: Reader, i: number): number[] {
  return [p.get('w0', i), p.get('w1', i), p.get('w2', i), p.get('w3', i), p.get('w4', i), p.get('w5', i)];
}

/** Whose wants pick which parts you go up for: yours, blended with a big agency's own (§11.3). */
function submitWeights(p: Reader, i: number): number[] {
  const own = weights(p, i);
  const a = p.get('agent', i);
  if (a < 0) return own;
  const blend = agentBlend(agencyKind(standingScore(standing(p, a))));
  const theirs = weights(p, a);
  return own.map((x, k) => (1 - blend) * x + blend * (theirs[k] as number));
}

function age(p: Reader, i: number, q: number): number {
  return yearOf(q) - p.get('born', i);
}

function busy(p: Reader, i: number, mask: number): boolean {
  return (p.get('booked', i) & mask) !== 0;
}

/** How much an agent multiplies your exposure (one rule, used at both grains). */
export function agentFactor(p: Reader, i: number): number {
  const a = p.get('agent', i);
  if (a < 0) return 1;
  const reach = standingScore(standing(p, a));
  return agentReach(agencyKind(reach), reach, p.get('clients', a));
}

/** How visible a person is to casting this quarter (the NPC grain of applying). */
function exposure(p: Reader, i: number): number {
  return (3 + p.get('recognition', i) + 0.7 * p.get('heat', i) + 0.3 * p.get('prestige', i)) * agentFactor(p, i);
}

/** The learned chance this person says yes to a film of this kind (the Persona's third vector). */
export function willingness(p: Reader, i: number, kind: number): number {
  return clamp(0.35 + p.get(`k${kind}` as Col, i) / 40, 0.35, 2.5);
}

const TYPE_AGES: Record<string, readonly [number, number]> = {
  hero: [24, 46], romantic: [19, 36], villain: [28, 62], everyman: [24, 58], character: [26, 78], authority: [44, 80],
};
const LANE_OF: Record<string, 'young' | 'character' | 'lead'> = {
  hero: 'lead', romantic: 'young', villain: 'character', everyman: 'lead', character: 'character', authority: 'character',
};

export interface Pool { readonly bands: readonly { ids: number[]; cum: number[] }[] }

const band = (a: number): number => clamp(Math.floor((a - 16) / 4), 0, 18);

/** Free NPC actors by age band with cumulative exposure. The player enters through applications. */
export function buildPool(d: WorldDraft): Pool {
  const p = d.people;
  const q = d.field('q');
  const pl = player(d);
  const bands = Array.from({ length: 19 }, () => ({ ids: [] as number[], cum: [] as number[] }));
  for (let i = 0; i < p.size; i++) {
    if ((p.get('role', i) & ROLE.actor) === 0 || i === pl.id) continue;
    if ((p.get('flags', i) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    const b = bands[band(age(p, i, q))] as { ids: number[]; cum: number[] };
    b.ids.push(i);
    b.cum.push((b.cum[b.cum.length - 1] ?? 0) + exposure(p, i));
  }
  return { bands };
}

function sampleBand(b: { ids: number[]; cum: number[] }, r: Rng): number {
  const total = b.cum[b.cum.length - 1] ?? 0;
  if (!b.ids.length || total <= 0) return -1;
  const x = r.float() * total;
  let lo = 0;
  let hi = b.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((b.cum[mid] as number) < x) lo = mid + 1;
    else hi = mid;
  }
  return b.ids[lo] as number;
}

function pickWeighted(r: Rng, items: readonly [string, number][]): string {
  const total = items.reduce((s, [, w]) => s + Math.max(0, w), 0);
  let x = r.float() * total;
  for (const [k, w] of items) {
    x -= Math.max(0, w);
    if (x <= 0) return k;
  }
  return items[items.length - 1]?.[0] ?? '';
}

// ---- the slate ---------------------------------------------------------------------------

export function newFilm(d: WorldDraft, r: Rng, studio: number, kind: FilmKind, genre: number, budget: number, franchise = -1, installment = 0): number {
  const f = d.films;
  const q = d.field('q');
  const id = f.add();
  const start = q + 1 + r.int(0, 1);
  const quarters = quartersFor(budget, kind === 'tv');
  f.set('studio', id, studio);
  f.set('director', id, -1);
  f.set('genre', id, genre);
  f.set('kind', id, KINDS.indexOf(kind));
  f.set('budget', id, budget);
  f.set('script', id, clamp(r.gauss(60 + KIND_SCRIPT[kind], 14), 5, 98));
  f.set('stage', id, STAGE.casting);
  f.set('start', id, start);
  f.set('quarters', id, quarters);
  f.set('release', id, start + quarters + 1);
  f.set('franchise', id, franchise);
  f.set('installment', id, installment);
  f.set('chaos', id, r.float());
  f.set('cast0', id, -1);
  f.set('reserved', id, -1);
  f.set('ev', id, -1);
  f.set('momentum', id, clamp(0.5 + r.gauss(0, 0.05), 0.25, 0.95));
  f.set('shootStyle', id, 0);
  d.set('live', [...d.field('live'), id]);
  return id;
}

/** Steps projects in development: momentum decay, difficulty, package strength, greenlight odds (§14.2). */
export function stepDevelopment(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const f = d.films;
  const p = d.people;
  const pid = player(d).id;
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.development) continue;
    const r = stream(seed, Purpose.development, film, q);
    const studio = f.get('studio', film);
    const studioKind = d.studios.get('kind', studio);
    const tend = studioTendencies(seed, studio, studioKind);
    const dir = f.get('director', film);
    const dirStanding = dir >= 0 ? standingScore(standing(p, dir)) : 40;
    const dirCraft = dir >= 0 ? p.get('craft', dir) : 50;
    const dirPrestige = dir >= 0 ? p.get('prestige', dir) : 30;
    const script = f.get('script', film);
    const genre = f.get('genre', film);
    const heat = d.field('genreHeat')[genre] ?? 50;
    const budget = f.get('budget', film);
    const star = f.get('reserved', film);
    const starBankability = star >= 0 ? p.get('heat', star) : 0;

    let difficultyPenalty = 0;
    if (dir === pid) {
      const rawTrust = player(d).goodwill[studio] ?? 0;
      const frict = evaluateDirectorFriction(
        rawTrust,
        tend.riskAppetite,
        budget,
        dirPrestige,
        dirCraft,
        starBankability,
      );
      difficultyPenalty = frict.difficultyPenalty;
    }

    const diff = projectDifficulty(budget, heat, tend.riskAppetite, difficultyPenalty);
    const pkg = packageStrength(dirStanding, dirCraft, script, starBankability, heat, tend.starReliance);
    const currentMom = f.get('momentum', film);
    const newMom = currentMom * MOMENTUM_DECAY * (1 + r.gauss(0, 0.01));
    f.set('momentum', film, newMom);
    if (newMom < MOMENTUM_DEATH_FLOOR) {
      f.set('stage', film, STAGE.dead);
      if (dir === pid) d.emit('collapsed', [dir], { film });
    } else {
      const pGreen = greenlightProbability(pkg, diff, newMom);
      if (r.chance(pGreen)) {
        f.set('stage', film, STAGE.casting);
        const start = q + 1 + r.int(0, 1);
        f.set('start', film, start);
        f.set('release', film, start + f.get('quarters', film) + 1);
        if (dir === pid) d.emit('pitched', [dir], { scale: 'development', success: true, film });
      }
    }
  }
}

/** Studios greenlight this quarter's films (§5.1). Sequels are greenlit once a year, in winter. */
export function slate(d: WorldDraft, seed: number): void {
  stepDevelopment(d, seed);
  const q = d.field('q');
  const s = d.studios;
  const heat = d.field('genreHeat');
  for (let st = 0; st < s.size; st++) {
    const kind = STUDIO_KINDS[s.get('kind', st)];
    if (!kind) continue;
    const tend = studioTendencies(seed, st, s.get('kind', st));
    const studioWeights: [string, number][] = heat.map((h, g) => [String(g), Math.pow(h, 1.5) * (tend.genreTaste[g] ?? 1.0)]);
    const r = stream(seed, Purpose.slate, st, q);
    const health = clamp(0.6 + s.get('cash', st) / (kind.startCash * 2), 0.3, 1.4);
    const expected = (kind.filmsPerYear / 4) * health;
    const n = Math.floor(expected) + (r.chance(expected - Math.floor(expected)) ? 1 : 0);
    for (let k = 0; k < n; k++) {
      let fk = pickWeighted(r, Object.entries(kind.mix) as [string, number][]) as FilmKind;
      if (fk === 'sequel') fk = 'studio'; // real sequels come from franchises, below
      const [lo, hi] = kind.budget;
      newFilm(d, r, st, fk, Number(pickWeighted(r, studioWeights)), Math.exp(r.uniform(Math.log(lo), Math.log(hi))));
    }
  }
  if (quarterOf(q) === 0) {
    const fr = d.franchises;
    const year = yearOf(q);
    for (let k = 0; k < fr.size; k++) {
      if (!fr.get('alive', k)) continue;
      if (fr.get('playerOwned', k)) continue; // the studio does not make sequels to IP it does not own
      const r = stream(seed, Purpose.franchise, k, year);
      if (!r.chance(sequelChance(fr.get('audience', k), year - fr.get('lastYear', k), fr.get('installments', k)))) continue;
      const kind = STUDIO_KINDS[s.get('kind', fr.get('studio', k))];
      const [lo, hi] = kind?.budget ?? [20, 150];
      const budget = Math.exp(r.uniform(Math.log(Math.max(lo, 20)), Math.log(Math.max(hi, 60)))) * (1 + 0.08 * fr.get('installments', k));
      newFilm(d, r, fr.get('studio', k), 'sequel', fr.get('genre', k), budget, k, fr.get('installments', k) + 1);
      fr.set('lastYear', k, year);
    }
    // Rival studios bid for studio-owned franchises, once a year each: the best bid goes through the one sale path.
    for (let k = 0; k < fr.size; k++) {
      if (!fr.get('alive', k) || fr.get('playerOwned', k)) continue;
      let best = -1, bestBid = 0;
      for (let s = 0; s < d.studios.size; s++) {
        if (s === fr.get('studio', k)) continue;
        const bid = bidFor(d, k, year, s);
        if (bid > bestBid) { best = s; bestBid = bid; }
      }
      if (best >= 0) transferFranchise(d, k, best, year, stream(seed, Purpose.franchise, k + 100000, year), { playerId: -1, cause: -1 });
    }
  }
}

// ---- what a role is to the person deciding ----------------------------------------------------

function facts(d: WorldDraft, person: number, film: number, billing: number, theFee: number, noise: number): RoleFacts {
  const f = d.films;
  const p = d.people;
  const dir = f.get('director', film);
  return {
    scriptRead: f.get('script', film) + noise * Math.max(4, 20 - 0.15 * p.get('craft', person)),
    directorSkill: dir >= 0 ? directorSkill(p.get('craft', dir), p.get('gift', dir), p.get('prestige', dir)) : 45,
    directorPrestige: dir >= 0 ? p.get('prestige', dir) : 30,
    fee: theFee, quote: quote(standing(p, person), 50), budget: f.get('budget', film),
    franchise: f.get('franchise', film) >= 0, series: KINDS[f.get('kind', film)] === 'tv', billing,
  };
}

/** How much a person wants a role (world-sim §4.2's utility with the ambition vector as w_k). */
export function roleAppeal(d: WorldDraft, person: number, film: number, billing: number, theFee: number, q: number, noise = 0): number {
  const p = d.people;
  const want = appeal(weights(p, person), facts(d, person, film, billing, theFee, noise));
  const s = standingScore(standing(p, person));
  const billingTerm = billing === 0 ? 0.3 : billing === 1 ? 0.1 : -0.2;
  const tooBig = (s / 100) * (billing === 2 ? 2.5 : billing === 1 ? 0.8 : 0);
  const tired = p.get('drive', person) < 25 ? 0.6 : 0;
  const old = age(p, person, q) > 70 ? 0.4 : 0;
  return 1.1 + 0.8 * want + billingTerm - tooBig - tired - old;
}

/** The town learns what you say yes to: accepting a kind raises it, passing lowers it (§12.3). */
function learn(p: PD, person: number, kind: number, accepted: boolean): void {
  for (let k = 0; k < 6; k++) {
    const col = `k${k}` as Col;
    const v = p.get(col, person);
    p.set(col, person, clamp(accepted ? (k === kind ? v + 6 : v - 0.8) : k === kind ? v - 4 : v, 0, 100));
  }
}

// ---- the actions: TakeRole and PassRole ----------------------------------------------------

/** Plain facts about an offer, for the inbox view and for any player policy. */
export interface OfferFacts {
  readonly castRow: number;
  readonly film: number;
  readonly title: string;
  readonly billing: string;
  readonly kind: FilmKind;
  readonly genre: string;
  readonly type: string;
  readonly fee: number;
  readonly start: number;
  readonly quarters: number;
  readonly scriptRead: number;
  readonly scriptWords: string;
  readonly director: string;
  readonly directorPrestige: number;
  readonly studio: string;
  readonly franchise: boolean;
  readonly budget: number;
  readonly clash: string | null;
  readonly breaksType: boolean;
}

export function offerFacts(w: World, castRow: number): OfferFacts {
  const film = w.cast.get('film', castRow);
  const kind = KINDS[w.films.get('kind', film)] as FilmKind;
  const pid = w.player.id;
  const start = w.films.get('start', film);
  const n = w.films.get('quarters', film);
  const mask = bookingMask(w.q, start, n);
  const clashWith = w.player.bookings.find((b) => (bookingMask(w.q, b.start, b.quarters) & mask) !== 0);
  const dir = w.films.get('director', film);
  const craft = w.people.get('craft', pid);
  const knows = dir >= 0 && affinity(w.edges, pid, dir) > 10;
  // §4.7's sharpening read: the script reads through noise that narrows with craft and familiarity.
  const sd = Math.max(4, 20 - 0.15 * craft - (knows ? 6 : 0));
  const read = w.films.get('script', film) + sd * stream(w.seed, Purpose.player, film, castRow).gauss();
  const scriptWords = `${read >= 72 ? 'The script is strong' : read >= 58 ? 'The script is decent' : read >= 45 ? 'The script is thin' : 'The script is a mess'}${sd > 12 ? ', you think' : ''}`;
  const g = w.people.get(`g${w.films.get('genre', film)}` as Col, pid);
  const t = w.people.get(`t${w.cast.get('type', castRow)}` as Col, pid);
  return {
    castRow, film, title: filmTitle(w.seed, film, w.films.get('installment', film)), billing: BILLING[w.cast.get('billing', castRow)] ?? 'bit', kind,
    genre: GENRE_WORDS[GENRES[w.films.get('genre', film)] ?? 'drama'], type: TYPE_WORDS[TYPES[w.cast.get('type', castRow)] ?? 'everyman'],
    fee: w.cast.get('fee', castRow), start, quarters: n, scriptRead: read, scriptWords,
    director: dir >= 0 ? personName(w.seed, dir) : 'a director not yet attached', directorPrestige: dir >= 0 ? w.people.get('prestige', dir) : 0,
    studio: studioName(w.seed, w.films.get('studio', film)), franchise: w.films.get('franchise', film) >= 0, budget: w.films.get('budget', film),
    clash: clashWith ? `Clashes with ${filmTitle(w.seed, clashWith.film, w.films.get('installment', clashWith.film))}` : null,
    breaksType: typecastingPenalty(g, t, 0.6) >= BREAKING_TYPE_THRESHOLD,
  };
}

export class TakeRole extends WorldAction {
  readonly key = 'take_role';
  readonly id: string;
  constructor(readonly castRow: number, readonly person: number) {
    super();
    this.id = `take:${castRow}`;
  }

  override cost(w: World) {
    return { quarters: w.films.get('quarters', w.cast.get('film', this.castRow)), money: -w.cast.get('fee', this.castRow) };
  }

  override blocked(w: World): string | null {
    if (this.person !== w.player.id) return null;
    return offerFacts(w, this.castRow).clash;
  }

  describe(w: World): ActionView {
    const o = offerFacts(w, this.castRow);
    return {
      id: this.id, group: 'offer', cost: `${costWords({ quarters: o.quarters, money: 0 })} from ${quarterWords(o.start, w.q)}, pays ${money(o.fee)}`,
      label: `${o.title} — ${o.billing === 'lead' ? 'the lead' : o.billing === 'supporting' ? 'a supporting part' : 'a small part'}`,
      detail: `${KIND_WORDS[o.kind]}, ${o.genre}, ${money(o.budget)} budget${o.franchise ? ', part of a franchise' : ''}: you'd play ${o.type}. ${o.scriptWords}. Directed by ${o.director}${o.directorPrestige >= 55 ? ', who the critics take seriously' : ''}, for ${o.studio}.${o.breaksType ? ' Against type.' : ''}${o.clash ? ` ${o.clash}.` : ''}`,
    };
  }

  apply(d: WorldDraft): void {
    const c = d.cast;
    const film = c.get('film', this.castRow);
    const f = d.films;
    c.set('person', this.castRow, this.person);
    c.set('pending', this.castRow, 0);
    const mask = bookingMask(d.field('q'), f.get('start', film), f.get('quarters', film));
    d.people.set('booked', this.person, d.people.get('booked', this.person) | mask);
    learn(d.people, this.person, f.get('kind', film), true);
    if (isPlayer(d, this.person)) {
      const offer = player(d).offers[this.castRow];
      const ev = d.emit('took_role', [this.person], { film, row: this.castRow, billing: c.get('billing', this.castRow), fee: c.get('fee', this.castRow) }, offer !== undefined ? [offer] : []);
      // One offer per batch: everything else pending for the player goes to the next in line.
      for (let row = 0; row < c.size; row++) if (row !== this.castRow && c.get('pending', row) === 1 && c.get('person', row) === this.person) giveToAlternate(d, row);
      onBooked(d, this.castRow, film, false, ev);
    }
  }
}

/** Alive or retired-but-working: the people a film can still cast. */
function living(p: Reader, i: number): boolean {
  return i >= 0 && (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive;
}

/**
 * Name anyone alive for a part in a film you direct, while it is still casting (§14.3). You can
 * name yourself. They decide for themselves when casting runs; you always say yes.
 */
export class NameCast extends WorldAction {
  readonly key = 'name_cast';
  readonly id: string;
  constructor(readonly film: number, readonly billing: number, readonly person: number, readonly salary?: number) {
    super();
    this.id = `cast:${film}:${billing}:${person}${salary !== undefined ? `:${salary}` : ''}`;
  }
  override blocked(w: World): string | null {
    const f = w.films;
    if (f.get('director', this.film) !== w.player.id || f.get('stage', this.film) !== STAGE.casting) return 'You can only cast your own film while it is casting.';
    const [nl, ns, nb] = KIND_SLOTS[KINDS[f.get('kind', this.film)] as FilmKind];
    const slots = [nl, ns, nb][this.billing] ?? 0;
    if (slots <= 0) return 'This film has no part like that.';
    if (this.salary !== undefined && !(this.salary >= 0)) return 'A salary cannot be negative.';
    return living(w.people, this.person) ? null : 'They are not working.';
  }
  describe(w: World): ActionView {
    const isSelf = this.person === w.player.id;
    const name = isSelf ? 'yourself' : (this.person >= 0 ? personName(w.seed, this.person) : 'someone');
    return {
      id: this.id,
      group: 'directing',
      label: `Cast ${name} as ${BILLING[this.billing] ?? 'part'}`,
      detail: isSelf ? 'Star in your own film. You take the role directly.' : `Name ${name} for ${BILLING[this.billing] ?? 'part'}. They decide for themselves.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    const pid = player(d).id;
    const f = d.films;
    const kind = KINDS[f.get('kind', this.film)] as FilmKind;
    const [nl, ns, nb] = KIND_SLOTS[kind];
    const maxSlots = [nl, ns, nb][this.billing] ?? 1;
    const other = player(d).named.filter((n) => !(n.film === this.film && n.billing === this.billing));
    const sameBilling = player(d).named.filter((n) => n.film === this.film && n.billing === this.billing && n.person !== this.person);
    while (sameBilling.length >= maxSlots) {
      sameBilling.shift();
    }
    const newEntry = { film: this.film, billing: this.billing, person: this.person, ...(this.salary !== undefined ? { salary: this.salary } : {}) };
    setPlayer(d, () => ({ named: [...other, ...sameBilling, newEntry] }));
    d.emit('cast_named', [pid, ...(this.person !== pid ? [this.person] : [])], { film: this.film, billing: this.billing, person: this.person });
  }
}

/** Take the studio's offer to direct the film (§14.7). Same booking as a pitch that lands. */
export class AcceptDirecting extends WorldAction {
  readonly key = 'accept_directing';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `direct:yes:${film}`; }
  override blocked(w: World): string | null {
    // The same booking rule as every other job: you cannot direct while you are booked on those quarters.
    const mask = bookingMask(w.q, w.films.get('start', this.film), w.films.get('quarters', this.film));
    return (w.people.get('booked', w.player.id) & mask) !== 0 ? 'You’re booked for those quarters.' : null;
  }
  describe(): ActionView {
    return { id: this.id, group: 'directing', label: 'Direct it', detail: 'Take the studio offer. You skip development, and the studio holds final cut.', cost: 'free' };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const f = d.films;
    const p = d.people;
    setPlayer(d, (x) => ({ directing: x.directing.map((e) => (e.film === this.film ? { ...e, state: 'accepted' as const } : e)) }));
    f.set('director', this.film, i);
    p.set('role', i, p.get('role', i) | ROLE.director);
    p.set('booked', i, p.get('booked', i) | bookingMask(d.field('q'), f.get('start', this.film), f.get('quarters', this.film)));
    const ev = d.emit('directing_offer', [i], { film: this.film, outcome: 'accepted' });
    onBooked(d, -1, this.film, true, ev);
  }
}

export class CounterDirectingDeal extends WorldAction {
  readonly key = 'counter_directing';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `direct:counter:${film}`; }
  override blocked(w: World): string | null {
    const mask = bookingMask(w.q, w.films.get('start', this.film), w.films.get('quarters', this.film));
    return (w.people.get('booked', w.player.id) & mask) !== 0 ? 'You’re booked for those quarters.' : null;
  }
  describe(w: World): ActionView {
    const budget = w.films.get('budget', this.film);
    const askFee = Math.round(0.04 * budget * 1000) / 1000;
    return {
      id: this.id,
      group: 'directing',
      label: 'Counter: fee + backend points',
      detail: `Push for $${askFee}M salary (4% of budget) and 5% profit points.`,
      cost: 'studio goodwill',
    };
  }
  apply(d: WorldDraft, r: Rng): void {
    const i = player(d).id;
    const f = d.films;
    const p = d.people;
    const budget = f.get('budget', this.film);
    const studio = f.get('studio', this.film);
    const studioKind = d.studios.get('kind', studio);
    const standingVal = standingScore(standing(p, i));
    const agent = p.get('agent', i);
    const reach = agent >= 0 ? p.get('heat', agent) : 0;
    const tend = studioTendencies(d.field('seed'), studio, studioKind);
    const lev = calculateNegotiationLeverage(standingVal, reach, tend.riskAppetite, 1.0, r.gauss(0, 0.08));
    const result = evaluateCounterOffer('push_fee', 0.03 * budget, lev, budget, true, r);

    setPlayer(d, (x) => ({ directing: x.directing.map((e) => (e.film === this.film ? { ...e, state: 'accepted' as const } : e)) }));
    f.set('director', this.film, i);
    f.set('dirFee', this.film, result.revisedTerms.fee);
    f.set('dirPoints', this.film, 0.05);
    p.set('role', i, p.get('role', i) | ROLE.director);
    p.set('booked', i, p.get('booked', i) | bookingMask(d.field('q'), f.get('start', this.film), f.get('quarters', this.film)));
    if (result.goodwillDelta !== 0) {
      setPlayer(d, (x) => ({
        goodwill: { ...x.goodwill, [studio]: clamp((x.goodwill[studio] ?? 0) + result.goodwillDelta, -50, 50) },
      }));
    }
    const ev = d.emit('directing_offer', [i], { film: this.film, outcome: 'accepted', fee: result.revisedTerms.fee, points: 0.05 });
    onBooked(d, -1, this.film, true, ev);
  }
}

export class NegotiateFinalCut extends WorldAction {
  readonly key = 'negotiate_final_cut';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `direct:final_cut:${film}`; }
  override blocked(w: World): string | null {
    const mask = bookingMask(w.q, w.films.get('start', this.film), w.films.get('quarters', this.film));
    if ((w.people.get('booked', w.player.id) & mask) !== 0) return 'You’re booked for those quarters.';
    const studio = w.films.get('studio', this.film);
    const rawTrust = w.player.goodwill[studio] ?? 0;
    const kindIdx = w.studios.get('kind', studio);
    const tend = studioTendencies(w.seed, studio, kindIdx);
    const frict = evaluateDirectorFriction(
      rawTrust,
      tend.riskAppetite,
      w.films.get('budget', this.film),
      w.people.get('prestige', w.player.id),
      w.people.get('craft', w.player.id),
    );
    if (!frict.finalCutAllowed && w.people.get('prestige', w.player.id) <= 70) {
      return 'The studio will not concede Final Cut on this project.';
    }
    return null;
  }
  describe(w: World): ActionView {
    const budget = w.films.get('budget', this.film);
    const cutFee = Math.round(0.02 * budget * 1000) / 1000;
    return {
      id: this.id,
      group: 'directing',
      label: 'Trade salary for Final Cut',
      detail: `Take $${cutFee}M salary (2% of budget) in exchange for contractual Final Cut authority.`,
      cost: 'salary reduction',
    };
  }
  apply(d: WorldDraft): void {
    const i = player(d).id;
    const f = d.films;
    const p = d.people;
    const budget = f.get('budget', this.film);
    const cutFee = Math.round(0.02 * budget * 1000) / 1000;

    setPlayer(d, (x) => ({ directing: x.directing.map((e) => (e.film === this.film ? { ...e, state: 'accepted' as const } : e)) }));
    f.set('director', this.film, i);
    f.set('dirFee', this.film, cutFee);
    f.set('honours', this.film, f.get('honours', this.film) | FILM_FLAGS.finalCut);
    p.set('role', i, p.get('role', i) | ROLE.director);
    p.set('booked', i, p.get('booked', i) | bookingMask(d.field('q'), f.get('start', this.film), f.get('quarters', this.film)));
    const ev = d.emit('directing_offer', [i], { film: this.film, outcome: 'accepted', fee: cutFee, finalCut: true });
    onBooked(d, -1, this.film, true, ev);
  }
}

/** Turn the studio's offer down. The studio looks for another director. */
export class DeclineDirecting extends WorldAction {
  readonly key = 'decline_directing';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `direct:no:${film}`; }
  describe(): ActionView {
    return { id: this.id, group: 'directing', label: 'Not this one', detail: 'Another director takes it. The studio remembers who said no.', cost: 'free' };
  }
  apply(d: WorldDraft): void {
    setPlayer(d, (x) => ({ directing: x.directing.map((e) => (e.film === this.film ? { ...e, state: 'declined' as const } : e)) }));
    d.emit('directing_offer', [player(d).id], { film: this.film, outcome: 'declined' });
  }
}

/** Passing on a role: it goes to the next person in line, and the log remembers who (§10.0). */
export class PassRole extends WorldAction {
  readonly key = 'pass_role';
  readonly id: string;
  constructor(readonly castRows: readonly number[]) {
    super();
    this.id = `pass:${castRows.join(',')}`;
  }

  describe(): ActionView {
    return { id: this.id, group: 'offer', label: this.castRows.length > 1 ? 'Pass on all of them' : 'Pass', detail: 'The parts go to someone else. The town notices what you turn down.', cost: 'free' };
  }

  apply(d: WorldDraft): void {
    for (const row of this.castRows) giveToAlternate(d, row);
  }
}

function giveToAlternate(d: WorldDraft, row: number): void {
  const c = d.cast;
  const f = d.films;
  const film = c.get('film', row);
  const alt = c.get('alt', row);
  const was = c.get('person', row);
  const mask = bookingMask(d.field('q'), f.get('start', film), f.get('quarters', film));
  c.set('pending', row, 0);
  if (alt >= 0 && !busy(d.people, alt, mask)) {
    c.set('person', row, alt);
    d.people.set('booked', alt, d.people.get('booked', alt) | mask);
  } else {
    c.set('person', row, -1);
  }
  if (was >= 0) learn(d.people, was, f.get('kind', film), false);
  if (isPlayer(d, was)) {
    const offer = player(d).offers[row];
    const took = c.get('person', row);
    d.emit('passed_role', [was, ...(took >= 0 ? [took] : [])], { film, row, billing: c.get('billing', row), tookIt: took }, offer !== undefined ? [offer] : []);
  }
}

// ---- casting ------------------------------------------------------------------------------

function pickType(r: Rng, kind: FilmKind, billing: number): number {
  if (billing === 0) return r.pick(kind === 'prestige' ? [0, 1, 2, 3, 4] : [0, 0, 1, 1, 3]);
  if (billing === 1) return r.pick([1, 2, 3, 4, 4, 5]);
  return r.pick([2, 3, 4, 4, 5]);
}

/** Cast one greenlit film: a director, then each slot. Returns cast rows offered to the player. */
/** A director's score for a film, the same for every director: skill, heat, and how much the film wants them. */
function directorScore(p: Reader, films: { get(c: keyof typeof FILMS, i: number): number }, dI: number, film: number, budget: number, kind: FilmKind, r: Rng): number {
  const wants = appeal(weights(p, dI), { scriptRead: films.get('script', film) + r.gauss(0, 10), directorSkill: 50, directorPrestige: p.get('prestige', dI), fee: 0.03 * budget, quote: quote(standing(p, dI), 50), budget, franchise: films.get('franchise', film) >= 0, series: kind === 'tv', billing: 0 });
  return directorSkill(p.get('craft', dI), p.get('gift', dI), p.get('prestige', dI)) + 0.3 * p.get('heat', dI) + 6 * wants + 6 * r.gumbel();
}

export function castFilm(d: WorldDraft, seed: number, film: number, pool: Pool, directors: readonly number[], applied: ReadonlySet<string> = new Set()): number[] {
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const r = stream(seed, Purpose.casting, film, q);
  const kindIdx = f.get('kind', film);
  const kind = KINDS[kindIdx] as FilmKind;
  const budget = f.get('budget', film);
  const mask = bookingMask(q, f.get('start', film), f.get('quarters', film));
  const playerId = player(d).id;
  const offered: number[] = [];

  // The director: the studio's best available by skill and Prestige, plus how much the film
  // offers them by their own weights.
  // A studio's offer to you waits for your answer: the film holds in casting until then (§14.7).
  if (player(d).directing.some((x) => x.film === film && x.state === 'asked')) return offered;
  if (f.get('director', film) < 0) {
    let best = -1;
    let bestScore = -Infinity;
    // You are in the studio's pool only if you have no answer on this film yet, and the studio's own roll looks at you.
    // A studio asks at most one film a year, one open at a time, and only if your record supports it (§14.7).
    const thisYear = yearOf(q);
    const studio = f.get('studio', film);
    const rawTrust = player(d).goodwill[studio] ?? 0;
    const tend = studioTendencies(seed, studio, d.studios.get('kind', studio));
    const frict = evaluateDirectorFriction(
      rawTrust,
      tend.riskAppetite,
      budget,
      p.get('prestige', playerId),
      p.get('craft', playerId),
    );
    const youInPool = playerId >= 0 && frict.allowPitch && !player(d).directing.some((x) => x.film === film)
      && !player(d).directing.some((x) => x.state === 'asked' || x.year === thisYear)
      && (p.get('dirCredits', playerId) >= 1 || standingScore(standing(p, playerId)) >= DIRECTING_STANDING)
      && stream(seed, Purpose.directOffer, film, q * 16 + 15).float() < STUDIO_DIRECT_ODDS;
    for (let k = 0; k < 14 && directors.length; k++) {
      const dI = r.pick(directors);
      // You are never drawn here: the studio weighs you below, on your own stream.
      if (busy(p, dI, mask) || dI === playerId) continue;
      const sc = directorScore(p, f, dI, film, budget, kind, r);
      if (sc > bestScore) { bestScore = sc; best = dI; }
    }
    // The studio also weighs you, on the same reading as any director (§14.7). Only when the studio's own roll looked at you.
    // Your score has its own stream, so the NPC draws above do not depend on whether the studio looked at you.
    if (youInPool && !busy(p, playerId, mask)) {
      let sc = directorScore(p, f, playerId, film, budget, kind, stream(seed, Purpose.directOffer, film, q * 16 + 14));
      if (frict.effectiveTrust < 0) {
        sc += frict.effectiveTrust * 0.8;
      }
      if (sc > bestScore) { bestScore = sc; best = playerId; }
    }
    if (best < 0) { f.set('stage', film, STAGE.dead); return offered; }
    if (best === playerId) {
      // The studio picked you: ask, rather than assign. Your answer, or the default (decline), comes first.
      pushItem(
        d,
        {
          kind: 'directing',
          film,
          about: String(film),
          options: [
            new AcceptDirecting(film),
            new CounterDirectingDeal(film),
            new NegotiateFinalCut(film),
            new DeclineDirecting(film),
          ],
          defaultIndex: 3,
          deadline: q,
        },
        [],
      );
      setPlayer(d, (x) => ({ directing: [...x.directing, { film, state: 'asked', year: yearOf(q) }] }));
      d.emit('directing_offer', [playerId], { film, outcome: 'asked' });
      return offered;
    }
    f.set('director', film, best);
    p.set('booked', best, p.get('booked', best) | mask);
  }
  const director = f.get('director', film);
  const gatekeeper = KIND_GATEKEEPER[kind];
  const [nLead, nSup, nBit] = KIND_SLOTS[kind];
  const slots = [...Array(nLead).fill(0), ...Array(nSup).fill(1), ...Array(nBit).fill(2)] as number[];
  // People the director already knows are put up for parts directly (§3.4).
  const known: number[] = [];
  for (const row of slotsOf(d.edges, director)) {
    const o = d.edges.get('other', row);
    if (d.edges.get('aff', row) >= 25 && d.edges.get('clash', row) === 0 && (p.get('role', o) & ROLE.actor) && (p.get('flags', o) & (FLAG.alive | FLAG.retired)) === FLAG.alive) known.push(o);
  }
  const fr = f.get('franchise', film);
  const franchiseLead = fr >= 0 ? d.franchises.get('lead', fr) : -1;

  f.set('cast0', film, c.size);
  const playerDirects = f.get('director', film) === playerId;
  let openParts = 0;
  const usedNamed = new Set<number>();
  for (const billing of slots) {
    const type = pickType(r, kind, billing);
    const typeName = TYPES[type] ?? 'everyman';
    const [lo, hi] = TYPE_AGES[typeName] ?? [25, 60];
    const charAge = r.int(lo, hi);
    const strictness = r.uniform(0.15, 0.7);
    const difficulty = clamp(27 + 20.5 * Math.log10(budget + 1) + r.gauss(0, 15) - (billing === 1 ? 10 : billing === 2 ? 24 : 0), 5, 95);
    const feeCeiling = budget * (billing === 0 ? 0.3 : billing === 1 ? 0.09 : 0.02);
    const candidates = new Set<number>();
    const reserved = billing === 0 ? f.get('reserved', film) : -1;
    if (reserved >= 0) candidates.add(reserved);
    if (billing === 0 && franchiseLead >= 0) candidates.add(franchiseLead);
    for (const k of known) if (r.chance(0.35)) candidates.add(k);
    // The player applies to parts near their age (§4.4: the age in a breakdown is public).
    if (playerId >= 0 && applied.has(`${film}:${billing}`) && (!AGE_GATES || Math.abs(charAge - age(p, playerId, q)) <= 9)) candidates.add(playerId);
    const homeBand = band(charAge);
    // A lead is cast carefully from many names; a bit part from the few faces in the room (§4.4).
    const want = billing === 0 ? (budget < 12 ? 10 : 18) : billing === 1 ? 12 : 7;
    let tries = 0;
    while (candidates.size < want && tries < 60) {
      tries++;
      const b = pool.bands[clamp(homeBand + r.pick([-1, 0, 0, 1]), 0, 18)];
      if (!b) continue;
      const cand = sampleBand(b, r);
      if (cand < 0) continue;
      // Casting reads who says yes to this kind of film (learned, by rejection, ≤ 2.5).
      if (!r.chance(willingness(p, cand, kindIdx) / 2.5)) continue;
      candidates.add(cand);
    }
    // §4.4 direct offers (Python's resolve_casting_path): you can be handed a part you did not apply for.
    // Drawn on its own stream and added after the NPC sampling, so the casting draws of NPCs do not move.
    // §4.4 path: a director who likes you (affinity 70 and up) can hand you a part outright. Only the margin decides the rest.
    const directOnly = playerId >= 0 && !candidates.has(playerId) && (!AGE_GATES || Math.abs(charAge - age(p, playerId, q)) <= 9)
      && affinity(d.edges, director, playerId) >= DIRECTOR_AFFINITY_OFFER;
    if (directOnly) candidates.add(playerId);
    const scored: { id: number; u: number }[] = [];
    for (const cand of candidates) {
      if (busy(p, cand, mask) || cand === director || hasClash(d.edges, director, cand)) continue;
      if ((p.get('flags', cand) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
      const a = age(p, cand, q);
      const gen: number[] = [];
      const typ: number[] = [];
      for (let k = 0; k < 10; k++) gen.push(p.get(`g${k}` as Col, cand));
      for (let k = 0; k < 6; k++) typ.push(p.get(`t${k}` as Col, cand));
      const fit = fitScore(charAge, a, gen[f.get('genre', film)] as number, typ[type] as number, strictness, gatekeeper, legibility(gen, typ));
      const st = standing(p, cand);
      const rel = 0.3 * affinity(d.edges, director, cand);
      const recog = billing > 0 ? 0.3 * p.get('recognition', cand) : 0;
      const baseQuote = quote(st, 50);
      const askingQuote = (gatekeeper === 'indie' || gatekeeper === 'auteur') ? Math.min(baseQuote, feeCeiling * 1.1) : baseQuote;
      const u = utility({ standing: st, gatekeeper, fit, craft: p.get('craft', cand), gift: p.get('gift', cand), relationship: rel + recog, quote: askingQuote, feeCeiling })
        * (AGE_GATES ? roleVolume(a, LANE_OF[typeName] ?? 'lead') ** 0.3 : 1);
      // How noisy the read in the room is: a tentpole's lead is a careful choice, a small film's isn't.
      const noise = billing === 0 ? (budget < 12 ? 10 : 5) : billing === 1 ? 9 : 14;
      scored.push({ id: cand, u: cand === reserved ? 1e6 : u + noise * r.gumbel() });
    }
    scored.sort((x, y) => y.u - x.u);
    const row = c.add();
    c.set('film', row, film);
    c.set('person', row, -1);
    c.set('alt', row, -1);
    c.set('billing', row, billing);
    c.set('type', row, type);
    c.set('charAge', row, charAge);
    f.set('castN', film, f.get('castN', film) + 1);
    let chosen = -1;
    // A part you named is asked first (§14.3). A yes fills the slot; a no falls through to the usual casting.
    let namedIdx = -1;
    for (let ni = 0; ni < player(d).named.length; ni++) {
      const n = player(d).named[ni]!;
      if (n.film === film && n.billing === billing && !usedNamed.has(ni)) {
        namedIdx = ni;
        usedNamed.add(ni);
        break;
      }
    }
    const named = namedIdx >= 0 ? player(d).named[namedIdx] : undefined;
    if (!named && playerDirects) openParts += 1; // a part you left open: the casting director fills it
    if (named && living(p, named.person)) {
      const theFee = fee(billing === 0 ? 'lead' : billing === 1 ? 'supporting' : 'bit', budget, standingScore(standing(p, named.person)) / 100, r.gauss());
      // A salary you offer replaces the standard fee (§14.11). The budget takes the difference, so it is not counted twice.
      const offer = named.salary ?? theFee;
      c.set('fee', row, offer);
      // You are always a yes. Anyone else reads the offer as any NPC would, and a busy person cannot take it.
      const says = named.person === playerId || (!busy(p, named.person, mask) && roleAppeal(d, named.person, film, billing, offer, q, r.gauss()) + 0.5 * r.gumbel() > 0.5 * r.gumbel());
      if (says) {
        if (offer !== theFee) f.set('budget', film, Math.max(0, f.get('budget', film) + offer - theFee));
        new TakeRole(row, named.person).apply(d);
        continue;
      }
      learn(p, named.person, kindIdx, false);
    }
    for (const s of scored) {
      const cand = s.id;
      // A part you did not apply for is only offered outright, when it clears the margin (no audition).
      if (cand === playerId && directOnly && !(s.u - difficulty > DIRECT_OFFER_MARGIN)) continue;
      if (!(s.u - difficulty > DIRECT_OFFER_MARGIN || r.chance(offerProbability(s.u, difficulty)))) continue;
      const theFee = fee(billing === 0 ? 'lead' : billing === 1 ? 'supporting' : 'bit', budget, standingScore(standing(p, cand)) / 100, r.gauss());
      if (chosen < 0) {
        c.set('fee', row, theFee);
        if (cand === playerId) {
          chosen = cand;
          c.set('person', row, cand);
          c.set('pending', row, 1);
          if (directOnly) c.set('flags', row, c.get('flags', row) | DIRECT_FLAG);
          offered.push(row);
          continue; // keep looking for the person next in line
        }
        if (roleAppeal(d, cand, film, billing, theFee, q, r.gauss()) + 0.5 * r.gumbel() > 0.5 * r.gumbel()) {
          new TakeRole(row, cand).apply(d);
          chosen = cand;
          break;
        }
        learn(p, cand, kindIdx, false); // an NPC's pass teaches the town too
      } else if (cand !== playerId) {
        c.set('alt', row, cand);
        break;
      }
    }
    if (billing === 0 && chosen < 0) {
      // A greenlit film settles for the best lead who will say yes, with no offer roll (§5.2's
      // cascade). DESIGN.md notes this as the one place the offer odds are bypassed.
      for (const s of scored) {
        if (s.id === playerId || busy(p, s.id, mask)) continue;
        const theFee = fee('lead', budget, standingScore(standing(p, s.id)) / 100, r.gauss());
        if (roleAppeal(d, s.id, film, 0, theFee, q, r.gauss()) + 0.5 * r.gumbel() > 0.5 * r.gumbel()) {
          c.set('fee', row, theFee);
          new TakeRole(row, s.id).apply(d);
          chosen = s.id;
          break;
        }
      }
    }
    if (billing === 0 && chosen < 0) {
      f.set('stage', film, STAGE.dead);
      p.set('booked', director, p.get('booked', director) & ~mask);
      return offered.filter((x) => c.get('film', x) !== film);
    }
  }
  if (playerDirects && openParts > 0 && f.get('stage', film) !== STAGE.dead) d.emit('cast_filled', [playerId], { film, open: openParts });
  if (f.get('stage', film) === STAGE.casting) f.set('stage', film, STAGE.booked);
  return offered;
}

/**
 * The player's applications this quarter (§3.1 "applications go out"). NPCs reach casting through
 * the coarse exposure sample; the player, at full grain (world-sim §3.2 L0), applies to specific
 * parts. How many follows the same exposure rule (three, times the agent factor; half under side
 * work; none lying low). Which ones follows the player's own weights over each part's facts (a big
 * agency blends in its own).
 */
function applications(d: WorldDraft, seed: number): Set<string> {
  const out = new Set<string>();
  const pl = player(d);
  if (pl.id < 0 || pl.endedAt !== null || pl.stance === 'low') return out;
  const p = d.people;
  const f = d.films;
  const q = d.field('q');
  let n = Math.round(3 * agentFactor(p, pl.id));
  if (pl.stance === 'side') n = Math.floor(n / 2);
  const r = stream(seed, Purpose.casting, pl.id, q);
  const w = submitWeights(p, pl.id);
  const st = standingScore(standing(p, pl.id));
  const myQuote = quote(standing(p, pl.id), 50);
  const options: [string, number][] = [];
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.casting) continue;
    if (busy(p, pl.id, bookingMask(q, f.get('start', film), f.get('quarters', film)))) continue;
    const fk = KINDS[f.get('kind', film)] as FilmKind;
    const [nl, ns, nb] = KIND_SLOTS[fk];
    for (const [billing, count] of [[0, nl], [1, ns], [2, nb]] as const) {
      if (!count) continue;
      // You aim at parts you might get: a big film's lead only once you're known, a small film's
      // lead from the start.
      const budget = f.get('budget', film);
      const reach = billing === 0 ? clamp(st / 40 + (budget < 12 ? 0.4 : 0), 0.05, 1) : billing === 1 ? clamp(0.3 + st / 50, 0.3, 1) : 1;
      const want = appeal(w, { scriptRead: f.get('script', film) + r.gauss(0, 12), directorSkill: 50, directorPrestige: 40, fee: budget * (billing === 0 ? 0.05 : billing === 1 ? 0.02 : 0.005), quote: myQuote, budget, franchise: f.get('franchise', film) >= 0, series: fk === 'tv', billing });
      options.push([`${film}:${billing}`, reach * count * Math.exp(1.5 * want)]);
    }
  }
  for (let k = 0; k < n && options.length; k++) {
    const key = pickWeighted(r, options);
    out.add(key);
    options.splice(options.findIndex(([x]) => x === key), 1);
  }
  return out;
}

/** The casting system: cast every film greenlit this quarter; batch the player's offers. */
export function casting(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const f = d.films;
  const pool = buildPool(d);
  const directors: number[] = [];
  const p = d.people;
  for (let i = 0; i < p.size; i++) if ((p.get('role', i) & ROLE.director) && (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) directors.push(i);
  const offered: number[] = [];
  const applied = applications(d, seed);
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.casting) continue;
    offered.push(...castFilm(d, seed, film, pool, directors, applied));
  }
  const live = offered.filter((row) => d.cast.get('pending', row) === 1 && f.get('stage', d.cast.get('film', row)) !== STAGE.dead);
  if (!live.length) return;
  const pid = player(d).id;
  const ids: number[] = [];
  const offers: Record<number, number> = { ...player(d).offers };
  for (const row of live) {
    const film = d.cast.get('film', row);
    const dir = f.get('director', film);
    const id = d.emit('offer', [pid, ...(dir >= 0 ? [dir] : [])], {
      film, row, billing: d.cast.get('billing', row), fee: d.cast.get('fee', row), start: f.get('start', film), quarters: f.get('quarters', film),
      kind: f.get('kind', film), genre: f.get('genre', film), budget: f.get('budget', film), studio: f.get('studio', film), director: dir,
      installment: f.get('installment', film), via: applied.has(`${film}:${d.cast.get('billing', row)}`) ? 'applied' : (d.cast.get('flags', row) & DIRECT_FLAG) ? 'direct' : 'seen',
    });
    offers[row] = id;
    ids.push(id);
  }
  setPlayer(d, () => ({ offers }));
  const options = [...live.map((row) => new TakeRole(row, pid)), new PassRole(live)];
  pushItem(d, { kind: 'offers', film: d.cast.get('film', live[0] as number), about: String(live.length), options, defaultIndex: options.length - 1, deadline: q }, ids);
}
