/**
 * design/open-calendar-redesign.md §15.5a (studio goals), read off the world: a studio's goal mix now, how a film's
 * outcome leans it (studio/goals.ts), and how it is doing at what it is in the business for, which its greenlight,
 * its board and its owner read (`goalVerdict`).
 */
import { KINDS } from '../actor/ambition.ts';
import { GENRES } from '../actor/persona.ts';
import type { Norms } from '../actor/standing.ts';
type GoalNorms = NonNullable<Norms['goals']>;
import { isOpen } from '../studio/companies.ts';
import { GOALS, goalLean, goalScores, goalWeights, type Outcome } from '../studio/goals.ts';
import { STUDIO_KINDS } from '../studio/studios.ts';
import { cultureOf, GOAL_DRAWS, type CultureReads } from '../studio/tendencies.ts';
import type { WorldDraft } from './draft.ts';
import { USUAL_BLEND } from './production.ts';

/** A company's goal mix now: its kind's, moved by its culture (studio/goals.ts goalWeights). */
export function goalsOf(seed: number, studios: CultureReads, st: number): number[] {
  return goalWeights(studios.get('kind', st), cultureOf(seed, studios, st).slice(GOAL_DRAWS));
}

/** How much more than the typical studio of its kind `st` makes of a film that comes out like `o` (studio/goals.ts goalLean). */
export function leanOf(w: WorldDraft, seed: number, st: number, o: Outcome): number {
  return leanFrom(w, seed, st, goalScores(w.field('norms'), o));
}

/** The same, from a film's scores on each goal (studio/goals.ts goalScores). */
export function leanFrom(w: WorldDraft, seed: number, st: number, scores: readonly number[]): number {
  const typical = w.field('norms')?.goals?.mean[STUDIO_KINDS[w.studios.get('kind', st)]?.key ?? ''];
  return goalLean(goalsOf(seed, w.studios, st), typical, scores);
}

/**
 * How company `st` is doing by `judge`'s goals (its own unless an owner is asking), −1 to 1: its films' usual return
 * against `bar`, what money costs or what it should earn; and its Prestige (against the spread of reviews) and how far
 * its films usually reach and carry series, each against the usual record of studios of its kind, what its peers
 * make of the same business. Each is weighed by what the judge is in the business for. No release yet reads as 0.
 */
export function goalVerdict(w: WorldDraft, seed: number, st: number, bar: number, judge = st): number {
  const s = w.studios;
  const roi = s.get('usualRoi', st);
  if (roi === 0) return 0;
  const goals = goalsOf(seed, s, judge);
  const g = w.field('norms')?.goals;
  const peers = g?.records[STUDIO_KINDS[s.get('kind', st)]?.key ?? ''] ?? [0, 0, 0];
  const records = [
    Math.tanh(2 * (roi - bar)),
    g && g.critic > 0 ? Math.tanh((s.get('prestige', st) - (peers[0] ?? 0)) / g.critic) : 0,
    Math.tanh(s.get('usualReach', st) - (peers[1] ?? 0)),
    Math.tanh(s.get('usualSeries', st) - (peers[2] ?? 0)),
  ];
  return records.reduce((sum, r, k) => sum + r * (goals[k] ?? 0), 0);
}

/**
 * A release moves what the studio's films usually reach and carry (the one write of usualReach and usualSeries): its
 * scores on those goals (studio/goals.ts goalScores), blended as its usual return is (production.ts USUAL_BLEND).
 */
export function recordGoals(d: WorldDraft, studio: number, o: Outcome): void {
  const z = goalScores(d.field('norms'), o);
  for (const [col, g] of [['usualReach', 2], ['usualSeries', 3]] as const) {
    const usual = d.studios.get(col, studio);
    d.studios.set(col, studio, usual + USUAL_BLEND * ((z[g] ?? 0) - usual));
  }
}

/**
 * What the goals read, measured from this year's releases (`films`) and moved `blend` of the way from last year's
 * (`was`), as every norm is (yearly.ts): how widely reviews and grosses spread, how many releases carry a series,
 * the typical studio's goal mix, and what each film kind and each genre usually scores on each goal. A kind or genre
 * with no release this year keeps what it had. Nothing with fewer than two releases.
 */
