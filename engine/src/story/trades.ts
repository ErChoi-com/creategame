/**
 * design/open-calendar-redesign.md §12.1 and part-10 §10.0 (the trades):
 * The Hollywood trade press ecosystem — Deadline, Variety, The Hollywood Reporter,
 * IndieWire, Puck / The Ankler, and Rotten Tomatoes.
 *
 * Generates deterministic industry reporting, breaking scoops, box office autopsies,
 * critical reviews with 3 critic archetypes, festival dispatches, and relationship-driven
 * on-set rumors, feuds, romances, and blind items derived from world events and Contacts edges.
 */

import { sizeWord } from './words.ts';
import type { EventLog, WorldEvent } from '../core/events.ts';
import { personName, plainTitles, studioName, type Titler } from '../core/names.ts';
import { hashKey } from '../core/rng.ts';
import { GENRES, GENRE_WORDS } from '../actor/persona.ts';
import { festivalBuzzWord, festivalName, yearOfQ } from './words.ts';
import { money } from './money.ts';
const SLOTS = 24;

function slotOf(e: { read(c: 'other'): { readonly [i: number]: number } }, person: number, other: number): number {
  const o = e.read('other');
  const base = person * SLOTS;
  for (let k = 0; k < SLOTS; k++) if (o[base + k] === other) return base + k;
  return -1;
}

export type TradeOutlet = 'deadline' | 'variety' | 'hollywood_reporter' | 'indiewire' | 'puck';

export type TradeKind =
  | 'scoop'
  | 'box_office'
  | 'review'
  | 'rumor'
  | 'blind_item'
  | 'festival'
  | 'awards'
  | 'fallout'
  /** A film the town went back to, years after it failed (part-09 §9.9). */
  | 'retrospective';

export type CriticArchetype = 'formalist' | 'populist' | 'cynic';

export interface CriticReview {
  readonly publication: string;
  readonly criticName: string;
  readonly archetype: CriticArchetype;
  readonly fresh: boolean;
  readonly score: string;
  readonly quote: string;
}

export interface RottenTomatoesSummary {
  readonly filmId: number;
  readonly title: string;
  readonly tomatometer: number;
  readonly audienceScore: number;
  readonly badge: 'certified_fresh' | 'fresh' | 'rotten';
  readonly audienceBadge: 'hot' | 'spilled';
  readonly consensus: string;
  readonly reviews: readonly CriticReview[];
}

export interface TradeArticle {
  readonly id: string;
  readonly outlet: TradeOutlet;
  readonly outletName: string;
  readonly kind: TradeKind;
  readonly headline: string;
  readonly byline: string;
  readonly snippet: string;
  readonly isRumor: boolean;
  readonly year: number;
  readonly quarter?: number;
  readonly filmId?: number;
  readonly personIds: readonly number[];
  readonly rtSummary?: RottenTomatoesSummary;
}

export interface TradeContextTables {
  /** The game's title lookup. Without it, a sequel can't be named after its series. */
  readonly titleOf?: Titler;
  readonly edges?: {
    read(c: 'other' | 'aff' | 'shared' | 'last' | 'owed' | 'clash'): any;
    get(c: 'other' | 'aff' | 'shared' | 'last' | 'owed' | 'clash', r: number): number;
  };
  readonly people?: {
    get(c: string, r: number): any;
  };
  readonly films?: {
    get(c: string, r: number): any;
  };
}

const OUTLET_NAMES: Record<TradeOutlet, string> = {
  deadline: 'Deadline',
  variety: 'Variety',
  hollywood_reporter: 'The Hollywood Reporter',
  indiewire: 'IndieWire',
  puck: 'Puck News',
};

const BYLINES: Record<TradeOutlet, readonly string[]> = {
  deadline: ['Mike Fleming Jr.', 'Nellie Andreeva', "Anthony D'Alessandro", 'Justin Kroll'],
  variety: ['Brent Lang', 'Peter Debruge', 'Owen Gleiberman', 'Matt Donnelly', 'Rebecca Rubin'],
  hollywood_reporter: ['Borys Kit', 'Kim Masters', 'David Rooney', 'Scott Feinberg', 'Pamela McClintock'],
  indiewire: ['David Ehrlich', 'Eric Kohn', 'Anne Thompson', 'Kate Erbland'],
  puck: ['Matthew Belloni', 'Eriq Gardner', 'Jonathan Handel'],
};

const FORMALIST_PUBS = ['Film Comment', 'IndieWire', 'Cahiers du Cinéma', 'Sight & Sound', 'Reverse Shot'];
const FORMALIST_CRITICS = ['David Ehrlich', 'Manohla Dargis', 'Amy Taubin', 'Justin Chang', 'A.O. Scott'];

const POPULIST_PUBS = ['RogerEbert.com', 'Rolling Stone', 'Chicago Tribune', 'Empire', 'Associated Press'];
const POPULIST_CRITICS = ['Matt Zoller Seitz', 'Peter Travers', 'Mark Kermode', 'Odie Henderson', 'Christy Lemire'];

