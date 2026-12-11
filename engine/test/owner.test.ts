/**
 * Owner interference (game/market.ts company-level defaults, game/playeractions.ts owner
 * actions, game/game.ts status): the audit, the reuse, and the actions.
 *
 * AUDIT — the default company actions the engine already had, by kind (indie 0, mid 1,
 * prestige 2, blockbuster 3, streamer 4, media group 5), NPC-owned and player-owned alike:
 * - slating / greenlighting: slate() — all five film-making kinds; a group makes none
 *   (filmsPerYear 0), it only owns studios that do.
 * - development / greenlight odds: stepDevelopment() — any film in development, any kind.
 * - firing a director: stepDevelopment() -> fireDirector() — any kind, troubled projects only.
 * - script notes / rewrites: only automatic requireRewrite (added parts) and, for films the
 *   player directs, the studio's note beats plus HireWriter. NPC directors at NPC studios
 *   got NO discretionary note — that default was MISSING, so stepDevelopment now orders one
 *   (orderRewrite, boss = the director) on a troubled project with a weak script.
 * - killing a project: only passive momentum death in stepDevelopment — no explicit kill
 *   existed, so killProject() was added at company level and the momentum branch now calls it.
 * - replacing a director with a named one: no default existed (fireDirector picks the best
 *   it can find) — replaceDirector() was added at company level and fireDirector delegates.
 * - budgeting: changeBudget()/setBudget() existed (fees, overruns); no boss set-budget action.
 * - casting / recast: casting() + recast() — all kinds, automatic every quarter; no
 *   on-demand trigger existed, so studioRecast() + presentOffers() were factored out of
 *   casting() and the owner calls the same ones.
 * - release: release() — all kinds, on the film's release quarter; no move-date action existed.
 * - slate strategy: tendencies are DERIVED from seed and kind (nothing stored), so no
 *   strategy could be set — the STUDIOS riskShift column (0 on old saves) was added, and
 *   effectiveRiskAppetite() applies it to greenlight difficulty and the firing temper.
 * - debt / borrowing: the shared debt system (game/debt.ts) already covers every studio kind
 *   including groups, in slate() and yearly.ts.
 * What is still NOT settable: genre taste, marketing push and distribution leverage stay
 * derived per studio; a media group has no slate of its own, so its strategy is its
 * subsidiaries' — OwnerSetStrategy on a group fans out to every studio under it.
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game.ts';
import { WorldDraft } from '../src/game/draft.ts';
import { fromSave, toSave } from '../src/game/save.ts';
import { Purpose, Rng, stream } from '../src/core/rng.ts';
import { bookingMask, FLAG, ROLE, STAGE } from '../src/game/world.ts';
import { setMomentum, setScript } from '../src/game/inbox.ts';
import { STUDIO_KINDS, makesFilms } from '../src/studio/studios.ts';
import { studioTendencies } from '../src/studio/tendencies.ts';
import { Company, MediaGroup, Studio } from '../src/game/company.ts';
import {
  commissionDraft, effectiveRiskAppetite, filmNeedsRecast, fireChance, fireFactorsFor,
  killProject, newFilm, orderRewrite, stepDevelopment, type FireFactors,
} from '../src/game/market.ts';
import {
  OwnerFireDirector, OwnerKillProject, OwnerReplaceDirector, OwnerScriptNote,
  OwnerSetBudget, OwnerSetStrategy, StudioFilm,
} from '../src/game/playeractions.ts';

function ownedGame(seed = 7): { g: Game; studio: number } {
  const g = Game.create({ seed, background: 'drama_school', ambition: 'franchise', size: 'small', warmupYears: 2 });
  g.adminSetPlayer({ cash: 300 });
  g.perform('company:start:0');
  const studio = (g.status() as { companies: { id: number }[] }).companies[0]!.id;
  return { g, studio };
}

function npcDirector(g: Game): number {
  const p = g.state.people;
  const pid = g.state.player.id;
  for (let k = 0; k < p.count; k++) {
    if (k === pid) continue;
    if (!(p.get('role', k) & ROLE.director)) continue;
    if ((p.get('flags', k) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
    return k;
  }
  throw new Error('no npc director');
}

/** A development film at the player's studio, directed by an NPC, script 50, momentum 0.5. */
function devFilm(g: Game, studio: number, script = 50, momentum = 0.5): { g: Game; film: number; director: number } {
  const d = new WorldDraft(g.state);
  const r = stream(7, Purpose.slate, 0, 0);
  const film = newFilm(d, r, studio, 'studio', 8, 50, -1, 0, true, false);
  const director = npcDirector(g);
  d.films.set('stage', film, STAGE.development);
  d.films.set('director', film, director);
  setScript(d, film, script);
  setMomentum(d, film, momentum);
  return { g: Game.load(toSave(d.seal())), film, director };
}

