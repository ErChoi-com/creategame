/**
 * world-sim-plan §5.3–§5.4: production and release. At the wrap every cast member's Performance is
 * rolled (part-04 §4.7, private); two quarters later the film is released and reviewed apart from
 * its cast (§4.10, pillar 1), Standing moves (§4.3), the Persona updates (§4.2), relationships form
 * on set (§4.12), franchises start and grow (§9.5), and the player gets the reveal with its causes
 * (part-00 Rule 2).
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream } from '../core/rng.ts';
import { KINDS, type FilmKind } from '../actor/ambition.ts';
import { fitScore, typecastingPenalty, BREAKING_TYPE_THRESHOLD } from '../actor/casting.ts';
import { notices, resolvePerformance } from '../actor/performance.ts';
import { GENRES, legibility, resetTowardMiddle, staleness, TYPES, updatePersona } from '../actor/persona.ts';
import { resolveReception } from '../actor/reception.ts';
import { BILLING_WEIGHT, deltaAffection, deltaHeat, deltaPrestige, starPower, type Billing } from '../actor/standing.ts';
import { directorCommand, directorSkill } from '../director/director.ts';
import { franchiseChance, indispensabilityGain, strength } from '../genre/franchise.ts';
import { condition } from '../life/health.ts';
import { ensure, workedTogether } from '../rolodex/edges.ts';
import { KIND_GATEKEEPER, KIND_WORDS } from '../studio/studios.ts';
import { selfRead } from '../actor/onset.ts';
import type { WorldDraft } from './draft.ts';
import { player, pushNews, setPlayer } from './inbox.ts';
import { filmTitle, personName } from './names.ts';
import { BILLING, STAGE, yearOf, type PEOPLE, type Trade } from './world.ts';
import type { Credit } from './player.ts';
import { audienceWord, criticWord, performanceWord, roiWord } from './words.ts';

type Col = keyof typeof PEOPLE;
const BW = [BILLING_WEIGHT.lead, BILLING_WEIGHT.supporting, BILLING_WEIGHT.bit];

function vec(d: WorldDraft, i: number, prefix: 'g' | 't', n: number): number[] {
  return Array.from({ length: n }, (_, k) => d.people.get(`${prefix}${k}` as Col, i));
}

/** Shooting starts; at the last shooting quarter, everyone's Performance is rolled. */
export function shoot(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  for (const film of d.field('live')) {
    const stage = f.get('stage', film);
    if (stage === STAGE.dead || stage >= STAGE.post) continue;
    const start = f.get('start', film);
    if (q === start) f.set('stage', film, STAGE.shooting);
    if (q !== start + f.get('quarters', film) - 1) continue;
    const dir = f.get('director', film);
    const skill = dir >= 0 ? directorSkill(p.get('craft', dir), p.get('gift', dir), p.get('prestige', dir)) : 45;
    const command = dir >= 0 ? directorCommand(p.get('craft', dir), p.get('gift', dir), p.get('prestige', dir)) : 45;
    const kind = KINDS[f.get('kind', film)] as FilmKind;
    const c0 = f.get('cast0', film);
    for (let k = 0; k < f.get('castN', film); k++) {
      const row = c0 + k;
      const i = c.get('person', row);
      if (i < 0) continue;
      const r = stream(seed, Purpose.shoot, row, q);
      const age = yearOf(q) - p.get('born', i);
      const g = p.get(`g${f.get('genre', film)}` as Col, i);
      const t = p.get(`t${c.get('type', row)}` as Col, i);
      const fit = fitScore(c.get('charAge', row), age, g, t, 0.4, KIND_GATEKEEPER[kind], legibility(vec(d, i, 'g', 10), vec(d, i, 't', 6)));
      const w0 = p.get('w0', i);
      const prep = c.get('prep', row) > 0 ? c.get('prep', row) : clamp(40 + 30 * w0 + 0.1 * p.get('craft', i), 0, 100);
      const res = resolvePerformance(
        { craft: p.get('craft', i), instinct: p.get('gift', i), presence: p.get('gift', i), fit, prep, chemistry: clamp(50 + r.gauss(0, 12), 0, 100), command, skill,
          condition: condition(p.get('health', i), p.get('strain', i), p.get('trouble', i)) },
        { z: r.gauss(), uTranscend: r.float(), uAmount: r.float() },
      );
      c.set('perf', row, clamp(res.performance + c.get('mod', row), 0, 100));
      p.set('yIncome', i, p.get('yIncome', i) + c.get('fee', row));
      // Craft grows from the work itself (part-00 §0.5: no lessons button).
      p.set('craft', i, clamp(p.get('craft', i) + 0.6 + 0.4 * BW[c.get('billing', row)]! , 0, 100));
    }
    f.set('stage', film, STAGE.post);
  }
}

