/**
 * design/open-calendar-redesign.md §11.8 — a scripted UI-LIKE player, not an optimiser: it reads
 * only what the screens show (the Game facade's plain data), takes the best-looking offer on the
 * card, takes defaults, and uses the obvious actions. Its idea of "best-looking" follows what the
 * player wants, the way a person reads an offer card.
 */
import type { Ambition, ChoiceView, Game, InboxView } from '../src/game/index.ts';
import { FILM_FLAGS, FLAG, ROLE, STAGE } from '../src/game/world.ts';
import { quote, starPower } from '../src/actor/standing.ts';
import { rewriteTerms } from '../src/game/market.ts';

function offerScore(o: ChoiceView, ambition: Ambition): number {
  const t = `${o.label} ${o.detail}`;
  let s = o.label.includes('the lead') ? 3 : o.label.includes('supporting') ? 2 : 1;
  const fee = /pays \$([\d.]+)([MK])/.exec(o.cost);
  const money = fee ? Number(fee[1]) * (fee[2] === 'M' ? 1 : 0.001) : 0;
  s += Math.log10(money + 0.001);
  if (t.includes('script is strong')) s += 1;
  if (t.includes('script is a mess')) s -= 1;
  if (ambition === 'prize' || ambition === 'work') { if (t.includes('critics take seriously')) s += 1.5; if (t.includes('prestige picture')) s += 1; }
  if (ambition === 'fortune') s += Math.log10(money + 0.001);
  if (ambition === 'franchise' && (t.includes('franchise') || t.includes('tentpole') || t.includes('sequel'))) s += 2;
  if (ambition === 'voice' && (t.includes('an indie') || t.includes('critics take seriously'))) s += 1.5;
  if (ambition === 'run' && t.includes('TV season')) s += 1;
  return s;
}

/** Switches for experiments: a behaviour named here is turned off (directing, publicist, selfcast). */
export type Off = ReadonlySet<string>;

export function pick(item: InboxView, ambition: Ambition, cash: number, off: Off = new Set()): string {
  const open = item.options.filter((o) => !o.blocked);
  if (item.kind === 'offers') {
    const offers = open.filter((o) => o.group === 'offer' && !o.id.startsWith('pass'));
    if (!offers.length) return item.defaultOption;
    return offers.sort((a, b) => offerScore(b, ambition) - offerScore(a, ambition))[0]?.id ?? item.defaultOption;
  }
  if (item.kind === 'awards') {
    const hard = open.find((o) => o.label === 'Campaign hard');
    const quiet = open.find((o) => o.label === 'Campaign quietly');
    if (ambition === 'prize' && hard && cash >= 1.5) return hard.id;
    if (quiet && cash >= 0.4) return quiet.id;
    return item.defaultOption;
  }
  if (item.kind === 'holdout' && ambition === 'franchise') return open.find((o) => o.label.startsWith('Hold out'))?.id ?? item.defaultOption;
  if (item.kind === 'deal' && ambition === 'fortune') return open.find((o) => o.label === 'Take points')?.id ?? item.defaultOption;
  if (item.kind === 'agent') return open.find((o) => o.label.startsWith('Sign'))?.id ?? item.defaultOption;
  // A studio's offer to direct: a career built on films of its own, or on a franchise, says yes.
  if (item.kind === 'directing' && off.has('directing')) return open.find((o) => o.id.startsWith('direct:no'))?.id ?? item.defaultOption;
  if (item.kind === 'directing') return (ambition === 'voice' || ambition === 'franchise' ? open.find((o) => o.id.startsWith('direct:yes')) : open.find((o) => o.id.startsWith('direct:no')))?.id ?? item.defaultOption;
  // The prep card says what each approach is for; a player picks the one that sounds like them.
  if (item.kind === 'prep') {
    const want = ambition === 'work' ? 'Research the world' : ambition === 'prize' ? 'Physically transform' : ambition === 'voice' ? 'Live it' : null;
    return open.find((o) => o.label === want)?.id ?? item.defaultOption;
  }
  return item.defaultOption;
}