/** An Rng seed whose first chance() call lands the way the test needs. */
function seedWhere(chance: number, want: boolean): number {
  for (let s = 1; s < 2000; s++) if (new Rng(s).chance(chance) === want) return s;
  throw new Error('no such seed');
}

type CompanyStatus = { companies: { id: number; riskShift: number; films: { film: number; title: string; stage: string; director: number; directorName: string | null; script: number; momentum: number; budget: number; animated: boolean }[] }[] };

describe('audit: which company kinds can do what', () => {
  it('five kinds make films, a media group does not', () => {
    expect(STUDIO_KINDS).toHaveLength(6);
    expect(STUDIO_KINDS.map((k) => k.key)).toEqual(['indie', 'mid', 'prestige', 'blockbuster', 'streamer', 'group']);
    for (let k = 0; k < 5; k++) expect(makesFilms(k)).toBe(true);
    expect(makesFilms(5)).toBe(false);
  });

  it('a media group strategy fans out to the studios under it', () => {
    const { g, studio } = ownedGame();
    // A group with no studios still has no slate to steer.
    const d0 = new WorldDraft(g.state);
    d0.studios.set('kind', studio, 5);
    const gEmpty = Game.load(toSave(d0.seal()));
    expect(new OwnerSetStrategy(studio, 0.2).blocked(gEmpty.state)).toBe('A media group with no studios has no slate to steer.');
    // A second studio becomes the group's subsidiary, player-owned.
    const d = new WorldDraft(g.state);
    d.studios.set('kind', studio, 5);
    let sub = -1;
    for (let s = 0; s < d.studios.size; s++) {
      if (s !== studio && makesFilms(d.studios.get('kind', s))) { sub = s; break; }
    }
    expect(sub).toBeGreaterThanOrEqual(0);
    d.studios.set('playerOwned', sub, 1);
    d.studios.set('owner', sub, studio + 1);
    const g2 = Game.load(toSave(d.seal()));
    expect(new OwnerSetStrategy(studio, 0.2).blocked(g2.state)).toBeNull();
    g2.perform(`owner:strategy:${studio}:0.2`);
    expect(g2.state.studios.get('riskShift', studio)).toBeCloseTo(0.2, 6);
    expect(g2.state.studios.get('riskShift', sub)).toBeCloseTo(0.2, 6);
    expect(g2.events().some((e) => e.kind === 'strategy_set' && e.data.studio === studio)).toBe(true);
    // The subsidiary's development loop now reads the group's strategy.
    const d2 = new WorldDraft(g2.state);
    expect(effectiveRiskAppetite(d2, sub)).toBeCloseTo(studioTendencies(7, sub, d2.studios.get('kind', sub)).riskAppetite + 0.2, 6);
    // And setting it again is already its strategy.
    expect(new OwnerSetStrategy(studio, 0.2).blocked(g2.state)).toBe('That is already its strategy.');
  });

  it('Company.forRow returns a Studio for film kinds and a MediaGroup for kind 5', () => {
    const { g, studio } = ownedGame();
    const filmCompany = Company.forRow(g.state, studio);
    expect(filmCompany).toBeInstanceOf(Studio);
    expect(filmCompany.makesFilms).toBe(true);
    expect(filmCompany.filmsPerYear).toBeGreaterThan(0);
    const d = new WorldDraft(g.state);
    d.studios.set('kind', studio, 5);
    const g2 = Game.load(toSave(d.seal()));
    const group = Company.forRow(g2.state, studio);
    expect(group).toBeInstanceOf(MediaGroup);
    expect(group.makesFilms).toBe(false);
    expect(group.filmsPerYear).toBe(0);
    expect(group.libraryShare(g2.state.seed)).toBe(0);
  });

  it('greenlighting a film at a media group is blocked: it has no slate', () => {
    const { g, studio } = ownedGame();
    const d = new WorldDraft(g.state);
    d.studios.set('kind', studio, 5);
    const g2 = Game.load(toSave(d.seal()));
    expect(new StudioFilm(studio).blocked(g2.state)).toBe('A media group makes no films; greenlight at one of its studios.');
  });
});

