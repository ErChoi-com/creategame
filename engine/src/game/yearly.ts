/**
 * world-sim-plan §5.5–§5.8 — the yearly systems, in phase order: awards season (part-04 §4.11),
 * life and money (part-11 §11.6–§11.7, without stored health, open-calendar §12.3), drive and
 * drift (§11.1) with Standing decay (§4.3), the population (debuts, retirement, death), the world
 * (genre cycle and the Era, pillar 5), agents signing by their own utility (§11.3, §12.3), and the
 * year's summary fact for the player. Every outcome is a fact in the log; no prose.
 */
import { payout, payoutDebtFactor, worldBooks } from '../studio/books.ts';
import { ACQUISITION_LEARN_MAX, ACQUISITION_LEARN_STEP, borrow, creditLimit, negotiateLoan, payToDebt, personProfile, serviceDebt, studioProfile } from './debt.ts';
import { awardsMemory, crowdOf, releaseMarket } from '../world/seasons.ts';
import { clamp } from '../core/util.ts';
import { Purpose, stream } from '../core/rng.ts';
import { drift, KINDS, nextDrive, type FilmKind, type Weights } from '../actor/ambition.ts';
import { GENRES, legibility, topIndex } from '../actor/persona.ts';
import { AFFECTION_DECAY, HEAT_KEEP, NOTORIETY_DECAY, PRESTIGE_DECAY, quote, reach, standingScore, starPower, type Norms, type Standing } from '../actor/standing.ts';
import { buzzScore, narrativeBonus, CATEGORY_FRAUD_ADVANTAGE } from '../awards/awards.ts';
import { agencyKind, agentCut, signUtility, type ClientFacts } from '../leverage/agents.ts';
import { deathChance, retireChance } from '../life/mortality.ts';
import { forcedCut, forcedSpendCut, npcMoneyYear, playerNet, spendingBonus, spendingPaid, spendYear } from '../life/money.ts';
import { clashed } from '../contacts/edges.ts';
import { demandRules, eraYears, nextHeat, relativeHits, turnEra } from '../world/genres.ts';
import { DIRECTORS_PER_SLATE_FILM, makesFilms, STUDIO_KINDS } from '../studio/studios.ts';
import { foundCompany, bestBuyerForStudio, transferStudio } from './company_sale.ts';
import { isOpen, ownerTake, payoutShare } from '../studio/companies.ts';
import { Company, coordinationLoads } from './company.ts';
import { commandOf, moveStudioSizes, type StudioRelease } from './market.ts';
import { closeStudio, insolvencyDeMinimis, LetStudioClose, RescueStudio, rescueStudio, studioShortfall } from './insolvency.ts';
import { ownerReview } from './owner_closure.ts';
import { breakUps, healthyBuyouts, newStudioFunder } from './buyouts.ts';
import { rescueChance, withTendencies } from './tendencies.ts';
import { techYearStep } from './tech.ts';
import { payHead, studioHeads } from './heads.ts';
import type { WorldDraft } from './draft.ts';
import { changeLiving, player, pushItem, setPlayer } from './inbox.ts';
import { actorSpec, addPerson, directorSpec, otherSpec, writerSpec } from './population.ts';
import { Campaign, NoAgent, SignAgent } from './playeractions.ts';
import { CAST_FLAGS, FLAG, MAX_AGE, paidYourself, ROLE, STAGE, yearOf, type PEOPLE } from './world.ts';
import { billingShares, bookedFilms, filledBillings, loseFromFilm } from './production.ts';
import { typicalWindow } from './release_dates.ts';
import { goalVerdict, measureGoals } from './studio_goals.ts';
import { sequelNorms } from './series.ts';
import { addCash, setCash, setFloor } from './cash.ts';
import { addStat, setStat, setStudioMeter } from './stats.ts';
import { addRole, die, setAgent } from './identity.ts';

type Col = keyof typeof PEOPLE;
type Reader = { get(c: Col, i: number): number };

