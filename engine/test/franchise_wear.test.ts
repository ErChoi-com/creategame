/** part-09 §9.5–§9.6 — a weak run tires a series' audience, and its universe's less. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { KINDS } from '../src/actor/ambition.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { familyOf, remember, seriesPull, seriesWear } from '../src/game/series.ts';
import { FILM_FLAGS, FLAG, STAGE, type World } from '../src/game/world.ts';

let world: World;
let head: number;
let sub: number;

const seen = (w: World, k: number) => {
  const last = w.franchises.get('last', k) - 1;
  return last >= 0 && w.films.get('stage', last) === STAGE.released;
};

beforeAll(() => {
  world = Game.create({ seed: 7, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 20 }).state;
  for (sub = 0; sub < world.franchises.count; sub++) {
    head = world.franchises.get('parent', sub) - 1;
    if (head >= 0 && seen(world, head) && seen(world, sub)) break;
  }
}, 120_000);

/** The world with this universe's memory wiped, then set as given. */
function withGoodwill(ofHead: number, ofSub: number): WorldDraft {
  const d = new WorldDraft(world);
  for (const m of familyOf(world, head)) d.franchises.set('affection', m, 0);
  d.franchises.set('affection', head, ofHead);
  d.franchises.set('affection', sub, ofSub);
  return d;
}

const opening = (d: WorldDraft, k: number): number => {
  const w = d.seal();
  return seriesPull(w, k, { installment: w.franchises.get('installments', k) + 1, release: w.q + 6, budget: 1000, lead: w.franchises.get('lead', k), spinoff: false })!.record;
};

describe('audience fatigue', () => {
  it('comes only from a shortfall: a well-liked past adds nothing', () => {
    expect(sub).toBeLessThan(world.franchises.count);
    expect(opening(withGoodwill(30, 0), head)).toBeCloseTo(opening(withGoodwill(0, 0), head));
    expect(opening(withGoodwill(-30, 0), head)).toBeLessThan(opening(withGoodwill(0, 0), head));
  });

  it('tires the whole universe, and the weak series most', () => {
    for (const [weak, other, d] of [[sub, head, () => withGoodwill(0, -20)], [head, sub, () => withGoodwill(-20, 0)]] as const) {
      const own = opening(d(), weak) / opening(withGoodwill(0, 0), weak);
      const spread = opening(d(), other) / opening(withGoodwill(0, 0), other);
      expect(spread).toBeLessThan(1);
      expect(own).toBeLessThan(spread);
    }
  });

  // Bug guarded: summing the universe's memory before taking the shortfall let a liked series cancel another's slump.
  it('is not cancelled by another series of the universe being liked', () => {
    const w = withGoodwill(40, -20).seal();
    expect(seriesWear(w, head, w.q + 6)).toBeLessThan(0);
  });

  it('fades from the rest of the universe as the weak series is forgotten', () => {
    const w = withGoodwill(0, -20).seal();
    expect(seriesWear(w, head, w.q + 6)).toBeLessThan(seriesWear(w, head, w.q + 80));
  });

  it('builds slowly, and liked films win the audience back', () => {
    const d = withGoodwill(0, 0);
    const at = () => d.franchises.get('affection', head);
    const typical = d.field('norms')!.audience;
    remember(d, head, typical - 6);
    const one = at();
    for (let i = 0; i < 3; i++) remember(d, head, typical - 6);
    const four = at();
    expect(four).toBeLessThan(one);
    remember(d, head, typical + 6);
    expect(at()).toBeGreaterThan(four);
    expect(at()).toBeLessThan(0);
    for (let i = 0; i < 4; i++) remember(d, head, typical + 10);
    expect(at()).toBeGreaterThan(0);
  });

  // Bugs guarded: a spin-off that stayed in its series never reached the memory; a wall ended weak series for good.
  // A series may end now, but only on an installment that lost money, once its face is gone, or as an unrenewed show;
  // never from wear alone.
  it('is kept by the world as series release, spin-offs included, and ends a series only on a flop or with no face', () => {
    const f = world.franchises;
    const installments = new Map<number, number[]>();
    for (const e of world.log.toArray()) {
      if (e.kind !== 'franchise_installment') continue;
      const k = Number(e.data.franchise);
      (installments.get(k) ?? installments.set(k, []).get(k)!).push(Number(e.data.film));
    }
    let untouched = 0, spun = 0;
    for (let k = 0; k < f.count; k++) {
      const later = installments.get(k) ?? [];
      // A film already being made still comes out after its series ends, so the flop need not be the last one.
      const face = f.get('lead', k);
      const faceGone = face < 0 || (world.people.get('flags', face) & (FLAG.alive | FLAG.retired)) !== FLAG.alive;
      // A show the studio does not renew is cancelled (part-05 §5.18).
      const show = KINDS[world.films.get('kind', f.get('first', k))] === 'tv';
      // A series nobody bought when its studio closed ends with it (companies-plan §4.5).
      const closed = world.studios.get('closed', f.get('studio', k)) > 0;
      if (!f.get('alive', k)) expect(show || faceGone || closed || later.some((film) => world.films.get('roi', film) < 1)).toBe(true);
      if (!later.length) { expect(f.get('affection', k)).toBe(0); untouched++; }
      else if (later.every((film) => world.films.get('honours', film) & FILM_FLAGS.spinoff)) { expect(f.get('affection', k)).not.toBe(0); spun++; }
    }
    expect(untouched).toBeGreaterThan(0);
    expect(spun).toBeGreaterThan(0);
  });
});

