/**
 * world-sim-plan §5.5–§5.8 — the yearly systems, in phase order: awards season (part-04 §4.11),
 * life and money (part-11), ambitions and drive (open-calendar §11.1) with Standing decay (§4.3),
 * the population (debuts, retirement, death), the world (genre cycle and the Era, pillar 5),
 * agents (§11.3), and the Reckoning (§3.5).
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream } from '../core/rng.ts';
import { AMBITIONS, AMBITION_NAMES, drift, driveSentence, nextDrive, type Weights } from '../actor/ambition.ts';
import { AFFECTION_DECAY, HEAT_KEEP, NOTORIETY_DECAY, PRESTIGE_DECAY, standingBand, standingScore } from '../actor/standing.ts';
import { buzzScore, narrativeBonus, CATEGORY_FRAUD_ADVANTAGE } from '../awards/awards.ts';
import { agencyKind, agentCut, signChance } from '../leverage/agents.ts';
import { deathChance, healthWords, nextHealth, nextStrain, nextTrouble, TROUBLE } from '../life/health.ts';
import { moneyYear } from '../life/money.ts';
import { clashed } from '../rolodex/edges.ts';
import { nextHeat, turnEra } from '../world/genres.ts';
import { GENRE_WORDS, GENRES } from '../actor/persona.ts';
import type { WorldDraft } from './draft.ts';
import { player, pushItem, pushNews, setPlayer } from './inbox.ts';
import { checkMilestones, progressWords } from './milestones.ts';
import { filmTitle, personName } from './names.ts';
import { actorSpec, addPerson, directorSpec } from './population.ts';
import { Campaign, NoAgent, SignAgent } from './playeractions.ts';
import { FLAG, ROLE, STAGE, yearOf, type PEOPLE, type Trade } from './world.ts';
import { moneyWords, movementWord } from './words.ts';

type Col = keyof typeof PEOPLE;

function working(p: { get(c: Col, i: number): number }, i: number): boolean {
  return (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive;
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
      const age = year - p.get('born', i);
      const narrative = narrativeBonus({
        priorNominations: p.get('noms', i), priorWins: p.get('wins', i), transformation: (c.get('flags', row) & 1) !== 0, heatYearsBelow25: 0,
        age, announcedRetirement: false, firstNomination: p.get('noms', i) === 0, posthumous: false, tentpolesLast3Years: 0, creditsThisSeason: 1,
      });
      const z = stream(seed, Purpose.awards, row, year).gauss();
      out.push({ row, person: i, film, category: b === 0 ? 'lead' : 'supporting', buzz: buzzScore(c.get('notices', row), f.get('critic', film), 0, p.get('prestige', i), narrative, 0, z) });
    }
  }
  return out;
}

/** Phase 1: if the player is in contention, ask whether to campaign (part-04 §4.11). */
export function contention(d: WorldDraft, seed: number): void {
  const pl = player(d);
  if (pl.id < 0 || pl.endedAt !== null) return;
  const year = yearOf(d.field('q'));
  const all = entries(d, seed, year);
  const mine = all.filter((e) => e.person === pl.id).sort((a, b) => b.buzz - a.buzz)[0];
  if (!mine) return;
  const rank = all.filter((e) => e.category === mine.category && e.buzz > mine.buzz).length;
  if (rank > 8) return;
  const title = filmTitle(d.base.seed, mine.film, d.films.get('installment', mine.film));
  const options = [new Campaign(mine.row, 0, false), new Campaign(mine.row, 0.4, false), new Campaign(mine.row, 1.5, false)];
  if (mine.category === 'lead') options.push(new Campaign(mine.row, 0.4, true));
  pushItem(d, {
    kind: 'awards', title: 'Awards season', body: `People are talking about you in ${title}. ${rank <= 2 ? 'You’re one of the favourites.' : 'You’re on the long list.'} A campaign costs money and lunches.`,
    options, defaultIndex: 0, deadline: d.field('q'), film: mine.film,
  });
}

