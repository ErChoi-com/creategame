/**
 * design/part-16-admin.md §16.6 and user-demands — Interactive Engine Debugger & Introspection Suite
 *
 * Provides comprehensive game state inspection, table querying, formula explanation,
 * breakpoint/watchpoint execution traps, and time-travel snapshot branching for Callback.
 */
import { clamp } from '../core/util.ts';
import { AMBITIONS, KINDS } from '../actor/ambition.ts';
import { GENRES, TYPES } from '../actor/persona.ts';
import { personName, studioName } from '../core/names.ts';
import { titleOf } from './world.ts';
import { bringToLife, die, setRole } from './identity.ts';
import { chanceWords } from '../director/director.ts';
import { backersFor, checkBudget, pitchOdds, pitchParts, townOf } from './pitching.ts';
import { commandOf, skillOf } from './market.ts';
import { projectDifficulty, packageStrength, greenlightProbability, momentumWords } from '../director/development.ts';
import { studioTendencies } from '../studio/tendencies.ts';
import { GOALS } from '../studio/goals.ts';
import { goalsOf } from './studio_goals.ts';
import { worldGenreTraits } from '../genre/traits.ts';
import { releaseMarket, seasonFactor } from '../world/seasons.ts';
import { kindBooks, worldBooks } from '../studio/books.ts';
import { STUDIO_KINDS, studioSizes } from '../studio/studios.ts';
import { calculateNegotiationLeverage, NET_BREAKEVEN } from '../leverage/deals.ts';
import { productionValue, GENRE_CRITIC_BIAS, MARKETING_SHARE, RIGHTS_SHARE } from '../actor/reception.ts';
import { slotsOf } from '../contacts/edges.ts';
import { quarterName } from '../story/words.ts';
import { fromSave, type SaveFile } from './save.ts';
import { WorldDraft } from './draft.ts';
import {
  STAGE,
  BILLING,
  ROLE,
  FLAG,
  FILM_FLAGS,
  yearOf,
  standingOf,
} from './world.ts';
import type { Game, NewsView } from './game.ts';
import type { WorldEvent } from '../core/events.ts';

const STAGE_NAMES = ['casting', 'booked', 'shooting', 'post', 'released', 'dead', 'development'] as const;

export interface BreakpointCondition {
  type: 'inbox' | 'offer' | 'directing_offer' | 'film_stage' | 'event' | 'metric' | 'director_jail';
  kind?: string;
  film?: number;
  stage?: string;
  metric?: 'cash' | 'heat' | 'prestige' | 'affection' | 'notoriety' | 'craft' | 'drive';
  op?: '<' | '<=' | '>' | '>=' | '==';
  value?: number;
  studio_id?: number;
  lead_only?: boolean;
}

export interface BreakpointResult {
  hitBreakpoint: boolean;
  reason: string;
  quartersAdvanced: number;
  triggerEvent?: WorldEvent;
  news: NewsView[];
  status: unknown;
}

export class EngineDebugger {
  private readonly snapshots = new Map<string, SaveFile>();

  constructor(private readonly g: Game) {}

  // -----------------------------------------------------------------------------------------------
  // 1. STATE INSPECTION & INTROSPECTION
  // -----------------------------------------------------------------------------------------------

  inspect(target: 'player' | 'person' | 'film' | 'studio' | 'world' | 'network' | 'contacts', id?: number): Record<string, unknown> {
    const w = this.g.state;
    switch (target) {
      case 'player': {
        const pid = w.player.id;
        if (pid < 0) return { error: 'No active player in world' };
        return this.inspectPerson(pid);
      }
      case 'person': {
        const targetId = id ?? w.player.id;
        return this.inspectPerson(targetId);
      }
      case 'film': {
        if (id === undefined) throw new Error('Film id required for film inspection');
        return this.inspectFilm(id);
      }
      case 'studio': {
        if (id === undefined) throw new Error('Studio id required for studio inspection');
        return this.inspectStudio(id);
      }
      case 'world': {
        return this.inspectWorld();
      }
      case 'network':
      case 'contacts': { // Contacts: the people you know and what you share (design docs: Rolodex)
        const targetId = id ?? w.player.id;
        return this.inspectContacts(targetId);
      }
      default:
        throw new Error(`Unknown inspection target: ${target}`);
    }
  }