describe('owner script note', () => {
  it('orders a rewrite through the same orderRewrite the studio and the director use', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const before = g2.state.films.get('script', film);
    const note = g2.availableActions().find((a) => a.id.startsWith(`owner:note:${film}:`) && a.blocked === null);
    expect(note).toBeDefined();
    g2.perform(note!.id);
    const hired = g2.events().filter((e) => e.kind === 'writer_hired' && e.data.film === film);
    expect(hired).toHaveLength(1);
    // The draft is a gamble, not a fixed gain: it moved, by the rewrite's own reading.
    expect(g2.state.films.get('script', film)).not.toBe(before);
    expect(g2.state.films.get('draftQ', film)).toBeGreaterThan(0);
  });

  it('commissionDraft and orderRewrite are the same draft: same inputs, same script', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const writer = g2.state.films.get('writer', film);
    const other = g2.availableActions().find((a) => a.id.startsWith(`owner:note:${film}:`) && a.blocked === null);
    const newWriter = Number(other!.id.split(':')[3]);
    expect(newWriter).not.toBe(writer);
    const d1 = new WorldDraft(fromSave(structuredClone(g2.save())));
    const d2 = new WorldDraft(fromSave(structuredClone(g2.save())));
    commissionDraft(d1, new Rng(42), film, newWriter);
    orderRewrite(d2, new Rng(42), film, newWriter, g2.state.player.id);
    expect(d1.films.get('script', film)).toBe(d2.films.get('script', film));
    expect(d1.films.get('momentum', film)).toBe(d2.films.get('momentum', film));
    expect(d1.films.get('writer', film)).toBe(d2.films.get('writer', film));
  });

  it('an NPC studio gives the same note on its own in development, when the script is weak', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    let noted = 0;
    for (let seed = 7; seed < 70; seed++) {
      const d = new WorldDraft(fromSave(structuredClone(g2.save())));
      stepDevelopment(d, seed);
      const g3 = Game.load(toSave(d.seal()));
      noted += g3.events().filter((e) => e.kind === 'writer_hired' && e.data.film === film).length;
    }
    expect(noted).toBeGreaterThan(0);
  });

  it('is blocked on a film you direct yourself — that takes director actions', () => {
    const { g, studio } = ownedGame();
    g.perform(`company:film:${studio}`, 10);
    const film = g.projects().at(-1)!.film;
    expect(g.state.films.get('director', film)).toBe(g.state.player.id);
    const writer = g.state.people.count - 1;
    expect(new OwnerScriptNote(film, writer).blocked(g.state)).toMatch(/rewrite it yourself/);
  });
});