/** Phase 2: the ceremonies. Festival and critics' prizes are the first rung; then nominations and wins. */
export function awards(d: WorldDraft, seed: number): void {
  const year = yearOf(d.field('q'));
  const p = d.people;
  const pl = player(d);
  const all = entries(d, seed, year);
  const results: string[] = [];
  for (const e of all) {
    let campaign = 0;
    let category = 0;
    if (e.person === pl.id && pl.campaign && pl.campaign.row === e.row) {
      campaign = clamp(pl.campaign.spend * 45, 0, 100);
      if (pl.campaign.fraud) { e.category = 'supporting'; category = CATEGORY_FRAUD_ADVANTAGE; }
    } else if (e.person !== pl.id && p.get('w1', e.person) >= 0.25 && p.get('cash', e.person) >= 1 && e.buzz >= 45) {
      campaign = 40;
      p.set('cash', e.person, p.get('cash', e.person) - 0.8);
    }
    e.buzz += 0.14 * campaign + 0.1 * category;
  }
  for (const cat of ['lead', 'supporting'] as const) {
    const ranked = all.filter((e) => e.category === cat).sort((a, b) => b.buzz - a.buzz);
    const seen = new Set<number>();
    const nominees = ranked.filter((e) => (seen.has(e.person) ? false : (seen.add(e.person), true))).slice(0, 5);
    // The first rung: critics' prizes for the next best few.
    for (const e of ranked.slice(5, 9)) honour(d, e.person, 1, `A critics’ prize for ${filmTitle(d.base.seed, e.film, 0)}.`);
    nominees.forEach((e, idx) => {
      p.set('noms', e.person, Math.min(255, p.get('noms', e.person) + 1));
      p.set('prestige', e.person, clamp(p.get('prestige', e.person) + 4, 0, 100));
      p.set('heat', e.person, clamp(p.get('heat', e.person) + 3, 0, 100));
      honour(d, e.person, idx === 0 ? 13 : 3, null);
      if (idx === 0) {
        p.set('wins', e.person, Math.min(255, p.get('wins', e.person) + 1));
        p.set('prestige', e.person, clamp(p.get('prestige', e.person) + 8, 0, 100));
        p.set('heat', e.person, clamp(p.get('heat', e.person) + 5, 0, 100));
      }
      for (const other of nominees) if (other.person !== e.person) clashed(d.edges, e.person, other.person, year);
      if (e.person === pl.id) results.push(idx === 0 ? `You won, for ${filmTitle(d.base.seed, e.film, 0)}.` : `Nominated for ${filmTitle(d.base.seed, e.film, 0)}. ${personName(d.base.seed, nominees[0]?.person ?? 0)} won.`);
    });
    if (nominees[0]) d.set('trades', [...d.field('trades'), { year, text: `${personName(d.base.seed, nominees[0].person)} wins best ${cat} performance.`, people: [nominees[0].person] } as Trade].slice(-300));
  }
  // Festival prizes for the year's best small films.
  const f = d.films;
  const fest: number[] = [];
  for (let film = 0; film < f.size; film++) {
    if (f.get('stage', film) === STAGE.released && yearOf(f.get('release', film)) === year && f.get('kind', film) <= 0 && f.get('critic', film) >= 70) fest.push(film);
  }
  fest.sort((a, b) => f.get('critic', b) - f.get('critic', a));
  for (const film of fest.slice(0, 6)) {
    const lead = d.cast.get('person', f.get('cast0', film));
    if (lead >= 0) honour(d, lead, 1, `A festival prize for ${filmTitle(d.base.seed, film, 0)}.`);
    const dir = f.get('director', film);
    if (dir >= 0) honour(d, dir, 1, `A festival prize for directing ${filmTitle(d.base.seed, film, 0)}.`);
  }
  if (pl.campaign) {
    const spend = pl.campaign.spend;
    if (spend > 0) p.set('cash', pl.id, p.get('cash', pl.id) - spend);
  }
  if (results.length) pushNews(d, { kind: 'awards', text: results.join(' ') });
  setPlayer(d, () => ({ campaign: null }));
}

function honour(d: WorldDraft, person: number, points: number, news: string | null): void {
  const p = d.people;
  p.set('honours', person, p.get('honours', person) + points);
  p.set('yHonours', person, p.get('yHonours', person) + points);
  if (news && person === player(d).id) pushNews(d, { kind: 'awards', text: news });
}

