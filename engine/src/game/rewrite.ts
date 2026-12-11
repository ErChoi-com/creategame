/**
 * open-calendar §14.11: the rewrite a film needs for the parts added past its usual cast, whoever added them. The
 * film's writer does it at once, the script loses by the size of the added parts and the rewriter's craft, and an
 * outside pen is paid off screen. On a film you direct, you may then hand the rewrite to someone else.
 */
import { clamp } from '../core/util.ts';
import type { ActionView } from '../core/interfaces.ts';
import { personName } from '../core/names.ts';
import { addedPartScriptLoss } from '../director/notes.ts';
import { ensure } from '../contacts/edges.ts';
import { WorldAction, money } from './actions.ts';
import { addCash } from './cash.ts';
import { bookQuarters } from './calendar.ts';
import type { WorldDraft } from './draft.ts';
import { addRole } from './identity.ts';
import { changeScript, partSizes, payOffScreen, player, pushItem, scriptGainShare, setScript } from './inbox.ts';
import { living, studioSays, willingWriters, writerFee } from './market.ts';
import { ROLE, STAGE, yearOf, type World } from './world.ts';

/** How many outside rewriters you are offered, best first. */
const REWRITERS_SHOWN = 3;

type RewriteView = {
  readonly player: { readonly id: number };
  readonly people: { get(c: 'craft', i: number): number };
  readonly films: { get(c: 'cast0' | 'castN' | 'kind' | 'budget' | 'extraPay', i: number): number };
  readonly cast: { get(c: 'person' | 'billing', i: number): number };
};

/**
 * open-calendar §14.11: what the rewrite for the added parts costs with this rewriter. The script loses by the size
 * of the added parts and the rewriter's craft. An outside pen takes its draft fee, scaled by how much was added
 * next to the usual cast. Your own pen is free.
 */
export function rewriteTerms(w: RewriteView, me: number, film: number, writer: number): { loss: number; fee: number } {
  const { usual, added } = partSizes(w, film);
  const craft = w.people.get('craft', writer);
  const onScreen = w.films.get('budget', film) - w.films.get('extraPay', film);
  const fee = writer === me ? 0 : Math.round(writerFee(craft, onScreen) * (added / usual) * 1000) / 1000;
  return { loss: addedPartScriptLoss(added, craft), fee };
}

/** Pay (or, with a negative sum, take back) a rewrite fee. It is cost, not scale: it goes on the budget off screen. */
function payRewrite(d: WorldDraft, film: number, writer: number, fee: number): void {
  if (fee === 0) return;
  payOffScreen(d, film, fee);
  addCash(d, 'person', writer, fee);
}

/** Who rewrites a film for its added parts (see requireRewrite): its writer, else you on your own film, else the best willing pen. */
export function rewriterFor(d: WorldDraft, film: number): number {
  const pid = player(d).id;
  const director = d.films.get('director', film);
  const current = d.films.get('writer', film);
  if (current >= 0 && living(d.people, current)) return current;
  if (director === pid) return pid;
  return willingWriters(d, director, film).reduce((best, i) => (best < 0 || d.people.get('craft', i) > d.people.get('craft', best) ? i : best), -1);
}

/**
 * A film with added parts is rewritten before it shoots, whoever makes it. The film's writer does it at once, so no
 * answer is needed and none can be late. On a film you direct, you are then asked whether someone else should have
 * done it, when the writer is your call: that answer replaces the first rewrite. Without a living writer, your own
 * film falls to you, and anyone else's to the best writer who will work with its director.
 */
export function requireRewrite(d: WorldDraft, film: number): void {
  const pid = player(d).id;
  const director = d.films.get('director', film);
  const yours = director === pid;
  const writer = rewriterFor(d, film);
  if (writer < 0) return;
  const view = { player: { id: pid }, people: d.people, films: d.films, cast: d.cast };
  const { loss, fee } = rewriteTerms(view, yours ? pid : -1, film, writer);
  payRewrite(d, film, writer, fee);
  const moved = changeScript(d, film, -loss);
  const boss = yours ? pid : director;
  const done = d.emit('script_rewrite', [boss, ...(writer !== boss ? [writer] : [])], { film, writer, fee, scriptDelta: Math.round(moved * 10) / 10 });
  if (!yours || studioSays(d, film, 'writer')) return;
  const others = willingWriters(d, pid, film)
    .filter((i) => i !== writer)
    .sort((a, b) => d.people.get('craft', b) - d.people.get('craft', a) || a - b)
    .slice(0, REWRITERS_SHOWN);
  const choices = [writer, ...(writer !== pid ? [pid] : []), ...others];
  if (choices.length < 2) return;
  const options = choices.map((who) => new RewriteScript(film, who, writer, fee, moved));
  pushItem(d, { kind: 'rewrite', film, about: 'rewrite', options, defaultIndex: 0, deadline: d.field('q') }, [done]);
}

/** Who rewrites a film for the parts you added (§14.11). `first` already did it, was paid `paid` and moved the script by `moved`. */
export class RewriteScript extends WorldAction {
  readonly key = 'rewrite_script';
  readonly id: string;
  constructor(readonly film: number, readonly writer: number, readonly first: number, readonly paid: number, readonly moved: number) {
    super();
    this.id = `rewrite:${film}:${writer}`;
  }
  describe(w: World): ActionView {
    const me = w.player.id;
    const { loss, fee } = rewriteTerms(w, me, this.film, this.writer);
    const who = this.writer === me ? 'Rewrite it yourself' : `${personName(w.seed, this.writer)} rewrites it`;
    const script = Math.round(clamp(w.films.get('script', this.film) - this.moved - loss, 5, 98));
    const share = Math.round(100 * scriptGainShare(w, this.film));
    return {
      id: this.id,
      group: 'directing',
      label: this.writer === this.first ? `${who} (as planned)` : who,
      detail: `The added parts cost the script ${Math.round(loss)} points here, leaving it at ${script}/100. With this cast the film keeps ${share}% of any later script gain.`,
      cost: fee > 0 ? money(fee) : 'free',
    };
  }
  apply(d: WorldDraft): void {
    const pid = player(d).id;
    if (this.writer === this.first || d.films.get('stage', this.film) === STAGE.dead) return;
    setScript(d, this.film, d.films.get('script', this.film) - this.moved);
    payRewrite(d, this.film, this.first, -this.paid);
    const view = { player: { id: pid }, people: d.people, films: d.films, cast: d.cast };
    const { loss, fee } = rewriteTerms(view, pid, this.film, this.writer);
    payRewrite(d, this.film, this.writer, fee);
    const moved = changeScript(d, this.film, -loss);
    if (this.writer === pid) addRole(d, pid, ROLE.writer);
    else {
      bookQuarters(d, this.writer, 1);
      ensure(d.edges, this.writer, pid, yearOf(d.field('q')));
    }
    d.emit('script_rewrite', [pid, ...(this.writer !== pid ? [this.writer] : [])], { film: this.film, writer: this.writer, fee, scriptDelta: Math.round(moved * 10) / 10, replaced: true });
  }
}
