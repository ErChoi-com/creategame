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
import { fee, fitScore, offerProbability, utility, DIRECT_OFFER_MARGIN, ageOdds, againstType } from '../actor/casting.ts';
import { ANIMATION_DEVELOPMENT_GREENLIGHT_MULT, partQuarters, postQuarters, shootQuarters } from '../actor/animation.ts';
import { animationChanceFor, animationGreenlightMult, animationShare, fireResistance, meanBudgetLog, rewriteDrag, slateBudgetCentre, slateGenreTilt, withTendencies } from './tendencies.ts';
import { isPlayerOwned, studioActors, studioLibraryValue } from './company_sale.ts';
import { borrow, borrowRate, creditLimit, negotiateLoan, studioProfile } from './debt.ts';
import { worldBooks } from '../studio/books.ts';
import { legibility, TYPES, GENRE_WORDS, GENRES, TYPE_WORDS } from '../actor/persona.ts';
import { bankability, quote, standingScore, type Norms, type Standing } from '../actor/standing.ts';
import { ensembleChaos, startingChaos } from '../director/shoot_style.ts';
import { addedPartGain, readCast } from './added_parts.ts';
import { requireRewrite, rewriterFor } from './rewrite.ts';
import { addedPartScriptLoss } from '../director/notes.ts';
import { directorCommand, directorSkill } from '../director/director.ts';
import { agencyKind, agentBlend, agentReach } from '../leverage/agents.ts';
import { calculateNegotiationLeverage, evaluateCounterOffer } from '../leverage/deals.ts';
import { affinity, ensure, hasClash, slotsOf } from '../contacts/edges.ts';
import { affords, KIND_GATEKEEPER, KIND_SCRIPT, KIND_SLOTS, sizePressure, STUDIO_KINDS, studioSizes } from '../studio/studios.ts';
import { ADAPTATION_CHANCE, drawSourcePop, SOURCE_NAMES, SOURCE_POPS, sourceCode } from '../genre/adaptation.ts';
import { renewalChance, sequelChance, spinoffChance, studioProtectiveness } from '../genre/franchise.ts';
import { isShow, leadAsk, seriesReads, standoutRow, universeAlive, pickTeam } from './series.ts';
import { bestBid, priceSeries, sequelBudget } from './series_worth.ts';
import { transferFranchise, setLastYear } from './franchise_sale.ts';
import { greenlightProbability, developmentReadyGap, MOMENTUM_DEATH_FLOOR, MOMENTUM_DECAY, packageStrength, projectDifficulty } from '../director/development.ts';
import { evaluateDirectorFriction, JOBS, studioTendencies } from '../studio/tendencies.ts';
import { isOpen, ownerOf, parentBacking, studioTaste } from '../studio/companies.ts';
import { goalValue } from '../studio/goals.ts';
import { goalVerdict, leanFrom, seriesLean } from './studio_goals.ts';
import { personName, studioName } from '../core/names.ts';
import { filmWord, quarterWords } from '../story/words.ts';
import { WorldAction, costWords, money } from './actions.ts';
import type { WorldDraft } from './draft.ts';
import { changeBudget, payOffScreen, payNamed, isPlayer, partSizes, player, pushItem, setPlayer, setScript, setMomentum, setBudget } from './inbox.ts';
import { bookingMask, BILLING, CAST_FLAGS, FILM_FLAGS, FILMS, FLAG, paidYourself, quarterOf, ROLE, STAGE, yearOf, type PEOPLE, type World, titleOf } from './world.ts';
import type { TableDraft } from '../core/store.ts';
import { clashAt, firstFreeStart, onBooked, playerClash, standIn, holdersOn } from './beats.ts';
import { addCash } from './cash.ts';
import { bookQuarters, freeQuarters } from './calendar.ts';
import { addRole, livingIn, livingWith } from './identity.ts';

/** Affinity a director needs before handing you a part outright (§4.4). */
const DIRECTOR_AFFINITY_OFFER = 70;
/** CAST flags bit: this offer came without an application. */
/** Chance a studio looks at you for a film you did not pitch (§14.7). */
const STUDIO_DIRECT_ODDS = 0.25;
/** Trust a studio loses each time you turn its directing ask down again: the size of a rejected fee counter (part-07 §7.13, leverage/deals.ts). */
const DECLINE_DIRECTING_GOODWILL = 2;
/** Standing a studio needs to think of you as a director, if you have not directed before (§14.7). */
const DIRECTING_STANDING = 35;

type PD = TableDraft<typeof PEOPLE>;
type Col = keyof typeof PEOPLE;
type Reader = { get(c: Col, i: number): number };