/** Release: reception, Standing, Persona, credits, relationships, franchises, the reveal. */
export function release(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const year = yearOf(q);
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const pid = player(d).id;
  const keep: number[] = [];
  const trades: Trade[] = [];
  for (const film of d.field('live')) {
    const stage = f.get('stage', film);
    if (stage === STAGE.dead) {
      if (pid >= 0) dropBooking(d, film, 'The film fell apart before cameras rolled.');
      continue;
    }
    if (stage !== STAGE.post || f.get('release', film) > q) { keep.push(film); continue; }
    const r = stream(seed, Purpose.release, film);
    const kind = KINDS[f.get('kind', film)] as FilmKind;
    const genre = GENRES[f.get('genre', film)] ?? 'drama';
    const budget = f.get('budget', film);
    const c0 = f.get('cast0', film);
    const n = f.get('castN', film);
    let wsum = 0;
    let craft = 0;
    let lead = -1;
    for (let k = 0; k < n; k++) {
      const i = c.get('person', c0 + k);
      if (i < 0) continue;
      const bw = BW[c.get('billing', c0 + k)] as number;
      wsum += bw;
      craft += bw * c.get('perf', c0 + k);
      if (lead < 0 && c.get('billing', c0 + k) === 0) lead = i;
    }
    craft = wsum > 0 ? craft / wsum : 45;
    const dir = f.get('director', film);
    const dirSkill = dir >= 0 ? directorSkill(p.get('craft', dir), p.get('gift', dir), p.get('prestige', dir)) : 45;
    const leadStanding = lead >= 0 ? { heat: p.get('heat', lead), prestige: p.get('prestige', lead), affection: p.get('affection', lead), notoriety: p.get('notoriety', lead) } : { heat: 10, prestige: 10, affection: 10, notoriety: 5 };
    const z: [number, number, number, number] = [r.gauss(), r.gauss(), r.gauss(), r.gauss()];
    const rec = resolveReception({
      script: f.get('script', film), directorSkill: dirSkill, craft, genre, budget, directorPrestige: dir >= 0 ? p.get('prestige', dir) : 40,
      staleness: lead >= 0 ? staleness(p.get('sameLane', lead)) : 0, starPower: starPower(leadStanding), demand: d.field('genreHeat')[f.get('genre', film)] ?? 50,
    }, z);
    f.set('quality', film, rec.quality);
    f.set('critic', film, rec.critic);
    f.set('audience', film, rec.audience);
    f.set('gross', film, rec.gross);
    f.set('roi', film, rec.roi);
    f.set('stage', film, STAGE.released);
    const profit = 0.62 * rec.gross - budget - rec.marketing;
    d.studios.set('cash', f.get('studio', film), d.studios.get('cash', f.get('studio', film)) + profit);

    // Everyone in it.
    for (let k = 0; k < n; k++) {
      const row = c0 + k;
      const i = c.get('person', row);
      if (i < 0) continue;
      const b = c.get('billing', row);
      const billing = (BILLING[b] ?? 'bit') as Billing;
      const bw = BW[b] as number;
      const nt = notices(c.get('perf', row), rec.critic, bw, r.gauss());
      c.set('notices', row, nt);
      const credits = p.get('credits', i);
      const gIdx = f.get('genre', film);
      const tIdx = c.get('type', row);
      const before = typecastingPenalty(p.get(`g${gIdx}` as Col, i), p.get(`t${tIdx}` as Col, i), 0.6);
      p.set('heat', i, clamp(p.get('heat', i) + deltaHeat(bw, credits, budget, rec.roi, rec.audience), 0, 100));
      p.set('prestige', i, clamp(p.get('prestige', i) + deltaPrestige(bw, credits, rec.critic, nt), 0, 100));
      p.set('affection', i, clamp(p.get('affection', i) + deltaAffection(bw, credits, budget, rec.audience), 0, 100));
      p.set('recognition', i, clamp(p.get('recognition', i) + 0.42 * Math.max(0, nt - 51) * (b > 0 ? 1 : 0.5), 0, 100));
      const up = updatePersona(vec(d, i, 'g', 10), vec(d, i, 't', 6), p.get('sameLane', i), gIdx, tIdx, billing, rec.audience);
      let gv = up.genre;
      let tv = up.type;
      if (before >= BREAKING_TYPE_THRESHOLD && nt >= 60 && b <= 1) {
        // Breaking type and landing it: Prestige, and the profile loosens (§4.2).
        p.set('prestige', i, clamp(p.get('prestige', i) + 4, 0, 100));
        gv = resetTowardMiddle(gv);
        tv = resetTowardMiddle(tv);
        c.set('flags', row, c.get('flags', row) | 2);
      }
      gv.forEach((v, k2) => p.set(`g${k2}` as Col, i, v));
      tv.forEach((v, k2) => p.set(`t${k2}` as Col, i, v));
      p.set('sameLane', i, Math.min(255, up.sameLane));
      p.set('credits', i, Math.min(65535, credits + 1));
      p.set('lastCredit', i, year);
      p.set('yBilling', i, Math.max(p.get('yBilling', i), 3 - b));
      p.set('yNotices', i, Math.max(p.get('yNotices', i), nt * (0.6 + 0.4 * bw)));
      if (b <= 1) { p.set('noticesSum', i, p.get('noticesSum', i) + nt); p.set('noticesN', i, p.get('noticesN', i) + 1); }
      let flags = p.get('yFlags', i) | 1;
      if (f.get('franchise', film) >= 0) flags |= 2;
      if (kind === 'prestige' || kind === 'indie') flags |= 8;
      if (b === 0) flags |= 16;
      p.set('yFlags', i, flags);
      const points = c.get('points', row);
      if (points > 0) p.set('yIncome', i, p.get('yIncome', i) + points * Math.max(0, profit));
      if (dir >= 0) workedTogether(d.edges, dir, i, 4 + 0.25 * (nt - 55) + 0.1 * (rec.critic - 55), year);
      // Making a director look good earns a favour (part-06 §6.2).
      if (dir >= 0 && dir !== i && nt >= 66 && rec.critic >= 55) {
        const owe = ensure(d.edges, dir, i, year);
        d.edges.set('owed', owe, Math.min(3, d.edges.get('owed', owe) + 1));
      }
      if (lead >= 0 && lead !== i) workedTogether(d.edges, lead, i, 3 + 0.1 * (rec.audience - 55), year);
    }
    if (dir >= 0) {
      const dc = p.get('dirCredits', dir) + 1;
      p.set('dirCredits', dir, Math.min(255, dc));
      p.set('dirCriticSum', dir, p.get('dirCriticSum', dir) + rec.critic);
      p.set('prestige', dir, clamp(p.get('prestige', dir) + 0.8 * deltaPrestige(1, dc, rec.critic, rec.critic), 0, 100));
      p.set('heat', dir, clamp(p.get('heat', dir) + 0.6 * deltaHeat(1, dc, budget, rec.roi, rec.audience), 0, 100));
      p.set('yFlags', dir, p.get('yFlags', dir) | 4 | 1);
      p.set('yIncome', dir, p.get('yIncome', dir) + 0.03 * budget);
      p.set('lastCredit', dir, year);
    }
    franchiseAfter(d, film, lead, rec.audience, rec.roi, year, r.float());
    const title = filmTitle(d.base.seed, film, f.get('installment', film));
    if (rec.gross >= 400 || rec.critic >= 82 || (rec.roi >= 3 && budget >= 5)) {
      const who = lead >= 0 ? personName(d.base.seed, lead) : 'its cast';
      trades.push({ year, text: rec.critic >= 82 ? `Critics are calling ${title} the film of the year. ${who} leads it.` : `${title} is a runaway hit for ${who}.`, people: lead >= 0 ? [lead] : [] });
    }
    if (pid >= 0) reveal(d, film, title, kind, rec, z[0]);
  }
  d.set('live', keep);
  if (trades.length) d.set('trades', [...d.field('trades'), ...trades].slice(-300));
}

