/**
 * design/part-00 §0.4 and open-calendar §11.1(3) — the scoreboard: each ambition's measure, its
 * four milestones (each a news item with a real effect), and the obituary's verdict. engine/
 * DESIGN.md's table is the source of the thresholds.
 */
import { clamp } from '../core/util.ts';
import { AMBITIONS, AMBITION_NAMES, type Ambition } from '../actor/ambition.ts';
import type { WorldDraft } from './draft.ts';
import { player, pushNews, setPlayer } from './inbox.ts';
import { yearOf, type World } from './world.ts';

interface View {
  readonly age: number;
  readonly p: { get(c: string, i: number): number };
  readonly id: number;
  readonly credits: World['player']['credits'];
  readonly franchises: { get(c: string, i: number): number; size: number };
}

export interface MilestoneSource { readonly people: unknown; readonly franchises: unknown; readonly player: World['player']; readonly q: number }

function view(w: MilestoneSource): View {
  const p = w.people as View['p'];
  const id = w.player.id;
  return { age: yearOf(w.q) - p.get('born', id), p, id, credits: w.player.credits, franchises: w.franchises as View['franchises'] };
}

function leadFranchises(v: View): { installments: number; indisp: number }[] {
  const out: { installments: number; indisp: number }[] = [];
  for (let k = 0; k < v.franchises.size; k++) if (v.franchises.get('lead', k) === v.id) out.push({ installments: v.franchises.get('installments', k), indisp: v.franchises.get('indisp', k) });
  return out;
}

/** Billing-weighted Notices for the Work measure: leads count in full, supporting parts a little less. */
function workNotices(v: View): number[] {
  return v.credits.filter((c) => !c.directing && (c.billing === 'lead' || c.billing === 'supporting')).map((c) => c.notices - (c.billing === 'supporting' ? 4 : 0)).sort((a, b) => b - a);
}

export function best10(v: View): number {
  const n = workNotices(v).slice(0, 10);
  return n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0;
}

interface Milestone { readonly key: string; readonly text: string; readonly reached: (v: View) => boolean; readonly effect: 'heat' | 'prestige' }

export const MILESTONES: Record<Ambition, readonly Milestone[]> = {
  work: [
    { key: 'work1', text: 'A performance people talk about.', reached: (v) => workNotices(v).some((n) => n >= 68), effect: 'prestige' },
    { key: 'work2', text: 'Five performances people talk about.', reached: (v) => workNotices(v).filter((n) => n >= 68).length >= 5, effect: 'prestige' },
    { key: 'work3', text: 'A showcase for a great director.', reached: (v) => v.credits.some((c) => !c.directing && c.notices >= 70 && c.directorPrestige >= 55), effect: 'prestige' },
    { key: 'work4', text: 'A body of work: your best ten average 70 or better.', reached: (v) => workNotices(v).length >= 10 && best10(v) >= 70, effect: 'prestige' },
  ],
  prize: [
    { key: 'prize1', text: 'Your first honour.', reached: (v) => v.p.get('honours', v.id) >= 1, effect: 'prestige' },
    { key: 'prize2', text: 'Your first nomination.', reached: (v) => v.p.get('noms', v.id) >= 1, effect: 'heat' },
    { key: 'prize3', text: 'Your first win.', reached: (v) => v.p.get('wins', v.id) >= 1, effect: 'heat' },
    { key: 'prize4', text: 'A lifetime honour.', reached: (v) => v.age >= 60 && (v.p.get('noms', v.id) >= 3 || v.p.get('wins', v.id) >= 1), effect: 'prestige' },
  ],
  fortune: [
    { key: 'fortune1', text: 'Five million in the bank.', reached: (v) => v.p.get('peakCash', v.id) >= 5, effect: 'heat' },
    { key: 'fortune2', text: 'Twenty-five million.', reached: (v) => v.p.get('peakCash', v.id) >= 25, effect: 'heat' },
    { key: 'fortune3', text: 'A hundred million.', reached: (v) => v.p.get('peakCash', v.id) >= 100, effect: 'heat' },
    { key: 'fortune4', text: 'Seventy, and still rich.', reached: (v) => v.age >= 70 && v.p.get('cash', v.id) >= 20, effect: 'prestige' },
  ],
  run: [
    { key: 'run1', text: 'Five working years.', reached: (v) => v.p.get('workYears', v.id) >= 5, effect: 'prestige' },
    { key: 'run2', text: 'Fifteen working years.', reached: (v) => v.p.get('workYears', v.id) >= 15, effect: 'prestige' },
    { key: 'run3', text: 'Thirty working years.', reached: (v) => v.p.get('workYears', v.id) >= 30, effect: 'prestige' },
    { key: 'run4', text: 'Still working after 65.', reached: (v) => v.credits.some((c) => c.year - (yearOfBirth(v)) > 65), effect: 'prestige' },
  ],
  franchise: [
    { key: 'franchise1', text: 'Your first sequel.', reached: (v) => v.credits.some((c) => !c.directing && c.installment >= 2), effect: 'heat' },
    { key: 'franchise2', text: 'The third installment of something you lead.', reached: (v) => leadFranchises(v).some((f) => f.installments >= 3), effect: 'heat' },
    { key: 'franchise3', text: 'They can’t make it without you.', reached: (v) => leadFranchises(v).some((f) => f.indisp >= 60), effect: 'heat' },
    { key: 'franchise4', text: 'Five installments.', reached: (v) => leadFranchises(v).some((f) => f.installments >= 5), effect: 'heat' },
  ],
  voice: [
    { key: 'voice1', text: 'You directed a feature.', reached: (v) => v.p.get('dirCredits', v.id) >= 1, effect: 'prestige' },
    { key: 'voice2', text: 'A film of yours the critics loved.', reached: (v) => v.credits.some((c) => c.directing && c.critic >= 70), effect: 'prestige' },
    { key: 'voice3', text: 'Three features of your own.', reached: (v) => v.p.get('dirCredits', v.id) >= 3, effect: 'prestige' },
    { key: 'voice4', text: 'A signature: three features, and the critics on your side.', reached: (v) => v.p.get('dirCredits', v.id) >= 3 && v.p.get('dirCriticSum', v.id) / v.p.get('dirCredits', v.id) >= 65, effect: 'prestige' },
  ],
};

