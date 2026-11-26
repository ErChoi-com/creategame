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
import { fee, fitScore, offerProbability, quartersFor, utility, DIRECT_OFFER_MARGIN, ageOdds, BREAKING_TYPE_THRESHOLD, typecastingPenalty } from '../actor/casting.ts';
import { legibility, TYPES, GENRE_WORDS, GENRES, TYPE_WORDS } from '../actor/persona.ts';
import { bankability, quote, standingScore, type Standing } from '../actor/standing.ts';
import { ensembleChaos } from '../director/shoot_style.ts';
import { addedPartScriptLoss } from '../director/notes.ts';
import { directorSkill } from '../director/director.ts';
import { agencyKind, agentBlend, agentReach } from '../leverage/agents.ts';
import { calculateNegotiationLeverage, evaluateCounterOffer } from '../leverage/deals.ts';
import { affinity, ensure, hasClash, slotsOf } from '../contacts/edges.ts';
import { KIND_GATEKEEPER, KIND_SCRIPT, KIND_SLOTS, STUDIO_KINDS } from '../studio/studios.ts';
import { sequelChance, SPINOFF_SHARE } from '../genre/franchise.ts';
import { bidFor, transferFranchise } from './franchise_sale.ts';
import { greenlightProbability, MOMENTUM_DEATH_FLOOR, MOMENTUM_DECAY, packageStrength, projectDifficulty } from '../director/development.ts';
import { evaluateDirectorFriction, JOBS, studioTendencies } from '../studio/tendencies.ts';
import { personName, studioName } from '../core/names.ts';
import { filmWord, quarterWords } from '../story/words.ts';
import { WorldAction, costWords, money } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { changeBudget, changeScript, isPlayer, partSizes, player, pushItem, scriptGainShare, setPlayer } from './inbox.ts';
import { bookingMask, BILLING, CAST_FLAGS, FILM_FLAGS, FILMS, FLAG, quarterOf, ROLE, STAGE, yearOf, type PEOPLE, type World, titleOf } from './world.ts';
import type { TableDraft } from '../core/store.ts';
import { clashAt, firstFreeStart, onBooked, playerClash } from './beats.ts';

/** Affinity a director needs before handing you a part outright (§4.4). */
const DIRECTOR_AFFINITY_OFFER = 70;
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

/** The ages each type of part is written for (part-04 §4.9). Everyman and character parts, most of the small ones, start at 18. */
const TYPE_AGES: Record<string, readonly [number, number]> = {
  hero: [24, 46], romantic: [19, 36], villain: [28, 62], everyman: [18, 58], character: [18, 78], authority: [44, 80],
};

interface Band { ids: number[]; cum: number[]; names: number[] }
export interface Pool { readonly bands: readonly Band[] }

/** How much harder a search for a name leans on exposure than an open search does (part-08 §8.2). */
const MARQUEE_POWER = 3;

/** Where a budget sits from §8.2's Micro tier (0) to its Tentpole tier (1), on a ratio scale. */
export function budgetReach(budget: number): number {
  return clamp(Math.log10(Math.max(budget, 4) / 4) / Math.log10(170 / 4), 0, 1);
}

const band = (a: number): number => clamp(Math.floor((a - 16) / 4), 0, 18);