  private inspectPerson(pid: number): Record<string, unknown> {
    const w = this.g.state;
    const p = w.people;
    if (pid < 0 || pid >= p.count) throw new Error(`Person ${pid} does not exist`);

    const flags = p.get('flags', pid);
    const role = p.get('role', pid);
    const roles: string[] = [];
    if (role & ROLE.actor) roles.push('actor');
    if (role & ROLE.director) roles.push('director');
    if (role & ROLE.agent) roles.push('agent');
    if (role & ROLE.producer) roles.push('producer');

    const st = standingOf(w.people, pid);
    const booked = p.get('booked', pid);
    const bookingSchedule = Array.from({ length: 16 }, (_, k) => {
      const q = w.q + k;
      const isBooked = ((booked >> k) & 1) === 1;
      return { q, quarter: quarterName(q), year: yearOf(q), booked: isBooked };
    });

    const isPlayer = pid === w.player.id;
    const agentId = p.get('agent', pid);

    return {
      id: pid,
      name: isPlayer ? w.player.name : personName(w.seed, pid),
      isPlayer,
      alive: (flags & FLAG.alive) !== 0,
      retired: (flags & FLAG.retired) !== 0,
      roles,
      age: yearOf(w.q) - p.get('born', pid),
      born: p.get('born', pid),
      finances: {
        cashMillions: Math.round(p.get('cash', pid) * 1000) / 1000,
        spendingFloorThousands: Math.round(p.get('floor', pid) * 1000),
        debt: p.get('cash', pid) < 0,
        runwayMonths: p.get('floor', pid) > 0 ? Math.max(0, Math.round((p.get('cash', pid) / p.get('floor', pid)) * 12)) : 999,
      },
      standing: {
        heat: Math.round(st.heat),
        prestige: Math.round(st.prestige),
        affection: Math.round(st.affection),
        notoriety: Math.round(st.notoriety),
        recognition: Math.round(p.get('recognition', pid)),
        score: Math.round((st.heat + st.prestige + st.affection - st.notoriety * 0.2) * 10) / 10,
        // Mainstream clarity aliases
        commercialBuzz: Math.round(st.heat),
        criticalAcclaim: Math.round(st.prestige),
        audienceAppeal: Math.round(st.affection),
        scandal: Math.round(st.notoriety),
        fame: Math.round(p.get('recognition', pid)),
        starPower: Math.round((st.heat + st.prestige + st.affection - st.notoriety * 0.2) * 10) / 10,
      },
      craft: {
        craft: p.get('craft', pid),
        gift: p.get('gift', pid),
        drive: p.get('drive', pid),
        // Mainstream clarity aliases
        actingSkill: p.get('craft', pid),
        naturalTalent: p.get('gift', pid),
        directorSkill: skillOf(p, pid, w.norms),
        directorCommand: commandOf(p, pid),
      },
      ambitions: Object.fromEntries(AMBITIONS.map((a, i) => [a, Math.round(p.get(`w${i}` as any, pid) * 1000) / 1000])),
      genreAffinities: Object.fromEntries(GENRES.map((g, i) => [g, Math.round(p.get(`g${i}` as any, pid) * 10) / 10])),
      personaTypeAffinities: Object.fromEntries(TYPES.map((t, i) => [t, Math.round(p.get(`t${i}` as any, pid) * 10) / 10])),
      filmKindAffinities: Object.fromEntries(KINDS.map((k, i) => [k, Math.round(p.get(`k${i}` as any, pid) * 10) / 10])),
      career: {
        credits: p.get('credits', pid),
        leadYears: p.get('leadYears', pid),
        workYears: p.get('workYears', pid),
        nominations: p.get('noms', pid),
        wins: p.get('wins', pid),
        honours: p.get('honours', pid),
      },
      directing: {
        credits: p.get('dirCredits', pid),
        criticAverage: p.get('dirCredits', pid) > 0 ? Math.round((p.get('dirCriticSum', pid) / p.get('dirCredits', pid)) * 10) / 10 : 0,
      },
      representation: {
        agentId: agentId >= 0 ? agentId : null,
        agentName: agentId >= 0 ? personName(w.seed, agentId) : null,
      },
      schedule: bookingSchedule.slice(0, 8),
    };
  }