/** Phase 3: health, strain, trouble, death and retirement; then money. */
export function life(d: WorldDraft, seed: number): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const pl = player(d);
  for (let i = 0; i < p.size; i++) {
    if (!working(p, i)) continue;
    const r = stream(seed, Purpose.life, i, year);
    const age = year - p.get('born', i);
    const isPlayer = i === pl.id;
    const lyingLow = isPlayer ? pl.lowQuarters >= 2 : p.get('yQuarters', i) === 0;
    const strain = nextStrain(p.get('strain', i), p.get('yQuarters', i), lyingLow);
    p.set('strain', i, strain);
    const trouble0 = p.get('trouble', i);
    const broke = p.get('cash', i) < 0;
    const trouble = nextTrouble(trouble0, strain, p.get('drive', i), broke, r.float());
    p.set('trouble', i, trouble);
    p.set('health', i, nextHealth(p.get('health', i), age, strain, trouble, r.gauss()));
    if (isPlayer && trouble !== trouble0 && trouble > 0 && trouble < 4) {
      const cause = p.get('drive', i) < 40 ? 'You stopped wanting it, and something filled the space.' : strain > 50 ? 'You worked yourself past the point of rest.' : broke ? 'The money worries never stop.' : 'It started as something to take the edge off.';
      pushNews(d, { kind: 'life', text: `${healthWords(p.get('health', i), strain, trouble) ?? TROUBLE[trouble]} ${cause}` });
    }
    if (r.chance(deathChance(age, p.get('health', i), trouble)) || age >= 90) {
      p.set('flags', i, p.get('flags', i) & ~FLAG.alive);
      if (isPlayer) setPlayer(d, () => ({ endedAt: d.field('q'), endReason: age >= 90 ? 'age' : 'died' }));
      continue;
    }
    if (!isPlayer && (p.get('role', i) & (ROLE.actor | ROLE.director))) {
      const idle = year - p.get('lastCredit', i);
      const drive = p.get('drive', i);
      const quit = (age > 60 ? 0.02 + 0.012 * (age - 60) : 0) + (drive < 25 ? 0.12 : 0) + (idle >= 5 && age > 35 ? 0.05 : 0) + (idle >= 8 ? 0.1 : 0);
      if (r.chance(quit)) { p.set('flags', i, p.get('flags', i) | FLAG.retired); continue; }
    }
    // Money (§11.6): the year's income after the agent's cut; the floor ratchets.
    const agent = p.get('agent', i);
    const cut = agent >= 0 ? agentCut(agencyKind(standingScore({ heat: p.get('heat', agent), prestige: p.get('prestige', agent), affection: p.get('affection', agent), notoriety: p.get('notoriety', agent) }))) - 0.1 : -0.1; // net_income already takes an agent's 10%
    const m = moneyYear({ cash: p.get('cash', i), peak: p.get('peak', i), floor: p.get('floor', i) }, p.get('yIncome', i) * (1 - cut), 0, r.float());
    p.set('cash', i, m.cash);
    p.set('peak', i, m.peak);
    p.set('floor', i, m.floor);
    p.set('peakCash', i, Math.max(p.get('peakCash', i), m.cash));
  }
}

function progress(p: { get(c: Col, i: number): number }, i: number): number[] {
  const flags = p.get('yFlags', i);
  const worked = (flags & 1) !== 0;
  const income = p.get('yIncome', i);
  const floor = Math.max(p.get('floor', i), 0.05);
  return [
    p.get('yNotices', i) > 0 ? clamp((p.get('yNotices', i) - 58) / 15, -1, 1) : -0.3,
    p.get('yHonours', i) > 0 ? clamp(p.get('yHonours', i) / 4, 0, 1) : -0.15,
    clamp((income - floor) / (floor * 2), -1, 1),
    worked ? 0.5 : -0.6,
    flags & 2 ? 0.8 : -0.15,
    flags & 4 ? 0.9 : flags & 8 ? 0.25 : -0.2,
  ];
}

