/** design/companies-plan.md §2–§3: companies own companies; money and taste move along the link. */
import { describe, expect, it } from 'vitest';
import { Purpose, stream } from '../src/core/rng.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { newFilm } from '../src/game/market.ts';
import { release } from '../src/game/production.ts';
import { rescueChance } from '../src/game/tendencies.ts';
import { worldTurn } from '../src/game/yearly.ts';
import { runYears } from '../src/game/loop.ts';
import { bestBid } from '../src/game/series_worth.ts';
import { STAGE, START_YEAR, yearOf } from '../src/game/world.ts';
import { closeStudio } from '../src/game/insolvency.ts';
import { makesFilms, STUDIO_KINDS } from '../src/studio/studios.ts';
import { worldBooks } from '../src/studio/books.ts';
import { depthOf, isAbove, ownerOf, ownerTake, studioTaste, topOwner } from '../src/studio/companies.ts';
import { studioTendencies, umbrellaBlend } from '../src/studio/tendencies.ts';

const GROUP = STUDIO_KINDS.findIndex((k) => k.key === 'group');
const groupsOf = (t: { get(c: 'kind', i: number): number }, n: number): number[] =>
  Array.from({ length: n }, (_, i) => i).filter((i) => t.get('kind', i) === GROUP);

describe('who owns whom', () => {
  it('starts a world with media groups that own some of its studios, and own nothing above them', () => {
    const w = createWorld(3, SMALL);
    const groups = groupsOf(w.studios, w.studios.count);
    expect(groups.length).toBeGreaterThan(0);
    let owned = 0;
    for (let s = 0; s < w.studios.count; s++) {
      const o = ownerOf(w.studios, s);
      if (o < 0) continue;
      owned++;
      expect(groups).toContain(o);
      expect(makesFilms(w.studios.get('kind', s))).toBe(true);
      expect(w.studios.get('since', s)).toBeLessThanOrEqual(START_YEAR);
    }
    expect(owned).toBeGreaterThan(0);
    expect(owned).toBeLessThan(w.studios.count - groups.length);
  });

  it('follows a chain of owners to its top, and knows who stands above whom', () => {
    const d = new WorldDraft(createWorld(3, SMALL));
    const s = d.studios;
    s.set('owner', 0, 0); s.set('owner', 1, 0 + 1); s.set('owner', 2, 1 + 1);
    expect(topOwner(s, 2)).toBe(0);
    expect(depthOf(s, 2)).toBe(2);
    expect(isAbove(s, 0, 2)).toBe(true);
    expect(isAbove(s, 2, 0)).toBe(false);
  });

  it('draws different counts of each kind in different worlds', () => {
    const counts = [1, 2, 3, 4, 5].map((seed) => {
      const t = createWorld(seed, SMALL).studios;
      return STUDIO_KINDS.map((_, k) => Array.from({ length: t.count }, (_, i) => t.get('kind', i)).filter((x) => x === k).length).join();
    });
    expect(new Set(counts).size).toBeGreaterThan(1);
  });
});

