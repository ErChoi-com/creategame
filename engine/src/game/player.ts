/**
 * The player's full-grain record (world-sim-plan §3.2 L0; open-calendar §3.1 inbox and stance,
 * §3.3 bookings with beats, §3.5 the Reckoning; part-11 §11.8 the obituary's inputs). Plain frozen
 * data; the player's numbers live in the people table like everyone else's.
 */
import type { Ambition } from '../actor/ambition.ts';
import type { WorldAction } from './actions.ts';

export type Stance = 'audition' | 'side' | 'low';

export const STANCES: Record<Stance, { label: string; detail: string }> = {
  audition: { label: 'Keep auditioning', detail: 'Applications go out every free quarter. Offers arrive in your inbox.' },
  side: { label: 'Take side work', detail: 'A play, a commercial, a day on set: small money, a little craft. You audition half as much.' },
  low: { label: 'Lie low', detail: 'Nothing goes out. You remember why you wanted this. The town forgets a little faster.' },
};

export type ItemKind = 'offers' | 'prep' | 'moment' | 'deal' | 'holdout' | 'awards' | 'agent' | 'favour';

/** Someone asking you something. Every item has a default if left unanswered (§3.1). */
export interface InboxItem {
  readonly id: string;
  readonly kind: ItemKind;
  readonly title: string;
  readonly body: string;
  readonly options: readonly WorldAction[];
  readonly defaultIndex: number;
  /** The quarter by which it must be answered; the default applies after that. */
  readonly deadline: number;
  readonly film?: number;
}

export interface Booking {
  readonly film: number;
  readonly castRow: number;
  readonly title: string;
  readonly start: number;
  readonly quarters: number;
  readonly directing: boolean;
  readonly momentsAsked: number;
  readonly prepAsked: boolean;
}

/** One credit, kept in full for the reveal and the obituary. Performance stays hidden until then. */
export interface Credit {
  readonly film: number;
  readonly title: string;
  readonly year: number;
  readonly genre: string;
  readonly kind: string;
  readonly billing: string;
  readonly type: string;
  readonly directing: boolean;
  readonly performance: number;
  readonly notices: number;
  readonly critic: number;
  readonly audience: number;
  readonly gross: number;
  readonly roi: number;
  readonly fee: number;
  readonly causes: readonly (readonly [string, string])[];
  readonly honours: readonly string[];
  readonly franchise: number;
  readonly installment: number;
  readonly directorPrestige: number;
}

/** A role you passed on, and who took it (part-10 §10.0, part-11 §11.8). */
export interface Passed {
  readonly film: number;
  readonly title: string;
  readonly year: number;
  readonly billing: string;
  readonly tookIt: number;
}

export interface News {
  readonly q: number;
  readonly kind: 'reveal' | 'milestone' | 'trades' | 'life' | 'agent' | 'money' | 'awards' | 'drive' | 'world' | 'quiet' | 'work';
  readonly text: string;
  readonly lines?: readonly (readonly [string, string])[];
}

export interface YearCard {
  readonly year: number;
  readonly age: number;
  readonly films: readonly string[];
  readonly standing: string;
  readonly movement: string;
  readonly money: string;
  readonly ambition: string;
  readonly drive: string;
  readonly extra: string | null;
  readonly prompts: number;
}

export interface PlayerState {
  readonly id: number;
  readonly name: string;
  readonly background: string;
  /** The scored ambition: picked at the start, or at the one refocus. */
  readonly ambition: Ambition;
  readonly refocusedAt: number | null;
  readonly stance: Stance;
  readonly inbox: readonly InboxItem[];
  readonly bookings: readonly Booking[];
  readonly credits: readonly Credit[];
  readonly passed: readonly Passed[];
  readonly milestones: readonly string[];
  readonly goodwill: Readonly<Record<number, number>>;
  readonly news: readonly News[];
  readonly years: readonly YearCard[];
  readonly promptsThisYear: number;
  readonly itemSeq: number;
  readonly lastAwards: readonly string[];
  readonly endedAt: number | null;
  readonly endReason: string | null;
  /** This year's awards campaign choice (set by answering the awards item). */
  readonly campaign: { readonly row: number; readonly spend: number; readonly fraud: boolean } | null;
  readonly lowQuarters: number;
  readonly lastAgentOffer: number;
  readonly awayYear: number;
  readonly secondLean: string;
}

export function newPlayerState(id: number, name: string, background: string, ambition: Ambition): PlayerState {
  return {
    id, name, background, ambition, refocusedAt: null, stance: 'audition', inbox: [], bookings: [], credits: [], passed: [],
    milestones: [], goodwill: {}, news: [], years: [], promptsThisYear: 0, itemSeq: 0, lastAwards: [], endedAt: null, endReason: null,
    campaign: null, lowQuarters: 0, lastAgentOffer: -99, awayYear: -1, secondLean: '',
  };
}
