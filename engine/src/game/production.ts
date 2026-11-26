/**
 * world-sim-plan §5.3–§5.4: production and release. At the wrap every cast member's Performance is
 * rolled (part-04 §4.7, private); two quarters later the film is released and reviewed apart from
 * its cast (§4.10, pillar 1), Standing moves (§4.3), the Persona updates (§4.2), relationships form
 * on set (§4.12), franchises start and grow (§9.5). The release is one fact in the log with every
 * number a reveal, a filmography row or an obituary needs, citing its causes (§12.2).
 */
import { clamp } from '../core/util.ts';
import { Purpose, stream } from '../core/rng.ts';
import { KINDS, type FilmKind } from '../actor/ambition.ts';
import { fitScore, typecastingPenalty, BREAKING_TYPE_THRESHOLD } from '../actor/casting.ts';
import { notices, resolvePerformance } from '../actor/performance.ts';
import { GENRES, legibility, resetTowardMiddle, staleness, updatePersona } from '../actor/persona.ts';
import { calculateMarketingShare, calculateRightsShare, productionValue, resolveReception } from '../actor/reception.ts';
import { BILLING_WEIGHT, DOC_NORMS, deltaAffection, deltaHeat, deltaHeatNotices, deltaPrestige, drawWithMoreNames, starPower, type Billing } from '../actor/standing.ts';
import { calculateDirectorCraftGain, directorCommand, directorSkill } from '../director/director.ts';
import { calculateOverage, SHOOT_STYLES, type ShootStyleKey } from '../director/shoot_style.ts';
import { franchiseChance, indispensabilityGain, strength } from '../genre/franchise.ts';
import { condition } from '../life/mortality.ts';
import { ensure, workedTogether } from '../contacts/edges.ts';
import { KIND_GATEKEEPER, KIND_SLOTS } from '../studio/studios.ts';
import { calculateStudioFavorability, studioTendencies } from '../studio/tendencies.ts';
import type { WorldDraft } from './draft.ts';
import { changeBudget, isPlayer, player, setPlayer } from './inbox.ts';
import { onUnbooked } from './beats.ts';
import { releaseLift } from '../life/team.ts';
import { calculateBackendBonus } from '../leverage/deals.ts';
import { BILLING, bookingMask, CAST_FLAGS, FILM_FLAGS, paidYourself, quarterOf, STAGE, yearOf, type PEOPLE } from './world.ts';

type Col = keyof typeof PEOPLE;
const BW = [BILLING_WEIGHT.lead, BILLING_WEIGHT.supporting, BILLING_WEIGHT.bit];
const r1 = (x: number): number => Math.round(x * 10) / 10;
const r2 = (x: number): number => Math.round(x * 100) / 100;
/** Money in $M to three decimals: $1K resolution, so a $8K fee logs as 0.008, not 0.01. */
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/**
 * What each billing counts for on this film. Screen time is limited: when a billing holds more people
 * than a film of its kind usually has, they share it (open-calendar §14.3).
 */
export function billingShares(kind: FilmKind, billings: readonly number[]): number[] {
  const held = [0, 0, 0];
  for (const b of billings) held[b]!++;
  return BW.map((w, b) => w * Math.min(1, KIND_SLOTS[kind][b]! / Math.max(1, held[b]!)));
}

/**
 * What sells a film (§7.4, open-calendar §14.11): its biggest lead name. Each part added past the usual cast that
 * someone signed brings one more name, taken from the other leads and the added parts, strongest first.
 */
export function filmDraw(w: { readonly people: DrawReader; readonly films: { get(c: 'cast0' | 'castN' | 'kind', i: number): number }; readonly cast: { get(c: 'person' | 'billing', i: number): number } }, film: number): number {
  const power = (i: number): number => starPower({ heat: w.people.get('heat', i), prestige: w.people.get('prestige', i), affection: w.people.get('affection', i), notoriety: w.people.get('notoriety', i) });
  const usual = KIND_SLOTS[KINDS[w.films.get('kind', film)] as FilmKind].reduce((s, x) => s + x, 0);
  const from = w.films.get('cast0', film);
  const names: { star: number; weight: number }[] = [];
  let top: { star: number; weight: number } | undefined;
  let added = 0;
  for (let k = 0; k < w.films.get('castN', film); k++) {
    const i = w.cast.get('person', from + k);
    const billing = w.cast.get('billing', from + k);
    if (i < 0 || (billing !== 0 && k < usual)) continue;
    if (k >= usual) added++;
    const name = { star: power(i), weight: BW[billing] ?? 0 };
    names.push(name);
    if (billing === 0 && (!top || name.star > top.star)) top = name;
  }
  const draw = top ? top.star : starPower({ heat: 10, prestige: 10, affection: 10, notoriety: 5 });
  if (!added) return draw;
  const others = names.filter((x) => x !== top).sort((a, b) => b.star * b.weight - a.star * a.weight);
  return drawWithMoreNames(draw, others.slice(0, added));
}

