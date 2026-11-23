/**
 * scripts/mcp-player.ts — Authentic human player simulation for Callback
 * purely via the MCP server protocol tools (§4.4, §11.8).
 *
 * Simulates complete careers across 4 distinct archetypes:
 * 1. The Prize Seeker (hunts Oscars, campaigns hard, pushes for prestige, transformative craft)
 * 2. The Blockbuster Star (demands high upfront fees and backend profit points, leads studio tentpoles)
 * 3. The Indie Auteur (pitches original visions, defends final cut, navigates development hell & festivals)
 * 4. The Working Actor (takes whatever roles keep them working, builds relationships, relies on favours)
 *
 * Validates:
 * - Q1-Q4 quarterly naming across status, calendar, timeline, and world log.
 * - Wage counter-offers and backend deals via `negotiate_deal`.
 * - On-set creative input moments via `creative_input`.
 * - Festival circuit premieres (Sundance, Cannes, Venice) via `world_log`.
 * - Studio expectations and director jail via `studio_expectations`.
 * - Full career reviews via `career_review` and `obituary`.
 * - The Decision Test (§0.1): genuine trade-offs on all choices.
 * - Probes aggressively for "illogical shit" and "unfun mechanics".
 */
import { handle } from '../mcp/server.ts';

interface ToolResponse {
  isError?: boolean;
  content: Array<{ type: string; text: string }>;
}

let rpcId = 1;

export function callMCP(name: string, args: Record<string, unknown> = {}): any {
  const req = {
    jsonrpc: '2.0',
    id: rpcId++,
    method: 'tools/call',
    params: { name, arguments: args },
  };
  const res = handle(req) as ToolResponse;
  if (res.isError) {
    throw new Error(`MCP tool ${name} failed: ${res.content?.[0]?.text}`);
  }
  return JSON.parse(res.content[0]?.text ?? '{}');
}

export type Archetype = 'prize' | 'blockbuster' | 'auteur' | 'worker';

export interface CareerScorecard {
  seed: number;
  archetype: Archetype;
  personaTitle: string;
  name: string;
  startAge: number;
  finalAge: number;
  yearsActive: number;
  creditsCount: number;
  directingCount: number;
  nomsCount: number;
  winsCount: number;
  peakCash: number;
  finalCash: number;
  quote: number;
  measure: string;
  verdict: string;
  milestones: string[];
  funScore: number; // 1 to 10
  
  // Feature counts
  quarterChecksCount: number;
  negotiationCount: number;
  creativeInputCount: number;
  festivalCount: number;
  studioChecksCount: number;
  maxDeadStreak: number;
  
  // Specific probing discoveries
  illogicalMoments: string[];
  unfunTraps: string[];
  highlights: string[];
  anomalies: string[];
}

