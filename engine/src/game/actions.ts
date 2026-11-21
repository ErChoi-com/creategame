/**
 * design/open-calendar-redesign.md §4.1 and §5 — the Action objects. Each is a frozen,
 * already-parameterised choice; the player's click and an NPC's decision are the same object
 * (world-sim-plan §4.1 verb parity). `apply` changes a draft (used inside systems); `perform`
 * wraps it for one standalone change.
 */
import { FREE, type Action, type ActionView, type Cost, type GameEvent, type Outcome } from '../core/interfaces.ts';
import type { Rng } from '../core/rng.ts';
import { WorldDraft } from './draft.ts';
import type { World } from './world.ts';

export abstract class WorldAction implements Action<World> {
  abstract readonly key: string;
  abstract readonly id: string;

  cost(_w: World): Cost {
    return FREE;
  }

  abstract describe(w: World): ActionView;

  /** Why this choice can't be taken right now, in words; null when it can. */
  blocked(_w: World): string | null {
    return null;
  }

  /** Change the draft; return what happened. */
  abstract apply(d: WorldDraft, rng: Rng): GameEvent[];

  perform(w: World, rng: Rng): Outcome<World> {
    const d = new WorldDraft(w);
    const events = this.apply(d, rng);
    return { state: d.seal(), events };
  }
}

export function costWords(c: Cost): string {
  const parts: string[] = [];
  if (c.quarters) parts.push(c.quarters === 1 ? 'a quarter' : `${c.quarters} quarters`);
  if (c.money > 0) parts.push(money(c.money));
  if (c.money < 0) parts.push(`pays ${money(-c.money)}`);
  return parts.join(', ') || 'free';
}

export function money(m: number): string {
  const a = Math.abs(m);
  const s = a >= 1 ? `$${a.toFixed(a >= 10 ? 0 : 1)}M` : `$${Math.max(1, Math.round(a * 1000))}K`;
  return m < 0 ? `−${s}` : s;
}

export const event = (kind: string, person: number | null, text: string): GameEvent => ({ kind, person, text });