/**
 * open-calendar §14.11: what added parts can do for a film's acting. The cast average cannot rise above its best
 * performer, so this is the way a big cast wins. Each added performance above this world's typical one takes a share
 * of the acting still missing: how far it beats typical, times its billing weight, times the director's command of
 * the set. The best counts most and each next one half as much. A weak one adds nothing here (it already drags the
 * average). With no typical performance measured yet there is no lift.
 */
export function ensembleCraft(w: { readonly films: { get(c: 'cast0' | 'castN' | 'kind', i: number): number }; readonly cast: { get(c: 'person' | 'billing' | 'perf', i: number): number } }, film: number, craft: number, typical: number | undefined, command: number): number {
  if (typical === undefined || typical >= 100) return craft;
  const usual = KIND_SLOTS[KINDS[w.films.get('kind', film)] as FilmKind].reduce((s, x) => s + x, 0);
  const from = w.films.get('cast0', film);
  const added: { star: number; weight: number }[] = [];
  for (let k = usual; k < w.films.get('castN', film); k++) {
    if (w.cast.get('person', from + k) < 0) continue;
    const beats = clamp((w.cast.get('perf', from + k) - typical) / (100 - typical), 0, 1);
    added.push({ star: 100 * beats, weight: BW[w.cast.get('billing', from + k)]! * clamp(command / 100, 0, 1) });
  }
  return added.length ? drawWithMoreNames(craft, added) : craft;
}

type DrawReader = { get(c: 'heat' | 'prestige' | 'affection' | 'notoriety', i: number): number };

