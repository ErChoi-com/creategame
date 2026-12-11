/**
 * design/part-09-genres-franchises-and-tie-ins.md §9.5–§9.6 — what a series, or a universe of them, is worth to the next film.
 * Everything that reads a series' record from the world lives here: the pull a release gets, the
 * studio's forecast before it greenlights, and how well a studio fits a series it might buy. All of
 * them end in `expectedOpening` (actor/reception.ts), so they cannot disagree about the box office.
 */
import { setSeriesMeter } from './stats.ts';
import { calculateMarketingShare, calculateRightsShare, expectedLegs, expectedOpening, legsFor } from '../actor/reception.ts';
import { fee } from '../actor/casting.ts';
import { DOC_NORMS, starPower, type Norms, drawWithMoreNames, standingScore } from '../actor/standing.ts';
import { clamp } from '../core/util.ts';
import { Purpose, stream } from '../core/rng.ts';
import { drawTraits, FAMILY_RUSH, FAMILY_TRUST, MEMORY_KEEP, recordWeight, sequelPull, spacingPull, trendBacking, type SeriesTraits, FAMILY_OVERLAP } from '../genre/franchise.ts';
import { studioTendencies } from '../studio/tendencies.ts';
import { techFactor, techRightsBonus } from '../studio/tech.ts';
import { KINDS } from '../actor/ambition.ts';
import { FILM_FLAGS, FLAG, paidYourself, STAGE, CAST_FLAGS } from './world.ts';
import type { WorldDraft } from './draft.ts';

type Read = { get(col: string, i: number): number };
/** A World and a WorldDraft both fit this through `seriesReads`. */
export interface SeriesReads {
  readonly franchises: Read;
  readonly films: Read;
  readonly people: Read;
  readonly studios: Read;
  readonly seed: number;
  readonly norms: Norms | null;
  readonly genreHeat: readonly number[];
  readonly q: number;
}

/** A draft's tables and world values, as the readers here want them. */
export function seriesReads(d: WorldDraft): SeriesReads {
  return { franchises: d.franchises, films: d.films, people: d.people, studios: d.studios, seed: d.field('seed'), norms: d.field('norms'), genreHeat: d.field('genreHeat'), q: d.field('q') };
}

/** A series that began as a TV season is a show: its next instalment is another season, not a film (part-05 §5.18). */
export function isShow(d: Pick<SeriesReads, 'franchises' | 'films'>, k: number): boolean {
  const first = d.franchises.get('first', k);
  return first >= 0 && KINDS[d.films.get('kind', first)] === 'tv';
}

/** The one write of who a series is built around, and how much it needs them (part-06 §6.4). */
export function setSeriesLead(d: WorldDraft, k: number, who: number, indisp: number): void {
  d.franchises.set('lead', k, who);
  d.franchises.set('indisp', k, clamp(indisp, 0, 100));
}

/** The series at the head of this one's universe: itself, unless it spun off from one (part-09 §9.6). */
export function rootOf(w: { readonly franchises: Read }, k: number): number {
  const parent = w.franchises.get('parent', k) - 1;
  return parent >= 0 ? parent : k;
}

/** Every series of the universe this one belongs to, its head first. A series on its own is a universe of one. */
export function familyOf(w: { readonly franchises: Read }, k: number): number[] {
  const root = rootOf(w, k);
  const out = [root];
  // Each link points to an older series, so the walk costs the size of the family and always ends.
  for (let j = w.franchises.get('child', root) - 1, newer = Infinity; j >= 0 && j < newer; j = w.franchises.get('sibling', j) - 1) {
    out.push(j);
    newer = j;
  }
  return out;
}

/** A universe lives while any series in it does: a dead head can still have a thriving spin-off (§9.6). */
export function universeAlive(w: { readonly franchises: Read }, k: number): boolean {
  return familyOf(w, k).some((m) => w.franchises.get('alive', m) !== 0);
}

/** The one write that puts a new series under the head of a universe. */
export function joinFamily(d: WorldDraft, child: number, root: number): void {
  d.franchises.set('parent', child, root + 1);
  d.franchises.set('sibling', child, d.franchises.get('child', root));
  d.franchises.set('child', root, child + 1);
}