// Regression: franchises never ended, so the count of live series grew every year without limit (trends harness).
describe('a series that fails', () => {
  it('ends when an installment loses money and draws less than a typical film; a hit or a loved loss does not end it', async () => {
    const { seriesFailed } = await import('../src/game/production.ts');
    const d = new WorldDraft(world);
    d.franchises.set('playerOwned', sub, 0);
    const typical = (d.field('norms') as { audience: number }).audience;
    expect(seriesFailed(d, sub, typical - 15, 0.2)).toBe(true);
    expect(seriesFailed(d, sub, typical + 15, 0.2)).toBe(false);
    expect(seriesFailed(d, sub, typical - 15, 3)).toBe(false);
  });

  it('never ends one the player owns: that is the player’s choice', async () => {
    const { seriesFailed } = await import('../src/game/production.ts');
    const d = new WorldDraft(world);
    d.franchises.set('playerOwned', sub, 1);
    expect(seriesFailed(d, sub, 0, 0)).toBe(false);
  });
});

// Regression: a dormant series counted as alive for ever, so the live count climbed in a straight line for 200 years
// and slowed every simulated year.
describe('a series with no face', () => {
  it('ends when the studio passes on it and its lead is gone; one whose lead is around waits', async () => {
    const { slate } = await import('../src/game/market.ts');
    const d = new WorldDraft(world);
    const q = d.field('q');
    d.set('q', q + ((4 - (q % 4)) % 4)); // the yearly sequel decisions are made in Q1
    const year = 2026 + Math.floor(d.field('q') / 4);
    const studioSeries = Array.from({ length: d.franchises.size }, (_, k) => k)
      // Film series only: a show's renewal is a real roll (renewalChance has no recency
      // term), so "the studio passes" is not guaranteed for one — a film series this soon
      // after its last film is never greenlit (sequelChance is 0 under a year), which is
      // what this test needs. Which series the warmup puts first moves with the economy.
      .filter((k) => d.franchises.get('alive', k) && !d.franchises.get('playerOwned', k) && d.franchises.get('lead', k) >= 0
        && KINDS[d.films.get('kind', d.franchises.get('first', k))] !== 'tv');
    const [gone, kept] = studioSeries;
    // A sequel this soon after the last one is never made, so the studio passes on both.
    for (const k of [gone!, kept!]) d.franchises.set('lastYear', k, year);
    const face = d.franchises.get('lead', gone!);
    d.people.set('flags', face, d.people.get('flags', face) & ~FLAG.alive);
    if (d.franchises.get('lead', kept!) === face) return;
    slate(d, world.seed);
    expect(d.franchises.get('alive', gone!)).toBe(0);
    expect(d.franchises.get('alive', kept!)).toBe(1);
  });
});
