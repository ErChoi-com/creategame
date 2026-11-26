/**
 * world-sim-plan §5.5–§5.8 — the yearly systems, in phase order: awards season (part-04 §4.11),
 * life and money (part-11 §11.6–§11.7, without stored health, open-calendar §12.3), drive and
 * drift (§11.1) with Standing decay (§4.3), the population (debuts, retirement, death), the world
 * (genre cycle and the Era, pillar 5), agents signing by their own utility (§11.3, §12.3), and the
 * year's summary fact for the player. Every outcome is a fact in the log; no prose.
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream } from '../core/rng.ts';
import { drift, KINDS, nextDrive, type FilmKind, type Weights } from '../actor/ambition.ts';
import { legibility, topIndex } from '../actor/persona.ts';
import { AFFECTION_DECAY, HEAT_KEEP, NOTORIETY_DECAY, PRESTIGE_DECAY, quote, reach, standingScore, type Standing } from '../actor/standing.ts';
import { buzzScore, narrativeBonus, CATEGORY_FRAUD_ADVANTAGE } from '../awards/awards.ts';
import { agencyKind, agentCut, signUtility, type ClientFacts } from '../leverage/agents.ts';
import { deathChance, retireChance } from '../life/mortality.ts';
import { forcedCut, forcedSpendCut, npcMoneyYear, spendingBonus, spendingPaid, spendYear } from '../life/money.ts';
import { clashed } from '../contacts/edges.ts';
import { nextHeat, relativeHits, turnEra } from '../world/genres.ts';
import { DIRECTORS_PER_SLATE_FILM, STUDIO_KINDS } from '../studio/studios.ts';
import type { WorldDraft } from './draft.ts';
import { changeLiving, player, pushItem, setPlayer } from './inbox.ts';
import { actorSpec, addPerson, directorSpec, writerSpec } from './population.ts';
import { Campaign, NoAgent, SignAgent } from './playeractions.ts';
import { FLAG, MAX_AGE, ROLE, STAGE, yearOf, type PEOPLE } from './world.ts';
import { billingShares, filledBillings } from './production.ts';

type Col = keyof typeof PEOPLE;
type Reader = { get(c: Col, i: number): number };

function working(p: Reader, i: number): boolean {
  return (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive;
}

function standing(p: Reader, i: number): Standing {
  return { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
}

interface Entry { row: number; person: number; film: number; buzz: number; category: 'lead' | 'supporting' }

/** Every lead and supporting performance released this year, with its buzz before campaigns. */
function entries(d: WorldDraft, seed: number, year: number): Entry[] {
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const out: Entry[] = [];
  for (let film = 0; film < f.size; film++) {
    if (f.get('stage', film) !== STAGE.released || yearOf(f.get('release', film)) !== year) continue;
    const c0 = f.get('cast0', film);
    for (let k = 0; k < f.get('castN', film); k++) {
      const row = c0 + k;
      const b = c.get('billing', row);
      const i = c.get('person', row);
      if (b > 1 || i < 0) continue;
      const narrative = narrativeBonus({
        priorNominations: p.get('noms', i), priorWins: p.get('wins', i), transformation: (c.get('flags', row) & 1) !== 0, heatYearsBelow25: 0,
        age: year - p.get('born', i), announcedRetirement: false, firstNomination: p.get('noms', i) === 0, posthumous: false, tentpolesLast3Years: 0, creditsThisSeason: 1,
      });
      const z = stream(seed, Purpose.awards, row, year).gauss();
      const entry: Entry = { row, person: i, film, category: b === 0 ? 'lead' : 'supporting', buzz: buzzScore(c.get('notices', row), f.get('critic', film), 0, p.get('prestige', i), narrative, 0, z) };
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
      p.set('cash', e.person, p.get('cash', e.person) - 0.8);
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
      p.set('prestige', e.person, clamp(p.get('prestige', e.person) + 4, 0, 100));
      p.set('heat', e.person, clamp(p.get('heat', e.person) + 3, 0, 100));
      honour(d, e.person, idx === 0 ? 13 : 3);
      if (idx === 0) {
        p.set('wins', e.person, Math.min(255, p.get('wins', e.person) + 1));
        p.set('prestige', e.person, clamp(p.get('prestige', e.person) + 8, 0, 100));
        p.set('heat', e.person, clamp(p.get('heat', e.person) + 5, 0, 100));
        // Major annual award win elevates presence/gift
        const awardGift = clamp(1.0 * ((100 - p.get('gift', e.person)) / 100), 0.1, 1.0);
        p.set('gift', e.person, clamp(p.get('gift', e.person) + awardGift, 0, 100));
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
  if (pl.campaign && pl.campaign.spend > 0) p.set('cash', pl.id, p.get('cash', pl.id) - pl.campaign.spend);
  setPlayer(d, () => ({ campaign: null }));
}

/** Phase 3: death and retirement by age (no health is stored, §12.3), then money (§11.6). */
export function life(d: WorldDraft, seed: number): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const pl = player(d);
  let yearDeaths = 0;
  let yearRetirements = 0;
  for (let i = 0; i < p.size; i++) {
    if (!(p.get('flags', i) & FLAG.alive)) continue;
    const r = stream(seed, Purpose.life, i, year);
    const age = year - p.get('born', i);
    const isPlayer = i === pl.id;
    if (age >= MAX_AGE || (!isPlayer && r.chance(deathChance(age)))) {
      p.set('flags', i, p.get('flags', i) & ~FLAG.alive);
      yearDeaths++;
      d.emit('died', [i], { age, credits: p.get('credits', i), wins: p.get('wins', i), noms: p.get('noms', i) });
      if (isPlayer) setPlayer(d, () => ({ endedAt: d.field('q'), endReason: 'age' }));
      continue;
    }
    if (!working(p, i)) continue; // the retired still die, but earn and retire no more
    const idle = year - p.get('lastCredit', i);
    if (!isPlayer && (p.get('role', i) & (ROLE.actor | ROLE.director | ROLE.writer)) && r.chance(retireChance(age, p.get('drive', i), idle))) {
      p.set('flags', i, p.get('flags', i) | FLAG.retired);
      yearRetirements++;
      if (p.get('credits', i) > 0 || d.near(i)) d.emit('retired', [i], { age, drive: Math.round(p.get('drive', i)), idle, credits: p.get('credits', i) });
      continue;
    }
    const agent = p.get('agent', i);
    // An NPC pays only their own agent's cut (their agency's rate; none without an agent). The player's
    // team is paid in spendYear, from the terms they agreed (life/team.ts).
    const agentRate = !isPlayer && agent >= 0 ? agentCut(agencyKind(standingScore(standing(p, agent)))) : 0;
    const u = r.float();
    const before = { cash: p.get('cash', i), peak: p.get('peak', i), floor: p.get('floor', i) };
    const gross = p.get('yIncome', i);
    // The player spends a fixed amount they chose (§11.6 analog); everyone else keeps the income ratchet.
    const m = isPlayer ? forcedSpendCut(spendYear(before, gross, u, pl.team)) : forcedCut(npcMoneyYear(before, gross * (1 - agentRate), 0, u));
    p.set('cash', i, m.cash);
    p.set('peak', i, m.peak);
    if (isPlayer) changeLiving(d, m.floor); // a creditor's cut is felt like any other
    else p.set('floor', i, m.floor);
    p.set('peakCash', i, Math.max(p.get('peakCash', i), m.cash));
    if (isPlayer) {
      // Spending buys a little standing each year; the meters' own decay (ambitions) takes it back over time.
      const b = spendingBonus(spendingPaid(before, gross, pl.team));
      if (b > 0) {
        for (const meter of ['heat', 'prestige', 'notoriety'] as const) p.set(meter, i, clamp(p.get(meter, i) + b, 0, 100));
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
    p.set('drive', i, nextDrive(p.get('drive', i), w, prog));
    drift(w, { age: year - p.get('born', i), progress: prog, moneyTrouble: p.get('cash', i) < p.get('floor', i) }).forEach((x, k) => p.set(`w${k}` as Col, i, x));
    const flags = p.get('yFlags', i);
    if (flags & 1) p.set('workYears', i, Math.min(255, p.get('workYears', i) + 1));
    if (flags & 16) p.set('leadYears', i, Math.min(255, p.get('leadYears', i) + 1));
    const billing = p.get('yBilling', i);
    const away = i === pl.id && pl.awayYear === year;
    const keep = away ? 0.95 : billing === 3 ? HEAT_KEEP.lead : billing === 2 ? HEAT_KEEP.supporting : billing === 1 ? HEAT_KEEP.bit : HEAT_KEEP.idle;
    p.set('heatLast', i, p.get('heat', i));
    p.set('heat', i, p.get('heat', i) * keep);
    p.set('prestige', i, p.get('prestige', i) * PRESTIGE_DECAY);
    p.set('affection', i, p.get('affection', i) * AFFECTION_DECAY);
    p.set('notoriety', i, p.get('notoriety', i) * NOTORIETY_DECAY);
    p.set('recognition', i, p.get('recognition', i) * (standingScore(standing(p, i)) >= 45 ? 0.8 : 0.9));
    if (year - p.get('born', i) > 55) p.set('gift', i, Math.max(0, p.get('gift', i) - 0.5));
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
  for (let i = 0; i < p.size; i++) {
    if (!working(p, i)) continue;
    if (p.get('role', i) & ROLE.actor) actors++;
    if (p.get('role', i) & ROLE.director) directors++;
    if (p.get('role', i) & ROLE.writer) writers++;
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
  for (let st = 0; st < d.studios.size; st++) slateFilms += STUDIO_KINDS[d.studios.get('kind', st)]?.filmsPerYear ?? 0;
  let need = Math.max(t.directors, DIRECTORS_PER_SLATE_FILM * slateFilms) - directors;
  for (let i = 0; i < p.size && need > 0; i++) {
    if (!working(p, i) || (p.get('role', i) & ROLE.director) || !(p.get('role', i) & ROLE.actor) || i === player(d).id) continue;
    if (p.get('w5', i) >= 0.3 && p.get('credits', i) >= 4 && year - p.get('born', i) >= 28 && r.chance(0.2)) {
      p.set('role', i, p.get('role', i) | ROLE.director);
      d.emit('became_director', [i], { age: year - p.get('born', i) });
      need--;
    }
  }
  for (; need > 0; need--) {
    const age = r.int(26, 40);
    d.emit('debut', [addPerson(d, directorSpec(r, year, age, false), year)], { role: ROLE.director, age });
  }
}

/** Phase 6: the genre cycle, the Era, studio fortunes. */
/** How far each year moves the norms toward that year's releases (§4.3). */
const NORM_BLEND = 0.5;

export function worldTurn(d: WorldDraft, seed: number): void {
  const year = yearOf(d.field('q'));
  const f = d.films;
  const s = d.studios;
  const p = d.people;
  const sums = Array(10).fill(0) as number[];
  const counts = Array(10).fill(0) as number[];
  const studioFilms = Array(s.size).fill(0) as number[];
  const studioProfits = Array(s.size).fill(0) as number[];
  let filmsReleasedYear = 0;
  let totalGrossYear = 0;
  let installmentsYear = 0;
  // This year's parts, weighted as their Prestige and Affection gains are weighted.
  const part = { weight: 0, critic: 0, notices: 0, seen: 0, audience: 0, perf: 0 };
  const cast = d.cast;

  for (let film = 0; film < f.size; film++) {
    if (f.get('stage', film) !== STAGE.released || yearOf(f.get('release', film)) !== year) continue;
    filmsReleasedYear++;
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
      part.seen += seen;
      part.audience += seen * f.get('audience', film);
    }
    if (f.get('installment', film) >= 2) installmentsYear++;
    const g = f.get('genre', film);
    sums[g] = (sums[g] as number) + clamp((f.get('roi', film) - 1) / 2, -1, 1);
    counts[g] = (counts[g] as number) + 1;
    const st = f.get('studio', film);
    if (st >= 0 && st < s.size) {
      studioFilms[st] = (studioFilms[st] as number) + 1;
      const profit = 0.62 * gross - budget;
      studioProfits[st] = (studioProfits[st] as number) + profit;
    }
  }
  const hits = relativeHits(sums, counts);
  const r = stream(seed, Purpose.era, 0, year);
  let heat = nextHeat(d.field('genreHeat'), hits, r);
  if (year >= d.field('nextEraYear')) {
    const turn = turnEra(heat, r, d.field('era'));
    heat = turn.heat;
    d.set('era', d.field('era') + 1);
    d.set('nextEraYear', year + r.int(10, 15));
    d.emit('era', [], { era: d.field('era'), rose: turn.rose, fell: turn.fell });
  }
  d.set('genreHeat', heat);
  if (part.weight > 0) {
    // The first year sets the norms. After that each year moves them halfway, so one odd year doesn't.
    const was = d.field('norms');
    const now = { critic: part.critic / part.weight, notices: part.notices / part.weight, audience: part.audience / part.seen, perf: part.perf / part.weight };
    const move = (a: number, b: number): number => a + NORM_BLEND * (b - a);
    d.set('norms', was ? { critic: move(was.critic, now.critic), notices: move(was.notices, now.notices), audience: move(was.audience, now.audience), perf: move(was.perf ?? now.perf, now.perf) } : now);
  }
  d.emit('genres', [], { heat: heat.map((h) => Math.round(h)) });

  let studioCashTotal = 0;
  for (let st = 0; st < s.size; st++) {
    const oldCash = s.get('cash', st);
    const newCash = oldCash * 0.9 + 30;
    s.set('cash', st, newCash);
    studioCashTotal += newCash;
    const cashDelta = newCash - oldCash;
    d.emit('studio_year', [], {
      studio: st,
      year,
      cashDelta: Math.round(cashDelta * 10) / 10,
      films: studioFilms[st] as number,
      profit: Math.round((studioProfits[st] as number) * 10) / 10,
    });
  }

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
  d.people.set('agent', i, -1);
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
    p.set('agent', best, a);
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
    const g = Array.from({ length: 10 }, (_, k) => p.get(`g${k}` as Col, i));
    const t = Array.from({ length: 6 }, (_, k) => p.get(`t${k}` as Col, i));
    const kv = Array.from({ length: 6 }, (_, k) => p.get(`k${k}` as Col, i));
    const r1 = (x: number): number => Math.round(x * 10) / 10;
    d.emit('year', [i], {
      heat: r1(p.get('heat', i)), heatLast: r1(p.get('heatLast', i)), prestige: r1(p.get('prestige', i)), affection: r1(p.get('affection', i)),
      notoriety: r1(p.get('notoriety', i)), recognition: r1(p.get('recognition', i)), standing: r1(standingScore(standing(p, i))),
      cash: Math.round(p.get('cash', i) * 1000) / 1000, floor: Math.round(p.get('floor', i) * 1000) / 1000, drive: Math.round(p.get('drive', i)),
      weights: Array.from({ length: 6 }, (_, k) => Math.round(p.get(`w${k}` as Col, i) * 100) / 100),
      genre: topIndex(g), type: topIndex(t), kind: topIndex(kv), legibility: Math.round(legibility(g, t)), credits: p.get('credits', i),
      agent: p.get('agent', i), stance: pl.stance,
    });
  }
  for (const col of ['yIncome', 'yNotices', 'yBilling', 'yFlags', 'yHonours'] as const) d.people.write(col).fill(0);
}