/** Phase 4: drive, drift, Standing decay, and the player's milestones. */
export function ambitions(d: WorldDraft): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const pl = player(d);
  for (let i = 0; i < p.size; i++) {
    if (!working(p, i)) continue;
    if ((p.get('role', i) & (ROLE.actor | ROLE.director)) === 0) continue;
    const w = [p.get('w0', i), p.get('w1', i), p.get('w2', i), p.get('w3', i), p.get('w4', i), p.get('w5', i)] as Weights;
    const prog = progress(p, i);
    p.set('drive', i, nextDrive(p.get('drive', i), w, prog));
    const age = year - p.get('born', i);
    const next = drift(w, { age, progress: prog, moneyTrouble: p.get('cash', i) < p.get('floor', i) });
    next.forEach((x, k) => p.set(`w${k}` as Col, i, x));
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
    const st = standingScore({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
    p.set('recognition', i, p.get('recognition', i) * (st >= 45 ? 0.8 : 0.9));
    if (age > 55) p.set('gift', i, Math.max(0, p.get('gift', i) - 0.5));
  }
  checkMilestones(d);
}

/** Phase 5: debuts replace the retired and the dead; some Voice-leaning actors start directing. */
export function population(d: WorldDraft, seed: number): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const t = d.field('targets');
  let actors = 0;
  let directors = 0;
  for (let i = 0; i < p.size; i++) {
    if (!working(p, i)) continue;
    if (p.get('role', i) & ROLE.actor) actors++;
    if (p.get('role', i) & ROLE.director) directors++;
  }
  const r = stream(seed, Purpose.debut, 0, year);
  for (let k = actors; k < t.actors; k++) {
    const age = r.chance(0.85) ? r.int(18, 26) : r.int(27, 40);
    addPerson(d, actorSpec(r, year, age, false), year);
  }
  let need = t.directors - directors;
  if (need > 0) {
    for (let i = 0; i < p.size && need > 0; i++) {
      if (!working(p, i) || (p.get('role', i) & ROLE.director) || !(p.get('role', i) & ROLE.actor) || i === player(d).id) continue;
      if (p.get('w5', i) >= 0.3 && p.get('credits', i) >= 4 && year - p.get('born', i) >= 28 && r.chance(0.2)) {
        p.set('role', i, p.get('role', i) | ROLE.director);
        need--;
      }
    }
    for (; need > 0; need--) addPerson(d, directorSpec(r, year, r.int(26, 40), false), year);
  }
}

/** Phase 6: the genre cycle, the Era, studio fortunes. */
export function worldTurn(d: WorldDraft, seed: number): void {
  const year = yearOf(d.field('q'));
  const f = d.films;
  const sums = Array(10).fill(0) as number[];
  const counts = Array(10).fill(0) as number[];
  for (let film = 0; film < f.size; film++) {
    if (f.get('stage', film) !== STAGE.released || yearOf(f.get('release', film)) !== year) continue;
    const g = f.get('genre', film);
    sums[g] = (sums[g] as number) + clamp((f.get('roi', film) - 1) / 2, -1, 1);
    counts[g] = (counts[g] as number) + 1;
  }
  const hits = sums.map((s, g) => ((counts[g] as number) ? s / (counts[g] as number) : 0));
  const r = stream(seed, Purpose.era, 0, year);
  let heat = nextHeat(d.field('genreHeat'), hits, r);
  if (year >= d.field('nextEraYear')) {
    const turn = turnEra(heat, r, d.field('era'));
    heat = turn.heat;
    d.set('era', d.field('era') + 1);
    d.set('nextEraYear', year + r.int(10, 15));
    const text = `The industry has turned: ${turn.name}. ${GENRE_WORDS[GENRES[turn.rose] ?? 'drama']} is suddenly everywhere; ${GENRE_WORDS[GENRES[turn.fell] ?? 'drama']} can’t get made.`;
    d.set('trades', [...d.field('trades'), { year, text, people: [] }].slice(-300));
    pushNews(d, { kind: 'world', text });
  }
  d.set('genreHeat', heat);
  // Studio cash drifts back toward its kind's normal level (new money comes in, bad years hurt).
  const s = d.studios;
  for (let st = 0; st < s.size; st++) s.set('cash', st, s.get('cash', st) * 0.9 + 30);
}