function franchiseAfter(d: WorldDraft, film: number, lead: number, audience: number, roi: number, year: number, u: number): void {
  const f = d.films;
  const fr = d.franchises;
  const p = d.people;
  const k = f.get('franchise', film);
  if (k >= 0) {
    fr.set('installments', k, f.get('installment', film));
    fr.set('audience', k, audience);
    fr.set('lastYear', k, year);
    if (lead >= 0 && fr.get('lead', k) === lead) fr.set('indisp', k, clamp(fr.get('indisp', k) + indispensabilityGain(audience), 0, 100));
    else if (lead >= 0) { fr.set('lead', k, lead); fr.set('indisp', k, 12); }
    if (audience < 40 && fr.get('installments', k) >= 3) fr.set('alive', k, 0);
  } else {
    const kind = KINDS[f.get('kind', film)];
    if (lead < 0 || u >= franchiseChance(audience, roi, kind === 'tentpole' || kind === 'studio')) return;
    const id = fr.add();
    fr.set('studio', id, f.get('studio', film));
    fr.set('genre', id, f.get('genre', film));
    fr.set('installments', id, 1);
    fr.set('lead', id, lead);
    fr.set('indisp', id, 15);
    fr.set('lastYear', id, year);
    fr.set('audience', id, audience);
    fr.set('alive', id, 1);
    fr.set('first', id, film);
    f.set('franchise', film, id);
    f.set('installment', film, 1);
  }
  const kk = f.get('franchise', film);
  if (kk >= 0 && lead >= 0) {
    const s = strength(fr.get('installments', kk), fr.get('audience', kk));
    if (s > p.get('bestFranchise', lead)) p.set('bestFranchise', lead, s);
  }
}

