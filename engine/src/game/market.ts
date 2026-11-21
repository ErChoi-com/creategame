/**
 * world-sim-plan §5.1–§5.2 and open-calendar §3.3–§3.4: the slate and the casting market. Studios
 * greenlight films; every slot samples candidates weighted by how visible they are and by how
 * well the film suits what they want (§11.1's offer mix, by rejection sampling); the studio scores
 * them with §4.4's Utility; the chosen person decides with the same TakeRole/PassRole actions,
 * player or NPC. The player's offers arrive batched, one inbox item per quarter.
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream, type Rng } from '../core/rng.ts';
import type { ActionView, GameEvent } from '../core/interfaces.ts';
import { dot, kindTilt, KIND_APPEAL, KINDS, type FilmKind } from '../actor/ambition.ts';
import { fee, fitScore, offerProbability, quartersFor, utility, DIRECT_OFFER_MARGIN, roleVolume, BREAKING_TYPE_THRESHOLD, typecastingPenalty } from '../actor/casting.ts';
import { legibility, TYPES, GENRE_WORDS, GENRES, TYPE_WORDS } from '../actor/persona.ts';
import { quote, standingScore, type Standing } from '../actor/standing.ts';
import { directorSkill } from '../director/director.ts';
import { agencyKind, agentBlend, agentReach } from '../leverage/agents.ts';
import { affinity, slotsOf } from '../rolodex/edges.ts';
import { KIND_GATEKEEPER, KIND_SCRIPT, KIND_SLOTS, KIND_WORDS, STUDIO_KINDS } from '../studio/studios.ts';
import { sequelChance } from '../genre/franchise.ts';
import { WorldAction, costWords, event, money } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { isPlayer, player, pushItem, setPlayer } from './inbox.ts';
import { filmTitle, personName, studioName } from './names.ts';
import { bookingMask, BILLING, FLAG, quarterOf, ROLE, STAGE, yearOf, type PEOPLE, type World } from './world.ts';
import type { TableDraft } from '../core/store.ts';
import { onBooked } from './beats.ts';

type PD = TableDraft<typeof PEOPLE>;
const QUARTER_NAMES = ['winter', 'spring', 'summer', 'autumn'];
/** Instrumentation for tuning scripts only; never read by the game. */
export const DEBUG = { on: false, rows: [] as { billing: number; rank: number; n: number; pu: number; top: number; difficulty: number }[] };

export function quarterWords(q: number, now: number): string {
  const y = yearOf(q);
  return `${QUARTER_NAMES[quarterOf(q)]}${y !== yearOf(now) ? ` ${y}` : ''}`;
}

