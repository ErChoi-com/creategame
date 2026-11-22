/** design/open-calendar-redesign.md §13.1 — your team: what it costs, who says yes, and what it does. */
import { describe, expect, it } from 'vitest';
import { playerNet, spendYear } from '../src/life/money.ts';
import { acceptChance, LIFT_SHARE, NO_TEAM, offerValue, publicistShield, releaseLift, teamCosts, type TeamState } from '../src/life/team.ts';
import { Game } from '../src/game/game.ts';

const TAX = 0.45;

describe('what the team costs you (§13.1)', () => {
  it('with nobody hired, only tax comes off your earnings', () => {
    expect(playerNet(1)).toBeCloseTo(1 - TAX, 10);
    expect(playerNet(0.054)).toBeCloseTo(0.054 * (1 - TAX), 10);
  });

  it('a percentage deal takes its share of gross, then tax on what is left', () => {
    const team: TeamState = { agent: { person: 1, terms: { kind: 'percent', rate: 0.1 }, quality: 50 }, publicist: null };
    const after = 1 - 0.1;
    expect(teamCosts(team, 1)).toBeCloseTo(0.1, 10);
    expect(playerNet(1, team)).toBeCloseTo(after - TAX * after, 10);
  });

  it('a set fee is paid even in a year with no income, so the year goes negative', () => {
    const team: TeamState = { agent: null, publicist: { person: 2, terms: { kind: 'fixed', perYear: 0.06 }, quality: 60 } };
    expect(playerNet(0, team)).toBeCloseTo(-0.06, 10);
    expect(playerNet(0.054, team)).toBeCloseTo(0.054 - 0.06, 10); // $54K pay less a $60K fee: a loss, so no tax
  });

  it('spending draws on the team’s net, not the old formula', () => {
    const team: TeamState = { agent: null, publicist: { person: 2, terms: { kind: 'fixed', perYear: 0.06 }, quality: 60 } };
    const m = spendYear({ cash: 1, peak: 0, floor: 0.06 }, 0, 0.99, team);
    expect(m.cash).toBeCloseTo(1 - 0.06 - 0.06, 10);
  });
});

describe('who says yes (§13.1)', () => {
  it('a more generous offer always raises the chance', () => {
    const low = acceptChance(50, 50, { kind: 'fixed', perYear: 0.04 });
    const high = acceptChance(50, 50, { kind: 'fixed', perYear: 0.15 });
    expect(high).toBeGreaterThan(low);
  });

  it('a better candidate than you is pickier, so they need a better offer', () => {
    const terms = { kind: 'percent', rate: 0.1 } as const;
    expect(acceptChance(80, 20, terms)).toBeLessThan(acceptChance(20, 80, terms));
  });

  it('offers are scored between 0 and 1', () => {
    expect(offerValue({ kind: 'percent', rate: 0.5 })).toBe(1);
    expect(offerValue({ kind: 'fixed', perYear: 0 })).toBe(0);
  });
});

describe('what a publicist does (§13.1)', () => {
  it('with none, there is no shield and no release lift', () => {
    expect(publicistShield(NO_TEAM)).toBe(0);
    expect(releaseLift(NO_TEAM, 10)).toBe(0);
  });

  it('a publicist lifts a release by a share of its heat gain, and a flop gets nothing (§13.1)', () => {
    const best: TeamState = { agent: null, publicist: { person: 3, terms: { kind: 'fixed', perYear: 0.15 }, quality: 999 } };
    expect(releaseLift(best, 10)).toBeCloseTo(LIFT_SHARE * publicistShield(best) * 10, 10);
    expect(releaseLift(best, -4)).toBe(0);
    expect(releaseLift(best, 10)).toBeLessThanOrEqual(5);
  });

  it('a better publicist shields more, up to half of bad press', () => {
    const weak: TeamState = { agent: null, publicist: { person: 3, terms: { kind: 'percent', rate: 0.05 }, quality: 20 } };
    const best: TeamState = { agent: null, publicist: { person: 3, terms: { kind: 'fixed', perYear: 0.15 }, quality: 999 } };
    expect(publicistShield(weak)).toBeLessThan(publicistShield(best));
    expect(publicistShield(best)).toBeLessThanOrEqual(0.5);
  });
});