export function measureGoals(d: WorldDraft, seed: number, films: readonly number[], blend: number): GoalNorms | undefined {
  const norms = d.field('norms');
  const was = norms?.goals;
  if (!norms || films.length < 2) return was;
  const f = d.films;
  const move = (a: number | undefined, b: number): number => (a === undefined ? b : a + blend * (b - a));
  const critics = films.map((film) => f.get('critic', film));
  const grosses = films.filter((film) => f.get('gross', film) > 0).map((film) => Math.log(f.get('gross', film)));
  const series = films.filter((film) => f.get('franchise', film) >= 0).length / films.length;
  const [, criticSpread] = meanSpread(critics);
  const [grossMean, grossSpread] = meanSpread(grosses);
  const scales = {
    critic: move(was?.critic, criticSpread), gross: move(was?.gross, grossMean), grossSpread: move(was?.grossSpread, grossSpread),
    series: move(was?.series, series), ...typicalGoals(d, seed), kinds: {}, genres: [],
  };
  const read = { ...norms, goals: scales };
  const kinds = new Map<string, number[][]>();
  const genres = new Map<number, number[][]>();
  for (const film of films) {
    const z = goalScores(read, { roi: f.get('roi', film), critic: f.get('critic', film), gross: f.get('gross', film), audience: f.get('audience', film), series: f.get('franchise', film) >= 0 });
    const kind = KINDS[f.get('kind', film)] ?? 'studio';
    if (!kinds.has(kind)) kinds.set(kind, []);
    kinds.get(kind)!.push(z);
    const genre = f.get('genre', film);
    if (!genres.has(genre)) genres.set(genre, []);
    genres.get(genre)!.push(z);
  }
  const seenKinds = groupMeans(kinds);
  const seenGenres = groupMeans(genres);
  const mix = (old: readonly number[] | undefined, seen: readonly number[] | undefined): number[] =>
    GOALS.map((_, g) => (seen ? move(old?.[g], seen[g] ?? 0) : old?.[g] ?? 0));
  const kindKeys = new Set([...Object.keys(was?.kinds ?? {}), ...kinds.keys()]);
  return {
    ...scales,
    kinds: Object.fromEntries([...kindKeys].map((k) => [k, mix(was?.kinds[k], seenKinds.get(k))])),
    genres: GENRES.map((_, g) => mix(was?.genres[g], seenGenres.get(g))),
  };
}

/**
 * What each group's films (a kind's, a genre's) usually score on each goal, read as far as their number bears out: a
 * group's mean is drawn toward typical by how much of it the year's luck could explain. The spread of films within
 * a group is luck; how much the groups' means spread past what that luck alone would give is real difference. With
 * few films, or groups no more different than luck makes them, a group reads as typical (empirical Bayes).
 */
function groupMeans<K>(groups: ReadonlyMap<K, readonly (readonly number[])[]>): Map<K, number[]> {
  const out = new Map<K, number[]>([...groups.keys()].map((k) => [k, [0, 0, 0, 0]]));
  for (let g = 0; g < GOALS.length; g++) {
    const stats = [...groups].map(([k, zs]) => {
      const [mean, spread] = meanSpread(zs.map((z) => z[g] ?? 0));
      return { k, mean, n: zs.length, within: spread * spread };
    });
    const pooled = stats.filter((x) => x.n > 1);
    const within = pooled.length ? pooled.reduce((t, x) => t + x.within * (x.n - 1), 0) / Math.max(1, pooled.reduce((t, x) => t + x.n - 1, 0)) : 0;
    const [, between] = meanSpread(stats.map((x) => x.mean));
    const luck = stats.reduce((t, x) => t + within / x.n, 0) / Math.max(1, stats.length);
    const real = Math.max(0, between * between - luck);
    for (const x of stats) out.get(x.k)![g] = real > 0 ? x.mean * real / (real + within / x.n) : 0;
  }
  return out;
}

/** The mean and the spread of a sample; 0 spread with fewer than two. */
function meanSpread(xs: readonly number[]): [number, number] {
  const n = xs.length;
  if (!n) return [0, 0];
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  return [mean, n < 2 ? 0 : Math.sqrt(xs.reduce((t, x) => t + (x - mean) ** 2, 0) / (n - 1))];
}

/**
 * Each kind's typical goal mix, over its open companies, and its usual records past money (Prestige, usualReach,
 * usualSeries), over those that have released a film: what a board measures its own studio against.
 */
function typicalGoals(d: WorldDraft, seed: number): Pick<GoalNorms, 'mean' | 'records'> {
  const s = d.studios;
  const sums = new Map<string, { goals: number[]; n: number; records: number[]; m: number }>();
  for (let st = 0; st < s.size; st++) {
    const key = STUDIO_KINDS[s.get('kind', st)]?.key;
    if (!key || !isOpen(s, st)) continue;
    const at = sums.get(key) ?? sums.set(key, { goals: [0, 0, 0, 0], n: 0, records: [0, 0, 0], m: 0 }).get(key)!;
    goalsOf(seed, s, st).forEach((w, g) => { at.goals[g] = (at.goals[g] ?? 0) + w; });
    at.n++;
    if (s.get('usualRoi', st) === 0) continue;
    (['prestige', 'usualReach', 'usualSeries'] as const).forEach((col, k) => { at.records[k] = (at.records[k] ?? 0) + s.get(col, st); });
    at.m++;
  }
  const by = (pick: (x: { goals: number[]; n: number; records: number[]; m: number }) => number[] | null) =>
    Object.fromEntries([...sums].flatMap(([key, x]) => { const v = pick(x); return v ? [[key, v]] : []; }));
  return {
    mean: by(({ goals, n }) => goals.map((x) => x / n)),
    records: by(({ records, m }) => (m ? records.map((x) => x / m) : null)),
  };
}

/**
 * How much more than the typical studio of its kind `st` makes of series `k` (studio/goals.ts goalLean): a series
 * film, as its last one came out, liked as the series now is. 0 for a series with no film out yet.
 */
export function seriesLean(d: WorldDraft, seed: number, k: number, st: number): number {
  const last = d.franchises.get('last', k) - 1;
  if (last < 0) return 0;
  const f = d.films;
  return leanOf(d, seed, st, { roi: f.get('roi', last), critic: f.get('critic', last), gross: f.get('gross', last), audience: d.franchises.get('audience', k), series: true });
}