/** The billings of the parts someone holds on a film. */
export function filledBillings(w: { readonly films: { get(c: 'cast0' | 'castN', i: number): number }; readonly cast: { get(c: 'person' | 'billing', i: number): number } }, film: number): number[] {
  const out: number[] = [];
  for (let row = w.films.get('cast0', film), end = row + w.films.get('castN', film); row < end; row++) if (w.cast.get('person', row) >= 0) out.push(w.cast.get('billing', row));
  return out;
}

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
    if (stage === STAGE.dead || stage >= STAGE.post || stage === STAGE.development) continue;
    const start = f.get('start', film);
    if (q === start) f.set('stage', film, STAGE.shooting);
    if (q !== start + f.get('quarters', film) - 1) continue;
    const dir = f.get('director', film);
    const skill = dir >= 0 ? directorSkill(p.get('craft', dir), p.get('gift', dir), p.get('prestige', dir)) : 45;
    const command = dir >= 0 ? directorCommand(p.get('craft', dir), p.get('gift', dir), p.get('prestige', dir)) : 45;
    const kind = KINDS[f.get('kind', film)] as FilmKind;
    const c0 = f.get('cast0', film);
    const STYLES_LIST: ShootStyleKey[] = ['heavy_coverage', 'long_takes', 'many_takes', 'improvisation', 'lean_and_fast'];
    const styleCode = f.get('shootStyle', film);
    const shootDef = styleCode > 0 ? SHOOT_STYLES[STYLES_LIST[styleCode - 1]!] : undefined;
    const perfBonus = shootDef?.perfMod ?? 0;
    for (let k = 0; k < f.get('castN', film); k++) {
      const row = c0 + k;
      const i = c.get('person', row);
      if (i < 0) continue;
      const r = stream(seed, Purpose.shoot, row, q);
      const age = yearOf(q) - p.get('born', i);
      const g = p.get(`g${f.get('genre', film)}` as Col, i);
      const t = p.get(`t${c.get('type', row)}` as Col, i);
      const fit = fitScore(c.get('charAge', row), age, g, t, 0.4, KIND_GATEKEEPER[kind], legibility(vec(d, i, 'g', 10), vec(d, i, 't', 6)));
      const prep = c.get('prep', row) > 0 ? c.get('prep', row) : clamp(40 + 30 * p.get('w0', i) + 0.1 * p.get('craft', i), 0, 100);
      const res = resolvePerformance(
        { craft: p.get('craft', i), instinct: p.get('gift', i), presence: p.get('gift', i), fit, prep, chemistry: clamp(50 + r.gauss(0, 12), 0, 100), command, skill, condition: condition(p.get('drive', i)) },
        { z: r.gauss(), uTranscend: r.float(), uAmount: r.float() },
      );
      c.set('perf', row, clamp(res.performance + c.get('mod', row) + perfBonus, 0, 100));
      if (res.transcendent) {
        c.set('flags', row, c.get('flags', row) | CAST_FLAGS.transcendent);
        // Pathway 1: Take 14 Transcendent breakthrough for actor
        const deltaGift = clamp(1.0 * ((100 - p.get('gift', i)) / 100), 0.1, 1.0);
        p.set('gift', i, clamp(p.get('gift', i) + deltaGift, 0, 100));
      }
      p.set('yIncome', i, p.get('yIncome', i) + c.get('fee', row));
      // Craft grows from the work itself (part-00 §0.5: no lessons button).
      p.set('craft', i, clamp(p.get('craft', i) + 0.6 + 0.4 * (BW[c.get('billing', row)] as number), 0, 100));
    }
    if (shootDef && dir >= 0) {
      const rStyle = stream(seed, Purpose.shootStyle, film, q);
      const overagePct = calculateOverage(p.get('drive', dir), f.get('chaos', film), p.get('craft', dir), rStyle.gauss(0, 0.05));
      if (overagePct > 0) {
        // An overrun is on what reaches the screen. The added parts' fees are already agreed.
        changeBudget(d, film, (f.get('budget', film) - f.get('extraPay', film)) * (1 + overagePct * 0.4) + f.get('extraPay', film));
      }
    }
    f.set('stage', film, STAGE.post);
  }
}

