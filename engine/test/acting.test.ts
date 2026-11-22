/** A film you direct and star in is a directed film and an acted film (§14.9). Milestones read each. */
import { describe, expect, it } from 'vitest';
import type { CreditFact, MilestoneView } from '../src/story/history.ts';
import { MILESTONES } from '../src/story/milestones.ts';

function view(credits: Partial<CreditFact>[]): MilestoneView {
  const base = { born: 1990, asked: () => false, credits: credits.map((c) => ({ year: 2040, billing: -1, notices: 0, critic: 0, installment: 0, franchise: -1, ...c })) };
  return base as unknown as MilestoneView;
}

const reached = (key: string, v: MilestoneView, ambition: keyof typeof MILESTONES): boolean =>
  MILESTONES[ambition].find((m) => m.key === key)!.reached(v);

describe('a film you direct and star in (§14.9)', () => {
  it('counts for the voice (directed) and the franchise (acted in, installment 2) milestones', () => {
    const both = view([{ directing: true, acting: true, billing: 0, installment: 2, franchise: 3, critic: 75, notices: 80 }]);
    expect(reached('voice1', both, 'voice')).toBe(true);
    expect(reached('franchise1', both, 'franchise')).toBe(true);
  });

  it('a film you only act in is not a directed film', () => {
    const acted = view([{ directing: false, acting: true, billing: 0, installment: 2, franchise: 3 }]);
    expect(reached('voice1', acted, 'voice')).toBe(false);
    expect(reached('franchise1', acted, 'franchise')).toBe(true);
  });

  it('a film you only direct is not an acted film', () => {
    const directed = view([{ directing: true, acting: false, billing: -1, installment: 2, franchise: 3 }]);
    expect(reached('voice1', directed, 'voice')).toBe(true);
    expect(reached('franchise1', directed, 'franchise')).toBe(false);
  });
});