/** Free NPC actors by age band with cumulative exposure. The player enters through applications. */
export function buildPool(d: WorldDraft): Pool {
  const p = d.people;
  const q = d.field('q');
  const pl = player(d);
  const bands = Array.from({ length: 19 }, () => ({ ids: [] as number[], cum: [] as number[], names: [] as number[] }));
  for (let i = 0; i < p.size; i++) {
    if ((p.get('role', i) & ROLE.actor) === 0 || i === pl.id) continue;
    if ((p.get('flags', i) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    const b = bands[band(age(p, i, q))] as Band;
    const seen = exposure(p, i);
    b.ids.push(i);
    b.cum.push((b.cum[b.cum.length - 1] ?? 0) + seen);
    b.names.push((b.names[b.names.length - 1] ?? 0) + seen ** MARQUEE_POWER);
  }
  return { bands };
}

/** One person from a band. `marquee` reads the list the way a studio chasing a name does. */
function sampleBand(b: Band, r: Rng, marquee = false): number {
  const cum = marquee ? b.names : b.cum;
  const total = cum[cum.length - 1] ?? 0;
  if (!b.ids.length || total <= 0) return -1;
  const x = r.float() * total;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((cum[mid] as number) < x) lo = mid + 1;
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

/**
 * The number the next film in a series takes. `installments` only counts films already out, so films
 * still being made count too: without them two sequels get the same number.
 */
// shortcut: if a numbered sequel dies after a later one is made, its number stays skipped.
export function nextInstallment(w: { readonly franchises: { get(c: 'installments', i: number): number }; readonly films: { get(c: 'franchise' | 'installment' | 'stage', i: number): number } }, live: readonly number[], k: number): number {
  let last = w.franchises.get('installments', k);
  for (const film of live) if (w.films.get('franchise', film) === k && w.films.get('stage', film) !== STAGE.dead) last = Math.max(last, w.films.get('installment', film));
  return last + 1;
}

function pickWriter(d: WorldDraft, film: number): number {
  const p = d.people;
  const writers: number[] = [];
  // You write only when you choose to. A writer takes one script a quarter, on the same calendar as everyone (§7.4).
  const you = player(d).id;
  for (let i = 0; i < p.size; i++) if (i !== you && (p.get('role', i) & ROLE.writer) && !busy(p, i, 1) && (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) writers.push(i);
  if (!writers.length) return -1;
  const writer = stream(d.field('seed'), Purpose.writer, film, 1).pick(writers);
  p.set('booked', writer, p.get('booked', writer) | 1);
  return writer;
}

/** `studioWriter` is false on a film you pay for or write: only you put people on it. */
export function newFilm(d: WorldDraft, r: Rng, studio: number, kind: FilmKind, genre: number, budget: number, franchise = -1, installment = 0, studioWriter = true): number {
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
  // Who wrote it is drawn on its own stream. The script is their craft on the day (§7.4).
  const writer = studioWriter ? pickWriter(d, id) : -1;
  f.set('writer', id, writer);
  const off = r.gauss(0, 1);
  f.set('script', id, clamp(KIND_SCRIPT[kind] + (writer >= 0 ? d.people.get('craft', writer) + 7 * off : 60 + 14 * off), 5, 98));
  // The studio pays the writer it hires, like anyone else on the film.
  if (writer >= 0) {
    const fee = writerFee(d.people.get('craft', writer), budget);
    f.set('budget', id, budget + fee);
    d.people.set('cash', writer, d.people.get('cash', writer) + fee);
  }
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

/** A writer's fee in $M: about 2% of the budget, more for a better writer (part-07 §7.4). */
export function writerFee(craft: number, budget: number): number {
  return Math.round(Math.max(0.01, 0.02 * budget * Math.exp((craft - 60) / 25)) * 1000) / 1000;
}

/** A writer refuses a director this far below their own Prestige. */
export const WRITER_REACH = 35;
/** Part-07 §7.4, the Rewrite row. */
const REWRITE_MOMENTUM = 0.2;

/** Writers who would take your call this quarter and have not just written this draft. */
export function willingWriters(w: { readonly people: Reader; readonly films: { get(c: 'writer', i: number): number } }, people: number, me: number, film: number): number[] {
  const p = w.people;
  const reach = p.get('prestige', me) + WRITER_REACH;
  const out: number[] = [];
  for (let i = 0; i < people; i++) {
    if ((p.get('role', i) & ROLE.writer) && living(p, i) && !(p.get('booked', i) & 1) && p.get('prestige', i) <= reach && i !== me && w.films.get('writer', film) !== i) out.push(i);
  }
  return out;
}

/** The one way a new draft is ordered, by you or on your behalf: their fee, their quarter, their craft. */
export function commissionDraft(d: WorldDraft, r: Rng, film: number, writer: number): void {
  const f = d.films;
  const p = d.people;
  const pid = player(d).id;
  const self = writer === pid;
  if (f.get('stage', film) === STAGE.development) f.set('momentum', film, clamp(f.get('momentum', film) + REWRITE_MOMENTUM, 0.1, 0.98));
  f.set('draftQ', film, d.field('q') + 1);
  if (!self) p.set('booked', writer, p.get('booked', writer) | 1);
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const craft = p.get('craft', writer);
  const draft = self ? 55 + 0.3 * craft + r.gauss(0, 8) : craft + KIND_SCRIPT[kind] + r.gauss(0, 7);
  const fee = self ? 0 : writerFee(craft, f.get('budget', film));
  f.set('writer', film, writer);
  f.set('script', film, clamp(draft, 5, 98));
  if (self) p.set('role', pid, p.get('role', pid) | ROLE.writer);
  if (fee > 0) {
    changeBudget(d, film, f.get('budget', film) + fee);
    p.set('cash', writer, p.get('cash', writer) + fee);
    ensure(d.edges, writer, pid, yearOf(d.field('q')));
  }
  d.emit('writer_hired', [pid, ...(self ? [] : [writer])], { film, writer, fee, script: Math.round(f.get('script', film)) });
}

/** How many outside rewriters you are offered, best first. */
const REWRITERS_SHOWN = 3;

type RewriteView = {
  readonly player: { readonly id: number };
  readonly people: { get(c: 'craft', i: number): number };
  readonly films: { get(c: 'cast0' | 'castN' | 'kind' | 'budget' | 'extraPay', i: number): number };
  readonly cast: { get(c: 'person' | 'billing', i: number): number };
};

/**
 * open-calendar §14.11: what the rewrite for the added parts costs with this rewriter. The script loses by the size
 * of the added parts and the rewriter's craft. An outside pen takes its draft fee, scaled by how much was added
 * next to the usual cast. Your own pen is free.
 */
export function rewriteTerms(w: RewriteView, me: number, film: number, writer: number): { loss: number; fee: number } {
  const { usual, added } = partSizes(w, film);
  const craft = w.people.get('craft', writer);
  const onScreen = w.films.get('budget', film) - w.films.get('extraPay', film);
  const fee = writer === me ? 0 : Math.round(writerFee(craft, onScreen) * (added / usual) * 1000) / 1000;
  return { loss: addedPartScriptLoss(added, craft), fee };
}

/** Pay (or, with a negative sum, take back) a rewrite fee. It is cost, not scale: it goes on the budget off screen. */
function payRewrite(d: WorldDraft, film: number, writer: number, fee: number): void {
  if (fee === 0) return;
  changeBudget(d, film, d.films.get('budget', film) + fee);
  d.films.set('extraPay', film, d.films.get('extraPay', film) + fee);
  d.people.set('cash', writer, d.people.get('cash', writer) + fee);
}

/**
 * A film with added parts is rewritten before it shoots. The film's writer does it at once, so no answer is
 * needed and none can be late. When the writer is your call, you are then asked whether someone else should
 * have done it: that answer replaces the first rewrite.
 */
function requireRewrite(d: WorldDraft, film: number): void {
  const pid = player(d).id;
  const current = d.films.get('writer', film);
  const writer = current >= 0 && living(d.people, current) ? current : pid;
  const view = { player: { id: pid }, people: d.people, films: d.films, cast: d.cast };
  const { loss, fee } = rewriteTerms(view, pid, film, writer);
  payRewrite(d, film, writer, fee);
  const moved = changeScript(d, film, -loss);
  const done = d.emit('script_rewrite', [pid, ...(writer !== pid ? [writer] : [])], { film, writer, fee, scriptDelta: Math.round(moved * 10) / 10 });
  if (studioSays(d, film, 'writer')) return;
  const others = willingWriters(d, d.people.size, pid, film)
    .filter((i) => i !== writer)
    .sort((a, b) => d.people.get('craft', b) - d.people.get('craft', a) || a - b)
    .slice(0, REWRITERS_SHOWN);
  const choices = [writer, ...(writer !== pid ? [pid] : []), ...others];
  if (choices.length < 2) return;
  const options = choices.map((who) => new RewriteScript(film, who, writer, fee, moved));
  pushItem(d, { kind: 'rewrite', film, about: 'rewrite', options, defaultIndex: 0, deadline: d.field('q') }, [done]);
}

/** Who rewrites a film for the parts you added (§14.11). `first` already did it, was paid `paid` and moved the script by `moved`. */
export class RewriteScript extends WorldAction {
  readonly key = 'rewrite_script';
  readonly id: string;
  constructor(readonly film: number, readonly writer: number, readonly first: number, readonly paid: number, readonly moved: number) {
    super();
    this.id = `rewrite:${film}:${writer}`;
  }
  describe(w: World): ActionView {
    const me = w.player.id;
    const { loss, fee } = rewriteTerms(w, me, this.film, this.writer);
    const who = this.writer === me ? 'Rewrite it yourself' : `${personName(w.seed, this.writer)} rewrites it`;
    const script = Math.round(clamp(w.films.get('script', this.film) - this.moved - loss, 5, 98));
    const share = Math.round(100 * scriptGainShare(w, this.film));
    return {
      id: this.id,
      group: 'directing',
      label: this.writer === this.first ? `${who} (as planned)` : who,
      detail: `The added parts cost the script ${Math.round(loss)} points here, leaving it at ${script}/100. With this cast the film keeps ${share}% of any later script gain.`,
      cost: fee > 0 ? money(fee) : 'free',
    };
  }
  apply(d: WorldDraft): void {
    const pid = player(d).id;
    if (this.writer === this.first || d.films.get('stage', this.film) === STAGE.dead) return;
    d.films.set('script', this.film, clamp(d.films.get('script', this.film) - this.moved, 5, 98));
    payRewrite(d, this.film, this.first, -this.paid);
    const view = { player: { id: pid }, people: d.people, films: d.films, cast: d.cast };
    const { loss, fee } = rewriteTerms(view, pid, this.film, this.writer);
    payRewrite(d, this.film, this.writer, fee);
    const moved = changeScript(d, this.film, -loss);
    if (this.writer === pid) d.people.set('role', pid, d.people.get('role', pid) | ROLE.writer);
    else {
      d.people.set('booked', this.writer, d.people.get('booked', this.writer) | 1);
      ensure(d.edges, this.writer, pid, yearOf(d.field('q')));
    }
    d.emit('script_rewrite', [pid, ...(this.writer !== pid ? [this.writer] : [])], { film: this.film, writer: this.writer, fee, scriptDelta: Math.round(moved * 10) / 10, replaced: true });
  }
}

/** A writer picked for you, on its own stream, from those who would say yes; -1 when none would. */
export function autoWriter(d: WorldDraft, film: number): void {
  const willing = willingWriters(d, d.people.size, player(d).id, film);
  if (!willing.length) return;
  const r = stream(d.field('seed'), Purpose.writer, film, 2);
  commissionDraft(d, r, film, r.pick(willing));
}

/** The one way a series gets its next film, studio or owner. A spin-off differs only in its name. */
export function newSequel(d: WorldDraft, r: Rng, k: number, budget: number, spinoff: boolean, studioWriter = true): number {
  const fr = d.franchises;
  const film = newFilm(d, r, fr.get('studio', k), 'sequel', fr.get('genre', k), budget, k, nextInstallment(d, d.field('live'), k), studioWriter);
  if (spinoff) d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS.spinoff);
  return film;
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
    } else {
      const pGreen = greenlightProbability(pkg, diff, newMom);
      if (r.chance(pGreen)) {
        let start = q + 1 + r.int(0, 1);
        // Your own film waits for your calendar: it shoots in your first free quarters (§14.9).
        if (dir === pid) {
          start = firstFreeStart(q, p.get('booked', pid), player(d).bookings, start, f.get('quarters', film));
          if (start < 0) continue;
        }
        f.set('stage', film, STAGE.casting);
        f.set('start', film, start);
        f.set('release', film, start + f.get('quarters', film) + 1);
        if (dir === pid) {
          const ev = d.emit('pitched', [dir], { scale: 'development', success: true, film, start, quarters: f.get('quarters', film) });
          onBooked(d, -1, film, true, ev);
          // Casting runs right after the slate: wait here so you can name your cast first (§7).
          pushItem(d, { kind: 'casting', film, about: 'casting', options: [new OpenCasting(film)], defaultIndex: 0, deadline: q }, [ev]);
        }
      }
    }
  }
}

/** How far above the average a genre's demand sits before its films are sized clearly bigger. */
/** The share of slate films whose budget follows demand. The rest take any budget in the studio's range. */
const DEMAND_SHARE = 0.5;

/**
 * Studios greenlight on purpose (part-08 §8.2): the money follows demand. Inside the studio's own
 * range, a film that follows demand takes its genre's place in the studio's demand order, weighted by
 * how often it picks each genre (`weights`): coldest at the bottom, hottest at the top. Both kinds of
 * film spread evenly over the range, so demand moves money between genres and never adds any: over
 * many films the budgets are the studio's range spread evenly on a log scale. `u` is uniform.
 */
export function slateBudget([lo, hi]: readonly [number, number], weights: readonly number[], heat: readonly number[], genre: number, u: number): number {
  let place = (u - DEMAND_SHARE) / (1 - DEMAND_SHARE);
  if (u < DEMAND_SHARE) {
    const mine = heat[genre] ?? 0;
    let total = 0, colder = 0, level = 0;
    weights.forEach((w, g) => {
      total += w;
      if ((heat[g] ?? 0) < mine) colder += w;
      else if ((heat[g] ?? 0) === mine) level += w;
    });
    place = (colder + (u / DEMAND_SHARE) * level) / total;
  }
  return lo * (hi / lo) ** place;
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
    const weights = heat.map((h, g) => Math.pow(h, 1.5) * (tend.genreTaste[g] ?? 1.0));
    const studioWeights: [string, number][] = weights.map((w, g) => [String(g), w]);
    const r = stream(seed, Purpose.slate, st, q);
    const health = clamp(0.6 + s.get('cash', st) / (kind.startCash * 2), 0.3, 1.4);
    const expected = (kind.filmsPerYear / 4) * health;
    const n = Math.floor(expected) + (r.chance(expected - Math.floor(expected)) ? 1 : 0);
    for (let k = 0; k < n; k++) {
      let fk = pickWeighted(r, Object.entries(kind.mix) as [string, number][]) as FilmKind;
      if (fk === 'sequel') fk = 'studio'; // real sequels come from franchises, below
      const genre = Number(pickWeighted(r, studioWeights));
      newFilm(d, r, st, fk, genre, slateBudget(kind.budget, weights, heat, genre, r.float()));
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
      newSequel(d, r, k, budget, stream(seed, Purpose.spinoff, k, year).chance(SPINOFF_SHARE));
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
  /** You are asked back to play a character of yours (§9.5). */
  readonly returning: boolean;
  /** The series' first title, when this film is a spin-off. */
  readonly spinoffOf: string | null;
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
  // One rule decides a clash; the film's name is added when another film is what holds the quarter.
  const why = playerClash(w, start, n, film);
  const clashWith = why === null ? undefined : w.player.bookings.find((b) => b.film !== film && (bookingMask(w.q, b.start, b.quarters) & mask) !== 0);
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
    castRow, film, title: titleOf(w, film), billing: BILLING[w.cast.get('billing', castRow)] ?? 'bit', kind,
    genre: GENRE_WORDS[GENRES[w.films.get('genre', film)] ?? 'drama'], type: TYPE_WORDS[TYPES[w.cast.get('type', castRow)] ?? 'everyman'],
    fee: w.cast.get('fee', castRow), start, quarters: n, scriptRead: read, scriptWords,
    director: dir >= 0 ? personName(w.seed, dir) : 'a director not yet attached', directorPrestige: dir >= 0 ? w.people.get('prestige', dir) : 0,
    returning: (w.cast.get('flags', castRow) & CAST_FLAGS.returning) !== 0,
    spinoffOf: w.films.get('honours', film) & FILM_FLAGS.spinoff ? titleOf(w, w.franchises.get('first', w.films.get('franchise', film))) : null,
    studio: studioName(w.seed, w.films.get('studio', film)), franchise: w.films.get('franchise', film) >= 0, budget: w.films.get('budget', film),
    clash: clashWith ? `Clashes with ${titleOf(w, clashWith.film)}` : why?.replace(/\.$/, '') ?? null,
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
      detail: `${o.returning ? (o.spinoffOf ? 'Your character gets a film of their own. ' : 'They want you back as your character. ') : ''}${filmWord(o.kind, o.budget)}, ${o.genre}, ${money(o.budget)} budget${o.spinoffOf ? `, a spin-off of ${o.spinoffOf}` : o.franchise ? ', part of a franchise' : ''}: you'd play ${o.type}. ${o.scriptWords}. Directed by ${o.director}${o.directorPrestige >= 55 ? ', who the critics take seriously' : ''}, for ${o.studio}.${o.breaksType ? ' Against type.' : ''}${o.clash ? ` ${o.clash}.` : ''}`,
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
export function living(p: Reader, i: number): boolean {
  return i >= 0 && (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive;
}

/** Why a job on your film is not yours to fill; null when it is. */
export function studioSays(w: { readonly films: { get(c: 'studioPicks', i: number): number } }, film: number, job: keyof typeof JOBS): string | null {
  if (!(w.films.get('studioPicks', film) & JOBS[job])) return null;
  const what = job === 'writer' ? 'the writer' : job === 'bit' ? 'the small parts' : `the ${job === 'lead' ? 'lead' : 'supporting parts'}`;
  return `The studio is picking ${what} on this one. More Standing, a smaller budget, final cut or your own money would give you the say.`;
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
    if (!BILLING[this.billing]) return 'There is no part like that.';
    // `castN` is 16 bits: a count that wrapped would cut the film off from its cast.
    if (w.player.named.filter((n) => n.film === this.film).length >= 65000) return 'No film can hold more parts than this.';
    const held = studioSays(w, this.film, BILLING[this.billing]!);
    if (held) return held;
    if (this.salary !== undefined && !(this.salary >= 0)) return 'A salary cannot be negative.';
    if (!(this.person >= 0 && this.person < w.people.count)) return 'No such person.';
    const mine = this.person === w.player.id ? filmClash(w, this.film) : null;
    return mine ?? (living(w.people, this.person) ? null : 'They are not working.');
  }
  describe(w: World): ActionView {
    const isSelf = this.person === w.player.id;
    const name = isSelf ? 'yourself' : (this.person >= 0 ? personName(w.seed, this.person) : 'someone');
    return {
      id: this.id,
      group: 'directing',
      label: `Cast ${name} as ${BILLING[this.billing] ?? 'part'}`,
      detail: `${isSelf ? 'Star in your own film. You take the role directly.' : `Name ${name} for ${BILLING[this.billing] ?? 'part'}. They decide for themselves.`} Name more than a film usually has and you add parts. Each added part puts its full fee on the budget and makes the shoot harder to control. The script is then rewritten for them before the shoot: it gets weaker, much more for a lead than a small part, and less with a better rewriter, who you can choose and pay. A film with added parts also gains less from every later script fix. The upside: an added performance better than what is typical lifts the film's acting above anything its average could reach, the best one most, and more under a director with command of the set. A crowded billing shares the screen, and two nominees from one film split the vote. Your biggest lead name sells the film, and each added part with a known name sells some more, less with each one. Everyone you work with takes a place among your contacts, so a big cast can push out weaker ones. If someone you add says no, that part is dropped.`,
      cost: 'free',
    };
  }
  apply(d: WorldDraft): void {
    const pid = player(d).id;
    // Naming the same person for the same billing again changes the offer. Anyone else is one more part.
    const other = player(d).named.filter((n) => !(n.film === this.film && n.billing === this.billing && n.person === this.person));
    const newEntry = { film: this.film, billing: this.billing, person: this.person, ...(this.salary !== undefined ? { salary: this.salary } : {}) };
    setPlayer(d, () => ({ named: [...other, newEntry] }));
    d.emit('cast_named', [pid, ...(this.person !== pid ? [this.person] : [])], { film: this.film, billing: this.billing, person: this.person });
  }
}

export type AutofillJob = 'all' | 'writer' | 'lead' | 'supporting' | 'bit';

/** Leave a job to be filled for you: hand back a part you named, get a writer picked, or both for every job. */
export class Autofill extends WorldAction {
  readonly key = 'autofill';
  readonly id: string;
  constructor(readonly film: number, readonly job: AutofillJob) { super(); this.id = `autofill:${film}:${job}`; }
  private handsBack(w: { readonly player: World['player'] }): boolean {
    return w.player.named.some((n) => n.film === this.film && (this.job === 'all' || BILLING[n.billing] === this.job));
  }
  private needsWriter(w: World): boolean {
    return (this.job === 'all' || this.job === 'writer') && w.films.get('writer', this.film) < 0;
  }
  override blocked(w: World): string | null {
    const stage = w.films.get('stage', this.film);
    if (w.films.get('director', this.film) !== w.player.id || (stage !== STAGE.casting && stage !== STAGE.development)) return 'You can only fill jobs on your own film before it shoots.';
    if (this.job !== 'all' && this.job !== 'writer') return this.handsBack(w) ? null : 'That part is already left to the casting director.';
    if (this.job === 'writer' && !this.needsWriter(w)) return 'It already has a writer. Hire another one if you want a new draft.';
    if (this.needsWriter(w) && !willingWriters(w, w.people.count, w.player.id, this.film).length) return this.handsBack(w) ? null : 'No writer is free to take it this quarter.';
    return this.handsBack(w) || this.needsWriter(w) ? null : 'Every job is already filled or left open.';
  }
  describe(w: World): ActionView {
    const title = titleOf(w, this.film);
    const label = this.job === 'all' ? `Autofill every job on ${title}` : this.job === 'writer' ? `Have a writer picked for ${title}` : `Leave the ${this.job} part to the casting director`;
    const writer = this.needsWriter(w) ? ' A writer is picked now and their fee goes on the budget; you pay it if the film is your money.' : '';
    const parts = this.job === 'writer' ? '' : ' The casting director fills the open parts when casting runs.';
    return { id: this.id, group: 'directing', label, detail: `${parts}${writer}`.trim(), cost: this.needsWriter(w) ? 'their fee, on the budget' : 'free' };
  }
  apply(d: WorldDraft): void {
    setPlayer(d, (p) => ({ named: p.named.filter((n) => !(n.film === this.film && (this.job === 'all' || BILLING[n.billing] === this.job))) }));
    if ((this.job === 'all' || this.job === 'writer') && d.films.get('writer', this.film) < 0) autoWriter(d, this.film);
  }
}

/** Your film got its green light: casting starts when you say so. Parts you named stay yours. */
export class OpenCasting extends WorldAction {
  readonly key = 'open_casting';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `casting:open:${film}`; }
  describe(): ActionView {
    return { id: this.id, group: 'directing', label: 'Start casting', detail: 'Name anyone you want first. Whatever you leave open is filled for you.', cost: 'free' };
  }
  apply(): void {}
}

/** Why you cannot work on this film's quarters; your own other job on the same film is fine. */
function filmClash(w: World, film: number): string | null {
  return playerClash(w, w.films.get('start', film), w.films.get('quarters', film), film);
}

/** Take the studio's offer to direct the film (§14.7). Same booking as a pitch that lands. */
export class AcceptDirecting extends WorldAction {
  readonly key = 'accept_directing';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `direct:yes:${film}`; }
  override blocked(w: World): string | null {
    // The same booking rule as every other job: you cannot direct while you are booked on those quarters.
    return filmClash(w, this.film);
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
    const ev = d.emit('directing_offer', [i], { film: this.film, outcome: 'accepted' });
    onBooked(d, -1, this.film, true, ev);
  }
}

export class CounterDirectingDeal extends WorldAction {
  readonly key = 'counter_directing';
  readonly id: string;
  constructor(readonly film: number) { super(); this.id = `direct:counter:${film}`; }
  override blocked(w: World): string | null {
    return filmClash(w, this.film);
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
    const clash = filmClash(w, this.film);
    if (clash) return clash;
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

/** One part as its breakdown states it. `was` is the cast row of whoever played the character last, or -1. */
interface Part { readonly billing: number; readonly type: number; readonly charAge: number; readonly was: number }

/**
 * The parts of a film, one for each billing given. §4.4: the age in a breakdown is public, so applications and casting
 * read the same parts. Each draws on its own stream, so it stays the same while the film waits for its cast. A
 * returning character keeps its type and has aged since the last film (§9.5).
 */
function breakdown(d: WorldDraft, seed: number, film: number, billings: readonly number[]): Part[] {
  const f = d.films;
  const c = d.cast;
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const back = returningRows(d, film);
  const yearsOn = back.length ? yearOf(d.field('q')) - yearOf(f.get('release', c.get('film', back[0]!.row))) : 0;
  return billings.map((billing, slot) => {
    const r = stream(seed, Purpose.breakdown, film, slot);
    const type = pickType(r, kind, billing);
    const [lo, hi] = TYPE_AGES[TYPES[type] ?? 'everyman'] ?? [25, 60];
    const charAge = r.int(lo, hi);
    const at = back.findIndex((x) => x.billing === billing);
    if (at < 0) return { billing, type, charAge, was: -1 };
    const was = back.splice(at, 1)[0]!.row;
    return { billing, type: c.get('type', was), charAge: Math.min(90, c.get('charAge', was) + Math.max(0, yearsOn)), was };
  });
}

/** The billings of the parts a film of this kind usually has, leads first. */
function usualBillings(kind: FilmKind): number[] {
  const [nLead, nSup, nBit] = KIND_SLOTS[kind];
  return [...Array(nLead).fill(0), ...Array(nSup).fill(1), ...Array(nBit).fill(2)] as number[];
}

/** A director's score for a film, the same for every director: skill, heat, and how much the film wants them. */
function directorScore(p: Reader, films: { get(c: keyof typeof FILMS, i: number): number }, dI: number, film: number, budget: number, kind: FilmKind, r: Rng): number {
  const wants = appeal(weights(p, dI), { scriptRead: films.get('script', film) + r.gauss(0, 10), directorSkill: 50, directorPrestige: p.get('prestige', dI), fee: 0.03 * budget, quote: quote(standing(p, dI), 50), budget, franchise: films.get('franchise', film) >= 0, series: kind === 'tv', billing: 0 });
  return directorSkill(p.get('craft', dI), p.get('gift', dI), p.get('prestige', dI)) + 0.3 * p.get('heat', dI) + 6 * wants + 6 * r.gumbel();
}

/** The previous film's cast rows whose characters this one brings back, by the billing they get now. */
function returningRows(d: WorldDraft, film: number): { row: number; billing: number }[] {
  const series = d.films.get('franchise', film);
  const last = series >= 0 ? d.franchises.get('last', series) - 1 : -1;
  if (last < 0) return [];
  const c = d.cast;
  const c0 = d.films.get('cast0', last);
  const rows = Array.from({ length: d.films.get('castN', last) }, (_, k) => c0 + k).filter((row) => c.get('person', row) >= 0 && c.get('billing', row) <= 1);
  if (!(d.films.get('honours', film) & FILM_FLAGS.spinoff)) return rows.map((row) => ({ row, billing: c.get('billing', row) }));
  const supporting = rows.filter((row) => c.get('billing', row) === 1).sort((a, b) => c.get('notices', b) - c.get('notices', a));
  return supporting.length ? [{ row: supporting[0]!, billing: 0 }] : [];
}

/**
 * Before a studio staffs a sequel it looks at its lead's calendar (§9.5). The more the series needs them
 * (Indispensability, part-06 §6.4), the further it moves the dates: 2 quarters, up to 6. A spin-off's lead
 * has no hold on anything yet.
 */
function waitForLead(d: WorldDraft, film: number, back: readonly { row: number; billing: number }[]): void {
  const lead = back.find((x) => x.billing === 0);
  if (!lead) return;
  const who = d.cast.get('person', lead.row);
  if (!living(d.people, who)) return;
  const f = d.films;
  const start = f.get('start', film);
  const mine = player(d).id === who ? player(d).bookings : [];
  const free = firstFreeStart(d.field('q'), d.people.get('booked', who), mine, start, f.get('quarters', film));
  const spinoff = (f.get('honours', film) & FILM_FLAGS.spinoff) !== 0;
  const wait = 2 + (spinoff ? 0 : Math.round(d.franchises.get('indisp', f.get('franchise', film)) / 25));
  if (free <= start || free - start > wait) return;
  f.set('start', film, free);
  f.set('release', film, free + f.get('quarters', film) + 1);
}

/** Cast one greenlit film: a director, then each slot. Returns cast rows offered to the player. */
export function castFilm(d: WorldDraft, seed: number, film: number, pool: Pool, directors: readonly number[], applied: ReadonlySet<string> = new Set()): number[] {
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const r = stream(seed, Purpose.casting, film, q);
  const kindIdx = f.get('kind', film);
  const kind = KINDS[kindIdx] as FilmKind;
  const budget = f.get('budget', film);
  const playerId = player(d).id;
  const offered: number[] = [];

  // The director: the studio's best available by skill and Prestige, plus how much the film
  // offers them by their own weights.
  // A studio's offer to you waits for your answer: the film holds in casting until then (§14.7).
  if (player(d).directing.some((x) => x.film === film && x.state === 'asked')) return offered;
  // A sequel carries its characters on; a spin-off gives the best-reviewed supporting character the lead (§9.5).
  if (f.get('director', film) < 0) waitForLead(d, film, returningRows(d, film));
  const mask = bookingMask(q, f.get('start', film), f.get('quarters', film));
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
    // Money buys a wider search (part-08 §8.2): a tentpole sees twice the directors a micro-budget film does.
    const seen = Math.round(14 + 14 * budgetReach(budget));
    for (let k = 0; k < seen && directors.length; k++) {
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
  const slots = usualBillings(kind);
  // Whoever you name beyond the usual cast is one more part. Added parts come last, so the usual draws do not move.
  const usual = slots.length;
  KIND_SLOTS[kind].forEach((n, billing) => {
    const more = player(d).named.filter((x) => x.film === film && x.billing === billing).length - n;
    for (let k = 0; k < more; k++) slots.push(billing);
  });
  // People the director already knows are put up for parts directly (§3.4).
  const known: number[] = [];
  for (const row of slotsOf(d.edges, director)) {
    const o = d.edges.get('other', row);
    if (d.edges.get('aff', row) >= 25 && d.edges.get('clash', row) === 0 && (p.get('role', o) & ROLE.actor) && (p.get('flags', o) & (FLAG.alive | FLAG.retired)) === FLAG.alive) known.push(o);
  }
  const fr = f.get('franchise', film);
  const franchiseLead = fr >= 0 ? d.franchises.get('lead', fr) : -1;

  const spinoff = (f.get('honours', film) & FILM_FLAGS.spinoff) !== 0;

  f.set('cast0', film, c.size);
  const playerDirects = f.get('director', film) === playerId;
  const openRows: number[] = []; // parts you left to the casting director
  const usedNamed = new Set<number>();
  for (const [slot, { billing, type, charAge, was }] of breakdown(d, seed, film, slots).entries()) {
    const extra = slot >= usual;
    const strictness = r.uniform(0.15, 0.7);
    const difficulty = clamp(27 + 20.5 * Math.log10(budget + 1) + r.gauss(0, 15) - (billing === 1 ? 10 : billing === 2 ? 24 : 0), 5, 95);
    const feeCeiling = budget * (billing === 0 ? 0.3 : billing === 1 ? 0.09 : 0.02);
    const candidates = new Set<number>();
    const reserved = billing === 0 ? f.get('reserved', film) : -1;
    if (reserved >= 0) candidates.add(reserved);
    // A spin-off is someone else's film: the series lead doesn't compete for it.
    if (billing === 0 && franchiseLead >= 0 && !spinoff) candidates.add(franchiseLead);
    // Whoever played the character is asked back first (§9.5). A no, a clash or a booked calendar means a recast.
    const returner = was >= 0 ? c.get('person', was) : -1;
    if (returner >= 0) candidates.add(returner);
    for (const k of known) if (r.chance(0.35)) candidates.add(k);
    if (playerId >= 0 && applied.has(`${film}:${billing}`)) candidates.add(playerId);
    const homeBand = band(charAge);
    // A lead is cast carefully from many names; a bit part from the few faces in the room (§4.4).
    const want = billing === 0 ? (budget < 12 ? 10 : 18) : billing === 1 ? 12 : 7;
    let tries = 0;
    while (candidates.size < want && tries < 60) {
      tries++;
      const b = pool.bands[clamp(homeBand + r.pick([-1, 0, 0, 1]), 0, 18)];
      if (!b) continue;
      // The more a film costs, the more its studio goes looking for a name to sell it with (§8.2).
      const cand = sampleBand(b, r, billing < 2 && r.chance(budgetReach(budget) * (billing === 0 ? 0.8 : 0.4)));
      if (cand < 0) continue;
      // Casting reads who says yes to this kind of film (learned, by rejection, ≤ 2.5).
      if (!r.chance(willingness(p, cand, kindIdx) / 2.5)) continue;
      candidates.add(cand);
    }
    // §4.4 direct offers (Python's resolve_casting_path): you can be handed a part you did not apply for.
    // Drawn on its own stream and added after the NPC sampling, so the casting draws of NPCs do not move.
    // §4.4 path: a director who likes you (affinity 70 and up) can hand you a part outright. Only the margin decides the rest.
    const directOnly = playerId >= 0 && !candidates.has(playerId)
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
      const u = utility({ standing: st, gatekeeper, fit, craft: p.get('craft', cand), gift: p.get('gift', cand), relationship: rel + recog, quote: askingQuote, feeCeiling });
      // How noisy the read in the room is: a tentpole's lead is a careful choice, a small film's isn't.
      const noise = billing === 0 ? (budget < 12 ? 10 : 5) : billing === 1 ? 9 : 14;
      scored.push({ id: cand, u: cand === reserved ? 1e6 : cand === returner ? 5e5 : u + noise * r.gumbel() });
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
    // You can book something else after naming yourself: check your calendar again when casting runs.
    const selfBusy = named?.person === playerId && clashAt(q, p.get('booked', playerId), player(d).bookings, f.get('start', film), f.get('quarters', film), film) !== null;
    if (!extra && (!named || selfBusy) && playerDirects) openRows.push(row);
    if (named && !selfBusy && living(p, named.person)) {
      const theFee = fee(billing === 0 ? 'lead' : billing === 1 ? 'supporting' : 'bit', budget, standingScore(standing(p, named.person)) / 100, r.gauss());
      // A salary you offer replaces the standard fee (§14.11). The budget takes the difference, so it is not counted twice.
      const offer = named.salary ?? theFee;
      c.set('fee', row, offer);
      // You are always a yes. Anyone else reads the offer as any NPC would, and a busy person cannot take it.
      const says = named.person === playerId || (!busy(p, named.person, mask) && roleAppeal(d, named.person, film, billing, offer, q, r.gauss()) + 0.5 * r.gumbel() > 0.5 * r.gumbel());
      if (says) {
        // A usual part's standard fee is already in the budget. An added part's whole fee is new money.
        const more = extra ? offer : offer - theFee;
        if (more !== 0) changeBudget(d, film, Math.max(0, f.get('budget', film) + more));
        if (extra) {
          f.set('extraPay', film, f.get('extraPay', film) + offer);
          const rise = ensembleChaos(bankability(standing(p, named.person), 50));
          f.set('chaos', film, Math.max(f.get('chaos', film), Math.min(0.95, f.get('chaos', film) + rise)));
        }
        new TakeRole(row, named.person).apply(d);
        continue;
      }
      learn(p, named.person, kindIdx, false);
    }
    // Nobody else is cast in a part you added.
    if (extra) continue;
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
          if (cand === returner) c.set('flags', row, c.get('flags', row) | CAST_FLAGS.returning);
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
  const filled = openRows.filter((row) => c.get('person', row) >= 0).length;
  if (filled > 0 && f.get('stage', film) !== STAGE.dead) d.emit('cast_filled', [playerId], { film, open: filled });
  // Any job you left open is filled when casting runs, the writer included (§7.5).
  if (playerDirects && f.get('stage', film) !== STAGE.dead && f.get('writer', film) < 0) autoWriter(d, film);
  // The script has to be rewritten for the people you added. It comes after the writer, whose draft this is.
  if (f.get('stage', film) !== STAGE.dead && partSizes(d, film).added > 0) requireRewrite(d, film);
  if (f.get('stage', film) === STAGE.casting) f.set('stage', film, STAGE.booked);
  return offered;
}

/**
 * The player's applications this quarter (§3.1 "applications go out"). NPCs reach casting through
 * the coarse exposure sample; the player, at full grain (world-sim §3.2 L0), applies to specific
 * parts. How many follows the same exposure rule (three, times the agent factor; half under side
 * work; none lying low). Which ones follows the player's own weights over each part's facts (a big
 * agency blends in its own) and each part's age, which the breakdown states. §4.4 / §4.9: fewer go
 * out when fewer of this quarter's parts are your age. "Fewer" is measured against the age these
 * parts suit best, so it moves with what the world is making.
 */
function applications(d: WorldDraft, seed: number): Set<string> {
  const out = new Set<string>();
  const pl = player(d);
  if (pl.id < 0 || pl.endedAt !== null || pl.stance === 'low') return out;
  const p = d.people;
  const f = d.films;
  const q = d.field('q');
  const r = stream(seed, Purpose.casting, pl.id, q);
  const af = agentFactor(p, pl.id);
  const heatLift = 0.04 * p.get('heat', pl.id) + 0.02 * p.get('recognition', pl.id);
  const baseSubmissions = (3 + heatLift) * af;
  const variance = r.gauss(0, 1.25);
  let n = Math.max(2, Math.round(baseSubmissions + variance));
  if (pl.stance === 'side') n = Math.max(1, Math.floor(n / 2));
  const myAge = age(p, pl.id, q);
  /** The age of every part being cast. */
  const partAges: number[] = [];
  const w = submitWeights(p, pl.id);
  const st = standingScore(standing(p, pl.id));
  const myQuote = quote(standing(p, pl.id), 50);
  const options: [string, number][] = [];
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.casting) continue;
    const fk = KINDS[f.get('kind', film)] as FilmKind;
    const parts = breakdown(d, seed, film, usualBillings(fk));
    for (const part of parts) partAges.push(part.charAge);
    if (busy(p, pl.id, bookingMask(q, f.get('start', film), f.get('quarters', film)))) continue;
    for (const billing of [0, 1, 2]) {
      // How many of these parts there are, each counted by what its age leaves of your chance.
      const suits = parts.reduce((s, x) => (x.billing === billing ? s + ageOdds(x.charAge, myAge) : s), 0);
      if (!suits) continue;
      // You aim at parts you might get: a big film's lead only once you're known, a small film's
      // lead from the start.
      const budget = f.get('budget', film);
      const reach = billing === 0 ? clamp(st / 40 + (budget < 12 ? 0.4 : 0), 0.05, 1) : billing === 1 ? clamp(0.3 + st / 50, 0.3, 1) : 1;
      const want = appeal(w, { scriptRead: f.get('script', film) + r.gauss(0, 12), directorSkill: 50, directorPrestige: 40, fee: budget * (billing === 0 ? 0.05 : billing === 1 ? 0.02 : 0.005), quote: myQuote, budget, franchise: f.get('franchise', film) >= 0, series: fk === 'tv', billing });
      options.push([`${film}:${billing}`, reach * suits * Math.exp(1.5 * want)]);
    }
  }
  const supply = (a: number): number => partAges.reduce((s, c) => s + ageOdds(c, a), 0);
  let best = 0;
  for (let a = 18; a <= 90; a++) best = Math.max(best, supply(a));
  n = best > 0 ? Math.round((n * supply(myAge)) / best) : 0;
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
