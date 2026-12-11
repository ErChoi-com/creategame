// Studio heads (game/heads.ts, companies-plan §3.1): companies are run by real people from the producers and
// executives, their cultures drift toward the head's style, boards fire heads over losses, and heads are paid.
import { describe, expect, it } from 'vitest';
import { WorldDraft } from '../src/game/draft.ts';
import { createWorld, SMALL } from '../src/game/population.ts';
import { headOf, payHead, studioHeads } from '../src/game/heads.ts';
import { coordinationLoads } from '../src/game/company.ts';
import { die } from '../src/game/identity.ts';
import { runYears } from '../src/game/loop.ts';
import { FLAG, ROLE, START_YEAR } from '../src/game/world.ts';
import { isOpen } from '../src/studio/companies.ts';
import { cultureOf, foundingCulture, headStyle, studioTendencies } from '../src/studio/tendencies.ts';
import { kindOnly } from './helpers.ts';

const gap = (a: readonly number[], b: readonly number[]): number => a.reduce((s, x, i) => s + Math.abs(x - (b[i] ?? 0)), 0);

describe('studio culture', () => {
  // Guards old saves and new worlds: a studio nobody has run yet reads its founding nature from the seed, so its
  // tendencies are what they were before heads existed.
  it('a studio with no stored culture reads its founding nature', () => {
    const d = new WorldDraft(createWorld(5, SMALL));
    expect(cultureOf(5, d.studios, 2)).toEqual(foundingCulture(5, 2));
    expect(studioTendencies(5, d.studios, 2)).toEqual(studioTendencies(5, kindOnly(d.studios.get('kind', 2)), 2));
  });
});

describe('studio heads', () => {
  it('every open company gets a head from the producers and executives, never the player, one company each', () => {
    const d = new WorldDraft(createWorld(7, SMALL));
    studioHeads(d, 7, START_YEAR, -1);
    const seen = new Set<number>();
    for (let st = 0; st < d.studios.size; st++) {
      if (!isOpen(d.studios, st)) continue;
      const h = headOf(d.studios, st);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(d.people.get('role', h) & ROLE.producer).toBeTruthy();
      expect(seen.has(h)).toBe(false);
      seen.add(h);
    }
  });

  it('moves a culture toward its head’s style slowly, and keeps its genre taste', () => {
    const d = new WorldDraft(createWorld(9, SMALL));
    studioHeads(d, 9, START_YEAR, -1);
    const h = headOf(d.studios, 0);
    const style = headStyle(9, h);
    const before = gap(cultureOf(9, d.studios, 0), style);
    const taste = studioTendencies(9, d.studios, 0).genreTaste;
    const gaps: number[] = [];
    for (let y = 1; y <= 30; y++) {
      d.studios.set('usualRoi', 0, 0); // no record: nobody is fired, so the same head runs it throughout
      studioHeads(d, 9, START_YEAR + y, -1);
      expect(headOf(d.studios, 0)).toBe(h);
      gaps.push(gap(cultureOf(9, d.studios, 0), style));
    }
    // The first years move it only part of the way; three decades bring it close.
    expect(gaps[0]!).toBeGreaterThan(0.5 * before);
    expect(gaps[29]!).toBeLessThan(gaps[0]!);
    expect(gaps[29]!).toBeLessThan(0.2 * before);
    expect(studioTendencies(9, d.studios, 0).genreTaste).toEqual(taste);
  });

  it('a board fires a head over steady losses more often than over profits', () => {
    let firedLosing = 0, firedWinning = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const d = new WorldDraft(createWorld(seed, SMALL));
      studioHeads(d, seed, START_YEAR, -1);
      for (let y = 1; y <= 8; y++) {
        d.studios.set('usualRoi', 0, 0.4);
        d.studios.set('usualRoi', 1, 2.5);
        studioHeads(d, seed, START_YEAR + y, -1);
      }
      const fired = d.field('log').toArray().filter((e) => e.kind === 'head_left' && e.data.reason === 'fired');
      firedLosing += fired.filter((e) => e.data.studio === 0).length;
      firedWinning += fired.filter((e) => e.data.studio === 1).length;
    }
    expect(firedLosing).toBeGreaterThan(0);
    expect(firedWinning).toBe(0);
  });

  it('a head who dies leaves, and the chair is filled by someone else', () => {
    const d = new WorldDraft(createWorld(11, SMALL));
    studioHeads(d, 11, START_YEAR, -1);
    const h = headOf(d.studios, 0);
    die(d, h);
    studioHeads(d, 11, START_YEAR + 1, -1);
    const next = headOf(d.studios, 0);
    expect(next).toBeGreaterThanOrEqual(0);
    expect(next).not.toBe(h);
    expect(d.people.get('flags', next) & FLAG.alive).toBeTruthy();
    expect(d.seal().log.toArray().some((e) => e.kind === 'head_left' && e.data.person === h && e.data.reason === 'died')).toBe(true);
  });

  // Guards the frozen-row bug: a closed company's row drops writes (core/store.ts), so its chair could not be cleared
  // and its head was told they left again every year. They leave once, in the year it closes, and are free after.
  it('the head of a closed company leaves once, and is free to run another', () => {
    const d = new WorldDraft(createWorld(17, SMALL));
    studioHeads(d, 17, START_YEAR, -1);
    const h = headOf(d.studios, 0);
    d.studios.set('closed', 0, START_YEAR + 1);
    for (let y = 1; y <= 4; y++) studioHeads(d, 17, START_YEAR + y, -1);
    const left = d.field('log').toArray().filter((e) => e.kind === 'head_left' && e.data.studio === 0);
    expect(left.map((e) => e.data.reason)).toEqual(['closed']);
    let seats = 0;
    for (let st = 1; st < d.studios.size; st++) if (isOpen(d.studios, st) && headOf(d.studios, st) === h) seats++;
    expect(seats).toBeLessThanOrEqual(1);
  });

  it('the company pays its head out of its cash, as income', () => {
    const d = new WorldDraft(createWorld(13, SMALL));
    studioHeads(d, 13, START_YEAR, -1);
    const h = headOf(d.studios, 0);
    const cash = d.studios.get('cash', 0);
    const income = d.people.get('yIncome', h);
    const pay = payHead(d, 13, 0, coordinationLoads(d));
    expect(pay).toBeGreaterThan(0);
    expect(d.studios.get('cash', 0)).toBeCloseTo(cash - pay, 6);
    expect(d.people.get('yIncome', h)).toBeCloseTo(income + pay, 6);
  });

  // A whole run, through the real yearly loop: heads come and go, nobody runs two companies, and cultures move.
  it('over a run, heads change hands and no one runs two companies at once', () => {
    const w = runYears(createWorld(3, SMALL), 12);
    const heads = new Map<number, number>();
    let moved = 0;
    for (let st = 0; st < w.studios.count; st++) {
      if (!isOpen(w.studios, st)) continue;
      const h = headOf(w.studios, st);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(heads.has(h)).toBe(false);
      heads.set(h, st);
      if (w.studios.get('cRisk', st) > 0) moved++;
    }
    expect(moved).toBeGreaterThan(0);
    expect(w.log.toArray().some((e) => e.kind === 'head_left')).toBe(true);
  });
});