function working(p: Reader, i: number): boolean {
  return (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive;
}

function standing(p: Reader, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

interface Entry { row: number; person: number; film: number; buzz: number; category: 'lead' | 'supporting' }

/** How much of the payout reserve debt service may dip into (borrowing-cycle fix,
 * 2026-12-10): a studio services its debt from cash above a QUARTER of its operating
 * reserve, while the payout still draws from the full reserve — lenders before
 * dividends, the real-world seniority order. 0.25 is low enough that the nonsense
 * defaults stop: a studio holding cash at its full reserve still has 75% of that
 * reserve available to service, and a scheduled slice is small against it (a mid-major's
 * reserve is 1–2 years of slate spend, hundreds of $M; a slice on a $15–77M loan is
 * $1–15M a year), so a studio like the seed-7 studio 15 — cash at its reserve, tiny
 * slices, $19.6B of film profit — pays in full in the normal case. Only a studio whose
 * cash is genuinely near zero still misses, which is what a miss should mean. The
 * studio keeps a quarter-reserve of operating cushion before the lender's claim bites,
 * so service does not strip the cash its next slate needs first. */
export const DEBT_SERVICE_RESERVE_FRACTION = 0.25;

/** Every lead and supporting performance released this year, with its buzz before campaigns. */
function entries(d: WorldDraft, seed: number, year: number): Entry[] {
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const out: Entry[] = [];
  const forgetting = releaseMarket(seed).forgetting;
  for (let film = 0; film < f.size; film++) {
    if (f.get('stage', film) !== STAGE.released || yearOf(f.get('release', film)) !== year) continue;
    const c0 = f.get('cast0', film);
    for (let k = 0; k < f.get('castN', film); k++) {
      const row = c0 + k;
      const b = c.get('billing', row);
      const i = c.get('person', row);
      if (b > 1 || i < 0) continue;
      const narrative = narrativeBonus({
        priorNominations: p.get('noms', i), priorWins: p.get('wins', i), transformation: (c.get('flags', row) & CAST_FLAGS.transformation) !== 0, heatYearsBelow25: 0,
        age: year - p.get('born', i), announcedRetirement: false, firstNomination: p.get('noms', i) === 0, posthumous: false, tentpolesLast3Years: 0, creditsThisSeason: 1,
      });
      const z = stream(seed, Purpose.awards, row, year).gauss();
      // Voters remember a late film better than an early one (part-10, §8.6).
      const memory = awardsMemory(forgetting, f.get('release', film));
      const entry: Entry = { row, person: i, film, category: b === 0 ? 'lead' : 'supporting', buzz: memory * buzzScore(c.get('notices', row), f.get('critic', film), 0, p.get('prestige', i), narrative, 0, z) };
      // Two parts in one film and one category are one performance to the voters: the stronger stands.
      const twin = out.findIndex((e) => e.person === i && e.film === film && e.category === entry.category);
      if (twin < 0) out.push(entry);
      else if (entry.buzz > out[twin]!.buzz) out[twin] = entry;
    }
  }
  return out;
}

/** §4.11: two nominees from one film in one category split its voters. Both lose ground, which can cost them the win. */
export const VOTE_SPLIT = 9;
export function splitVote<T extends { readonly film: number; buzz: number }>(nominees: readonly T[]): T[] {
  const split = nominees.map((e) => (nominees.some((o) => o !== e && o.film === e.film) ? { ...e, buzz: e.buzz - VOTE_SPLIT } : e));
  return split.sort((a, b) => b.buzz - a.buzz);
}

/** Phase 1: if the player is in contention, they are asked whether to campaign (§4.11). */
export function contention(d: WorldDraft, seed: number): void {
  const pl = player(d);
  if (pl.id < 0 || pl.endedAt !== null) return;
  const year = yearOf(d.field('q'));
  const all = entries(d, seed, year);
  const mine = all.filter((e) => e.person === pl.id).sort((a, b) => b.buzz - a.buzz)[0];
  if (!mine) return;
  const rank = all.filter((e) => e.category === mine.category && e.buzz > mine.buzz).length;
  if (rank > 8) return;
  const options = [new Campaign(mine.row, 0, false), new Campaign(mine.row, 0.4, false), new Campaign(mine.row, 1.5, false)];
  if (mine.category === 'lead') options.push(new Campaign(mine.row, 0.4, true));
  pushItem(d, { kind: 'awards', film: mine.film, about: String(rank), options, defaultIndex: 0, deadline: d.field('q') }, [d.films.get('ev', mine.film)]);
}

function honour(d: WorldDraft, person: number, points: number): void {
  const p = d.people;
  p.set('honours', person, p.get('honours', person) + points);
  p.set('yHonours', person, p.get('yHonours', person) + points);
}

/** Phase 2: the ceremonies. Festival and critics' prizes are the first rung; then nominations and wins. */
export function awards(d: WorldDraft, seed: number): void {
  const year = yearOf(d.field('q'));
  const p = d.people;
  const f = d.films;
  const pl = player(d);
  const all = entries(d, seed, year);
  for (const e of all) {
    let campaign = 0;
    let category = 0;
    if (e.person === pl.id && pl.campaign && pl.campaign.row === e.row) {
      campaign = clamp(pl.campaign.spend * 45, 0, 100);
      if (pl.campaign.fraud) { e.category = 'supporting'; category = CATEGORY_FRAUD_ADVANTAGE; }
    } else if (e.person !== pl.id && p.get('w1', e.person) >= 0.25 && p.get('cash', e.person) >= 1 && e.buzz >= 45) {
      // A Prize-leaning NPC with money and a real chance campaigns, by their own weights.
      campaign = 40;
      addCash(d, 'person', e.person, -0.8);
    }
    e.buzz += 0.14 * campaign + 0.1 * category;
  }
  for (const cat of ['lead', 'supporting'] as const) {
    const ranked = all.filter((e) => e.category === cat).sort((a, b) => b.buzz - a.buzz);
    const seen = new Set<number>();
    const nominees = splitVote(ranked.filter((e) => (seen.has(e.person) ? false : (seen.add(e.person), true))).slice(0, 5));
    for (const e of ranked.slice(5, 9)) {
      honour(d, e.person, 1);
      d.emit('honour', [e.person], { film: e.film, kind: 'critics', category: cat }, [f.get('ev', e.film)]);
    }
    nominees.forEach((e, idx) => {
      p.set('noms', e.person, Math.min(255, p.get('noms', e.person) + 1));
      addStat(d, e.person, 'prestige', 4);
      addStat(d, e.person, 'heat', 3);
      honour(d, e.person, idx === 0 ? 13 : 3);
      if (idx === 0) {
        p.set('wins', e.person, Math.min(255, p.get('wins', e.person) + 1));
        addStat(d, e.person, 'prestige', 8);
        addStat(d, e.person, 'heat', 5);
        // Major annual award win elevates presence/gift
        const awardGift = clamp(1.0 * ((100 - p.get('gift', e.person)) / 100), 0.1, 1.0);
        addStat(d, e.person, 'gift', awardGift);
      }
      for (const other of nominees) if (other.person !== e.person) clashed(d.edges, e.person, other.person, year);
      d.emit(idx === 0 ? 'won' : 'nominated', [e.person, ...nominees.filter((x) => x.person !== e.person).map((x) => x.person)], { film: e.film, category: cat }, [f.get('ev', e.film)]);
    });
  }
  // Festival prizes for the year's best small films.
  const fest: number[] = [];
  for (let film = 0; film < f.size; film++) {
    if (f.get('stage', film) === STAGE.released && yearOf(f.get('release', film)) === year && f.get('kind', film) === 0 && f.get('critic', film) >= 70) fest.push(film);
  }
  fest.sort((a, b) => f.get('critic', b) - f.get('critic', a));
  for (const film of fest.slice(0, 6)) {
    const lead = d.cast.get('person', f.get('cast0', film));
    const dir = f.get('director', film);
    for (const who of [lead, dir]) if (who >= 0) honour(d, who, 1);
    d.emit('honour', [lead, dir].filter((x) => x >= 0), { film, kind: 'festival', category: 'film' }, [f.get('ev', film)]);
  }
  if (pl.campaign && pl.campaign.spend > 0) addCash(d, 'person', pl.id, -pl.campaign.spend);
  setPlayer(d, () => ({ campaign: null }));
}

/** Phase 3: death and retirement by age (no health is stored, §12.3), then money (§11.6). */
export function life(d: WorldDraft, seed: number): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const pl = player(d);
  let yearDeaths = 0;
  let yearRetirements = 0;
  // Who is on which film not yet shot, built once (only the cast rows of live films): whoever dies or retires leaves it.
  const onFilm = bookedFilms(d);
  for (let i = 0; i < p.size; i++) {
    if (!(p.get('flags', i) & FLAG.alive)) continue;
    const r = stream(seed, Purpose.life, i, year);
    const age = year - p.get('born', i);
    const isPlayer = i === pl.id;
    if (age >= MAX_AGE || (!isPlayer && r.chance(deathChance(age)))) {
      die(d, i);
      yearDeaths++;
      d.emit('died', [i], { age, credits: p.get('credits', i), wins: p.get('wins', i), noms: p.get('noms', i) });
      for (const film of onFilm.get(i) ?? []) loseFromFilm(d, film, i, 'died');
      if (isPlayer) setPlayer(d, () => ({ endedAt: d.field('q'), endReason: 'age' }));
      continue;
    }
    if (!working(p, i)) continue; // the retired still die, but earn and retire no more
    const idle = year - p.get('lastCredit', i);
    if (!isPlayer && (p.get('role', i) & (ROLE.actor | ROLE.director | ROLE.writer)) && r.chance(retireChance(age, p.get('drive', i), idle))) {
      p.set('flags', i, p.get('flags', i) | FLAG.retired);
      yearRetirements++;
      if (p.get('credits', i) > 0 || d.near(i)) d.emit('retired', [i], { age, drive: Math.round(p.get('drive', i)), idle, credits: p.get('credits', i) });
      for (const film of onFilm.get(i) ?? []) loseFromFilm(d, film, i, 'retired');
      continue;
    }
    const agent = p.get('agent', i);
    // An NPC pays only their own agent's cut (their agency's rate; none without an agent). The player's
    // team is paid in spendYear, from the terms they agreed (life/team.ts).
    const agentRate = !isPlayer && agent >= 0 ? agentCut(agencyKind(standingScore(standing(p, agent)))) : 0;
    const before = { cash: p.get('cash', i), peak: p.get('peak', i), floor: p.get('floor', i) };
    const gross = p.get('yIncome', i);
    // The player spends a fixed amount they chose (§11.6 analog); everyone else keeps the income ratchet.
    const m = isPlayer ? forcedSpendCut(spendYear(before, gross, pl.team)) : forcedCut(npcMoneyYear(before, gross * (1 - agentRate), 0));
    setCash(d, 'person', i, m.cash);
    p.set('peak', i, m.peak);
    if (isPlayer) changeLiving(d, m.floor); // a creditor's cut is felt like any other
    else setFloor(d, i, m.floor);
    p.set('peakCash', i, Math.max(p.get('peakCash', i), m.cash));
    // One year of debt service, for everyone who owes (game/debt.ts): interest at the agreed rate, then
    // the scheduled payment from surplus cash — a year's living costs stay in hand for the
    // player, the floor for everyone else — then a missed payment renegotiates the term
    // once, and a second miss or the pay-by year repossesses. The player is not exempt.
    const spent = isPlayer ? spendingPaid(before, gross, pl.team) : 0;
    const svc = serviceDebt(d, 'person', i, () => personProfile(d, i, seed, pl.id, pl.tendencies.latePayments), worldBooks(seed).interest, year, seed, isPlayer ? Math.max(0.1, spent) : Math.max(0.1, m.floor), pl.id);
    // A missed scheduled payment is a fact about the borrower, not just this loan: it counts
    // toward the player's tendency (game/tendencies.ts), so a miss that is later repaid still
    // costs on the next loan, where the dollar totals alone would forget it. One per year.
    if (isPlayer && svc.missed > 0) {
      setPlayer(d, (x) => ({ tendencies: withTendencies(x.tendencies, { latePayments: x.tendencies.latePayments + 1 }) }));
    }
    if (isPlayer) {
      setPlayer(d, () => ({ lastYear: { earned: gross, kept: playerNet(gross, pl.team), spent } }));
      // Spending buys a little standing each year; the meters' own decay (ambitions) takes it back over time.
      const b = spendingBonus(spent);
      if (b > 0) {
        for (const meter of ['heat', 'prestige', 'notoriety'] as const) addStat(d, i, meter, b);
      }
    } else if (p.get('cash', i) < -p.get('floor', i)) {
      // An NPC in real trouble borrows to cover the shortfall, up to their own
      // history-based limit (game/debt.ts) — the same system as the player's Borrow action,
      // with the same negotiated term: the loan comes with a pay-by year.
      const profNow = personProfile(d, i, seed, pl.id);
      const lim = creditLimit(profNow);
      const need = Math.min(-p.get('cash', i), lim);
      if (need > 0.01) {
        const loan = negotiateLoan(profNow, need, worldBooks(seed).interest, year);
        borrow(d, 'person', i, need, { year, years: loan.years, rate: loan.rate });
        if (d.near(i)) d.emit('borrowed', [i], { amount: Math.round(need * 1000) / 1000, debt: Math.round(d.people.get('debt', i) * 1000) / 1000 });
      }
    }
  }
  (d as any).yearStats = { deaths: yearDeaths, retirements: yearRetirements };
}

function progress(p: Reader, i: number): number[] {
  const flags = p.get('yFlags', i);
  const floor = Math.max(p.get('floor', i), 0.05);
  return [
    p.get('yNotices', i) > 0 ? clamp((p.get('yNotices', i) - 58) / 15, -1, 1) : -0.3,
    p.get('yHonours', i) > 0 ? clamp(p.get('yHonours', i) / 4, 0, 1) : -0.15,
    clamp((p.get('yIncome', i) - floor) / (floor * 2), -1, 1),
    flags & 1 ? 0.5 : -0.6,
    flags & 2 ? 0.8 : -0.15,
    flags & 4 ? 0.9 : flags & 8 ? 0.25 : -0.2,
  ];
}

/** Phase 4: drive, drift, Standing decay. */
export function ambitions(d: WorldDraft): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const pl = player(d);
  for (let i = 0; i < p.size; i++) {
    if (!working(p, i) || (p.get('role', i) & (ROLE.actor | ROLE.director)) === 0) continue;
    const w = [p.get('w0', i), p.get('w1', i), p.get('w2', i), p.get('w3', i), p.get('w4', i), p.get('w5', i)] as Weights;
    const prog = progress(p, i);
    setStat(d, i, 'drive', nextDrive(p.get('drive', i), w, prog));
    drift(w, { age: year - p.get('born', i), progress: prog, moneyTrouble: p.get('cash', i) < p.get('floor', i) }).forEach((x, k) => p.set(`w${k}` as Col, i, x));
    const flags = p.get('yFlags', i);
    if (flags & 1) p.set('workYears', i, Math.min(255, p.get('workYears', i) + 1));
    if (flags & 16) p.set('leadYears', i, Math.min(255, p.get('leadYears', i) + 1));
    const billing = p.get('yBilling', i);
    const away = i === pl.id && pl.awayYear === year;
    const keep = away ? 0.95 : billing === 3 ? HEAT_KEEP.lead : billing === 2 ? HEAT_KEEP.supporting : billing === 1 ? HEAT_KEEP.bit : HEAT_KEEP.idle;
    setStat(d, i, 'heat', p.get('heat', i) * keep);
    setStat(d, i, 'prestige', p.get('prestige', i) * PRESTIGE_DECAY);
    setStat(d, i, 'affection', p.get('affection', i) * AFFECTION_DECAY);
    setStat(d, i, 'notoriety', p.get('notoriety', i) * NOTORIETY_DECAY);
    setStat(d, i, 'recognition', p.get('recognition', i) * (standingScore(standing(p, i)) >= 45 ? 0.8 : 0.9));
    if (year - p.get('born', i) > 55) setStat(d, i, 'gift', Math.max(0, p.get('gift', i) - 0.5));
  }
}

