/**
 * The release money lines (history.ts financeLines): the same figures Python's release result
 * carries (session.py: budget_millions, gross_millions, marketing_millions, roi). A release logged
 * before marketing and profit were recorded must leave those lines out, never print NaN.
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { domesticGross, financeLines, revenueSplit, SPLIT, type CreditFact } from '../src/story/history.ts';
import { Purpose, stream } from '../src/core/rng.ts';
import { money } from '../src/story/money.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { toSave } from '../src/game/save.ts';
import { FILM_FLAGS, STAGE } from '../src/game/world.ts';

function playUntilCredit(seed: number): Game {
  const g = Game.create({ seed, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 2 });
  for (let guard = 0; guard < 400 && g.filmography().length === 0 && !g.isOver(); guard++) {
    for (const item of g.inbox()) {
      const offer = item.options.find((o) => o.group === 'offer' && !o.id.startsWith('pass') && !o.blocked);
      g.answer(item.id, item.kind === 'offers' && offer ? offer.id : item.defaultOption);
    }
    if (g.status().credits === 0 && g.availableActions().some((a) => a.id === 'small:theatre' && !a.blocked)) g.perform('small:theatre');
    g.advance();
  }
  return g;
}

function labelsOf(lines: readonly (readonly [string, string])[]): string[] {
  return lines.map(([label]) => label);
}

/** A hand-built release. Every field the display reads is set, so a missing one shows up as a failure. */
function release(over: Partial<CreditFact>): CreditFact {
  return {
    directing: false, acting: true, kind: 0, genre: 0, budget: 12.3, gross: 40.1, roi: 1.8, fee: 0.5, marketing: 3.1, profit: 9.2,
    studioName: 'Vista Media', bonus: null, edit: 0, domesticShare: 0.5, licensingShare: null, ...over,
  } as unknown as CreditFact;
}

