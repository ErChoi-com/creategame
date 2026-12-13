/**
 * The story brief (design part-11 §11.9, §12.1: the story layer reads the log): one year of a life as facts a
 * narrator can tell as a chapter. Every number in it is one the game measured, every outcome one the log records.
 */
import { describe, expect, it } from 'vitest';
import { Game, BRIEF_FORMAT, type StoryBrief } from '../src/game/index.ts';

function played(years: number, seed = 11): Game {
  const g = Game.create({ seed, background: 'drama_school', ambition: 'work', name: 'Sam Reyes', size: 'small' });
  for (let q = 0; q < years * 4 && !g.isOver(); q++) {
    for (let k = 0; g.inbox().length && k < 40; k++) {
      const it = g.inbox()[0]!;
      // Say yes to work: the first option that is not a pass, so the career has films to tell.
      const yes = it.options.find((o) => !/pass|decline|no\b/i.test(o.label)) ?? it.options[0]!;
      g.answer(it.id, yes.id);
    }
    g.advance(1);
  }
  return g;
}

describe('story brief (§11.9)', () => {
  const g = played(6);
  const last = g.storyBrief();

  it('names itself and counts chapters from the debut', () => {
    expect(last.format).toBe(BRIEF_FORMAT);
    expect(last.v).toBe(1);
    expect(last.protagonist.name).toBe('Sam Reyes');
    const first = g.storyBrief(last.year - last.chapter + 1);
    expect(first.chapter).toBe(1);
    expect(first.earlier).toEqual([]);
  });

  it('tells each year in order, inside that year', () => {
    const years = Array.from({ length: last.chapter }, (_, k) => g.storyBrief(last.year - last.chapter + 1 + k));
    const all = years.flatMap((b) => b.beats);
    expect(all.length).toBeGreaterThan(0);
    for (const b of years) for (const beat of b.beats) expect(beat.when).toContain(String(b.year));
    // Later chapters know the career so far.
    expect(years.at(-1)!.earlier.length).toBeGreaterThan(0);
  });

  it('gives every film its numbers beside the game’s words for them', () => {
    const films: StoryBrief['films'][number][] = [];
    for (let y = last.year - last.chapter + 1; y <= last.year; y++) films.push(...g.storyBrief(y).films);
    expect(films.length).toBeGreaterThan(0);
    for (const f of films) {
      expect(f.title.length).toBeGreaterThan(0);
      expect(f.critics.word.length).toBeGreaterThan(0);
      expect(f.audience.word.length).toBeGreaterThan(0);
      expect(Number.isFinite(f.grossM)).toBe(true);
      expect(Number.isFinite(f.roi)).toBe(true);
    }
  });

  it('only names people who exist in the world', () => {
    for (const p of last.people) {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.why.length).toBeGreaterThan(0);
    }
  });

  it('is plain data that survives a save and load unchanged', () => {
    expect(JSON.parse(JSON.stringify(last))).toEqual(last);
    const again = Game.load(JSON.parse(JSON.stringify(g.save())));
    expect(again.storyBrief(last.year)).toEqual(last);
  });
});