/** The one write of a series' memory (§9.5): how a film was liked, against what is typical now, joins what its audience carries. */
export function remember(d: WorldDraft, k: number, audience: number): void {
  const typical = (d.field('norms') ?? DOC_NORMS).audience;
  setSeriesMeter(d, k, 'affection', MEMORY_KEEP * (d.franchises.get('affection', k) + audience - typical));
}

/** How much of a series is still in people's minds this long after its last film: 1 just after it, fading smoothly. */
function remembered(w: SeriesReads, m: number, release: number): number {
  const t = traitsOf(w.seed, m);
  const years = Math.max(0, release - w.films.get('release', w.franchises.get('last', m) - 1)) / 4;
  return recordWeight(years, t) / recordWeight(0, t);
}

/**
 * What a film of `k` coming out at `release` inherits (§9.5–§9.6). `sibling` is the newest main film out by then of a
 * series in the universe not in `aside`, or -1. `wear` is how far the audience has tired, in audience points, 0 or less:
 * the series' own older films in full, and a share of each other series' in the universe, so a weak run tires the whole
 * universe and its own series most. Each series' shortfall counts on its own: another's good run cannot cancel it.
 */
function inherited(w: SeriesReads, k: number, release: number, aside: readonly number[]): { sibling: number; wear: number } {
  let sibling = -1;
  let wear = Math.min(0, w.franchises.get('affection', k));
  for (const m of familyOf(w, k)) {
    const film = w.franchises.get('last', m) - 1;
    if (film < 0 || w.films.get('stage', film) !== STAGE.released || w.films.get('release', film) > release) continue;
    // Most series carry no shortfall, and working out how well one is remembered costs more than asking that first.
    if (m !== k && w.franchises.get('affection', m) < 0) wear += FAMILY_TRUST * w.franchises.get('affection', m) * remembered(w, m, release);
    if (!aside.includes(m) && (sibling < 0 || w.films.get('release', film) > w.films.get('release', sibling))) sibling = film;
  }
  return { sibling, wear };
}

/** How far the audience of a film of `k` has tired: 0 or less (see `inherited`). */
export function seriesWear(w: SeriesReads, k: number, release: number): number {
  return inherited(w, k, release, [k]).wear;
}

/** The previous main film's best-reviewed supporting part, whose character could carry a film; -1 when there is none. */
export function standoutRow(w: { readonly franchises: Read; readonly films: Read; readonly cast: Read }, k: number): number {
  const last = w.franchises.get('last', k) - 1;
  if (last < 0) return -1;
  const from = w.films.get('cast0', last);
  let best = -1;
  for (let row = from; row < from + w.films.get('castN', last); row++) {
    if (w.cast.get('person', row) < 0 || w.cast.get('billing', row) !== 1) continue;
    if (best < 0 || w.cast.get('notices', row) > w.cast.get('notices', best)) best = row;
  }
  return best;
}

/** A series' personality: drawn from the world seed and the series, so nothing needs saving. */
export function traitsOf(seed: number, k: number): SeriesTraits {
  return drawTraits(stream(seed, Purpose.series, k));
}

export interface NextFilm {
  /** This film's number in the series. */
  readonly installment: number;
  /** The quarter it comes out, or is expected to. */
  readonly release: number;
  /** What of the money reaches the screen. */
  readonly budget: number;
  /** Who leads it; −1 when nobody from the series can. */
  readonly lead: number;
  readonly spinoff: boolean;
  /** The film itself, once it exists: it gets its own wobble around the series' line. */
  readonly film?: number;
  /** The other series of the universe whose leads are in it: a team-up (§9.6). */
  readonly team?: readonly number[];
  /** The film before it when that one is still to come (a forecast further down the line): its record is read from it. */
  readonly before?: Expected;
}

/** What a film still to come is expected to do: the record the film after it would be read from. */
interface Expected {
  readonly installment: number;
  readonly release: number;
  /** Its expected opening, $M, at the share of the audience a typical release gets. */
  readonly opening: number;
  readonly audience: number;
  readonly budget: number;
}

/**
 * The opening the series' record points to, and how much that counts. Undefined when there is no record.
 * Attendance carries over: what the last film drew, bent by how much its audience liked it against what
 * is typical in this world, the series' glow at this number, and the wait.
 */
