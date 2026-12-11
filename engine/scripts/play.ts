/**
 * A seeded playthrough through the Game facade, printing what a player would see (open-calendar
 * §11.8's playtest aid): the hub each year, every inbox card with its options, the choice made,
 * the news, the reveals and the Recap. The choice policy is the scripted UI-like player
 * (scripts/player.ts) or always-the-default.
 *   npx vite-node scripts/play.ts [seed=7] [years=10] [ambition=prize] [background=drama_school] [policy=ui|default|mogul] [size=medium] [cash=$M at the start]
 */
import { Game, type Ambition, type BackgroundKey } from '../src/game/index.ts';
import { mogulMoves, pick } from './player.ts';
import { titleOf, yearOf } from '../src/game/world.ts';
import { GENRES } from '../src/actor/persona.ts';
import { studioName } from '../src/core/names.ts';

const [seedArg, yearsArg, ambArg, bgArg, policyArg, sizeArg, cashArg] = process.argv.slice(2);
const seed = Number(seedArg ?? 7);
const years = Number(yearsArg ?? 10);
const ambition = (ambArg ?? 'prize') as Ambition;
const background = (bgArg ?? 'drama_school') as BackgroundKey;
const policy = policyArg ?? 'ui';
const g = Game.create({ seed, background, ambition, size: (sizeArg ?? 'medium') as 'medium' });
const say = (s: string) => console.log(s);
if (cashArg !== undefined) g.debugger.patchEntity('people', g.state.player.id, { cash: Number(cashArg) });
const mogul = (): void => { if (policy === 'mogul') for (const m of mogulMoves(g)) say(`  ◆ You: ${m}`); };

function hub(): void {
  const s = g.status();
  say(`\n════ ${s.season} ${s.year} — ${s.name}, ${s.age} ════`);
  say(`Standing: ${s.standing} (${s.movement}).  ${s.money}`);
  say(`${s.persona}${s.saysYesTo ? ` ${s.saysYesTo}` : ''}${s.gift ? ` ${s.gift}` : ''}`);
  say(`${s.ambition.name}: ${s.ambition.progress}.  ${s.drive}`);
  say(`Agent: ${s.agent ?? 'none'}.  Stance: ${g.stance().label}.`);
  if (s.people.length) say(`People: ${s.people.slice(0, 5).map((p) => `${p.name} (${p.role}, ${p.relation}${p.owesYou ? ', owes you' : ''})`).join('; ')}`);
  say(`Calendar: ${g.calendar().quarters.slice(0, 4).map((q) => `${q.label}: ${q.what ?? q.state}`).join(' | ')}`);
  say(`You could: ${g.availableActions().filter((a) => !a.blocked).map((a) => `${a.label} [${a.cost}]`).join('; ')}`);
}

