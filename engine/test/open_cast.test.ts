/** open-calendar §14.3: a film you direct can have any number of parts, and extra ones cost something (§7.4, §7.6). */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { resolveReception } from '../src/actor/reception.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { addedPartScriptLoss } from '../src/director/notes.ts';
import { BILLING_WEIGHT, drawWithMoreNames, starPower } from '../src/actor/standing.ts';
import { billingShares, ensembleCraft, filmDraw } from '../src/game/production.ts';
import { KINDS } from '../src/actor/ambition.ts';
import { commandOf, skillOf } from '../src/game/market.ts';
import { splitVote } from '../src/game/yearly.ts';
import { FILMS, FLAG, ROLE, STAGE } from '../src/game/world.ts';
import { Table } from '../src/core/store.ts';
import { changeScript, partSizes } from '../src/game/inbox.ts';
import { WorldDraft } from '../src/game/draft.ts';

const start = (seed: number): Game => Game.create({ seed, background: 'drama_school', ambition: 'voice', size: 'small', warmupYears: 2 });

/** A film you paid for, with you named for each billing given. */
function selfMade(seed: number, billings: readonly number[]): { g: Game; film: number } {
  const g = start(seed);
  g.adminSetPlayer({ cash: 500 });
  g.perform('pitch:self_finance', 0.5);
  const film = g.state.player.bookings.find((b) => b.directing)!.film;
  // The strongest writer who will take it: a weak one's script can hit the floor, where no change shows.
  const p = g.state.people;
  const writers: number[] = [];
  for (let i = 0; i < p.count; i++) if (p.get('role', i) & ROLE.writer && (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) writers.push(i);
  writers.sort((a, b) => p.get('craft', b) - p.get('craft', a));
  for (const w of writers) { try { g.hireWriter(film, w); break; } catch { /* busy or unwilling: the next one */ } }
  for (const billing of billings) g.castNamed(film, billing, g.state.player.id);
  return { g, film };
}

const advanceUntil = (g: Game, done: () => boolean): void => {
  for (let k = 0; k < 24 && !done(); k++) {
    for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
    g.advance();
  }
};

const rows = (g: Game, film: number): number[] => {
  const from = g.state.films.get('cast0', film);
  return Array.from({ length: g.state.films.get('castN', film) }, (_, k) => from + k);
};

/** Working actors who are not you. */
function others(g: Game, n: number): number[] {
  const out: number[] = [];
  const p = g.state.people;
  for (let i = 0; i < p.count && out.length < n; i++) {
    if (i !== g.state.player.id && p.get('role', i) & ROLE.actor && (p.get('flags', i) & (FLAG.alive | FLAG.retired)) === FLAG.alive) out.push(i);
  }
  return out;
}

describe('any number of parts', () => {
  // Bug: naming one more person than the film usually has silently dropped the first one named.
  it('keeps everyone you name, makes the extra parts, and puts their fees on the budget and your bill', () => {
    const { g, film } = selfMade(3, []);
    const names = others(g, 8);
    for (const id of names) g.castNamed(film, 0, id, 0.5);
    expect(g.state.player.named.filter((n) => n.film === film).map((n) => n.person)).toEqual(names);
    const cash = g.state.people.get('cash', g.state.player.id);
    const onScreen = g.state.films.get('budget', film) - g.state.films.get('extraPay', film);
    const seen = g.events().length;
    advanceUntil(g, () => g.state.films.get('castN', film) > 0 || g.state.films.get('stage', film) === STAGE.dead);
    expect(g.state.films.get('stage', film)).not.toBe(STAGE.dead);
    const leads = rows(g, film).filter((row) => g.state.cast.get('billing', row) === 0);
    expect(leads.length).toBe(names.length);
    const extra = g.state.films.get('extraPay', film);
    // Seven of the eight are beyond the usual single lead; each who said yes was paid in full.
    const signed = leads.slice(1).filter((row) => g.state.cast.get('person', row) >= 0);
    expect(signed.every((row) => names.includes(g.state.cast.get('person', row)))).toBe(true);
    const rewrite = g.events().find((e) => e.kind === 'script_rewrite' && e.data.film === film)!.data.fee as number;
    // The usual lead's offer moved the budget by its raise over the standard fee, as pay, never scale (§14.11).
    expect(Math.abs(extra - 0.5 * signed.length - rewrite)).toBeLessThan(0.5);
    // A writer hired after the snapshot adds their fee to the scale; one hired before is already in it.
    const writer = g.events().slice(seen).filter((e) => e.kind === 'writer_hired' && e.data.film === film).reduce((sum, e) => sum + (e.data.fee as number), 0);
    expect(g.state.films.get('budget', film) - extra).toBeCloseTo(onScreen + writer, 2);
    expect(signed.length).toBeGreaterThan(0);
    expect(g.state.people.get('cash', g.state.player.id)).toBeLessThan(cash);
  });

  it('naming the same person again changes the offer and adds no part', () => {
    const { g, film } = selfMade(3, []);
    const id = others(g, 1)[0]!;
    g.castNamed(film, 1, id, 0.2);
    g.castNamed(film, 1, id, 0.4);
    expect(g.state.player.named.filter((n) => n.film === film)).toEqual([{ film, billing: 1, person: id, salary: 0.4 }]);
  });

  it('extra salaries are a cost, and sell no more tickets', () => {
    const base = { script: 60, directorSkill: 60, craft: 60, genre: 'drama', budget: 20, directorPrestige: 50, staleness: 0, starPower: 40, demand: 50 };
    const plain = resolveReception(base, [0, 0, 0, 0]);
    const crowded = resolveReception({ ...base, extraPay: 10 }, [0, 0, 0, 0]);
    expect(crowded.gross).toBe(plain.gross);
    expect(crowded.roi).toBeLessThan(plain.roi);
  });

  it('a crowded billing shares the screen, and the film saves and loads', () => {
    // You hold every extra part yourself, so each one is certain to be filled.
    const usual = selfMade(3, [0]);
    const { g, film } = selfMade(3, [0]);
    for (const id of others(g, 30)) g.castNamed(film, 2, id, 0.01);
    for (const x of [usual, { g, film }]) advanceUntil(x.g, () => !x.g.state.live.includes(x.film));
    const released = (x: Game, id: number) => x.events().find((e) => e.kind === 'released' && e.data.film === id);
    expect(released(g, film)).toBeDefined();
    const cast = released(g, film)!.data.cast as number[][];
    expect(cast.filter((r) => r[1] === 2).length).toBeGreaterThan(rows(usual.g, usual.film).filter((r) => usual.g.state.cast.get('billing', r) === 2).length);
    const back = fromSave(toSave(g.state));
    expect(back.films.get('castN', film)).toBe(g.state.films.get('castN', film));
    expect(back.films.get('extraPay', film)).toBe(g.state.films.get('extraPay', film));
  });

  it('extra leads strain a script far more than extra small parts, and a better writer loses less', () => {
    const { lead, bit } = BILLING_WEIGHT;
    expect(addedPartScriptLoss(lead, 50)).toBeCloseTo(4);
    expect(addedPartScriptLoss(lead, 50)).toBeCloseTo(5 * addedPartScriptLoss(bit, 50));
    expect(addedPartScriptLoss(lead, 90)).toBeLessThan(addedPartScriptLoss(lead, 40));
    expect(addedPartScriptLoss(lead, 100)).toBeGreaterThan(0);
  });

  // Bug: an automatic writer, hired after the extras signed, wrote over the loss.
  it('each added lead who signs takes their share off the finished script, once', () => {
    const plain = selfMade(3, [0]);
    const crowd = selfMade(3, [0]);
    for (const id of others(crowd.g, 12)) crowd.g.castNamed(crowd.film, 0, id, 1);
    for (const x of [plain, crowd]) advanceUntil(x.g, () => x.g.state.films.get('castN', x.film) > 0);
    const writer = crowd.g.state.films.get('writer', crowd.film);
    expect(writer).toBe(plain.g.state.films.get('writer', plain.film));
    // You hold the usual lead, so every other lead who signed is an added one.
    const added = rows(crowd.g, crowd.film).filter((row) => crowd.g.state.cast.get('billing', row) === 0 && ![-1, crowd.g.state.player.id].includes(crowd.g.state.cast.get('person', row))).length;
    expect(added).toBeGreaterThan(0);
    const lost = plain.g.state.films.get('script', plain.film) - crowd.g.state.films.get('script', crowd.film);
    expect(lost).toBeCloseTo(added * addedPartScriptLoss(BILLING_WEIGHT.lead, crowd.g.state.people.get('craft', writer)), 1);
  });

  // Bug guard: the film's writer rewrites at once, so a late or missing answer can never leave a film un-hit.
  it('asks who rewrites for the added parts; no answer keeps the first rewrite, and another choice replaces it', () => {
    // Seed 2, not 3: since the 2026-12-10 adaptations + time package, seed 3's draft luck leaves the script
    // so low that replacing the first rewrite with your own hits the script floor at 5, and the exact
    // loss arithmetic this test checks no longer holds (diff 0.14). Seed 2 exercises the same path with
    // the script clear of the floor (diff 0.0000 across seeds 1, 2, 4-12).
    const { g, film } = selfMade(2, [0]);
    for (const id of others(g, 12)) g.castNamed(film, 0, id, 1);
    const asked = () => g.inbox().find((i) => i.kind === 'rewrite');
    advanceUntil(g, () => asked() !== undefined);
    const item = asked()!;
    const save = g.save();
    const read = (x: Game) => ({ script: x.state.films.get('script', film), extra: x.state.films.get('extraPay', film), budget: x.state.films.get('budget', film), cash: x.state.people.get('cash', x.state.player.id) });
    const kept = Game.load(structuredClone(save));
    kept.answer(item.id, item.defaultOption);
    expect(read(kept)).toEqual(read(g));

    // Rewriting it yourself is free, so the first writer's fee comes back to the film.
    const self = item.options.find((o) => o.id === `rewrite:${film}:${g.state.player.id}`)!;
    const first = g.events().find((e) => e.kind === 'script_rewrite' && e.data.film === film)!.data;
    const mine = Game.load(structuredClone(save));
    mine.answer(item.id, self.id);
    const people = g.state.people;
    const loss = (who: number) => addedPartScriptLoss(partSizes(g.state, film).added, people.get('craft', who));
    expect(read(mine).script - read(g).script).toBeCloseTo(loss(first.writer as number) - loss(g.state.player.id), 3);
    expect(read(g).extra - read(mine).extra).toBeCloseTo(first.fee as number, 3);
    expect(read(g).budget - read(mine).budget).toBeCloseTo(first.fee as number, 3);
    expect(read(mine).cash - read(g).cash).toBeCloseTo(first.fee as number, 3);
    expect(first.fee as number).toBeGreaterThan(0);
  });

  it('a film with added parts keeps less of every later script gain, and all of every loss', () => {
    const plain = selfMade(3, [0]);
    const crowd = selfMade(3, [0]);
    for (const id of others(crowd.g, 12)) crowd.g.castNamed(crowd.film, 0, id, 1);
    for (const x of [plain, crowd]) advanceUntil(x.g, () => x.g.state.films.get('castN', x.film) > 0);
    const move = (x: { g: Game; film: number }, delta: number) => changeScript(new WorldDraft(x.g.state), x.film, delta);
    expect(move(plain, 3)).toBeCloseTo(3, 4);
    const { usual, added } = partSizes(crowd.g.state, crowd.film);
    expect(added).toBeGreaterThan(0);
    expect(move(crowd, 3)).toBeCloseTo((3 * usual) / (usual + added), 4);
    expect(move(crowd, -3)).toBeCloseTo(-3, 4);
  });

  // Bug: a big cast could never beat a small one on acting, because the average stops at the best performer.
  it('added performances above the typical one lift the acting, the first most, and only under a measured norm', () => {
    // A studio picture has five usual parts; rows past those are added leads.
    const lift = (perfs: readonly number[], typical: number | undefined, command = 60): number => {
      const rows = [50, 50, 50, 50, 50, ...perfs];
      const w = {
        films: { get: (c: 'cast0' | 'castN' | 'kind') => (c === 'cast0' ? 0 : c === 'castN' ? rows.length : KINDS.indexOf('studio')) },
        cast: { get: (c: 'person' | 'billing' | 'perf', i: number) => (c === 'perf' ? rows[i]! : c === 'billing' ? 0 : i) },
      };
      return ensembleCraft(w, 0, 60, typical, command);
    };
    expect(lift([], 55)).toBe(60);
    expect(lift([90, 90], undefined)).toBe(60);
    expect(lift([40, 55], 55)).toBe(60);
    expect(lift([80], 55)).toBeGreaterThan(60);
    expect(lift([80], 55) - 60).toBeGreaterThan(lift([80, 80], 55) - lift([80], 55));
    expect(lift([80], 55, 90)).toBeGreaterThan(lift([80], 55, 30));
    expect(lift(Array.from({ length: 300 }, () => 100), 55, 100)).toBeLessThanOrEqual(100);
  });

  it('a world measures its typical performance, and an old save without it still loads and plays', () => {
    const g = Game.create({ seed: 3, background: 'drama_school', ambition: 'voice', size: 'small', warmupYears: 3 });
    const typical = g.state.norms!.perf!;
    expect(typical).toBeGreaterThan(20);
    expect(typical).toBeLessThan(90);
    const save = structuredClone(g.save()) as unknown as { snapshot: { norms: { perf?: number } } };
    delete save.snapshot.norms.perf;
    const old = Game.load(save as never);
    expect(old.state.norms!.perf).toBeUndefined();
    advanceUntil(old, () => old.state.norms!.perf !== undefined);
    expect(Number.isFinite(old.state.norms!.perf)).toBe(true);
  });

  it('each added name sells less than the one before, unknowns next to nothing, and never past 100', () => {
    const star = { star: 60, weight: BILLING_WEIGHT.lead };
    const typical = 25;
    const draw = (n: number): number => drawWithMoreNames(70, Array.from({ length: n }, () => star), typical);
    expect(draw(0)).toBe(70);
    expect(draw(1) - draw(0)).toBeGreaterThan(draw(2) - draw(1));
    expect(draw(2) - draw(1)).toBeGreaterThan(draw(3) - draw(2));
    expect(draw(500)).toBeLessThan(100);
    expect(drawWithMoreNames(70, [{ star: 60, weight: BILLING_WEIGHT.bit }], typical)).toBeLessThan(draw(1));
    // Bug guarded (2026-12-11): a name no better known than the world's typical one sold 12% of the missing draw,
    // so every studio found an unknown co-lead worth adding. Every film already has typical names in its usual parts.
    expect(drawWithMoreNames(70, Array.from({ length: 40 }, () => ({ star: 12, weight: BILLING_WEIGHT.lead })), typical)).toBe(70);
    expect(drawWithMoreNames(70, [{ star: typical, weight: BILLING_WEIGHT.lead }], typical)).toBe(70);
    // A world that has not measured its typical name gives nothing yet.
    expect(drawWithMoreNames(70, [star], undefined)).toBe(70);
  });

  it('a film sells on its biggest lead, and added names add to it', () => {
    const plain = selfMade(3, [0]);
    const crowd = selfMade(3, [0]);
    for (const id of others(crowd.g, 12)) crowd.g.castNamed(crowd.film, 0, id, 1);
    for (const x of [plain, crowd]) advanceUntil(x.g, () => x.g.state.films.get('castN', x.film) > 0);
    const biggestLead = (x: { g: Game; film: number }): number => Math.max(...rows(x.g, x.film)
      .filter((row) => x.g.state.cast.get('billing', row) === 0 && x.g.state.cast.get('person', row) >= 0)
      .map((row) => { const i = x.g.state.cast.get('person', row); const p = x.g.state.people; return starPower({ heat: p.get('heat', i), prestige: p.get('prestige', i), affection: p.get('affection', i), notoriety: p.get('notoriety', i) }); }));
    expect(filmDraw(plain.g.state, plain.film, plain.g.state.norms?.star)).toBe(biggestLead(plain));
    expect(filmDraw(crowd.g.state, crowd.film, crowd.g.state.norms?.star)).toBeGreaterThan(biggestLead(crowd));
  });

  it('a billing shares the screen only past its usual size', () => {
    // A studio picture usually has one lead, two supporting and two small parts.
    expect(billingShares('studio', [0, 1, 1, 2])).toEqual(billingShares('studio', [0, 1, 1, 2, 2]));
    const [lead, supporting, bit] = billingShares('studio', [0, 1, 1, 2, 2]);
    expect(billingShares('studio', [0, 0, 0, 0, 1, 1, 2, 2])).toEqual([lead! / 4, supporting, bit]);
  });

  it('two nominees from one film split the vote, and a rival can pass them', () => {
    const out = splitVote([{ film: 1, buzz: 80 }, { film: 2, buzz: 75 }, { film: 1, buzz: 70 }]);
    expect(out.map((e) => [e.film, e.buzz])).toEqual([[2, 75], [1, 71], [1, 61]]);
  });

  it('a save from before this, with one byte per cast size, loads with the same casts', () => {
    const g = start(3);
    const s = toSave(g.state);
    const narrow = Table.restore(FILMS, s.snapshot.films as { count: number; cols: Record<string, string> });
    const sizes = Array.from({ length: narrow.count }, (_, i) => narrow.get('castN', i));
    const cols = { ...(s.snapshot.films as { cols: Record<string, string> }).cols };
    cols.castN = btoa(String.fromCharCode(...sizes));
    delete cols.extraPay;
    const old = { ...s, snapshot: { ...s.snapshot, films: { count: narrow.count, cols } } };
    const back = fromSave(old);
    expect(Array.from({ length: narrow.count }, (_, i) => back.films.get('castN', i))).toEqual(sizes);
    expect(back.films.get('budget', 0)).toBe(g.state.films.get('budget', 0));
  });
});

describe('director skill and command', () => {
  // Bug: Prestige was 20% of skill and 30% of command, so fame made someone better at directing, and good reviews fed
  // themselves. Open-calendar §14.6 builds both from talent, craft, the Voice weight and experience.
  it('come from ability and experience, never from Prestige', () => {
    const person = (over: Record<string, number>) => ({ get: (c: string) => ({ craft: 60, gift: 55, w5: 0.2, dirCredits: 2, prestige: 50, ...over } as Record<string, number>)[c]! });
    const norms = { critic: 55, notices: 55, audience: 60, voice: 0.3 };
    const skill = (over: Record<string, number>) => skillOf(person(over), 0, norms);
    const command = (over: Record<string, number>) => commandOf(person(over), 0);
    expect(skill({ prestige: 90 })).toBe(skill({ prestige: 30 }));
    expect(command({ prestige: 90 })).toBe(command({ prestige: 30 }));
    expect(skill({ w5: 0.6 })).toBeGreaterThan(skill({ w5: 0.1 }));
    // The typical director's own Voice weight neither lifts nor lowers: skill is read from the abilities alone.
    expect(skill({ w5: 0.3 })).toBeCloseTo(0.34 * 55 + 0.28 * command({}) + 0.38 * 60);
    expect(skillOf(person({ w5: 0.9 }), 0, null)).toBeCloseTo(skill({ w5: 0.3 }));
    // Experience closes a newcomer's gap and never lifts anyone above their craft.
    expect(command({ dirCredits: 4 })).toBeGreaterThan(command({ dirCredits: 0 }));
    expect(command({ dirCredits: 5 })).toBe(60);
    expect(command({ dirCredits: 40 })).toBe(60);
    expect(skill({ craft: 100, gift: 100, w5: 1, dirCredits: 200 })).toBe(100);
    expect(skill({ craft: 0, gift: 0, w5: 0, dirCredits: 0 })).toBe(0);
  });

  // Bug guard: scores that sit above the abilities they are built from raise every film in the world.
  it('leave working directors on the scale of their craft and gift', () => {
    const g = Game.create({ seed: 3, background: 'drama_school', ambition: 'voice', size: 'small', warmupYears: 8 });
    const p = g.state.people;
    expect(g.state.norms!.voice).toBeGreaterThan(0);
    let n = 0, skill = 0, command = 0, craft = 0, gift = 0;
    for (let i = 0; i < p.count; i++) {
      if (!p.get('dirCredits', i)) continue;
      n++; skill += skillOf(p, i, g.state.norms); command += commandOf(p, i); craft += p.get('craft', i); gift += p.get('gift', i);
    }
    expect(command / n).toBeLessThanOrEqual(craft / n);
    expect(skill / n).toBeLessThanOrEqual(Math.max(craft, gift) / n);
    expect(skill / n).toBeGreaterThanOrEqual(Math.min(craft, gift) / n - 6);
  });
});