export function seriesPull(w: SeriesReads, k: number, next: NextFilm): { record: number; weight: number } | undefined {
  const team = next.team ?? [];
  const own = ownPull(w, k, next, [k, ...team]);
  if (!own || !team.length) return own;
  const records = [own.record];
  for (const m of team) {
    const theirs = ownPull(w, m, { installment: w.franchises.get('installments', m) + 1, release: next.release, budget: next.budget, lead: availableLead(w, m), spinoff: false }, [k, ...team]);
    if (!theirs) continue;
    // A series nobody has seen in years brings fewer of its people: its record counts as far as it is still remembered.
    records.push(theirs.record * remembered(w, m, next.release));
  }
  // The biggest following counts whole. Each one after it adds less, because many of its people are already coming.
  records.sort((a, b) => b - a);
  return { record: records.reduce((sum, x, i) => sum + x * FAMILY_OVERLAP ** i, 0), weight: own.weight };
}

/** The series' last film as the record the next one is read from: what it did, in the shape of a film still to come. */
function lastRecord(w: SeriesReads, last: number, next: NextFilm): Expected {
  const liked = w.films.get('audience', last);
  return {
    installment: next.installment - 1,
    release: w.films.get('release', last),
    // A save from before openings were kept: read one back from the run.
    opening: w.films.get('opening', last) || w.films.get('gross', last) / legsFor(liked, liked),
    audience: liked,
    budget: w.films.get('budget', last) - w.films.get('extraPay', last),
  };
}

/** One series' own pull. `aside` are the series in the film itself: they cannot crowd it. */
function ownPull(w: SeriesReads, k: number, next: NextFilm, aside: readonly number[]): { record: number; weight: number } | undefined {
  const last = w.franchises.get('last', k) - 1;
  if (last < 0 || last === next.film || w.films.get('stage', last) !== STAGE.released) return undefined;
  const t = traitsOf(w.seed, k);
  const r = next.film === undefined ? null : stream(w.seed, Purpose.series, k, next.film);
  // A film further down the line reads its record from the one before it, as that one is expected to do.
  const prior = next.before ?? lastRecord(w, last, next);
  const years = Math.max(0, next.release - prior.release) / 4;
  const liked = prior.audience;
  const typical = (w.norms ?? DOC_NORMS).audience;
  const lastBudget = Math.max(0.01, prior.budget);
  let glow = sequelPull(next.installment, t, r ? r.uniform(-1, 1) : 0) + spacingPull(years, t, r ? r.uniform(-1, 1) : 0);
  // A universe shares its audience (§9.6): another of its films just before this one crowds it, and how that film
  // was liked moves this opening a little. Both fade smoothly; neither is a threshold.
  const { sibling, wear } = inherited(w, k, next.release, aside);
  const since = sibling < 0 ? Infinity : (next.release - w.films.get('release', sibling)) / 4;
  if (since < years) glow += FAMILY_RUSH * Math.min(0, spacingPull(since, t));
  const trust = sibling < 0 ? 0 : FAMILY_TRUST * (w.films.get('audience', sibling) - typical);
  // A much cheaper film is a smaller film: it cannot open on the audience of a far bigger one.
  const size = Math.pow(Math.min(1, next.budget / lastBudget), 0.7);
  // The table measures each number against a fresh film, so the step from the last film is the ratio of the two.
  // Stacking them would compound the glow with every sequel.
  const step = Math.max(0.1, 1 + glow / 100) / Math.max(0.1, 1 + sequelPull(prior.installment, t) / 100);
  // The last film's reception moves the opening both ways. An older weak run still weighs on it until better films outlast it.
  const record = prior.opening * step * Math.exp(0.018 * (liked - typical + trust + wear)) * size;
  // Without the face people came for, the record counts for less, the more the series needed them.
  const face = next.spinoff ? 0.6 : next.lead === w.franchises.get('lead', k) ? 1 : 1 - clamp(w.franchises.get('indisp', k), 0, 100) / 200;
  return { record, weight: recordWeight(years, t) * face };
}

/** The series lead, if they are still there to be asked. */
export function availableLead(w: { readonly franchises: Read; readonly people: Read }, k: number): number {
  const who = w.franchises.get('lead', k);
  return who >= 0 && (w.people.get('flags', who) & (FLAG.alive | FLAG.retired)) === FLAG.alive ? who : -1;
}