  private inspectFilm(filmId: number): Record<string, unknown> {
    const w = this.g.state;
    const f = w.films;
    if (filmId < 0 || filmId >= f.count) throw new Error(`Film ${filmId} does not exist`);

    const stageIdx = f.get('stage', filmId);
    const stageName = STAGE_NAMES[stageIdx] ?? 'unknown';
    const kindIdx = f.get('kind', filmId);
    const kind = KINDS[kindIdx] ?? 'indie';
    const genreIdx = f.get('genre', filmId);
    const genre = GENRES[genreIdx] ?? 'drama';
    const studioId = f.get('studio', filmId);
    const dirId = f.get('director', filmId);
    const honours = f.get('honours', filmId);

    const isDisowned = (honours & FILM_FLAGS.disowned) !== 0;
    const isSelfFinanced = (honours & FILM_FLAGS.selfFinanced) !== 0;

    const c0 = f.get('cast0', filmId);
    const castN = f.get('castN', filmId);
    const castRoster: Array<Record<string, unknown>> = [];
    if (c0 >= 0) {
      for (let k = 0; k < castN; k++) {
        const row = c0 + k;
        const actorId = w.cast.get('person', row);
        const billingIdx = w.cast.get('billing', row);
        castRoster.push({
          row,
          actorId,
          name: actorId >= 0 ? (actorId === w.player.id ? w.player.name : personName(w.seed, actorId)) : '(uncast)',
          billing: BILLING[billingIdx] ?? 'part',
          fee: w.cast.get('fee', row),
          points: w.cast.get('points', row),
          prep: w.cast.get('prep', row),
          perf: w.cast.get('perf', row),
          notices: w.cast.get('notices', row),
        });
      }
    }

    return {
      film: filmId,
      title: titleOf(w, filmId),
      stage: stageName,
      stageCode: stageIdx,
      kind,
      genre,
      studio: {
        id: studioId,
        name: studioName(w.seed, studioId),
      },
      director: {
        id: dirId,
        name: dirId >= 0 ? (dirId === w.player.id ? (isDisowned ? 'Alan Smithee (disowned)' : w.player.name) : personName(w.seed, dirId)) : '(none)',
        disowned: isDisowned,
        selfFinanced: isSelfFinanced,
        fee: f.get('dirFee', filmId),
        points: f.get('dirPoints', filmId),
      },
      production: {
        budgetMillions: Math.round(f.get('budget', filmId) * 1000) / 1000,
        scriptQuality: Math.round(f.get('script', filmId) * 10) / 10,
        momentum: Math.round(f.get('momentum', filmId) * 100) / 100,
        momentumLabel: momentumWords(f.get('momentum', filmId)),
        chaos: Math.round(f.get('chaos', filmId) * 100) / 100,
        shootStyle: f.get('shootStyle', filmId),
        startQuarter: f.get('start', filmId),
        startLabel: quarterName(f.get('start', filmId)),
        quartersDuration: f.get('quarters', filmId),
        releaseQuarter: f.get('release', filmId),
        releaseLabel: quarterName(f.get('release', filmId)),
      },
      reception: stageIdx >= STAGE.released ? {
        quality: f.get('quality', filmId),
        criticScore: f.get('critic', filmId),
        audienceScore: f.get('audience', filmId),
        grossMillions: f.get('gross', filmId),
        roi: f.get('roi', filmId),
      } : null,
      cast: castRoster,
    };
  }

  private inspectStudio(studioId: number): Record<string, unknown> {
    const w = this.g.state;
    const s = w.studios;
    if (studioId < 0 || studioId >= s.count) throw new Error(`Studio ${studioId} does not exist`);

    const kindIdx = s.get('kind', studioId);
    const kind = STUDIO_KINDS[kindIdx];
    const tend = studioTendencies(w.seed, s, studioId);
    const sizes = kind ? studioSizes(kind, s.get('sizeShift', studioId)).budget : null;
    const trust = w.player.goodwill[studioId] ?? 0;
    const inJail = trust <= -15;

    // Active productions
    const liveFilms = w.live.filter((fId) => w.films.get('studio', fId) === studioId).map((fId) => ({
      film: fId,
      title: titleOf(w, fId),
      stage: STAGE_NAMES[w.films.get('stage', fId)] ?? 'unknown',
      budget: w.films.get('budget', fId),
    }));

    return {
      studioId,
      name: studioName(w.seed, studioId),
      category: kind?.key ?? 'studio',
      budgetRange: sizes?.map((x) => Math.round(x * 100) / 100) ?? [1, 50],
      filmsPerYear: kind?.filmsPerYear ?? 4,
      finances: {
        cash: s.get('cash', studioId),
        /** What its older films pay it this year (studio/books.ts), and this world's rates for its kind. */
        library: Math.round(s.get('library', studioId) * 10) / 10,
        rates: Object.fromEntries(Object.entries({ ...kindBooks(w.seed, s.get('kind', studioId)), ...worldBooks(w.seed) }).map(([k, v]) => [k, Math.round(1000 * v) / 1000])),
      },
      tendencies: {
        riskAppetite: Math.round(tend.riskAppetite * 100) / 100,
        starReliance: Math.round(tend.starReliance * 100) / 100,
        noteFrequency: Math.round(tend.noteFrequency * 100) / 100,
        marketingPush: Math.round(tend.marketingPush * 100) / 100,
        distributionLeverage: Math.round(tend.distributionLeverage * 100) / 100,
      },
      /** What it is in the business for, summing to 1 (§15.5a). */
      goals: Object.fromEntries(goalsOf(w.seed, s, studioId).map((x, g) => [GOALS[g], Math.round(x * 100) / 100])),
      playerRelationship: {
        trust,
        inDirectorJail: inJail,
      },
      activeProductions: liveFilms,
    };
  }

