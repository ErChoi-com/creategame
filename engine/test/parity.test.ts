import { describe, expect, it } from 'vitest';
import * as st from '../src/actor/standing.ts';
import { legibility, receptionFactor, staleness, updatePersona } from '../src/actor/persona.ts';
import { ageMismatchPenalty, offerProbability } from '../src/actor/casting.ts';
import { resolvePerformance } from '../src/actor/performance.ts';
import { resolveReception } from '../src/actor/reception.ts';
import { moneyYear, netIncome } from '../src/life/money.ts';
import { buzzScore, narrativeBonus } from '../src/awards/awards.ts';
import { close, vectors } from './helpers.ts';

type Rec = Record<string, number>;

describe('actor/standing parity (actor/standing.py)', () => {
  const cases = vectors<Rec & { meters: Rec }>('standing');
  it.each(cases.map((c, i) => [i, c] as const))('case %i', (_i, c) => {
    const s = c.meters as unknown as st.Standing;
    close(st.discovery(c.credits as number), c.discovery as number);
    close(st.reach(c.budget as number), c.reach as number);
    close(st.deltaHeat(c.bw as number, c.credits as number, c.budget as number, c.roi as number, c.audience as number), c.delta_heat as number);
    close(st.deltaPrestige(c.bw as number, c.credits as number, c.critic as number, c.spotlight as number), c.delta_prestige as number);
    close(st.deltaAffection(c.bw as number, c.credits as number, c.budget as number, c.audience as number), c.delta_affection as number);
    close(st.starPower(s), c.star_power as number);
    close(st.standingScore(s), c.standing_score as number);
    close(st.bankability(s, c.roi_norm as number), c.bankability as number);
    close(st.quote(s, c.roi_norm as number), c.quote as number);
  });
});

describe('actor/persona parity (actor/persona.py, at Python vector lengths)', () => {
  interface P { genre: Rec; archetype: Rec; same_lane: number; legibility: number; staleness: number; reception_factor: number;
    update: { genre: string; archetype: string; billing: 'lead' | 'supporting' | 'bit' | 'extra'; audience: number };
    after: { genre: Rec; archetype: Rec; same_lane: number } }
  const cases = vectors<P>('persona');
  it.each(cases.map((c, i) => [i, c] as const))('case %i', (_i, c) => {
    const gk = Object.keys(c.genre);
    const ak = Object.keys(c.archetype);
    const g = gk.map((k) => c.genre[k] as number);
    const a = ak.map((k) => c.archetype[k] as number);
    close(legibility(g, a), c.legibility);
    close(staleness(c.same_lane), c.staleness);
    close(receptionFactor(c.update.audience), c.reception_factor);
    const u = updatePersona(g, a, c.same_lane, gk.indexOf(c.update.genre), ak.indexOf(c.update.archetype), c.update.billing, c.update.audience);
    gk.forEach((k, i) => close(u.genre[i] as number, c.after.genre[k] as number));
    ak.forEach((k, i) => close(u.type[i] as number, c.after.archetype[k] as number));
    expect(u.sameLane).toBe(c.after.same_lane);
  });
});

describe('actor/casting parity (actor/offers.py)', () => {
  const cases = vectors<Rec>('offers');
  it.each(cases.map((c, i) => [i, c] as const))('case %i', (_i, c) => {
    close(ageMismatchPenalty(c.char_age as number, c.age as number), c.age_penalty as number);
    close(offerProbability(c.utility as number, c.difficulty as number), c.p_offer as number);
  });
});

describe('actor/performance parity (actor/performance.py)', () => {
  const cases = vectors<Rec & { transcendent: boolean }>('performance');
  it.each(cases.map((c, i) => [i, c] as const))('case %i', (_i, c) => {
    const r = resolvePerformance(
      { craft: c.craft as number, instinct: c.instinct as number, presence: c.presence as number, fit: c.fit as number, prep: c.prep as number,
        chemistry: c.chemistry as number, command: c.command as number, skill: c.skill as number, condition: c.condition as number },
      { z: c.z as number, uTranscend: c.u_transcend as number, uAmount: c.u_amount as number },
    );
    close(r.performance, c.performance as number);
    expect(r.transcendent).toBe(c.transcendent);
  });
});

describe('actor/reception parity (actor/reception.py)', () => {
  const cases = vectors<Rec & { genre: string; z: number[] }>('reception');
  it.each(cases.map((c, i) => [i, c] as const))('case %i', (_i, c) => {
    const r = resolveReception({
      script: c.script as number, directorSkill: c.skill as number, craft: c.craft as number, genre: c.genre,
      budget: c.budget as number, directorPrestige: c.director_prestige as number, staleness: c.staleness as number,
      starPower: c.star_power as number, demand: c.demand as number,
    }, c.z as [number, number, number, number]);
    for (const [k, py] of [['quality', 'quality'], ['critic', 'critic'], ['audience', 'audience'], ['opening', 'opening'],
      ['zeitgeist', 'zeitgeist'], ['legs', 'legs'], ['gross', 'gross'], ['roi', 'roi'], ['marketing', 'marketing']] as const) {
      close(r[k], c[py] as number);
    }
  });
});

describe('life/money parity (life/money.py)', () => {
  const cases = vectors<Rec & { out: Rec }>('money');
  it.each(cases.map((c, i) => [i, c] as const))('case %i', (_i, c) => {
    close(netIncome(c.gross as number), c.net_income as number);
    const m = moneyYear({ cash: c.net_worth as number, peak: c.peak as number, floor: c.floor as number }, c.gross as number, c.windfall as number, c.u as number);
    close(m.cash, c.out.net_worth as number);
    close(m.peak, c.out.peak as number);
    close(m.floor, c.out.floor as number);
  });
});

describe('awards parity (awards/awards.py)', () => {
  interface A { inputs: number[]; z: number; buzz: number; narrative: number; ctx: Record<string, number | boolean> }
  const cases = vectors<A>('awards');
  it.each(cases.map((c, i) => [i, c] as const))('case %i', (_i, c) => {
    const [n, cr, ca, p, na, cat] = c.inputs as [number, number, number, number, number, number];
    close(buzzScore(n, cr, ca, p, na, cat, c.z), c.buzz);
    const x = c.ctx;
    close(narrativeBonus({
      priorNominations: x.prior_nominations as number, priorWins: x.prior_wins as number, transformation: x.transformation_flag as boolean,
      heatYearsBelow25: x.heat_years_below_25 as number, age: x.age as number, announcedRetirement: x.announced_retirement as boolean,
      firstNomination: x.is_first_nomination as boolean, posthumous: x.posthumous as boolean,
      tentpolesLast3Years: x.tentpoles_last_3_years as number, creditsThisSeason: x.credits_this_season as number,
    }), c.narrative);
  });
});
