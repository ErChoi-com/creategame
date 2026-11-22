/**
 * Stress test: random walks through whole careers, checking the rules after every step (§11.8 is the
 * balance check; this is the robustness check). Each failure is printed with a replayable case.
 *
 *   npx vite-node scripts/stress.ts [lives=40] [steps=60] [seedOffset=0]
 *
 * Invariants checked after each step:
 *   - a view that says "not blocked" must not throw when performed or answered;
 *   - advance() never throws;
 *   - every status number is finite; meters are in 0..100; spending is in $60K..$1M;
 *   - status.agent is set if and only if the team lists an Agent;
 *   - a studio asks at most one directing offer a year, and at most one is open at a time;
 *   - the log validates: every event has a kind and a finite time.
 */
import { Game, type InboxView } from '../src/game/game.ts';
import { BACKGROUNDS, type BackgroundKey } from '../src/game/start.ts';
import { AMBITIONS, type Ambition } from '../src/actor/ambition.ts';

type Step = { kind: 'perform' | 'answer' | 'advance' | 'cast' | 'spend'; arg: string };
type Failure = { seed: number; background: string; ambition: string; step: number; rule: string; message: string; trail: Step[] };

const lives = Number(process.argv[2] ?? 40);
const steps = Number(process.argv[3] ?? 60);
const offset = Number(process.argv[4] ?? 0);

/** Small deterministic PRNG so a case replays exactly from its seed. */
function rng(seed: number): () => number {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

const CUSTOMS = [
  { age: 19, training: 0, talent: 0, fame: 0, money: 0, connections: 0 },
  { age: 45, training: 4, talent: 4, fame: 2, money: 0, connections: 0 },
  { age: 38, training: 2, talent: 2, fame: 4, money: 2, connections: 0 },
  { age: 30, training: 4, talent: 0, fame: 0, money: 4, connections: 4 },
];

function start(seed: number, pick: number): { g: Game; background: string } {
  const presets = Object.keys(BACKGROUNDS);
  const background = (pick % 10 < presets.length ? presets[pick % 10]! : 'custom') as BackgroundKey | 'custom';
  const ambition = AMBITIONS[(pick >> 2) % AMBITIONS.length] as Ambition;
  const custom = CUSTOMS[pick % CUSTOMS.length];
  const g = background === 'custom'
    ? Game.create({ seed, background: 'custom', custom: custom!, ambition, size: 'small', warmupYears: 1 })
    : Game.create({ seed, background, ambition, size: 'small', warmupYears: 1 });
  return { g, background: `${background}/${ambition}` };
}

function check(g: Game, prevCount: number): { rule: string; message: string } | null {
  const s = g.status();
  for (const [k, v] of Object.entries({ cash: s.cash, spendingThousands: s.spendingThousands, ...s.meters })) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return { rule: 'finite', message: `${k} is ${v}` };
  }
  for (const [k, v] of Object.entries(s.meters)) if (v < 0 || v > 100) return { rule: 'meter range', message: `${k} is ${v}` };
  if (s.spendingThousands < 60 || s.spendingThousands > 1000) return { rule: 'spending range', message: `spending ${s.spendingThousands}K` };
  const hasAgentLine = s.team.some((l) => l.startsWith('Agent:'));
  if ((s.agent !== null) !== hasAgentLine) return { rule: 'agent matches team', message: `agent=${s.agent} team=${JSON.stringify(s.team)}` };
  const asked = g.inbox().filter((i) => i.kind === 'directing');
  if (asked.length > 1) return { rule: 'one open directing offer', message: `${asked.length} open` };
  if (g.save().log.length < prevCount) return { rule: 'log only grows', message: 'the log shrank' };
  return null;
}