  private inspectWorld(): Record<string, unknown> {
    const w = this.g.state;
    let alive = 0;
    let retired = 0;
    let dead = 0;
    let actors = 0;
    let directors = 0;
    let agents = 0;
    let producers = 0;
    let totalCash = 0;

    for (let i = 0; i < w.people.count; i++) {
      const fl = w.people.get('flags', i);
      if (fl & FLAG.alive) alive++;
      else dead++;
      if (fl & FLAG.retired) retired++;

      const r = w.people.get('role', i);
      if (r & ROLE.actor) actors++;
      if (r & ROLE.director) directors++;
      if (r & ROLE.agent) agents++;
      if (r & ROLE.producer) producers++;
      totalCash += w.people.get('cash', i);
    }

    const stageCounts: Record<string, number> = {};
    for (const name of STAGE_NAMES) stageCounts[name] = 0;
    for (const fId of w.live) {
      const st = w.films.get('stage', fId);
      const name = STAGE_NAMES[st] ?? 'other';
      stageCounts[name] = (stageCounts[name] ?? 0) + 1;
    }

    const genreHeatMap = GENRES.map((g, idx) => ({ genre: g, heat: w.genreHeat[idx] ?? 50 })).sort((a, b) => b.heat - a.heat);

    return {
      seed: w.seed,
      quarter: w.q,
      quarterName: quarterName(w.q),
      year: yearOf(w.q),
      era: w.era,
      census: {
        totalPeople: w.people.count,
        alive,
        retired,
        dead,
        actors,
        directors,
        agents,
        producers,
        totalEconomyCashMillions: Math.round(totalCash * 10) / 10,
      },
      productionPipeline: {
        totalLiveFilms: w.live.length,
        byStage: stageCounts,
      },
      genreHeatLeaderboard: genreHeatMap,
      /** What this world drew for each genre trait, inside each genre's range (genre/traits.ts). */
      genreTraits: worldGenreTraits(w.seed),  // values only; the ranges are in genre/traits.ts
      /** This year's moviegoing by quarter against the year's average of 1, and how films out together compete (world/seasons.ts). */
      season: [0, 1, 2, 3].map((k) => Math.round(100 * seasonFactor(w.seed, w.q - (w.q % 4) + k)) / 100),
      releaseMarket: Object.fromEntries(Object.entries(releaseMarket(w.seed)).map(([k, v]) => [k, Math.round(1000 * v) / 1000])),
      typicalCrowd: w.norms?.crowd ?? null,
      eventLogSize: w.log.size,
    };
  }

  private inspectContacts(personId: number): Record<string, unknown> {
    const w = this.g.state;
    const p = w.people;
    const connections: Array<Record<string, unknown>> = [];

    for (const row of slotsOf(w.edges, personId)) {
      const other = w.edges.get('other', row);
      if (other < 0) continue;
      const aff = w.edges.get('aff', row);
      const owed = w.edges.get('owed', row);
      const shared = w.edges.get('shared', row);
      const clash = w.edges.get('clash', row);
      const roles = p.get('role', other);

      connections.push({
        targetId: other,
        name: other === w.player.id ? w.player.name : personName(w.seed, other),
        role: roles & ROLE.director ? 'director' : roles & ROLE.agent ? 'agent' : roles & ROLE.producer ? 'producer' : 'actor',
        affinity: aff,
        favoursOwed: owed,
        sharedProjects: shared,
        clashes: clash,
        alive: (p.get('flags', other) & FLAG.alive) !== 0,
      });
    }

    return {
      personId,
      name: personId === w.player.id ? w.player.name : personName(w.seed, personId),
      totalConnections: connections.length,
      network: connections.sort((a, b) => (b.affinity as number) - (a.affinity as number)),
    };
  }

