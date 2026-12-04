import { describe, expect, it } from 'vitest';
import { createWorld, MEDIUM } from '../src/game/population.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { Game } from '../src/game/game.ts';
import {
  generateRottenTomatoesReview,
  trades,
  tradeArticles,
  filmReviews,
  type TradeArticle,
} from '../src/story/trades.ts';
import { STAGE } from '../src/game/world.ts';
import { clashed, nudge, workedTogether } from '../src/contacts/edges.ts';

function makeFilm(d: WorldDraft, studio: number, kind: number, genre: number, budget: number): number {
  const fid = d.films.add();
  d.films.set('studio', fid, studio);
  d.films.set('kind', fid, kind);
  d.films.set('genre', fid, genre);
  d.films.set('budget', fid, budget);
  d.films.set('stage', fid, STAGE.released);
  return fid;
}

describe('Hollywood Trades, Critics & Rumors Ecosystem (Part-10 §10.0, §12.1)', () => {
  const SEED = 42;

  describe('Rotten Tomatoes & Critic Consensus Generator', () => {
    it('generates authentic Tomatometer score and badges across critic spectrum', () => {
      // Acclaimed auteur film (critic 88, audience 85)
      const rtMasterpiece = generateRottenTomatoesReview(
        SEED,
        101,
        'The Long Signal',
        0, // drama
        88,
        85,
        'Sofia Lindqvist',
        'Alex Reyes',
      );

      expect(rtMasterpiece.tomatometer).toBeGreaterThanOrEqual(90);
      expect(rtMasterpiece.badge).toBe('certified_fresh');
      expect(rtMasterpiece.audienceBadge).toBe('hot');
      expect(rtMasterpiece.consensus).toContain('Alex Reyes');
      expect(rtMasterpiece.consensus).toContain('Sofia Lindqvist');
      expect(rtMasterpiece.reviews).toHaveLength(3);

      // Mid fresh studio film (critic 64, audience 70)
      const rtFresh = generateRottenTomatoesReview(
        SEED,
        102,
        'Midnight Crossing',
        2, // action
        64,
        70,
        'Marcus Doyle',
        'Jordan Walsh',
      );
      expect(rtFresh.tomatometer).toBeGreaterThanOrEqual(60);
      expect(rtFresh.tomatometer).toBeLessThan(85);
      expect(rtFresh.badge).toBe('fresh');

      // Panned disaster (critic 25, audience 30)
      const rtRotten = generateRottenTomatoesReview(
        SEED,
        103,
        'Broken Horizon',
        1, // comedy
        25,
        30,
        'Ines Sato',
        'Leo Calloway',
      );
      expect(rtRotten.tomatometer).toBeLessThan(20);
      expect(rtRotten.badge).toBe('rotten');
      expect(rtRotten.audienceBadge).toBe('spilled');
      expect(rtRotten.consensus.toLowerCase()).toMatch(/cliches|bloated|muddled|misfires|collapses/);
    });

    it('generates 3 distinct critic archetypes with authentic voices', () => {
      const rt = generateRottenTomatoesReview(
        SEED,
        104,
        'A Quiet Winter',
        0, // drama
        92,
        80,
        'Elena Vance',
        'Sam Thorne',
      );

      const [formalist, populist, cynic] = rt.reviews;

      // Formalist (Film Comment / IndieWire / Cahiers)
      expect(formalist?.archetype).toBe('formalist');
      expect(['Film Comment', 'IndieWire', 'Cahiers du Cinéma', 'Sight & Sound', 'Reverse Shot']).toContain(formalist?.publication);
      expect(formalist?.score).toBe('4/4');
      expect(formalist?.quote.toLowerCase()).toMatch(/mise-en-scène|cinematic|aesthetic|rhythm|framing|restraint/);

      // Populist (RogerEbert.com / Rolling Stone / Chicago Tribune)
      expect(populist?.archetype).toBe('populist');
      expect(['RogerEbert.com', 'Rolling Stone', 'Chicago Tribune', 'Empire', 'Associated Press']).toContain(populist?.publication);
      expect(['A', 'B+']).toContain(populist?.score);
      expect(populist?.quote.toLowerCase()).toMatch(/crowd-pleasing|heartfelt|magic|thrills|energy|resonance/);

      // Cynic (The New Yorker / Slant / The Ankler)
      expect(cynic?.archetype).toBe('cynic');
      expect(['The New Yorker', 'Slant Magazine', 'The Ankler', 'Boston Globe', 'New York Magazine']).toContain(cynic?.publication);
      expect(cynic?.score).toBe('3.5/4');
      expect(cynic?.quote.toLowerCase()).toMatch(/studio committee|sharp|mean|entertaining|rare commercial beast/);
    });

    it('guarantees deterministic reproducibility for identical inputs', () => {
      const a = generateRottenTomatoesReview(SEED, 205, 'The Silver Frontier', 6, 75, 72, 'Dev Patel', 'Nora Ward');
      const b = generateRottenTomatoesReview(SEED, 205, 'The Silver Frontier', 6, 75, 72, 'Dev Patel', 'Nora Ward');
      expect(a).toEqual(b);
    });
  });

  describe('Event-Driven Trade News & Scoops', () => {
    it('reports Alan Smithee disowning fallout with top priority', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 1, 0, 35);

      // Log disowned cut
      d.emit('edit_cut', [1], { film: fid, choice: 'compromise', disowned: true, testScore: 42 });
      const wSealed = d.seal();

      const year = 2026;
      const articles = tradeArticles(wSealed.log, SEED, year, { edges: wSealed.edges, people: wSealed.people, films: wSealed.films });

      const smitheeArticle = articles.find((a) => a.kind === 'fallout' && a.headline.includes('Alan Smithee'));
      expect(smitheeArticle).toBeDefined();
      expect(smitheeArticle?.outlet).toBe('hollywood_reporter');
      expect(smitheeArticle?.snippet).toContain('disastrous test screenings');

      // Verify backward-compatible string array includes Alan Smithee
      const strTrades = trades(wSealed.log, SEED, year);
      expect(strTrades.some((s) => s.includes('Alan Smithee'))).toBe(true);
    });

    it('reports blockbuster runaway hits and sleeper indie hits', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);

      // 1. Megahit tentpole ($450M gross, ROI 3.0)
      const megaFilm = makeFilm(d, 0, 2, 3, 150);
      d.emit('released', [1, 2], {
        film: megaFilm,
        director: 1,
        cast: [[2, 0, 0, 80, 85, 15, 0, 10]],
        budget: 150,
        gross: 450,
        roi: 3.0,
        critic: 78,
        audience: 88,
        genre: 3,
        kind: 2,
        installment: 1,
      });

      // 2. Sleeper indie ($3M budget, $45M gross, ROI 15.0)
      const indieFilm = makeFilm(d, 1, 0, 0, 3);
      d.emit('released', [3, 4], {
        film: indieFilm,
        director: 3,
        cast: [[4, 0, 0, 90, 92, 0.5, 0, 15]],
        budget: 3,
        gross: 45,
        roi: 15.0,
        critic: 92,
        audience: 86,
        genre: 0,
        kind: 0,
        installment: 1,
      });

      const wSealed = d.seal();
      const articles = tradeArticles(wSealed.log, SEED, 2026);

      const boffo = articles.find((a) => a.headline.includes('BOX OFFICE BOFFO'));
      expect(boffo).toBeDefined();
      expect(boffo?.outlet).toMatch(/deadline|variety/);
      expect(boffo?.headline).toContain('runaway hit');

      const indieHit = articles.find((a) => a.headline.includes('INDIE SENSATION'));
      expect(indieHit).toBeDefined();
      expect(indieHit?.outlet).toBe('indiewire');
      expect(indieHit?.snippet).toContain('artistic conviction');
    });

    it('reports festival premiere standing ovations and buzz', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 0, 0, 8);

      // Buzz is a number (game/production.ts); this test once fed a word and hid that the trades never matched it.
      d.emit('festival_premiere', [1, 2], {
        film: fid,
        festival: 'cannes',
        buzz: 13,
        acquired: true,
      });

      const wSealed = d.seal();
      const articles = tradeArticles(wSealed.log, SEED, 2026);

      const fest = articles.find((a) => a.kind === 'festival');
      expect(fest).toBeDefined();
      expect(fest?.headline).toContain('CANNES DISPATCH');
      expect(fest?.headline).toContain('furious 9-minute standing ovation');
      expect(fest?.snippet).toContain('bidding war');
    });

    it('a premiere with no buzz reports no ovation', () => {
      // Bug: a film only a buyer liked (buzz 0) got "thunderous applause" and a "0 buzz" news line.
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 0, 0, 8);
      d.emit('festival_premiere', [1, 2], { film: fid, festival: 'sundance', buzz: 0, acquired: true });
      const fest = tradeArticles(d.seal().log, SEED, 2026).find((a) => a.kind === 'festival');
      expect(fest?.headline).not.toContain('ovation');
      expect(fest?.snippet).toContain('quiet room');
    });

    it('reports franchise holdouts and recast drama', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 2, 3, 100);

      d.emit('holdout', [2, 5], {
        film: fid,
        held: true,
        result: 'recast',
        tookIt: 5,
        fee: 12,
      });

      const wSealed = d.seal();
      const articles = tradeArticles(wSealed.log, SEED, 2026);

      const recast = articles.find((a) => a.headline.includes('RECAST BOMBSHELL'));
      expect(recast).toBeDefined();
      expect(recast?.outlet).toBe('deadline');
      expect(recast?.personIds).toContain(2);
      expect(recast?.personIds).toContain(5);
    });

    it('reports awards glory and category fraud scandals', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 4, 0, 15);

      d.emit('won', [2], { film: fid, category: 'lead' });
      d.emit('campaign', [3], { film: fid, caught: true, fraud: true, spend: 2.5 });

      const wSealed = d.seal();
      const articles = tradeArticles(wSealed.log, SEED, 2026);

      const win = articles.find((a) => a.headline.includes('AWARDS TRIUMPH'));
      expect(win).toBeDefined();
      expect(win?.headline).toContain('wins best lead performance');

      const scandal = articles.find((a) => a.headline.includes('AWARDS SCANDAL'));
      expect(scandal).toBeDefined();
      expect(scandal?.headline).toContain('category fraud');
    });
  });

  describe('Relationship-Driven Rumors, Feuds & Dramas', () => {
    it('generates on-set feud rumor when co-stars have clash or toxic affinity in Contacts', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 1, 0, 25);

      const actorA = 10;
      const actorB = 11;

      // Ensure edge and set negative affinity / clash
      clashed(d.edges, actorA, actorB, 2026);
      nudge(d.edges, actorA, actorB, -25, 2026);

      // Release film with both actors
      d.emit('released', [1, actorA, actorB], {
        film: fid,
        director: 1,
        cast: [
          [actorA, 0, 0, 70, 70, 5, 0, 0],
          [actorB, 1, 1, 70, 70, 4, 0, 0],
        ],
        budget: 25,
        gross: 60,
        roi: 1.5,
        critic: 68,
        audience: 72,
        genre: 0,
        kind: 1,
        installment: 1,
      });

      const wSealed = d.seal();
      const articles = tradeArticles(wSealed.log, SEED, 2026, { edges: wSealed.edges, people: wSealed.people, films: wSealed.films });

      const feudRumor = articles.find((a) => a.kind === 'rumor' && a.headline.includes('FROSTY ON SET'));
      expect(feudRumor).toBeDefined();
      expect(feudRumor?.outlet).toBe('puck');
      expect(feudRumor?.isRumor).toBe(true);
      expect(feudRumor?.personIds).toContain(actorA);
      expect(feudRumor?.personIds).toContain(actorB);
      expect(feudRumor?.headline).toContain('toxic tension');
      expect(feudRumor?.snippet).toContain('barely spoke');
    });

    it('generates romance rumors or blind items when co-stars have high positive affinity', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 1, 5, 20);

      const actorA = 20;
      const actorB = 21;

      // High affinity romance edge
      workedTogether(d.edges, actorA, actorB, 55, 2026);

      d.emit('released', [1, actorA, actorB], {
        film: fid,
        director: 1,
        cast: [
          [actorA, 0, 0, 75, 80, 6, 0, 0],
          [actorB, 1, 1, 75, 80, 5, 0, 0],
        ],
        budget: 20,
        gross: 70,
        roi: 2.1,
        critic: 75,
        audience: 82,
        genre: 5, // romance
        kind: 1,
        installment: 1,
      });

      const wSealed = d.seal();
      const articles = tradeArticles(wSealed.log, SEED, 2026, { edges: wSealed.edges, people: wSealed.people, films: wSealed.films });

      const romanceOrBlind = articles.find((a) => a.isRumor && (a.kind === 'blind_item' || a.headline.includes('Romance rumors') || a.headline.includes('BLIND ITEM')));
      expect(romanceOrBlind).toBeDefined();
      expect(romanceOrBlind?.outlet).toBe('puck');
      expect(romanceOrBlind?.personIds).toContain(actorA);
      expect(romanceOrBlind?.personIds).toContain(actorB);
    });

    it('generates on-set friction rumors from method immersion moments', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 0, 0, 10);

      d.emit('moment', [14], {
        film: fid,
        moment: 'method',
        choice: 'live_it',
        landed: true,
        gamble: true,
        delta: 2.5,
      });

      const wSealed = d.seal();
      const articles = tradeArticles(wSealed.log, SEED, 2026);

      const methodRumor = articles.find((a) => a.kind === 'rumor' && a.headline.includes('method immersion'));
      expect(methodRumor).toBeDefined();
      expect(methodRumor?.outlet).toBe('puck');
      expect(methodRumor?.isRumor).toBe(true);
      expect(methodRumor?.personIds).toContain(14);
      expect(methodRumor?.snippet).toContain('refused to break character');
    });

    it('reports director jail town whispers when director trust is frozen', () => {
      const w = createWorld(SEED, MEDIUM);
      const d = new WorldDraft(w);
      const fid = makeFilm(d, 0, 1, 0, 40);

      d.emit('studio_expectation', [7], {
        film: fid,
        expectation: 'commercial',
        met: false,
        deltaTrust: -18,
        inJail: true,
      });

      const wSealed = d.seal();
      const articles = tradeArticles(wSealed.log, SEED, 2026);

      const jailRumor = articles.find((a) => a.headline.includes('DIRECTOR JAIL'));
      expect(jailRumor).toBeDefined();
      expect(jailRumor?.outlet).toBe('puck');
      expect(jailRumor?.isRumor).toBe(true);
      expect(jailRumor?.personIds).toContain(7);
      expect(jailRumor?.snippet).toContain('penalty box');
    });
  });

  describe('Game Facade & MCP Integration', () => {
    it('Game facade exposes trades(), tradeArticles(), and filmReviews() seamlessly', () => {
      const g = Game.create({ seed: SEED, background: 'drama_school', ambition: 'work', size: 'small', warmupYears: 1 });

      // Run forward 1 year so there are releases and industry events
      for (let q = 0; q < 4; q++) g.advance();

      const year = 2026;
      const headlines = g.trades(year);
      expect(Array.isArray(headlines)).toBe(true);
      if (headlines.length > 0) {
        expect(headlines[0]).toMatch(/^\[(Deadline|Variety|The Hollywood Reporter|IndieWire|Puck News)\]/);
      }

      const articles = g.tradeArticles(year, 10);
      expect(Array.isArray(articles)).toBe(true);
      if (articles.length > 0) {
        const first = articles[0] as TradeArticle;
        expect(first.outlet).toBeDefined();
        expect(first.headline).toBeDefined();
        expect(first.byline).toBeDefined();
        expect(first.snippet).toBeDefined();
        expect(first.year).toBe(year);
      }

      // Check filmReviews on a released film
      const filmIds = (g as any).w.films.size;
      for (let fid = 0; fid < filmIds; fid++) {
        if ((g as any).w.films.get('stage', fid) === STAGE.released) {
          const rev = g.filmReviews(fid);
          expect(rev).not.toBeNull();
          expect(rev?.filmId).toBe(fid);
          expect(rev?.reviews).toHaveLength(3);

          // Verify standalone function works identically
          const standaloneRev = filmReviews((g as any).w.log, SEED, fid);
          expect(standaloneRev).toEqual(rev);
          break;
        }
      }
    });
  });
});