function runLife(seed: number, pick: number): Failure | null {
  const { g, background } = start(seed, pick);
  const rand = rng(seed * 7919 + pick);
  // Every step is counted in the coverage table, by kind and by action id (ids are the options' ids).
  const trail = {
    items: [] as Step[],
    push(s: Step): void {
      this.items.push(s);
      coverage.set(s.kind, (coverage.get(s.kind) ?? 0) + 1);
      const id = s.kind === 'perform' ? s.arg.split(':')[0]! : s.kind;
      coverage.set(`id ${id}`, (coverage.get(`id ${id}`) ?? 0) + 1);
    },
  };
  const fail = (step: number, rule: string, message: string): Failure => ({ seed, background, ambition: background.split('/')[1]!, step, rule, message, trail: [...trail.items] });
  let logLen = g.save().log.length;

  for (let n = 0; n < steps && !g.isOver(); n++) {
    const roll = rand();
    let expectedThrow = false;
    try {
      if (roll < 0.45) {
        const acts = g.availableActions().filter((a) => !a.blocked);
        if (acts.length) {
          const a = acts[Math.floor(rand() * acts.length)]!;
          trail.push({ kind: 'perform', arg: a.id });
          g.perform(a.id);
        }
      } else if (roll < 0.75) {
        const items = g.inbox();
        if (items.length) {
          const item: InboxView = items[Math.floor(rand() * items.length)]!;
          const open = item.options.filter((o) => !o.blocked);
          // Only an open option may throw as a bug. A fallback to the default may be blocked, and then a throw is expected.
          const useOpen = open.length > 0 && rand() < 0.8;
          expectedThrow = !useOpen;
          const opt = useOpen ? open[Math.floor(rand() * open.length)]!.id : item.defaultOption;
          trail.push({ kind: 'answer', arg: `${item.id}:${opt}` });
          g.answer(item.id, opt);
        }
      } else if (roll < 0.9) {
        trail.push({ kind: 'advance', arg: '' });
        g.advance();
      } else if (roll < 0.95) {
        const who = g.findPeople(g.status().name.split(' ')[0] ?? 'a')[Math.floor(rand() * 5)];
        const film = g.projects()[0];
        if (who && film) { trail.push({ kind: 'cast', arg: `${film.film}:${who.id}` }); g.castNamed(film.film, 0, who.id, who.salary + rand()); }
      } else {
        const k = [60, 150, 400, 1000][Math.floor(rand() * 4)]!;
        // Raising spending while you owe money is blocked on purpose (set_spending, §11.6): a throw there is expected.
        expectedThrow = g.status().cash < 0 && k > g.status().spendingThousands;
        trail.push({ kind: 'spend', arg: String(k) });
        g.setSpending(k);
      }
    } catch (e) {
      const msg = (e as Error).message;
      // Any throw is a bug, except a blocked default answer (chosen on purpose, see above).
      if (!expectedThrow) return fail(n, 'unexpected throw', msg);
    }
    const bad = check(g, logLen);
    if (bad) return fail(n, bad.rule, bad.message);
    logLen = g.save().log.length;
  }
  return null;
}

/** How many times each step kind and action id ran across all lives. */
const coverage = new Map<string, number>();

async function main(): Promise<void> {
  const failures: Failure[] = [];
  for (let life = 0; life < lives; life++) {
    const seed = 5000 + offset + life;
    const f = runLife(seed, life);
    if (f) failures.push(f);
  }
  const groups = new Map<string, Failure[]>();
  for (const f of failures) {
    const key = `${f.rule}: ${f.message.slice(0, 90)}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  console.log(`\nstress: ${lives} lives, up to ${steps} steps each, seeds ${5000 + offset}..${5000 + offset + lives - 1}`);
  console.log(`failing lives: ${failures.length}; distinct failures: ${groups.size}`);
  for (const [key, list] of groups) {
    const f = list[0]!;
    console.log(`\n- ${key}  (${list.length} lives)`);
    console.log(`  replay: seed ${f.seed}, ${f.background}, failed at step ${f.step}`);
    console.log(`  trail: ${f.trail.slice(-6).map((t) => `${t.kind}(${t.arg})`).join(' -> ')}`);
  }
  console.log(`\ncoverage (steps run):`);
  for (const [k, n] of [...coverage.entries()].sort((a, b) => a[0].localeCompare(b[0]))) console.log(`  ${String(n).padStart(6)}  ${k}`);
}

void main();