describe('owner firing and replacing a director', () => {
  // Fuzz bad-text: a project still waiting for its director was offered "Fire undefined undefined from ...".
  it('a project with no director yet offers no fire or replace', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const d = new WorldDraft(g2.state);
    d.films.set('director', film, -1);
    const g3 = Game.load(toSave(d.seal()));
    const ids = g3.availableActions().map((a) => a.id);
    expect(ids.some((id) => id === `owner:fire:${film}` || id.startsWith(`owner:replace:${film}:`))).toBe(false);
    expect(ids).toContain(`owner:kill:${film}`);
    for (const a of g3.availableActions()) expect(a.label).not.toMatch(/undefined/);
  });

  it('a troubled project fires on the same chance and event as the quarterly loop', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film, director } = devFilm(g, studio);
    const d = new WorldDraft(g2.state);
    const chance = fireChance(fireFactorsFor(d, film));
    expect(chance).toBeGreaterThan(0);
    expect(chance).toBeLessThanOrEqual(0.35);
    new OwnerFireDirector(film).apply(d, new Rng(seedWhere(chance, true)));
    const g3 = Game.load(toSave(d.seal()));
    expect(g3.state.films.get('director', film)).not.toBe(director);
    expect(g3.state.films.get('director', film)).toBeGreaterThanOrEqual(0);
    const fired = g3.events().filter((e) => e.kind === 'director_fired' && e.data.film === film);
    expect(fired).toHaveLength(1);
    expect(fired[0]!.data.oldDirector).toBe(director);
    expect(fired[0]!.data.newDirector).toBe(g3.state.films.get('director', film));
    // The project continues under the replacement: still in development.
    expect(g3.state.films.get('stage', film)).toBe(STAGE.development);
  });

  it('a failed firing leaves the director in place and sours the production', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film, director } = devFilm(g, studio);
    const d = new WorldDraft(g2.state);
    const chance = fireChance(fireFactorsFor(d, film));
    new OwnerFireDirector(film).apply(d, new Rng(seedWhere(chance, false)));
    const g3 = Game.load(toSave(d.seal()));
    expect(g3.state.films.get('director', film)).toBe(director);
    expect(g3.state.films.get('momentum', film)).toBeLessThan(0.5);
    expect(g3.events().some((e) => e.kind === 'director_fire_failed' && e.data.film === film)).toBe(true);
  });

  it('replacing names the successor, through the same replaceDirector the loop uses', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film, director } = devFilm(g, studio);
    const p = g2.state.people;
    let successor = -1;
    for (let k = 0; k < p.count; k++) {
      if (k === director || k === g2.state.player.id) continue;
      if (!(p.get('role', k) & ROLE.director)) continue;
      if ((p.get('flags', k) & (FLAG.alive | FLAG.retired)) !== FLAG.alive) continue;
      successor = k;
      break;
    }
    expect(successor).toBeGreaterThanOrEqual(0);
    const d = new WorldDraft(g2.state);
    const chance = fireChance(fireFactorsFor(d, film));
    new OwnerReplaceDirector(film, successor).apply(d, new Rng(seedWhere(chance, true)));
    const g3 = Game.load(toSave(d.seal()));
    expect(g3.state.films.get('director', film)).toBe(successor);
    const fired = g3.events().filter((e) => e.kind === 'director_fired' && e.data.film === film);
    expect(fired).toHaveLength(1);
    expect(fired[0]!.data.newDirector).toBe(successor);
  });

  // Guards an NPC director who took over in development and was never booked for the shoot:
  // only the player's own film waited for its director's calendar, so a replacement could
  // direct two films in the same quarters. Every film now waits for, and books, its director.
  it('a greenlit film waits for its NPC director’s calendar and books them for the shoot', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film, director } = devFilm(g, studio, 95, 0.95);
    const q = g2.state.q;
    for (let seed = 1; seed < 200; seed++) {
      const d = new WorldDraft(g2.state);
      d.people.set('booked', director, 0b111); // busy this quarter and the next two
      stepDevelopment(d, seed);
      if (d.films.get('stage', film) !== STAGE.casting) continue;
      const start = d.films.get('start', film);
      expect(start).toBeGreaterThanOrEqual(q + 3);
      const mask = bookingMask(q, start, d.films.get('quarters', film));
      expect(mask).not.toBe(0);
      expect(d.people.get('booked', director) & mask).toBe(mask);
      return;
    }
    throw new Error('the film never greenlit');
  });

  it('a healthy project is near-unfireable and a troubled one is not', () => {
    const healthy: FireFactors = {
      trust: 20, momentum: 0.9, script: 85, standing: 70, prestige: 70, craft: 70, heat: 60,
      packageStrength: 80, difficulty: 0.5, budget: 20, genreHeat: 60, riskAppetite: 1.0,
      starAttached: true, inDirectorJail: false,
    };
    const troubled: FireFactors = {
      ...healthy, trust: -20, momentum: 0.3, script: 35, standing: 30, prestige: 30, craft: 30,
      heat: 10, packageStrength: 30, difficulty: 0.9, budget: 200, genreHeat: 20,
      riskAppetite: 0.6, starAttached: false, inDirectorJail: true,
    };
    expect(fireChance(healthy)).toBeLessThan(0.05);
    expect(fireChance(troubled)).toBeGreaterThan(0.25);
  });
});

describe('owner killing a project', () => {
  it('kills it through the same killProject the momentum death uses', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const before = g2.availableActions().find((a) => a.id === `owner:kill:${film}`);
    expect(before?.blocked).toBeNull();
    g2.perform(`owner:kill:${film}`);
    expect(g2.state.films.get('stage', film)).toBe(STAGE.dead);
    const killed = g2.events().filter((e) => e.kind === 'project_killed' && e.data.film === film);
    expect(killed).toHaveLength(1);
    expect(killed[0]!.data.cause).toBe('owner');
  });

  it('killProject is the same death the quarterly loop gives a project whose momentum dies', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio, 50, 0.05);
    const d = new WorldDraft(g2.state);
    killProject(d, film, 'momentum');
    expect(d.films.get('stage', film)).toBe(STAGE.dead);
    const g3 = Game.load(toSave(d.seal()));
    expect(g3.events().some((e) => e.kind === 'project_killed' && e.data.cause === 'momentum')).toBe(true);
  });

  it('is blocked once the film is past development', () => {
    const { g, studio } = ownedGame();
    g.perform(`company:film:${studio}`, 10);
    const film = g.projects().at(-1)!.film;
    // A studio film you direct is past development (casting): killing is still open there.
    expect(new OwnerKillProject(film).blocked(g.state)).toBeNull();
    const d = new WorldDraft(g.state);
    d.films.set('stage', film, STAGE.shooting);
    const g2 = Game.load(toSave(d.seal()));
    expect(new OwnerKillProject(film).blocked(g2.state)).toMatch(/Only a project still in development or casting/);
  });
});