/** Phase 5: debuts replace the retired and the dead; some Voice-leaning actors start directing. */
export function population(d: WorldDraft, seed: number): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const t = d.field('targets');
  let actors = 0;
  let directors = 0;
  let writers = 0;
  let agents = 0, producers = 0, critics = 0;
  for (let i = 0; i < p.size; i++) {
    if (!working(p, i)) continue;
    if (p.get('role', i) & ROLE.actor) actors++;
    if (p.get('role', i) & ROLE.director) directors++;
    if (p.get('role', i) & ROLE.writer) writers++;
    if (p.get('role', i) & ROLE.agent) agents++;
    if (p.get('role', i) & ROLE.producer) producers++;
    if (p.get('role', i) & ROLE.critic) critics++;
  }
  // The rest of the town is replaced too (playtest 2026-12-04: agents were made once and died out, so a
  // player's agents kept "leaving the business" with nobody new to sign them). Newcomers start young.
  const ro = stream(seed, Purpose.debut, 1, year);
  for (const [role, have, want] of [[ROLE.agent, agents, t.agents], [ROLE.producer, producers, t.producers], [ROLE.critic, critics, t.critics]] as const) {
    for (let k = have; k < want; k++) {
      const age = ro.int(25, 40);
      d.emit('debut', [addPerson(d, otherSpec(ro, year, role, age), year)], { role, age });
    }
  }
  const rw = stream(seed, Purpose.writer, 0, year);
  for (let k = writers; k < t.writers; k++) {
    const age = rw.int(24, 38);
    d.emit('debut', [addPerson(d, writerSpec(rw, year, age, false), year)], { role: ROLE.writer, age });
  }
  const r = stream(seed, Purpose.debut, 0, year);
  for (let k = actors; k < t.actors; k++) {
    const age = r.chance(0.85) ? r.int(18, 26) : r.int(27, 40);
    d.emit('debut', [addPerson(d, actorSpec(r, year, age, false), year)], { role: ROLE.actor, age });
  }
  // The town always has more directors than films, so studios can choose (world-sim-plan §2). The floor
  // follows the studios' slates, which also brings a world saved with fewer directors up to it.
  let slateFilms = 0;
  for (let st = 0; st < d.studios.size; st++) if (isOpen(d.studios, st)) slateFilms += STUDIO_KINDS[d.studios.get('kind', st)]?.filmsPerYear ?? 0;
  let need = Math.max(t.directors, DIRECTORS_PER_SLATE_FILM * slateFilms) - directors;
  for (let i = 0; i < p.size && need > 0; i++) {
    if (!working(p, i) || (p.get('role', i) & ROLE.director) || !(p.get('role', i) & ROLE.actor) || i === player(d).id) continue;
    if (p.get('w5', i) >= 0.3 && p.get('credits', i) >= 4 && year - p.get('born', i) >= 28 && r.chance(0.2)) {
      addRole(d, i, ROLE.director);
      d.emit('became_director', [i], { age: year - p.get('born', i) });
      need--;
    }
  }
  for (; need > 0; need--) {
    const age = r.int(26, 40);
    d.emit('debut', [addPerson(d, directorSpec(r, year, age, false), year)], { role: ROLE.director, age });
  }
}

