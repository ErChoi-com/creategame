import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Game, type WorldEvent } from '../src/game/index.ts';
import { REVIVE } from '../src/game/save.ts';
import { ChoosePrep, HoldOut, PlayMoment, SignAsIs, TakeFee, TakePoints } from '../src/game/beats.ts';
import { PassRole, TakeRole } from '../src/game/market.ts';
import { Campaign, NoAgent, SignAgent } from '../src/game/playeractions.ts';
import { EventLog } from '../src/core/events.ts';
import { extendHistory, history } from '../src/story/history.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { closeStudio } from '../src/game/insolvency.ts';
import { yearOf } from '../src/game/world.ts';

type Schema = { required: string[]; properties: Record<string, { enum?: string[] }>; allOf: { if: { properties: { kind: { const: string } } }; then: { properties: { data: { required: string[]; properties: Record<string, { type: string }> } } } }[] };
const schema = JSON.parse(readFileSync(new URL('../schema/events.schema.json', import.meta.url), 'utf-8')) as Schema;

function typeOk(v: unknown, t: string): boolean {
  if (t === 'integer') return Number.isInteger(v);
  if (t === 'number') return typeof v === 'number' && Number.isFinite(v);
  if (t === 'array') return Array.isArray(v);
  if (t === 'object') return typeof v === 'object' && v !== null && !Array.isArray(v);
  return typeof v === t;
}

/** A minimal validator for the parts of JSON Schema events.schema.json uses. */
function validate(e: WorldEvent): string | null {
  for (const k of schema.required) if (!(k in e)) return `missing ${k}`;
  for (const k of Object.keys(e)) if (!(k in schema.properties)) return `unexpected ${k}`;
  if (!schema.properties.kind?.enum?.includes(e.kind)) return `unknown kind ${e.kind}`;
  const rule = schema.allOf.find((r) => r.if.properties.kind.const === e.kind);
  for (const f of rule?.then.properties.data.required ?? []) {
    const want = rule?.then.properties.data.properties[f]?.type ?? 'number';
    if (!typeOk((e.data as Record<string, unknown>)[f], want)) return `${e.kind}.${f} should be ${want}, got ${JSON.stringify((e.data as Record<string, unknown>)[f])}`;
  }
  if (e.causes.some((c) => c >= e.id)) return `${e.kind} cites a later event`;
  return null;
}

function playYears(g: Game, years: number): void {
  let n = 0;
  for (let guard = 0; guard < years * 60 && n < years && !g.isOver(); guard++) {
    for (const item of g.inbox()) {
      const offer = item.options.find((o) => o.group === 'offer' && !o.id.startsWith('pass') && !o.blocked);
      g.answer(item.id, item.kind === 'offers' && offer ? offer.id : item.defaultOption);
    }
    const free = g.availableActions().find((a) => a.group === 'small work' && !a.blocked);
    if (free && g.status().credits < 3) g.perform(free.id);
    if (g.advance().recap) n++;
  }
}

describe('the world event log (§12.2)', () => {
  const g = Game.create({ seed: 21, background: 'drama_school', ambition: 'prize', size: 'small', warmupYears: 2 });
  playYears(g, 12);
  const events = g.events();

  it('every event matches events.schema.json and cites only earlier events', () => {
    const bad = events.map((e) => [e.kind, validate(e)]).filter(([, v]) => v !== null);
    expect(bad.slice(0, 5)).toEqual([]);
    expect(new Set(events.map((e) => e.kind)).size).toBeGreaterThan(12);
  });

  it('a closure matches the schema too: a twelve-year game may close nobody', () => {
    // Bug guarded (2026-12-11): studio_bankrupt's `library` became `worth` and the schema still required `library`;
    // the game above closed no studio, so nothing read the event against the schema.
    const w = createWorld(21, SMALL);
    const d = new WorldDraft(w);
    const before = w.log.size;
    closeStudio(d, 2, yearOf(w.q), w.seed, 500, 40);
    const closed = d.seal().log.toArray().slice(before);
    expect(closed.some((e) => e.kind === 'studio_bankrupt')).toBe(true);
    expect(closed.map((e) => [e.kind, validate(e)]).filter(([, v]) => v !== null)).toEqual([]);
  });

  it('records carry no prose', () => {
    // Strings in the log are keys and ids (`prestige`, `moment:812:scene:propose`), never sentences.
    for (const e of events) for (const v of Object.values(e.data)) if (typeof v === 'string') expect(v).toMatch(/^[a-z0-9_:,.-]*$/);
  });

  it('a history read incrementally equals one read from scratch', () => {
    const log = EventLog.from(events);
    const half = EventLog.from(events.slice(0, Math.floor(events.length / 2)));
    const pid = g.status() && events.find((e) => e.kind === 'debut' && e.data.player === true)?.actors[0] as number;
    const full = history(log, 21, pid, 0);
    const inc = extendHistory(history(half, 21, pid, 0) as never, log);
    expect(inc.events.length).toBe(full.events.length);
    expect(inc.credits).toEqual(full.credits);
  });

  it('a save round-trips through JSON and plays on identically', () => {
    const a = Game.create({ seed: 22, background: 'internet_famous', ambition: 'fortune', size: 'small', warmupYears: 2 });
    playYears(a, 4);
    const b = Game.load(JSON.parse(JSON.stringify(a.save())));
    expect(b.status()).toEqual(a.status());
    expect(b.inbox()).toEqual(a.inbox());
    playYears(a, 3);
    playYears(b, 3);
    expect(b.status()).toEqual(a.status());
    expect(b.events().length).toBe(a.events().length);
  });

  it('the save registry knows every inbox action by its key', () => {
    const made = [new TakeRole(0, 0), new PassRole([0]), new ChoosePrep(0, 'table'), new PlayMoment(0, 'scene', 'as_written'), new TakeFee(0), new TakePoints(0),
      new SignAsIs(0), new HoldOut(0), new Campaign(0, 0, false), new SignAgent(0), new NoAgent(0)];
    for (const a of made) expect(Object.getPrototypeOf(a)).toBe(REVIVE[a.key]);
  });
});