/** Phase 7: agents sign people they can see; one may approach the player (§11.3). */
export function agentsTurn(d: WorldDraft, seed: number): void {
  const p = d.people;
  const year = yearOf(d.field('q'));
  const r = stream(seed, Purpose.agent, 0, year);
  const agents: number[] = [];
  for (let i = 0; i < p.size; i++) if ((p.get('role', i) & ROLE.agent) && working(p, i)) agents.push(i);
  if (!agents.length) return;
  const reachOf = (a: number): number => standingScore({ heat: p.get('heat', a), prestige: p.get('prestige', a), affection: p.get('affection', a), notoriety: p.get('notoriety', a) });
  const big = agents.filter((a) => agencyKind(reachOf(a)) === 'big');
  const boutique = agents.filter((a) => agencyKind(reachOf(a)) === 'boutique');
  const pl = player(d);
  for (let i = 0; i < p.size; i++) {
    if (!(p.get('role', i) & ROLE.actor) || !working(p, i)) continue;
    const visible = 0.6 * p.get('recognition', i) + p.get('heat', i);
    const agent = p.get('agent', i);
    if (agent >= 0) {
      if (!working(p, agent) || (agencyKind(reachOf(agent)) === 'big' && visible < 15 && r.chance(0.3))) {
        p.set('agent', i, -1);
        if (i === pl.id) pushNews(d, { kind: 'agent', text: `${personName(d.base.seed, agent)} let you go. Nobody is calling on your behalf now.` });
      }
      continue;
    }
    if (i === pl.id) {
      if (year - pl.lastAgentOffer < 2 || visible < 12 || pl.endedAt !== null) continue;
      const options = [];
      if (big.length && r.chance(signChance('big', visible) + 0.1)) options.push(new SignAgent(r.pick(big)));
      if (boutique.length && r.chance(signChance('boutique', visible) + 0.2)) options.push(new SignAgent(r.pick(boutique)));
      if (!options.length) continue;
      options.push(new NoAgent());
      setPlayer(d, () => ({ lastAgentOffer: year }));
      pushItem(d, { kind: 'agent', title: options.length > 2 ? 'Two agencies want to meet' : 'An agent wants to meet', body: 'People saw your work. Someone wants to represent you. It costs a cut of everything.', options, defaultIndex: options.length - 1, deadline: d.field('q') });
      continue;
    }
    const kind = visible >= 45 && big.length ? 'big' : 'boutique';
    const pool = kind === 'big' ? big : boutique;
    if (pool.length && r.chance(signChance(kind, visible))) p.set('agent', i, r.pick(pool));
  }
}

/** Phase 8: the Reckoning card, then the year's scratch is cleared. */
export function reckoning(d: WorldDraft): void {
  const p = d.people;
  const pl = player(d);
  const year = yearOf(d.field('q'));
  if (pl.id >= 0) {
    const i = pl.id;
    const st = standingScore({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) });
    const films = pl.credits.filter((c) => c.year === year).map((c) => c.title);
    const lean = AMBITIONS.filter((a) => a !== pl.ambition).map((a, k) => [a, p.get(`w${AMBITIONS.indexOf(a)}` as Col, i), k] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    const extra = lean && pl.secondLean && lean !== pl.secondLean ? `You find yourself wanting ${AMBITION_NAMES[lean].replace('The ', '').toLowerCase()} more than you used to.` : healthWords(p.get('health', i), p.get('strain', i), p.get('trouble', i));
    setPlayer(d, (x) => ({
      years: [...x.years, {
        year, age: year - p.get('born', i), films, standing: standingBand(st), movement: movementWord(p.get('heat', i), p.get('heatLast', i)),
        money: moneyWords(p.get('cash', i), p.get('floor', i)), ambition: `${AMBITION_NAMES[x.ambition]}: ${progressWords({ people: p, franchises: d.franchises, player: x, q: d.field('q') })}`,
        drive: driveSentence(p.get('drive', i), p.get('drive', i) >= 55), extra, prompts: x.promptsThisYear,
      }],
      promptsThisYear: 0, lowQuarters: 0, secondLean: lean,
    }));
  }
  for (const col of ['yIncome', 'yNotices', 'yBilling', 'yFlags', 'yHonours', 'yQuarters'] as const) d.people.write(col).fill(0);
}