/** How widely a year's films landed (part-09 §9.12): the spread of their audience scores and of the log of their returns, and how closely the two moved together. Nothing with fewer than two films. */
function spreadOf(landed: readonly (readonly [number, number])[]): Norms['spread'] | null {
  const n = landed.length;
  if (n < 2) return null;
  const ma = landed.reduce((t, [a]) => t + a, 0) / n, mr = landed.reduce((t, [, r]) => t + r, 0) / n;
  let va = 0, vr = 0, c = 0;
  for (const [a, r] of landed) { va += (a - ma) ** 2; vr += (r - mr) ** 2; c += (a - ma) * (r - mr); }
  const sa = Math.sqrt(va / (n - 1)), sr = Math.sqrt(vr / (n - 1));
  return { audience: sa, roi: sr, link: sa > 0 && sr > 0 ? c / (n - 1) / (sa * sr) : 0 };
}

/** How far each year moves the norms toward that year's releases (§4.3). */
const NORM_BLEND = 0.5;

/**
 * The competition a typical release meets when every studio makes the slate it was built for (§8.6): its kind's
 * films a year at its usual size, a quarter of them each quarter, spread over the genres as studios pick them (by
 * demand). This is the size of the audience: a fact of the world's studios, not of the films out this year, so an
 * industry that makes more than it was built for crowds itself (seasons.ts audienceRoom).
 */
function plannedCrowd(d: WorldDraft, crossGenre: number): number | undefined {
  let money = 0, films = 0;
  for (let st = 0; st < d.studios.size; st++) {
    const kind = STUDIO_KINDS[d.studios.get('kind', st)];
    if (!kind || !isOpen(d.studios, st)) continue;
    money += (kind.filmsPerYear / 4) * Math.sqrt(kind.budget[0] * kind.budget[1]);
    films += kind.filmsPerYear / 4;
  }
  if (!films) return undefined;
  const weights = d.field('genreHeat').map((h) => Math.pow(h, 1.5));
  const all = weights.reduce((a, b) => a + b, 0);
  const size = money / films;
  return weights.reduce((sum, w) => {
    const share = w / all;
    return sum + share * crowdOf(money, money * share, size, crossGenre);
  }, 0);
}