function dropBooking(d: WorldDraft, film: number, why: string): void {
  const b = player(d).bookings.find((x) => x.film === film);
  if (!b) return;
  setPlayer(d, (p) => ({ bookings: p.bookings.filter((x) => x.film !== film) }));
  pushNews(d, { kind: 'work', text: `${b.title}: ${why}` });
}

interface Rec { readonly critic: number; readonly audience: number; readonly gross: number; readonly roi: number; readonly quality: number }

/** The reveal (§3.3): the player's film, with its causes in order (part-00 Rule 2). */
function reveal(d: WorldDraft, film: number, title: string, kind: FilmKind, rec: Rec, postLuckZ: number): void {
  const pl = player(d);
  const f = d.films;
  const c = d.cast;
  const c0 = f.get('cast0', film);
  const isDirector = f.get('director', film) === pl.id;
  let row = -1;
  for (let k = 0; k < f.get('castN', film); k++) if (c.get('person', c0 + k) === pl.id) row = c0 + k;
  // A role you passed on: say what became of it.
  const passed = pl.passed.find((x) => x.film === film);
  if (passed && row < 0 && !isDirector) {
    const who = passed.tookIt >= 0 ? personName(d.base.seed, passed.tookIt) : 'Someone else';
    if (rec.critic >= 70 || rec.roi >= 2) pushNews(d, { kind: 'trades', text: `${title}, the part you passed on: ${who} took it. ${rec.critic >= 70 ? 'The critics loved it.' : 'It made a fortune.'}` });
    return;
  }
  if (row < 0 && !isDirector) return;
  const perf = row >= 0 ? c.get('perf', row) : 0;
  const nt = row >= 0 ? c.get('notices', row) : 0;
  const dir = f.get('director', film);
  // Knowing the director means films together before this one (§4.7's sharpening read).
  const knows = dir >= 0 && dir !== pl.id && pl.credits.some((x) => x.film !== film && d.films.get('director', x.film) === dir);
  const read = selfRead(perf, d.people.get('craft', pl.id), knows, stream(d.base.seed, Purpose.player, film, 7).gauss());
  const edit = postLuckZ > 0.6 ? 'The edit was kind to it.' : postLuckZ < -0.6 ? 'The edit buried it.' : 'The edit did its job.';
  const lines: [string, string][] = isDirector && row < 0
    ? [['Your film', criticWord(rec.critic)], ['The edit', edit], ['Audience', audienceWord(rec.audience)], ['Box office', `${roiWord(rec.roi)}, $${rec.gross.toFixed(0)}M`]]
    : [['Your work', `${performanceWord(nt)} notices. On the day it felt ${read.word}. ${read.sure}`], ['The edit', edit], ['Reviews', criticWord(rec.critic)], ['Box office', `${roiWord(rec.roi)}, $${rec.gross.toFixed(0)}M`]];
  const credit: Credit = {
    film, title, year: yearOf(d.field('q')), genre: GENRES[f.get('genre', film)] ?? 'drama', kind: KIND_WORDS[kind], billing: row >= 0 ? BILLING[c.get('billing', row)] ?? 'bit' : 'director',
    type: row >= 0 ? TYPES[c.get('type', row)] ?? 'everyman' : 'director', directing: isDirector, performance: perf, notices: nt,
    critic: rec.critic, audience: rec.audience, gross: rec.gross, roi: rec.roi, fee: row >= 0 ? c.get('fee', row) : 0, causes: lines, honours: [],
    franchise: f.get('franchise', film), installment: f.get('installment', film),
    directorPrestige: dir >= 0 ? d.people.get('prestige', dir) : 0,
  };
  setPlayer(d, (p) => ({ credits: [...p.credits, credit], bookings: p.bookings.filter((b) => b.film !== film) }));
  pushNews(d, { kind: 'reveal', text: `${title} is out.`, lines });
}