const yourReleases: ReturnType<Game['events']> = [];
const STATS = ['heat', 'prestige', 'affection', 'notoriety', 'recognition', 'craft', 'gift', 'cash'] as const;
const statsNow = (): string => STATS.map((k) => `${k} ${Math.round(g.state.people.get(k, g.state.player.id) * 10) / 10}`).join(', ');
const startStats = statsNow();
hub();
mogul();
let done = 0;
for (let guard = 0; guard < years * 80 && done < years && !g.isOver(); guard++) {
  // Re-read the inbox after each answer, as a screen redraws: one answer can make another item's options clash
  // (directing a film books the quarters an offer on the same card wanted). scripts/player.ts does the same.
  for (let k = 0, item = g.inbox()[0]; item && k < 20; k++, item = g.inbox()[0]) {
    say(`\n  ▶ ${item.title}\n    ${item.body}`);
    for (const o of item.options) say(`      • ${o.label} — ${o.detail} (${o.cost})${o.blocked ? ` [can't: ${o.blocked}]` : ''}${o.id === item.defaultOption ? ' [default]' : ''}`);
    const wanted = policy === 'default' ? item.defaultOption : pick(item, ambition, g.status().cash);
    const choice = item.options.find((o) => o.id === wanted && !o.blocked)?.id ?? item.options.find((o) => !o.blocked)?.id ?? wanted;
    say(`    → ${item.options.find((o) => o.id === choice)?.label}`);
    for (const n of g.answer(item.id, choice)) say(`    · ${n.text}`);
  }
  const s = g.status();
  const free = g.availableActions().filter((a) => !a.blocked);
  if (policy === 'ui' && g.calendar().quarters[0]?.what === null && s.credits < 4) {
    const a = free.find((x) => x.id === 'small:theatre') ?? free.find((x) => x.id === 'small:student');
    if (a) { say(`  ◆ You: ${a.label}`); for (const n of g.perform(a.id)) say(`    · ${n.text}`); }
  }
  const owned = new Set(g.status().companies.map((c) => c.id));
  const seen = g.logSize();
  const out = g.advance();
  // The films a company of yours put out while it was yours, read as they come out.
  if (policy === 'mogul') for (const e of g.events(seen)) if (e.kind === 'released' && owned.has(e.data.studio as number)) yourReleases.push(e);
  for (const n of out.news) say(`  · ${n.kind === 'quiet' ? '' : `${n.when}: `}${n.text}${n.lines.length ? `\n${n.lines.map(([k, v]) => `      ${k}: ${v}`).join('\n')}` : ''}`);
  if (out.recap) {
    const r = out.recap;
    say(`\n  ── The Recap, ${r.year} (age ${r.age}) ──\n  ${r.films.length ? `Films: ${r.films.join(', ')}.` : 'No films this year.'} ${r.standing}, ${r.movement}. ${r.money}\n  ${r.ambition}\n  ${r.drive}${r.extra ? `\n  ${r.extra}` : ''}\n  (${r.prompts} decisions this year)`);
    const t = g.trades();
    if (t.length) say(`  The trades: ${t.slice(0, 3).join(' / ')}`);
    done++;
    if (done < years) { hub(); mogul(); }
  }
}
say('\n════ Your career so far ════');
say(`  Stats at the start: ${startStats}\n  Stats now: ${statsNow()}`);
for (const f of g.filmography()) say(`  ${f.year} (${f.age}) ${f.title} — ${f.part}, ${f.kind}, dir. ${f.director}. ${f.reviews}, ${f.boxOffice}.${f.awards.length ? ` ${f.awards.join(', ')}.` : ''}${f.whatItDid ? ` ${f.whatItDid}` : ''}`);
say('  Timeline:');
for (const m of g.timeline()) say(`    ${m.year} (${m.age}): ${m.text}`);
const road = g.roadNotTaken();
if (road.length) { say('  The road not taken:'); for (const r of road.slice(-6)) say(`    ${r.year}: ${r.title} (${r.part}) — ${r.tookIt} took it. ${r.outcome}`); }
if (g.isOver()) { const ob = g.obituary(); say(`\n════ Obituary ════\n${JSON.stringify(ob.ambition)}\n${ob.others.join('\n')}`); }
if (policy === 'mogul') {
  const w = g.state;
  say('\n════ Your companies ════');
  for (const c of g.status().companies) say(`  ${c.name} (${c.kind})${c.owner ? ` under ${c.owner}` : ''}: cash $${c.cash.toFixed(1)}M, library $${c.library.toFixed(1)}M${w.studios.get('closed', c.id) ? ', closed' : ''}`);
  say('  Films your companies released while yours (year, studio, title, genre, budget, gross, profit, ROI, critics, audience):');
  for (const e of yourReleases) {
    const st = e.data.studio as number;
    const f = e.data.film as number;
    const n = (k: string) => (e.data[k] as number).toFixed(1);
    say(`    ${yearOf(e.t)} ${studioName(w.seed, st)}: ${titleOf(w, f)} — ${GENRES[e.data.genre as number] ?? '?'}, $${n('budget')}M → $${n('gross')}M, profit $${n('profit')}M, ROI ${e.data.roi}, critics ${e.data.critic}, audience ${e.data.audience}`);
  }
}
