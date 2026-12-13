/**
 * The story brief (design part-11 §11.9 career reads, §12.1: the story layer reads the log, never the simulation):
 * everything a narrator needs to tell one year of a life as a chapter, as plain facts. It holds no prose of its
 * own beyond the sentences the game already writes (news lines, the year card, the filmography's "what it did");
 * the numbers stay numbers, each beside the word the game uses for it, so a narrator can be exact about the facts
 * and free about how they are told. narrator/ turns a brief into a chapter; the MCP play server hands it to Claude.
 *
 * Nothing here decides anything. A narrator may invent a room, the weather, what was said over lunch, but every
 * outcome in a chapter (a film's reception, an award, a death, money) has to be one this brief states.
 */
import { personName } from '../core/names.ts';
import { AMBITION_NAMES, type Ambition } from '../actor/ambition.ts';
import {
  breakout, comebacks, filmography, milestones, news, rivals, timeline, typecastYear, yearCard,
  type CreditFact, type FilmRow, type History, type Moment, type NewsLine, type YearCard,
} from './history.ts';
import { yearOfQ } from './words.ts';

export const BRIEF_FORMAT = 'callback-story-brief';

/** A score the game measured, beside the word the game uses for it. */
export interface Scored { readonly score: number; readonly word: string }

export interface BriefFilm {
  readonly title: string;
  readonly year: number;
  /** What you did on it, in the filmography's words ("lead", "director and supporting"). */
  readonly part: string;
  readonly kind: string;
  readonly genre: string;
  readonly animated: boolean;
  readonly director: string;
  readonly writer: string | null;
  readonly costars: readonly string[];
  readonly studio: string | null;
  readonly budgetM: number;
  /** What you were paid for it, $M; 0 for a film you were not paid on. */
  readonly feeM: number;
  readonly critics: Scored;
  readonly audience: Scored;
  readonly grossM: number;
  /** Return on its cost: 1 is breaking even. */
  readonly roi: number;
  readonly boxOffice: string;
  readonly awards: readonly string[];
  /** The game's own line on what it did for you, when it has one. */
  readonly whatItDid: string | null;
  /** How your own work in it read: the notices the critics gave the performance, and how good it was. Null when you were not in front of the camera. */
  readonly yourWork: { readonly notices: number; readonly performance: number } | null;
  /** The year the town went back to it and called it a classic, when it did (part-09 §9.9). */
  readonly rediscovered: number | null;
}

export interface BriefPerson {
  readonly name: string;
  readonly role: string;
  readonly age: number;
  readonly alive: boolean;
  /** How they stand with you, in the game's words ("a friend", "a rival", "family"). */
  readonly relation: string;
  readonly met: string;
  readonly filmsTogether: number;
  /** Where they stand in the town ("a working name", "a star"). */
  readonly standing: string;
  /** Why they are in this chapter. */
  readonly why: string;
  /** The record's read of them as they are now, for a narrator to give them a voice that fits; null for a past year, which the record cannot read back. */
  readonly sketch: PersonSketch | null;
}

/** What the numbers say about a person, in words a narrator can write a character from. */
export interface PersonSketch {
  /** Where their career is heading: "on the way up", "cooling", "holding steady". */
  readonly trajectory: string;
  /** Two or three traits the record shows ("young", "respected for the work", "hungry"). */
  readonly manner: readonly string[];
  /** Their record in a line: credits and honours. */
  readonly record: string;
}