  // -----------------------------------------------------------------------------------------------
  // 2. FORMULA EXPLAINER
  // -----------------------------------------------------------------------------------------------

  explain(topic: 'pitch' | 'casting' | 'box_office' | 'negotiation' | 'development', args: Record<string, unknown> = {}): Record<string, unknown> {
    const w = this.g.state;
    const p = w.people;
    const pid = w.player.id;

    switch (topic) {
      case 'pitch': {
        const budget = checkBudget(args.budget === undefined ? 2 : Number(args.budget));
        const town = townOf(w);
        const backers = backersFor(town, pid, budget);
        const prob = pitchOdds(town, pid, budget, backers);
        const parts = pitchParts(town, pid, budget);
        return {
          formula: 'P(pitch) = trust at this size (pitchChance: standing, record and people who like you against 30 + 14·log10(budget+1)) × the readiest studio able to pay it (size stretch × cash)',
          budgetMillions: budget,
          breakdown: {
            standingScore: Math.round(parts.standing * 10) / 10,
            budgetDifficultyNeed: Math.round(parts.need * 10) / 10,
            averageCritic: Math.round(parts.avgCritic * 10) / 10,
            peopleWhoLikeYou: Math.round(parts.relationship * 10) / 10,
            trustAtThisSize: Math.round(parts.trust * 1000) / 1000,
            directorCredits: p.get('dirCredits', pid),
            studiosThatWillHearYou: backers.length,
            readiestBackerCanPay: Math.round(backers.reduce((best, b) => Math.max(best, b.means), 0) * 1000) / 1000,
          },
          greenlightProbability: Math.round(prob * 1000) / 10,
          ratingWord: chanceWords(prob),
        };
      }

      case 'development': {
        const filmId = args.film !== undefined ? Number(args.film) : (w.live.find((f) => w.films.get('stage', f) === STAGE.development) ?? -1);
        if (filmId < 0) return { error: 'No project currently in development to explain.' };

        if (!(filmId >= 0 && filmId < w.films.count)) throw new Error(`Film ${filmId} does not exist`);
        const stageNow = w.films.get('stage', filmId);
        if (stageNow !== STAGE.development) return { error: `Film ${filmId} is ${STAGE_NAMES[stageNow] ?? 'unknown'}, not in development.` };

        const budget = w.films.get('budget', filmId);
        const genre = w.films.get('genre', filmId);
        const heat = w.genreHeat[genre] ?? 50;
        const studio = w.films.get('studio', filmId);
        const tend = studioTendencies(w.seed, w.studios, studio);
        const dir = w.films.get('director', filmId);
        const dirCraft = dir >= 0 ? p.get('craft', dir) : 50;
        const dirStanding = dir >= 0 ? (p.get('heat', dir) + p.get('prestige', dir)) / 2 : 40;
        const script = w.films.get('script', filmId);
        const momentum = w.films.get('momentum', filmId);

        const diff = projectDifficulty(budget, heat, tend.riskAppetite);
        const pkg = packageStrength(dirStanding, dirCraft, script, 0, heat, tend.starReliance);
        const pGreen = greenlightProbability(pkg, diff, momentum);

        return {
          formula: 'P(greenlight) = 0.16 * sigmoid(0.10 * (Package - Difficulty * 100)) * Momentum',
          filmId,
          title: titleOf(w, filmId),
          breakdown: {
            budgetMillions: budget,
            genreHeat: heat,
            studioRiskAppetite: tend.riskAppetite,
            difficultyScore: Math.round(diff * 100 * 10) / 10,
            directorCraft: dirCraft,
            scriptQuality: script,
            packageStrength: Math.round(pkg * 10) / 10,
            currentMomentum: Math.round(momentum * 100) / 100,
            momentumDecayRate: 'x0.96 per quarter',
          },
          quarterlyGreenlightProbability: Math.round(pGreen * 1000) / 10,
        };
      }

      case 'negotiation': {
        const initialFee = Number(args.fee ?? 0.5);
        const budget = Number(args.budget ?? 15.0);
        const isDirector = Boolean(args.is_director);
        const agent = p.get('agent', pid);
        const agentReach = agent >= 0 ? p.get('heat', agent) : 0;
        const stScore = (p.get('heat', pid) + p.get('prestige', pid) + p.get('affection', pid) - p.get('notoriety', pid) * 0.2);

        const lev = calculateNegotiationLeverage(stScore, agentReach, 1.0, 1.0, 0);

        return {
          formula: 'Leverage = (Standing / 50) * (1 + 0.35 * AgentReach / 50) / RiskResistance',
          initialFee,
          budget,
          isDirector,
          breakdown: {
            actorStandingScore: Math.round(stScore * 10) / 10,
            agentReach: Math.round(agentReach * 10) / 10,
            effectiveLeverage: Math.round(lev * 100) / 100,
          },
          outcomes: {
            pushFeeAcceptOdds: Math.round(clamp(0.25 + 0.45 * (lev - 0.75), 0.05, 0.90) * 100),
            walkawayRisk: lev < 0.45 ? '35% risk' : '0% risk',
            netPointsAcceptOdds: Math.round(clamp(0.50 + 0.35 * (lev - 0.6), 0.20, 0.95) * 100),
            grossPointsEligible: lev >= 1.4,
            grossPointsAcceptOdds: Math.round(clamp(0.15 + 0.40 * (lev - 1.4), 0.05, 0.85) * 100),
          },
        };
      }

      case 'box_office': {
        // With a film id, that film's own numbers are the defaults; explicit arguments override them.
        const film = args.film !== undefined ? Number(args.film) : -1;
        if (args.film !== undefined && !(film >= 0 && film < w.films.count)) throw new Error(`Film ${String(args.film)} does not exist`);
        const budget = Number(args.budget ?? (film >= 0 ? w.films.get('budget', film) : 20.0));
        const script = Number(args.script ?? (film >= 0 ? w.films.get('script', film) : 65.0));
        const genre = (args.genre as string) || (film >= 0 ? GENRES[w.films.get('genre', film)] ?? 'drama' : 'drama');
        const pv = productionValue(budget);
        const marketing = MARKETING_SHARE * budget;
        const breakEven = budget * NET_BREAKEVEN;

        return {
          budgetMillions: budget,
          scriptQuality: script,
          genre,
          breakdown: {
            productionValueScore: Math.round(pv * 10) / 10,
            marketingSpendMillions: Math.round(marketing * 1000) / 1000,
            breakEvenBenchmarkMillions: Math.round(breakEven * 1000) / 1000,
            genreCriticBias: GENRE_CRITIC_BIAS[genre] ?? 0,
          },
          profitShareModel: {
            netPointsThreshold: `${breakEven.toFixed(2)}M (${NET_BREAKEVEN}x budget)`,
            firstDollarGrossThreshold: '$0.00 (all gross receipts from dollar one)',
            examplePayoutOn100MGross: {
              fivePercentGrossPoints: `$${(100 * 0.05 * RIGHTS_SHARE).toFixed(2)}M (guaranteed rental share)`,
              fivePercentNetPoints: breakEven >= 100 ? '$0.00 (wiped out by budget & marketing)' : `$${((100 - breakEven) * 0.05).toFixed(2)}M`,
            },
          },
        };
      }

      default:
        throw new Error(`Unsupported explanation topic: ${topic}`);
    }
  }

