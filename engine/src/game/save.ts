/**
 * design/open-calendar-redesign.md §12.2 — a save is the seed, a state snapshot and the event log,
 * as one JSON value. Tables are saved as base64 columns; inbox options (Action objects) are revived
 * through a registry keyed by each action's stable `key`, never by class name (a build may rename
 * classes).
 */
import { STUDIO_KINDS } from '../studio/studios.ts';
import { EventLog, type WorldEvent } from '../core/events.ts';
import { SPENDING_MIN } from '../life/money.ts';
import { fromBase64, Table } from '../core/store.ts';
import type { WorldAction } from './actions.ts';
import { ChooseCreativeInput, ChooseEditCut, ChoosePrep, ChooseScriptNote, CounterFee, DemandGrossPoints, HoldOut, PlayMoment, SelectShootStyle, SignAsIs, TakeFee, TakeMerchPoints, TakePoints, TradeFeeForCreativeApproval } from './beats.ts';
import { AcceptDirecting, CounterDirectingDeal, DeclineDirecting, NameCast, NegotiateFinalCut, OpenCasting, PassRole, TakeRole } from './market.ts';
import { RewriteScript } from './rewrite.ts';
import { LeaveOnSchedule, StayToFinish } from './production.ts';
import { DateRelease } from './release_dates.ts';
import { Campaign, FirePublicist, HirePublicist, NoAgent, SignAgent, standardAgentTerms } from './playeractions.ts';
import { LetStudioClose, RescueStudio } from './insolvency.ts';
import { KeepFilm, SellFilm } from './film_sale.ts';
import { NO_TEAM, type TeamState } from '../life/team.ts';
import { agencyKind } from '../leverage/agents.ts';
import { standingScore } from '../actor/standing.ts';
import { CAST, EDGES, FILMS, FRANCHISES, PEOPLE, STUDIOS, type World } from './world.ts';
import type { InboxItem, PlayerState } from './player.ts';
import { NO_TENDENCIES } from './tendencies.ts';
import { setCash, setFloor } from './cash.ts';
import { livingOf } from './identity.ts';
import { GENRES } from '../actor/persona.ts';

/** Every action that can sit in an inbox, by its `key` (test/game.test.ts checks these match). */
export const REVIVE: Record<string, object> = {
  take_role: TakeRole.prototype, pass_role: PassRole.prototype, prep: ChoosePrep.prototype, moment: PlayMoment.prototype,
  deal_fee: TakeFee.prototype, deal_points: TakePoints.prototype, deal_merch: TakeMerchPoints.prototype, deal_gross_points: DemandGrossPoints.prototype,
  deal_counter: CounterFee.prototype, deal_creative: TradeFeeForCreativeApproval.prototype,
  creative_input: ChooseCreativeInput.prototype, shoot_style: SelectShootStyle.prototype,
  script_note: ChooseScriptNote.prototype, edit_cut: ChooseEditCut.prototype, rewrite_script: RewriteScript.prototype,
  overrun_leave: LeaveOnSchedule.prototype, overrun_stay: StayToFinish.prototype, release_date: DateRelease.prototype,
  sign: SignAsIs.prototype, holdout: HoldOut.prototype,
  campaign: Campaign.prototype, sign_agent: SignAgent.prototype, no_agent: NoAgent.prototype,
  hire_publicist: HirePublicist.prototype, fire_publicist: FirePublicist.prototype,
  accept_directing: AcceptDirecting.prototype, counter_directing: CounterDirectingDeal.prototype,
  negotiate_final_cut: NegotiateFinalCut.prototype, decline_directing: DeclineDirecting.prototype,
  name_cast: NameCast.prototype, open_casting: OpenCasting.prototype,
  rescue_studio: RescueStudio.prototype, let_studio_close: LetStudioClose.prototype,
  sell_film: SellFilm.prototype, keep_film: KeepFilm.prototype,
};

export const SAVE_FORMAT = 'callback-save';
export const SAVE_VERSION = 1;

export interface SaveFile {
  readonly format: typeof SAVE_FORMAT;
  readonly v: number;
  readonly seed: number;
  readonly snapshot: Record<string, unknown>;
  readonly log: readonly WorldEvent[];
}

function plainAction(a: WorldAction): Record<string, unknown> {
  return { ...a };
}

function reviveAction(o: Record<string, unknown>): WorldAction {
  const proto = REVIVE[String(o.key)];
  if (!proto) throw new Error(`cannot load an action of kind ${String(o.key)}`);
  return Object.freeze(Object.assign(Object.create(proto), o)) as WorldAction;
}

/**
 * What a save contains, before it is encoded: the one list of it. `toSave` encodes this to JSON;
 * a host with a database (engine/node/gamedb.ts) writes the same parts row by row.
 */
/** A save from before the 2026-12-11 genres has demand for the first ten only: the new ones load at an even market (50). */
function withEveryGenre(heat: readonly number[]): number[] {
  return Array.from(GENRES, (_, g) => heat[g] ?? 50);
}

export function saveParts(w: World) {
  const player = { ...w.player, inbox: w.player.inbox.map((i) => ({ ...i, options: i.options.map(plainAction) })) };
  return {
    seed: w.seed, log: w.log,
    meta: { q: w.q, live: w.live, genreHeat: w.genreHeat, norms: w.norms, era: w.era, nextEraYear: w.nextEraYear, cursor: w.cursor, targets: w.targets, player },
    tables: { people: w.people, edges: w.edges, films: w.films, cast: w.cast, studios: w.studios, franchises: w.franchises },
  };
}