/** Release: reception, Standing, Persona, credits, relationships, franchises; one fact in the log. */
export function release(d: WorldDraft, seed: number): void {
  const q = d.field('q');
  const year = yearOf(q);
  const f = d.films;
  const c = d.cast;
  const p = d.people;
  const pid = player(d).id;
  const keep: number[] = [];
  for (const film of d.field('live')) {
    const stage = f.get('stage', film);
    if (stage === STAGE.dead) {
      // Every film that dies is settled here, once. It died before cameras rolled, so your stake comes back (§7.10).
      const refund = paidYourself(f.get('honours', film)) ? f.get('budget', film) : 0;
      if (refund > 0) p.set('cash', pid, p.get('cash', pid) + refund);
      const booked = player(d).bookings.some((b) => b.film === film);
      if (booked || refund > 0 || f.get('director', film) === pid) d.emit('collapsed', [pid], { film, ...(refund > 0 ? { refund: r3(refund) } : {}) });
      if (booked) onUnbooked(d, (b) => b.film === film);
      // Nobody stays booked on a film that no longer exists.
      const mask = bookingMask(q, f.get('start', film), f.get('quarters', film));
      for (let k = 0; k < f.get('castN', film); k++) {
        const i = c.get('person', f.get('cast0', film) + k);
        if (i >= 0 && i !== pid) p.set('booked', i, p.get('booked', i) & ~mask);
      }
      continue;
    }
    if (stage !== STAGE.post || f.get('release', film) > q) { keep.push(film); continue; }
    const r = stream(seed, Purpose.release, film);
    const kind = KINDS[f.get('kind', film)] as FilmKind;
    const genre = GENRES[f.get('genre', film)] ?? 'drama';
    // `spent` is the money. `budget` is what of it reaches the screen: the film's scale.
    const spent = f.get('budget', film);
    const extraPay = f.get('extraPay', film);
    const budget = spent - extraPay;
    const c0 = f.get('cast0', film);
    const n = f.get('castN', film);
    const share = billingShares(kind, filledBillings(d, film));
    let wsum = 0;
    let craft = 0;
    let lead = -1;
    for (let k = 0; k < n; k++) {
      const i = c.get('person', c0 + k);
      if (i < 0) continue;
      const bw = share[c.get('billing', c0 + k)] as number;
      wsum += bw;
      craft += bw * c.get('perf', c0 + k);
      if (lead < 0 && c.get('billing', c0 + k) === 0) lead = i;
    }
    const dir = f.get('director', film);
    craft = ensembleCraft(d, film, wsum > 0 ? craft / wsum : 45, d.field('norms')?.perf,
      dir >= 0 ? directorCommand(p.get('craft', dir), p.get('gift', dir), p.get('prestige', dir)) : 45);
    const dirSkill = dir >= 0 ? directorSkill(p.get('craft', dir), p.get('gift', dir), p.get('prestige', dir)) : 45;
    const draw = filmDraw(d, film);
    const z: [number, number, number, number] = [r.gauss(), r.gauss(), r.gauss(), r.gauss()];
    const demand = d.field('genreHeat')[f.get('genre', film)] ?? 50;
    const studio = f.get('studio', film);
    const studioKind = studio >= 0 ? d.studios.get('kind', studio) : 0;
    const tend = studio >= 0 ? studioTendencies(seed, studio, studioKind) : null;
    const marketingPush = tend?.marketingPush ?? 1.0;
    const distributionLeverage = tend?.distributionLeverage ?? 0.62;

    const rSplit = stream(seed, Purpose.split, film);
    rSplit.gauss();
    rSplit.gauss();
    const rightsNoise = rSplit.gauss(0, 0.025);
    const mktNoise = rSplit.gauss(0, 0.025);

    // Derive organic theatrical run dynamics (opening vs legs)
    const postLuck = 52 + 14 * z[0];
    const qualityEst = clamp(0.31 * f.get('script', film) + 0.22 * dirSkill + 0.29 * craft + 0.08 * productionValue(budget) + 0.1 * postLuck, 0, 100);
    const audienceEst = clamp(0.62 * qualityEst + 0.17 * demand + 0.11 * draw + 0.06 * (100 - qualityEst) + 4.5 * z[2], 0, 100);
    const zeitgeistEst = audienceEst + 0.5 * (demand - 50) + 12 * z[3];
    const legsEst = clamp(1.7 + 0.048 * (audienceEst - 50) + 0.032 * Math.pow(Math.max(0, zeitgeistEst - 70), 1.5), 1.15, 8);

    // Calculate studio favorability toward this specific project (§15.5, §16.3):
    // Studios allocate more marketing to films they love and pull back on films they don't believe in.
    const isDisowned = (f.get('honours', film) & FILM_FLAGS.disowned) !== 0;
    const dirTrust = dir >= 0 && isPlayer(d, dir)
      ? (player(d).goodwill[studio] ?? 0)
      : (dir >= 0 ? Math.round((p.get('prestige', dir) - 40) * 0.5) : 0);
    const genreIdx = f.get('genre', film);
    const genreTaste = tend?.genreTaste[genreIdx] ?? 1.0;
    const sPower = draw;
    const favorability = calculateStudioFavorability({
      genreTaste,
      previewQuality: qualityEst,
      starPower: sPower,
      starReliance: tend?.starReliance ?? 1.0,
      directorTrust: dirTrust,
      isDisowned,
    });

    const mktShare = calculateMarketingShare(budget, marketingPush, mktNoise, favorability);
    const rightsShare = calculateRightsShare(budget, distributionLeverage, legsEst, rightsNoise);
    const rec = resolveReception({
      script: f.get('script', film), directorSkill: dirSkill, craft, genre, budget, directorPrestige: dir >= 0 ? p.get('prestige', dir) : 40,
      staleness: lead >= 0 ? staleness(p.get('sameLane', lead)) : 0, starPower: sPower, demand, extraPay,
    }, z, rightsShare, mktShare);
    f.set('quality', film, rec.quality);
    f.set('critic', film, rec.critic);
    f.set('audience', film, rec.audience);
    f.set('gross', film, rec.gross);
    f.set('roi', film, rec.roi);
    f.set('stage', film, STAGE.released);
    // A film you paid for is yours both ways (§7.10): the distributor takes its marketing back out of
    // the rentals first, the rest is yours, and the most you can lose is what you put in.
    const yours = paidYourself(f.get('honours', film));
    const proceeds = Math.max(0, rec.rightsShare * rec.gross - rec.marketing);
    if (yours) {
      const me = player(d).id;
      // shortcut: money back is untaxed and a loss is not deductible; do taxes per film if that matters.
      p.set('cash', me, p.get('cash', me) + Math.min(proceeds, spent));
      p.set('yIncome', me, p.get('yIncome', me) + Math.max(0, proceeds - spent));
    }

    // Prestige and Affection are measured from what this world's films score (§4.3).
    const norms = d.field('norms') ?? DOC_NORMS;
    // A director's or writer's notices are the film's own reviews.
    const filmNorms = { ...norms, notices: norms.critic };
    const castOut: number[][] = [];
    const favours: number[] = [];
    // Back-end shares paid out of this film; the studio's money and the profit line are net of them.
    let backendPaid = 0;
    // One film is one credit however many parts you play in it (§7.10): your career moves once, on the biggest part.
    const biggest = new Map<number, number>();
    for (let row = c0; row < c0 + n; row++) {
      const i = c.get('person', row);
      const held = biggest.get(i);
      if (i >= 0 && (held === undefined || c.get('billing', row) < c.get('billing', held))) biggest.set(i, row);
    }
    for (let k = 0; k < n; k++) {
      const row = c0 + k;
      const i = c.get('person', row);
      if (i < 0) continue;
      const b = c.get('billing', row);
      const billing = (BILLING[b] ?? 'bit') as Billing;
      const bw = share[b] as number;
      const nt = notices(c.get('perf', row), rec.critic, bw, r.gauss());
      c.set('notices', row, nt);
      const heat0 = p.get('heat', i);
      const tIdx = c.get('type', row);
      const counts = biggest.get(i) === row;
      if (counts) {
        // §4.3's discovery bonus: a new face is news until you've been seen in real parts, so it
        // counts supporting and lead parts (noticesN), not every bit part.
        const credits = p.get('noticesN', i);
        const gIdx = f.get('genre', film);
        const before = typecastingPenalty(p.get(`g${gIdx}` as Col, i), p.get(`t${tIdx}` as Col, i), 0.6);
        // A publicist lifts the release around you (life/team.ts); it is the player's team only.
        const heatGain = deltaHeat(bw, credits, budget, rec.roi, rec.audience) + deltaHeatNotices(bw, credits, budget, nt);
        const lift = i === player(d).id ? releaseLift(player(d).team, heatGain) : 0;
        p.set('heat', i, clamp(heat0 + heatGain + lift, 0, 100));
        p.set('prestige', i, clamp(p.get('prestige', i) + deltaPrestige(bw, credits, rec.critic, nt, norms), 0, 100));
        p.set('affection', i, clamp(p.get('affection', i) + deltaAffection(bw, credits, budget, rec.audience, norms), 0, 100));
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
        p.set('credits', i, Math.min(65535, p.get('credits', i) + 1));
        p.set('lastCredit', i, year);
        p.set('yBilling', i, Math.max(p.get('yBilling', i), 3 - b));
        p.set('yNotices', i, Math.max(p.get('yNotices', i), nt * (0.6 + 0.4 * bw)));
        if (b <= 1) { p.set('noticesSum', i, p.get('noticesSum', i) + nt); p.set('noticesN', i, p.get('noticesN', i) + 1); }
        let flags = p.get('yFlags', i) | 1;
        if (f.get('franchise', film) >= 0) flags |= 2;
        if (kind === 'prestige' || kind === 'indie') flags |= 8;
        if (b === 0) flags |= 16;
        p.set('yFlags', i, flags);
      }
      // On your own film the profit is already yours: there is no back end to pay on top (§7.10).
      const points = yours ? 0 : c.get('points', row);
      const isGross = (c.get('flags', row) & CAST_FLAGS.grossPoints) !== 0;
      const pointsKind = isGross ? 'first_dollar_gross' : 'net_points';
      const backend = points > 0 ? calculateBackendBonus(rec.gross, spent, points, pointsKind) : 0;
      if (backend > 0) p.set('yIncome', i, p.get('yIncome', i) + backend);
      backendPaid += backend;
      if (counts) {
        if (dir >= 0 && dir !== i) workedTogether(d.edges, dir, i, 4 + 0.25 * (nt - 55) + 0.1 * (rec.critic - 55), year);
        if (lead >= 0 && lead !== i) workedTogether(d.edges, lead, i, 3 + 0.1 * (rec.audience - 55), year);
        // Making a director look good earns a favour (part-06 §6.2).
        if (dir >= 0 && dir !== i && nt >= 66 && rec.critic >= 55) {
          const owe = ensure(d.edges, dir, i, year);
          d.edges.set('owed', owe, Math.min(3, d.edges.get('owed', owe) + 1));
          favours.push(i);
        }
        // Pathway 2: Creative Crucible with Master Director (prestige >= 78 and craft >= 78)
        if (dir >= 0 && dir !== i && p.get('prestige', dir) >= 78 && p.get('craft', dir) >= 78) {
          const edgeRow = ensure(d.edges, dir, i, year);
          const hasNoClash = d.edges.get('clash', edgeRow) === 0;
          const affinityVal = d.edges.get('aff', edgeRow);
          if (hasNoClash && affinityVal >= 20 && nt >= 65 && rec.critic >= 65) {
            const crucibleGift = clamp((0.8 + 0.01 * (p.get('craft', dir) - 70)) * ((100 - p.get('gift', i)) / 100), 0.2, 1.2);
            p.set('gift', i, clamp(p.get('gift', i) + crucibleGift, 0, 100));
          }
        }
        // Pathway 3: High-Risk Immersion (Method & Extreme Transformation)
        const prepVal = c.get('prep', row);
        if ((prepVal === 85 || prepVal === 75) && c.get('perf', row) >= 70 && rec.critic >= 65) {
          const immersionGift = clamp(1.0 * ((100 - p.get('gift', i)) / 100), 0.2, 1.2);
          p.set('gift', i, clamp(p.get('gift', i) + immersionGift, 0, 100));
        }
      }
      // Index 5 is the guaranteed fee; index 8 is the back-end share (net points), logged apart from pay.
      castOut.push([i, b, tIdx, r1(nt), r1(c.get('perf', row)), r3(c.get('fee', row)), c.get('flags', row), r1(p.get('heat', i) - heat0), r3(backend)]);
    }
    if (dir >= 0) {
      const isDisowned = (f.get('honours', film) & FILM_FLAGS.disowned) !== 0;
      const holdsFinalCut = (f.get('honours', film) & FILM_FLAGS.finalCut) !== 0;
      const commercialCut = (f.get('honours', film) & FILM_FLAGS.commercialCut) !== 0;

      // Director Craft Leveling based on scale, control, and quality
      const craftGain = calculateDirectorCraftGain(budget, holdsFinalCut, isDisowned, commercialCut, rec.critic, p.get('craft', dir));
      p.set('craft', dir, clamp(p.get('craft', dir) + craftGain, 0, 100));

      // Director Gift Breakthrough on Masterpiece
      if (!isDisowned && holdsFinalCut && rec.critic >= 85) {
        const dirGiftGain = clamp(1.5 * ((100 - p.get('gift', dir)) / 100), 0.2, 1.5);
        p.set('gift', dir, clamp(p.get('gift', dir) + dirGiftGain, 0, 100));
      }

      const dc = p.get('dirCredits', dir) + 1;
      p.set('dirCredits', dir, Math.min(255, dc));
      if (!isDisowned) {
        p.set('dirCriticSum', dir, p.get('dirCriticSum', dir) + rec.critic);
        p.set('prestige', dir, clamp(p.get('prestige', dir) + 0.8 * deltaPrestige(1, dc, rec.critic, rec.critic, filmNorms), 0, 100));
      }
      p.set('heat', dir, clamp(p.get('heat', dir) + 0.6 * deltaHeat(1, dc, budget, rec.roi, rec.audience), 0, 100));
      p.set('yFlags', dir, p.get('yFlags', dir) | 4 | 1);
      const dirFee = f.get('dirFee', film);
      const dirBase = dirFee > 0 ? dirFee : 0.03 * budget;
      const dirPoints = f.get('dirPoints', film);
      const isDirGross = (f.get('honours', film) & FILM_FLAGS.grossPoints) !== 0;
      const dirPointsKind = isDirGross ? 'first_dollar_gross' : 'net_points';
      const dirBackend = (!yours && !isDisowned && dirPoints > 0)
        ? calculateBackendBonus(rec.gross, spent, dirPoints, dirPointsKind)
        : 0;
      if (!yours) p.set('yIncome', dir, p.get('yIncome', dir) + dirBase + dirBackend);
      backendPaid += dirBackend;
      p.set('lastCredit', dir, year);

      // Studio expectation and director jail evaluation (§14.8)
      const studio = f.get('studio', film);
      const kindStr = KINDS[f.get('kind', film)];
      let expectation: 'awards' | 'blockbuster' | 'profitable' = 'profitable';
      if (kindStr === 'prestige') expectation = 'awards';
      else if (budget >= 55) expectation = 'blockbuster';

      let met = false;
      let deltaTrust = 0;
      if (expectation === 'awards') {
        met = rec.critic >= 66;
        deltaTrust = met ? 8 : -8;
      } else if (expectation === 'blockbuster') {
        met = rec.roi >= 1.40 && rec.gross >= spent * 1.6;
        deltaTrust = met ? 10 : -14;
      } else {
        met = rec.roi >= 1.05;
        deltaTrust = met ? 5 : -7;
      }
      // Prestige Shield: Acclaimed films dampen trust loss even if commercially disappointing
      if (deltaTrust < 0 && rec.critic >= 75) {
        deltaTrust = Math.round(deltaTrust * 0.6);
      }
      const inJail = !met && rec.critic < 75 && ((budget >= 60 && rec.roi < 0.50) || (rec.roi < 0.40 && rec.critic < 45));

      // Only a studio that paid for the film has expectations of it.
      if (isPlayer(d, dir) && !yours) {
        setPlayer(d, (pl) => ({
          goodwill: { ...pl.goodwill, [studio]: clamp((pl.goodwill[studio] ?? 0) + deltaTrust, -50, 50) },
        }));
        d.emit('studio_expectation', [dir], { film, expectation, met, deltaTrust, inJail });
      }
    }
    const profit = (yours ? proceeds : rec.rightsShare * rec.gross - rec.marketing) - spent - backendPaid;
    if (!yours) d.studios.set('cash', f.get('studio', film), d.studios.get('cash', f.get('studio', film)) + profit);
    // The writer's name is on it too (§7.4). A writer who also directed is already counted above.
    const writer = f.get('writer', film);
    if (writer >= 0 && writer !== dir && !biggest.has(writer)) {
      p.set('prestige', writer, clamp(p.get('prestige', writer) + 0.5 * deltaPrestige(1, p.get('credits', writer), rec.critic, rec.critic, filmNorms), 0, 100));
      p.set('credits', writer, Math.min(65535, p.get('credits', writer) + 1));
      p.set('lastCredit', writer, year);
      if (dir >= 0) workedTogether(d.edges, dir, writer, 3 + 0.1 * (rec.critic - 55), year);
    }
    const prevRelease = f.get('franchise', film) >= 0 ? d.franchises.get('ev', f.get('franchise', film)) : -1;
    const mine = player(d).bookings.find((b) => b.film === film);
    const causes = [...(mine?.events ?? []), ...(prevRelease >= 0 ? [prevRelease] : [])];
    const ev = d.emit('released', [...new Set([...(dir >= 0 ? [dir] : []), ...(writer >= 0 ? [writer] : []), ...castOut.map((x) => x[0] as number)])], {
      writer, film, studio: f.get('studio', film), kind: f.get('kind', film), genre: f.get('genre', film), budget: r3(spent), director: dir,
      franchise: f.get('franchise', film), installment: f.get('installment', film),
      quality: r1(rec.quality), critic: r1(rec.critic), audience: r1(rec.audience), gross: r3(rec.gross), roi: r2(rec.roi),
      edit: r2(z[0]), demand: r1(demand), cast: castOut, marketing: r3(rec.marketing), profit: r3(profit), ...(yours ? { selfFinanced: true } : {}),
    }, causes);
    f.set('ev', film, ev);
    // Festival circuit premiere (§10.3)
    const qRel = f.get('release', film);
    const qInYear = quarterOf(qRel);
    const isFestivalCandidate = (KINDS[f.get('kind', film)] === 'prestige' || budget <= 30) && (qInYear === 0 || qInYear === 1 || qInYear === 2);
    if (isFestivalCandidate && (mine || (dir >= 0 && isPlayer(d, dir)))) {
      const festName = qInYear === 0 ? 'sundance' : qInYear === 1 ? 'cannes' : 'venice';
      const rFest = stream(d.field('seed'), Purpose.awards, film, qRel);
      const festBuzz = Math.round((rec.critic >= 64 ? (rec.critic - 60) * 0.4 + rFest.uniform(1, 3.5) : 0) * 10) / 10;
      const acquired = budget <= 15 ? rec.critic >= 58 && rFest.chance(0.65) : false;
      if (festBuzz > 0 || acquired) {
        if (dir >= 0) p.set('prestige', dir, clamp(p.get('prestige', dir) + 2, 0, 100));
        d.emit('festival_premiere', [...(dir >= 0 ? [dir] : []), ...castOut.map((x) => x[0] as number)], {
          film, festival: festName, acquired, buzz: festBuzz,
        }, [ev]);
      }
    }
    for (const i of favours) if (d.near(i)) d.emit('favour_owed', [dir, i], { film, from: dir, to: i }, [ev]);
    franchiseAfter(d, film, lead, rec.audience, rec.roi, year, r.float(), ev);
    if (mine) setPlayer(d, (x) => ({ bookings: x.bookings.filter((b) => b.film !== film) }));
  }
  d.set('live', keep);
}