/** Phase 6: the genre cycle, the Era, studio fortunes. */
export function worldTurn(d: WorldDraft, seed: number): void {
  const year = yearOf(d.field('q'));
  const f = d.films;
  const s = d.studios;
  const p = d.people;
  const sums = Array(GENRES.length).fill(0) as number[];
  const counts = Array(GENRES.length).fill(0) as number[];
  const studioFilms = Array(s.size).fill(0) as number[];
  const studioProfits = Array(s.size).fill(0) as number[];
  const studioSpend = Array(s.size).fill(0) as number[];
  const filmKindProfit = new Map<FilmKind, number>();
  let filmsReleasedYear = 0;
  const studioReleases: StudioRelease[] = [];
  let totalGrossYear = 0;
  let installmentsYear = 0;
  // This year's parts, weighted as their Prestige and Affection gains are weighted.
  const part = { weight: 0, critic: 0, notices: 0, seen: 0, audience: 0, perf: 0, star: 0 };
  const helm = { films: 0, voice: 0, command: 0 };
  const rois: number[] = [];
  /** Each release's audience score and the log of its return: how widely films land (Norms.spread). */
  const landed: [number, number][] = [];
  /** This year's releases, for the share of the audience the typical one got (Norms.window). */
  const out: number[] = [];
  const cast = d.cast;

  for (let film = 0; film < f.size; film++) {
    if (f.get('stage', film) !== STAGE.released || yearOf(f.get('release', film)) !== year) continue;
    filmsReleasedYear++;
    out.push(film);
    rois.push(f.get('roi', film));
    if (f.get('roi', film) > 0) landed.push([f.get('audience', film), Math.log(f.get('roi', film))]);
    const gross = f.get('gross', film);
    const budget = f.get('budget', film);
    totalGrossYear += gross;
    const share = billingShares(KINDS[f.get('kind', film)] as FilmKind, filledBillings(d, film));
    for (let row = f.get('cast0', film), end = row + f.get('castN', film); row < end; row++) {
      if (cast.get('person', row) < 0) continue;
      const bw = share[cast.get('billing', row)] as number;
      const seen = bw * reach(budget);
      part.weight += bw;
      part.critic += bw * f.get('critic', film);
      part.notices += bw * cast.get('notices', row);
      part.perf += bw * cast.get('perf', row);
      part.star += bw * starPower(standing(p, cast.get('person', row)));
      part.seen += seen;
      part.audience += seen * f.get('audience', film);
    }
    const dir = f.get('director', film);
    if (dir >= 0) { helm.films++; helm.voice += p.get('w5', dir); helm.command += commandOf(p, dir); }
    if (f.get('installment', film) >= 2) installmentsYear++;
    const g = f.get('genre', film);
    sums[g] = (sums[g] as number) + clamp((f.get('roi', film) - 1) / 2, -1, 1);
    counts[g] = (counts[g] as number) + 1;
    const st = f.get('studio', film);
    if (st >= 0 && st < s.size) {
      // A film somebody paid for themselves says nothing about how the studio does, and is not its money.
      if (!paidYourself(f.get('honours', film))) {
        studioFilms[st] = (studioFilms[st] as number) + 1;
        // One profit formula: the one the film's release paid the studio (production.ts).
        studioProfits[st] = (studioProfits[st] as number) + f.get('profit', film);
        // What this kind of film made this year, whoever made it: the signal new money reads (§4.6, below).
        const fk = KINDS[f.get('kind', film)] as FilmKind;
        filmKindProfit.set(fk, (filmKindProfit.get(fk) ?? 0) + f.get('profit', film));
        // A film sold finished (film_sale.ts): its maker spent the making and made the price; its buyer, the rest.
        const maker = f.get('soldBy', film) - 1;
        if (maker >= 0 && maker < s.size) {
          studioProfits[maker] = (studioProfits[maker] as number) + f.get('salePrice', film) - budget;
          studioSpend[maker] = (studioSpend[maker] as number) + budget;
        } else studioSpend[st] = (studioSpend[st] as number) + budget;
        studioReleases.push({ studio: st, kind: f.get('kind', film), roi: f.get('roi', film) });
      }
    }
  }
  const hits = relativeHits(sums, counts);
  const r = stream(seed, Purpose.era, 0, year);
  let heat = nextHeat(d.field('genreHeat'), hits, r, demandRules(seed));
  if (year >= d.field('nextEraYear')) {
    const turn = turnEra(heat, r, d.field('era'));
    heat = turn.heat;
    d.set('era', d.field('era') + 1);
    d.set('nextEraYear', year + eraYears(r));
    d.emit('era', [], { era: d.field('era'), rose: turn.rose, fell: turn.fell });
  }
  d.set('genreHeat', heat);
  if (part.weight > 0) {
    // The first year sets the norms. After that each year moves them halfway, so one odd year doesn't.
    const was = d.field('norms');
    const now = { critic: part.critic / part.weight, notices: part.notices / part.weight, audience: part.audience / part.seen, perf: part.perf / part.weight, star: part.star / part.weight };
    const move = (a: number, b: number): number => a + NORM_BLEND * (b - a);
    const voice = helm.films ? move(was?.voice ?? helm.voice / helm.films, helm.voice / helm.films) : was?.voice;
    const command = helm.films ? move(was?.command ?? helm.command / helm.films, helm.command / helm.films) : was?.command;
    // The audience's size comes from the industry the world was built for, once: after that it follows moviegoing, not the films (audienceRoom).
    const crowd = was?.crowd ?? plannedCrowd(d, releaseMarket(seed).crossGenre);
    rois.sort((a, b) => a - b);
    const medianRoi = (rois[(rois.length - 1) >> 1]! + rois[rois.length >> 1]!) / 2;
    const roi = move(was?.roi ?? medianRoi, medianRoi);
    const seen = spreadOf(landed);
    const spread = seen && (was?.spread ? { audience: move(was.spread.audience, seen.audience), roi: move(was.spread.roi, seen.roi), link: move(was.spread.link, seen.link) } : seen);
    const seenWindow = typicalWindow(d, seed, out);
    const window = seenWindow === undefined ? was?.window : move(was?.window ?? seenWindow, seenWindow);
    const sequels = sequelNorms(d, out, was?.audience ?? now.audience, was?.sequels, 1 - NORM_BLEND);
    const extra = { voice, command, crowd, roi, ...(spread ? { spread } : {}), ...(window !== undefined ? { window } : {}), sequels };
    d.set('norms', was ? { critic: move(was.critic, now.critic), notices: move(was.notices, now.notices), audience: move(was.audience, now.audience), perf: move(was.perf ?? now.perf, now.perf), star: move(was.star ?? now.star, now.star), ...extra } : { ...now, ...extra });
    // What the studio goals read (§15.5a), against the norms just set.
    const goals = measureGoals(d, seed, out, NORM_BLEND);
    if (goals) d.set('norms', { ...d.field('norms')!, goals });
  }
  d.emit('genres', [], { heat: heat.map((h) => Math.round(h)) });

  moveStudioSizes(d, studioReleases);

  // The year's books (studio-economy-plan phase 1): the films' own profits are already in the cash; here come the
  // older films' earnings, the cost of running the place, and interest on what was borrowed.
  let studioCashTotal = 0;
  const wb = worldBooks(seed);
  const r1 = (x: number): number => Math.round(x * 10) / 10;
  // Owned companies close their books before their owners (companies-plan §3), so what they pay up, and what an
  // owner spends to save one, is in the owner's books the same year. The depth comes from the
  // Company class, so a media group and its subsidiaries close in the same deepest-first order.
  const order = Array.from({ length: s.size }, (_, st) => st);
  const depth = order.map((st) => Company.forRow(d, st).depth);
  order.sort((a, b) => (depth[b] as number) - (depth[a] as number) || a - b);
  const received = new Float64Array(s.size);
  const pid = player(d).id;
  // What each owner coordinates (companies-plan §3 running cost), on what its companies spent last year, as overhead is.
  const loads = coordinationLoads(d);
  for (const st of order) {
    if (!isOpen(s, st)) continue;
    // A studio's trouble fades as a person's does (interactions-plan §3a).
    setStudioMeter(d, st, 'notoriety', s.get('notoriety', st) * NOTORIETY_DECAY);
    // The Company class carries this row's books: its starting cash, its library year, and its
    // overhead. A media group has no library of its own and pays the overhead floor only, so
    // the same lines serve a Studio and a MediaGroup.
    const company = Company.forRow(d, st);
    // The operating floor, not the kind's starting cash: a media group has none
    // (Company.operatingFloor is 0 for a group), so it keeps no reserve before paying
    // out or servicing debt and pays out of what it actually holds; a studio's floor
    // is its kind's starting cash, unchanged.
    const startCash = company.operatingFloor;
    const lib = company.libraryYear(seed);
    s.set('library', st, lib.next);
    // Overhead is its kind's rate on what the studio spent making films LAST year
    // (studio/books.ts studioOverhead, via Company.overhead), with a floor of 0.5% of its starting cash — so an
    // idle studio still pays, and a studio that spent a lot still burns this year even if
    // it makes nothing now. This year's spend becomes next year's base.
    const overhead = company.overhead(seed, s.get('spendLast', st));
    // An owner also pays to run the companies under it (companies-plan §3, studio/books.ts coordinationCost): a media
    // group's only cost, and the one that grows faster than the empire, so past some size its parts earn more alone.
    const running = company.runningCost(seed, loads);
    const interest = wb.interest * Math.max(0, -s.get('cash', st));
    // Whoever runs it is paid out of its cash (game/heads.ts), on what it ran last year, as overhead is.
    const headPay = payHead(d, seed, st, loads);
    addCash(d, 'studio', st, lib.income - overhead - running - interest);
    s.set('spendLast', st, studioSpend[st] as number);
    // Debt service on borrowed principal (game/debt.ts): the same shared system as a
    // person's, at the studio's own history-based rate — not the flat world rate above,
    // which is only the overdraft on negative cash. Interest at the agreed rate, then the scheduled
    // payment from cash above a LOWER floor than the payout keeps, then a missed
    // payment renegotiates once and a second miss or the pay-by year repossesses. Lenders
    // before dividends (borrowing-cycle fix, 2026-12-10): the payout below still draws
    // from the full operating reserve, but debt service draws from cash above only a
    // quarter of it (DEBT_SERVICE_RESERVE_FRACTION) — so a studio sitting at its reserve
    // still pays its slices instead of repaying nothing, ever, while the owner takes the
    // excess above the full reserve. The year-end books do NOT borrow to cover a
    // shortfall: a studio's negative cash is its borrowing already (studio books charge
    // interest on it), and a solvent one stays negative, as the books test expects.
    // Explicit borrowing happens in the slate, where a studio needs cash to make its
    // films (market.ts slate).
    // What the company keeps to make films: its own spend. A slate's reserve is held once, by the company that makes
    // it; a media group makes nothing itself and keeps no reserve (Company.operatingFloor).
    const payoutReserve = wb.reserveYears * Math.max(studioSpend[st] as number, startCash);
    const svc = serviceDebt(d, 'studio', st, () => studioProfile(d, st, seed), wb.interest, year, seed, DEBT_SERVICE_RESERVE_FRACTION * payoutReserve, pid);
    const debtInterest = svc.interest;
    // Studio tech (game/tech.ts, user 2026-12-10): the world moves on — every tech
    // track decays each year, and the studio reinvests a share of its spare cash to keep
    // up. Keeping its distribution and production current is a cost of doing business,
    // senior to dividends like debt service above, so it draws on cash above the same
    // quarter-reserve operating cushion, not above the full payout reserve. Above the
    // full reserve, only a studio already rich (in practice, one a cash-hoarding group
    // feeds) ever invested: every other studio's tech decayed toward zero, its films
    // performed below their budget, it earned less, and one group's studio took ~90% of
    // the box office by the last decade (trends gross_hhi 0.25 to 0.78, 2026-12-11).
    // A studio with no spare cash still falls behind, which is the point of the decay.
    const techInvested = techYearStep(d, st, DEBT_SERVICE_RESERVE_FRACTION * payoutReserve, seed);
    // Lever 4 (borrowing-cycle fix, 2026-12-10; floored at 0.5 in round 3): the payout
    // share itself is scaled down by the debt the studio still carries AFTER service
    // (studio/books.ts payoutDebtFactor) — a dividend covenant, so an indebted studio
    // keeps more of its surplus to fund its own slate and clear its debt instead of
    // sweeping it all up to a parent that then has to lend it back. The floor is 0.5,
    // not 0: deeply indebted studios still pay materially less, but the upward flow
    // never dies — with the floor at 0, round 2 starved the top of the chain (player
    // cash $8,388M → $210.9M) and the player stopped buying and rescuing. The debt-free
    // payout is unchanged: same reserve, same share, same amount. Expect player payouts
    // to fall while its studios owe — that is the point, the empire keeps its capital
    // in the studios that earn it. Covers are NOT made loans: the subsidiary keeps its
    // own capital, so the parent never strips it dry first.
    const owner = company.owner;
    const playerOwned = company.playerOwned;
    // Every company pays out what it holds beyond its reserve, at the same share (companies-plan §3 "Up"). Its owner
    // takes it: the parent company, the player, or, for a company at the top of its chain that the player does not own,
    // its outside shareholders — the same people its sale price goes to (company_sale.ts transferStudio), so the money
    // leaves the simulated economy to them, logged as `dividend`. Before 2026-12-11 a top company paid nobody (user
    // 2026-12-10, when the sim had no outside shareholders), and groups and streamers piled up tens of billions they
    // could only spend on more films and more companies (user 2026-12-11: "an actual logical place the money is
    // ending up").
    const paid = payout(s.get('cash', st), studioSpend[st] as number, startCash, wb.reserveYears, payoutShare(seed, st, wb.payout, goalVerdict(d, seed, st, 1 + wb.interest)) * payoutDebtFactor(Math.max(0, s.get('debt', st)), payoutReserve));
    const dividend = owner < 0 && !playerOwned ? paid : 0;
    addCash(d, 'studio', st, -paid);
    // An owned company pays its owner its share of the payout.
    // A player-owned company has no studio owner: the player is its sole owner, so the whole payout is theirs.
    // A subsidiary pays its whole payout up to its parent studio instead: there are no outside
    // shareholders inside the player's empire, and the parent's own payout then carries it to
    // the player. Subsidiaries close their books before their owners (depth order above), so
    // what they pay up is in the parent's cash the same year.
    const up = owner >= 0 ? paid * ownerTake(seed, owner) : 0;
    // A payout to an owner who owes goes to the debt first (game/debt.ts payToDebt): a loan
    // taken to found a studio is paid down from that studio's payouts, before the owner
    // sees any of it as cash. What is left over still reaches the owner.
    if (playerOwned && owner >= 0) {
      const toDebt = payToDebt(d, 'studio', owner, paid);
      addCash(d, 'studio', owner, paid - toDebt);
      received[owner] = (received[owner] as number) + (paid - toDebt);
    } else {
      if (playerOwned && paid > 0 && pid >= 0) {
        const toDebt = payToDebt(d, 'person', pid, paid);
        if (toDebt > 0) d.emit('repaid', [pid], { amount: Math.round(toDebt * 1000) / 1000, debt: Math.round(p.get('debt', pid) * 1000) / 1000 });
        addCash(d, 'person', pid, paid - toDebt);
      }
      if (up > 0) {
        const toDebt = payToDebt(d, 'studio', owner, up);
        addCash(d, 'studio', owner, up - toDebt);
        received[owner] = (received[owner] as number) + (up - toDebt);
      }
    }
    // Borrowing is limited by what the library will still earn (studio-economy-plan §3, phase 2). A studio owing more
    // than that cannot repay: unless its owner pays the gap, it closes (companies-plan §4.5, user 2026-12-09), and its
    // lenders take what is left (market.ts closeStudio). Debt never compounds without end.
    // What it owes is one net figure: borrowed principal plus any overdraft, less cash in hand. One test, so a
    // solvent studio whose cash covers its principal is never closed, and an overdraft and a
    // principal that each fit under the library but not together are not missed.
    const { debt, worth, short } = studioShortfall(d, st, seed);
    // Insolvency de minimis (game/insolvency.ts): a shortfall that is dust relative to
    // the studio's own scale — under 1% of its operating floor — is not insolvency, so
    // a newborn blockbuster is not closed over a $7.5M residual on $1,500M of scale.
    // Genuinely distressed studios (short above 1% of scale) still trigger as before.
    if (short > insolvencyDeMinimis(startCash)) {
      if (playerOwned && pid >= 0) {
        // Yours: you decide (§3 "Down" asks the owner, and the owner is you). The money comes from the company that
        // owns it when it is one of yours, else from your own pocket. With nobody able to pay, there is nothing to ask.
        const payer = owner >= 0 ? s.get('cash', owner) : p.get('cash', pid);
        if (payer >= short && !player(d).inbox.some((x) => x.kind === 'studio_rescue' && x.about === String(st))) {
          const ev = d.emit('studio_insolvent', [pid], { studio: st, year, debt: r1(debt), worth: r1(worth), short: r1(short) });
          pushItem(d, { kind: 'studio_rescue', film: -1, about: String(st), options: [new RescueStudio(st), new LetStudioClose(st)], defaultIndex: 1, deadline: d.field('q') }, [ev]);
        } else if (payer < short) {
          // You cannot pay the gap, so there is nothing to ask — but the studio is offered to
          // the best buyer first, exactly as an NPC-owned one is below: a sale puts the price
          // in your pocket (company_sale.ts) instead of the lenders closing it. Only with no
          // buyer, or a refused sale, does it close.
          const best = bestBuyerForStudio(d, st, seed);
          if (!best || transferStudio(d, st, best.buyer, year, stream(seed, Purpose.companies, st, year, 5), { playerId: pid, cause: -1, seed, failing: !best.alternative }) !== 'sold') closeStudio(d, st, year, seed, debt, worth);
        }
      } else if (owner >= 0 && s.get('cash', owner) >= short && worth > short
        && stream(seed, Purpose.companies, st, year, 1).chance(rescueChance(s.get('ownerRescues', owner), s.get('ownerLetClose', owner)))) {
        // Before closing, it asks its owner (§3, "Down"): the owner pays off what the library cannot cover, when it has
        // the cash and the library is worth more than what that costs it. Affordability stays a hard gate, but whether
        // it pays is now a chance, shifted by what the owner has done before (game/tendencies.ts rescueChance): a
        // rescuer pays about 95% of the time, an owner that has only ever let studios close about 75%, and luck
        // stays on top. Otherwise it lets it fall — to a buyer first, below.
        rescueStudio(d, st, owner, short, year);
      } else {
        // Distressed sale first (companies-plan §4.2, as a small extension of this block): before the lenders close
        // it, the best NPC buyer gets its price-scaled chance through the one sale path (company_sale.ts). A sale
        // moves the whole company, debt included, to a buyer that values it more; only with no buyer, or a refused
        // sale, does it close.
        const best = bestBuyerForStudio(d, st, seed);
        if (!best || transferStudio(d, st, best.buyer, year, stream(seed, Purpose.companies, st, year, 4), { playerId: pid, cause: -1, seed, failing: !best.alternative }) !== 'sold') closeStudio(d, st, year, seed, debt, worth);
      }
    }
    studioCashTotal += s.get('cash', st);
    // Acquisition learning (game/debt.ts): a studio that borrowed to buy another company
    // this year (STUDIOS acqYear) learns from what the bought studio did in its first year
    // under new ownership (since == year, owner is the buyer). It made money: the buyer's
    // learned weight rises 0.05; it lost money: it falls 0.05, clamped to ±0.3. Successful
    // buys raise the score for similar deals, losing buys lower it — learning from
    // outcomes, with no model and no stored history beyond the one number.
    if (owner >= 0 && s.get('acqYear', owner) === year && s.get('since', st) === year) {
      const profit = studioProfits[st] as number;
      if (profit !== 0) {
        s.set('acqLearn', owner, clamp(s.get('acqLearn', owner) + (profit > 0 ? ACQUISITION_LEARN_STEP : -ACQUISITION_LEARN_STEP), -ACQUISITION_LEARN_MAX, ACQUISITION_LEARN_MAX));
      }
    }
    // Only what happened: no event for a quiet year, no field that is zero. The cash moved by library − overhead − running − headPay − interest − payout.
    const tech2 = (x: number): number => Math.round(x * 100) / 100;
    const lines = { films: studioFilms[st] as number, profit: r1(studioProfits[st] as number), library: r1(lib.income), overhead: r1(overhead), running: r1(running), headPay: r1(headPay), interest: r1(interest), debtInterest: r1(debtInterest), debt: r1(s.get('debt', st)), payout: r1(paid), dividend: r1(dividend), received: r1(received[st] as number), playerPayout: r1(playerOwned && owner < 0 ? paid : 0), paidUp: r1(playerOwned && owner >= 0 ? paid : up), techInvest: r1(techInvested), techDist: tech2(s.get('techDist', st)), techProd: tech2(s.get('techProd', st)), techMkt: tech2(s.get('techMkt', st)), techMerch: tech2(s.get('techMerch', st)) };
    const said = Object.fromEntries(Object.entries(lines).filter(([, v]) => v !== 0));
    if (Object.keys(said).length > 0) d.emit('studio_year', [], { studio: st, year, ...said });
  }

  // The yearly owner review (game/owner_closure.ts): after the year's books, every NPC
  // owner judges its own subsidiaries — a chronic loser may be closed voluntarily, with
  // the parent deciding the disposition — before new companies open into the room a
  // closure left. Player-owned subsidiaries are never touched here; the player decides
  // for their own via CloseCompany.
  ownerReview(d, seed);
  // Break-ups (game/buyouts.ts, companies-plan §4.4): an owner offers the company an outsider values more than it does.
  breakUps(d, seed, year, pid);
  // Healthy buyouts (game/buyouts.ts, companies-plan §4.3): money a company does not need goes looking for work.
  healthyBuyouts(d, seed, year, pid);

  // New companies (companies-plan §4.6): where the films a kind of studio makes made money this year, whoever made
  // them (each film kind weighted by its share of that studio kind's slate, STUDIO_KINDS mix), and the kind has fewer
  // open studios than the world began with, new money opens one, into the room a closure left: a media group's spare
  // cash when one has enough (game/buyouts.ts), else outside money. Films that lose money draw none. Before 2026-12-11
  // the signal was the kind's own open studios' profit, so a kind that had closed every studio earned nothing and
  // could never come back: blockbuster studios were gone for good in 2 to 4 of 6 trend worlds. Media groups make no
  // films, so only a player founds one.
  const began = new Map<number, number>();
  const open = new Map<number, number>();
  const made = new Map<number, number>();
  const rows = s.size;
  for (let st = 0; st < rows; st++) {
    const k = s.get('kind', st);
    if (s.get('founded', st) === 0) began.set(k, (began.get(k) ?? 0) + 1);
    if (!isOpen(s, st)) continue;
    open.set(k, (open.get(k) ?? 0) + 1);
  }
  for (const k of began.keys()) {
    const mix = STUDIO_KINDS[k]?.mix ?? {};
    for (const [fk, share] of Object.entries(mix) as [FilmKind, number][]) made.set(k, (made.get(k) ?? 0) + share * (filmKindProfit.get(fk) ?? 0));
  }
  for (const [k, n] of began) {
    if (makesFilms(k) && (open.get(k) ?? 0) < n && (made.get(k) ?? 0) > 0) foundCompany(d, k, year, { playerId: -1, cause: -1, seed, funder: newStudioFunder(d, seed, k) });
  }
  // Studio heads (game/heads.ts): after the year's books and deals, every company's head is judged, empty chairs are
  // filled, and each culture moves toward whoever runs it.
  studioHeads(d, seed, year, pid);

  let alive = 0;
  for (let i = 0; i < p.size; i++) {
    const flags = p.get('flags', i);
    if (flags & FLAG.alive) alive++;
  }
  const yearStats = (d as any).yearStats ?? { deaths: 0, retirements: 0 };
  const deaths = yearStats.deaths;
  const retirements = yearStats.retirements;

  d.emit('world_year', [], {
    year,
    alive,
    deaths,
    retirements,
    films: filmsReleasedYear,
    studioCash: Math.round(studioCashTotal * 10) / 10,
    installments: installmentsYear,
    gross: Math.round(totalGrossYear * 10) / 10,
  });
}

