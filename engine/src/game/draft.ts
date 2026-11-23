/**
 * A world being changed (world-sim-plan §7.2's copy-on-write store, open-calendar §4.2): each
 * table gets a draft the first time a system touches it; seal() returns a new World that shares
 * every table nobody touched. Systems and actions are pure: World in, World out.
 */
import type { TableDraft } from '../core/store.ts';
import type { EventValue } from '../core/events.ts';
import { slotsOf } from '../contacts/edges.ts';
import type { CAST, EDGES, FILMS, FRANCHISES, PEOPLE, STUDIOS, World } from './world.ts';

export class WorldDraft {
  private p?: TableDraft<typeof PEOPLE>;
  private e?: TableDraft<typeof EDGES>;
  private f?: TableDraft<typeof FILMS>;
  private c?: TableDraft<typeof CAST>;
  private s?: TableDraft<typeof STUDIOS>;
  private fr?: TableDraft<typeof FRANCHISES>;
  patch: { -readonly [K in keyof World]?: World[K] } = {};

  constructor(readonly base: World) {}

  get people(): TableDraft<typeof PEOPLE> { return (this.p ??= this.base.people.draft()); }
  get edges(): TableDraft<typeof EDGES> { return (this.e ??= this.base.edges.draft()); }
  get films(): TableDraft<typeof FILMS> { return (this.f ??= this.base.films.draft()); }
  get cast(): TableDraft<typeof CAST> { return (this.c ??= this.base.cast.draft()); }
  get studios(): TableDraft<typeof STUDIOS> { return (this.s ??= this.base.studios.draft()); }
  get franchises(): TableDraft<typeof FRANCHISES> { return (this.fr ??= this.base.franchises.draft()); }

  /** The current value of a world field, with this draft's patch applied. */
  field<K extends keyof World>(k: K): World[K] {
    return (k in this.patch ? this.patch[k] : this.base[k]) as World[K];
  }

  set<K extends keyof World>(k: K, v: World[K]): void {
    this.patch[k] = v;
  }

  /** Append a fact to the world event log; returns its id (for later `causes`). */
  emit(kind: string, actors: readonly number[], data: { readonly [k: string]: EventValue }, causes: readonly number[] = []): number {
    const out = this.field('log').append({ t: this.field('q'), kind, actors, data, causes });
    this.set('log', out.log);
    return out.id;
  }

  private nearSet?: Set<number>;

  /**
   * The player and anyone within two steps of them (§12.2): they get full-detail events;
   * everyone else gets coarse ones.
   */
  near(person: number): boolean {
    if (!this.nearSet) {
      const s = new Set<number>();
      const me = this.field('player').id;
      if (me >= 0) {
        s.add(me);
        for (const r of slotsOf(this.edges, me)) {
          const o = this.edges.get('other', r);
          s.add(o);
          for (const r2 of slotsOf(this.edges, o)) s.add(this.edges.get('other', r2));
        }
      }
      this.nearSet = s;
    }
    return this.nearSet.has(person);
  }

  seal(): World {
    return Object.freeze({
      ...this.base,
      ...this.patch,
      ...(this.p ? { people: this.p.seal() } : {}),
      ...(this.e ? { edges: this.e.seal() } : {}),
      ...(this.f ? { films: this.f.seal() } : {}),
      ...(this.c ? { cast: this.c.seal() } : {}),
      ...(this.s ? { studios: this.s.seal() } : {}),
      ...(this.fr ? { franchises: this.fr.seal() } : {}),
    });
  }
}
