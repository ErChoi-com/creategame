/**
 * companies-plan §3.1 (studio heads) and open-calendar-redesign §15.5 (studio tendencies): every company is run by a
 * real person from the producers and executives (ROLE.producer), and over the years its culture drifts toward how
 * that person likes to work: how much risk it takes, how much it leans on stars, how often and how hard it gives
 * notes, how hard it pushes marketing and how much of the gross its distribution keeps, and what it is in the business
 * for (its goals, §15.5a) (studio/tendencies.ts CULTURE). Each year, after the books:
 * - a head who died or retired leaves, and a closed company's head with it;
 * - how the studio does at its goals makes the head hot or cold (Heat and Prestige, as a lead's are);
 * - a board fires a head over its goals going unmet, with grace for a new one, at its own patience;
 * - a new owner replaces the head it inherited more often the further their styles are apart;
 * - an empty chair is filled from a shortlist: track record and fit, and a head running another company leaves it
 *   only for better pay, against their own loyalty;
 * - the culture moves part of the way toward the head's style, at the head's own pace.
 * The head is paid out of the company's cash in its books (payHead), at a share of what the company runs.
 * The player's companies follow the same rules. Before 2026-12-11 studio habits were fixed for life: drawn once from
 * the seed, and nobody ran a studio.
 */
import { hashKey, Purpose, stream } from '../core/rng.ts';
import { HEAT_KEEP, PRESTIGE_DECAY } from '../actor/standing.ts';
import { CULTURE, cultureOf, headStyle } from '../studio/tendencies.ts';
import { isOpen, ownerOf } from '../studio/companies.ts';
import { worldBooks } from '../studio/books.ts';
import { Company, coordinationLoads, type Coordination } from './company.ts';
import { earn, addCash } from './cash.ts';
import { setStat } from './stats.ts';
import { livingWith } from './identity.ts';
import { FLAG, ROLE } from './world.ts';
import type { WorldDraft } from './draft.ts';
import { goalVerdict } from './studio_goals.ts';

/** What a studio chief is paid a year, as a share of what the company runs (its films and everything under it):
 * about 1%, so a chief whose studio spends $2B a year earns about $20M, as the major studios' chairs do. Each
 * company's own scale of pay is a draw about it (PAY_TILT). */
const PAY_SHARE = 0.01;
const PAY_TILT: readonly [number, number] = [0.5, 1.5];
/** How many names a search brings a board: the people it can actually reach in a year. */
const SHORTLIST = 8;
/** How many years a head takes to move a culture about 63% of the way to their own style: some reshape a studio
 * in a few years, some barely touch it in a decade. One draw per person. */
const FORCE_YEARS: readonly [number, number] = [3, 15];
/** How much more pay a head needs before leaving a company they run, as a share of their pay now. One per person. */
const LOYALTY: readonly [number, number] = [0, 0.6];
/** How patient a board is with losses, one draw per company: a patient one fires at half the usual rate. */
const PATIENCE: readonly [number, number] = [0.5, 1.5];
/** A year of a head's results moves their Heat and Prestige as a lead's year does (actor/standing.ts): the heat a
 * hit gives a lead, scaled by how far the studio beat or missed its cost of money. */
const HEAT_PER_YEAR = 10;
const PRESTIGE_PER_YEAR = 2;

const SALT = { force: 7101, loyalty: 7102, patience: 7103, pay: 7104 } as const;
const between = (seed: number, id: number, salt: number, [lo, hi]: readonly [number, number]): number =>
  lo + ((hashKey(seed, id, salt) >>> 0) / 4294967296) * (hi - lo);

/** Who runs the company now, or -1. */
export function headOf(s: { get(name: 'head', row: number): number }, studio: number): number {
  return s.get('head', studio) - 1;
}

/** How far apart two styles are: the mean gap over the six traits, 0 (alike) to 1. */
function distance(a: readonly number[], b: readonly number[]): number {
  return a.reduce((sum, x, i) => sum + Math.abs(x - (b[i] ?? 0)), 0) / a.length;
}

/** A head's standing, 0 to 100: what a board reads as their track record and what their pay follows. */
function standing(d: WorldDraft, person: number): number {
  return (d.people.get('prestige', person) + d.people.get('heat', person)) / 2;
}