/** The numbers a sketch reads. */
export interface SketchFacts {
  readonly age: number; readonly heat: number; readonly heatLast: number; readonly prestige: number; readonly notoriety: number;
  readonly affection: number; readonly craft: number; readonly drive: number; readonly credits: number; readonly noms: number; readonly wins: number;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n === 0 ? 'no' : n} ${n === 1 ? one : many}`;

/**
 * A person in words (§12.3 readings applied to anyone): the same meters the town reads for the player, read for a
 * character. Pure, so a test can hold every threshold; the order of the traits is the order of how strongly the
 * record shows them, and at most three are kept, because a character is a few strong lines, not a list.
 */
export function sketchPerson(f: SketchFacts): PersonSketch {
  const moved = f.heat - f.heatLast;
  const trajectory = moved >= 4 ? 'on the way up' : moved <= -4 ? 'cooling' : 'holding steady';
  const traits: [number, string][] = [];
  if (f.age < 30) traits.push([30 - f.age, 'young']);
  if (f.age >= 60) traits.push([f.age - 55, 'a veteran']);
  if (f.craft >= 70) traits.push([f.craft - 60, 'respected for the work']);
  if (f.craft <= 35) traits.push([45 - f.craft, 'not much of a craftsperson']);
  if (f.notoriety >= 55) traits.push([f.notoriety - 45, 'trailed by gossip']);
  if (f.prestige - f.heat >= 15) traits.push([f.prestige - f.heat, 'taken more seriously than they are famous']);
  if (f.heat - f.prestige >= 15) traits.push([f.heat - f.prestige, 'more famous than they are taken seriously']);
  if (f.affection >= 65) traits.push([f.affection - 55, 'liked by audiences']);
  if (f.drive >= 70) traits.push([f.drive - 60, 'hungry']);
  if (f.drive <= 35) traits.push([45 - f.drive, 'coasting']);
  if (f.wins >= 2) traits.push([10 * f.wins, 'decorated']);
  traits.sort((a, b) => b[0] - a[0]);
  const record = `${plural(f.credits, 'credit')}, ${plural(f.noms, 'nomination')}, ${plural(f.wins, 'win')}`;
  return { trajectory, manner: traits.slice(0, 3).map((t) => t[1]), record };
}

/** A shape the year gave the career, read from the record (§12.3 readings): a breakout, a comeback, a slump. */
export interface BriefArc { readonly kind: string; readonly text: string }

export interface StoryBrief {
  readonly format: typeof BRIEF_FORMAT;
  readonly v: 1;
  readonly year: number;
  /** Which year of the career this is, from 1. */
  readonly chapter: number;
  readonly protagonist: {
    readonly name: string;
    readonly age: number;
    readonly born: number;
    readonly background: string;
    readonly ambition: { readonly name: string; readonly progress: string };
    readonly persona: string;
    readonly standing: { readonly band: string; readonly heat: number; readonly prestige: number; readonly affection: number; readonly notoriety: number };
    readonly money: { readonly words: string; readonly cashM: number; readonly debtM: number; readonly lifestyle: string };
    readonly drive: string;
    readonly agent: string | null;
    readonly honours: { readonly nominations: number; readonly wins: number };
    readonly credits: number;
  };
  /** The game's own end-of-year card, when the year is over. */
  readonly yearCard: YearCard | null;
  /** What happened, in order, as the game's news sentences: the spine of the chapter. */
  readonly beats: readonly NewsLine[];
  readonly films: readonly BriefFilm[];
  readonly people: readonly BriefPerson[];
  readonly arcs: readonly BriefArc[];
  readonly world: {
    readonly era: string | null;
    readonly hotGenres: readonly string[];
    readonly coldGenres: readonly string[];
    /** What the trades ran this year: headlines and their first lines, by outlet. Gossip is marked as rumour. */
    readonly trades: readonly { readonly outlet: string; readonly headline: string; readonly snippet: string; readonly rumor: boolean }[];
  };
  /** The career so far, before this year: the timeline's moments, newest last. */
  readonly earlier: readonly Moment[];
  /** True when the life ended this year. */
  readonly ended: boolean;
  readonly endReason: string | null;
}

/** The facts the game holds outside the log, handed in by game/game.ts. */
export interface BriefContext {
  readonly ambition: Ambition;
  readonly protagonist: StoryBrief['protagonist'];
  readonly people: readonly BriefPerson[];
  readonly world: StoryBrief['world'];
  readonly collaboratorDeaths: readonly { year: number; who: number }[];
  readonly ended: boolean;
  readonly endReason: string | null;
}

/** One year's films, with their numbers and the filmography's words for them. */
export function filmsOfYear(h: History, year: number): BriefFilm[] {
  const rows = filmography(h);
  return h.credits.flatMap((c: CreditFact, k): BriefFilm[] => {
    if (c.year !== year) return [];
    const row = rows[k] as FilmRow;
    return [{
      title: c.title, year: c.year, part: row.part, kind: row.kind, genre: row.genre, animated: c.animated, director: row.director,
      writer: row.writer, costars: row.costars, studio: c.studioName, budgetM: c.budget, feeM: Math.round(c.fee * 1000) / 1000,
      critics: { score: Math.round(c.critic), word: row.reviews }, audience: { score: Math.round(c.audience), word: row.audience },
      grossM: Math.round(c.gross * 10) / 10, roi: Math.round(c.roi * 100) / 100, boxOffice: row.boxOffice, awards: row.awards, whatItDid: row.whatItDid,
      yourWork: c.acting ? { notices: Math.round(c.notices), performance: Math.round(c.performance) } : null,
      rediscovered: row.rediscovered,
    }];
  });
}

/** The shapes this year gave the career, from the readings the game already makes (§12.3). */
export function arcsOfYear(h: History, year: number, ambition: Ambition): BriefArc[] {
  const out = [...firstsOfYear(h, year), ...fortunesOfYear(h, year)];
  for (const r of rivals(h)) {
    const clashedNow = h.events.some((e) => yearOfQ(e.t) === year && ((e.kind === 'nominated' || e.kind === 'won') && e.actors.includes(r) || (e.kind === 'passed_role' && e.data.tookIt === r)));
    if (clashedNow) out.push({ kind: 'rivalry', text: `${personName(h.seed, r)} is a rival now: their paths keep crossing.` });
  }
  for (const m of milestones(h, ambition)) if (m.year === year) out.push({ kind: 'milestone', text: `${AMBITION_NAMES[ambition]}: ${m.text}` });
  return out;
}

/** The career's firsts that fell in this year: first credit, breakout, typecasting, first lead, first film directed. */
function firstsOfYear(h: History, year: number): BriefArc[] {
  const out: BriefArc[] = [];
  const mine = h.credits.filter((c) => c.year === year);
  const before = h.credits.filter((c) => c.year < year);
  if (!before.length && mine.length) out.push({ kind: 'first_credit', text: `The first credit: ${mine[0]?.title}.` });
  const broke = breakout(h);
  if (broke?.year === year) out.push({ kind: 'breakout', text: `${broke.title} is the breakout: the town noticed.` });
  if (typecastYear(h) === year) out.push({ kind: 'typecast', text: 'This is the year the town decided what kind of actor this is.' });
  const firstLead = h.credits.find((c) => c.acting && c.billing === 0);
  if (firstLead?.year === year && firstLead !== h.credits[0]) out.push({ kind: 'first_lead', text: `The first lead: ${firstLead.title}.` });
  const firstDirected = h.credits.find((c) => c.directing);
  if (firstDirected?.year === year) out.push({ kind: 'first_directed', text: `The first film as a director: ${firstDirected.title}.` });
  return out;
}

/** How the year went for the career's fortunes: comebacks, slumps, silences and old films found again. */
function fortunesOfYear(h: History, year: number): BriefArc[] {
  const out: BriefArc[] = [];
  const mine = h.credits.filter((c) => c.year === year);
  const before = h.credits.filter((c) => c.year < year);
  for (const c of comebacks(h)) if (c.year === year) out.push({ kind: 'comeback', text: `${c.title} is a comeback after years out in the cold.` });
  // A slump: the last three releases, this year's among them, all lost money.
  const recent = h.credits.filter((c) => c.year <= year).slice(-3);
  if (mine.length && recent.length === 3 && recent.every((c) => c.roi < 0.9)) out.push({ kind: 'slump', text: 'Three films in a row have lost money. People have started to say so.' });
  const silence = before.length > 0 && !mine.length && !h.credits.some((c) => c.year === year - 1);
  if (silence) out.push({ kind: 'quiet', text: 'Two years now without a film coming out.' });
  for (const f of filmography(h)) if (f.rediscovered === year) out.push({ kind: 'rediscovered', text: `${f.title}, a flop when it came out, has been rediscovered.` });
  return out;
}

const PARTS = ['the lead', 'a supporting part', 'a small part'];

/**
 * One year of a person's news as beats: the news's own sentences, read as from the year after so each is dated with
 * its year, plus the parts turned down, which the news leaves to the road not taken. Quiet quarters are left out.
 */
function beatsOfYear(h: History, year: number): NewsLine[] {
  const q0 = (year - yearOfQ(0)) * 4;
  const quarters = new Set([q0, q0 + 1, q0 + 2, q0 + 3]);
  const when = (q: number): string => `Q${(q % 4) + 1} ${year}`;
  const out = news(h, 0, Number.MAX_SAFE_INTEGER, q0, q0 + 4, '', quarters).filter((l) => l.when.endsWith(` ${year}`));
  for (const e of h.events) {
    if (e.kind !== 'passed_role' || e.actors[0] !== h.person || !quarters.has(e.t)) continue;
    const took = Number(e.data.tookIt);
    out.push({ when: when(e.t), kind: 'work', text: `You turned down ${PARTS[Number(e.data.billing)] ?? 'a part'} in ${h.titleOf(Number(e.data.film))}.${took >= 0 ? ` ${personName(h.seed, took)} took it.` : ''}`, lines: [] });
  }
  return out.map((l, k) => [l, k] as const).sort((a, b) => a[0].when.localeCompare(b[0].when) || a[1] - b[1]).map(([l]) => l);
}

/** The brief for one year of a life (default: the game passes the last finished year). */
export function storyBrief(h: History, year: number, ctx: BriefContext): StoryBrief {
  const beats = beatsOfYear(h, year);
  const debut = h.events.find((e) => e.kind === 'debut');
  const firstYear = debut ? yearOfQ(debut.t) : (h.credits[0]?.year ?? year);
  const earlier = timeline(h, ctx.ambition, ctx.collaboratorDeaths).filter((m) => m.year < year).slice(-14);
  return {
    format: BRIEF_FORMAT, v: 1, year, chapter: Math.max(1, year - firstYear + 1),
    protagonist: ctx.protagonist,
    yearCard: yearCard(h, ctx.ambition, year),
    beats, films: filmsOfYear(h, year), people: ctx.people, arcs: arcsOfYear(h, year, ctx.ambition), world: ctx.world,
    earlier, ended: ctx.ended, endReason: ctx.endReason,
  };
}