describe('hiring through the game (§13.1)', () => {
  /** A start with a little money in the bank, so a set fee is not blocked by debt. */
  const funded = (seed: number) => Game.create({ seed, background: 'custom', custom: { age: 22, training: 0, talent: 0, fame: 0, money: 2, connections: 0 }, ambition: 'work', size: 'small', warmupYears: 1 });
  const start = () => funded(41);

  it('a publicist hire says signed or refused, and the team shows exactly that', () => {
    const seen = new Set<string>();
    for (let seed = 41; seed < 61; seed++) {
      const g = funded(seed);
      const news = g.perform('publicist:fixed:0.15').map((n) => n.text);
      const hired = g.status().team.some((l) => l.startsWith('Publicist:'));
      if (hired) {
        expect(news).toEqual([expect.stringMatching(/^You hired .+ as your publicist\.$/)]);
        seen.add('signed');
      } else {
        expect(news).toEqual(['No publicist would take you on at that price.']);
        seen.add('refused');
      }
    }
    expect(seen.size).toBeGreaterThan(0);
  });

  it('nobody in debt can take on a set fee, but a percentage is still open', () => {
    const g = funded(41);
    // A spend the start cannot cover puts the player into debt within the year (no income in this test).
    g.setSpending(1000);
    // A year of spending on a starting bank account leaves the player owing money (no income).
    for (let step = 0; step < 40; step++) {
      const r = g.advance();
      for (const item of g.inbox()) g.answer(item.id, item.defaultOption);
      if (r.reckoning || r.over) break;
    }
    expect(g.status().cash).toBeLessThan(0);
    const actions = g.availableActions();
    expect(actions.find((a) => a.id === 'publicist:fixed:0.06')?.blocked).toBeTruthy();
    expect(actions.find((a) => a.id === 'publicist:percent:0.05')?.blocked).toBeFalsy();
  });

  it('a hired publicist can be let go, and the team clears', () => {
    for (let seed = 41; seed < 80; seed++) {
      const g = funded(seed);
      g.perform('publicist:fixed:0.15');
      if (!g.status().team.some((l) => l.startsWith('Publicist:'))) continue;
      g.advance();
      g.perform('fire_publicist');
      expect(g.status().team).toEqual([]);
      return;
    }
    throw new Error('no seed produced a hire to fire');
  });

  /** A life where the player has signed with an agent: searched and answered, by the first seed that signs. */
  function signedAgentGame(): Game {
    for (let seed = 1; seed < 200; seed++) {
      const g = funded(seed);
      g.perform('seek_agent');
      const item = g.inbox().find((x) => x.kind === 'agent' && x.options.some((o) => o.id.startsWith('agent:')));
      if (!item) continue;
      const sign = item.options.find((o) => o.id.startsWith('agent:') && !o.id.includes(':fixed'));
      if (!sign) continue;
      g.answer(item.id, sign.id);
      if (g.status().team.some((l) => l.startsWith('Agent:'))) return g;
    }
    throw new Error('no seed signed an agent');
  }

  it('signing an agent records the terms and shows on the hub', () => {
    const g = signedAgentGame();
    const line = g.status().team.find((l) => l.startsWith('Agent:'));
    // The agency's standard cut is a percentage, so it follows the gross, not a fixed fee.
    expect(line).toContain('% of everything');
  });

  it('a save from before the team existed still pays a signed agent, and has nobody else', () => {
    const g = signedAgentGame();
    const save = JSON.parse(JSON.stringify(g.save()));
    delete save.snapshot.player.team;
    const loaded = Game.load(save);
    expect(loaded.status().team.some((l) => l.startsWith('Agent:'))).toBe(true);
    expect(loaded.status().team.some((l) => l.startsWith('Publicist:'))).toBe(false);
  });

  it('a save from before the team existed loads with nobody hired', () => {
    const g = start();
    const save = JSON.parse(JSON.stringify(g.save()));
    delete save.snapshot.player.team;
    const loaded = Game.load(save);
    expect(loaded.status().team).toEqual([]);
  });
});