function franchiseAfter(d: WorldDraft, film: number, lead: number, audience: number, roi: number, year: number, u: number, ev: number): void {
  const f = d.films;
  const fr = d.franchises;
  const p = d.people;
  const k = f.get('franchise', film);
  if (k >= 0) {
    // Films can come out of order: the count never goes backwards.
    fr.set('installments', k, Math.max(fr.get('installments', k), f.get('installment', film)));
    fr.set('audience', k, audience);
    fr.set('lastYear', k, year);
    // Recent earning power: this installment counts for 30%, the past for 70% (part-09 §9, v34).
    fr.set('trailing', k, 0.7 * fr.get('trailing', k) + 0.3 * f.get('gross', film));
    fr.set('ev', k, ev);
    // A spin-off follows a supporting character: the series keeps its own lead and cast (§9.5).
    if (!(f.get('honours', film) & FILM_FLAGS.spinoff)) {
      fr.set('last', k, film + 1);
      if (lead >= 0 && fr.get('lead', k) === lead) fr.set('indisp', k, clamp(fr.get('indisp', k) + indispensabilityGain(audience), 0, 100));
      else if (lead >= 0) { fr.set('lead', k, lead); fr.set('indisp', k, 12); }
    }
    if (audience < 40 && fr.get('installments', k) >= 3) fr.set('alive', k, 0);
    d.emit('franchise_installment', lead >= 0 ? [lead] : [], {
      franchise: k, film, installment: f.get('installment', film), gross: r3(f.get('gross', film)),
    }, [ev]);
  } else {
    if (lead < 0 || u >= franchiseChance(audience, roi)) return;
    const id = fr.add();
    fr.set('studio', id, f.get('studio', film));
    fr.set('genre', id, f.get('genre', film));
    fr.set('installments', id, 1);
    fr.set('lead', id, lead);
    fr.set('indisp', id, 15);
    fr.set('lastYear', id, year);
    fr.set('audience', id, audience);
    fr.set('alive', id, 1);
    // The IP belongs to whoever financed the first installment: the player if self-financed, else the studio.
    fr.set('playerOwned', id, (f.get('honours', film) & FILM_FLAGS.selfFinanced) !== 0 ? 1 : 0);
    fr.set('trailing', id, f.get('gross', film));
    fr.set('first', id, film);
    fr.set('last', id, film + 1);
    fr.set('ev', id, ev);
    f.set('franchise', film, id);
    f.set('installment', film, 1);
    d.emit('franchise_started', [lead], { franchise: id, film }, [ev]);
  }
  const kk = f.get('franchise', film);
  if (kk >= 0 && lead >= 0) {
    const s = strength(fr.get('installments', kk), fr.get('audience', kk));
    if (s > p.get('bestFranchise', lead)) p.set('bestFranchise', lead, s);
  }
}