  // -----------------------------------------------------------------------------------------------
  // 3. EXECUTION TRAPS & BREAKPOINTS
  // -----------------------------------------------------------------------------------------------

  advanceUntil(condition: BreakpointCondition, maxQuarters = 24): BreakpointResult {
    const startQ = this.g.state.q;
    const collectedNews: NewsView[] = [];
    if (condition.type === 'metric') {
      const ops = ['<', '<=', '>', '>=', '=='];
      const metrics = ['cash', 'heat', 'prestige', 'affection', 'notoriety', 'craft', 'drive'];
      if (!metrics.includes(String(condition.metric))) throw new Error(`Unknown metric '${String(condition.metric)}'. Use one of: ${metrics.join(', ')} (cash is in $ millions).`);
      if (condition.op !== undefined && !ops.includes(condition.op)) throw new Error(`Unknown op '${String(condition.op)}'. Use one of: ${ops.join(' ')}`);
    }
    if (condition.type === 'film_stage') {
      const film = condition.film ?? -1;
      if (!(film >= 0 && film < this.g.state.films.count)) throw new Error('film_stage needs a film id that exists');
      const want = String(condition.stage);
      if (!(STAGE_NAMES as readonly string[]).includes(want)) throw new Error(`Unknown stage '${want}'. Use one of: ${STAGE_NAMES.join(', ')}`);
      if (STAGE_NAMES[this.g.state.films.get('stage', film)] === want) throw new Error(`Film ${film} is already at stage ${want}.`);
    }

    while (this.g.state.q - startQ < maxQuarters && !this.g.isOver()) {
      // 1. Inspect inbox triggers
      const inbox = this.g.inbox();
      if (inbox.length > 0) {
        if (condition.type === 'inbox') {
          return {
            hitBreakpoint: true,
            reason: `Inbox item pending: ${inbox[0]?.title}`,
            quartersAdvanced: this.g.state.q - startQ,
            news: collectedNews,
            status: this.g.status(),
          };
        }
        if (condition.type === 'offer') {
          const offerItem = inbox.find((i) => i.kind === 'offers');
          if (offerItem) {
            return {
              hitBreakpoint: true,
              reason: `Casting offer received: ${offerItem.title}`,
              quartersAdvanced: this.g.state.q - startQ,
              news: collectedNews,
              status: this.g.status(),
            };
          }
        }
        if (condition.type === 'directing_offer') {
          const dirItem = inbox.find((i) => i.kind === 'directing');
          if (dirItem) {
            return {
              hitBreakpoint: true,
              reason: `Directing offer received: ${dirItem.title}`,
              quartersAdvanced: this.g.state.q - startQ,
              news: collectedNews,
              status: this.g.status(),
            };
          }
        }
        // Auto-answer default to keep stepping
        this.g.answer(inbox[0]!.id, inbox[0]!.defaultOption);
      }

      // 2. Advance by one step
      const stepLogStart = this.g.state.log.size;
      const adv = this.g.advance(1);
      collectedNews.push(...adv.news);

      // 3. Inspect newly emitted events
      const newEvents = this.g.events(stepLogStart);
      for (const ev of newEvents) {
        if (condition.type === 'event' && ev.kind === condition.kind) {
          return {
            hitBreakpoint: true,
            reason: `Target event emitted: ${ev.kind}`,
            quartersAdvanced: this.g.state.q - startQ,
            triggerEvent: ev,
            news: collectedNews,
            status: this.g.status(),
          };
        }
      }

      // 4. Inspect film stage condition
      if (condition.type === 'film_stage' && condition.film !== undefined) {
        const curStage = STAGE_NAMES[this.g.state.films.get('stage', condition.film)] ?? '';
        if (curStage === condition.stage) {
          return {
            hitBreakpoint: true,
            reason: `Film ${condition.film} reached stage: ${curStage}`,
            quartersAdvanced: this.g.state.q - startQ,
            news: collectedNews,
            status: this.g.status(),
          };
        }
      }

      // 5. Inspect director jail condition
      if (condition.type === 'director_jail') {
        const expectations = this.g.studioExpectations();
        const jailed = expectations.find((e) => e.inDirectorJail);
        if (jailed) {
          return {
            hitBreakpoint: true,
            reason: `Director Jail triggered at studio ${jailed.name} (trust: ${jailed.trust})`,
            quartersAdvanced: this.g.state.q - startQ,
            news: collectedNews,
            status: this.g.status(),
          };
        }
      }

      // 6. Inspect metric condition
      if (condition.type === 'metric' && condition.metric) {
        const p = this.g.state.people;
        const pid = this.g.state.player.id;
        const val = p.get(condition.metric, pid);
        const targetVal = condition.value ?? 0;
        let match = false;
        switch (condition.op ?? '>=') {
          case '<=': match = val <= targetVal; break;
          case '<': match = val < targetVal; break;
          case '>=': match = val >= targetVal; break;
          case '>': match = val > targetVal; break;
          case '==': match = Math.abs(val - targetVal) < 1e-4; break;
        }
        if (match) {
          return {
            hitBreakpoint: true,
            reason: `Metric condition met: ${condition.metric} (${val}) ${condition.op ?? '>='} ${targetVal}`,
            quartersAdvanced: this.g.state.q - startQ,
            news: collectedNews,
            status: this.g.status(),
          };
        }
      }

      if (adv.over) break;
    }

    return {
      hitBreakpoint: false,
      reason: this.g.isOver() ? 'Life reached conclusion' : 'Max quarters reached without triggering breakpoint',
      quartersAdvanced: this.g.state.q - startQ,
      news: collectedNews,
      status: this.g.status(),
    };
  }