function yearOfBirth(v: View): number {
  return v.p.get('born', v.id);
}

/** Check the scored ambition's milestones; each newly reached one is news with a real bump. */
export function checkMilestones(d: WorldDraft): void {
  const pl = player(d);
  if (pl.id < 0) return;
  const v = view({ people: d.people, franchises: d.franchises, player: pl, q: d.field('q') });
  for (const m of MILESTONES[pl.ambition]) {
    if (pl.milestones.includes(m.key) || !m.reached(v)) continue;
    setPlayer(d, (x) => ({ milestones: [...x.milestones, m.key] }));
    d.people.set(m.effect, pl.id, clamp(d.people.get(m.effect, pl.id) + 6, 0, 100));
    pushNews(d, { kind: 'milestone', text: `${AMBITION_NAMES[pl.ambition]}: ${m.text}` });
  }
}

/** Progress toward the scored ambition, in words, for the hub. */
export function progressWords(w: MilestoneSource): string {
  const pl = w.player;
  const done = MILESTONES[pl.ambition].filter((m) => pl.milestones.includes(m.key));
  const next = MILESTONES[pl.ambition].find((m) => !pl.milestones.includes(m.key));
  return `${done.length} of 4${next ? `. Next: ${next.text.replace(/\.$/, '').toLowerCase()}` : '. All of it.'}`;
}

/** How far a life met each ambition, 0–1 (milestones reached / 4), for the obituary. */
export function scores(w: World): Record<Ambition, number> {
  const v = view(w);
  const out = {} as Record<Ambition, number>;
  for (const a of AMBITIONS) out[a] = MILESTONES[a].filter((m) => m.reached(v)).length / 4;
  return out;
}

export function measureWords(w: World, a: Ambition): string {
  const v = view(w);
  const p = v.p;
  switch (a) {
    case 'work': return workNotices(v).length ? `best notices averaging ${best10(v).toFixed(0)}` : 'no real parts to judge';
    case 'prize': return `${p.get('wins', v.id)} wins, ${p.get('noms', v.id)} nominations, ${Math.round(p.get('honours', v.id))} honour points`;
    case 'fortune': return `a peak of $${p.get('peakCash', v.id).toFixed(1)}M, and $${Math.max(0, p.get('cash', v.id)).toFixed(1)}M at the end`;
    case 'run': return `${p.get('workYears', v.id)} working years`;
    case 'franchise': return leadFranchises(v).length ? `led ${leadFranchises(v).length} franchise(s), the biggest ${Math.max(...leadFranchises(v).map((f) => f.installments))} films long` : 'never the face of one';
    case 'voice': return p.get('dirCredits', v.id) ? `${p.get('dirCredits', v.id)} films directed, critics averaging ${(p.get('dirCriticSum', v.id) / p.get('dirCredits', v.id)).toFixed(0)}` : 'never directed';
  }
}

export function verdict(score: number): string {
  if (score >= 1) return 'They got everything they came for.';
  if (score >= 0.75) return 'They got most of what they came for.';
  if (score >= 0.5) return 'They got some of what they wanted, and made peace with the rest.';
  if (score >= 0.25) return 'They wanted more than this town gave them.';
  return 'What they wanted never came.';
}