export function toSave(w: World): SaveFile {
  const { seed, log, meta, tables } = saveParts(w);
  return {
    format: SAVE_FORMAT, v: SAVE_VERSION, seed, log: log.toArray(),
    snapshot: { ...meta, ...Object.fromEntries(Object.entries(tables).map(([k, t]) => [k, t.snapshot()])) },
  };
}

type Snap = { count: number; cols: Record<string, string> };

/** Older saves can hold a spending amount below the minimum; a life never spends less than it. */
function clampPlayerSpending(people: Table<typeof PEOPLE>, id: number): Table<typeof PEOPLE> {
  if (id < 0 || people.get('floor', id) >= SPENDING_MIN) return people;
  const d = people.draft();
  setFloor({ people: d }, id, SPENDING_MIN);
  return d.seal();
}

/**
 * The team of a save. Saves from before the team existed have none, but a signed agent is still
 * a real agent: it becomes a standard-terms hire, so its cut is still paid.
 */
function teamFor(saved: { team?: TeamState; id: number }, people: Table<typeof PEOPLE>): TeamState {
  if (saved.team) return saved.team;
  const agent = people.get('agent', saved.id);
  if (agent < 0) return NO_TEAM;
  const standing = { heat: people.get('heat', agent), prestige: people.get('prestige', agent), affection: people.get('affection', agent), notoriety: people.get('notoriety', agent) };
  const quality = standingScore(standing);
  return { agent: { person: agent, terms: standardAgentTerms(agencyKind(quality)), quality }, publicist: null };
}

/** Saves from before any number of parts could be added hold `castN` as one byte. `extraPay` arrived with it. */
function wideCast(snap: Snap): Table<typeof FILMS> {
  if (snap.cols.extraPay !== undefined) return Table.restore(FILMS, snap);
  const narrow = Table.restore({ ...FILMS, castN: 'u8' as const }, snap);
  const d = Table.restore(FILMS, { count: snap.count, cols: { ...snap.cols, castN: '' } }).draft();
  for (let i = 0; i < snap.count; i++) d.set('castN', i, narrow.get('castN', i));
  return d.seal();
}

/** Saves from before a part could break type on a bit of its own hold cast `flags` as one byte. */
function castFor(snap: Snap): Table<typeof CAST> {
  if (fromBase64(snap.cols.flags ?? '').length >= 2 * snap.count) return Table.restore(CAST, snap);
  const narrow = Table.restore({ ...CAST, flags: 'u8' as const }, snap);
  const d = Table.restore(CAST, { count: snap.count, cols: { ...snap.cols, flags: '' } }).draft();
  for (let i = 0; i < snap.count; i++) d.set('flags', i, narrow.get('flags', i));
  return d.seal();
}

/** Saves from before writers existed: their films have no known writer (not person 0). */
function filmsFor(snap: Snap): Table<typeof FILMS> {
  const films = wideCast(snap);
  if (snap.cols.writer !== undefined) return films;
  const d = films.draft();
  for (let i = 0; i < films.count; i++) d.set('writer', i, -1);
  return d.seal();
}

/**
 * A save from before studio books (studio-economy-plan §6, "chosen during the build"): its studios' cash came from the
 * old yearly drift, so each starts again at its kind's starting cash, with no library yet.
 */
function studiosFor(snap: Snap): World['studios'] {
  const t = Table.restore(STUDIOS, snap);
  if (snap.cols.library !== undefined) return t;
  const studios = t.draft();
  const d = { studios, people: studios }; // only studio money moves here
  for (let st = 0; st < t.count; st++) setCash(d, 'studio', st, STUDIO_KINDS[t.get('kind', st)]?.startCash ?? 0);
  return studios.seal();
}

export function fromSave(s: SaveFile): World {
  if (s.format !== SAVE_FORMAT || s.v !== SAVE_VERSION) throw new Error('not a Callback save of this version');
  const x = s.snapshot as Record<string, unknown>;
  const saved = x.player as Omit<PlayerState, 'inbox'> & { inbox: (Omit<InboxItem, 'options'> & { options: Record<string, unknown>[] })[] };
  const people = clampPlayerSpending(Table.restore(PEOPLE, x.people as Snap), saved.id);
  const player: PlayerState = Object.freeze({
    ...saved, team: teamFor(saved, people), named: saved.named ?? [], directing: saved.directing ?? [],
    // Any count a save predates reads 0, not undefined.
    tendencies: { ...NO_TENDENCIES, ...saved.tendencies },
    inbox: saved.inbox.map((i) => Object.freeze({ ...i, options: i.options.map(reviveAction) })),
  });
  return Object.freeze({
    seed: s.seed, q: x.q as number, living: livingOf(people), live: x.live as number[], genreHeat: withEveryGenre(x.genreHeat as number[]), norms: (x.norms as World['norms'] | undefined) ?? null, era: x.era as number, nextEraYear: x.nextEraYear as number,
    cursor: x.cursor as World['cursor'], targets: { ...(x.targets as World['targets']), writers: (x.targets as Partial<World['targets']>).writers ?? Math.round((x.targets as World['targets']).directors * 4 / 3) }, player, log: EventLog.from(s.log),
    people, edges: Table.restore(EDGES, x.edges as Snap), films: filmsFor(x.films as Snap),
    cast: castFor(x.cast as Snap), studios: studiosFor(x.studios as Snap), franchises: Table.restore(FRANCHISES, x.franchises as Snap),
  });
}