  // -----------------------------------------------------------------------------------------------
  // 4. TIME TRAVEL & STATE SNAPSHOTS
  // -----------------------------------------------------------------------------------------------

  snapshotSave(name: string): Record<string, unknown> {
    const saveObj = this.g.save();
    this.snapshots.set(name, saveObj);
    return {
      name,
      savedAtYear: yearOf(this.g.state.q),
      quarter: quarterName(this.g.state.q),
      totalSavedSnapshots: this.snapshots.size,
    };
  }

  /** Puts back a snapshot that a host kept elsewhere (engine/node/gamedb.ts keeps them on disk). */
  snapshotPut(name: string, save: SaveFile): void {
    this.snapshots.set(name, save);
  }

  snapshotRestore(name: string): Record<string, unknown> {
    const saveObj = this.snapshots.get(name);
    if (!saveObj) throw new Error(`Snapshot '${name}' not found. Available: ${[...this.snapshots.keys()].join(', ')}`);
    const restoredWorld = fromSave(saveObj);
    // Replace state in current game
    this.g.adopt(restoredWorld);
    (this.g as any).newsFrom = restoredWorld.log.size;
    (this.g as any).newsQ = restoredWorld.q;
    return {
      name,
      restoredToYear: yearOf(this.g.state.q),
      quarter: quarterName(this.g.state.q),
      status: this.g.status(),
    };
  }