function clientFacts(p: Reader, i: number, year: number): ClientFacts {
  const years = Math.max(1, year - p.get('cohort', i) + 1);
  return {
    craft: p.get('craft', i), gift: p.get('gift', i), heat: p.get('heat', i), prestige: p.get('prestige', i),
    recognition: p.get('recognition', i), quote: quote(standing(p, i), 50), creditsPerYear: p.get('credits', i) / years,
  };
}

/** Phase 7: agents sign and drop clients by their own utility (§11.3, §12.3). */
/** An agent lets go of a client. If the client is the player, the team's agent goes too (§13.1). */
function dropAgentOf(d: WorldDraft, i: number): void {
  setAgent(d, i, -1);
  if (i === player(d).id) setPlayer(d, (x) => ({ team: { ...x.team, agent: null } }));
}

export function agentsTurn(d: WorldDraft, seed: number): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const r = stream(seed, Purpose.agent, 0, year);
  const agents: number[] = [];
  for (let i = 0; i < p.size; i++) if ((p.get('role', i) & ROLE.agent) && working(p, i)) agents.push(i);
  if (!agents.length) return;
  const clients = new Map<number, number>();
  for (let i = 0; i < p.size; i++) {
    const a = p.get('agent', i);
    if (a < 0) continue;
    if (!working(p, a) || !working(p, i)) {
      dropAgentOf(d, i);
      // The player is told: an agent never just vanishes from the team.
      if (i === player(d).id && working(p, i)) d.emit('agent_dropped', [i, a], { agent: a, client: i, reason: 'agent_gone' });
      continue;
    }
    clients.set(a, (clients.get(a) ?? 0) + 1);
  }
  for (const a of agents) p.set('clients', a, clients.get(a) ?? 0);
  const pl = player(d);
  const unrepresented: number[] = [];
  for (let i = 0; i < p.size; i++) {
    if (!(p.get('role', i) & ROLE.actor) || !working(p, i)) continue;
    const a = p.get('agent', i);
    if (a < 0) { unrepresented.push(i); continue; }
    // Agents drop clients who are no longer worth the room.
    const w = [p.get('w0', a), p.get('w1', a), p.get('w2', a), p.get('w3', a), p.get('w4', a), p.get('w5', a)];
    const kind = agencyKind(standingScore(standing(p, a)));
    if (signUtility(w, clientFacts(p, i, year), clients.get(a) ?? 0, kind) < -0.6) {
      dropAgentOf(d, i);
      clients.set(a, (clients.get(a) ?? 1) - 1);
      if (d.near(i)) d.emit('agent_dropped', [i, a], { agent: a, client: i });
    }
  }
  // Each agent with room looks at a few unrepresented people and signs the best worth signing.
  for (const a of agents) {
    const kind = agencyKind(standingScore(standing(p, a)));
    const w = [p.get('w0', a), p.get('w1', a), p.get('w2', a), p.get('w3', a), p.get('w4', a), p.get('w5', a)];
    let best = -1;
    let bestU = 0;
    for (let k = 0; k < 10 && unrepresented.length; k++) {
      const c = r.pick(unrepresented);
      if (p.get('agent', c) >= 0) continue;
      const u = signUtility(w, clientFacts(p, c, year), clients.get(a) ?? 0, kind) + 0.15 * r.gumbel();
      if (u > bestU) { bestU = u; best = c; }
    }
    if (pl.id >= 0 && p.get('agent', pl.id) < 0 && pl.endedAt === null && !player(d).inbox.some((x) => x.kind === 'agent')) {
      const u = signUtility(w, clientFacts(p, pl.id, year), clients.get(a) ?? 0, kind) + 0.15 * r.gumbel();
      if (u > bestU) { bestU = u; best = pl.id; }
    }
    if (best < 0) continue;
    if (best === pl.id) {
      // The player answers for themselves (§11.3: no automatic signing).
      const ev = d.emit('agent_approached', [pl.id, a], { agent: a });
      pushItem(d, { kind: 'agent', film: -1, about: String(a), options: [new SignAgent(a), new NoAgent(a)], defaultIndex: 1, deadline: d.field('q') }, [ev]);
      continue;
    }
    setAgent(d, best, a);
    clients.set(a, (clients.get(a) ?? 0) + 1);
    if (d.near(best) || d.near(a)) d.emit('agent_signed', [best, a], { agent: a, client: best });
  }
}