/** The other series of a universe that could send their lead into the head's next film: alive, seen, and with a face of their own. */
export function crossoverMembers(w: { readonly franchises: Read; readonly films: Read; readonly people: Read }, k: number): number[] {
  if (w.franchises.get('parent', k)) return [];
  const faces = new Set([w.franchises.get('lead', k)]);
  return familyOf(w, k).slice(1).filter((m) => {
    const last = w.franchises.get('last', m) - 1;
    const who = availableLead(w, m);
    if (!w.franchises.get('alive', m) || last < 0 || w.films.get('stage', last) !== STAGE.released || who < 0 || faces.has(who)) return false;
    faces.add(who);
    return true;
  });
}

/** Who led this film as its own series' face: its first lead who is not visiting from another series; -1 when none. */
function faceOf(w: { readonly films: Read; readonly cast: Read }, film: number): number {
  const from = w.films.get('cast0', film);
  for (let row = from; row < from + w.films.get('castN', film); row++) {
    if (w.cast.get('person', row) >= 0 && w.cast.get('billing', row) === 0 && !(w.cast.get('flags', row) & CAST_FLAGS.crossover)) return w.cast.get('person', row);
  }
  return -1;
}

/**
 * What this year's sequels kept of the films before them (§9.5), `films` being every film out this year, added to the
 * sums so far (`was`) once those have faded to `keep` of themselves: how many sequels' stars still worked and how many
 * came back, and the sums for how much of the last film's distance from the typical audience score the next one kept.
 */