const CYNIC_PUBS = ['The New Yorker', 'Slant Magazine', 'The Ankler', 'Boston Globe', 'New York Magazine'];
const CYNIC_CRITICS = ['Richard Brody', 'Ed Gonzalez', 'David Edelstein', 'Bilge Ebiri', 'Stephanie Zacharek'];

function pick<T>(arr: readonly T[], hash: number): T {
  return arr[Math.abs(hash) % arr.length] as T;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

// ---- Rotten Tomatoes & Reviews Generator --------------------------------------------------------

// orphan-ok: public trades API for UI, MCP and story analysis
export function generateRottenTomatoesReview(
  seed: number,
  filmId: number,
  title: string,
  genreIdx: number,
  criticScore: number,
  audienceScore: number,
  directorName: string,
  leadName: string,
): RottenTomatoesSummary {
  const h = hashKey(seed, 201, filmId);
  const genreKey = GENRES[genreIdx] ?? 'drama';
  const genreWord = GENRE_WORDS[genreKey] ?? 'drama';

  // Authentic Rotten Tomatoes logistic curve: midpoint around critic 54
  const rawPct = Math.round(100 / (1 + Math.exp(-(criticScore - 54) / 10)));
  const tomatometer = clamp(rawPct, 3, 99);
  const badge: 'certified_fresh' | 'fresh' | 'rotten' =
    tomatometer >= 75 && criticScore >= 68 ? 'certified_fresh' : tomatometer >= 60 ? 'fresh' : 'rotten';

  const rawAud = Math.round(100 / (1 + Math.exp(-(audienceScore - 52) / 11)));
  const audienceScorePct = clamp(rawAud, 8, 98);
  const audienceBadge: 'hot' | 'spilled' = audienceScorePct >= 60 ? 'hot' : 'spilled';

  // Consensus Blurb
  let consensus = '';
  if (badge === 'certified_fresh') {
    const certTemplates = [
      `Anchored by an extraordinary turn from ${leadName} and visionary direction from ${directorName}, ${title} is an exhilarating, finely crafted ${genreWord} that fires on all cylinders.`,
      `Richly textured and emotionally resonant, ${title} elevates the ${genreWord} through bravura performances led by ${leadName} and uncompromising direction from ${directorName}.`,
      `A masterclass in tension and style, ${title} sees ${directorName} working at the peak of their visual powers alongside a luminous ${leadName}.`,
    ];
    consensus = pick(certTemplates, h);
  } else if (badge === 'fresh') {
    const freshTemplates = [
      `While ${title} occasionally struggles under its own ambitions, ${leadName}'s committed work and ${directorName}'s steady hand make for a thoroughly satisfying ${genreWord}.`,
      `${title} doesn't reinvent the ${genreWord}, but with a magnetic lead performance and sharp craftsmanship, it delivers sturdy cinematic entertainment.`,
      `A compelling, if uneven, ${genreWord} held together by ${leadName}'s undeniable screen presence and standout set pieces.`,
    ];
    consensus = pick(freshTemplates, h);
  } else {
    const rottenTemplates = [
      `Despite earnest efforts from ${leadName}, ${title} collapses under formulaic ${genreWord} cliches and unfocused direction.`,
      `Muddled, bloated, and lacking genuine spark, ${title} squanders its promising cast on a tedious, hollow spectacle.`,
      `Even ${directorName}'s visual flair cannot salvage ${title} from a disjointed script and baffling narrative misfires.`,
    ];
    consensus = pick(rottenTemplates, h);
  }

  // 3 Critic Archetypes
  const hForm = hashKey(seed, 301, filmId);
  const hPop = hashKey(seed, 401, filmId);
  const hCyn = hashKey(seed, 501, filmId);

  const formFresh = tomatometer >= 55;
  const popFresh = tomatometer >= 60 || audienceScorePct >= 65;
  const cynFresh = tomatometer >= 70;

  const formalistQuotesFresh = [
    `${directorName}'s mise-en-scène achieves a hypnotic precision, allowing ${leadName}'s commanding performance to reverberate long after the credits.`,
    `A triumph of cinematic restraint. ${title} is pure, uncompromising auteur filmmaking at the height of its expressive power.`,
    `Through arresting framing and impeccable rhythm, ${directorName} reclaims the ${genreWord} with startling aesthetic vitality.`,
  ];
  const formalistQuotesRotten = [
    `An aesthetically sterile exercise that mistakes ponderous pacing for profundity, leaving ${leadName} stranded in thematic dead space.`,
    `Despite flashes of formal ambition, ${title} succumbs to commercial timidity and suffocating structural clutter.`,
    `${directorName} delivers a bloodless, overcalculated ${genreWord} that lacks a single heartbeat of genuine artistic conviction.`,
  ];

  const populistQuotesFresh = [
    `${title} is a crowd-pleasing knockout! ${leadName} delivers a tour-de-force performance that will leave audiences cheering in the aisles.`,
    `An electrifying, heartfelt ride from start to finish. This is big-screen movie magic of the highest order.`,
    `${directorName} fires on all cylinders, serving up unforgettable thrills, crackling energy, and genuine emotional resonance.`,
  ];
  const populistQuotesRotten = [
    `A sluggish, noisy misfire that fails to deliver the basic thrills promised by its flashy premise.`,
    `${title} strains so hard to be liked that it forgets to tell a compelling story, squandering a charismatic cast on half-baked cliches.`,
    `Lifeless and formulaic, ${title} feels less like a motion picture and more like a checklist of committee-approved studio mandates.`,
  ];

  const cynicQuotesFresh = [
    `Surprisingly devoid of the usual studio committee fingerprints. Wickedly sharp, mean, and shockingly entertaining.`,
    `${title} has no business being this enjoyable, but ${leadName}'s acid-tongued presence elevates what could have been generic studio product into prime entertainment.`,
    `A rare commercial beast with real teeth. Cynics, rejoice: this one actually delivers the goods.`,
  ];
  const cynicQuotesRotten = [
    `Proof that you can spend tens of millions of dollars and still end up with absolutely nothing to say.`,
    `${title} plays like a two-hour proof-of-concept for a streaming algorithm that died three years ago.`,
    `${leadName} looks visibly bored, and who could blame them? A dreary vanity project that mistakes volume for vision.`,
  ];

  const reviews: CriticReview[] = [
    {
      publication: pick(FORMALIST_PUBS, hForm),
      criticName: pick(FORMALIST_CRITICS, hForm >>> 4),
      archetype: 'formalist',
      fresh: formFresh,
      score: formFresh ? (tomatometer >= 85 ? '4/4' : '3.5/4') : (tomatometer <= 30 ? '1/4' : '2/4'),
      quote: pick(formFresh ? formalistQuotesFresh : formalistQuotesRotten, hForm >>> 8),
    },
    {
      publication: pick(POPULIST_PUBS, hPop),
      criticName: pick(POPULIST_CRITICS, hPop >>> 4),
      archetype: 'populist',
      fresh: popFresh,
      score: popFresh ? (tomatometer >= 80 ? 'A' : 'B+') : (tomatometer <= 40 ? 'D' : 'C-'),
      quote: pick(popFresh ? populistQuotesFresh : populistQuotesRotten, hPop >>> 8),
    },
    {
      publication: pick(CYNIC_PUBS, hCyn),
      criticName: pick(CYNIC_CRITICS, hCyn >>> 4),
      archetype: 'cynic',
      fresh: cynFresh,
      score: cynFresh ? (tomatometer >= 80 ? '3.5/4' : '3/4') : (tomatometer <= 35 ? '1/4' : '2/4'),
      quote: pick(cynFresh ? cynicQuotesFresh : cynicQuotesRotten, hCyn >>> 8),
    },
  ];

  return {
    filmId,
    title,
    tomatometer,
    audienceScore: audienceScorePct,
    badge,
    audienceBadge,
    consensus,
    reviews,
  };
}

// ---- Film Review Lookup Helper ------------------------------------------------------------------

// orphan-ok: public trades API for UI, MCP and story analysis
export function filmReviews(
  log: EventLog,
  seed: number,
  filmId: number,
  tables?: TradeContextTables,
): RottenTomatoesSummary | null {
  const titled = tables?.titleOf ?? plainTitles(seed);
  for (const e of log.since(0)) {
    if (e.kind === 'released' && num(e.data.film) === filmId) {
      const d = e.data;
      const title = titled(filmId);
      const cast = (d.cast as readonly (readonly number[])[]) ?? [];
      const lead = cast.find((x) => x[1] === 0);
      const leadName = lead ? personName(seed, lead[0] as number) : 'The Ensemble';
      const dirId = num(d.director);
      const dirName = dirId >= 0 ? personName(seed, dirId) : 'The Director';
      return generateRottenTomatoesReview(
        seed,
        filmId,
        title,
        num(d.genre),
        num(d.critic),
        num(d.audience),
        dirName,
        leadName,
      );
    }
  }
  return null;
}

// ---- Trade Articles & Stories Generator --------------------------------------------------------

interface CandidateStory {
  readonly priority: number;
  readonly article: TradeArticle;
}

export function tradeArticles(
  log: EventLog,
  seed: number,
  year: number,
  tables?: TradeContextTables,
  limit = 12,
): TradeArticle[] {
  const titled = tables?.titleOf ?? plainTitles(seed);
  const candidates: CandidateStory[] = [];
  const events = log.since(0);

  // Index events in this year
  const thisYearEvents: WorldEvent[] = [];
  for (const e of events) {
    if (yearOfQ(e.t) === year) thisYearEvents.push(e);
  }

  // 1. Process Released Films (Box Office, Reviews, Sleeper hits, Flops)
  for (const e of thisYearEvents) {
    if (e.kind !== 'released') continue;
    const d = e.data;
    const filmId = num(d.film);
    const title = titled(filmId);
    const critic = num(d.critic);
    const audience = num(d.audience);
    const gross = num(d.gross);
    const roi = num(d.roi);
    const budget = num(d.budget);
    const kind = num(d.kind);
    const sName = typeof d.studio === 'number' ? studioName(seed, num(d.studio)) : 'The Studio';
    const cast = (d.cast as readonly (readonly number[])[]) ?? [];
    const lead = cast.find((x) => x[1] === 0);
    const leadId = lead ? (lead[0] as number) : -1;
    const leadName = leadId >= 0 ? personName(seed, leadId) : 'The Ensemble';
    const dirId = num(d.director);
    const dirName = dirId >= 0 ? personName(seed, dirId) : 'The Director';

    const rt = generateRottenTomatoesReview(
      seed,
      filmId,
      title,
      num(d.genre),
      critic,
      audience,
      dirName,
      leadName,
    );

    const h = hashKey(seed, 501, e.id);

    // Rotten Tomatoes Review Digest Article
    const outletReview: TradeOutlet = pick(['variety', 'indiewire', 'hollywood_reporter'] as const, h);
    candidates.push({
      priority: critic >= 80 ? 84 : 72,
      article: {
        id: `trade-review-${e.id}`,
        outlet: outletReview,
        outletName: OUTLET_NAMES[outletReview],
        kind: 'review',
        headline: critic >= 82
          ? `CRITICAL RAVES: Critics are calling '${title}' the film of the year; leads Rotten Tomatoes at ${rt.tomatometer}%`
          : `CRITICS CONSENSUS: '${title}' debuts at ${rt.tomatometer}% on Rotten Tomatoes (${rt.badge.replace('_', ' ')})`,
        byline: pick(BYLINES[outletReview], h),
        snippet: rt.consensus,
        isRumor: false,
        year,
        quarter: e.t % 4 + 1,
        filmId,
        personIds: [leadId, dirId].filter((x) => x >= 0),
        rtSummary: rt,
      },
    });

    // Runaway Box Office Hit
    if (gross >= 350 || (roi >= 2.4 && budget >= 25)) {
      const outletBO: TradeOutlet = pick(['deadline', 'variety'] as const, h >>> 2);
      candidates.push({
        priority: 95,
        article: {
          id: `trade-bo-hit-${e.id}`,
          outlet: outletBO,
          outletName: OUTLET_NAMES[outletBO],
          kind: 'box_office',
          headline: `BOX OFFICE BOFFO: '${title}' is a runaway hit, demolishing projections with spectacular $${Math.round(gross)}M global haul`,
          byline: pick(BYLINES[outletBO], h >>> 2),
          snippet: `Propelled by sensational word-of-mouth and star power from ${leadName}, the ${sName} feature has become the definitive theatrical event of the year, posting a stunning ${Math.round(roi * 10) / 10}x return on investment.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: [leadId, dirId].filter((x) => x >= 0),
        },
      });
    }

    // Sleeper Indie Hit
    if (kind === 0 && sizeWord(budget) === null && roi >= 3.0 && gross >= 20) {
      candidates.push({
        priority: 88,
        article: {
          id: `trade-indie-hit-${e.id}`,
          outlet: 'indiewire',
          outletName: OUTLET_NAMES.indiewire,
          kind: 'box_office',
          headline: `INDIE SENSATION: How '${title}' turned a modest ${money(budget)} budget into a $${Math.round(gross)}M phenomenon`,
          byline: pick(BYLINES.indiewire, h >>> 3),
          snippet: `In an era dominated by tentpoles, ${dirName}'s handcrafted vision caught fire with moviegoers, proving that authentic artistic conviction still generates staggering commercial dividends.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: [leadId, dirId].filter((x) => x >= 0),
        },
      });
    }

    // Colossal Box Office Flop
    if (budget >= 45 && roi < 0.85) {
      const outletFlop: TradeOutlet = pick(['variety', 'hollywood_reporter', 'puck'] as const, h >>> 4);
      candidates.push({
        priority: 90,
        article: {
          id: `trade-bo-flop-${e.id}`,
          outlet: outletFlop,
          outletName: OUTLET_NAMES[outletFlop],
          kind: 'box_office',
          headline: `BOX OFFICE AUTOPSY: What went wrong with '${title}'s disastrous $${Math.round(gross)}M theatrical bow`,
          byline: pick(BYLINES[outletFlop], h >>> 4),
          snippet: `Wall Street analysts and studio rivals are tallying massive write-downs as ${sName}'s lavish ${money(budget)} investment sputtered at multiplexes, sparking internal recriminations.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: [leadId, dirId].filter((x) => x >= 0),
        },
      });
    }
  }

  // 2. Creative Fallout & Disowning (Alan Smithee)
  for (const e of thisYearEvents) {
    if (e.kind === 'edit_cut') {
      const d = e.data;
      const filmId = num(d.film);
      const title = titled(filmId);
      const h = hashKey(seed, 601, e.id);
      if (d.disowned) {
        candidates.push({
          priority: 100,
          article: {
            id: `trade-disowned-${e.id}`,
            outlet: 'hollywood_reporter',
            outletName: OUTLET_NAMES.hollywood_reporter,
            kind: 'fallout',
            headline: `Creative fallout: director disowns '${title}' under Alan Smithee pseudonym following bitter post-production war`,
            byline: pick(BYLINES.hollywood_reporter, h),
            snippet: `In an extraordinary public rebuke, the filmmaker demanded their name be stripped from '${title}', citing ruthless studio tampering and an unauthorized commercial recut following disastrous test screenings.`,
            isRumor: false,
            year,
            quarter: e.t % 4 + 1,
            filmId,
            personIds: e.actors,
          },
        });
      } else if (d.choice === 'contest_cut') {
        candidates.push({
          priority: 78,
          article: {
            id: `trade-contest-cut-${e.id}`,
            outlet: 'deadline',
            outletName: OUTLET_NAMES.deadline,
            kind: 'scoop',
            headline: `EDIT SUITE SHOWDOWN: Director fights studio brass over final cut on '${title}'`,
            byline: pick(BYLINES.deadline, h),
            snippet: `Sources report fierce negotiations between the filmmaker and executives following mixed test screening reactions (score: ${Math.round(num(d.testScore))}), with the director standing firm against mandated trims.`,
            isRumor: false,
            year,
            quarter: e.t % 4 + 1,
            filmId,
            personIds: e.actors,
          },
        });
      }
    }
  }

  // 3. Festival Premieres & Ovations
  for (const e of thisYearEvents) {
    if (e.kind === 'festival_premiere') {
      const d = e.data;
      const filmId = num(d.film);
      const title = titled(filmId);
      const fest = festivalName(d.festival).toUpperCase();
      const buzz = festivalBuzzWord(num(d.buzz));
      const h = hashKey(seed, 701, e.id);
      // A film with no buzz only premiered because a buyer picked it up: no ovation to report.
      const ovationMin = buzz === 'furious' ? 9 : buzz === 'strong' ? 6 : buzz === 'warm' ? 3 : 1;
      const cheered = num(d.buzz) > 0;

      candidates.push({
        priority: buzz === 'furious' ? 88 : cheered ? 75 : 55,
        article: {
          id: `trade-festival-${e.id}`,
          outlet: 'indiewire',
          outletName: OUTLET_NAMES.indiewire,
          kind: 'festival',
          headline: cheered ? `${fest} DISPATCH: '${title}' draws a ${buzz} ${ovationMin}-minute standing ovation` : `${fest} DISPATCH: quiet premiere for '${title}', but a buyer bites`,
          byline: pick(BYLINES.indiewire, h),
          snippet: cheered
            ? `${buzz === 'furious' || buzz === 'strong' ? `${fest} attendees erupted in applause` : `${fest} gave a ${buzz} welcome`} as '${title}' made its world premiere.${d.acquired ? ' Buyers started a bidding war before the lights came up.' : ''}`
            : `'${title}' played to a quiet room at ${fest}. A distributor picked it up anyway.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: e.actors,
        },
      });
    }
  }

  // 3b. Rediscovered: a flop that found its audience years late (part-09 §9.9, game/cult.ts)
  for (const e of thisYearEvents) {
    if (e.kind !== 'reappraised') continue;
    const d = e.data;
    const filmId = num(d.film);
    const title = titled(filmId);
    const years = num(d.years);
    const released = num(d.released);
    const h = hashKey(seed, 709, e.id);
    const face = e.actors[0];
    const who = face !== undefined ? personName(seed, face) : null;
    const headlines = [
      `They're showing it at midnight now: how '${title}' found its audience ${years} years late`,
      `'${title}' flopped in ${released}. Now it's the film everyone says they saw`,
      `The second life of '${title}'`,
    ];
    const snippets = [
      `Nobody went in ${released}. Revival houses are selling out its screenings, and the people who made it are taking calls again.`,
      `The studio wrote it off. ${years} years on, a generation that found it at home is quoting it back${who ? ` to ${who}` : ''}.`,
      `It opened to empty rooms and closed in weeks. The reappraisal has been building for years, and this year it arrived.`,
    ];
    candidates.push({
      priority: 82,
      article: {
        id: `trade-retrospective-${e.id}`,
        outlet: 'puck',
        outletName: OUTLET_NAMES.puck,
        kind: 'retrospective',
        headline: pick(headlines, h),
        byline: pick(BYLINES.puck, h >>> 3),
        snippet: pick(snippets, h >>> 5),
        isRumor: false,
        year,
        quarter: e.t % 4 + 1,
        filmId,
        personIds: e.actors,
      },
    });
  }

  // 4. Awards Season, Wins & Category Fraud Scandals
  for (const e of thisYearEvents) {
    if (e.kind === 'won') {
      const d = e.data;
      const winnerId = e.actors[0] ?? 0;
      const winnerName = personName(seed, winnerId);
      const filmId = num(d.film);
      const title = titled(filmId);
      const cat = String(d.category ?? 'acting');
      const h = hashKey(seed, 801, e.id);

      candidates.push({
        priority: 92,
        article: {
          id: `trade-awards-win-${e.id}`,
          outlet: 'variety',
          outletName: OUTLET_NAMES.variety,
          kind: 'awards',
          headline: `AWARDS TRIUMPH: ${winnerName} wins best ${cat} performance for '${title}'`,
          byline: pick(BYLINES.variety, h),
          snippet: `Capping off a dominant awards season run, ${winnerName} took home top honors for their transformative turn in '${title}', delivering a stirring speech honoring the production crew.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: [winnerId],
        },
      });
    }

    if (e.kind === 'campaign' && e.data.caught) {
      const filmId = num(e.data.film);
      const title = titled(filmId);
      const pId = e.actors[0] ?? 0;
      const pName = personName(seed, pId);
      const h = hashKey(seed, 851, e.id);

      candidates.push({
        priority: 86,
        article: {
          id: `trade-awards-scandal-${e.id}`,
          outlet: 'variety',
          outletName: OUTLET_NAMES.variety,
          kind: 'awards',
          headline: `AWARDS SCANDAL: The trades call out category fraud in ${pName}'s aggressive '${title}' campaign`,
          byline: pick(BYLINES.variety, h),
          snippet: `Voters across town are pushing back against the blatant supporting-category positioning for ${pName}, with anonymous academy members labeling the move an affront to the spirit of the race.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: [pId],
        },
      });
    }
  }

  // 5. Franchise Holdouts & Recasting
  for (const e of thisYearEvents) {
    if (e.kind === 'holdout' && e.data.held) {
      const d = e.data;
      const filmId = num(d.film);
      const title = titled(filmId);
      const pId = e.actors[0] ?? 0;
      const pName = personName(seed, pId);
      const h = hashKey(seed, 901, e.id);

      if (d.result === 'recast') {
        const tookId = num(d.tookIt);
        const tookName = tookId >= 0 ? personName(seed, tookId) : 'a newcomer';
        candidates.push({
          priority: 89,
          article: {
            id: `trade-recast-${e.id}`,
            outlet: 'deadline',
            outletName: OUTLET_NAMES.deadline,
            kind: 'fallout',
            headline: `RECAST BOMBSHELL: Studio calls ${pName}'s bluff on '${title}', taps ${tookName} to replace star`,
            byline: pick(BYLINES.deadline, h),
            snippet: `In a stunning power move, franchise producers walked away from acrimonious salary negotiations with ${pName}, immediately signing ${tookName} to step into the role.`,
            isRumor: false,
            year,
            quarter: e.t % 4 + 1,
            filmId,
            personIds: [pId, tookId].filter((x) => x >= 0),
          },
        });
      } else if (d.result === 'paid') {
        candidates.push({
          priority: 81,
          article: {
            id: `trade-holdout-paid-${e.id}`,
            outlet: 'deadline',
            outletName: OUTLET_NAMES.deadline,
            kind: 'scoop',
            headline: `PAYDAY VICTORY: ${pName} scores massive quote bump on '${title}' following high-stakes holdout`,
            byline: pick(BYLINES.deadline, h),
            snippet: `Producers blinked after weeks of tense brinkmanship, locking in substantial upfront increases and profit participations to keep ${pName} attached to the flagship franchise.`,
            isRumor: false,
            year,
            quarter: e.t % 4 + 1,
            filmId,
            personIds: [pId],
          },
        });
      }
    }
  }

  // 6. Directing Attachments & Pitch Deals
  for (const e of thisYearEvents) {
    if (e.kind === 'pitched' && e.data.success) {
      const d = e.data;
      const dirId = e.actors[0] ?? 0;
      const dirName = personName(seed, dirId);
      const filmId = num(d.film);
      const title = filmId >= 0 ? titled(filmId) : 'an untitled project';
      const sName = typeof d.studio === 'number' ? studioName(seed, num(d.studio)) : 'a major studio';
      const h = hashKey(seed, 951, e.id);

      candidates.push({
        priority: 73,
        article: {
          id: `trade-pitch-win-${e.id}`,
          outlet: 'deadline',
          outletName: OUTLET_NAMES.deadline,
          kind: 'scoop',
          headline: `EXCLUSIVE: ${dirName} sets up '${title}' at ${sName} in competitive pitch auction`,
          byline: pick(BYLINES.deadline, h),
          snippet: `Following a multi-studio bidding frenzy across town, ${sName} emerged victorious to back ${dirName}'s ambitious new production with full theatrical backing.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: [dirId],
        },
      });
    }
  }

  // 7. Industry Eras & Obituaries
  for (const e of thisYearEvents) {
    if (e.kind === 'era') {
      const d = e.data;
      const rose = GENRE_WORDS[GENRES[num(d.rose)] ?? 'drama'] ?? 'drama';
      const fell = GENRE_WORDS[GENRES[num(d.fell)] ?? 'drama'] ?? 'drama';
      const h = hashKey(seed, 971, e.id);

      candidates.push({
        priority: 70,
        article: {
          id: `trade-era-${e.id}`,
          outlet: 'variety',
          outletName: OUTLET_NAMES.variety,
          kind: 'scoop',
          headline: `The industry has turned: Hollywood pours capital into ${rose} as ${fell} falls out of favor`,
          byline: pick(BYLINES.variety, h),
          snippet: `Major studio heads are radically overhauling their slates, greenlighting an avalanche of ${rose} projects while systematically canceling development on ${fell} titles.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          personIds: [],
        },
      });
    }

    if (e.kind === 'studio_bankrupt') {
      const sName = studioName(seed, num(e.data.studio));
      const h = hashKey(seed, 977, e.id);
      candidates.push({
        // A studio going under is front-page news in any year, above a hit.
        priority: 90,
        article: {
          id: `trade-bankrupt-${e.id}`,
          outlet: 'variety',
          outletName: OUTLET_NAMES.variety,
          kind: 'scoop',
          headline: `${sName} closes its doors as lenders seize its film library`,
          byline: pick(BYLINES.variety, h),
          snippet: `With $${Math.round(num(e.data.debt))}M owed and nothing left to borrow against, ${sName}'s creditors take its back catalogue and write off the rest. Its unmade films fall through, and the lot goes dark.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          personIds: [],
        },
      });
    }

    if (e.kind === 'died' && (num(e.data.wins) > 0 || num(e.data.credits) >= 30)) {
      const pId = e.actors[0] ?? 0;
      const pName = personName(seed, pId);
      const age = num(e.data.age);
      const h = hashKey(seed, 991, e.id);

      candidates.push({
        priority: 85,
        article: {
          id: `trade-obit-${e.id}`,
          outlet: 'variety',
          outletName: OUTLET_NAMES.variety,
          kind: 'scoop',
          headline: `${pName} has died, aged ${age}; industry remembers an uncompromising screen presence`,
          byline: pick(BYLINES.variety, h),
          snippet: `Hollywood is in mourning today following the passing of ${pName}, whose singular body of work spanned ${num(e.data.credits)} films and defined a generation of filmmaking.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          personIds: [pId],
        },
      });
    }
  }

  // 8. Relationship-Driven Rumors, Dramas, Feuds, Romances & Blind Items
  // Source A: Pure Event Signals (On-set moments, clashes, method acting, director jail)
  for (const e of thisYearEvents) {
    // Method Acting On-Set Drama
    if (e.kind === 'moment' && (e.data.choice === 'live_it' || e.data.choice === 'take_scene')) {
      const actorId = e.actors[0] ?? 0;
      const actorName = personName(seed, actorId);
      const filmId = num(e.data.film);
      const title = titled(filmId);
      const h = hashKey(seed, 1051, e.id);

      candidates.push({
        priority: 83,
        article: {
          id: `trade-rumor-method-${e.id}`,
          outlet: 'puck',
          outletName: OUTLET_NAMES.puck,
          kind: 'rumor',
          headline: `WHISPERS FROM SET: Crew members describe extreme friction over ${actorName}'s relentless method immersion on '${title}'`,
          byline: pick(BYLINES.puck, h),
          snippet: `Soundstage insiders report that ${actorName} refused to break character or interact with co-stars between takes, creating a fiercely strained atmosphere throughout the shoot.`,
          isRumor: true,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: [actorId],
        },
      });
    }

    // Director Jail Whispers
    if (
      (e.kind === 'studio_expectation' && e.data.inJail) ||
      (e.kind === 'pitched' && e.data.reason === 'director_jail')
    ) {
      const dirId = e.actors[0] ?? 0;
      const dirName = personName(seed, dirId);
      const h = hashKey(seed, 1101, e.id);

      candidates.push({
        priority: 85,
        article: {
          id: `trade-rumor-jail-${e.id}`,
          outlet: 'puck',
          outletName: OUTLET_NAMES.puck,
          kind: 'rumor',
          headline: `DIRECTOR JAIL: Why Hollywood executive suites are quietly freezing out ${dirName}`,
          byline: pick(BYLINES.puck, h),
          snippet: `Town insiders confirm that following consecutive studio disputes and budget overruns, ${dirName} has been relegated to the penalty box, with agencies struggling to secure meetings at the majors.`,
          isRumor: true,
          year,
          quarter: e.t % 4 + 1,
          personIds: [dirId],
        },
      });
    }

    // Role Rivalry / Stealing Roles
    if (e.kind === 'passed_role' && num(e.data.tookIt) >= 0) {
      const passedId = e.actors[0] ?? 0;
      const tookId = num(e.data.tookIt);
      const filmId = num(e.data.film);
      const title = titled(filmId);
      const passedName = personName(seed, passedId);
      const tookName = personName(seed, tookId);
      const h = hashKey(seed, 1151, e.id);

      candidates.push({
        priority: 76,
        article: {
          id: `trade-rumor-rivalry-${e.id}`,
          outlet: 'hollywood_reporter',
          outletName: OUTLET_NAMES.hollywood_reporter,
          kind: 'scoop',
          headline: `THE ROAD NOT TAKEN: Inside the role ${passedName} passed on in '${title}' that handed ${tookName} their big break`,
          byline: pick(BYLINES.hollywood_reporter, h),
          snippet: `Industry insiders are buzzing over how ${passedName}'s hesitation cleared the runway for ${tookName} to swoop in, creating one of the town's most talked-about career rivalries.`,
          isRumor: false,
          year,
          quarter: e.t % 4 + 1,
          filmId,
          personIds: [passedId, tookId],
        },
      });
    }
  }

  // Source B: Contacts edges (Co-star feuds, romances, and blind items)
  if (tables?.edges) {
    const eReader = tables.edges;
    // Walk released films in this year to check co-star pairs
    for (const e of thisYearEvents) {
      if (e.kind !== 'released') continue;
      const d = e.data;
      const filmId = num(d.film);
      const title = titled(filmId);
      const cast = (d.cast as readonly (readonly number[])[]) ?? [];

      for (let i = 0; i < cast.length; i++) {
        for (let j = i + 1; j < cast.length; j++) {
          const actorA = cast[i]?.[0] as number;
          const actorB = cast[j]?.[0] as number;
          if (actorA < 0 || actorB < 0) continue;

          const slot = slotOf(eReader, actorA, actorB);
          if (slot < 0) continue;

          const clash = eReader.get('clash', slot);
          const aff = eReader.get('aff', slot);
          const h = hashKey(seed, 1201, filmId + actorA * 31 + actorB);

          // On-set Co-star Feud Rumor
          if (clash > 0 || aff <= -12) {
            const pA = personName(seed, actorA);
            const pB = personName(seed, actorB);
            candidates.push({
              priority: 84,
              article: {
                id: `trade-feud-${filmId}-${actorA}-${actorB}`,
                outlet: 'puck',
                outletName: OUTLET_NAMES.puck,
                kind: 'rumor',
                headline: `FROSTY ON SET: Sources report toxic tension between '${title}' co-stars ${pA} and ${pB}`,
                byline: pick(BYLINES.puck, h),
                snippet: `Witnesses on the set of '${title}' reveal that ${pA} and ${pB} barely spoke outside of cameras rolling, with call sheets and trailer allocations carefully rearranged to prevent collisions.`,
                isRumor: true,
                year,
                quarter: e.t % 4 + 1,
                filmId,
                personIds: [actorA, actorB],
              },
            });
          }

          // Secret Romance / Sizzling Chemistry
          if (aff >= 35 && clash === 0) {
            const pA = personName(seed, actorA);
            const pB = personName(seed, actorB);
            const isBlindItem = (h % 2) === 0;

            if (isBlindItem) {
              candidates.push({
                priority: 80,
                article: {
                  id: `trade-blind-romance-${filmId}-${actorA}-${actorB}`,
                  outlet: 'puck',
                  outletName: OUTLET_NAMES.puck,
                  kind: 'blind_item',
                  headline: `BLIND ITEM: Which co-stars from this year's hottest picture took their sizzling screen chemistry way past wrap?`,
                  byline: pick(BYLINES.puck, h >>> 3),
                  snippet: `Crew members on a major release this year are whispering about two lead co-stars whose on-screen heat spilled into late-night hotel visits and covert dinners long after the production wrapped.`,
                  isRumor: true,
                  year,
                  quarter: e.t % 4 + 1,
                  filmId,
                  personIds: [actorA, actorB],
                },
              });
            } else {
              candidates.push({
                priority: 79,
                article: {
                  id: `trade-romance-${filmId}-${actorA}-${actorB}`,
                  outlet: 'puck',
                  outletName: OUTLET_NAMES.puck,
                  kind: 'rumor',
                  headline: `OFF-SCREEN SPARKS: Romance rumors swirl around '${title}' co-stars ${pA} and ${pB}`,
                  byline: pick(BYLINES.puck, h >>> 3),
                  snippet: `Gossip columns are ablaze after ${pA} and ${pB} were photographed dining intimately in London during promotional stops for '${title}', fueling widespread speculation of an off-screen romance.`,
                  isRumor: true,
                  year,
                  quarter: e.t % 4 + 1,
                  filmId,
                  personIds: [actorA, actorB],
                },
              });
            }
          }
        }
      }
    }
  }

  // Deduplicate and Sort
  // Sort descending by priority, with deterministic pseudo-random tie-breaking
  const seenIds = new Set<string>();
  const uniqueCandidates: CandidateStory[] = [];
  for (const c of candidates) {
    if (seenIds.has(c.article.id)) continue;
    seenIds.add(c.article.id);
    uniqueCandidates.push(c);
  }

  uniqueCandidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.article.id.localeCompare(b.article.id);
  });

  return uniqueCandidates.slice(0, limit).map((c) => c.article);
}

// ---- The Trades String Array Export (Backward Compatible) ---------------------------------------

export function trades(
  log: EventLog,
  seed: number,
  year: number,
  tables?: TradeContextTables,
): string[] {
  const articles = tradeArticles(log, seed, year, tables, 12);
  return articles.map((a) => {
    const prefix = `[${a.outletName}]`;
    return `${prefix} ${a.headline}`;
  });
}