/** What a company pays this person to run it, a year, $M: a share of what it runs, more for a bigger name. */
function payFor(d: WorldDraft, seed: number, studio: number, person: number, loads: Coordination): number {
  const scale = Math.max(loads.activity[studio] ?? 0, Company.forRow(d, studio).operatingFloor);
  return PAY_SHARE * between(seed, studio, SALT.pay, PAY_TILT) * scale * (0.5 + standing(d, person) / 100);
}

/** The company pays its head their year (in its books, worldTurn): from its cash, as income to the person. Returns
 * what it paid, $M (0 with nobody in the chair). */
export function payHead(d: WorldDraft, seed: number, studio: number, loads: Coordination): number {
  const head = headOf(d.studios, studio);
  if (head < 0) return 0;
  const pay = payFor(d, seed, studio, head, loads);
  addCash(d, 'studio', studio, -pay);
  earn(d, head, pay);
  return pay;
}

/** Who the event is told to: the head, and the player when the company is theirs. */
function actors(d: WorldDraft, studio: number, person: number, pid: number): number[] {
  return pid >= 0 && Company.forRow(d, studio).playerOwned ? [person, pid] : [person];
}

/** The style a company looks for in a head: its owner's culture when it has an owner company, else its own. */
function wanted(d: WorldDraft, seed: number, studio: number): number[] {
  const owner = ownerOf(d.studios, studio);
  return cultureOf(seed, d.studios, owner >= 0 ? owner : studio);
}

/** The culture moves part of the way toward the head's style, at the head's own pace (FORCE_YEARS). */
function drift(d: WorldDraft, seed: number, studio: number, head: number): void {
  const now = cultureOf(seed, d.studios, studio);
  const style = headStyle(seed, head);
  const step = 1 - Math.exp(-1 / between(seed, head, SALT.force, FORCE_YEARS));
  CULTURE.forEach((col, i) => d.studios.set(col, studio, 1 + (now[i] as number) + ((style[i] as number) - (now[i] as number)) * step));
}

/** One year of every company's heads: who runs what (`seats`, person → company) and who was let go this year. */
class HeadsYear {
  private readonly seats = new Map<number, number>();
  private readonly out = new Set<number>();
  private loads: Coordination | null = null;
  constructor(private readonly d: WorldDraft, private readonly seed: number, private readonly year: number, private readonly pid: number) {}

  /** Clear the chairs of heads who are gone, and of companies that closed this year; seat everyone else. */
  vacate(): void {
    const { d } = this;
    for (let st = 0; st < d.studios.size; st++) {
      const head = headOf(d.studios, st);
      if (head < 0) continue;
      const flags = d.people.get('flags', head);
      // A closed company's row is frozen (core/store.ts), so its head stays on it as the record of who ran it last:
      // they leave in the year it closes (every closure runs before this step) and are never seated again.
      if (!isOpen(d.studios, st)) { if (d.studios.get('closed', st) === this.year) this.leave(st, head, 'closed'); }
      else if (!(flags & FLAG.alive)) this.leave(st, head, 'died');
      else if (flags & FLAG.retired) this.leave(st, head, 'retired');
      else this.seats.set(head, st);
    }
  }

  /** The year's results make the head hot or cold; then the board may fire them, or a new owner replace them. */
  judge(st: number): void {
    const { d, seed, year } = this;
    const head = headOf(d.studios, st);
    if (head < 0) return;
    // A name is made against rivals, at what the studio is in the business for (game/studio_goals.ts goalVerdict, §15.5a):
    // the head's Heat and Prestige follow how the studio does at its own goals, its money against the world's usual
    // return (norms.roi). Scored against the cost of money instead, nearly every head of a profitable industry only ever
    // rose, to Prestige 90 and more (seed 2112, 2026-12-11). A board fires over its goals going unmet, its money against
    // what money costs: a house in the business of reviews keeps a head whose acclaimed films lose money, as long as
    // it can pay for them, and one in the business of money does not.
    const usual = d.field('norms')?.roi;
    const rivals = usual && d.studios.get('usualRoi', st) !== 0 ? goalVerdict(d, seed, st, usual) : 0;
    if (rivals !== 0) {
      setStat(d, head, 'heat', d.people.get('heat', head) * HEAT_KEEP.lead + HEAT_PER_YEAR * rivals);
      setStat(d, head, 'prestige', d.people.get('prestige', head) * PRESTIGE_DECAY + PRESTIGE_PER_YEAR * rivals);
    }
    const tenure = year - d.studios.get('headSince', st);
    const loss = d.studios.get('usualRoi', st) === 0 ? 0 : Math.max(0, -goalVerdict(d, seed, st, 1 + worldBooks(seed).interest));
    const fire = loss * loss * (1 - Math.exp(-tenure / 2)) * between(seed, st, SALT.patience, PATIENCE);
    const owner = ownerOf(d.studios, st);
    const bought = owner >= 0 && d.studios.get('since', st) === year && tenure > 0;
    const replace = bought ? 1 - Math.exp(-2 * distance(headStyle(seed, head), cultureOf(seed, d.studios, owner))) : 0;
    if (fire > 0 && stream(seed, Purpose.companies, st, year, 20).chance(Math.min(1, fire))) this.letGo(st, head, 'fired');
    else if (replace > 0 && stream(seed, Purpose.companies, st, year, 21).chance(replace)) this.letGo(st, head, 'replaced');
  }