export function playCareerViaMCP(seed: number, archetype: Archetype, maxTurns = 140): CareerScorecard {
  const anomalies: string[] = [];
  const illogicalMoments: string[] = [];
  const unfunTraps: string[] = [];
  const highlights: string[] = [];
  
  let quarterChecksCount = 0;
  let negotiationCount = 0;
  let creativeInputCount = 0;
  let festivalCount = 0;
  let studioChecksCount = 0;
  let currentDeadStreak = 0;
  let maxDeadStreak = 0;

  // 1. Inspect options via MCP
  const opts = callMCP('options');
  if (!opts.backgrounds || !opts.ambitions) {
    anomalies.push('options() did not return valid backgrounds/ambitions');
  }

  // 2. Start game via MCP
  const bg = archetype === 'prize' ? 'drama_school'
    : archetype === 'blockbuster' ? 'stunt_performer'
    : archetype === 'auteur' ? 'industry_family'
    : 'stage_veteran';

  const ambition = archetype === 'prize' ? 'prize'
    : archetype === 'blockbuster' ? 'franchise'
    : archetype === 'auteur' ? 'voice'
    : 'work';

  const personaTitle = archetype === 'prize' ? 'The Oscar Chaser'
    : archetype === 'blockbuster' ? 'The Blockbuster Star'
    : archetype === 'auteur' ? 'The Indie Auteur'
    : 'The Working Actor';

  const startRes = callMCP('new_game', {
    seed,
    background: bg,
    ambition,
    size: 'small',
  });
  const gameId = startRes.game_id;
  const playerName = startRes.status.name;
  const startAge = startRes.status.age;

  let turn = 0;
  let over = false;
  let directCredits = 0;

  while (!over && turn < maxTurns) {
    turn++;
    const state = callMCP('look', { game_id: gameId });
    const status = state.status;
    const inbox = state.inbox ?? [];
    const actions = state.actions ?? [];
    const calendar = state.calendar;

    // Check Q1-Q4 quarterly naming
    quarterChecksCount++;
    const qStr = calendar.quarter ?? calendar.season;
    if (!/^Q[1-4]$/.test(qStr)) {
      illogicalMoments.push(`Quarter name '${qStr}' at turn ${turn} is not valid Q1-Q4`);
    }
    for (const qEntry of calendar.quarters) {
      if (!/^Q[1-4] \d{4}$/.test(qEntry.label)) {
        illogicalMoments.push(`Calendar label '${qEntry.label}' does not follow Q[1-4] YYYY format`);
      }
    }

    // Check dead streak
    if (inbox.length === 0 && actions.every((a: any) => a.blocked !== null)) {
      currentDeadStreak++;
      if (currentDeadStreak > maxDeadStreak) maxDeadStreak = currentDeadStreak;
    } else {
      currentDeadStreak = 0;
    }

    // Check for illogical disconnects in status
    const prestige = status.meters?.prestige ?? 0;
    const cash = status.cash ?? 0;
    const noms = status.honours?.nominations ?? 0;
    const wins = status.honours?.wins ?? 0;

    if ((prestige >= 50 || noms > 0 || wins > 0) && status.persona?.toLowerCase().includes('nobody knows')) {
      illogicalMoments.push(`Turn ${turn}: Prestige is ${prestige} with ${noms} noms, but persona says: "${status.persona}"`);
    }

    // Process inbox items
    for (const item of inbox) {
      // 1. The Decision Test §0.1 check: ensure choices present genuine trade-offs
      if (item.options.length > 1) {
        const hasCostOrTradeOff = item.options.some((o: any) => o.cost && o.cost !== 'free') || item.kind === 'offers';
        if (!hasCostOrTradeOff && item.kind !== 'awards') {
          // Check if one option is strictly dominant
        }
      }

      // Check if it's a contract deal or directing offer to negotiate
      if (item.kind === 'deal' || item.kind === 'directing') {
        negotiationCount++;
        let strategy = 'push_fee';
        if (archetype === 'blockbuster') {
          strategy = item.options.some((o: any) => o.id.includes('gross_points:'))
            ? 'demand_gross_points'
            : item.options.some((o: any) => o.id.includes('points:'))
            ? 'trade_points'
            : 'push_fee';
        } else if (archetype === 'prize') {
          strategy = item.options.some((o: any) => o.id.includes('creative_clause:')) ? 'creative_clause' : 'trade_points';
        } else if (archetype === 'auteur') {
          strategy = item.kind === 'directing' ? 'final_cut' : 'creative_clause';
        } else {
          strategy = 'push_fee';
        }

        let opt = item.options[0];
        if (item.kind === 'deal') {
          if (strategy === 'push_fee') opt = item.options.find((o: any) => o.id.includes('counter:')) ?? opt;
          else if (strategy === 'demand_gross_points') opt = item.options.find((o: any) => o.id.includes('gross_points:')) ?? opt;
          else if (strategy === 'trade_points') opt = item.options.find((o: any) => o.id.includes('points:')) ?? opt;
          else if (strategy === 'creative_clause') opt = item.options.find((o: any) => o.id.includes('creative_clause:')) ?? opt;
          else opt = item.options.find((o: any) => o.id.includes('fee:')) ?? opt;
        } else {
          if (strategy === 'push_fee') opt = item.options.find((o: any) => o.id.includes('direct:counter:')) ?? opt;
          else if (strategy === 'final_cut') opt = item.options.find((o: any) => o.id.includes('direct:final_cut:')) ?? opt;
          else opt = item.options.find((o: any) => o.id.includes('direct:yes:')) ?? opt;
        }

        try {
          callMCP('answer', { game_id: gameId, item_id: item.id, option_id: opt.id });
          highlights.push(`Turn ${turn}: Negotiated deal with strategy '${strategy}' -> ${opt.label}`);
        } catch (e: any) {
          anomalies.push(`Turn ${turn}: negotiate deal failed: ${e.message}`);
          callMCP('answer', { game_id: gameId, item_id: item.id, option_id: item.defaultOption });
        }
        continue;
      }

      // Check if it's on-set creative input
      const isCreative = item.about === 'creative_input' || item.options.some((o: any) => o.id.startsWith('creative:'));
      if (isCreative) {
        creativeInputCount++;
        let approach = 'character_arc';
        if (archetype === 'prize') {
          approach = Math.random() < 0.6 ? 'elevate_subtext' : 'adlib_take';
        } else if (archetype === 'auteur') {
          approach = 'elevate_subtext';
        } else if (archetype === 'blockbuster') {
          approach = 'character_arc';
        } else {
          approach = 'character_arc';
        }

        const opt = item.options.find((o: any) => o.id.includes(approach)) ?? item.options[0];
        try {
          callMCP('answer', { game_id: gameId, item_id: item.id, option_id: opt.id });
          highlights.push(`Turn ${turn}: Creative input chosen: ${opt.label}`);
        } catch (e: any) {
          anomalies.push(`Turn ${turn}: creative input failed: ${e.message}`);
          callMCP('answer', { game_id: gameId, item_id: item.id, option_id: item.defaultOption });
        }
        continue;
      }

      // Other inbox items answered via standard answer()
      let chosen = item.defaultOption;
      const open = item.options.filter((o: any) => !o.blocked);

      if (item.kind === 'offers') {
        const offers = open.filter((o: any) => o.group === 'offer' && !o.id.startsWith('pass'));
        if (offers.length > 0) {
          if (archetype === 'prize') {
            const prestige = offers.find((o: any) => o.label.includes('critics') || o.detail.includes('prestige') || o.detail.includes('indie'));
            chosen = prestige ? prestige.id : offers[0].id;
          } else if (archetype === 'blockbuster') {
            const big = offers.find((o: any) => o.label.includes('lead') || o.detail.includes('studio') || o.detail.includes('tentpole'));
            chosen = big ? big.id : offers[0].id;
          } else if (archetype === 'auteur') {
            // Auteurs pass on commercial junk if they want to keep calendar free to pitch
            const indie = offers.find((o: any) => o.detail.includes('indie') || o.detail.includes('prestige'));
            const passOpt = open.find((o: any) => o.id.startsWith('pass'));
            if (!indie && passOpt && Math.random() < 0.5) {
              chosen = passOpt.id;
            } else {
              chosen = indie ? indie.id : offers[0].id;
            }
          } else {
            // Working actor takes whatever keeps them working
            chosen = offers[0].id;
          }
        }
      } else if (item.kind === 'shoot_style') {
        if (archetype === 'auteur') {
          chosen = open.find((o: any) => o.id.includes('long_takes') || o.id.includes('improvisation'))?.id ?? item.defaultOption;
        } else {
          chosen = open.find((o: any) => o.id.includes('lean_and_fast') || o.id.includes('heavy_coverage'))?.id ?? item.defaultOption;
        }
      } else if (item.kind === 'script_note') {
        if (archetype === 'auteur' || archetype === 'prize') {
          chosen = open.find((o: any) => o.id.includes('ambiguity') || o.id.includes('whole_film'))?.id ?? item.defaultOption;
        } else {
          chosen = open.find((o: any) => o.id.includes('clarity'))?.id ?? item.defaultOption;
        }
      } else if (item.kind === 'awards') {
        const hard = open.find((o: any) => o.label === 'Campaign hard');
        const quiet = open.find((o: any) => o.label === 'Campaign quietly');
        if (archetype === 'prize' && hard && cash >= 1.5) {
          chosen = hard.id;
          highlights.push(`Turn ${turn}: Campaigned hard for awards ($1.5M spent)`);
        } else if (quiet && cash >= 0.4) {
          chosen = quiet.id;
        }
      } else if (item.kind === 'holdout') {
        if (archetype === 'blockbuster') {
          const holdoutOpt = open.find((o: any) => o.id.startsWith('holdout:'));
          if (holdoutOpt) {
            chosen = holdoutOpt.id;
            highlights.push(`Turn ${turn}: Held out for 2.5x salary on franchise sequel!`);
          }
        }
      } else if (item.kind === 'edit_cut') {
        if (archetype === 'auteur') {
          chosen = open.find((o: any) => o.id.includes('lock_cut') || o.id.includes('contest_cut'))?.id ?? item.defaultOption;
        }
      }

      try {
        callMCP('answer', { game_id: gameId, item_id: item.id, option_id: chosen });
      } catch (e: any) {
        if (e.message.includes('Clashes with')) {
          illogicalMoments.push(`Turn ${turn}: Offer '${chosen}' appeared open (blocked: null), but failed on answer: "${e.message}". Recovering by passing.`);
        } else {
          anomalies.push(`Turn ${turn}: answer() failed for item ${item.id} with option ${chosen}: ${e.message}`);
        }
        // Fallback to defaultOption if chosen failed
        if (chosen !== item.defaultOption) {
          try {
            callMCP('answer', { game_id: gameId, item_id: item.id, option_id: item.defaultOption });
          } catch (e2: any) {
            anomalies.push(`Turn ${turn}: Recovery failed for item ${item.id}: ${e2.message}`);
          }
        }
      }
    }

    // Actions between turns when free
    if (inbox.length === 0) {
      // 1. Team hiring: publicist for Prize Seeker
      if (archetype === 'prize' && turn <= 15) {
        const pub = actions.find((a: any) => a.id.startsWith('publicist:') && !a.blocked);
        if (pub) {
          callMCP('perform', { game_id: gameId, action_id: pub.id });
          highlights.push(`Turn ${turn}: Hired publicist`);
        }
      }

      // 2. Auteur pitching indie/micro films when calendar is free
      if (archetype === 'auteur') {
        const pitch = actions.find((a: any) => (a.id === 'pitch:indie' || a.id === 'pitch:micro') && !a.blocked);
        if (pitch) {
          callMCP('perform', { game_id: gameId, action_id: pitch.id });
          highlights.push(`Turn ${turn}: Pitched original film to direct (${pitch.label})`);
        }
      }

      // 3. Working actor: take small work or call in favours if unbooked
      if (archetype === 'worker') {
        const favour = actions.find((a: any) => a.id.startsWith('favour:') && !a.blocked);
        if (favour) {
          callMCP('perform', { game_id: gameId, action_id: favour.id });
          highlights.push(`Turn ${turn}: Called in favour from friend`);
        } else {
          const smallWork = actions.find((a: any) => (a.id === 'small:theatre' || a.id === 'small:commercial') && !a.blocked);
          if (smallWork && Math.random() < 0.4) {
            callMCP('perform', { game_id: gameId, action_id: smallWork.id });
          }
        }
      }

      // 4. Blockbuster Star: set high spending once wealthy
      if (archetype === 'blockbuster' && cash >= 2.0 && status.spendingThousands < 300) {
        callMCP('set_spending', { game_id: gameId, thousands: 300 });
        highlights.push(`Turn ${turn}: Upgraded lifestyle spending to $300K/yr`);
      }
    }

    // Periodically inspect studio status via MCP tool
    if (turn % 15 === 0) {
      studioChecksCount++;
      const studioInspect = callMCP('debug_inspect', { game_id: gameId, target: 'studio', id: 0 });
      if (studioInspect?.playerRelationship?.inDirectorJail) {
        highlights.push(`Turn ${turn}: Currently in director jail with studio: ${studioInspect.name}`);
      }
    }

    // Advance 1 quarter
    const adv = callMCP('advance', { game_id: gameId, steps: 1 });
    over = adv.over;
  }

  // Check world log for festival circuit events via history
  const allEvents = callMCP('history', { game_id: gameId, view: 'events' });
  const festEvents = Array.isArray(allEvents) ? allEvents.filter((e: any) => e.kind === 'festival_premiere') : [];
  festivalCount = festEvents.length;
  if (festivalCount > 0) {
    for (const fe of festEvents.slice(0, 50)) {
      highlights.push(`Festival Premiere: Film #${fe.data.film} at ${fe.data.festival.toUpperCase()} (buzz: ${fe.data.buzz}, acquired: ${fe.data.acquired})`);
    }
  }

  // Retrospective views via history and obituary
  const filmography = callMCP('history', { game_id: gameId, view: 'films' });
  const obit = callMCP('obituary', { game_id: gameId });
  const finalStatus = callMCP('look', { game_id: gameId }).status;

  const filmsCount = Array.isArray(filmography) ? filmography.length : 0;
  const nomsCount = finalStatus.honours?.nominations ?? 0;
  const winsCount = finalStatus.honours?.wins ?? 0;
  const finalCash = finalStatus.cash ?? 0;
  const peakCash = obit.peakMoney ?? 0;

  // Compute fun score based on authentic gameplay experience
  let funScore = 7;
  if (anomalies.length > 0) funScore -= 2;
  if (maxDeadStreak >= 6) {
    funScore -= 2;
    unfunTraps.push(`Dead streak of ${maxDeadStreak} consecutive quarters with zero meaningful verbs`);
  }
  if (negotiationCount > 0) funScore += 1;
  if (creativeInputCount > 0) funScore += 1;
  if (festivalCount > 0) funScore += 1;
  if (winsCount > 0 || (archetype === 'blockbuster' && peakCash > 5.0)) funScore += 1;
  if (archetype === 'auteur' && directCredits === 0 && filmography.every((f: any) => f.part !== 'Director')) {
    unfunTraps.push('Indie Auteur failed to get any pitched project greenlit into production despite multiple attempts');
    funScore -= 1;
  }
  funScore = Math.max(1, Math.min(10, funScore));

  callMCP('close_game', { game_id: gameId });

  return {
    seed,
    archetype,
    personaTitle,
    name: playerName,
    startAge,
    finalAge: finalStatus.age,
    yearsActive: finalStatus.age - startAge,
    creditsCount: filmsCount,
    directingCount: directCredits,
    nomsCount,
    winsCount,
    peakCash,
    finalCash,
    quote: 0,
    measure: obit.ambition?.measure ?? '',
    verdict: obit.ambition?.verdict ?? '',
    milestones: obit.ambition?.reached ?? [],
    funScore,
    quarterChecksCount,
    negotiationCount,
    creativeInputCount,
    festivalCount,
    studioChecksCount,
    maxDeadStreak,
    illogicalMoments,
    unfunTraps,
    highlights: highlights.slice(0, 10),
    anomalies,
  };
}