function standing(p: PD, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

function weights(p: PD, i: number): number[] {
  return [p.get('w0', i), p.get('w1', i), p.get('w2', i), p.get('w3', i), p.get('w4', i), p.get('w5', i)];
}

/** The weights the town reads you by: yours, blended with a big agency's own lean (§11.3). */
function readWeights(p: PD, i: number): number[] {
  const own = weights(p, i);
  const a = p.get('agent', i);
  if (a < 0) return own;
  const blend = agentBlend(agencyKind(standingScore(standing(p, a))));
  const theirs = weights(p, a);
  return own.map((x, k) => (1 - blend) * x + blend * (theirs[k] as number));
}

function age(p: PD, i: number, q: number): number {
  return yearOf(q) - p.get('born', i);
}

function busy(p: PD, i: number, mask: number): boolean {
  return (p.get('booked', i) & mask) !== 0;
}

/** How visible a person is to casting this quarter. */
function visibility(p: PD, i: number, stance: string | null): number {
  let v = 3 + p.get('recognition', i) + 0.7 * p.get('heat', i) + 0.3 * p.get('prestige', i);
  const a = p.get('agent', i);
  if (a >= 0) v *= agentReach(agencyKind(standingScore(standing(p, a))), standingScore(standing(p, a)));
  if (stance === 'side') v *= 0.5;
  if (stance === 'low') v = 0;
  return v;
}

const TYPE_AGES: Record<string, readonly [number, number]> = {
  hero: [24, 46], romantic: [19, 36], villain: [28, 62], everyman: [24, 58], character: [26, 78], authority: [44, 80],
};
const LANE_OF: Record<string, 'young' | 'character' | 'lead'> = {
  hero: 'lead', romantic: 'young', villain: 'character', everyman: 'lead', character: 'character', authority: 'character',
};

/** The casting pool for one quarter: free actors by age band with cumulative visibility. */
export interface Pool {
  readonly bands: readonly { ids: number[]; cum: number[] }[];
}

const band = (a: number): number => clamp(Math.floor((a - 16) / 4), 0, 18);

export function buildPool(d: WorldDraft): Pool {
  const p = d.people;
  const q = d.field('q');
  const stance = player(d).stance;
  const playerId = player(d).id;
  const bands = Array.from({ length: 19 }, () => ({ ids: [] as number[], cum: [] as number[] }));
  for (let i = 0; i < p.size; i++) {
    if ((p.get('role', i) & ROLE.actor) === 0) continue;
    if ((p.get('flags', i) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    const v = visibility(p, i, i === playerId ? stance : null);
    if (v <= 0) continue;
    const b = bands[band(age(p, i, q))] as { ids: number[]; cum: number[] };
    b.ids.push(i);
    b.cum.push((b.cum[b.cum.length - 1] ?? 0) + v);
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

// ---- the slate ---------------------------------------------------------------------------

function pickWeighted(r: Rng, items: readonly [string, number][]): string {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let x = r.float() * total;
  for (const [k, w] of items) {
    x -= w;
    if (x <= 0) return k;
  }
  return items[items.length - 1]?.[0] ?? '';
}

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
  d.set('live', [...d.field('live'), id]);
  return id;
}

/** Studios greenlight this quarter's films (§5.1). Sequels are greenlit once a year, in winter. */
export function slate(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const s = d.studios;
  const heat = d.field('genreHeat');
  const genreWeights: [string, number][] = heat.map((h, g) => [String(g), Math.pow(h, 1.5)]);
  for (let st = 0; st < s.size; st++) {
    const kind = STUDIO_KINDS[s.get('kind', st)];
    if (!kind) continue;
    const r = stream(seed, Purpose.slate, st, q);
    const cash = s.get('cash', st);
    const health = clamp(0.6 + cash / (kind.startCash * 2), 0.3, 1.4);
    const expected = (kind.filmsPerYear / 4) * health;
    const n = Math.floor(expected) + (r.chance(expected - Math.floor(expected)) ? 1 : 0);
    for (let k = 0; k < n; k++) {
      let fk = pickWeighted(r, Object.entries(kind.mix) as [string, number][]) as FilmKind;
      if (fk === 'sequel') fk = 'studio'; // real sequels come from franchises, below
      const [lo, hi] = kind.budget;
      const budget = Math.exp(r.uniform(Math.log(lo), Math.log(hi)));
      newFilm(d, r, st, fk, Number(pickWeighted(r, genreWeights)), budget);
    }
  }
  if (quarterOf(q) === 0) {
    const fr = d.franchises;
    const year = yearOf(q);
    for (let k = 0; k < fr.size; k++) {
      if (!fr.get('alive', k)) continue;
      const r = stream(seed, Purpose.franchise, k, year);
      if (!r.chance(sequelChance(fr.get('audience', k), year - fr.get('lastYear', k), fr.get('installments', k)))) continue;
      const kind = STUDIO_KINDS[s.get('kind', fr.get('studio', k))];
      const [lo, hi] = kind?.budget ?? [20, 150];
      const budget = Math.exp(r.uniform(Math.log(Math.max(lo, 20)), Math.log(Math.max(hi, 60)))) * (1 + 0.08 * fr.get('installments', k));
      newFilm(d, r, fr.get('studio', k), 'sequel', fr.get('genre', k), budget, k, fr.get('installments', k) + 1);
      fr.set('lastYear', k, year); // greenlit: not again this year
    }
  }
}

// ---- the actions: TakeRole and PassRole ----------------------------------------------------

function roleTitle(w: { films: { get(c: 'installment' | 'franchise', i: number): number } }, seed: number, film: number): string {
  return filmTitle(seed, film, w.films.get('installment', film));
}

/** Plain facts about an offer, shared by the inbox view and the UI-like player. */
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
  readonly scriptRead: string;
  readonly director: string;
  readonly studio: string;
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
  const scriptRead = `${read >= 72 ? 'The script is strong' : read >= 58 ? 'The script is decent' : read >= 45 ? 'The script is thin' : 'The script is a mess'}${sd > 12 ? ', you think' : ''}`;
  const g = w.people.get(`g${w.films.get('genre', film)}` as keyof typeof PEOPLE, pid);
  const t = w.people.get(`t${w.cast.get('type', castRow)}` as keyof typeof PEOPLE, pid);
  return {
    castRow, film, title: roleTitle(w, w.seed, film), billing: BILLING[w.cast.get('billing', castRow)] ?? 'bit', kind,
    genre: GENRE_WORDS[GENRES[w.films.get('genre', film)] ?? 'drama'], type: TYPE_WORDS[TYPES[w.cast.get('type', castRow)] ?? 'everyman'],
    fee: w.cast.get('fee', castRow), start, quarters: n, scriptRead,
    director: dir >= 0 ? personName(w.seed, dir) : 'a director not yet attached', studio: studioName(w.seed, w.films.get('studio', film)),
    clash: clashWith ? `Clashes with ${clashWith.title}` : null, breaksType: typecastingPenalty(g, t, 0.6) >= BREAKING_TYPE_THRESHOLD,
  };
}

export class TakeRole extends WorldAction {
  readonly key = 'take_role';
  readonly id: string;
  constructor(readonly castRow: number, readonly person: number, readonly itemId: string | null = null) {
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
      detail: `${KIND_WORDS[o.kind]}, ${o.genre}: you'd play ${o.type}. ${o.scriptRead}. Directed by ${o.director}, for ${o.studio}.${o.breaksType ? ' Against type.' : ''}${o.clash ? ` ${o.clash}.` : ''}`,
    };
  }

  apply(d: WorldDraft): GameEvent[] {
    const c = d.cast;
    const film = c.get('film', this.castRow);
    const f = d.films;
    c.set('person', this.castRow, this.person);
    c.set('pending', this.castRow, 0);
    const mask = bookingMask(d.field('q'), f.get('start', film), f.get('quarters', film));
    d.people.set('booked', this.person, d.people.get('booked', this.person) | mask);
    if (isPlayer(d, this.person)) {
      // One offer per batch: everything else pending for the player goes to the next in line.
      for (let row = 0; row < c.size; row++) if (row !== this.castRow && c.get('pending', row) === 1 && c.get('person', row) === this.person) giveToAlternate(d, row);
      onBooked(d, this.castRow, film, false);
      return [event('booked', this.person, `You’re in ${filmTitle(d.base.seed, film, f.get('installment', film))}.`)];
    }
    return [];
  }
}

/** Passing on a role: it goes to the next person in line, and the world remembers who (§10.0). */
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

  apply(d: WorldDraft): GameEvent[] {
    for (const row of this.castRows) giveToAlternate(d, row);
    return [];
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
  if (isPlayer(d, was)) {
    const title = filmTitle(d.base.seed, film, f.get('installment', film));
    setPlayer(d, (p) => ({ passed: [...p.passed, { film, title, year: yearOf(d.field('q')), billing: BILLING[c.get('billing', row)] ?? 'bit', tookIt: c.get('person', row) }] }));
  }
}

// ---- casting ------------------------------------------------------------------------------

/** What a person gets out of a role, by ambition (world-sim §4.2's features, §11.1's vector). */
export function roleAppeal(d: WorldDraft, person: number, film: number, billing: number, fee: number, q: number): number {
  const p = d.people;
  const w = weights(p, person);
  const kind = KINDS[d.films.get('kind', film)] as FilmKind;
  const myQuote = quote(standing(p, person), 50);
  const feeTerm = clamp(Math.log((fee + 0.01) / (myQuote + 0.01)) / 2, -1, 1);
  const billingTerm = billing === 0 ? 0.6 : billing === 1 ? 0.2 : -0.4;
  const runTerm = 1;
  const ambitionFit = dot(w, KIND_APPEAL[kind]);
  const s = standingScore(standing(p, person));
  const starNoBitParts = (s / 100) * (billing === 2 ? 2.5 : billing === 1 ? 0.8 : 0);
  const tired = p.get('strain', person) / 120 + (p.get('trouble', person) === 3 ? 1 : 0);
  const old = age(p, person, q) > 70 ? 0.4 : 0;
  return 1.1 + 0.6 * ambitionFit + (w[2] as number) * feeTerm * 1.5 + (w[3] as number) * runTerm * 0.5 + billingTerm * 0.5 - starNoBitParts - tired - old;
}

function pickType(r: Rng, kind: FilmKind, billing: number): number {
  if (billing === 0) return r.pick(kind === 'prestige' ? [0, 1, 2, 3, 4] : [0, 0, 1, 1, 3]);
  if (billing === 1) return r.pick([1, 2, 3, 4, 4, 5]);
  return r.pick([2, 3, 4, 4, 5]);
}

/** Cast one greenlit film: a director, then each slot. Returns cast rows offered to the player. */
export function castFilm(d: WorldDraft, seed: number, film: number, pool: Pool, directors: readonly number[], applied: ReadonlySet<string> = new Set()): number[] {
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const r = stream(seed, Purpose.casting, film, q);
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const budget = f.get('budget', film);
  const mask = bookingMask(q, f.get('start', film), f.get('quarters', film));
  const playerId = player(d).id;
  const offered: number[] = [];

  // The director (§7.13's hire): best available by skill, Prestige and fit with what they want.
  if (f.get('director', film) < 0) {
    let best = -1;
    let bestScore = -Infinity;
    for (let k = 0; k < 14 && directors.length; k++) {
      const dI = r.pick(directors);
      if (busy(p, dI, mask) || dI === playerId) continue;
      const tilt = kindTilt(weights(p, dI), kind);
      const sc = directorSkill(p.get('craft', dI), p.get('gift', dI), p.get('prestige', dI)) * (kind === 'prestige' ? 1.2 : 1) + 4 * tilt + 0.3 * p.get('heat', dI) + 6 * r.gumbel();
      if (sc > bestScore) { bestScore = sc; best = dI; }
    }
    if (best < 0) { f.set('stage', film, STAGE.dead); return offered; }
    f.set('director', film, best);
    p.set('booked', best, p.get('booked', best) | mask);
  }
  const director = f.get('director', film);
  const gatekeeper = KIND_GATEKEEPER[kind];
  const [nLead, nSup, nBit] = KIND_SLOTS[kind];
  const slots = [...Array(nLead).fill(0), ...Array(nSup).fill(1), ...Array(nBit).fill(2)] as number[];
  // People the director already knows are put up for parts directly (§3.4: people you've worked with).
  const known: number[] = [];
  for (const row of slotsOf(d.edges, director)) {
    const o = d.edges.get('other', row);
    if (d.edges.get('aff', row) >= 25 && (p.get('role', o) & ROLE.actor) && (p.get('flags', o) & (FLAG.alive | FLAG.retired)) === FLAG.alive) known.push(o);
  }
  // A sequel offers its lead back first.
  const fr = f.get('franchise', film);
  const franchiseLead = fr >= 0 ? d.franchises.get('lead', fr) : -1;

  f.set('cast0', film, c.size);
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
    // The player applies to parts near their age (§4.4's age fit is public: you read the breakdown).
    if (applied.has(`${film}:${billing}`) && Math.abs(charAge - age(p, playerId, q)) <= 9) candidates.add(playerId);
    for (const k of known) if (r.chance(0.35)) candidates.add(k);
    const homeBand = band(charAge);
    let tries = 0;
    // A lead is cast carefully from many names; a bit part from the few faces in the room (§4.4).
    const want = billing === 0 ? 18 : billing === 1 ? 12 : 7;
    while (candidates.size < want && tries < 60) {
      tries++;
      const b = pool.bands[clamp(homeBand + r.pick([-1, 0, 0, 1]), 0, 18)];
      if (!b) continue;
      const cand = sampleBand(b, r);
      if (cand < 0) continue;
      // §11.1: the town reads what you want. Rejection by kind tilt (≤ 2.5).
      if (!r.chance(kindTilt(readWeights(p, cand), kind) / 2.5)) continue;
      candidates.add(cand);
    }
    const scored: { id: number; u: number }[] = [];
    for (const cand of candidates) {
      if (busy(p, cand, mask) || cand === director) continue;
      if ((p.get('flags', cand) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
      const a = age(p, cand, q);
      const g = p.get(`g${f.get('genre', film)}` as keyof typeof PEOPLE, cand);
      const t = p.get(`t${type}` as keyof typeof PEOPLE, cand);
      const gen: number[] = [];
      const typ: number[] = [];
      for (let k = 0; k < 10; k++) gen.push(p.get(`g${k}` as keyof typeof PEOPLE, cand));
      for (let k = 0; k < 6; k++) typ.push(p.get(`t${k}` as keyof typeof PEOPLE, cand));
      const fit = fitScore(charAge, a, g, t, strictness, gatekeeper, legibility(gen, typ));
      const st = standing(p, cand);
      const rel = 0.3 * affinity(d.edges, director, cand);
      const recog = billing > 0 ? 0.3 * p.get('recognition', cand) : 0;
      const u = utility({ standing: st, gatekeeper, fit, craft: p.get('craft', cand), gift: p.get('gift', cand), relationship: rel + recog, quote: quote(st, 50), feeCeiling })
        * roleVolume(a, LANE_OF[typeName] ?? 'lead') ** 0.3;
      scored.push({ id: cand, u: cand === reserved ? 1e6 : u + (billing === 0 ? 5 : billing === 1 ? 9 : 14) * r.gumbel() });
    }
    scored.sort((x, y) => y.u - x.u);
    if (DEBUG.on && candidates.has(playerId)) DEBUG.rows.push({ billing, rank: scored.findIndex((x) => x.id === playerId), n: scored.length, pu: scored.find((x) => x.id === playerId)?.u ?? NaN, top: scored[0]?.u ?? NaN, difficulty });
    const row = c.add();
    c.set('film', row, film);
    c.set('person', row, -1);
    c.set('alt', row, -1);
    c.set('billing', row, billing);
    c.set('type', row, type);
    c.set('charAge', row, charAge);
    f.set('castN', film, f.get('castN', film) + 1);
    let chosen = -1;
    for (const s of scored) {
      const cand = s.id;
      if (!(s.u - difficulty > DIRECT_OFFER_MARGIN || r.chance(offerProbability(s.u, difficulty)))) continue; // a reserved part clears the margin
      const leverage = standingScore(standing(p, cand)) / 100;
      const theFee = fee(billing === 0 ? 'lead' : billing === 1 ? 'supporting' : 'bit', budget, leverage, r.gauss());
      if (chosen < 0) {
        c.set('fee', row, theFee);
        if (cand === playerId) {
          chosen = cand;
          c.set('person', row, cand);
          c.set('pending', row, 1);
          offered.push(row);
          continue; // keep looking for the person next in line
        }
        // An NPC decides with the same pair of actions the player sees.
        const take = roleAppeal(d, cand, film, billing, theFee, q) + 0.5 * r.gumbel();
        const pass = 0.5 * r.gumbel();
        if (take > pass) {
          new TakeRole(row, cand).apply(d);
          chosen = cand;
          break;
        }
      } else {
        // The alternate, for when the player passes.
        if (cand !== playerId) { c.set('alt', row, cand); break; }
      }
    }
    if (billing === 0 && chosen < 0) {
      // A greenlit film settles for the best lead who will say yes (§5.2's cascade).
      for (const s of scored) {
        if (s.id === playerId || busy(p, s.id, mask)) continue;
        const theFee = fee('lead', budget, standingScore(standing(p, s.id)) / 100, r.gauss());
        if (roleAppeal(d, s.id, film, 0, theFee, q) + 0.5 * r.gumbel() > 0.5 * r.gumbel()) {
          c.set('fee', row, theFee);
          new TakeRole(row, s.id).apply(d);
          chosen = s.id;
          break;
        }
      }
    }
    if (billing === 0 && chosen < 0) {
      f.set('stage', film, STAGE.dead);
      return offered.filter((x) => c.get('film', x) !== film);
    }
  }
  if (f.get('stage', film) === STAGE.casting) f.set('stage', film, STAGE.booked);
  return offered;
}

/**
 * The player's applications this quarter (§3.1: "applications go out"). NPCs reach casting through
 * the coarse pool sample; the player, at full grain (world-sim §3.2 L0), applies to specific parts:
 * four a quarter, more with an agent, half under side work, none lying low or while booked through
 * the whole window. Which parts follows what the town reads you as wanting (§11.1).
 */
function applications(d: WorldDraft, seed: number): Set<string> {
  const out = new Set<string>();
  const pl = player(d);
  if (pl.id < 0 || pl.endedAt !== null || pl.stance === 'low') return out;
  const p = d.people;
  const f = d.films;
  const q = d.field('q');
  const agent = p.get('agent', pl.id);
  const kind = agent >= 0 ? agencyKind(standingScore(standing(p, agent))) : null;
  let n = 4 + (kind === 'big' ? 5 : kind === 'boutique' ? 3 : 0);
  if (pl.stance === 'side') n = Math.floor(n / 2);
  const r = stream(seed, Purpose.casting, pl.id, q);
  const w = readWeights(p, pl.id);
  const st = standingScore(standing(p, pl.id));
  const options: [string, number][] = [];
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.casting) continue;
    if (busy(p, pl.id, bookingMask(q, f.get('start', film), f.get('quarters', film)))) continue;
    const fk = KINDS[f.get('kind', film)] as FilmKind;
    const [nl, ns, nb] = KIND_SLOTS[fk];
    const tilt = kindTilt(w, fk);
    // You aim at parts you might get: the lead only once you're known.
    for (const [billing, count] of [[0, nl], [1, ns], [2, nb]] as const) {
      if (!count) continue;
      const reach = billing === 0 ? clamp(st / 40, 0.05, 1) : billing === 1 ? clamp(0.3 + st / 50, 0.3, 1) : 1;
      options.push([`${film}:${billing}`, tilt * reach * count]);
    }
  }
  for (let k = 0; k < n && options.length; k++) {
    const key = pickWeighted(r, options);
    out.add(key);
    const idx = options.findIndex(([x]) => x === key);
    options.splice(idx, 1);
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
  const options = [...live.map((row) => new TakeRole(row, pid)), new PassRole(live)];
  pushItem(d, {
    kind: 'offers', title: live.length === 1 ? 'An offer' : `${live.length} offers this quarter`,
    body: live.length === 1 ? 'Someone wants you. Take it, or pass.' : 'Pick one, or none. Whatever you don’t take goes to someone else.',
    options, defaultIndex: options.length - 1, deadline: q,
  });
}

export function giveRoleAway(d: WorldDraft, row: number): void {
  giveToAlternate(d, row);
}