  /** Fill an empty chair (the one door a company hires a head through): a shortlist of people the search can reach,
   * ranked by track record and fit; the best who says yes takes it. Someone running another company says yes only
   * for enough more pay than they get now, and leaves that chair empty. */
  hire(st: number, pool: readonly number[]): void {
    const { d, seed, year } = this;
    if (pool.length === 0 || !isOpen(d.studios, st) || headOf(d.studios, st) >= 0) return;
    const loads = (this.loads ??= coordinationLoads(d));
    const r = stream(seed, Purpose.companies, st, year, 22);
    for (const person of this.shortlist(st, pool, r)) {
      const pay = payFor(d, seed, st, person, loads);
      const at = this.seats.get(person);
      if (at !== undefined) {
        const now = payFor(d, seed, at, person, loads);
        const loyalty = between(seed, person, SALT.loyalty, LOYALTY);
        if (!r.chance(Math.max(0, 1 - (now * (1 + loyalty)) / Math.max(pay, 1e-9)))) continue;
        this.leave(at, person, 'poached');
      }
      d.studios.set('head', st, person + 1);
      d.studios.set('headSince', st, year);
      this.seats.set(person, st);
      d.emit('head_hired', actors(d, st, person, this.pid), { studio: st, person, from: at ?? -1, pay: Math.round(pay * 1000) / 1000 });
      return;
    }
  }

  /** The names a search brings, best first: track record (standing) and fit with the style the company wants. */
  private shortlist(st: number, pool: readonly number[], r: { pick<T>(items: readonly T[]): T }): number[] {
    const { d, seed, year } = this;
    const want = wanted(d, seed, st);
    const list = new Map<number, number>();
    for (let k = 0; k < SHORTLIST; k++) {
      const person = r.pick(pool);
      const at = this.seats.get(person);
      // Someone let go this year, or who took a chair this year, is not looking.
      if (list.has(person) || this.out.has(person) || (at !== undefined && d.studios.get('headSince', at) === year)) continue;
      list.set(person, standing(d, person) / 100 + 1 - distance(headStyle(seed, person), want));
    }
    return [...list].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([person]) => person);
  }

  private letGo(st: number, person: number, reason: string): void {
    this.leave(st, person, reason);
    this.out.add(person);
  }

  private leave(st: number, person: number, reason: string): void {
    this.d.studios.set('head', st, 0);
    this.seats.delete(person);
    this.d.emit('head_left', actors(this.d, st, person, this.pid), { studio: st, person, reason });
  }
}

/** The year for every company's head: leave, judge, hire, then move the culture. Runs after the books and the year's
 * deals (worldTurn), so a company sold or opened this year is judged under its new owner. */
export function studioHeads(d: WorldDraft, seed: number, year: number, pid: number): void {
  const t = new HeadsYear(d, seed, year, pid);
  const n = d.studios.size;
  t.vacate();
  for (let st = 0; st < n; st++) t.judge(st);
  // The pool: living producers and executives who are still working, never the player.
  const pool = livingWith(d.field('living'), ROLE.producer).filter((i) => i !== pid && !(d.people.get('flags', i) & FLAG.retired));
  for (let st = 0; st < n; st++) t.hire(st, pool);
  for (let st = 0; st < n; st++) {
    const head = headOf(d.studios, st);
    if (head >= 0) drift(d, seed, st, head);
  }
}