describe('money along the link', () => {
  // An owned studio's payout used to leave the world like an independent's.
  it('pays an owner its share of what an owned studio pays out', () => {
    const w = createWorld(3, SMALL);
    const d = new WorldDraft(w);
    const s = d.studios;
    const [g] = groupsOf(w.studios, w.studios.count) as [number];
    for (let i = 0; i < s.size; i++) s.set('owner', i, 0);
    s.set('owner', 0, g + 1);
    s.set('library', 0, 0);
    s.set('cash', 0, 5000);
    worldTurn(d, w.seed);
    // The group's own payout comes after what it was paid, so read what it received from the log —
    // and what studio 0 paid out, from its own year line: the payout is smaller than the
    // no-tech formula now, because the studio invests in tech before it pays out (game/tech.ts).
    const log = d.seal().log.toArray();
    const year0 = log.find((e) => e.kind === 'studio_year' && e.data.studio === 0);
    const year = log.find((e) => e.kind === 'studio_year' && e.data.studio === g);
    expect(year0?.data.payout).toBeGreaterThan(0);
    expect(year?.data.received).toBeCloseTo(Number(year0?.data.payout ?? 0) * ownerTake(w.seed, g), 0);
  });

  it('saves an owned studio from bankruptcy when its library is worth more than the gap, and not otherwise', () => {
    for (const library of [5, 0.5]) {
      const w = createWorld(3, SMALL);
      const d = new WorldDraft(w);
      const s = d.studios;
      const [g] = groupsOf(w.studios, w.studios.count) as [number];
      s.set('owner', 2, g + 1);
      s.set('cash', g, 10000);
      s.set('library', 2, library);
      const worth = (library * (1 - worldBooks(w.seed).libraryDecay)) / worldBooks(w.seed).libraryDecay;
      // Debt past the library's worth (counting this year's income) by about 10: worth paying off for the bigger library only.
      s.set('cash', 2, -(worth + library + 10));
      // The rescue is a chance (game/tendencies.ts rescueChance), drawn on the same stream the
      // yearly books will use — so whether this studio is rescued follows from that draw, not
      // from a seed that happens to pass: with no rescue history the chance is rescueChance(0, 0).
      // On this seed the draw is 0.233 against 0.85, so the bigger library is rescued; the
      // assertion below is written against the draw, so it stays true whichever way it falls.
      const draw = stream(w.seed, Purpose.companies, 2, yearOf(w.q), 1).float();
      const rollPasses = draw < rescueChance(0, 0);
      worldTurn(d, w.seed);
      const log = d.seal().log.toArray();
      const rescued = log.some((e) => e.kind === 'company_rescued' && e.data.studio === 2);
      const bankrupt = log.some((e) => e.kind === 'studio_bankrupt' && e.data.studio === 2);
      if (library === 5) {
        // Affordability holds here (worth > short, and the owner can cover it), so the rescue
        // follows the roll. A failed roll would send it to the distressed-sale path instead,
        // so bankruptcy is only asserted when the roll passes.
        expect(rescued).toBe(rollPasses);
        if (rollPasses) expect(bankrupt).toBe(false);
      } else {
        expect(rescued).toBe(false);
        expect(bankrupt).toBe(true);
      }
    }
  });
});

describe('taste along the link', () => {
  it('moves an owned studio toward its owner the longer it is held, and leaves an independent alone', () => {
    const d = new WorldDraft(createWorld(3, SMALL));
    const s = d.studios;
    const [g] = groupsOf(s, s.size) as [number];
    const own = studioTendencies(3, s, 0).genreTaste;
    const theirs = studioTendencies(3, s, g).genreTaste;
    s.set('owner', 0, 0);
    expect(studioTaste(3, s, 0, START_YEAR + 50)).toEqual(own);
    s.set('owner', 0, g + 1);
    s.set('since', 0, START_YEAR);
    const gap = (t: readonly number[]): number => t.reduce((a, x, k) => a + Math.abs(x - (theirs[k] ?? 1)), 0);
    const soon = gap(studioTaste(3, s, 0, START_YEAR + 1));
    const later = gap(studioTaste(3, s, 0, START_YEAR + 40));
    expect(soon).toBeLessThan(gap(own));
    expect(later).toBeLessThan(soon);
  });
});

describe('distribution umbrella', () => {
  // One film, released twice from the same sealed world: once independent, once
  // owned by a group stronger on both marketing push and distribution leverage.
  // The draws are identical (same film, same seed), so only the umbrella moves the
  // gross; `since` is this year, so the owner's taste pull is zero and taste cannot
  // move it either. A worldTurn e2e: the release path is the shared one, NPC and
  // player groups alike.
  it('a group-owned film grosses more than its independent twin when the group is stronger on both', () => {
    let found: { seed: number; st: number; g: number } | null = null;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const w = createWorld(seed, SMALL);
      for (const g of groupsOf(w.studios, w.studios.count)) {
        const gt = studioTendencies(seed, w.studios, g);
        for (let st = 0; st < w.studios.count; st++) {
          if (ownerOf(w.studios, st) >= 0 || !makesFilms(w.studios.get('kind', st))) continue;
          const t = studioTendencies(seed, w.studios, st);
          if (gt.marketingPush > t.marketingPush && gt.distributionLeverage > t.distributionLeverage) { found = { seed, st, g }; break; }
        }
        if (found) break;
      }
    }
    expect(found).not.toBeNull();
    const { seed, st, g } = found!;
    const w = createWorld(seed, SMALL);
    const d0 = new WorldDraft(w);
    const q = d0.field('q');
    const film = newFilm(d0, stream(seed, Purpose.slate, 0, 0), st, 'studio', 8, 50, -1, 0, true, false);
    d0.films.set('stage', film, STAGE.post);
    d0.films.set('release', film, q);
    const save = toSave(d0.seal());
    const grossOf = (owned: boolean): number => {
      const d = new WorldDraft(fromSave(JSON.parse(JSON.stringify(save))));
      if (owned) {
        d.studios.set('owner', st, g + 1);
        d.studios.set('since', st, yearOf(q));
      }
      release(d, seed);
      expect(d.films.get('stage', film)).toBe(STAGE.released);
      return d.films.get('gross', film);
    };
    expect(grossOf(true)).toBeGreaterThan(grossOf(false));
  });

  it('the umbrella blend pulls three-quarters toward the stronger side, and never below the weaker', () => {
    expect(umbrellaBlend(1.0, 1.4)).toBeCloseTo(1.3, 9);
    expect(umbrellaBlend(1.4, 1.0)).toBeCloseTo(1.3, 9);
    expect(umbrellaBlend(1.0, 1.0)).toBeCloseTo(1.0, 9);
    expect(umbrellaBlend(0.65, 1.45)).toBeCloseTo(1.25, 9);
  });
});