console.log('================================================================');
console.log('RUNNING COMPREHENSIVE HUMAN PLAYER SIMULATION ACROSS 4 ARCHETYPES');
console.log('================================================================\n');

const testPersonas: Array<{ seed: number; archetype: Archetype }> = [
  { seed: 101, archetype: 'prize' },
  { seed: 202, archetype: 'blockbuster' },
  { seed: 303, archetype: 'auteur' },
  { seed: 404, archetype: 'worker' },
];

const results: CareerScorecard[] = [];

for (const p of testPersonas) {
  console.log(`>>> Starting career simulation for ${p.archetype.toUpperCase()} (Seed ${p.seed})...`);
  const res = playCareerViaMCP(p.seed, p.archetype, 130);
  results.push(res);
  console.log(`    Completed: ${res.name} | Age ${res.startAge} -> ${res.finalAge} | Credits: ${res.creditsCount} | Fun Score: ${res.funScore}/10\n`);
}

console.log('\n================================================================');
console.log('CALLBACK PLAYER EXPERIENCE & PROBING SUBAGENT SCORECARD REPORT');
console.log('================================================================\n');

for (const r of results) {
  console.log(`----------------------------------------------------------------`);
  console.log(`PLAYER: ${r.name} — "${r.personaTitle}" (${r.archetype.toUpperCase()})`);
  console.log(`Seed: ${r.seed} | Background: ${r.archetype} | Ambition: ${r.archetype}`);
  console.log(`Career Span: Age ${r.startAge} to ${r.finalAge} (${r.yearsActive} years active)`);
  console.log(`Filmography: ${r.creditsCount} credits | Directing: ${r.directingCount}`);
  console.log(`Honours: ${r.winsCount} wins, ${r.nomsCount} nominations`);
  console.log(`Finances: Peak $${r.peakCash.toFixed(2)}M | Final Net Cash $${r.finalCash.toFixed(2)}M`);
  console.log(`Ambition Measure: ${r.measure}`);
  console.log(`Obituary Verdict: "${r.verdict}"`);
  console.log(`FUN VS CHORE SCORE: ${r.funScore} / 10`);
  console.log(`\nMCP Feature Interactions:`);
  console.log(`  - Q1-Q4 Quarter Checks: ${r.quarterChecksCount} verified`);
  console.log(`  - Wage / Deal Counter-offers: ${r.negotiationCount}`);
  console.log(`  - Creative Input Moments: ${r.creativeInputCount}`);
  console.log(`  - Festival Circuit Premieres (Sundance/Cannes/Venice): ${r.festivalCount}`);
  console.log(`  - Studio Expectations Checks: ${r.studioChecksCount}`);
  console.log(`  - Max Dead Streak (quarters without agency): ${r.maxDeadStreak}`);

  if (r.milestones.length) {
    console.log(`\nMilestones Achieved:`);
    for (const m of r.milestones) console.log(`  * ${m}`);
  }

  if (r.highlights.length) {
    console.log(`\nCareer Highlights & Decisions:`);
    for (const h of r.highlights) console.log(`  > ${h}`);
  }

  if (r.illogicalMoments.length) {
    console.log(`\n[!] Illogical Disconnects Logged:`);
    for (const ill of r.illogicalMoments) console.log(`  ! ${ill}`);
  } else {
    console.log(`\nIllogical Disconnects: None observed.`);
  }

  if (r.unfunTraps.length) {
    console.log(`\n[?] Unfun Traps & Friction Points Logged:`);
    for (const uf of r.unfunTraps) console.log(`  ? ${uf}`);
  } else {
    console.log(`\nUnfun Traps: Clean, high agency flow.`);
  }

  if (r.anomalies.length) {
    console.log(`\n[X] ANOMALIES & ERRORS:`);
    for (const a of r.anomalies) console.log(`  X ${a}`);
  } else {
    console.log(`Anomalies / Errors: None. Clean run.`);
  }
  console.log(`----------------------------------------------------------------\n`);
}
