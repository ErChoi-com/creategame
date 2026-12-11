/**
 * The player's full-grain state (world-sim-plan §3.2 L0; open-calendar §3.1 inbox and stance,
 * §3.3 bookings with beats). State only: the player's history (credits, roles passed on, news,
 * year cards) is the event log (§12.2), read by the story layer. The player's numbers live in the
 * people table like everyone else's.
 */
import type { Ambition } from '../actor/ambition.ts';
import type { WorldAction } from './actions.ts';
import { NO_TEAM, type TeamState } from '../life/team.ts';
import { NO_TENDENCIES, type PlayerTendencies } from './tendencies.ts';

export type Stance = 'audition' | 'side' | 'low';

export const STANCES: Record<Stance, { label: string; detail: string }> = {
  audition: { label: 'Keep auditioning', detail: 'Applications go out every quarter, fewer while you’re working. Offers arrive in your inbox.' },
  side: { label: 'Take side work', detail: 'A play, a commercial, a day on set: small money, a little craft. You audition half as much.' },
  low: { label: 'Lie low', detail: 'Nothing goes out. You remember why you wanted this. The town forgets a little faster.' },
};

export type ItemKind = 'offers' | 'prep' | 'moment' | 'deal' | 'holdout' | 'awards' | 'agent' | 'directing' | 'shoot_style' | 'script_note' | 'edit_cut' | 'casting' | 'rewrite' | 'overrun' | 'release_date' | 'studio_rescue' | 'film_bids';

/** A studio's offer to direct a film you were not pitching (§14.7). */
export interface DirectingOffer {
  readonly film: number;
  readonly state: 'asked' | 'accepted' | 'declined';
  /** The year it was asked. A studio asks at most once a year (§14.7). */
  readonly year: number;
  /** The studio that asked, kept with the ask so its later answers read the right record (part-07 §7.13). Absent on old saves. */
  readonly studio?: number;
}

/** Someone asking you something. Every item has a default if left unanswered (§3.1). */
export interface InboxItem {
  readonly id: string;
  readonly kind: ItemKind;
  /** The facts the item is about, for the story layer to phrase. */
  readonly film: number;
  readonly about: string;
  readonly options: readonly WorldAction[];
  readonly defaultIndex: number;
  /** The quarter by which it must be answered; the default applies after that. */
  readonly deadline: number;
  /** The `asked` event in the log. */
  readonly event: number;
}

export interface Booking {
  readonly film: number;
  readonly castRow: number;
  readonly start: number;
  readonly quarters: number;
  readonly directing: boolean;
  readonly momentsAsked: number;
  /** Keys of the on-set moments already asked on this shoot, so none repeats. */
  readonly momentKeys?: readonly string[];
  readonly prepAsked: boolean;
  /** Log ids of the choices made on this booking: the release cites them as causes. */
  readonly events: readonly number[];
}

/** A part you named: whoever you name is asked, and the player is always a yes. */
export interface NamedCast {
  readonly film: number;
  readonly billing: number;
  readonly person: number;
  /** The salary you offered, in $M. Missing means the standard fee. */
  readonly salary?: number;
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
  /** Offer events by cast row, so a later take or pass can cite its offer. */
  readonly offers: Readonly<Record<number, number>>;
  readonly goodwill: Readonly<Record<number, number>>;
  readonly itemSeq: number;
  readonly endedAt: number | null;
  readonly endReason: string | null;
  /** This year's awards campaign choice (set by answering the awards item). */
  readonly campaign: { readonly row: number; readonly spend: number; readonly fraud: boolean } | null;
  readonly awayYear: number;
  /** The people you hired and what you pay them (life/team.ts). Older saves have none. */
  readonly team: TeamState;
  /** Parts you named for your own films, by film, billing slot and person (§14.3). Older saves have none. */
  readonly named: readonly NamedCast[];
  /** Studio offers to direct. Older saves have none. */
  readonly directing: readonly DirectingOffer[];
  /** Last year's money as it was settled at year end, in $M: earned, kept after team and tax, spent on living. */
  readonly lastYear: { readonly earned: number; readonly kept: number; readonly spent: number } | null;
  /** What the player actually does, learned from their own history (game/tendencies.ts): counts of animation, firing, rewrites, kills, late payments, budgets picked and companies flipped. 0 on old saves. */
  readonly tendencies: PlayerTendencies;
}

export function newPlayerState(id: number, name: string, background: string, ambition: Ambition): PlayerState {
  return {
    id, name, background, ambition, refocusedAt: null, stance: 'audition', inbox: [], bookings: [], offers: {}, goodwill: {},
    itemSeq: 0, endedAt: null, endReason: null, campaign: null, awayYear: -1, team: NO_TEAM, named: [], directing: [], lastYear: null,
    tendencies: NO_TENDENCIES,
  };
}