  snapshotList(): Array<Record<string, unknown>> {
    const out: Array<Record<string, unknown>> = [];
    for (const [name, snap] of this.snapshots.entries()) {
      const q = Number((snap.snapshot as any).q ?? 0);
      out.push({
        name,
        year: yearOf(q),
        quarter: quarterName(q),
        seed: snap.seed,
        logEventsCount: snap.log.length,
      });
    }
    return out;
  }

  snapshotDiff(nameA: string, nameB: string): Record<string, unknown> {
    const snapA = this.snapshots.get(nameA);
    // "live" (or "current", unless a snapshot has that name) compares against the game as it is now.
    const snapB = this.snapshots.get(nameB) ?? (nameB === 'live' || nameB === 'current' ? this.g.save() : undefined);
    if (!snapA) throw new Error(`Snapshot '${nameA}' not found`);
    if (!snapB) throw new Error(`Snapshot '${nameB}' not found`);

    const qA = Number((snapA.snapshot as any).q ?? 0);
    const qB = Number((snapB.snapshot as any).q ?? 0);

    return {
      nameA,
      nameB,
      quarterDelta: qB - qA,
      eventsEmittedDelta: snapB.log.length - snapA.log.length,
    };
  }

  // -----------------------------------------------------------------------------------------------
  // 5. SURGICAL STATE MUTATOR
  // -----------------------------------------------------------------------------------------------

  patchEntity(table: 'people' | 'films' | 'studios' | 'edges', id: number, fields: Record<string, number>): Record<string, unknown> {
    const d = new WorldDraft(this.g.state);
    const targetTable = d[table] as any;
    if (!targetTable || id < 0 || id >= targetTable.count) {
      throw new Error(`Table ${table} row ${id} does not exist`);
    }

    const previous: Record<string, number> = {};
    const updated: Record<string, number> = {};

    // Names debug_inspect shows that are not stored: say which column to write instead.
    const derived: Record<string, string> = {
      scandal: 'notoriety', fame: 'recognition', commercialBuzz: 'heat', criticalAcclaim: 'prestige', audienceAppeal: 'affection',
      actingSkill: 'craft', naturalTalent: 'gift', starPower: 'heat, prestige, affection or notoriety', score: 'heat, prestige, affection or notoriety',
      directorSkill: 'craft, gift, w5 or dirCredits', directorCommand: 'craft or dirCredits', ...(table === 'people' ? { age: 'born (birth year)' } : {}),
    };
    for (const col of Object.keys(fields)) {
      if (derived[col]) throw new Error(`'${col}' is calculated, not stored. Patch ${derived[col]} instead. Nothing was changed.`);
      try {
        targetTable.get(col, id);
      } catch {
        throw new Error(`'${col}' is not a numeric column of '${table}'. Nothing was changed.`);
      }
    }

    for (const [col, val] of Object.entries(fields)) {
      try {
        previous[col] = targetTable.get(col, id);
        // A job or a life goes through identity.ts, so the living lists stay what a loaded save would rebuild.
        if (table === 'people' && col === 'role') setRole(d, id, val);
        else if (table === 'people' && col === 'flags') {
          const wasAlive = (previous[col] as number) & FLAG.alive;
          targetTable.set(col, id, (val & ~FLAG.alive) | wasAlive);
          if (val & FLAG.alive && !wasAlive) bringToLife(d, id);
          else if (!(val & FLAG.alive) && wasAlive) die(d, id);
        } else targetTable.set(col, id, val);
        updated[col] = targetTable.get(col, id);
      } catch (err) {
        throw new Error(`Failed to patch column '${col}' on table '${table}': ${String(err)}`);
      }
    }

    this.g.adopt(d.seal());
    return { table, id, previous, updated };
  }
}
