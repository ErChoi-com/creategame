/** engine/DESIGN.md §11.9: the same history exists for every NPC, and "you" only ever means the player. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/index.ts';
import { filmography, history } from '../src/story/history.ts';

const g = Game.create({ seed: 3, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 3 });
const w = g.state;

describe('another person’s films', () => {
  // Bug: person() worded every row as the player's: "director": "you", "Your first film as a director.", "Your film".
  it('are never worded as yours', () => {
    let directed = 0;
    for (let id = 0; id < w.people.count; id++) {
      if (id === w.player.id) continue;
      const films = g.person(id).films;
      directed += films.filter((r) => r.roles.directing).length;
      for (const r of films) {
        // The rows' own wording. "you" as a director or writer is right only when it names the player, who has no credits here.
        const wording = [r.whatItDid ?? '', ...r.reveal.flat(), ...r.finance.map(([label]) => label)];
        expect(wording.join(' | '), `person ${id}, film ${r.film}`).not.toMatch(/\bYour (first|breakout|film|work|pay)\b|typecast you|cost you|your career|On the day it felt/);
        expect([r.director, r.writer, ...r.costars], `person ${id}, film ${r.film}`).not.toContain('you');
      }
    }
    expect(directed).toBeGreaterThan(0);
  });

  // Bug: every film that jumped someone's Heat by 10 from a small part was called their breakout (five in one career).
  it('have at most one breakout each', () => {
    let broke = 0;
    for (let id = 0; id < w.people.count; id++) {
      const n = g.person(id).films.filter((r) => /breakout/.test(r.whatItDid ?? '')).length;
      expect(n, `person ${id}`).toBeLessThanOrEqual(1);
      broke += n;
    }
    expect(broke).toBeGreaterThan(0);
  });

  // Bug: your own id came back under a made-up name.
  it('use your own name for you', () => {
    const named = Game.create({ seed: 3, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1, name: 'Ada Quill' });
    expect(named.person(named.state.player.id).name).toBe('Ada Quill');
  });

  // The player's own rows keep "you", and so does the player's name on someone else's row.
  it('say "you" only where it means the player', () => {
    const id = Array.from({ length: w.people.count }, (_, i) => i).find((i) => g.person(i).films.some((r) => r.roles.directing))!;
    const h = history(w.log, w.seed, id, w.people.get('born', id));
    const own = filmography(h).find((r) => r.roles.directing)!;
    expect(own.director).toBe('you');
    expect(own.reveal[0]![0]).toBe('Your film');
    // Read by someone in the cast: the director is now a name, and the reader is the costar called "you".
    const reader = h.credits.find((c) => c.film === own.film)!.cast.map((x) => x[0] as number).find((x) => x !== id)!;
    const seen = filmography(h, reader).find((r) => r.film === own.film)!;
    expect(seen.director).not.toBe('you');
  });
});