export interface CareerStats {
  readonly seed: number;
  readonly ambition: Ambition;
  readonly background: string;
  readonly years: number;
  readonly firstYearEmpty: boolean;
  readonly peakBand: number;
  readonly finalBand: number;
  /** Reached "a star", then dropped to "in demand" or lower before 60. Old age doesn't count. */
  readonly fellFromStar: boolean;
  /** The longest run of years with no paid or screen work, after the first year with some and before 60. */
  readonly drySpell: number;
  /** For each AGE_BANDS band, not a star then star: quarters played, quarters with an offer, offers. */
  readonly byAge: readonly (readonly [quarters: number, offerQuarters: number, offers: number])[];
  /** Quarters played before 60; offersBy and partsTaken count over these. */
  readonly quartersTo60: number;
  /** Offers before 60 by how they came: you applied, a director handed it over, or you were seen. */
  readonly offersBy: Readonly<Record<'applied' | 'direct' | 'seen', number>>;
  /** Parts taken before 60, and how many of them were bit parts taken after reaching "a star". */
  readonly partsTaken: number;
  readonly starBitParts: number;
  readonly milestones: number;
  readonly firstMilestone: boolean;
  readonly score: Record<string, number>;
  readonly prompts: readonly number[];
  readonly busyYears: readonly boolean[];
  readonly awardsAsked: boolean;
  readonly forkAsked: boolean;
  readonly credits: number;
  readonly noms: number;
  readonly wins: number;
  readonly peakMoney: number;
  readonly workingYears: number;
  readonly leads: number;
  readonly peakHeat: number;
  readonly partNotices: readonly number[];
  readonly bitNotices: readonly number[];
  /** [script, critic, return on cost, off-screen cost of added parts, quality, gross, profit] of each released film you directed. */
  readonly directed: readonly (readonly [number, number, number, number, number, number, number])[];
  /** Main-line sequels released in this world during the career, and how many kept the previous lead. */
  readonly sequels: readonly [number, number];
}

/** Calendar reasons that fill a quarter without being work. */
const NOT_WORK = new Set(['Meeting agents', 'Pitching', 'Developing a script', 'Polishing a script', 'Away from it all', 'Recovering from the transformation', 'Busy']);

/**
 * Actors whose asking price is under a tenth of the budget. An experiment's reading of the world, not something the
 * UI-like player does. `+bigcast` and `+onecast` take the biggest names (the careless way); `+strongcast` takes the
 * best at the craft, then the better known.
 */
