/**
 * design/studio-economy-plan.md §5 — how we know the world works: record a whole game year by
 * year, then read the lines for shapes (runaway, concentration, collapse, one sudden lurch) and
 * count which kinds of thing both rise and fall. It only reads the world, never changes it.
 */
import { standingScore } from '../actor/standing.ts';
import { STUDIO_KINDS } from '../studio/studios.ts';
import { isOpen, topOwner } from '../studio/companies.ts';
import { Company } from './company.ts';
import { FLAG, ROLE, yearOf, type World } from './world.ts';

export type Sample = Readonly<Record<string, number>>;
export interface YearSample { readonly year: number; readonly values: Sample }
/** For one kind of thing: how many were watched long enough, and how many of those moved. */
export interface Movement { readonly watched: number; readonly rose: number; readonly fell: number; readonly both: number }
export interface Trend { readonly years: readonly YearSample[]; readonly movement: Readonly<Record<string, Movement>> }

const TIERS = [['micro', 7], ['low', 19], ['mid', 42], ['upper', 100], ['tentpole', Infinity]] as const;
/** The 0–100 scores of people who work, followed for creep. */
const SCORES = ['actor_craft', 'actor_gift', 'actor_heat', 'actor_prestige', 'actor_affection', 'actor_recognition', 'director_craft', 'writer_craft'] as const;
/**
 * Every average 0–100 score that must not creep: people's and films'. Only averages are judged. A few
 * far above or below the rest are wanted, so the top-end lines are recorded but never fail a run.
 */
export const SCORE_LINES: readonly string[] = [
  ...SCORES.map((k) => `${k}_mean`), 'film_script_mean', 'film_quality_mean', 'film_critic_mean', 'film_audience_mean', 'genre_demand_mean',
];
/** How far, in points of 100, a score may drift one way before the drift is creep. Swings are free. */
const CREEP_LIMIT = 5;
/** How studios fail and are saved (part-08 §8.2): counted per year, so a world that bleeds studios shows. */
const STUDIO_FATE_EVENTS: ReadonlySet<string> = new Set(['studio_borrowed', 'debt_renegotiated', 'debt_repossessed', 'company_rescued', 'studio_bankrupt', 'studio_insolvent', 'company_founded', 'film_sold', 'company_offered']);
/** A thing counts as watched after this many yearly samples. */
const WATCH_YEARS = 10;

interface Track { low: number; high: number; seen: number; rose: boolean; fell: boolean }

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const quantile = (sorted: readonly number[], f: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * f))] ?? 0;

/** Feed it the world after every advance; it samples once for each year that has closed. */
export class TrendRecorder {
  private readonly years: YearSample[] = [];
  private readonly tracks = new Map<string, Map<number, Track>>();
  private seen = 0;
  private year: number;
  private releases: { roi: number; profit: number; gross: number; budget: number; studio: number; script: number; quality: number; critic: number; audience: number; sequel: boolean; parts: number }[] = [];
  private lastTop: ReadonlySet<number> | null = null;
  /** This year's count of each studio-fate event (STUDIO_FATE_EVENTS). */
  private readonly fates = new Map<string, number>();

  constructor(start: World) {
    this.year = yearOf(start.q);
    this.seen = start.log.size;
  }

  /** How many years are recorded. Cheap to ask after every advance, unlike `result()`. */
  get recorded(): number {
    return this.years.length;
  }

  observe(w: World): void {
    for (const e of w.log.since(this.seen)) {
      if (STUDIO_FATE_EVENTS.has(e.kind)) this.fates.set(e.kind, (this.fates.get(e.kind) ?? 0) + 1);
      if (e.kind !== 'released' || e.data.selfFinanced) continue;
      const film = e.data.film as number;
      this.releases.push({
        roi: w.films.get('roi', film), profit: e.data.profit as number, gross: w.films.get('gross', film), budget: w.films.get('budget', film), studio: e.data.studio as number,
        script: w.films.get('script', film), quality: e.data.quality as number, critic: e.data.critic as number, audience: e.data.audience as number,
        sequel: (e.data.franchise as number) >= 0, parts: (e.data.cast as number[][]).length,
      });
    }
    this.seen = w.log.size;
    const now = yearOf(w.q);
    if (now <= this.year) return;
    this.years.push({ year: this.year, values: this.sample(w) });
    this.year = now;
    this.releases = [];
    this.fates.clear();
  }