function standing(p: Reader, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

/** §7.6: how much chaos one more name past the usual cast brings to a set, more for a bigger name. */
export function addedNameChaos(p: Reader, i: number): number {
  return ensembleChaos(bankability(standing(p, i), 50));
}

/** The one way an added name raises a film's chaos (§7.6). */
function addNameToSet(d: WorldDraft, film: number, i: number): void {
  const f = d.films;
  f.set('chaos', film, Math.max(f.get('chaos', film), Math.min(0.95, f.get('chaos', film) + addedNameChaos(d.people, i))));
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
/** `field` is the weight everyone in the pool holds together, plain and as a name search reads it. */
export interface Pool { readonly bands: readonly Band[]; readonly field: { readonly cum: number; readonly names: number } }

/** How much harder a search for a name leans on exposure than an open search does (part-08 §8.2). */
const MARQUEE_POWER = 3;

/** Where a budget sits from §8.2's Micro tier (0) to its Tentpole tier (1), on a ratio scale. */
export function budgetReach(budget: number): number {
  return clamp(Math.log10(Math.max(budget, 4) / 4) / Math.log10(170 / 4), 0, 1);
}

const band = (a: number): number => clamp(Math.floor((a - 16) / 4), 0, 18);

/** How often the search for a lead or a supporting part goes after a name (§8.2). */
const marqueeSearch = (budget: number, billing: number): number => budgetReach(budget) * (billing === 0 ? 0.8 : 0.4);

/** Free NPC actors by age band with cumulative exposure. The player enters through applications. */
export function buildPool(d: WorldDraft): Pool {
  const p = d.people;
  const q = d.field('q');
  const pl = player(d);
  const bands = Array.from({ length: 19 }, () => ({ ids: [] as number[], cum: [] as number[], names: [] as number[] }));
  for (const i of livingWith(d.field('living'), ROLE.actor)) {
    if (i === pl.id) continue;
    if ((p.get('flags', i) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    const b = bands[band(age(p, i, q))] as Band;
    const seen = exposure(p, i);
    b.ids.push(i);
    b.cum.push((b.cum[b.cum.length - 1] ?? 0) + seen);
    b.names.push((b.names[b.names.length - 1] ?? 0) + seen ** MARQUEE_POWER);
  }
  const total = (key: 'cum' | 'names'): number => bands.reduce((s, b) => s + (b[key].at(-1) ?? 0), 0);
  return { bands, field: { cum: total('cum'), names: total('names') } };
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

/**
 * How strongly the town pictures you in a part (§4.4, "Typecasting, on the offer side"): the part's genre and type
 * against your own usual, felt as far as your Persona is sharp. 1 for an open actor; more in your lane, less outside.
 */
function pictured(p: Reader, i: number, genre: number, type: number): number {
  const gen = Array.from(GENRES, (_, k) => p.get(`g${k}` as Col, i));
  const typ = Array.from({ length: 6 }, (_, k) => p.get(`t${k}` as Col, i));
  const against = (v: number[], k: number): number => (v[k] as number) / Math.max(1, v.reduce((s, x) => s + x, 0) / v.length);
  return 1 + (legibility(gen, typ) / 100) * ((against(gen, genre) + against(typ, type)) / 2 - 1);
}

/**
 * §4.4: whether the casting office thinks of you for a part you did not apply for. It looks as widely as it does
 * for anyone, and your weight is your exposure (heat, prestige, recognition, agent) among everyone it could call.
 * `leaning` moves that toward the parts you suit, by age and type. Whether it then offers the part outright is
 * Utility, which holds your standing and how far the part is from you.
 */
function comesToMind(pool: Pool, p: Reader, you: number, leaning: number, looks: number, search: number, kindIdx: number, r: Rng): boolean {
  const mine = exposure(p, you);
  for (let k = 0; k < looks; k++) {
    const marquee = r.chance(search);
    const weight = marquee ? mine ** MARQUEE_POWER : mine;
    const others = marquee ? pool.field.names : pool.field.cum;
    if (r.chance((weight / (others + weight)) * leaning) && r.chance(willingness(p, you, kindIdx) / 2.5)) return true;
  }
  return false;
}

export function pickWeighted(r: Rng, items: readonly [string, number][]): string {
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
  for (const i of livingWith(d.field('living'), ROLE.writer)) if (i !== you && !busy(p, i, 1) && (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) writers.push(i);
  if (!writers.length) return -1;
  const writer = stream(d.field('seed'), Purpose.writer, film, 1).pick(writers);
  bookQuarters(d, writer, 1);
  return writer;
}

/** What a film's writer could write at their best (time package, 2026-12-07): the kind's script baseline plus the writer's craft, or +60 with no writer. Development climbs toward this ceiling, and a draft within the ready gap of it greenlights. */
export function writerCeiling(d: WorldDraft, film: number): number {
  const kind = KINDS[d.films.get('kind', film)] as FilmKind;
  const writer = d.films.get('writer', film);
  return KIND_SCRIPT[kind] + (writer >= 0 ? d.people.get('craft', writer) : 60);
}

/** The one way a new film is made: its writer, its first draft, its dates, its momentum. `studioWriter` is false on a film you pay for or write: only you put people on it. `isAnimation` is the medium, orthogonal to genre: a shorter shoot, a longer post (animation.ts phase split), and no budget gate — any budget is allowed. Returns -1 when the studio is closed: a dead studio starts nothing (design/companies-plan.md §4.5, iteration-log 2026-12-10). */
export function newFilm(d: WorldDraft, r: Rng, studio: number, kind: FilmKind, genre: number, budget: number, franchise = -1, installment = 0, studioWriter = true, isAnimation = false): number {
  if (studio >= 0 && !isOpen(d.studios, studio)) return -1;
  const f = d.films;
  const q = d.field('q');
  const id = f.add();
  const start = q + 1 + r.int(0, 1);
  const quarters = shootQuarters(budget, kind === 'tv', isAnimation);
  f.set('studio', id, studio);
  f.set('director', id, -1);
  f.set('genre', id, genre);
  f.set('kind', id, KINDS.indexOf(kind));
  f.set('animation', id, isAnimation ? 1 : 0);
  setBudget(d, id, budget);
  // Who wrote it is drawn on its own stream. The script is their craft on the day (§7.4).
  const writer = studioWriter ? pickWriter(d, id) : -1;
  f.set('writer', id, writer);
  const off = r.gauss(0, 1);
  setScript(d, id, KIND_SCRIPT[kind] + (writer >= 0 ? d.people.get('craft', writer) + 7 * off : 60 + 14 * off));
  // The studio pays the writer it hires, like anyone else on the film.
  if (writer >= 0) {
    const fee = writerFee(d.people.get('craft', writer), budget);
    setBudget(d, id, budget + fee);
    addCash(d, 'person', writer, fee);
  }
  f.set('stage', id, STAGE.casting);
  f.set('start', id, start);
  f.set('quarters', id, quarters);
  f.set('release', id, start + quarters + postQuarters(isAnimation));
  f.set('franchise', id, franchise);
  f.set('installment', id, installment);
  // A film starts as calm as its money is comfortable; the people on set add the rest when cameras roll (§7.6).
  const info = studio >= 0 ? STUDIO_KINDS[d.studios.get('kind', studio)] : undefined;
  f.set('chaos', id, startingChaos(info ? sizePressure(studioSizes(info, d.studios.get('sizeShift', studio)), budget) : 0.5, r.gauss(0, 0.1)));
  f.set('cast0', id, -1);
  f.set('reserved', id, -1);
  f.set('ev', id, -1);
  setMomentum(d, id, clamp(0.5 + r.gauss(0, 0.05), 0.25, 0.95));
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
/**
 * What a rewrite's new draft reads as — grounded in you first, then luck on top.
 * The centre is a weighted mean with you carrying the most weight: 40% your craft,
 * 30% the writer's craft (who is actually writing it), 15% your prestige, 10% your
 * standing, 5% the kind's baseline. That centre is then anchored 60/40 to the script
 * it replaces, charged for the added parts it must carry, and rolled with the same
 * gauss shape as before (sd 7): a better writer usually does better but can still have
 * a bad draft, and a weaker writer can occasionally land a good one. Never purely
 * random, never deterministic from your stats. A boss who has ordered many rewrites
 * already (game/tendencies.ts rewriteDrag) gets a flatter centre: a script worked over
 * too many times comes back duller, however good the writer.
 */
export interface RewriteDraftInputs {
  readonly yourCraft: number; readonly yourPrestige: number; readonly yourStanding: number;
  readonly writerCraft: number; readonly kindScript: number;
  readonly oldScript: number; readonly addedLoss: number; readonly z: number;
  /** Rewrites this boss has already ordered, 0 when unknown. */
  readonly rewrites?: number;
}

export function rewriteDraft(x: RewriteDraftInputs): number {
  const centre = 0.40 * x.yourCraft + 0.30 * x.writerCraft + 0.15 * x.yourPrestige + 0.10 * x.yourStanding + 0.05 * x.kindScript - rewriteDrag(x.rewrites ?? 0);
  return clamp(0.6 * centre + 0.4 * x.oldScript - x.addedLoss + 7 * x.z, 5, 98);
}

/**
 * A rewrite's momentum move, from how the new draft reads against the old one — a gamble,
 * not a win. Momentum and script move separately: a draft that reads worse than the one it
 * replaces drags momentum down, a better one lifts it, and the day's noise can tip either
 * way. So a bad draft hurts the package (packageStrength reads the script) even on a day
 * momentum happens to rise, and a rewrite is never a guaranteed +0.2.
 */
export function rewriteMomentumDelta(oldScript: number, newScript: number, z: number): number {
  const read = clamp((newScript - oldScript) / 15, -1, 1);
  return clamp(0.08 + 0.12 * read + 0.05 * z, -0.15, 0.25);
}

/** Writers who would take your call this quarter and have not just written this draft. */
export function willingWriters(w: World | WorldDraft, me: number, film: number): number[] {
  const p = w.people;
  const reach = p.get('prestige', me) + WRITER_REACH;
  const out: number[] = [];
  for (const i of livingWith(livingIn(w), ROLE.writer)) {
    if (living(p, i) && !(p.get('booked', i) & 1) && p.get('prestige', i) <= reach && i !== me && w.films.get('writer', film) !== i) out.push(i);
  }
  return out;
}

/**
 * The one way a new draft is ordered, by a boss on a film's behalf: their fee, their quarter,
 * their craft. The ordering party is the `boss` — the player when they hire a writer for a film
 * they direct (HireWriter), the film's director when an NPC studio gives a script note in
 * development (stepDevelopment), or the player as owner when they give a note on a film at
 * their own studio (OwnerScriptNote). The draft is grounded in the boss first — their craft,
 * prestige and standing — then in who is actually writing it, the kind, the added parts it must
 * carry, and the script it replaces; luck on top. See rewriteDraft. This is the company-level
 * default: every rewrite, NPC or player, goes through this one function, so the fee, the gamble
 * and the `writer_hired` event match whichever side orders it.
 */
export function orderRewrite(d: WorldDraft, r: Rng, film: number, writer: number, boss: number): void {
  const f = d.films;
  const p = d.people;
  const self = writer === boss;
  const inDevelopment = f.get('stage', film) === STAGE.development;
  const oldScript = f.get('script', film);
  f.set('draftQ', film, d.field('q') + 1);
  if (!self) bookQuarters(d, writer, 1);
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const craft = p.get('craft', writer);
  const addedLoss = addedPartScriptLoss(partSizes(d, film).added, craft);
  // A rewrite the player orders as boss is a fact about the player (game/tendencies.ts):
  // it counts toward their rewrite history, which drags the next draft's centre, and it
  // counts as owner interference. An NPC boss's rewrites leave no such trace.
  const bossIsPlayer = boss === player(d).id;
  const bossRewrites = bossIsPlayer ? player(d).tendencies.rewrites : 0;
  const draft = rewriteDraft({
    yourCraft: p.get('craft', boss), yourPrestige: p.get('prestige', boss),
    yourStanding: standingScore(standing(p, boss)),
    writerCraft: craft, kindScript: KIND_SCRIPT[kind],
    oldScript, addedLoss, z: r.gauss(), rewrites: bossRewrites,
  });
  if (bossIsPlayer) {
    setPlayer(d, (x) => ({ tendencies: withTendencies(x.tendencies, { rewrites: x.tendencies.rewrites + 1 }) }));
  }
  const fee = self ? 0 : writerFee(craft, f.get('budget', film));
  f.set('writer', film, writer);
  setScript(d, film, draft);
  // Momentum moves on the draft's own reading, separately from the script: a worse draft
  // can drag momentum down even as the script is replaced, and a better one lifts it.
  let momentumDelta = 0;
  if (inDevelopment) {
    momentumDelta = rewriteMomentumDelta(oldScript, draft, r.gauss());
    setMomentum(d, film, clamp(f.get('momentum', film) + momentumDelta, 0.1, 0.98));
  }
  if (self) addRole(d, boss, ROLE.writer);
  if (fee > 0) {
    changeBudget(d, film, f.get('budget', film) + fee);
    addCash(d, 'person', writer, fee);
    ensure(d.edges, writer, boss, yearOf(d.field('q')));
  }
  d.emit('writer_hired', [boss, ...(self ? [] : [writer])], { film, writer, fee, script: Math.round(f.get('script', film)), scriptDelta: Math.round((draft - oldScript) * 10) / 10, momentumDelta: Math.round(momentumDelta * 100) / 100 });
}

/** The one way a new draft is ordered for a film you direct: you are the boss. See orderRewrite. */
export function commissionDraft(d: WorldDraft, r: Rng, film: number, writer: number): void {
  orderRewrite(d, r, film, writer, player(d).id);
}

/** A writer picked for you, on its own stream, from those who would say yes; -1 when none would. */
export function autoWriter(d: WorldDraft, film: number): void {
  const willing = willingWriters(d, player(d).id, film);
  if (!willing.length) return;
  const r = stream(d.field('seed'), Purpose.writer, film, 2);
  commissionDraft(d, r, film, r.pick(willing));
}

/** What a series' next film is: its main line, a supporting character's own, or its universe together. */
export type SequelKind = 'main' | 'spinoff' | 'teamup';

/** The one way a series gets its next film, studio or owner. The kinds differ in their name and their cast. A sequel inherits its series' medium: an animated series' next film is animated, a live-action one's is not. Returns -1 when no film was made. A series you own on a studio that has since closed is still yours to continue: the sequel is yours, with no studio behind it. */
export function newSequel(d: WorldDraft, r: Rng, k: number, budget: number, kind: SequelKind = 'main', studioWriter = true): number {
  const fr = d.franchises;
  const last = fr.get('last', k) - 1;
  const isAnimation = last >= 0 && d.films.get('animation', last) === 1;
  const studio = fr.get('studio', k);
  const filmStudio = studio >= 0 && !isOpen(d.studios, studio) && fr.get('playerOwned', k) ? -1 : studio;
  const film = newFilm(d, r, filmStudio, isShow(d, k) ? 'tv' : 'sequel', fr.get('genre', k), budget, k, nextInstallment(d, d.field('live'), k), studioWriter, isAnimation);
  if (film < 0) return -1;
  if (kind !== 'main') d.films.set('honours', film, d.films.get('honours', film) | FILM_FLAGS[kind]);
  return film;
}

/** Steps projects in development: momentum decay, difficulty, package strength, greenlight odds (§14.2). */
/**
 * The per-quarter chance a studio fires a director off a project in development: a
 * percentage chance, never a static gate, grounded in many factors the engine already
 * tracks — studio trust and director jail (trust ≤ −15), momentum, script quality,
 * package strength versus difficulty, budget, genre heat, the studio's risk appetite,
 * whether a star is attached, and the director's standing, prestige, craft and heat.
 * Past flops with that studio enter through trust itself: goodwill is the running record
 * of what the director's films did for this studio (each flop costs −7 to −14), and
 * director jail is trust at −15 or below. A healthy project under a trusted, strong
 * director is near 2% a quarter; a cold, weak, over-budget one under a jailed director
 * approaches 35%. When the player is the boss firing, their own firing rate
 * (game/tendencies.ts) also counts: directors resist a boss who fires constantly.
 */
export interface FireFactors {
  readonly trust: number; readonly momentum: number; readonly script: number;
  readonly standing: number; readonly prestige: number; readonly craft: number; readonly heat: number;
  readonly packageStrength: number; readonly difficulty: number; readonly budget: number;
  readonly genreHeat: number; readonly riskAppetite: number; readonly starAttached: boolean;
  readonly inDirectorJail: boolean;
  /** The boss's firing rate, 0–1 (game/tendencies.ts fireRate): a boss who fires constantly
   * meets resistance, so the chance a firing goes through falls. 0 when the studio fires,
   * which is not the player's history. Optional: 0 when unknown. */
  readonly ownerFireRate?: number;
}

export function fireChance(x: FireFactors): number {
  const pkgGap = clamp((x.difficulty * 100 - x.packageStrength) / 100, 0, 1);
  return clamp(
    0.02
    + 0.10 * clamp((0 - x.trust) / 50, 0, 1)
    + (x.inDirectorJail ? 0.08 : 0)
    + 0.10 * clamp((0.65 - x.momentum) / 0.65, 0, 1)
    + 0.08 * clamp((60 - x.script) / 60, 0, 1)
    + 0.10 * pkgGap
    + 0.05 * clamp(Math.log10(Math.max(x.budget, 1) / 10) / 2, 0, 1)
    + 0.03 * clamp((50 - x.genreHeat) / 50, 0, 1)
    + 0.04 * clamp((1.0 - x.riskAppetite) / 0.5, 0, 1)
    + (x.starAttached ? -0.03 : 0)
    + 0.05 * clamp((50 - x.standing) / 50, 0, 1)
    + 0.03 * clamp((50 - x.prestige) / 50, 0, 1)
    + 0.03 * clamp((50 - x.craft) / 50, 0, 1)
    + 0.02 * clamp((30 - x.heat) / 30, 0, 1)
    - fireResistance(x.ownerFireRate ?? 0),
    // Never quite zero: even the most firing-happy boss can still sack someone, it is just
    // much less likely. A percentage chance at every history, never a gate.
    0.01, 0.35,
  );
}

/** A project is in trouble when any of the firing grounds is true. Healthy projects are never fired. */
export function isTroubledProject(x: Pick<FireFactors, 'trust' | 'momentum' | 'script' | 'packageStrength' | 'difficulty' | 'inDirectorJail'>): boolean {
  return x.momentum < 0.65 || x.script < 60 || x.trust < 0 || x.inDirectorJail || x.packageStrength < x.difficulty * 100;
}

/**
 * A studio's risk appetite as it actually runs a project: its derived nature (tendencies.ts,
 * from seed and kind — nothing stored) shifted by the owner's slate strategy, if the owner
 * set one (STUDIOS riskShift, playeractions.ts OWNER_STRATEGY_SHIFTS, −0.4 cautious to +0.4 bold). The one place a strategy setting
 * bites: greenlight difficulty and the firing temper in stepDevelopment, through fireFactorsFor.
 * Genre taste, marketing push and distribution leverage stay derived and are not settable.
 */
export function effectiveRiskAppetite(d: WorldDraft, studio: number): number {
  const tend = studioTendencies(d.field('seed'), d.studios, studio);
  return clamp(tend.riskAppetite + d.studios.get('riskShift', studio), 0.3, 2.0);
}

/**
 * The firing grounds for one film, built the same way for every boss: the quarterly loop in
 * stepDevelopment and the owner firing or replacing a director (OwnerFireDirector,
 * OwnerReplaceDirector) all read these factors, so the chance, the trust hit and the
 * replacement match whichever side pulls the trigger. Trust for a director who is not the
 * player is derived from their prestige (there is no stored NPC-director↔studio trust column);
 * the player's own trust is their stored goodwill with the studio. Past flops enter through
 * that trust, and director jail is trust at −15 or below.
 */
export function fireFactorsFor(d: WorldDraft, film: number, ownerFireRate = 0): FireFactors {
  const f = d.films;
  const p = d.people;
  const studio = f.get('studio', film);
  const tend = studioTendencies(d.field('seed'), d.studios, studio);
  const riskAppetite = effectiveRiskAppetite(d, studio);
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
  const yours = dir >= 0 && dir === player(d).id;
  const trust = yours ? (player(d).goodwill[studio] ?? 0) : clamp((dirPrestige - 40) * 0.5, -50, 50);
  const difficultyPenalty = yours ? evaluateDirectorFriction(trust, riskAppetite, budget, dirPrestige, dirCraft, starBankability).difficultyPenalty : 0;
  return {
    trust, momentum: f.get('momentum', film), script, standing: dirStanding, prestige: dirPrestige, craft: dirCraft,
    heat: dir >= 0 ? p.get('heat', dir) : 0,
    packageStrength: packageStrength(dirStanding, dirCraft, script, starBankability, heat, tend.starReliance),
    difficulty: projectDifficulty(budget, heat, riskAppetite, difficultyPenalty),
    budget, genreHeat: heat, riskAppetite, starAttached: star >= 0, inDirectorJail: trust <= -15,
    ownerFireRate,
  };
}

/**
 * The one way a project in development is killed: the stage goes dead and the death is a fact
 * in the log, with who killed it and why. The quarterly loop kills on momentum (cause
 * 'momentum'); an owner kills by choice (cause 'owner'). release() settles a dead film — the
 * cast and director are freed and any money the player put in themselves comes back — so
 * killing here is the whole decision, not half of one.
 */
export function killProject(d: WorldDraft, film: number, cause: string, by = -1): void {
  const f = d.films;
  if (f.get('stage', film) === STAGE.dead) return;
  const dir = f.get('director', film);
  f.set('stage', film, STAGE.dead);
  d.emit('project_killed', [...(by >= 0 ? [by] : []), ...(dir >= 0 ? [dir] : [])], { film, studio: f.get('studio', film), cause, ...(by >= 0 ? { by } : {}) });
}

/**
 * The one way a director is replaced on a project: the credit moves and the replacement is a
 * fact in the log (`director_fired`, with old and new), so the film's history shows who took
 * over. fireDirector picks the replacement; an owner names them (OwnerReplaceDirector).
 */
export function replaceDirector(d: WorldDraft, film: number, next: number): void {
  const f = d.films;
  const old = f.get('director', film);
  if (next < 0 || next === old) return;
  f.set('director', film, next);
  d.emit('director_fired', [old, next], { film, studio: f.get('studio', film), oldDirector: old, newDirector: next });
}

/**
 * The one way a director is fired off a project in development and replaced: the studio
 * picks the best available working director it can find, the project continues under them,
 * and the fired director loses the directing credit and the development slate entry (the
 * slate reads the film's director, so it drops off on its own). The replacement is a fact
 * in the log, so the film's history shows who took over.
 */
export function fireDirector(d: WorldDraft, film: number, r: Rng): number {
  const f = d.films;
  const p = d.people;
  const old = f.get('director', film);
  const pid = player(d).id;
  let best = -1;
  let bestCraft = -1;
  for (let k = 0; k < 300; k++) {
    const c = r.int(0, p.size - 1);
    // Never the player: directing is booked only through their own answer (AcceptDirecting, onBooked).
    if (c === old || c === pid || !(p.get('role', c) & ROLE.director) || !living(p, c)) continue;
    if (p.get('craft', c) > bestCraft) { bestCraft = p.get('craft', c); best = c; }
  }
  if (best < 0) return -1;
  replaceDirector(d, film, best);
  return best;
}

export function stepDevelopment(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const f = d.films;
  const p = d.people;
  const pid = player(d).id;
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.development) continue;
    const r = stream(seed, Purpose.development, film, q);
    const studio = f.get('studio', film);
    const tend = studioTendencies(seed, d.studios, studio);
    const dir = f.get('director', film);
    const currentMom = f.get('momentum', film);
    const newMom = currentMom * MOMENTUM_DECAY * (1 + r.gauss(0, 0.01));
    setMomentum(d, film, newMom);
    // Development buys script: each quarter the draft closes 40% of the remaining gap to what its writer could
    // write. A draft already above its ceiling does not fall back toward it.
    const ceiling = writerCeiling(d, film);
    const scriptNow = f.get('script', film);
    if (scriptNow < ceiling) setScript(d, film, scriptNow + 0.4 * (ceiling - scriptNow));
    // A studio boss gives a script note on a troubled project whose script is weak: the
    // director orders a rewrite through orderRewrite — the same company-level default the
    // player uses as owner — grounded in the director, with the draft a gamble and the fee
    // on the budget. The chance follows the studio's note frequency, rising as the script
    // falls short of 60, and a draft is ordered at most once a year. Player-directed films
    // are exempt: the studio already gives those notes through the beats the player answers,
    // and the player hires their own writers.
    if (dir >= 0 && dir !== pid) {
      const scriptNow = f.get('script', film);
      const last = f.get('draftQ', film);
      if (scriptNow < 60 && (last <= 0 || q + 1 - last >= 4)) {
        const noteChance = clamp(tend.noteFrequency * (1 + (60 - scriptNow) / 60), 0, 0.8);
        if (r.chance(noteChance)) {
          const cur = f.get('writer', film);
          const writer = cur >= 0 && living(d.people, cur) ? cur
            : willingWriters(d, dir, film).sort((a, b) => d.people.get('craft', b) - d.people.get('craft', a))[0] ?? -1;
          if (writer >= 0) orderRewrite(d, r, film, writer, dir);
        }
      }
    }
    // The package and its difficulty are read after the note, off the shared fireFactorsFor:
    // the same reading an owner firing uses, with the new script and any writer's fee in the budget.
    const factors = fireFactorsFor(d, film);
    // A studio can fire the director off a troubled project in development and replace
    // them: the chance is grounded in trust, momentum, script and standing, and the
    // project continues under the replacement without the fired director. When no
    // replacement is found the director stays and the project steps on as usual.
    if (dir >= 0 && isTroubledProject(factors) && r.chance(fireChance(factors)) && fireDirector(d, film, r) >= 0) continue;
    const momNow = f.get('momentum', film);
    if (momNow < MOMENTUM_DEATH_FLOOR) {
      killProject(d, film, 'momentum');
    } else {
      // Animated projects greenlight slower (animation.ts: longer development): the chance
      // is scaled, not gated — an animated film still greenlights, it just waits longer.
      // When the player directs it, the drag lifts with how much animation they work in
      // (game/tendencies.ts): an animation player greenlights animated films almost as fast
      // as live action, a newcomer waits the full drag.
      const animMult = f.get('animation', film) === 1
        ? (pid >= 0 && dir === pid ? animationGreenlightMult(animationShare(player(d).tendencies)) : ANIMATION_DEVELOPMENT_GREENLIGHT_MULT)
        : 1;
      const pGreen = greenlightProbability(factors.packageStrength, factors.difficulty, momNow) * animMult;
      // A non-player studio film also greenlights when its draft is ready: within the budget-scaled gap of its
      // writer ceiling. The player's own films use the roll only. During warmup the player id is -1 and
      // directorless films also read -1, so "not the player's film" must test pid >= 0, not dir !== pid.
      const playerDirecting = pid >= 0 && dir === pid;
      const ready = !playerDirecting && f.get('script', film) >= writerCeiling(d, film) - developmentReadyGap(f.get('budget', film));
      if (ready || r.chance(pGreen)) {
        let start = q + 1 + r.int(0, 1);
        // A film waits for its director's calendar: it shoots in their first free quarters (§14.9). The same
        // rule for you and for a director who took over in development (fireDirector, an owner's swap), who is
        // booked for it here; your own booking, with its job list, is onBooked's below. An NPC director is
        // booked through post and release, not just the shoot; your own span stays the shoot, governed by
        // your Booking records.
        if (dir >= 0) {
          const span = dir === pid ? f.get('quarters', film) : f.get('quarters', film) + postQuarters(f.get('animation', film) === 1);
          start = firstFreeStart(q, p.get('booked', dir), dir === pid ? player(d).bookings : [], start, span);
          if (start < 0) continue;
          if (dir !== pid) bookQuarters(d, dir, bookingMask(q, start, span));
        }
        f.set('stage', film, STAGE.casting);
        f.set('start', film, start);
        f.set('release', film, start + f.get('quarters', film) + postQuarters(f.get('animation', film) === 1));
        // The player's green light only: during warmup pid is -1 and directorless films also read -1,
        // so this must test pid >= 0, not dir === pid — otherwise every directorless slate film logs a
        // 'pitched' event and books a player directing job that does not exist.
        if (pid >= 0 && dir === pid) {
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
export function slateBudget([lo, hi]: readonly [number, number], weights: readonly number[], heat: readonly number[], genre: number, u: number, centreMeanLog: number | null = null): number {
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
  // A player-owned studio's slate centres on the budgets its owner usually picks
  // (game/tendencies.ts): the drawn place is pulled toward the owner's usual budget.
  place = slateBudgetCentre(place, centreMeanLog, lo, hi);
  return lo * (hi / lo) ** place;
}

/** The most one year moves a studio's film sizes, as a log: about 5%. A design choice. */
export const SIZE_STEP = 0.05;
/**
 * How much of how far it had moved a studio keeps each year, so old results fade and a steady gap settles at a size
 * instead of sliding forever: at most e^(±SIZE_STEP / (1 − SIZE_KEEP)), about a fifth to five times, for a studio whose
 * every film beats or trails its kind every year. A design choice.
 */
export const SIZE_KEEP = 0.97;

/** One film a studio paid for and released this year. */
export interface StudioRelease { readonly studio: number; readonly kind: number; readonly roi: number }

/**
 * Once a year each studio's film sizes follow its results (part-08 §8.2). Every release is read against the typical
 * (median) return of its own kind of film that year, so a studio is judged on how well it did, not on what it makes:
 * sequels return more than originals whoever pays for them. A studio whose films mostly beat their kind makes bigger
 * ones, one whose films mostly trail makes smaller ones. With no release it only drifts as its older results fade.
 */
export function moveStudioSizes(d: WorldDraft, releases: readonly StudioRelease[]): void {
  const kinds = new Map<number, number[]>();
  for (const x of releases) (kinds.get(x.kind) ?? kinds.set(x.kind, []).get(x.kind)!).push(x.roi);
  const typical = new Map<number, number>();
  for (const [kind, rois] of kinds) {
    rois.sort((a, b) => a - b);
    typical.set(kind, (rois[(rois.length - 1) >> 1]! + rois[rois.length >> 1]!) / 2);
  }
  const tally = new Map<number, { score: number; films: number }>();
  for (const x of releases) {
    const t = tally.get(x.studio) ?? { score: 0, films: 0 };
    tally.set(x.studio, { score: t.score + Math.sign(x.roi - typical.get(x.kind)!), films: t.films + 1 });
  }
  for (let st = 0; st < d.studios.size; st++) {
    const t = tally.get(st);
    d.studios.set('sizeShift', st, SIZE_KEEP * d.studios.get('sizeShift', st) + (t ? SIZE_STEP * (t.score / t.films) : 0));
  }
}

/** The kind of a new original film from a studio, drawn from what it makes. Real sequels come from franchises, not from here. */
const NO_SCORES = [0, 0, 0, 0] as const;

/**
 * A studio's mix of kinds of film leaned by its goals (§15.5a): each kind by what such films usually do for the goals
 * it cares about more than most (studio/goals.ts goalLean on Norms.goals.kinds). The sequel share stays: a studio's
 * sequels are its series' calls (planSequel).
 */
function goalMix(d: WorldDraft, seed: number, st: number, mix: Readonly<Partial<Record<FilmKind, number>>>): Partial<Record<FilmKind, number>> {
  const kinds = d.field('norms')?.goals?.kinds;
  if (!kinds) return mix;
  return Object.fromEntries(Object.entries(mix).map(([k, w]) => [k, k === 'sequel' ? w : w * Math.exp(leanFrom(d, seed, st, kinds[k] ?? NO_SCORES))]));
}

export function originalKind(r: Rng, mix: Readonly<Partial<Record<FilmKind, number>>>): FilmKind {
  const kind = pickWeighted(r, Object.entries(mix) as [string, number][]) as FilmKind;
  return kind === 'sequel' ? 'studio' : kind;
}

/** How well a studio's taste lines up with this market: its taste-weighted mean heat over
 * the market's mean heat. 1 is the market average, above 1 it likes what is hot, below 1
 * what it likes is cold. Pure, so the greenlight decision can take it as a number. */
export function heatAlignment(taste: readonly number[], heat: readonly number[]): number {
  const mean = heat.reduce((a, b) => a + b, 0) / Math.max(1, heat.length);
  if (!(mean > 0)) return 1;
  const tasteSum = taste.reduce((a, b) => a + b, 0);
  if (!(tasteSum > 0)) return 1;
  return taste.reduce((a, t, g) => a + t * (heat[g] ?? mean), 0) / tasteSum / mean;
}

/**
 * What a studio decides to greenlight this quarter, as an expected count (the slate then
 * rounds it with the usual floor-plus-chance). The studio's own risk appetite comes first:
 * the count is its kind's quarterly rate scaled by effectiveRiskAppetite (its derived
 * nature, shifted by the owner's slate strategy through riskShift), and every other factor
 * is a bounded smooth tilt on that — never a gate, never a force. Each tilt is justified
 * by state the engine already tracks:
 * - cash, on (cash + backing)/startCash: in the red 0.7 + 0.4·tanh, fading toward 0.3; above
 *   zero 0.7 + 0.3·log2(1 + funds), so a flat-broke studio still greenlights at 70% of its
 *   appetite (borrowing and the yearly shortfall test are what actually stop it), one with its
 *   kind's starting cash at 1.0, and a war chest keeps lifting the slate ever more slowly
 *   (2026-12-11: the old tanh topped out at 1.1, so cash past twice the start did nothing and
 *   piled up — groups $1.8B to $43B a studio over 67 years). Backing is the parent's cash shared
 *   over its film-making companies: a group's money reaches films through its studios.
 * - recent performance, 1 + 0.15·record, 0.85 to 1.15: how the studio is doing at what it is in
 *   the business for (game/studio_goals.ts goalVerdict, design/open-calendar-redesign.md §15.5a),
 *   its money read against breakeven 1.0: a studio getting what it wants leans in, one that is
 *   not leans out, so a house that cares for reviews keeps going on acclaimed films that lose
 *   money while its cash and credit last. No record yet reads as neutral. usualResult is left
 *   out: it is the same money record in absolute dollars, so it would double-count it.
 * - library, 0.9 + 0.25·(value/(startCash + value)), 0.9 to 1.15: a catalogue worth its own
 *   scale is steady income and borrowing collateral, so a gambler with a strong library
 *   bets the company; a studio with nothing behind it holds back a little.
 * - debt, 1 − 0.25·(debt / whole limit), 0.75 to 1.0: how much of its total credit (what it
 *   can still borrow plus what it already owes) is already used. A studio with no limit at
 *   all reads as fully used. The credit limit itself is untouched — this only reads it.
 * - financing cost, 1 / (1 + 10·max(0, borrowingRate − baseRate)), 0.38 to 1.0: the
 *   hurdle-rate tilt (borrowing-cycle fix, 2026-12-10) — a slate funded with borrowed
 *   money has to earn its cost of capital, so a studio facing expensive debt greenlights
 *   less. At the base rate the factor is 1 (a clean borrower barely moves — its
 *   borrowRate sits at or under the base); at the 0.20 distressed ceiling against a
 *   0.065 base it is ~0.43, so a chronic defaulter cuts its slate by more than half;
 *   it never reaches zero by this factor alone. The rate is borrowRate on the studio's
 *   own profile (debt.ts), so its history prices it — no second rate formula here.
 * - heat alignment, clamp(0.7 + 0.3·alignment, 0.85, 1.15): a studio whose taste matches a
 *   hot market leans in, one whose taste is cold sits some of it out.
 * - standing, 0.9 + 0.2·(standing/100), 0.9 to 1.1: prestige shifted onto 0–100, so a
 *   respected studio greenlights a little more freely than a disgraced one.
 * The product is clamped to 0.02–2.0 times the kind rate: the floor keeps the count
 * asymptotic (a broke, cautious, failing studio approaches zero films but is never
 * forbidden one — only cash, borrowing and the yearly insolvency test can stop it), and
 * the ceiling is development capacity, not a verdict. Deliberately left out: the owner's
 * rescue lean (it is about paying an insolvency gap, not about making films — a rescuer
 * does not greenlight more, it pays more when a slate goes wrong) and franchise value
 * (sequels run on their own annual path, not the quarterly slate, so counting it here
 * would double-count it).
 */
export interface GreenlightInputs {
  readonly filmsPerYear: number;
  readonly startCash: number;
  /** Effective risk appetite, 0.3–2.0 (market.ts effectiveRiskAppetite). */
  readonly riskAppetite: number;
  /** Cash $M, after the slate's borrow attempt. */
  readonly cash: number;
  /** The owner's cash this studio can call on, $M: its share of the parent's cash, as far as its films earn
   * (studio/companies.ts parentBacking). 0 for an independent studio. */
  readonly backing: number;
  /** How the studio is doing at what it is in the business for, −1 to 1 (game/studio_goals.ts goalVerdict, its money
   * against breakeven); 0 = no record yet. */
  readonly record: number;
  /** Present value of the library $M (company_sale.ts studioLibraryValue). */
  readonly libraryValue: number;
  /** Outstanding borrowed principal $M. */
  readonly debt: number;
  /** What it can still borrow $M (debt.ts creditLimit, net of debt). */
  readonly creditLimitRemaining: number;
  /** The rate this studio would pay on new borrowing (debt.ts borrowRate on its own profile), as a fraction. */
  readonly borrowingRate: number;
  /** This world's base borrowing rate (worldBooks interest), 0.04–0.09. */
  readonly baseRate: number;
  /** Taste-weighted heat over mean heat, 1 = the market average. */
  readonly heatAlignment: number;
  /** Studio prestige (world.ts), about its last twenty films. */
  readonly prestige: number;
}

export function greenlightExpected(x: GreenlightInputs): number {
  if (!(x.filmsPerYear > 0)) return 0;
  const scale = x.startCash > 0 ? x.startCash : 1;
  // Spare cash goes to work (companies-plan §4.3): it keeps lifting the slate along a slowing curve, and the crowded
  // market (seasons.ts crowdFactor) is what makes too many films cost the studio that made them.
  const funds = (x.cash + Math.max(0, x.backing)) / scale;
  const cashFactor = funds < 0 ? 0.7 + 0.4 * Math.tanh(funds) : 0.7 + 0.3 * Math.log2(1 + funds);
  const perfFactor = 1 + 0.15 * x.record;
  const libRatio = Math.max(0, x.libraryValue) / scale;
  const libraryFactor = 0.9 + 0.25 * (libRatio / (1 + libRatio));
  const totalLimit = Math.max(0, x.creditLimitRemaining) + Math.max(0, x.debt);
  const utilisation = totalLimit > 0 ? Math.min(1, Math.max(0, x.debt) / totalLimit) : 1;
  const debtFactor = 1 - 0.25 * utilisation;
  const rateFactor = 1 / (1 + 10 * Math.max(0, x.borrowingRate - x.baseRate));
  const heatFactor = clamp(0.7 + 0.3 * x.heatAlignment, 0.85, 1.15);
  const prestigeFactor = 0.9 + 0.2 * (clamp(50 + x.prestige, 0, 100) / 100);
  const mult = clamp(x.riskAppetite * cashFactor * perfFactor * libraryFactor * debtFactor * rateFactor * heatFactor * prestigeFactor, 0.02, 2.0);
  return (x.filmsPerYear / 4) * mult;
}

/** Studios greenlight this quarter's films (§5.1). Sequels are greenlit once a year, in winter. */
export function slate(d: WorldDraft, seed: number): void {
  stepDevelopment(d, seed);
  const q = d.field('q');
  const s = d.studios;
  const heat = d.field('genreHeat');
  // Slate coordination, per quarter: how many films each parent's studios have already
  // put on each genre this quarter. Pass-local only — nothing is stored. A sibling
  // studio's genre is nudged down, never banned, when the parent's slate already
  // covers it (see the genre pick below).
  const pickedByParent = new Map<number, number[]>();
  // Each parent's cash over the film-making companies it owns, as far as each one's films earn (GreenlightInputs.backing).
  const owned = new Map<number, number>();
  for (let st = 0; st < s.size; st++) {
    const parent = ownerOf(s, st);
    if (parent >= 0 && isOpen(s, st) && (STUDIO_KINDS[s.get('kind', st)]?.filmsPerYear ?? 0) > 0) owned.set(parent, (owned.get(parent) ?? 0) + 1);
  }
  const backingOf = (st: number): number => {
    const parent = ownerOf(s, st);
    return parent >= 0 && isOpen(s, parent) ? parentBacking(Math.max(0, s.get('cash', parent)) / (owned.get(parent) ?? 1), goalVerdict(d, seed, st, 1 + worldBooks(seed).interest, parent)) : 0;
  };
  for (let st = 0; st < s.size; st++) {
    const kind = STUDIO_KINDS[s.get('kind', st)];
    if (!kind || !isOpen(s, st)) continue;
    const taste = studioTaste(seed, s, st, yearOf(q));
    // A studio the player owns slates what its owner likes (game/tendencies.ts): its genre
    // weights tilt toward the player's affinities, its animation share follows how much
    // animation the player works in, and its budgets centre on the budgets the player
    // picks. Any other studio slates its own derived taste at the flat animation rate —
    // its slate is not the player's taste.
    const pid = player(d).id;
    const owned = isPlayerOwned(s, st);
    const tend = owned && pid >= 0 ? player(d).tendencies : null;
    const weights = heat.map((h, g) => Math.pow(h, 1.5) * (taste[g] ?? 1.0)
      * (tend ? slateGenreTilt(d.people.get(`g${g}` as Col, pid)) : 1));
    // A studio's goals lean what it picks (§15.5a): each genre by what its films usually do for the goals the studio
    // cares about more than most.
    const genreScores = d.field('norms')?.goals?.genres;
    const studioWeights: [string, number][] = weights.map((w, g) => [String(g), w * Math.exp(leanFrom(d, seed, st, genreScores?.[g] ?? NO_SCORES))]);
    const r = stream(seed, Purpose.slate, st, q);
    // A studio short of cash borrows to make its slate (game/debt.ts): an explicit borrow
    // decision, up to its own history-based credit limit and never past what its library
    // is worth. It borrows to cover the shortfall, so its slate — and its health — is
    // judged on the cash it has, not the cash it wishes it had. The loan comes with a
    // negotiated pay-by year, like any other loan.
    //
    // Internal financing first: a studio under ANY open parent is covered out of the
    // parent's own cash before it borrows outside, up to what the parent holds — a real
    // cash constraint, not a guarantee. A media group is the common case, but a regular
    // studio parent covers its subsidiaries the same way (owner-closure build,
    // 2026-12-10): the debt moves up to the parent instead of disappearing, and a
    // regular studio parent has its own slate to fund, unlike a group. Only the remainder
    // is borrowed, and the need is recomputed after the transfer, so the parent never
    // pays twice for the same gap. An independent studio has no parent to ask.
    // The library value and credit limit are read once per studio per quarter and shared
    // by the borrow above and the greenlight decision below: both judge the same books.
    let prof: { worth: number; lim: number; sProf: ReturnType<typeof studioProfile> } | null = null;
    const profile = () => {
      if (!prof) {
        const sProf = studioProfile(d, st, seed);
        prof = { worth: studioLibraryValue(d, st, seed), lim: creditLimit(sProf), sProf };
      }
      return prof;
    };
    if (s.get('cash', st) < 0) {
      const parent = ownerOf(s, st);
      if (parent >= 0 && isOpen(s, parent)) {
        const covered = Math.min(-s.get('cash', st), Math.max(0, s.get('cash', parent)));
        if (covered > 0.01) {
          addCash(d, 'studio', parent, -covered);
          addCash(d, 'studio', st, covered);
          const actors = [...new Set([...studioActors(s, st, player(d).id), ...studioActors(s, parent, player(d).id)])];
          if (s.get('kind', parent) === 5) {
            d.emit('group_covered', actors,
              { studio: st, group: parent, year: yearOf(q), amount: Math.round(covered * 1000) / 1000 });
          } else {
            d.emit('parent_covered', actors,
              { studio: st, parent, year: yearOf(q), amount: Math.round(covered * 1000) / 1000 });
          }
        }
      }
      const { worth, lim, sProf } = profile();
      const need = Math.min(-s.get('cash', st), lim, Math.max(0, worth - s.get('debt', st)));
      if (need > 0.01) {
        const loan = negotiateLoan(sProf, need, worldBooks(seed).interest, yearOf(q));
        borrow(d, 'studio', st, need, { year: yearOf(q), years: loan.years, rate: loan.rate });
        d.emit('studio_borrowed', studioActors(s, st, player(d).id), { studio: st, year: yearOf(q), amount: Math.round(need * 1000) / 1000, debt: Math.round(s.get('debt', st) * 1000) / 1000, due: loan.due });
      }
    }
    // The greenlight decision (greenlightExpected, above): the studio's own risk appetite
    // first, tilted by its cash, record, library, debt, financing cost, heat alignment
    // and standing. A media group makes no films, so it reads no books for this — its
    // expected count is 0. Same path for NPC and player-owned studios: no player check
    // anywhere in the decision. The financing cost is the rate this studio would pay to
    // borrow its current debt again (borrowRate on the shared profile): a defaulter's
    // history prices its next slate, not just its last loan.
    const expected = kind.filmsPerYear > 0 ? greenlightExpected({
      filmsPerYear: kind.filmsPerYear,
      startCash: kind.startCash,
      riskAppetite: effectiveRiskAppetite(d, st),
      cash: s.get('cash', st),
      backing: backingOf(st),
      record: goalVerdict(d, seed, st, 1),
      libraryValue: profile().worth,
      debt: s.get('debt', st),
      creditLimitRemaining: profile().lim,
      borrowingRate: borrowRate(profile().sProf, Math.max(0, s.get('debt', st)), worldBooks(seed).interest),
      baseRate: worldBooks(seed).interest,
      heatAlignment: heatAlignment(taste, heat),
      prestige: s.get('prestige', st),
    }) : 0;
    const n = Math.floor(expected) + (r.chance(expected - Math.floor(expected)) ? 1 : 0);
    for (let k = 0; k < n; k++) {
      // The slate's sequel share is the room the studio keeps for its own series, greenlit once a year below: an
      // original drawn into it would put every sequel on top of a full slate, and the industry would only grow.
      if (pickWeighted(r, Object.entries(kind.mix) as [string, number][]) === 'sequel') continue;
      const fk = originalKind(r, goalMix(d, seed, st, kind.mix));
      // Slate coordination: a genre a sibling under the same parent already picked
      // this quarter is nudged down, 0.8 per sibling already on it — a smooth
      // multiplicative nudge, never zero, never a ban — so a group's studios spread
      // across genres instead of all chasing the same heat. Same path for NPC and
      // player groups; an independent studio has no parent and slates as before.
      const parent = ownerOf(s, st);
      const picked = parent >= 0 ? pickedByParent.get(parent) : undefined;
      const pickFrom: [string, number][] = picked
        ? studioWeights.map(([g, w]) => [g, w * Math.pow(0.8, picked[Number(g)] ?? 0)] as [string, number])
        : studioWeights;
      const genre = Number(pickWeighted(r, pickFrom));
      if (parent >= 0) {
        const counts = pickedByParent.get(parent) ?? new Array<number>(GENRES.length).fill(0);
        counts[genre] = (counts[genre] ?? 0) + 1;
        pickedByParent.set(parent, counts);
      }
      // About 10% of fresh slate listings are animation, rolled separately from genre
      // (animation.ts ANIMATION_CHANCE) — at whatever budget the slate drew. No budget gate:
      // a cheap animated short and a $200M animated feature are both possible. At a studio
      // the player owns, the share follows how much animation the player works in
      // (game/tendencies.ts animationChanceFor) instead of the flat roll.
      const isAnimation = r.chance(animationChanceFor(tend ? animationShare(tend) : 0, owned));
      const film = newFilm(d, r, st, fk, genre, slateBudget(studioSizes(kind, s.get('sizeShift', st)).budget, weights, heat, genre, r.float(), tend ? meanBudgetLog(tend) : null), -1, 0, true, isAnimation);
      if (fk !== 'tv') {
        // A fresh original is developed before it is cast: it enters development at about 65% of what its writer
        // could write, and the script climbs toward that ceiling while it waits (stepDevelopment). Sequels and
        // TV go straight to casting, as before.
        const writer = d.films.get('writer', film);
        setScript(d, film, clamp(0.65 * writerCeiling(d, film) + (writer >= 0 ? 7 : 14) * r.gauss(0, 1), 5, 98));
        d.films.set('stage', film, STAGE.development);
        // And a fresh original can be an adaptation: 12%, rolled on its own stream so the slate draws do not
        // move, with its source's popularity drawn on the same stream.
        const ar = stream(seed, Purpose.adaptation, film, q);
        if (ar.chance(ADAPTATION_CHANCE)) {
          d.films.set('source', film, sourceCode(ar.pick(SOURCE_NAMES)));
          d.films.set('sourcePop', film, SOURCE_POPS.indexOf(drawSourcePop(ar)));
        }
      }
    }
  }
  if (quarterOf(q) === 0) {
    const fr = d.franchises;
    const year = yearOf(q);
    for (let k = 0; k < fr.size; k++) {
      if (!fr.get('alive', k)) continue;
      if (fr.get('playerOwned', k)) continue; // the studio does not make sequels to IP it does not own
      // A series whose studio has closed makes no more sequels: it was sold or ended at the closure.
      if (!isOpen(d.studios, fr.get('studio', k))) continue;
      // A show is judged once its season is out: not while the next one is still being made (§5.18).
      if (isShow(d, k) && nextInstallment(d, d.field('live'), k) > fr.get('installments', k) + 1) continue;
      const r = stream(seed, Purpose.franchise, k, year);
      const plan = planSequel(d, k, year, r);
      if (!r.chance(plan.chance)) {
        // A series the studio passes on, whose face has died or retired, is over: only a new film could recast it
        // (part-09 §9.5). Every face leaves in time, so no series lies dormant for ever. A show the studio does not
        // renew is cancelled: its sets are struck and its cast's options lapse, so it does not wait for a later year (§5.18).
        const face = fr.get('lead', k);
        if (isShow(d, k) || face < 0 || (d.people.get('flags', face) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) {
          fr.set('alive', k, 0);
          const last = fr.get('last', k) - 1;
          if (isShow(d, k) && face >= 0 && last >= 0 && (d.near(face) || face === player(d).id)) d.emit('series_ended', [face], { franchise: k, film: last, cancelled: true }, fr.get('ev', k) >= 0 ? [fr.get('ev', k)] : []);
          continue;
        }
        // The series' lead hears why, once, when a sequel would normally be on the way.
        const me = player(d).id;
        const last = fr.get('last', k) - 1;
        if (fr.get('lead', k) === me && last >= 0 && year - fr.get('lastYear', k) === 2 && plan.chance < 0.2) {
          d.emit('series_resting', [me], { franchise: k, film: last, reason: plan.edge < 1 ? 'audience' : 'money' }, fr.get('ev', k) >= 0 ? [fr.get('ev', k)] : []);
        }
        continue;
      }
      const film = newSequel(d, r, k, plan.budget, plan.team ? 'teamup' : stream(seed, Purpose.spinoff, k, year).chance(spinoffOdds(d, k)) ? 'spinoff' : 'main');
      if (film >= 0) setLastYear(d, k, year);
    }
    // What each series is worth to its holder now, after this year's sequel calls, before anyone bids (§9.12).
    for (let k = 0; k < fr.size; k++) if (fr.get('alive', k)) priceSeries(d, k);
    // Rival studios bid for studio-owned franchises, once a year each: the best bid goes through the one sale path.
    for (let k = 0; k < fr.size; k++) {
      // A universe sells as one, through its head (§9.6).
      if (fr.get('parent', k) || fr.get('playerOwned', k) || !universeAlive(d, k)) continue;
      const won = bestBid(d, k);
      if (won) transferFranchise(d, k, won.buyer, stream(seed, Purpose.franchise, k + 100000, year), { playerId: -1, cause: -1 }, won.price);
    }
  }
}

/** The chance this year's sequel is a spin-off: only a character who landed in the last film can carry one. */
function spinoffOdds(d: WorldDraft, k: number): number {
  const row = standoutRow(d, k);
  return row < 0 ? 0 : spinoffChance(d.cast.get('notices', row), d.films.get('audience', d.cast.get('film', row)));
}

/**
 * What the owner would do with a series this year (part-09 §9.5, "The studio's decision"): the budget it
 * would spend and the chance it goes ahead. The budget follows the audience the series has: more for one
 * that is pulling, less for one that is not, and a cheaper film when the full one would not pay.
 */
function planSequel(d: WorldDraft, k: number, year: number, r: Rng): { budget: number; chance: number; edge: number; team: boolean } {
  const fr = d.franchises;
  const reads = seriesReads(d);
  const studio = fr.get('studio', k);
  // The margin trend alone sizes the next film (§9.5). The forecast below only decides whether it is made.
  const budget = Math.max(0.5, sequelBudget(d, k) * Math.exp(r.gauss(0, 0.15)));
  // The head of a universe weighs bringing the others in against going alone (§9.6).
  const { team, forecast: f } = pickTeam(reads, k, studio, budget);
  const prot = studioProtectiveness(fr.get('installments', k), fr.get('audience', k));
  // A studio short of cash finds a big film harder to say yes to.
  const afford = affords(d.studios.get('cash', studio), budget + f.visitors);
  // It reads the return by its goals (§15.5a): a studio in the business of series keeps one going on less.
  const roi = goalValue(f.roi, seriesLean(d, d.field('seed'), k, studio));
  const chance = isShow(d, k) ? renewalChance(f.edge, roi, prot) : sequelChance(f.edge, roi, year - fr.get('lastYear', k), prot);
  return { budget, chance: chance * afford, edge: f.edge, team: team.length > 0 };
}

// ---- what a person is as a director (§14.6) ------------------------------------------------------

type DirectorRow = { get(c: 'craft' | 'gift' | 'w5' | 'dirCredits', i: number): number };

export function skillOf(p: DirectorRow, i: number, norms: Norms | null): number {
  return directorSkill(p.get('craft', i), p.get('gift', i), p.get('w5', i), norms?.voice, p.get('dirCredits', i));
}

export function commandOf(p: DirectorRow, i: number): number {
  return directorCommand(p.get('craft', i), p.get('dirCredits', i));
}

// ---- what a role is to the person deciding ----------------------------------------------------

function facts(d: WorldDraft, person: number, film: number, billing: number, theFee: number, noise: number): RoleFacts {
  const f = d.films;
  const p = d.people;
  const dir = f.get('director', film);
  return {
    scriptRead: f.get('script', film) + noise * Math.max(4, 20 - 0.15 * p.get('craft', person)),
    directorSkill: dir >= 0 ? skillOf(p, dir, d.field('norms')) : 45,
    directorPrestige: dir >= 0 ? p.get('prestige', dir) : 30,
    fee: theFee, quote: quote(standing(p, person), 50), budget: f.get('budget', film),
    franchise: f.get('franchise', film) >= 0, series: KINDS[f.get('kind', film)] === 'tv', billing, ...houseOf(d.studios, f.get('studio', film)),
  };
}

/** What a person knows of the studio behind a part: its Prestige and Notoriety (interactions-plan §3a). */
function houseOf(s: { get(c: 'prestige' | 'notoriety', i: number): number }, studio: number): { studioPrestige: number; studioNotoriety: number } {
  return studio >= 0 ? { studioPrestige: s.get('prestige', studio), studioNotoriety: s.get('notoriety', studio) } : { studioPrestige: 0, studioNotoriety: 0 };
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
  /** It came without an application. */
  readonly unasked: boolean;
  /** The series' first title, when this film is a spin-off. */
  readonly spinoffOf: string | null;
  /** The series at the head of the universe, when this film brings its series together. */
  readonly teamupOf: string | null;
  readonly budget: number;
  readonly clash: string | null;
  readonly breaksType: boolean;
}

export function offerFacts(w: World, castRow: number): OfferFacts {
  const film = w.cast.get('film', castRow);
  const kind = KINDS[w.films.get('kind', film)] as FilmKind;
  const pid = w.player.id;
  const start = w.films.get('start', film);
  const n = partQuarters(w.films, film);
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
  const gv = Array.from(GENRES, (_, k) => w.people.get(`g${k}` as Col, pid));
  const tv = Array.from({ length: 6 }, (_, k) => w.people.get(`t${k}` as Col, pid));
  return {
    castRow, film, title: titleOf(w, film), billing: BILLING[w.cast.get('billing', castRow)] ?? 'bit', kind,
    genre: GENRE_WORDS[GENRES[w.films.get('genre', film)] ?? 'drama'], type: TYPE_WORDS[TYPES[w.cast.get('type', castRow)] ?? 'everyman'],
    fee: askedFee(w, castRow), start, quarters: n, scriptRead: read, scriptWords,
    director: dir >= 0 ? personName(w.seed, dir) : 'a director not yet attached', directorPrestige: dir >= 0 ? w.people.get('prestige', dir) : 0,
    returning: (w.cast.get('flags', castRow) & CAST_FLAGS.returning) !== 0,
    unasked: (w.cast.get('flags', castRow) & CAST_FLAGS.direct) !== 0,
    spinoffOf: w.films.get('honours', film) & FILM_FLAGS.spinoff ? titleOf(w, w.franchises.get('first', w.films.get('franchise', film))) : null,
    teamupOf: w.films.get('honours', film) & FILM_FLAGS.teamup ? titleOf(w, w.franchises.get('first', w.films.get('franchise', film))) : null,
    studio: studioName(w.seed, w.films.get('studio', film)), franchise: w.films.get('franchise', film) >= 0, budget: w.films.get('budget', film),
    clash: clashWith ? `Clashes with ${titleOf(w, clashWith.film)}` : why?.replace(/\.$/, '') ?? null,
    breaksType: againstType(gv, tv, w.films.get('genre', film), w.cast.get('type', castRow)),
  };
}

/**
 * How often an NPC star even tries to trade fee for backend points, by negotiation leverage.
 * Nobody below 0.8 tries at all; the chance rises linearly to 0.6 at leverage 2.0 and caps there,
 * so even the biggest stars take points on barely half their roles. Same machinery as the player
 * deal beats (leverage/deals.ts); the gate is the only NPC-specific part.
 */
export function npcPointsAttemptChance(lev: number): number {
  return clamp((lev - 0.8) / 1.2, 0, 1) * 0.6;
}

/**
 * An NPC taking a role may trade fee for backend points, exactly as the player can through the
 * deal beats — but only stars try, and only sometimes. Leverage is computed the same way
 * (beats.ts DemandGrossPoints): standing, agent reach, the studio's risk appetite, urgency 1.0,
 * gauss noise. At leverage >= 1.4 the star demands first-dollar gross points; below that they
 * trade for net points. A rejected gross demand leaves the standard fee and no points. Merch
 * points are never offered: no deals strategy grants them. The roll draws from its own
 * Purpose.negotiate stream per (film, castRow), so it never moves any other draw.
 */
export function npcBackendPoints(d: WorldDraft, castRow: number, person: number): void {
  const c = d.cast;
  const film = c.get('film', castRow);
  const f = d.films;
  const studio = f.get('studio', film);
  if (studio < 0) return;
  const p = d.people;
  const agent = p.get('agent', person);
  const reach = agent >= 0 ? p.get('heat', agent) : 0;
  const tend = studioTendencies(d.field('seed'), d.studios, studio);
  const r = stream(d.field('seed'), Purpose.negotiate, film, castRow);
  const lev = calculateNegotiationLeverage(standingScore(standing(p, person)), reach, tend.riskAppetite, 1.0, r.gauss(0, 0.08));
  if (!r.chance(npcPointsAttemptChance(lev))) return;
  const result = evaluateCounterOffer(lev >= 1.4 ? 'demand_gross_points' : 'trade_net_points', c.get('fee', castRow), lev, f.get('budget', film), false, r);
  c.set('fee', castRow, result.revisedTerms.fee);
  c.set('points', castRow, result.revisedTerms.points);
  if (result.revisedTerms.pointsKind === 'first_dollar_gross') {
    c.set('flags', castRow, c.get('flags', castRow) | CAST_FLAGS.grossPoints);
  }
}

export class TakeRole extends WorldAction {
  readonly key = 'take_role';
  readonly id: string;
  /** `agreed`: the salary was already named, so a series lead's ask does not move it. */
  constructor(readonly castRow: number, readonly person: number, readonly agreed = false) {
    super();
    this.id = `take:${castRow}`;
  }

  override cost(w: World) {
    return { quarters: partQuarters(w.films, w.cast.get('film', this.castRow)), money: -askedFee(w, this.castRow) };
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
      detail: `${o.returning ? (o.spinoffOf ? 'Your character gets a film of their own. ' : 'They want you back as your character. ') : ''}${o.unasked ? 'They came to you: no application, no audition. ' : ''}${filmWord(o.kind, o.budget)}, ${o.genre}, ${money(o.budget)} budget${o.spinoffOf ? `, a spin-off of ${o.spinoffOf}` : o.teamupOf ? `, a team-up in the ${o.teamupOf} universe` : o.franchise ? ', part of a franchise' : ''}: you'd play ${o.type}. ${o.scriptWords}. Directed by ${o.director}${o.directorPrestige >= 55 ? ', who the critics take seriously' : ''}, for ${o.studio}.${o.breaksType ? ' Against type.' : ''}${o.clash ? ` ${o.clash}.` : ''}`,
    };
  }

  apply(d: WorldDraft): void {
    const c = d.cast;
    const film = c.get('film', this.castRow);
    const f = d.films;
    c.set('person', this.castRow, this.person);
    c.set('pending', this.castRow, 0);
    const mask = bookingMask(d.field('q'), f.get('start', film), partQuarters(f, film));
    bookQuarters(d, this.person, mask);
    const ask = this.agreed ? 1 : leadAsk(d, this.castRow, this.person, player(d).id);
    // Fee for points first, so the pay booked below is the pay they took: a visitor who traded a quarter of
    // the fee for points had the whole fee put on the budget, and the quarter paid nobody (bug, 2026-12-11).
    if (!isPlayer(d, this.person)) npcBackendPoints(d, this.castRow, this.person);
    // A part the studio added for someone (a team-up's visitor among them) is new money and one more name on set (§14.11).
    if (c.get('flags', this.castRow) & (CAST_FLAGS.crossover | CAST_FLAGS.added)) {
      payOffScreen(d, film, c.get('fee', this.castRow));
      addNameToSet(d, film, this.person);
    }
    if (ask !== 1) {
      const more = c.get('fee', this.castRow) * (ask - 1);
      c.set('fee', this.castRow, c.get('fee', this.castRow) + more);
      payOffScreen(d, film, more);
    }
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

/** What a part pays you: while the offer waits, the row holds the usual fee and your ask is added when you take it. */
function askedFee(w: World, castRow: number): number {
  const fee = w.cast.get('fee', castRow);
  return w.cast.get('pending', castRow) === 1 ? fee * leadAsk(w, castRow, w.player.id, w.player.id) : fee;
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
    // Your part books you for as long as the part runs (a voice part outlasts a short shoot), not the film's own quarters.
    const mine = this.person === w.player.id ? playerClash(w, w.films.get('start', this.film), partQuarters(w.films, this.film), this.film) : null;
    if (mine) return mine;
    // The backers pay a person's usual fee; more comes from you (§14.11), so you must have it.
    if (this.salary !== undefined && this.person !== w.player.id) {
      const yours = this.salary - quote(standing(w.people, this.person), 50);
      if (yours > w.people.get('cash', w.player.id)) return `Their usual fee is about ${money(quote(standing(w.people, this.person), 50))}. The other ${money(yours)} would come from your own money, and you don't have it.`;
    }
    const flags = w.people.get('flags', this.person);
    if (!(flags & FLAG.alive)) return 'They have died.';
    if (flags & FLAG.retired) return 'They have retired.';
    return null;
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
    if (this.needsWriter(w) && !willingWriters(w, w.player.id, this.film).length) return this.handsBack(w) ? null : 'No writer is free to take it this quarter.';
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
    setPlayer(d, (x) => ({ directing: x.directing.map((e) => (e.film === this.film ? { ...e, state: 'accepted' as const } : e)) }));
    f.set('director', this.film, i);
    addRole(d, i, ROLE.director);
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
    const standingVal = standingScore(standing(p, i));
    const agent = p.get('agent', i);
    const reach = agent >= 0 ? p.get('heat', agent) : 0;
    const tend = studioTendencies(d.field('seed'), d.studios, studio);
    const lev = calculateNegotiationLeverage(standingVal, reach, tend.riskAppetite, 1.0, r.gauss(0, 0.08));
    const result = evaluateCounterOffer('push_fee', 0.03 * budget, lev, budget, true, r);

    setPlayer(d, (x) => ({ directing: x.directing.map((e) => (e.film === this.film ? { ...e, state: 'accepted' as const } : e)) }));
    f.set('director', this.film, i);
    f.set('dirFee', this.film, result.revisedTerms.fee);
    f.set('dirPoints', this.film, 0.05);
    addRole(d, i, ROLE.director);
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
    const tend = studioTendencies(w.seed, w.studios, studio);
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
    const budget = f.get('budget', this.film);
    const cutFee = Math.round(0.02 * budget * 1000) / 1000;

    setPlayer(d, (x) => ({ directing: x.directing.map((e) => (e.film === this.film ? { ...e, state: 'accepted' as const } : e)) }));
    f.set('director', this.film, i);
    f.set('dirFee', this.film, cutFee);
    f.set('honours', this.film, f.get('honours', this.film) | FILM_FLAGS.finalCut);
    addRole(d, i, ROLE.director);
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
    return { id: this.id, group: 'directing', label: 'Not this one', detail: 'Another director takes it. The first no is free; turn the same studio down again and it trusts you a little less.', cost: 'free' };
  }
  apply(d: WorldDraft): void {
    // The first no to a studio is free; each later one costs it a little trust (part-07 §7.13). Trust is the one record
    // a studio keeps of you, and its next ask reads it through evaluateDirectorFriction.
    const ask = player(d).directing.find((e) => e.film === this.film);
    const studio = ask?.studio ?? -1;
    const repeat = studio >= 0 && player(d).directing.some((e) => e.studio === studio && e.state === 'declined');
    setPlayer(d, (x) => ({
      directing: x.directing.map((e) => (e.film === this.film ? { ...e, state: 'declined' as const } : e)),
      goodwill: repeat ? { ...x.goodwill, [studio]: clamp((x.goodwill[studio] ?? 0) - DECLINE_DIRECTING_GOODWILL, -50, 50) } : x.goodwill,
    }));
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
  const mask = bookingMask(d.field('q'), f.get('start', film), partQuarters(f, film));
  c.set('pending', row, 0);
  const next = standIn(d, row, alt);
  c.set('person', row, next);
  if (next >= 0) bookQuarters(d, next, mask);
  if (was >= 0) learn(d.people, was, f.get('kind', film), false);
  dropEmptyTeamup(d, film);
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
function directorScore(p: Reader, films: { get(c: keyof typeof FILMS, i: number): number }, studios: { get(c: 'prestige' | 'notoriety', i: number): number }, dI: number, film: number, budget: number, kind: FilmKind, norms: Norms | null, r: Rng): number {
  const wants = appeal(weights(p, dI), { scriptRead: films.get('script', film) + r.gauss(0, 10), directorSkill: 50, directorPrestige: p.get('prestige', dI), fee: 0.03 * budget, quote: quote(standing(p, dI), 50), budget, franchise: films.get('franchise', film) >= 0, series: kind === 'tv', billing: 0, ...houseOf(studios, films.get('studio', film)) });
  return skillOf(p, dI, norms) + 0.3 * p.get('heat', dI) + 6 * wants + 6 * r.gumbel();
}

/** The previous film's cast rows whose characters this one brings back, by the billing they get now. */
function returningRows(d: WorldDraft, film: number): { row: number; billing: number }[] {
  const series = d.films.get('franchise', film);
  const last = series >= 0 ? d.franchises.get('last', series) - 1 : -1;
  if (last < 0) return [];
  if (d.films.get('honours', film) & FILM_FLAGS.spinoff) {
    const standout = standoutRow(d, series);
    return standout >= 0 ? [{ row: standout, billing: 0 }] : [];
  }
  const c = d.cast;
  const c0 = d.films.get('cast0', last);
  // Visitors from a team-up go home: only this series' own characters come back.
  const rows = Array.from({ length: d.films.get('castN', last) }, (_, k) => c0 + k)
    .filter((row) => c.get('person', row) >= 0 && c.get('billing', row) <= 1 && !(c.get('flags', row) & CAST_FLAGS.crossover));
  return rows.map((row) => ({ row, billing: c.get('billing', row) }));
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
  f.set('release', film, free + f.get('quarters', film) + postQuarters(f.get('animation', film) === 1));
}

/**
 * A team-up asks the other series' leads in as their characters (§9.6). Each is one part past the usual cast. One who
 * is booked, clashes with the director or says no stays away, and their series' following stays away with them.
 */
function inviteTeam(d: WorldDraft, r: Rng, film: number, director: number, mask: number): number[] {
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const k = f.get('franchise', film);
  const budget = f.get('budget', film);
  const pid = player(d).id;
  const reads = seriesReads(d);
  const picked = pickTeam(reads, k, f.get('studio', film), budget);
  // It was greenlit as a team-up: if the sums have moved since, the strongest partner is still asked.
  const team = picked.team.length ? picked.team : picked.ranked.slice(0, 1);
  const offered: number[] = [];
  for (const m of team) {
    const who = d.franchises.get('lead', m);
    if (!living(p, who) || busy(p, who, mask) || who === director || hasClash(d.edges, director, who) || holdersOn(d, film).has(who)) continue;
    const last = d.franchises.get('last', m) - 1;
    const from = f.get('cast0', last);
    let was = -1;
    for (let row = from; row < from + f.get('castN', last); row++) if (c.get('billing', row) === 0 && (was < 0 || c.get('person', row) === who)) was = row;
    if (was < 0) continue;
    const theFee = fee('lead', budget, standingScore(standing(p, who)) / 100, r.gauss());
    const row = c.add();
    c.set('film', row, film);
    c.set('person', row, -1);
    c.set('alt', row, -1);
    c.set('billing', row, 0);
    c.set('type', row, c.get('type', was));
    c.set('charAge', row, Math.min(90, c.get('charAge', was) + Math.max(0, yearOf(q) - yearOf(f.get('release', last)))));
    c.set('fee', row, theFee);
    c.set('flags', row, CAST_FLAGS.crossover | CAST_FLAGS.returning);
    f.set('castN', film, f.get('castN', film) + 1);
    if (who === pid) {
      c.set('person', row, who);
      c.set('pending', row, 1);
      offered.push(row);
    } else if (roleAppeal(d, who, film, 0, theFee * leadAsk(d, row, who, pid), q, r.gauss()) + 0.5 * r.gumbel() > 0.5 * r.gumbel()) {
      new TakeRole(row, who).apply(d);
    } else {
      learn(p, who, f.get('kind', film), false);
    }
  }
  return offered;
}

/** A team-up nobody from the other series is in, or still being asked to, is that series' next film and no more. */
function dropEmptyTeamup(d: WorldDraft, film: number): void {
  const honours = d.films.get('honours', film);
  if (!(honours & FILM_FLAGS.teamup)) return;
  const from = d.films.get('cast0', film);
  for (let row = from; row < from + d.films.get('castN', film); row++) {
    if (d.cast.get('flags', row) & CAST_FLAGS.crossover && d.cast.get('person', row) >= 0) return;
  }
  d.films.set('honours', film, honours & ~FILM_FLAGS.teamup);
}

/** Cast one greenlit film: a director, then each slot. Returns cast rows offered to the player. */
/**
 * The director for a film that has none (§7.3): the studio's best available by skill and Prestige, plus how much the
 * film offers them by their own weights. `asked` means the studio put the job to you and waits for your answer.
 * `mayAskYou` is false when the job opens on a film already in production: then the studio picks among the others.
 * With nobody free the film dies, unless `canDie` is false (it is already shooting: it is finished without one).
 */
export function pickDirector(d: WorldDraft, seed: number, film: number, r: Rng, directors: readonly number[], mask: number, mayAskYou = true, canDie = true): 'ok' | 'asked' | 'dead' {
  const f = d.films;
  const p = d.people;
  const q = d.field('q');
  const kind = KINDS[f.get('kind', film)] as FilmKind;
  const budget = f.get('budget', film);
  const playerId = player(d).id;
  let best = -1;
  let bestScore = -Infinity;
  // You are in the studio's pool only if you have no answer on this film yet, and the studio's own roll looks at you.
  // A studio asks at most one film a year, one open at a time, and only if your record supports it (§14.7).
  const thisYear = yearOf(q);
  const studio = f.get('studio', film);
  const rawTrust = player(d).goodwill[studio] ?? 0;
  const tend = studioTendencies(seed, d.studios, studio);
  const frict = evaluateDirectorFriction(
    rawTrust,
    tend.riskAppetite,
    budget,
    p.get('prestige', playerId),
    p.get('craft', playerId),
  );
  const youInPool = mayAskYou && playerId >= 0 && frict.allowPitch && !player(d).directing.some((x) => x.film === film)
    && !player(d).directing.some((x) => x.state === 'asked' || x.year === thisYear)
    && (p.get('dirCredits', playerId) >= 1 || standingScore(standing(p, playerId)) >= DIRECTING_STANDING)
    && stream(seed, Purpose.directOffer, film, q * 16 + 15).float() < STUDIO_DIRECT_ODDS;
  // Money buys a wider search (part-08 §8.2): a tentpole sees twice the directors a micro-budget film does.
  const seen = Math.round(14 + 14 * budgetReach(budget));
  for (let k = 0; k < seen && directors.length; k++) {
    const dI = r.pick(directors);
    // You are never drawn here: the studio weighs you below, on your own stream.
    if (busy(p, dI, mask) || dI === playerId) continue;
    const sc = directorScore(p, f, d.studios, dI, film, budget, kind, d.field('norms'), r);
    if (sc > bestScore) { bestScore = sc; best = dI; }
  }
  // The studio also weighs you, on the same reading as any director (§14.7). Only when the studio's own roll looked at you.
  // Your score has its own stream, so the NPC draws above do not depend on whether the studio looked at you.
  if (youInPool && !busy(p, playerId, mask)) {
    let sc = directorScore(p, f, d.studios, playerId, film, budget, kind, d.field('norms'), stream(seed, Purpose.directOffer, film, q * 16 + 14));
    if (frict.effectiveTrust < 0) {
      sc += frict.effectiveTrust * 0.8;
    }
    if (sc > bestScore) { bestScore = sc; best = playerId; }
  }
  if (best < 0) { if (canDie) f.set('stage', film, STAGE.dead); return 'dead'; }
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
    setPlayer(d, (x) => ({ directing: [...x.directing, { film, state: 'asked', year: yearOf(q), studio }] }));
    d.emit('directing_offer', [playerId], { film, outcome: 'asked' });
    return 'asked';
  }
  f.set('director', film, best);
  bookQuarters(d, best, mask);
  return 'ok';
}

/** What every part on one film shares while it is cast (§4.4). */
interface PartCall {
  /** The budget as casting began: every part on the film is priced from it, whatever a raise does meanwhile. */
  readonly budget: number;
  readonly film: number; readonly r: Rng; readonly pool: Pool; readonly applied: ReadonlySet<string>; readonly ageLean: (charAge: number, isAnimation: boolean) => number;
  readonly director: number; readonly mask: number; readonly known: readonly number[]; readonly franchiseLead: number; readonly spinoff: boolean;
  /** False on a film already shooting: a lead nobody will take is finished around, not the end of the film. */
  readonly canDie: boolean;
  readonly playerDirects: boolean; readonly askNamed: boolean; readonly usedNamed: Set<number>; readonly openRows: number[]; readonly offered: number[];
}

/**
 * Cast one part (§4.4): the cast row exists, empty. Draws the room, asks whoever you named, then offers down the list.
 * `slot` is the part's place on the film, `was` the row of whoever played the character before (-1 for none). False
 * when the film dies because nobody will play its lead.
 */
/** Who is in the room for one part (§4.4), best read first, and the bar an offer has to clear. */
interface Room { readonly scored: readonly { id: number; u: number }[]; readonly directOnly: boolean; readonly difficulty: number; readonly returner: number; readonly reserved: number }

/** Draw the room for one part (§4.4): who comes to mind, who comes to read, and how each reads for it. */
function drawRoom(d: WorldDraft, seed: number, call: PartCall, slot: number, billing: number, type: number, charAge: number, was: number): Room { // quality: allow design.complexity (split from fillPart, complexity 106, so a studio weighing an added part reads the same room; the halves are 50 and 57)
  const { film, r, director, mask, budget } = call;
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const kindIdx = f.get('kind', film);
  const kind = KINDS[kindIdx] as FilmKind;
  const playerId = player(d).id;
  const gatekeeper = KIND_GATEKEEPER[kind];
  const strictness = r.uniform(0.15, 0.7);
  const difficulty = clamp(27 + 20.5 * Math.log10(budget + 1) + r.gauss(0, 15) - (billing === 1 ? 10 : billing === 2 ? 24 : 0), 5, 95);
  const feeCeiling = budget * (billing === 0 ? 0.3 : billing === 1 ? 0.09 : 0.02);
  const candidates = new Set<number>();
  const reserved = billing === 0 ? f.get('reserved', film) : -1;
  if (reserved >= 0) candidates.add(reserved);
  // A spin-off is someone else's film: the series lead doesn't compete for it.
  if (billing === 0 && call.franchiseLead >= 0 && !call.spinoff) candidates.add(call.franchiseLead);
  // Whoever played the character is asked back first (§9.5). A no, a clash or a booked calendar means a recast.
  const returner = was >= 0 ? c.get('person', was) : -1;
  if (returner >= 0) candidates.add(returner);
  for (const k of call.known) if (r.chance(0.35)) candidates.add(k);
  if (playerId >= 0 && call.applied.has(`${film}:${billing}`)) candidates.add(playerId);
  const homeBand = band(charAge);
  // A lead is cast carefully from many names; a bit part from the few faces in the room (§4.4).
  const want = billing === 0 ? (budget < 12 ? 10 : 18) : billing === 1 ? 12 : 7;
  let tries = 0;
  while (candidates.size < want && tries < 60) {
    tries++;
    const b = call.pool.bands[clamp(homeBand + r.pick([-1, 0, 0, 1]), 0, 18)];
    if (!b) continue;
    // The more a film costs, the more its studio goes looking for a name to sell it with (§8.2).
    const cand = sampleBand(b, r, billing < 2 && r.chance(marqueeSearch(budget, billing)));
    if (cand < 0) continue;
    // Casting reads who says yes to this kind of film (learned, by rejection, ≤ 2.5).
    if (!r.chance(willingness(p, cand, kindIdx) / 2.5)) continue;
    candidates.add(cand);
  }
  // §4.4 direct offers (Python's resolve_casting_path): you can be handed a part you did not apply for.
  // Whether you come to mind has its own stream. Once you are in the room, your read is drawn like anyone's.
  // §4.4 paths: a director who likes you (affinity 70 and up) puts your name up, or the casting office thinks of
  // you as it would of anyone. Either way only an outright offer can follow: the margin decides.
  const directOnly = playerId >= 0 && !candidates.has(playerId)
    && (affinity(d.edges, director, playerId) >= DIRECTOR_AFFINITY_OFFER
      || (player(d).stance !== 'low' && comesToMind(call.pool, p, playerId, call.ageLean(charAge, f.get('animation', film) === 1) * pictured(p, playerId, f.get('genre', film), type), want, billing < 2 ? marqueeSearch(budget, billing) : 0, kindIdx, stream(seed, Purpose.directOffer, film, q, slot + 1))));
  if (directOnly) candidates.add(playerId);
  const scored: { id: number; u: number }[] = [];
  // One part to a person on a film (engine/DESIGN.md). Your pending offer books nothing, so the calendar can't see it.
  const holding = holdersOn(d, film);
  // §4.4's RelationshipBonus: everyone already attached weighs in, a grudge more than a liking
  // (playtest 2026-12-04: only the director counted, so a co-star you wronged never mattered).
  const attached = [director, ...holding].filter((m) => m >= 0);
  for (const cand of candidates) {
    if (holding.has(cand) || busy(p, cand, mask) || cand === director || hasClash(d.edges, director, cand)) continue;
    if ((p.get('flags', cand) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    const a = age(p, cand, q);
    const gen: number[] = [];
    const typ: number[] = [];
    for (let k = 0; k < GENRES.length; k++) gen.push(p.get(`g${k}` as Col, cand));
    for (let k = 0; k < 6; k++) typ.push(p.get(`t${k}` as Col, cand));
    const fit = fitScore(charAge, a, gen[f.get('genre', film)] as number, typ[type] as number, strictness, gatekeeper, legibility(gen, typ), f.get('animation', film) === 1);
    const st = standing(p, cand);
    let rel = 0;
    for (const m of attached) {
      const a = m === cand ? 0 : affinity(d.edges, m, cand);
      rel += a >= 0 ? 0.3 * a : 0.55 * a;
    }
    const recog = billing > 0 ? 0.3 * p.get('recognition', cand) : 0;
    const baseQuote = quote(st, 50);
    const askingQuote = (gatekeeper === 'indie' || gatekeeper === 'auteur') ? Math.min(baseQuote, feeCeiling * 1.1) : baseQuote;
    const u = utility({ standing: st, gatekeeper, fit, craft: p.get('craft', cand), gift: p.get('gift', cand), relationship: rel + recog, quote: askingQuote, feeCeiling });
    // How noisy the read in the room is: a tentpole's lead is a careful choice, a small film's isn't.
    const noise = billing === 0 ? (budget < 12 ? 10 : 5) : billing === 1 ? 9 : 14;
    scored.push({ id: cand, u: cand === reserved ? 1e6 : cand === returner ? 5e5 : u + noise * r.gumbel() });
  }
  scored.sort((x, y) => y.u - x.u);
  return { scored, directOnly, difficulty, returner, reserved };
}

function fillPart(d: WorldDraft, seed: number, call: PartCall, row: number, slot: number, billing: number, type: number, charAge: number, was: number, extra: boolean): boolean {
  const { scored, directOnly, difficulty, returner, reserved } = drawRoom(d, seed, call, slot, billing, type, charAge, was);
  const { film, r, director, mask, budget } = call;
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const kindIdx = f.get('kind', film);
  const playerId = player(d).id;
  let chosen = -1;
  // A part you named is asked first (§14.3). A yes fills the slot; a no falls through to the usual casting.
  let namedIdx = -1;
  for (let ni = 0; call.askNamed && ni < player(d).named.length; ni++) {
    const n = player(d).named[ni]!;
    if (n.film === film && n.billing === billing && !call.usedNamed.has(ni)) {
      namedIdx = ni;
      call.usedNamed.add(ni);
      break;
    }
  }
  const named = namedIdx >= 0 ? player(d).named[namedIdx] : undefined;
  // You can book something else after naming yourself: check your calendar again when casting runs.
  const selfBusy = named?.person === playerId && clashAt(q, p.get('booked', playerId), player(d).bookings, f.get('start', film), partQuarters(f, film), film) !== null;
  // Why a name you gave did not take the part; null while it still might. A name may play several parts (part-07).
  let why: 'booked' | 'gone' | 'busy' | 'declined' | null = !named ? null : selfBusy ? 'booked' : !living(p, named.person) ? 'gone' : null;
  if (named && !why) {
    const theFee = fee(billing === 0 ? 'lead' : billing === 1 ? 'supporting' : 'bit', budget, standingScore(standing(p, named.person)) / 100, r.gauss());
    // A salary you offer replaces the standard fee (§14.11). The budget takes the difference, so it is not counted twice.
    const offer = named.salary ?? theFee;
    // You are always a yes. Anyone else reads the offer as any NPC would, and a busy person cannot take it.
    const says = named.person === playerId || (!busy(p, named.person, mask) && roleAppeal(d, named.person, film, billing, offer, q, r.gauss()) + 0.5 * r.gumbel() > 0.5 * r.gumbel());
    if (says) {
      // A usual part's standard fee is already in the budget; an added part's is new money. Pay is never scale.
      c.set('fee', row, payNamed(d, film, named.person, offer, theFee, extra ? 0 : theFee));
      if (extra) addNameToSet(d, film, named.person);
      new TakeRole(row, named.person, named.salary !== undefined).apply(d);
      return true;
    }
    why = busy(p, named.person, mask) ? 'busy' : 'declined';
    if (why === 'declined') learn(p, named.person, kindIdx, false);
  }
  // You hear why, and the part joins the ones the casting director fills (playtest 2026-12-04: names vanished silently).
  if (named && why) d.emit('named_passed', named.person === playerId ? [playerId] : [playerId, named.person], { film, billing, person: named.person, reason: why });
  if (!extra && (!named || why) && call.playerDirects) call.openRows.push(row);
  // Nobody else is cast in a part you added.
  if (extra) return true;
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
        const outright = !call.applied.has(`${film}:${billing}`) && cand !== returner && cand !== reserved && s.u - difficulty > DIRECT_OFFER_MARGIN;
        if (outright) c.set('flags', row, c.get('flags', row) | CAST_FLAGS.direct);
        if (cand === returner) c.set('flags', row, c.get('flags', row) | CAST_FLAGS.returning);
        call.offered.push(row);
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
  if (billing === 0 && chosen < 0 && call.canDie) {
    f.set('stage', film, STAGE.dead);
    // The director was booked through the release, not just the shoot: free the whole span.
    freeQuarters(d, director, bookingMask(q, f.get('start', film), f.get('quarters', film) + postQuarters(f.get('animation', film) === 1)));
    return false;
  }
  return true;
}

export function castFilm(d: WorldDraft, seed: number, film: number, pool: Pool, directors: readonly number[], applied: ReadonlySet<string> = new Set(), ageLean: (charAge: number, isAnimation: boolean) => number = () => 1): number[] {
  const f = d.films;
  const c = d.cast;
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
  // The director is booked through post and release, not just the shoot: the mask the studio picks them against
  // spans start through release, while the cast reads the shoot alone.
  const directorMask = bookingMask(q, f.get('start', film), f.get('quarters', film) + postQuarters(f.get('animation', film) === 1));
  if (f.get('director', film) < 0 && pickDirector(d, seed, film, r, directors, directorMask) !== 'ok') return offered;
  const director = f.get('director', film);
  const slots = usualBillings(kind);
  // Whoever you name beyond the usual cast is one more part. Added parts come last, so the usual draws do not move.
  const usual = slots.length;
  KIND_SLOTS[kind].forEach((n, billing) => {
    const more = player(d).named.filter((x) => x.film === film && x.billing === billing).length - n;
    for (let k = 0; k < more; k++) slots.push(billing);
  });
  const known = knownBy(d, director);
  const franchiseLead = leadOf(d, film);
  const spinoff = (f.get('honours', film) & FILM_FLAGS.spinoff) !== 0;

  f.set('cast0', film, c.size);
  const openRows: number[] = []; // parts you left to the casting director
  const call: PartCall = { film, budget, r, pool, applied, ageLean, director, mask, known, franchiseLead, spinoff, canDie: true, playerDirects: director === playerId, askNamed: true, usedNamed: new Set(), openRows, offered };
  for (const [slot, { billing, type, charAge, was }] of breakdown(d, seed, film, slots).entries()) {
    const row = c.add();
    c.set('film', row, film);
    c.set('person', row, -1);
    c.set('alt', row, -1);
    c.set('billing', row, billing);
    c.set('type', row, type);
    c.set('charAge', row, charAge);
    f.set('castN', film, f.get('castN', film) + 1);
    if (!fillPart(d, seed, call, row, slot, billing, type, charAge, was, slot >= usual)) return offered.filter((x) => c.get('film', x) !== film);
  }
  if (f.get('honours', film) & FILM_FLAGS.teamup) {
    offered.push(...inviteTeam(d, r, film, director, mask));
    dropEmptyTeamup(d, film);
  }
  // Your own money or your own film: the parts past the usual cast are yours to add, not the studio's.
  if (!call.playerDirects && !paidYourself(f.get('honours', film)) && f.get('stage', film) !== STAGE.dead) studioAddsParts(d, seed, call);
  const filled = openRows.filter((row) => c.get('person', row) >= 0).length;
  if (filled > 0 && f.get('stage', film) !== STAGE.dead) d.emit('cast_filled', [playerId], { film, open: filled });
  // Any job you left open is filled when casting runs, the writer included (§7.5).
  if (call.playerDirects && f.get('stage', film) !== STAGE.dead && f.get('writer', film) < 0) autoWriter(d, film);
  // The script has to be rewritten for the people you added. It comes after the writer, whose draft this is.
  if (f.get('stage', film) !== STAGE.dead && partSizes(d, film).added > 0) requireRewrite(d, film);
  if (f.get('stage', film) === STAGE.casting) f.set('stage', film, STAGE.booked);
  return offered;
}

/**
 * open-calendar §14.11, the studio's side (added_parts.ts): once its usual cast is in, the studio weighs one more name
 * at a time. For each billing it reads the room it would draw for such a part, weighs everyone in it, and asks the one
 * who would earn it most past their cost. A yes adds the part; a no takes that person off its list, and nobody else
 * is cast in a part it added for someone. It stops when no one it has in mind would pay for themselves. You can be
 * that name: the part is then offered to you, and it waits for your answer like any offer.
 */
function studioAddsParts(d: WorldDraft, seed: number, call: PartCall): void {
  const { film, mask } = call;
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const q = d.field('q');
  const pid = player(d).id;
  const r = stream(seed, Purpose.addedParts, film, q);
  const writer = rewriterFor(d, film);
  const asked = new Set<number>();
  const rooms = (): { billing: number; part: Part; room: readonly number[] }[] => {
    const now: number[] = [];
    for (let k = 0; k < f.get('castN', film); k++) now.push(c.get('billing', f.get('cast0', film) + k));
    return [0, 1, 2].map((billing) => {
      const part = breakdown(d, seed, film, [...now, billing])[now.length]!;
      const room = drawRoom(d, seed, { ...call, r }, now.length, billing, part.type, part.charAge, part.was);
      return { billing, part, room: room.scored.map((s) => s.id) };
    });
  };
  let reading = readCast(d, seed, film, writer);
  let open = rooms();
  for (;;) {
    const holding = holdersOn(d, film);
    let best: { gain: number; billing: number; part: Part; person: number } | undefined;
    for (const { billing, part, room } of open) {
      for (const person of room) {
        if (asked.has(person) || holding.has(person) || busy(p, person, mask)) continue;
        const usual = fee(BILLING[billing]!, call.budget, standingScore(standing(p, person)) / 100, 0);
        const gain = addedPartGain(d, seed, reading, { person, billing, part: { type: part.type, charAge: part.charAge, prep: 0 }, fee: usual });
        if (gain > (best?.gain ?? 0)) best = { gain, billing, part, person };
      }
    }
    if (!best) return;
    const { billing, part, person } = best;
    asked.add(person);
    const theFee = fee(BILLING[billing]!, call.budget, standingScore(standing(p, person)) / 100, r.gauss());
    const says = person === pid || roleAppeal(d, person, film, billing, theFee, q, r.gauss()) + 0.5 * r.gumbel() > 0.5 * r.gumbel();
    if (!says) { learn(p, person, f.get('kind', film), false); continue; }
    const row = c.add();
    c.set('film', row, film);
    c.set('person', row, -1);
    c.set('alt', row, -1);
    c.set('billing', row, billing);
    c.set('type', row, part.type);
    c.set('charAge', row, part.charAge);
    c.set('fee', row, theFee);
    c.set('flags', row, CAST_FLAGS.added | (person === pid ? CAST_FLAGS.direct : 0));
    f.set('castN', film, f.get('castN', film) + 1);
    if (person === pid) {
      c.set('person', row, pid);
      c.set('pending', row, 1);
      call.offered.push(row);
    } else new TakeRole(row, person).apply(d);
    reading = readCast(d, seed, film, writer);
    open = rooms();
  }
}

/**
 * The player's applications this quarter (§3.1 "applications go out"). NPCs reach casting through
 * the coarse exposure sample; the player, at full grain (world-sim §3.2 L0), applies to specific
 * parts. How many follows the same exposure rule (three, times the agent factor; none lying low).
 * A quarter you are working in, booked or under side work, gets half as many tries, among the parts
 * that fit your calendar (open-calendar §3.1, the user's rule, 2026-11-27: some, and fewer than when
 * looking; none can go out when every open part clashes). Which ones follows the player's own weights over each part's facts (a big
 * agency blends in its own) and each part's age, which the breakdown states. §4.9: your age decides
 * which parts you go for, never how many.
 */
export function applications(d: WorldDraft, seed: number): Set<string> {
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
  if (pl.stance === 'side' || busy(p, pl.id, 1)) n = Math.max(1, Math.floor(n / 2));
  const myAge = age(p, pl.id, q);
  const w = submitWeights(p, pl.id);
  const st = standingScore(standing(p, pl.id));
  const myQuote = quote(standing(p, pl.id), 50);
  const options: [string, number][] = [];
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.casting) continue;
    const fk = KINDS[f.get('kind', film)] as FilmKind;
    const parts = breakdown(d, seed, film, usualBillings(fk));
    if (busy(p, pl.id, bookingMask(q, f.get('start', film), f.get('quarters', film)))) continue;
    for (const billing of [0, 1, 2]) {
      // How many of these parts there are, each counted by what its age leaves of your chance.
      const suits = parts.reduce((s, x) => (x.billing === billing ? s + ageOdds(x.charAge, myAge, f.get('animation', film) === 1) : s), 0);
      if (!suits) continue;
      // You aim at parts you might get: a big film's lead only once you're known, a small film's
      // lead from the start.
      const budget = f.get('budget', film);
      const reach = billing === 0 ? clamp(st / 40 + (budget < 12 ? 0.4 : 0), 0.05, 1) : billing === 1 ? clamp(0.3 + st / 50, 0.3, 1) : 1;
      const want = appeal(w, { scriptRead: f.get('script', film) + r.gauss(0, 12), directorSkill: 50, directorPrestige: 40, fee: budget * (billing === 0 ? 0.05 : billing === 1 ? 0.02 : 0.005), quote: myQuote, budget, franchise: f.get('franchise', film) >= 0, series: fk === 'tv', billing, ...houseOf(d.studios, f.get('studio', film)) });
      options.push([`${film}:${billing}`, reach * suits * Math.exp(1.5 * want)]);
    }
  }
  for (let k = 0; k < n && options.length; k++) {
    const key = pickWeighted(r, options);
    out.add(key);
    options.splice(options.findIndex(([x]) => x === key), 1);
  }
  return out;
}

/**
 * §4.9: how a part's age moves your name toward or away from it. It averages 1 over this quarter's parts, so your
 * age decides which parts you come to mind for, never how many.
 */
function ageLeaning(d: WorldDraft, seed: number): (charAge: number, isAnimation: boolean) => number {
  const you = player(d).id;
  if (you < 0) return () => 0;
  const mine = age(d.people, you, d.field('q'));
  let sum = 0;
  let n = 0;
  for (const film of d.field('live')) {
    if (d.films.get('stage', film) !== STAGE.casting) continue;
    for (const part of breakdown(d, seed, film, usualBillings(KINDS[d.films.get('kind', film)] as FilmKind))) {
      sum += ageOdds(part.charAge, mine, d.films.get('animation', film) === 1);
      n++;
    }
  }
  return (charAge, isAnimation) => (sum > 0 ? (ageOdds(charAge, mine, isAnimation) * n) / sum : 0);
}

/** People the director already knows, put up for parts directly (§3.4). */
function knownBy(d: WorldDraft, director: number): number[] {
  const p = d.people;
  const known: number[] = [];
  for (const row of slotsOf(d.edges, director)) {
    const o = d.edges.get('other', row);
    if (d.edges.get('aff', row) >= 25 && d.edges.get('clash', row) === 0 && (p.get('role', o) & ROLE.actor) && (p.get('flags', o) & (FLAG.alive | FLAG.retired)) === FLAG.alive) known.push(o);
  }
  return known;
}

function leadOf(d: WorldDraft, film: number): number {
  const fr = d.films.get('franchise', film);
  return fr >= 0 ? d.franchises.get('lead', fr) : -1;
}

/**
 * Someone leaves a film before it is shot (part-11: they died or retired). Their part goes empty and is flagged, their
 * quarters on it are freed, and the next casting step refills it like any part. A lost director leaves the film without
 * one; the next casting step picks another. Returns whether they were on it.
 */
export function leaveFilm(d: WorldDraft, film: number, person: number, cause: 'died' | 'retired' | 'overrun'): boolean {
  const f = d.films;
  const c = d.cast;
  let billing = -2;
  const directed = f.get('director', film) === person;
  if (directed) { f.set('director', film, -1); billing = -1; }
  for (let row = f.get('cast0', film), end = row + f.get('castN', film); row < end; row++) {
    if (c.get('person', row) !== person) continue;
    c.set('person', row, -1);
    c.set('alt', row, -1);
    c.set('pending', row, 0);
    c.set('flags', row, (c.get('flags', row) & ~(CAST_FLAGS.direct | CAST_FLAGS.returning)) | CAST_FLAGS.vacant);
    billing = c.get('billing', row);
  }
  if (billing === -2) return false;
  // A part holds only its own quarters (a voice gig is shorter than the shoot); the director holds the whole shoot
  // through post and release.
  freeQuarters(d, person, bookingMask(d.field('q'), f.get('start', film), directed ? f.get('quarters', film) + postQuarters(f.get('animation', film) === 1) : partQuarters(f, film)));
  const pid = player(d).id;
  const yours = pid >= 0 && (f.get('director', film) === pid || holdersOn(d, film).has(pid));
  const shooting = f.get('stage', film) === STAGE.shooting;
  if (yours || d.near(person)) d.emit('left_film', yours ? [person, pid] : [person], { film, billing, cause, ...(shooting ? { shooting } : {}) });
  return true;
}

/**
 * Parts left empty on a film already cast, and a lost director, refilled by the same casting as any part (§4.4). Each
 * empty part is tried once: a lead nobody will play ends the film, as it does in first casting.
 */
function recast(d: WorldDraft, seed: number, film: number, pool: Pool, directors: readonly number[], applied: ReadonlySet<string>, ageLean: (charAge: number, isAnimation: boolean) => number): number[] {
  const f = d.films;
  const c = d.cast;
  const q = d.field('q');
  const offered: number[] = [];
  const r = stream(seed, Purpose.recast, film, q);
  const mask = bookingMask(q, f.get('start', film), f.get('quarters', film));
  // The director is booked through post and release, not just the shoot (see castFilm).
  const directorMask = bookingMask(q, f.get('start', film), f.get('quarters', film) + postQuarters(f.get('animation', film) === 1));
  // The studio does not put a film already in production to you: it picks among the directors free for it.
  const canDie = f.get('stage', film) !== STAGE.shooting;
  if (f.get('director', film) < 0 && pickDirector(d, seed, film, r, directors, directorMask, false, canDie) === 'dead' && canDie) return offered;
  const director = f.get('director', film);
  const cast0 = f.get('cast0', film);
  const call: PartCall = {
    film, budget: f.get('budget', film), r, pool, applied, ageLean, director, mask, known: knownBy(d, director), franchiseLead: leadOf(d, film),
    spinoff: (f.get('honours', film) & FILM_FLAGS.spinoff) !== 0, canDie, playerDirects: director === player(d).id, askNamed: false, usedNamed: new Set(), openRows: [], offered,
  };
  for (let row = cast0, end = cast0 + f.get('castN', film); row < end; row++) {
    if (!(c.get('flags', row) & CAST_FLAGS.vacant)) continue;
    c.set('flags', row, c.get('flags', row) & ~CAST_FLAGS.vacant);
    if (!fillPart(d, seed, call, row, row - cast0, c.get('billing', row), c.get('type', row), c.get('charAge', row), -1, false)) return offered.filter((x) => c.get('film', x) !== film);
  }
  return offered;
}

/** Whether a cast film has an empty part or no director to refill. The company-level recast gate: the quarterly loop and an owner recasting (OwnerRecast) read the same one. */
export function filmNeedsRecast(w: { readonly films: { get(c: 'director' | 'cast0' | 'castN', i: number): number }; readonly cast: { get(c: 'flags', i: number): number } }, film: number): boolean {
  const f = w.films;
  if (f.get('director', film) < 0) return true;
  for (let row = f.get('cast0', film), end = row + f.get('castN', film); row < end; row++) if (w.cast.get('flags', row) & CAST_FLAGS.vacant) return true;
  return false;
}

/**
 * The one way a cast film is recast: the studio refills its vacant parts (and a missing
 * director) from the same pool and the same refill the quarterly loop runs. The quarterly
 * loop in casting() calls this for every film that needs it; an owner calls it for one film
 * at their own studio (OwnerRecast). Returns the rows offered to the player, if any.
 */
export function studioRecast(d: WorldDraft, seed: number, film: number): number[] {
  return recast(d, seed, film, buildPool(d), workingDirectors(d), applications(d, seed), ageLeaning(d, seed));
}

/** The directors a studio can hire this quarter: alive and not retired. */
function workingDirectors(d: WorldDraft): number[] {
  return livingWith(d.field('living'), ROLE.director).filter((i) => living(d.people, i));
}

/**
 * The one way offered rows reach the player: each live offer is an event, the offers are
 * recorded, and the player answers them as one inbox item. casting() presents the quarter's
 * offers this way, with the applications it cast from; an owner-triggered recast presents its
 * own the same way (a recast film is past casting, so none of its parts was applied for).
 */
export function presentOffers(d: WorldDraft, offered: number[], applied: ReadonlySet<string> = new Set()): void {
  const f = d.films;
  const live = offered.filter((row) => d.cast.get('pending', row) === 1 && f.get('stage', d.cast.get('film', row)) !== STAGE.dead);
  if (!live.length) return;
  const q = d.field('q');
  const pid = player(d).id;
  const ids: number[] = [];
  const offers: Record<number, number> = { ...player(d).offers };
  for (const row of live) {
    const film = d.cast.get('film', row);
    const dir = f.get('director', film);
    const id = d.emit('offer', [pid, ...(dir >= 0 ? [dir] : [])], {
      film, row, billing: d.cast.get('billing', row), fee: d.cast.get('fee', row) * leadAsk(d, row, pid, pid), start: f.get('start', film), quarters: f.get('quarters', film),
      kind: f.get('kind', film), genre: f.get('genre', film), budget: f.get('budget', film), studio: f.get('studio', film), director: dir,
      installment: f.get('installment', film), via: applied.has(`${film}:${d.cast.get('billing', row)}`) ? 'applied' : (d.cast.get('flags', row) & CAST_FLAGS.direct) ? 'direct' : 'seen',
    });
    offers[row] = id;
    ids.push(id);
  }
  setPlayer(d, () => ({ offers }));
  const options = [...live.map((row) => new TakeRole(row, pid)), new PassRole(live)];
  pushItem(d, { kind: 'offers', film: d.cast.get('film', live[0] as number), about: String(live.length), options, defaultIndex: options.length - 1, deadline: q }, ids);
}

/** The casting system: cast every film greenlit this quarter; batch the player's offers. */
export function casting(d: WorldDraft, seed: number): void {
  const f = d.films;
  const pool = buildPool(d);
  const directors = workingDirectors(d);
  const offered: number[] = [];
  const applied = applications(d, seed);
  const ageLean = ageLeaning(d, seed);
  for (const film of d.field('live')) {
    if (f.get('stage', film) !== STAGE.casting) continue;
    offered.push(...castFilm(d, seed, film, pool, directors, applied, ageLean));
  }
  // Parts someone left on films already cast are refilled now, before cameras roll.
  for (const film of d.field('live')) {
    const stage = f.get('stage', film);
    if ((stage === STAGE.booked || stage === STAGE.shooting) && filmNeedsRecast(d, film)) offered.push(...recast(d, seed, film, pool, directors, applied, ageLean));
  }
  presentOffers(d, offered, applied);
}