function addedNames(g: Game, budget: number, n: number, by: 'name' | 'craft'): number[] {
  const p = g.state.people;
  const found: { i: number; first: number; second: number }[] = [];
  for (let i = 0; i < p.count; i++) {
    if (i === g.state.player.id || !(p.get('role', i) & ROLE.actor) || (p.get('flags', i) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    const st = { heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) };
    const asks = quote(st, 50);
    if (asks > budget / 10) continue;
    found.push(by === 'name' ? { i, first: asks, second: 0 } : { i, first: p.get('craft', i), second: starPower(st) });
  }
  return found.sort((a, b) => b.first - a.first || b.second - a.second).slice(0, n).map((x) => x.i);
}

/** The rewrite choice that costs the script least. */
function bestRewrite(g: Game, item: InboxView): string | undefined {
  const loss = (id: string): number => {
    const [, film, writer] = id.split(':').map(Number);
    return rewriteTerms(g.state, g.state.player.id, film!, writer!).loss;
  };
  return item.options.filter((o) => !o.blocked).sort((a, b) => loss(a.id) - loss(b.id))[0]?.id;
}

export const AGE_BANDS: readonly (readonly [number, number])[] = [[18, 25], [25, 35], [35, 45], [45, 55], [55, 65], [65, 75]];

/** Play one whole career with the UI-like policy. */
export function playCareer(g: Game, ambition: Ambition, background: string, seed: number, off: Off = new Set(), afterAdvance: (g: Game) => void = () => {}): CareerStats {
  const prompts: number[] = [];
  const busyYears: boolean[] = [];
  let peakBand = 0;
  let peakHeat = 0;
  let fellFromStar = false;
  let worked = false;
  /** Years with a quarter of work on the calendar. The calendar looks 8 quarters ahead, so none is missed. */
  const workYears = new Set<number>();
  const q0 = g.state.q;
  let q60 = Infinity;
  let starAt = Infinity;
  let dry = 0;
  let drySpell = 0;
  let awardsAsked = false;
  let forkAsked = false;
  let busyThisYear = false;
  let lastPitch = -10;
  let lastSeek = -10;
  const crowded = new Set<number>();
  /** Your age and whether you were a star, for each quarter played. */
  const seenAt = new Map<number, { age: number; star: boolean }>();
  for (let guard = 0; guard < 6000 && !g.isOver(); guard++) {
    // Re-read the inbox after each answer: one answer can make another item's options clash (a booked quarter).
    for (let guard = 0, item = g.inbox()[0]; item && guard < 20; guard++, item = g.inbox()[0]) {
      if (item.kind === 'awards') awardsAsked = true;
      if (item.kind === 'deal' || item.kind === 'holdout') forkAsked = true;
      // A choice that clashes with what you already booked is not open: take the first one that is.
      const chosen = (item.kind === 'rewrite' && off.has('+strongcast') && bestRewrite(g, item)) || pick(item, ambition, g.status().cash, off);
      // Nothing open: decline, which is always possible (pass, no agent, not this one).
      const decline = item.options.find((o) => /^(pass|no_agent|direct:no)/.test(o.id));
      const open = item.options.find((o) => o.id === chosen && !o.blocked) ?? item.options.find((o) => !o.blocked) ?? decline ?? item.options[0];
      try {
        g.answer(item.id, open?.id ?? chosen);
      } catch (e) {
        throw new Error(`${(e as Error).message} [item ${item.kind}: ${item.options.map((o) => `${o.id}${o.blocked ? '(blocked)' : ''}`).join(', ')}]`);
      }
    }
    const s = g.status();
    const cal = g.calendar();
    // The first quarter's state is always 'now', so only its reason says whether it is taken.
    if (cal.quarters[0]?.what) busyThisYear = true;
    const acts = g.availableActions();
    const free = (id: string) => acts.find((a) => a.id === id && !a.blocked);
    const nowFree = !(cal.quarters[0]?.what);
    if ((s.cash < 0 || ambition === 'fortune') && free('cut_floor')) g.perform('cut_floor');
    if (nowFree) {
      // The obvious actions, as a newcomer reads them: small work early, an agent once there's work,
      // pitching a film for someone who wants their own voice.
      if (ambition === 'voice' && s.age >= 26 && s.year - lastPitch >= 2 && free('pitch:indie')) { lastPitch = s.year; g.perform('pitch:indie'); busyThisYear = true; }
      else if (!s.agent && s.credits >= 2 && s.year - lastSeek >= 2 && free('seek_agent')) { lastSeek = s.year; g.perform('seek_agent'); busyThisYear = true; }
      else if (ambition === 'fortune' && free('small:commercial')) { g.perform('small:commercial'); busyThisYear = true; }
      else if (s.credits < 4 && free('small:theatre')) { g.perform('small:theatre'); busyThisYear = true; }
      else if (s.credits < 4 && free('small:student')) { g.perform('small:student'); busyThisYear = true; }
      else if (!off.has('publicist') && s.credits >= 3 && s.cash > 0.2 && !s.team.some((l) => l.startsWith('Publicist')) && free('publicist:percent:0.05')) { g.perform('publicist:percent:0.05'); busyThisYear = true; }
    }
    // A voice career brings in the best writer who will take its call (§7.4). off=writer measures without.
    if (ambition === 'voice' && !off.has('writer')) {
      const mine = `:${g.state.player.id}`;
      const hire = g.availableActions().find((a) => a.id.startsWith('writer:') && !a.blocked && !a.id.endsWith(mine));
      if (hire) g.perform(hire.id);
    }
    // A voice career casts itself in its own film when no lead is set (§14.9).
    if (ambition === 'voice' && !off.has('selfcast')) {
      for (const proj of g.projects()) {
        const me = g.findPeople(s.name).find((h) => h.name === s.name);
        if (me && !proj.slots.some((x) => x.part === 'lead' && x.person === s.name)) { try { g.castNamed(proj.film, 0, me.id); } catch { /* not casting any more */ } }
      }
    }
    for (const x of g.calendar().quarters) if (x.what && !NOT_WORK.has(x.what)) workYears.add(Number(x.label.split(' ')[1]));
    // On every film you direct, on=bigcast and on=strongcast name four more leads, on=onecast one.
    if (off.has('+bigcast') || off.has('+onecast') || off.has('+strongcast')) {
      for (const proj of g.projects()) {
        if (crowded.has(proj.film) || g.state.films.get('stage', proj.film) !== STAGE.casting) continue;
        crowded.add(proj.film);
        for (const id of addedNames(g, g.state.films.get('budget', proj.film), off.has('+onecast') ? 1 : 4, off.has('+strongcast') ? 'craft' : 'name')) {
          try { g.castNamed(proj.film, 0, id); } catch { /* the studio picks this part */ }
        }
      }
    }
    const before = g.state.q;
    const was = g.status();
    const out = g.advance();
    for (let t = before; t < g.state.q; t++) seenAt.set(t, { age: was.age, star: was.standingRank >= 4 });
    afterAdvance(g);
    const now = g.status();
    peakBand = Math.max(peakBand, now.standingRank);
    peakHeat = Math.max(peakHeat, now.meters.heat);
    if (now.age < 60 && peakBand >= 4 && now.standingRank <= 2) fellFromStar = true;
    if (peakBand >= 4) starAt = Math.min(starAt, g.state.q);
    if (now.age >= 60) q60 = Math.min(q60, g.state.q);
    if (out.recap) {
      prompts.push(out.recap.prompts);
      busyYears.push(busyThisYear || out.recap.films.length > 0);
      if (now.age < 60) {
        if (workYears.has(g.calendar().year - 1)) { worked = true; dry = 0; } else if (worked) drySpell = Math.max(drySpell, ++dry);
      }
      busyThisYear = false;
    }
  }
  const ob = g.obituary();
  const st = g.status();
  const me = g.findPeople(st.name).find((h) => h.name === st.name)?.id;
  // A release's cast rows are [person, billing, type, notices, ...].
  const rows = g.events().filter((e) => e.kind === 'released').flatMap((e) => e.data.cast as number[][]).filter((x) => x[0] === me);
  const end = Math.min(q60, g.state.q);
  const offersBy = { applied: 0, direct: 0, seen: 0 };
  let partsTaken = 0, starBitParts = 0;
  for (const e of g.events()) {
    if (e.t >= end) continue;
    if (e.kind === 'offer') offersBy[e.data.via as keyof typeof offersBy]++;
    if (e.kind === 'took_role' && e.actors[0] === me) { partsTaken++; if (e.data.billing === 2 && e.t >= starAt) starBitParts++; }
  }
  // Offers by age, with stars apart from everyone else: fame and age both move how many come in.
  const offerCount = new Map<number, number>();
  for (const e of g.events()) if (e.kind === 'offer') offerCount.set(e.t, (offerCount.get(e.t) ?? 0) + 1);
  const byAge = AGE_BANDS.flatMap(([from, to]) => [false, true].map((star) => {
    const mine = [...seenAt].filter(([, x]) => x.age >= from && x.age < to && x.star === star).map(([t]) => offerCount.get(t) ?? 0);
    return [mine.length, mine.filter((n) => n > 0).length, mine.reduce((s, n) => s + n, 0)] as const;
  }));
  return {
    byAge, quartersTo60: end - q0, offersBy, partsTaken, starBitParts,
    seed, ambition, background, years: prompts.length, firstYearEmpty: busyYears[0] === false, peakBand, finalBand: st.standingRank, fellFromStar, drySpell,
    milestones: ob.ambition.reached.length, firstMilestone: ob.ambition.reached.length >= 1, score: scoreAll(g), prompts, busyYears,
    awardsAsked, forkAsked, credits: ob.credits.length, noms: ob.honours.nominations, wins: ob.honours.wins, peakMoney: ob.peakMoney, workingYears: ob.workingYears,
    leads: ob.credits.filter((c) => c.part === 'the lead').length, peakHeat,
    partNotices: rows.filter((x) => (x[1] as number) <= 1).map((x) => x[3] as number), bitNotices: rows.filter((x) => (x[1] as number) > 1).map((x) => x[3] as number),
    sequels: leadKept(g),
    directed: g.events().filter((e) => e.kind === 'released' && e.data.director === g.state.player.id).map((e) => [g.state.films.get('script', e.data.film as number), e.data.critic as number, g.state.films.get('roi', e.data.film as number), g.state.films.get('extraPay', e.data.film as number), e.data.quality as number, e.data.gross as number, e.data.profit as number] as const),
  };
}

function leadKept(g: Game): readonly [number, number] {
  const lead = new Map<number, number>();
  let total = 0, kept = 0;
  for (const e of g.events()) {
    const series = e.data.franchise as number;
    if (e.kind !== 'released' || !(series >= 0) || g.state.films.get('honours', e.data.film as number) & FILM_FLAGS.spinoff) continue;
    const now = (e.data.cast as number[][]).find((x) => x[1] === 0)?.[0] ?? -1;
    const before = lead.get(series);
    lead.set(series, now);
    if (before === undefined) continue;
    total++;
    if (before === now) kept++;
  }
  return [total, kept];
}

/** Each ambition's milestone count for this career, from the obituary's readings. */
function scoreAll(g: Game): Record<string, number> {
  return g.ambitionScores();
}