  result(): Trend {
    const movement: Record<string, Movement> = {};
    for (const [key, map] of this.tracks) {
      const watched = [...map.values()].filter((t) => t.seen >= WATCH_YEARS);
      movement[key] = { watched: watched.length, rose: watched.filter((t) => t.rose).length, fell: watched.filter((t) => t.fell).length, both: watched.filter((t) => t.rose && t.fell).length };
    }
    return { years: this.years, movement };
  }

  /** Rising is climbing `step` above your lowest point so far; falling is dropping `step` below your highest. */
  private track(key: string, id: number, value: number, step: number): void {
    let map = this.tracks.get(key);
    if (!map) this.tracks.set(key, (map = new Map()));
    const t = map.get(id);
    if (!t) { map.set(id, { low: value, high: value, seen: 1, rose: false, fell: false }); return; }
    t.seen++;
    t.low = Math.min(t.low, value);
    t.high = Math.max(t.high, value);
    if (value - t.low >= step) t.rose = true;
    if (t.high - value >= step) t.fell = true;
  }

  private sample(w: World): Sample {
    const v: Record<string, number> = {};
    const r = this.releases;
    v.films = r.length;
    for (const [tier, hi] of TIERS) {
      const lo = TIERS[TIERS.findIndex((t) => t[0] === tier) - 1]?.[1] ?? 0;
      const mine = r.filter((x) => x.budget >= lo && x.budget < hi);
      const rois = mine.map((x) => x.roi).sort((a, b) => a - b);
      v[`${tier}_roi_median`] = quantile(rois, 0.5);
      v[`${tier}_profitable_share`] = mine.length ? mine.filter((x) => x.profit > 0).length / mine.length : 0;
      v[`${tier}_roi_over_2_share`] = mine.length ? mine.filter((x) => x.roi > 2).length / mine.length : 0;
    }

    for (const score of ['script', 'quality', 'critic', 'audience'] as const) v[`film_${score}_mean`] = mean(r.map((x) => x[score]));
    const middle = (xs: typeof r): number => quantile(xs.map((x) => x.budget).sort((a, b) => a - b), 0.5);
    v.budget_median = middle(r);
    // Apart, so a rise shows whether studios spend more or there are only more, later sequels.
    v.budget_median_original = middle(r.filter((x) => !x.sequel));
    v.budget_median_sequel = middle(r.filter((x) => x.sequel));
    v.sequel_share = r.length ? r.filter((x) => x.sequel).length / r.length : 0;

    const s = w.studios;
    const gross = new Array<number>(s.count).fill(0);
    const profit = new Array<number>(s.count).fill(0);
    for (const x of r) if (x.studio >= 0) { gross[x.studio] = (gross[x.studio] as number) + x.gross; profit[x.studio] = (profit[x.studio] as number) + x.profit; }
    STUDIO_KINDS.forEach((kind, k) => {
      const ids = Array.from({ length: s.count }, (_, i) => i).filter((i) => s.get('kind', i) === k && isOpen(s, i));
      v[`${kind.key}_profit_per_studio`] = mean(ids.map((i) => profit[i] as number));
      v[`${kind.key}_cash_per_studio`] = mean(ids.map((i) => s.get('cash', i)));
    });
    const total = gross.reduce((a, b) => a + b, 0);
    const order = gross.map((g, i) => [g, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const top = new Set(order.slice(0, 5).map((x) => x[1]));
    v.top5_gross_share = total > 0 ? order.slice(0, 5).reduce((a, x) => a + x[0], 0) / total : 0;
    v.gross_hhi = total > 0 ? gross.reduce((a, g) => a + (g / total) ** 2, 0) : 0;
    for (const kind of STUDIO_FATE_EVENTS) v[kind] = this.fates.get(kind) ?? 0;
    v.top5_newcomers = this.lastTop ? [...top].filter((i) => !(this.lastTop as ReadonlySet<number>).has(i)).length : 0;
    this.lastTop = top;
    // The same market by who owns it (companies-plan §7): a studio's gross counts for the top of its chain, so a group
    // that owns half the industry reads as one company, as it would to a regulator. And how big the largest chain is.
    const byParent = new Map<number, number>();
    const chain = new Map<number, number>();
    for (let i = 0; i < s.count; i++) {
      const top = topOwner(s, i);
      if (gross[i]) byParent.set(top, (byParent.get(top) ?? 0) + (gross[i] as number));
      if (isOpen(s, i)) chain.set(top, (chain.get(top) ?? 0) + 1);
    }
    const parentGross = [...byParent.values()].sort((a, b) => b - a);
    v.top5_parent_share = total > 0 ? parentGross.slice(0, 5).reduce((a, g) => a + g, 0) / total : 0;
    v.parent_hhi = total > 0 ? parentGross.reduce((a, g) => a + (g / total) ** 2, 0) : 0;
    v.largest_chain = Math.max(0, ...chain.values());
    // A studio's size is its money, not one year's ticket sales, which jump about by chance. A step is half its kind's starting cash.
    for (let i = 0; i < s.count; i++) if (isOpen(s, i)) this.track('studios (cash)', i, s.get('cash', i), 0.5 * (STUDIO_KINDS[s.get('kind', i)]?.startCash ?? 100));
    // The industry's balance sheet (studio-economy-plan §5), to read against real studios: assets are cash in hand and
    // what the libraries will still earn; liabilities are borrowed principal and overdrafts. A real mini-major
    // (Lionsgate, 2023) held about 39% of its assets in films and owed about 31% of them as long-term debt.
    let assets = 0, library = 0, owed = 0, openStudios = 0;
    for (let i = 0; i < s.count; i++) {
      if (!isOpen(s, i)) continue;
      openStudios++;
      const lib = Company.forRow(w, i).libraryValue(w.seed);
      const cash = s.get('cash', i);
      assets += Math.max(0, cash) + lib;
      library += lib;
      owed += Math.max(0, s.get('debt', i)) + Math.max(0, -cash);
    }
    v.open_studios = openStudios;
    v.studio_debt_to_assets = assets > 0 ? owed / assets : 0;
    v.studio_library_share_of_assets = assets > 0 ? library / assets : 0;

    const p = w.people;
    const standings: number[] = [];
    const heats: number[] = [];
    let actors = 0;
    // Heat as it stood before this year's decay: at 100 it had nowhere left to go.
    let atCeiling = 0;
    let directors = 0;
    let writers = 0;
    // Scores of people who work, so a flood of newcomers doesn't hide creep at the top.
    const scores = new Map<string, number[]>(SCORES.map((k) => [k, []]));
    const add = (key: string, x: number): void => { (scores.get(key) as number[]).push(x); };
    for (let i = 0; i < p.count; i++) {
      if ((p.get('flags', i) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
      const role = p.get('role', i);
      const st = standingScore({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
      if (role & ROLE.actor) {
        actors++;
        standings.push(st);
        heats.push(p.get('heat', i));
        if (p.get('heat', i) >= 99.9) atCeiling++;
        // Only people who have worked can be said to wax or wane.
        if (p.get('credits', i) >= 3) {
          this.track('actors (standing)', i, st, 8);
          for (const k of ['craft', 'gift', 'heat', 'prestige', 'affection', 'recognition'] as const) add(`actor_${k}`, p.get(k, i));
        }
      }
      if (role & ROLE.director) {
        directors++;
        if (p.get('dirCredits', i) >= 3) { this.track('directors (prestige)', i, p.get('prestige', i), 8); add('director_craft', p.get('craft', i)); }
      }
      if (role & ROLE.writer) {
        writers++;
        if (p.get('credits', i) >= 3) { this.track('writers (prestige)', i, p.get('prestige', i), 8); add('writer_craft', p.get('craft', i)); }
      }
      if (role & ROLE.producer) this.track('producers and executives (prestige)', i, p.get('prestige', i), 8);
      if (role & ROLE.agent) this.track('agents (clients)', i, p.get('clients', i), 2);
      if (role & ROLE.critic) this.track('critics (prestige)', i, p.get('prestige', i), 8);
    }
    standings.sort((a, b) => a - b);
    for (const [key, xs] of scores) {
      xs.sort((a, b) => a - b);
      v[`${key}_mean`] = mean(xs);
      v[`${key}_p90`] = quantile(xs, 0.9);
    }
    v.actors = actors;
    // Why a meter climbs: more work to go round, or the same few taking it all until they hit the top.
    v.parts_per_actor = actors ? r.reduce((s, x) => s + x.parts, 0) / actors : 0;
    v.heat_ceiling_share = heats.length ? atCeiling / heats.length : 0;
    v.directors = directors;
    v.writers = writers;
    v.standing_p99 = quantile(standings, 0.99);
    v.stars = standings.filter((x) => x >= 60).length;
    v.heat_over_80 = heats.filter((x) => x > 80).length;

    const fr = w.franchises;
    let alive = 0;
    // "Active" counts series with a film or a greenlight in six years; an older one is fading, not shut.
    let active = 0;
    for (let k = 0; k < fr.count; k++) {
      if (!fr.get('alive', k)) continue;
      alive++;
      if (yearOf(w.q) - fr.get('lastYear', k) <= 6) active++;
      this.track('franchises (audience)', k, fr.get('audience', k), 8);
    }
    v.franchises_alive = alive;
    v.franchises_active = active;
    const heat = w.genreHeat;
    heat.forEach((h, g) => this.track('genres (demand)', g, h, 8));
    const hm = mean(heat);
    // Genres compete for the same audience: one rises as others fall, so the average shouldn't only climb.
    v.genre_demand_mean = hm;
    v.genre_demand_spread = Math.sqrt(mean(heat.map((h) => (h - hm) ** 2)));

    const me = w.player.id;
    if (me >= 0) {
      v.player_standing = standingScore({ heat: p.get('heat', me), prestige: p.get('prestige', me), affection: p.get('affection', me), notoriety: p.get('notoriety', me) });
      v.player_cash = p.get('cash', me);
    }
    return v;
  }
}

// ---- reading the lines ------------------------------------------------------------------------

/** How a line starts, ends and moves. The first two years are the world settling in and are left out. */
export interface Shape {
  /** Mean of the first and last ten years. */
  readonly start: number;
  readonly end: number;
  readonly min: number;
  readonly max: number;
  /** -1 always falling, 0 no direction, 1 always rising (Kendall's rank correlation with the year). */
  readonly direction: number;
  /** The share of all the line's movement that falls in its busiest five years, on a smoothed line. */
  readonly burst: number;
}

const SETTLE_YEARS = 2;
const WINDOW = 5;

export function shapeOf(line: readonly number[]): Shape {
  const xs = line.slice(SETTLE_YEARS);
  const edge = Math.max(1, Math.min(10, Math.floor(xs.length / 2)));
  let score = 0;
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) score += Math.sign((xs[j] as number) - (xs[i] as number));
  const pairs = (xs.length * (xs.length - 1)) / 2;
  const smooth = xs.map((_, i) => mean(xs.slice(Math.max(0, i - 2), i + 3)));
  const steps = smooth.slice(1).map((x, i) => Math.abs(x - (smooth[i] as number)));
  const moved = steps.reduce((a, b) => a + b, 0);
  let busiest = 0;
  for (let i = 0; i < steps.length; i++) busiest = Math.max(busiest, steps.slice(i, i + WINDOW).reduce((a, b) => a + b, 0));
  return {
    start: mean(xs.slice(0, edge)), end: mean(xs.slice(-edge)), min: xs.length ? Math.min(...xs) : 0, max: xs.length ? Math.max(...xs) : 0,
    direction: pairs ? score / pairs : 0, burst: moved > 0 ? busiest / moved : 0,
  };
}

/**
 * A line graph as text: one mark a year from the line's lowest to its highest value, then the mean of
 * each decade. For whoever checks the run: it shows a slide, a settling-in and a lurch at a glance.
 */
export function graph(line: readonly number[]): string {
  const xs = line.slice(SETTLE_YEARS);
  if (!xs.length) return '';
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const marks = '▁▂▃▄▅▆▇█';
  const bars = xs.map((x) => marks[hi > lo ? Math.round(((x - lo) / (hi - lo)) * (marks.length - 1)) : 0]).join('');
  const tens: string[] = [];
  for (let i = 0; i < xs.length; i += 10) tens.push(String(Math.round(mean(xs.slice(i, i + 10)) * 100) / 100));
  return `${bars}  [${Math.round(lo * 100) / 100}..${Math.round(hi * 100) / 100}] by decade ${tens.join(' ')}`;
}

export interface Finding { readonly check: string; readonly ok: boolean; readonly detail: string }

/** §5's health checks. They look at shapes, never at a target number. */
export function healthChecks(line: (key: string) => readonly number[]): Finding[] {
  const out: Finding[] = [];
  const f2 = (x: number): string => x.toFixed(x >= 100 ? 0 : 2);
  for (const key of ['films', 'actors', 'directors', 'writers', 'franchises_alive', 'stars']) {
    const s = shapeOf(line(key));
    const ratio = s.start > 0 ? s.end / s.start : 0;
    out.push({ check: `no runaway: ${key}`, ok: ratio >= 0.67 && ratio <= 1.5, detail: `last decade is ${f2(ratio)} times the first (${f2(s.start)} to ${f2(s.end)})` });
    // Only years after the first decade can have collapsed from it; a line still climbing there has not.
    const later = line(key).slice(SETTLE_YEARS + 10);
    const low = later.length ? Math.min(...later) : s.min;
    out.push({ check: `no collapse: ${key}`, ok: low >= 0.5 * s.start, detail: `lowest year after the first decade ${f2(low)}, first decade ${f2(s.start)}` });
  }
  // Stat inflation (or its opposite): the same score should mean the same thing at the end of a game as at the start.
  for (const key of SCORE_LINES) {
    const s = shapeOf(line(key));
    // Only a steady drift one way counts. A line that swings widely, and back, is a world that is alive.
    out.push({ check: `no creep: ${key}`, ok: !(Math.abs(s.direction) > 0.5 && Math.abs(s.end - s.start) > CREEP_LIMIT), detail: `${f2(s.start)} to ${f2(s.end)}, direction ${f2(s.direction)}` });
  }
  // Money creep: the typical original film's budget must not climb steadily by a fifth or more.
  const spend = shapeOf(line('budget_median_original'));
  out.push({ check: 'no creep: budget_median_original', ok: !(spend.direction > 0.5 && spend.end > 1.2 * spend.start), detail: `${f2(spend.start)} to ${f2(spend.end)}, direction ${f2(spend.direction)}` });
  // A kind of studio that only gets richer can never fail. Going broke is allowed, so only the climb is judged.
  for (const kind of STUDIO_KINDS) {
    const key = `${kind.key}_cash_per_studio`;
    const s = shapeOf(line(key));
    out.push({ check: `no runaway money: ${key}`, ok: !(s.direction > 0.5 && s.end > 1.5 * s.start), detail: `${f2(s.start)} to ${f2(s.end)}, direction ${f2(s.direction)}` });
  }
  for (const key of ['top5_gross_share', 'gross_hhi', 'top5_parent_share', 'parent_hhi', 'largest_chain']) {
    const s = shapeOf(line(key));
    // A steady climb that ends half as high again is the market closing up.
    out.push({ check: `no concentration: ${key}`, ok: !(s.direction > 0.5 && s.end > 1.5 * s.start), detail: `${f2(s.start)} to ${f2(s.end)}, direction ${f2(s.direction)}` });
  }
  const turnover = line('top5_newcomers').slice(SETTLE_YEARS);
  out.push({ check: 'no fixed order: the top five studios change', ok: turnover.reduce((a, b) => a + b, 0) >= turnover.length / 5, detail: `${turnover.reduce((a, b) => a + b, 0)} newcomers in ${turnover.length} years` });
  return out;
}