export function sequelNorms(w: { readonly franchises: Read; readonly films: Read; readonly cast: Read; readonly people: Read }, films: readonly number[], typical: number, was: Norms['sequels'], keep: number): Norms['sequels'] {
  const fade = (m?: { readonly asked: number; readonly back: number; readonly xy: number; readonly xx: number }) => ({ asked: keep * (m?.asked ?? 0), back: keep * (m?.back ?? 0), xy: keep * (m?.xy ?? 0), xx: keep * (m?.xx ?? 0) });
  const sums = { film: fade(was?.film), show: fade(was?.show) };
  for (const film of films) {
    const k = w.films.get('franchise', film);
    if (k < 0 || w.films.get('honours', film) & FILM_FLAGS.spinoff || w.franchises.get('last', k) - 1 !== film) continue;
    const prev = w.franchises.get('prev', k) - 1;
    if (prev < 0) continue;
    const m = sums[KINDS[w.films.get('kind', film)] === 'tv' ? 'show' : 'film'];
    const x = w.films.get('audience', prev) - typical;
    m.xy += x * (w.films.get('audience', film) - typical);
    m.xx += x * x;
    const face = faceOf(w, prev);
    if (face < 0 || (w.people.get('flags', face) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    m.asked++;
    if (ledFilm(w, film, face)) m.back++;
  }
  return sums;
}

/**
 * What a sequel of this medium can expect to keep of the film before it (§9.5): how often the star comes back, and the
 * share of how far that film was liked from typical that carries over. Before a world has seen any, the star is
 * expected back and half carries.
 */
function sequelKept(norms: Norms | null, show: boolean): { back: number; carry: number } {
  const m = norms?.sequels?.[show ? 'show' : 'film'];
  return { back: m && m.asked > 0 ? m.back / m.asked : 1, carry: m && m.xx > 0 ? m.xy / m.xx : 0.5 };
}

/** Whether `who` led this film as its own series' face: a visitor to someone else's film does not count. */
function ledFilm(w: { readonly films: Read; readonly cast: Read }, film: number, who: number): boolean {
  const from = w.films.get('cast0', film);
  for (let row = from; row < from + w.films.get('castN', film); row++) {
    if (w.cast.get('person', row) === who && w.cast.get('billing', row) === 0 && !(w.cast.get('flags', row) & CAST_FLAGS.crossover)) return true;
  }
  return false;
}

/**
 * The series of this one's universe whose face `who` is, other than the head; -1 when none. A series can take a new
 * lead while its old one is away shooting the team-up, so the leads of its latest main films, and of its first, still count.
 */
function seriesLedBy(w: { readonly franchises: Read; readonly films: Read; readonly cast: Read }, k: number, who: number): number {
  const subs = familyOf(w, k).slice(1);
  const now = subs.find((m) => w.franchises.get('lead', m) === who);
  if (now !== undefined) return now;
  return subs.find((m) => [w.franchises.get('last', m) - 1, w.franchises.get('prev', m) - 1, w.franchises.get('first', m)].some((film) => film >= 0 && ledFilm(w, film, who))) ?? -1;
}

/** The series whose leads signed on to this film from elsewhere in its universe. */
export function teamOf(w: { readonly franchises: Read; readonly films: Read; readonly cast: Read }, film: number): number[] {
  const k = w.films.get('franchise', film);
  const out: number[] = [];
  const from = w.films.get('cast0', film);
  for (let row = from; k >= 0 && row < from + w.films.get('castN', film); row++) {
    const who = w.cast.get('person', row);
    if (who < 0 || !(w.cast.get('flags', row) & CAST_FLAGS.crossover)) continue;
    const m = seriesLedBy(w, k, who);
    if (m >= 0) out.push(m);
  }
  return out;
}

/** How a series lead's price follows their series (part-06 §6.4): the more it needs them, the further it moves with its margin. */
function holdOn(w: Pick<SeriesReads, 'franchises' | 'films' | 'studios'>, k: number, studio: number): number {
  return seriesBacking(w, k, studio) ** (w.franchises.get('indisp', k) / 100);
}

/** A film greenlit now comes out in about six quarters: what its forecast reads, and how far off its money is. */
export const SEQUEL_LEAD = 6;

export interface Forecast extends Expected {
  /** The studio's expected return on production plus marketing. */
  readonly roi: number;
  /** The expected opening against an original of the same size: above 1, the series is worth something. */
  readonly edge: number;
  /** Production plus marketing, plus what a team-up's visiting leads ask on top. */
  readonly cost: number;
  /** The money the studio expects to make: its return over everything it spends. */
  readonly profit: number;
  /** What the visiting leads are expected to ask in all. */
  readonly visitors: number;
  /** The gross it is expected to take, $M. */
  readonly gross: number;
}

/**
 * What the series' next film is expected to do for `studio` (§9.5); or, given `before`, the forecast of a film still to
 * come, the one after it: read from what that one is expected to do as the next film is read from the last one, so each
 * film further down the line opens partly on its own money and keeps only part of how the one before it was liked.
 */
export function forecastSequel(w: SeriesReads, k: number, studio: number, budget: number, team: readonly number[] = [], before?: Forecast): Forecast {
  const tend = studioTendencies(w.seed, w.studios, studio);
  const lead = availableLead(w, k);
  const p = w.people;
  const standingOf = (i: number) => ({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
  // Each visiting lead is one more name on the poster, and one more fee past the usual cast.
  const faces = team.map((m) => availableLead(w, m));
  const visitors = team.reduce((sum, m, n) => sum + fee('lead', budget, standingScore(standingOf(faces[n]!)) / 100, 0) * holdOn(w, m, studio), 0);
  const demand = w.genreHeat[w.franchises.get('genre', k)] ?? 50;
  const mkt = calculateMarketingShare(budget, tend.marketingPush);
  // A sequel inherits its series' medium (market.ts nextFilm), so its forecast does too.
  const last = w.franchises.get('last', k) - 1;
  // Tech (game/tech.ts): the forecast reads the studio's own levels — its production
  // tech scales the effective budget, its marketing tech the effective share against
  // it, its distribution tech the rights share. The cash cost below stays nominal.
  const prodFactor = techFactor(w.studios.get('techProd', studio), budget);
  const mktFactor = techFactor(w.studios.get('techMkt', studio), budget);
  const installment = before ? before.installment + 1 : w.franchises.get('installments', k) + 1;
  // A show's next season comes about a year after the last; a film waits for its studio's call a year on, then is made.
  const release = before ? before.release + (isShow(w, k) ? 4 : 4 + SEQUEL_LEAD) : w.q + SEQUEL_LEAD;
  const inputs = { budget, effBudget: budget * prodFactor, effMarketingShare: mkt * mktFactor / prodFactor, starPower: lead >= 0 ? starPower(standingOf(lead)) : 30, demand, isAnimation: last >= 0 && w.films.get('animation', last) === 1 };
  // The opening if `face` leads it: their own draw and the series' record with them, or without the face people came for.
  const openWith = (face: number): number => {
    const star = face >= 0 ? starPower(standingOf(face)) : 30;
    const draw = faces.length ? drawWithMoreNames(star, faces.map((i) => ({ star: starPower(standingOf(i)), weight: 1 })), w.norms?.star) : star;
    const series = seriesPull(w, k, { installment, release, budget, lead: face, spinoff: false, team, before });
    return expectedOpening({ ...inputs, starPower: draw, series }, mkt);
  };
  // The face may be busy or say no (market.ts casting): the studio expects them back as often as faces in this world come back.
  const kept = sequelKept(w.norms, isShow(w, k));
  const back = lead < 0 ? 0 : kept.back;
  const open = back * (back > 0 ? openWith(lead) : 0) + (1 - back) * (back < 1 ? openWith(-1) : 0);
  const typical = (w.norms ?? DOC_NORMS).audience;
  // A new script, director and cast: only part of how far the last film's audience stood from typical carries to this one.
  // A score stays a score: however far a measured carry reaches, it is read on the 0–100 scale a release gives.
  const audience = clamp(typical + kept.carry * ((before ? before.audience : w.franchises.get('audience', k)) - typical), 0, 100);
  const legs = expectedLegs(audience, audience + 0.5 * (demand - 50));
  // Its date is not set yet: it expects the share of the audience the typical release gets (§8.6).
  const opening = open * (w.norms?.window ?? 1);
  const gross = opening * legs;
  const rights = calculateRightsShare(budget, tend.distributionLeverage, legs, 0, techRightsBonus(w.studios.get('techDist', studio), budget));
  const cost = budget * (1 + mkt) + visitors;
  const roi = (rights * gross) / cost;
  return { roi, edge: open / expectedOpening(inputs, mkt), cost, profit: (roi - 1) * cost, visitors, gross, audience, installment, release, opening, budget };
}

/**
 * Whether a studio would make the head's next film a team-up (§9.6): it adds visiting leads one at a time, strongest
 * first, while each one raises the money it expects to make. An empty team means a film on its own earns more.
 */
export function pickTeam(w: SeriesReads, k: number, studio: number, budget: number): { team: number[]; ranked: number[]; forecast: Forecast } {
  let best = forecastSequel(w, k, studio, budget);
  const team: number[] = [];
  const alone = crossoverMembers(w, k)
    .map((m) => ({ m, profit: forecastSequel(w, k, studio, budget, [m]).profit }))
    .sort((a, b) => b.profit - a.profit);
  for (const { m } of alone) {
    const next = forecastSequel(w, k, studio, budget, [...team, m]);
    if (next.profit > best.profit) { best = next; team.push(m); }
  }
  return { team, ranked: alone.map((x) => x.m), forecast: best };
}

/**
 * The one reading of a series' margin trend (§9.5): its last main film against the one before, or a first film
 * against the studio's usual return. 1 when there is nothing to compare.
 */
export function seriesBacking(w: Pick<SeriesReads, 'franchises' | 'films' | 'studios'>, k: number, studio: number): number {
  const last = w.franchises.get('last', k) - 1;
  if (last < 0) return 1;
  const prev = w.franchises.get('prev', k) - 1;
  const base = prev >= 0 ? w.films.get('roi', prev) : w.studios.get('usualRoi', studio);
  const usual = w.studios.get('usualResult', studio);
  if (base <= 0 || usual <= 0) return 1;
  return trendBacking(w.films.get('roi', last) / base, Math.abs(w.films.get('profit', last)) / usual);
}

/**
 * What the series lead asks for this part, as a multiple of the usual fee: the more the series needs them
 * (Indispensability, part-06 §6.4), the further their price follows the trend. 1 for anyone else, and for you
 * (`me`) on a film you pay for: there is nobody to ask. The ask falling with the trend is inferred; the research found no source for it.
 */
export function leadAsk(w: Pick<SeriesReads, 'franchises' | 'films' | 'studios'> & { readonly cast: Read }, castRow: number, who: number, me: number): number {
  const film = w.cast.get('film', castRow);
  let k = w.films.get('franchise', film);
  // A visitor to a team-up asks on the strength of the series they lead.
  if (k >= 0 && w.cast.get('flags', castRow) & CAST_FLAGS.crossover) k = seriesLedBy(w, k, who);
  const visiting = (w.cast.get('flags', castRow) & CAST_FLAGS.crossover) !== 0;
  if (k < 0 || w.cast.get('billing', castRow) !== 0 || (w.films.get('honours', film) & FILM_FLAGS.spinoff) !== 0 || (!visiting && w.franchises.get('lead', k) !== who)) return 1;
  if (who === me && paidYourself(w.films.get('honours', film))) return 1;
  return holdOn(w, k, w.films.get('studio', film));
}