describe('release finances', () => {
  it('a released film shows budget, gross, the home/abroad split, marketing, ROI, studio profit and your pay', () => {
    // Try a few lives until one has released a feature film: the finance lines differ for TV.
    const lives = [11, 12, 13, 14, 15, 16].map((seed) => playUntilCredit(seed));
    const g = lives.find((life) => life.filmography().some((f) => labelsOf(f.finance).includes('Gross'))) ?? lives[0]!;
    const films = g.filmography();
    expect(films.length).toBeGreaterThan(0);
    // A feature film shows its gross; a TV series shows its revenue (story/history.ts). Pick a feature, so the test checks the feature finance lines.
    const feature = films.find((f) => labelsOf(f.finance).includes('Gross')) ?? films[0]!;
    // The reveal ends with what the film paid you (playtest 2026-12-04: points showed nowhere).
    expect(feature.reveal.map(([label]) => label)).toEqual(['Your work', 'The edit', 'Reviews', 'Box office', 'Your pay']);
    const labels = labelsOf(feature.finance);
    for (const want of ['Studio', 'Budget', 'Gross', 'Domestic', 'International', 'Marketing', 'ROI', 'Studio profit', 'Your pay']) expect(labels).toContain(want);
    for (const [, value] of feature.finance) expect(value).not.toContain('NaN');
  });

  it('a release logged before marketing and profit existed leaves those lines out', () => {
    const legacy = release({ marketing: null, profit: null, studioName: null, fee: 0.5 });
    expect(labelsOf(financeLines(legacy))).toEqual(['Budget', 'Gross', 'Domestic', 'International', 'ROI', 'Your pay']);
  });

  it('a fee and a back-end bonus are shown as two lines, and the bonus only when it was paid', () => {
    const paid = release({ bonus: 0.4 });
    expect(labelsOf(financeLines(paid))).toEqual(['Studio', 'Budget', 'Gross', 'Domestic', 'International', 'Marketing', 'ROI', 'Studio profit', 'Your pay', 'Box-office bonus']);
    expect(labelsOf(financeLines(release({ bonus: 0 })))).not.toContain('Box-office bonus');
  });

  it('a directed film has no pay line, because the director is paid separately', () => {
    expect(labelsOf(financeLines(release({ directing: true, acting: false })))).not.toContain('Your pay');
  });

  it('money reads in thousands below $1M and in millions above, with no "$1000K" at the edge', () => {
    expect(money(0.008)).toBe('$8K');
    expect(money(0.608)).toBe('$608K');
    expect(money(0.4496)).toBe('$450K');
    expect(money(0.9996)).toBe('$1.0M');
    expect(money(2.3)).toBe('$2.3M');
    expect(money(12.34)).toBe('$12M');
    expect(money(0)).toBe('$0');
    expect(money(-0.2)).toBe('−$200K');
  });

  it('finance rows show the same figures as the money formatter', () => {
    const rows = Object.fromEntries(financeLines(release({ budget: 0.608, gross: 2.3, fee: 0.008, domesticShare: 0.5 })));
    expect(rows['Budget']).toBe('$608K');
    expect(rows['Gross']).toBe('$2.3M');
    expect(rows['Your pay']).toBe('$8K');
  });

  it('domestic and international gross add up to gross, and are shown after gross', () => {
    for (const kind of [0, 1, 2, 3, 4]) {
      const c = release({ kind, gross: 2.3, domesticShare: 0.37 });
      const dom = domesticGross(c)!;
      expect(dom + (c.gross - dom)).toBeCloseTo(c.gross, 9);
    }
    const labels = labelsOf(financeLines(release({ kind: 0, gross: 2.3 })));
    expect(labels.indexOf('Domestic')).toBe(labels.indexOf('Gross') + 1);
    expect(labels.indexOf('International')).toBe(labels.indexOf('Gross') + 2);
  });

  it('TV shows licensing and advertising, which together make the revenue total', () => {
    const tv = release({ kind: 5, gross: 9, licensingShare: 0.6, domesticShare: null });
    const labels = labelsOf(financeLines(tv));
    expect(labels).toContain('Revenue');
    expect(labels).not.toContain('Gross');
    expect(labels).toContain('Licensing');
    expect(labels).toContain('Advertising');
    expect(labels).not.toContain('Domestic');
    expect(labels).not.toContain('International');
    expect(domesticGross(tv)).toBeNull();
    const rows = Object.fromEntries(financeLines(tv));
    expect(rows['Licensing']).toBe('$5.4M');
    expect(rows['Advertising']).toBe('$3.6M');
  });

  it('a TV film keeps its licensing draw: the second draw of its stream, whatever kind it is', () => {
    const r = stream(13, Purpose.split, 77);
    r.gauss();
    const expected = Math.min(SPLIT.licensingCeiling, Math.max(SPLIT.licensingFloor, SPLIT.licensingBase + SPLIT.licensingSpread * r.gauss()));
    expect(revenueSplit(13, 77, 'tv', 'drama').licensingShare).toBeCloseTo(expected, 12);
  });

  it('the split is deterministic for one world and film, and differs between films', () => {
    const a = revenueSplit(42, 3808, 'indie', 'scifi');
    expect(revenueSplit(42, 3808, 'indie', 'scifi')).toEqual(a);
    const shares = Array.from({ length: 40 }, (_, film) => revenueSplit(42, film, 'indie', 'drama').domesticShare!);
    expect(new Set(shares.map((s) => s.toFixed(6))).size).toBeGreaterThan(30);
    expect(revenueSplit(43, 3808, 'indie', 'scifi').domesticShare).not.toBe(a.domesticShare);
  });

  it('every split stays inside the floor and ceiling, and TV alone has a licensing share', () => {
    for (let film = 0; film < 300; film++) {
      for (let kind = 0; kind < 6; kind++) {
        const s = revenueSplit(7, film, ['indie', 'studio', 'tentpole', 'sequel', 'prestige', 'tv'][kind]!, 'action');
        if (kind === 5) {
          expect(s.domesticShare).toBeNull();
        } else {
          expect(s.domesticShare!).toBeGreaterThanOrEqual(SPLIT.domesticFloor);
          expect(s.domesticShare!).toBeLessThanOrEqual(SPLIT.domesticCeiling);
        }
        if (kind === 5) {
          expect(s.licensingShare).not.toBeNull();
          expect(s.licensingShare!).toBeGreaterThanOrEqual(SPLIT.licensingFloor);
          expect(s.licensingShare!).toBeLessThanOrEqual(SPLIT.licensingCeiling);
        } else {
          expect(s.licensingShare).toBeNull();
        }
      }
    }
  });
});

// Bug (2026-12-11, fuzz seed 105): a film left with no studio (studio -1: you paid for it yourself and its distributor
// closed with nothing to take it on, owner_closure.ts) was released, and its money card named the studio
// "undefined Features". A film with no studio shows no Studio line.
describe('a film with no studio', () => {
  it('shows no studio on its money card', () => {
    const g0 = Game.create({ seed: 21, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });
    g0.adminSetPlayer({ cash: 50 });
    g0.selfFinanceFilm(2);
    const d = new WorldDraft(g0.state);
    const film = d.field('live').find((f) => d.films.get('honours', f) & FILM_FLAGS.selfFinanced)!;
    expect(film).toBeDefined();
    d.films.set('studio', film, -1);
    const g = Game.load(toSave(d.seal()));
    for (let guard = 0; guard < 80 && g.state.films.get('stage', film) !== STAGE.released && !g.isOver(); guard++) {
      for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
      g.advance(1);
    }
    const own = g.filmography().find((f) => f.finance.some(([k]) => k === 'Your profit'));
    expect(own).toBeDefined();
    expect(own!.finance.some(([k]) => k === 'Studio')).toBe(false);
    expect(own!.finance.every(([, v]) => !v.includes('undefined'))).toBe(true);
  });
});