describe('owner budget, release, recast and strategy', () => {
  // Bug (2026-12-11): a re-budget moved the studio's cash now, and the release charged the new budget again. A studio
  // film is paid once, at its release, at whatever its budget is then; a film you financed yourself still pays now.
  it('sets the budget the studio will pay at release and shakes the package', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const oldBudget = g2.state.films.get('budget', film);
    const oldCash = g2.state.studios.get('cash', studio);
    const oldMom = g2.state.films.get('momentum', film);
    g2.perform(`owner:budget:${film}`, 60);
    expect(g2.state.films.get('budget', film)).toBeCloseTo(60, 6);
    expect(oldBudget).not.toBeCloseTo(60, 6);
    expect(g2.state.studios.get('cash', studio)).toBeCloseTo(oldCash, 6);
    expect(g2.state.films.get('momentum', film)).toBeLessThan(oldMom);
    expect(g2.events().some((e) => e.kind === 'budget_changed' && e.data.film === film)).toBe(true);
  });

  it('cannot raise a budget the studio cannot cover', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    const cash = g2.state.studios.get('cash', studio);
    expect(new OwnerSetBudget(film, cash + 1000).blocked(g2.state)).toMatch(/only has/);
  });

  it('sets a slate strategy the development loop then reads', () => {
    const { g, studio } = ownedGame();
    g.perform(`owner:strategy:${studio}:0.2`);
    expect(g.state.studios.get('riskShift', studio)).toBeCloseTo(0.2, 6);
    expect(g.events().some((e) => e.kind === 'strategy_set' && e.data.riskShift === 0.2)).toBe(true);
    // A cautious studio runs a hotter firing temper on the same troubled film: it pulls
    // the plug sooner, while a bold one gives the project more rope.
    const { g: g2, film } = devFilm(g, studio);
    const d = new WorldDraft(g2.state);
    const bold = fireChance(fireFactorsFor(d, film));
    const d0 = new WorldDraft(g2.state);
    d0.studios.set('riskShift', studio, -0.4);
    const cautious = fireChance(fireFactorsFor(d0, film));
    expect(cautious).toBeGreaterThan(bold);
  });

  it('recast is blocked when nothing needs recasting, and the gate is the shared one', () => {
    const { g, studio } = ownedGame();
    g.perform(`company:film:${studio}`, 10);
    const film = g.projects().at(-1)!.film;
    expect(filmNeedsRecast(g.state, film)).toBe(false);
    // A fresh studio film is in casting, not booked/shooting, so the action is closed either way.
    expect(g.availableActions().some((a) => a.id === `owner:recast:${film}`)).toBe(false);
  });

  it('a release shift is blocked before the film shoots', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film } = devFilm(g, studio);
    expect(g2.availableActions().some((a) => a.id.startsWith(`owner:release:${film}:`))).toBe(false);
  });
});

describe('status surfaces owned-studio films', () => {
  it('lists the film with stage, director, script, momentum, budget and animation', () => {
    const { g, studio } = ownedGame();
    const { g: g2, film, director } = devFilm(g, studio);
    const company = (g2.status() as CompanyStatus).companies.find((c) => c.id === studio)!;
    expect(company).toBeDefined();
    expect(company.riskShift).toBe(0);
    const row = company.films.find((f) => f.film === film)!;
    expect(row).toBeDefined();
    expect(row.stage).toBe('development');
    expect(row.director).toBe(director);
    expect(row.directorName).toBeTruthy();
    expect(row.script).toBe(50);
    expect(row.momentum).toBe(0.5);
    expect(row.budget).toBeGreaterThan(0);
    expect(row.animated).toBe(false);
  });

  it('an animated film at the studio shows as animated', () => {
    const { g, studio } = ownedGame();
    g.perform(`company:film:${studio}:animated`, 10);
    const film = g.projects().at(-1)!.film;
    const company = (g.status() as CompanyStatus).companies.find((c) => c.id === studio)!;
    const row = company.films.find((f) => f.film === film)!;
    expect(row.animated).toBe(true);
  });
});
