/**
 * open-calendar §14.11, the studio's side (user 2026-12-11: "NPCs should have unlimited parts too, although that
 * also comes with its own sets of cons"). A studio can add parts past a film's usual cast as you can, on the same
 * terms: the added name's fee is new money on the budget, the set gets more chaotic, the script is rewritten for
 * the new parts and loses for it, and each name adds a share of the draw and of the acting still missing, a
 * smaller share for every name before it (actor/standing.ts drawWithMoreNames).
 *
 * This file is how a studio reads one more name before it asks anyone: the film as cast so far, every
 * performance at what it can expect (production.ts expectedPerformance), what the film would be worth to it
 * (film_sale.ts worthTo) with and without the name, less what the name costs. Its own habits enter through that
 * worth: a studio that leans on stars markets a starrier film harder, its tech and its terms set what it keeps,
 * and its usual return sets how much a dollar spent here has to earn. The asking is in market.ts castFilm.
 */
import { resolveReception } from '../actor/reception.ts';
import { calculateOverage } from '../director/shoot_style.ts';
import { clamp } from '../core/util.ts';
import { worldBooks } from '../studio/books.ts';
import type { WorldDraft } from './draft.ts';
import { worthTo, type Finished } from './film_sale.ts';
import { player } from './inbox.ts';
import { addedNameChaos, commandOf } from './market.ts';
import { rewriteTerms } from './rewrite.ts';
import { castCraft, expectedPerformance, filmDraw, receptionBasis, type ReceptionBasis } from './production.ts';

/** One more part, and who the studio has in mind for it at what fee. */
export interface AddedName { readonly person: number; readonly billing: number; readonly part: Parameters<typeof expectedPerformance>[3]; readonly fee: number }

/** The film as its studio reads it before the shoot (see the file note). Read once, then weigh each name against it. */
export interface CastReading {
  readonly film: number;
  readonly studio: number;
  /** Who rewrites the film for its added parts; -1 for nobody. */
  readonly writer: number;
  readonly basis: ReceptionBasis;
  /** Each cast row's expected performance, by its place on the film. */
  readonly perfs: readonly number[];
  readonly worth: number;
  /** What the parts already added cost the script and the rewrite. */
  readonly rewrite: { readonly loss: number; readonly fee: number };
}

type View = Parameters<typeof rewriteTerms>[0] & Parameters<typeof filmDraw>[0] & Parameters<typeof castCraft>[0];

/** The film's rows with each performance read ahead, and `extra` as one more row after them. */
function readAhead(d: WorldDraft, film: number, perfs: readonly number[], extra?: AddedName & { readonly perf: number }): View {
  const c0 = d.films.get('cast0', film);
  const n = d.films.get('castN', film);
  const films = { get: (col: 'cast0' | 'castN' | 'kind' | 'budget' | 'extraPay', i: number): number => (i === film && col === 'castN' && extra ? n + 1 : i === film && col === 'extraPay' && extra ? d.films.get(col, i) + extra.fee : d.films.get(col, i)) };
  const cast = {
    get: (col: 'person' | 'billing' | 'perf', row: number): number => {
      if (row === c0 + n && extra) return col === 'person' ? extra.person : col === 'billing' ? extra.billing : extra.perf;
      return col === 'perf' ? perfs[row - c0] ?? 0 : d.cast.get(col, row);
    },
  };
  return { player: { id: player(d).id }, people: d.people, films, cast };
}

/** The film read with these rows: its reception at no luck, and what that is worth to the studio. */
function worthWith(d: WorldDraft, seed: number, r: Pick<CastReading, 'film' | 'studio' | 'basis'>, view: View, scriptLoss: number): number {
  const { basis, film } = r;
  const dir = d.films.get('director', film);
  const craft = castCraft(view, film, d.field('norms')?.perf, dir >= 0 ? commandOf(d.people, dir) : 45);
  const draw = filmDraw(view, film, d.field('norms')?.star);
  const known = { ...basis.known, craft, starPower: draw, script: clamp(basis.known.script - scriptLoss, 5, 98) };
  const cut = resolveReception(known, [0, 0, 0, 0]);
  const x: Finished = { basis: { ...basis, craft, draw, known }, quality: cut.quality, audience: cut.audience, critic: cut.critic };
  return worthTo(d, seed, film, r.studio, x, 0);
}

/** Read a film as cast so far (see CastReading). `writer` rewrites it for any added parts. */
export function readCast(d: WorldDraft, seed: number, film: number, writer: number): CastReading {
  const c0 = d.films.get('cast0', film);
  const perfs: number[] = [];
  for (let k = 0; k < d.films.get('castN', film); k++) {
    const i = d.cast.get('person', c0 + k);
    perfs.push(i < 0 ? 0 : expectedPerformance(d, film, i, { type: d.cast.get('type', c0 + k), charAge: d.cast.get('charAge', c0 + k), prep: d.cast.get('prep', c0 + k) }, d.cast.get('mod', c0 + k)));
  }
  const basis = receptionBasis(d, seed, film, d.field('norms')?.window ?? 1);
  const studio = d.films.get('studio', film);
  const view = readAhead(d, film, perfs);
  const rewrite = writer >= 0 ? rewriteTerms(view, -1, film, writer) : { loss: 0, fee: 0 };
  return { film, studio, writer, basis, perfs, rewrite, worth: worthWith(d, seed, { film, studio, basis }, view, rewrite.loss) };
}

/**
 * What adding `name` would earn the studio past its cost, in $M: the film's worth to it with the name less without,
 * over what its money usually returns, less the fee, the rewrite's fee and the overrun the extra chaos is expected
 * to cause. Above 0, the name pays for itself.
 */
export function addedPartGain(d: WorldDraft, seed: number, reading: CastReading, name: AddedName): number {
  const { film, writer, basis } = reading;
  const perf = expectedPerformance(d, film, name.person, name.part);
  const view = readAhead(d, film, reading.perfs, { ...name, perf });
  const rewrite = writer >= 0 ? rewriteTerms(view, -1, film, writer) : { loss: 0, fee: 0 };
  const worth = worthWith(d, seed, reading, view, rewrite.loss);
  // The set: one more name to manage, a bigger one more so (§7.6), and an overrun costs a share of what is on screen.
  const dir = d.films.get('director', film);
  const chaos = d.films.get('chaos', film);
  const more = Math.min(0.95, chaos + addedNameChaos(d.people, name.person));
  const overrun = (x: number): number => (dir >= 0 ? Math.max(0, calculateOverage(d.people.get('drive', dir), x, d.people.get('craft', dir))) : 0);
  const overrunCost = basis.budget * 0.4 * (overrun(more) - overrun(chaos));
  const st = reading.studio;
  const hurdle = Math.max(1 + worldBooks(seed).interest, st >= 0 ? d.studios.get('usualRoi', st) : 0);
  return (worth - reading.worth) / hurdle - name.fee - (rewrite.fee - reading.rewrite.fee) - overrunCost;
}
