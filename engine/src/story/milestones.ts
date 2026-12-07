/**
 * design/part-00 §0.4 and open-calendar §11.1(3), §12.3 — the scoreboard as story-layer checks over
 * the log: each ambition's four milestones, the obituary's verdict. A milestone has no mechanical
 * effect of its own: the award, the money or the film already moved the simulation.
 */
import type { Ambition } from '../actor/ambition.ts';
import type { MilestoneView } from './history.ts';

export interface MilestoneDef { readonly key: string; readonly text: string; readonly reached: (v: MilestoneView) => boolean }

const parts = (v: MilestoneView) => v.credits.filter((c) => c.acting && c.billing <= 1).map((c) => c.notices - (c.billing === 1 ? 4 : 0)).sort((a, b) => b - a);
const best10 = (v: MilestoneView): number => { const n = parts(v).slice(0, 10); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0; };
const ledInstallments = (v: MilestoneView): number => {
  const by = new Map<number, number>();
  for (const c of v.credits) if (c.acting && c.billing === 0 && c.franchise >= 0) by.set(c.franchise, Math.max(by.get(c.franchise) ?? 0, c.installment));
  return Math.max(0, ...by.values());
};
const directed = (v: MilestoneView) => v.credits.filter((c) => c.directing);
/** Years with a real part: a supporting part, a lead, or directing. */
const workingYears = (v: MilestoneView): number => new Set(v.credits.filter((c) => c.directing || c.billing <= 1).map((c) => c.year)).size;

export const MILESTONES: Record<Ambition, readonly MilestoneDef[]> = {
  work: [
    { key: 'work1', text: 'A performance people talk about.', reached: (v) => parts(v).some((n) => n >= 65) },
    { key: 'work2', text: 'Five performances people talk about.', reached: (v) => parts(v).filter((n) => n >= 65).length >= 5 },
    { key: 'work3', text: 'A showcase for a great director.', reached: (v) => v.credits.some((c) => c.acting && c.notices >= 70 && c.critic >= 70) },
    { key: 'work4', text: 'A body of work: your best ten average 66 or better.', reached: (v) => parts(v).length >= 10 && best10(v) >= 66 },
  ],
  prize: [
    { key: 'prize1', text: 'Your first honour.', reached: (v) => v.honours + v.noms >= 1 },
    { key: 'prize2', text: 'Your first nomination.', reached: (v) => v.noms >= 1 },
    { key: 'prize3', text: 'Your first win.', reached: (v) => v.wins >= 1 },
    { key: 'prize4', text: 'Past sixty, with a win or three nominations behind you.', reached: (v) => v.lastYear - v.born >= 60 && (v.noms >= 3 || v.wins >= 1) },
  ],
  fortune: [
    { key: 'fortune1', text: 'Two million in the bank.', reached: (v) => v.peakCash >= 2 },
    { key: 'fortune2', text: 'Ten million.', reached: (v) => v.peakCash >= 10 },
    { key: 'fortune3', text: 'Forty million.', reached: (v) => v.peakCash >= 40 },
    { key: 'fortune4', text: 'Seventy, and still rich.', reached: (v) => v.lastYear - v.born >= 70 && v.cash >= 10 },
  ],
  run: [
    { key: 'run1', text: 'Five years with a real part.', reached: (v) => workingYears(v) >= 5 },
    { key: 'run2', text: 'Fifteen years with a real part.', reached: (v) => workingYears(v) >= 15 },
    { key: 'run3', text: 'Twenty-five years with a real part.', reached: (v) => workingYears(v) >= 25 },
    { key: 'run4', text: 'A real part after 65.', reached: (v) => v.credits.some((c) => (c.directing || c.billing <= 1) && c.year - v.born > 65) },
  ],
  franchise: [
    { key: 'franchise1', text: 'Your first sequel.', reached: (v) => v.credits.some((c) => c.acting && c.installment >= 2) },
    { key: 'franchise2', text: 'The third installment of something you lead.', reached: (v) => ledInstallments(v) >= 3 },
    { key: 'franchise3', text: 'They can’t make it without you.', reached: (v) => v.asked('holdout') },
    { key: 'franchise4', text: 'Five installments.', reached: (v) => ledInstallments(v) >= 5 },
  ],
  voice: [
    { key: 'voice1', text: 'You directed a feature.', reached: (v) => directed(v).length >= 1 },
    { key: 'voice2', text: 'A film of yours the critics loved.', reached: (v) => directed(v).some((c) => c.critic >= 70) },
    { key: 'voice3', text: 'Three features of your own.', reached: (v) => directed(v).length >= 3 },
    { key: 'voice4', text: 'A signature: three features, and the critics on your side.', reached: (v) => directed(v).length >= 3 && directed(v).reduce((s, c) => s + c.critic, 0) / directed(v).length >= 65 },
  ],
};

export function verdict(score: number): string {
  if (score >= 1) return 'They got everything they came for.';
  if (score >= 0.75) return 'They got most of what they came for.';
  if (score >= 0.5) return 'They got some of what they wanted, and made peace with the rest.';
  if (score >= 0.25) return 'They wanted more than this town gave them.';
  return 'What they wanted never came.';
}

export function measureWords(v: MilestoneView, a: Ambition): string {
  switch (a) {
    case 'work': return parts(v).length ? `best notices averaging ${best10(v).toFixed(0)}` : 'no real parts to judge';
    case 'prize': return `${v.wins} wins, ${v.noms} nominations, ${v.honours} other honours`;
    case 'fortune': return `a peak of $${v.peakCash.toFixed(1)}M, and $${Math.max(0, v.cash).toFixed(1)}M at the end`;
    case 'run': return `${workingYears(v)} years with a real part`;
    case 'franchise': return ledInstallments(v) ? `led a franchise to ${ledInstallments(v)} films` : 'never the face of one';
    case 'voice': return directed(v).length ? `${directed(v).length} films directed, critics averaging ${(directed(v).reduce((s, c) => s + c.critic, 0) / directed(v).length).toFixed(0)}` : 'never directed';
  }
}