/** Phase 8: the year's summary fact for the player, then the year's scratch is cleared. */
export function summary(d: WorldDraft): void {
  const p = d.people;
  const pl = player(d);
  if (pl.id >= 0 && pl.endedAt === null) {
    const i = pl.id;
    const g = Array.from(GENRES, (_, k) => p.get(`g${k}` as Col, i));
    const t = Array.from({ length: 6 }, (_, k) => p.get(`t${k}` as Col, i));
    const kv = Array.from({ length: 6 }, (_, k) => p.get(`k${k}` as Col, i));
    const r1 = (x: number): number => Math.round(x * 10) / 10;
    d.emit('year', [i], {
      heat: r1(p.get('heat', i)), heatLast: r1(p.get('heatLast', i)), prestige: r1(p.get('prestige', i)), affection: r1(p.get('affection', i)),
      notoriety: r1(p.get('notoriety', i)), recognition: r1(p.get('recognition', i)), standing: r1(standingScore(standing(p, i))),
      cash: Math.round(p.get('cash', i) * 1000) / 1000, floor: Math.round(p.get('floor', i) * 1000) / 1000, debt: Math.round(p.get('debt', i) * 1000) / 1000, interestPaid: Math.round(p.get('interestPaid', i) * 1000) / 1000, debtDue: p.get('debtDue', i), drive: Math.round(p.get('drive', i)),
      weights: Array.from({ length: 6 }, (_, k) => Math.round(p.get(`w${k}` as Col, i) * 100) / 100),
      genre: topIndex(g), type: topIndex(t), kind: topIndex(kv), legibility: Math.round(legibility(g, t)), credits: p.get('credits', i),
      agent: p.get('agent', i), stance: pl.stance,
    });
  }
  for (const col of ['yIncome', 'yNotices', 'yBilling', 'yFlags', 'yHonours'] as const) d.people.write(col).fill(0);
  // Where the new year starts, after the fade: how far you move is this year's work against it. Taken
  // before the fade, it measured only the fade, and every known name read "fading" (playtest 2026-12-04).
  d.people.write('heatLast').set(d.people.read('heat'));
}