describe('series and groups', () => {
  // A group makes no films, so a series sold to one could never be made again.
  it('never lets a media group bid for a series', () => {
    const w = runYears(createWorld(5, SMALL), 6);
    const groups = new Set(groupsOf(w.studios, w.studios.count));
    expect(groups.size).toBeGreaterThan(0);
    const d = new WorldDraft(w);
    // Even a group with all the money there is never wins a series.
    for (const g of groups) d.studios.set('cash', g, 1e9);
    for (let k = 0; k < w.franchises.count; k++) if (!w.franchises.get('parent', k) && w.franchises.get('alive', k)) expect(groups.has(bestBid(d, k)?.buyer ?? -1)).toBe(false);
    expect(w.franchises.count).toBeGreaterThan(0);
  }, 120000);
});

describe('a world of companies', () => {
  it('runs years with media groups that never make a film', () => {
    const w = runYears(createWorld(5, SMALL), 3);
    for (let f = 0; f < w.films.count; f++) {
      const st = w.films.get('studio', f);
      if (st >= 0) expect(makesFilms(w.studios.get('kind', st))).toBe(true);
    }
    for (let k = 0; k < w.franchises.count; k++) expect(makesFilms(w.studios.get('kind', w.franchises.get('studio', k)))).toBe(true);
  }, 120000);
});

// Guards user 2026-12-09: once studios can close, a world with no way to open new ones would empty out over a career.
describe('new studios after a closure (companies-plan §4.6)', () => {
  const afterClosure = (profit: number) => {
    // Two years, not one: since the 2026-12-10 adaptations + time package, slate originals spend their
    // first quarters in development, so no film has released after one year and this helper's setup
    // (which needs a released film to reassign) finds none. Two years restores it (27 released).
    const w = runYears(createWorld(3, SMALL), 2);
    const d = new WorldDraft(w);
    const s = d.studios;
    const year = yearOf(w.q);
    const indie = STUDIO_KINDS.findIndex((k) => k.key === 'indie');
    const ofKind = Array.from({ length: s.size }, (_, i) => i).filter((i) => s.get('kind', i) === indie);
    const [gone, alive] = ofKind as [number, number];
    closeStudio(d, gone, year, w.seed, 10, 0);
    // This year's only release is one of the kind's open studios', at the given profit.
    for (let f = 0; f < d.films.size; f++) if (d.films.get('stage', f) === STAGE.released && yearOf(d.films.get('release', f)) === year) d.films.set('release', f, 0);
    const film = Array.from({ length: d.films.size }, (_, f) => f).find((f) => d.films.get('stage', f) === STAGE.released) as number;
    d.films.set('release', film, w.q);
    d.films.set('studio', film, alive);
    d.films.set('profit', film, profit);
    d.films.set('honours', film, 0);
    const before = s.size;
    worldTurn(d, w.seed);
    const out = d.seal();
    const opened = Array.from({ length: out.studios.count - before }, (_, i) => before + i);
    return { out, opened, indie, year };
  };

  it('opens one of the kind when its films made money and a closure left room', () => {
    const { out, opened, indie, year } = afterClosure(50);
    expect(opened.filter((i) => out.studios.get('kind', i) === indie)).toHaveLength(1);
    const fresh = opened[0] as number;
    expect(out.studios.get('founded', fresh)).toBe(year);
    expect(out.studios.get('playerOwned', fresh)).toBe(0);
    expect(out.studios.get('cash', fresh)).toBe(STUDIO_KINDS[indie]!.startCash);
  });

  it('opens none of the kind while its films lose money', () => {
    const { out, opened, indie } = afterClosure(-50);
    expect(opened.filter((i) => out.studios.get('kind', i) === indie)).toHaveLength(0);
  });
});
