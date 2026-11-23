/**
 * engine/scripts/balance_audit.ts
 *
 * Rigorous balance and gameplay audit via the Callback TypeScript MCP server.
 * Uses ONLY the player-facing MCP functions (no debugger/cheating functions):
 * - options, new_game, look, answer, perform, set_spending, set_stance, advance, history, obituary, close_game.
 *
 * Compares three player archetypes:
 * 1. Skilled / Good Player: Intentional, disciplined, careful script/director evaluation, prudent finances.
 * 2. Average Player: Realistic casual human player — takes intuitive, appealing choices, likes leads and good pay,
 *    bumps lifestyle spending when comfortable, signs agents, campaigns moderately, occasionally takes flawed scripts.
 * 3. Poor Judgment Player: Reckless, impulsive, sets unsustainable spending, clashes with directors, overreaches on deals.
 */

import { handle } from '../mcp/server.ts';

interface ToolResponse {
  isError?: boolean;
  content: Array<{ type: string; text: string }>;
}

let rpcCounter = 1;

export function mcpCall(name: string, args: Record<string, unknown> = {}): any {
  const req = {
    jsonrpc: '2.0',
    id: rpcCounter++,
    method: 'tools/call',
    params: { name, arguments: args },
  };
  const res = handle(req) as ToolResponse;
  if (res.isError) {
    throw new Error(`MCP tool '${name}' error: ${res.content?.[0]?.text}`);
  }
  return JSON.parse(res.content?.[0]?.text ?? '{}');
}

export interface PlaythroughLog {
  quarter: string;
  age: number;
  cash: number;
  heat: number;
  prestige: number;
  actionTaken?: string;
  inboxAnswered?: { kind: string; chosen: string; label: string; detail?: string };
  newsLines: string[];
}

export type PlayerArchetype = 'good' | 'average' | 'poor';

export interface CareerResult {
  seed: number;
  playerType: PlayerArchetype;
  ambition: string;
  name: string;
  startAge: number;
  finalAge: number;
  creditsCount: number;
  workingYears: number;
  leadsCount: number;
  nomsCount: number;
  winsCount: number;
  peakCash: number;
  finalCash: number;
  debtAtEnd: boolean;
  everInDebt: boolean;
  milestonesReached: number;
  milestonesList: string[];
  verdict: string;
  measure: string;
  logs: PlaythroughLog[];
}

/** Helper to parse money from cost string (e.g. "pays $25K" or "pays $1.2M") */
function parseSalary(costStr?: string): number {
  if (!costStr) return 0;
  const m = /pays \$([\d.]+)([MK])/.exec(costStr);
  if (!m) return 0;
  const val = Number(m[1]);
  return m[2] === 'M' ? val : val * 0.001;
}

/** Plays a career using pure MCP functions */
export function playCareerMcp(
  seed: number,
  playerType: PlayerArchetype,
  ambition = 'work',
  background = 'drama_school',
  verbose = false,
  maxQuarters = 240
): CareerResult {
  // 1. New game via MCP
  const start = mcpCall('new_game', {
    seed,
    background,
    ambition,
    size: 'small',
  });
  const gameId = start.game_id;
  const name = start.status.name;
  const startAge = start.status.age;

  const logs: PlaythroughLog[] = [];
  let everInDebt = start.status.cash < 0;
  let over = false;
  let quartersRun = 0;

  // Initial spending and stance configuration via MCP
  if (playerType === 'poor') {
    // Poor judgment player: tries to live like a superstar immediately
    try {
      mcpCall('set_spending', { game_id: gameId, thousands: 500 });
    } catch {
      // ignore
    }
    // Leaves stance or lies low intermittently
    mcpCall('set_stance', { game_id: gameId, stance: 'audition' });
  } else if (playerType === 'average') {
    // Average player: starts at default baseline spending ($60K) and audition stance
    mcpCall('set_spending', { game_id: gameId, thousands: 60 });
    mcpCall('set_stance', { game_id: gameId, stance: 'audition' });
  } else {
    // Good player: prudent baseline spending ($60K) and proactive stance
    mcpCall('set_spending', { game_id: gameId, thousands: 60 });
    mcpCall('set_stance', { game_id: gameId, stance: 'audition' });
  }

  while (!over && quartersRun < maxQuarters) {
    quartersRun++;
    const state = mcpCall('look', { game_id: gameId });
    const { status, calendar, inbox, actions } = state;
    const currentQ = calendar.quarters[0]?.label ?? `Q${(quartersRun % 4) + 1}`;

    if (status.cash < 0) everInDebt = true;

    const roundLog: PlaythroughLog = {
      quarter: currentQ,
      age: status.age,
      cash: status.cash,
      heat: status.meters?.heat ?? 0,
      prestige: status.meters?.prestige ?? 0,
      newsLines: [],
    };

    // 1. Answer inbox items
    if (inbox && inbox.length > 0) {
      for (const item of inbox) {
        const openOptions = item.options.filter((o: any) => !o.blocked);
        if (openOptions.length === 0) {
          const ans = mcpCall('answer', { game_id: gameId, item_id: item.id, option_id: item.defaultOption });
          roundLog.newsLines.push(...(ans.news ?? []).map((n: any) => n.text));
          continue;
        }

        let chosenOpt = openOptions[0];

        if (playerType === 'good') {
          // ==================== SKILLED / GOOD PLAYER ====================
          if (item.kind === 'offers') {
            const validOffers = openOptions.filter((o: any) => o.group === 'offer' && !o.id.startsWith('pass'));
            if (validOffers.length > 0) {
              validOffers.sort((a: any, b: any) => {
                let scoreA = a.label.includes('lead') ? 3 : a.label.includes('supporting') ? 2 : 1;
                let scoreB = b.label.includes('lead') ? 3 : b.label.includes('supporting') ? 2 : 1;
                if (a.detail?.includes('script is strong')) scoreA += 2;
                if (a.detail?.includes('script is a mess')) scoreA -= 3;
                if (b.detail?.includes('script is strong')) scoreB += 2;
                if (b.detail?.includes('script is a mess')) scoreB -= 3;
                if (a.detail?.includes('critics take seriously') || a.detail?.includes('prestige')) scoreA += 2;
                if (b.detail?.includes('critics take seriously') || b.detail?.includes('prestige')) scoreB += 2;
                scoreA += parseSalary(a.cost);
                scoreB += parseSalary(b.cost);
                return scoreB - scoreA;
              });
              const best = validOffers[0];
              if (best.detail?.includes('script is a mess') && validOffers.length === 1 && status.credits >= 3) {
                chosenOpt = openOptions.find((o: any) => o.id.startsWith('pass')) ?? best;
              } else {
                chosenOpt = best;
              }
            } else {
              chosenOpt = openOptions.find((o: any) => o.id.startsWith('pass')) ?? openOptions[0];
            }
          } else if (item.kind === 'deal') {
            const pointsOpt = openOptions.find((o: any) => o.id.includes('points:'));
            const counterOpt = openOptions.find((o: any) => o.id.includes('counter:'));
            const clauseOpt = openOptions.find((o: any) => o.id.includes('creative_clause:'));
            if (ambition === 'fortune' && pointsOpt) {
              chosenOpt = pointsOpt;
            } else if (ambition === 'prize' && clauseOpt) {
              chosenOpt = clauseOpt;
            } else if (counterOpt && (status.meters?.heat ?? 0) >= 40) {
              chosenOpt = counterOpt;
            } else {
              chosenOpt = openOptions.find((o: any) => o.id.includes('sign:')) ?? openOptions[0];
            }
          } else if (item.kind === 'awards') {
            const hard = openOptions.find((o: any) => o.label === 'Campaign hard');
            const quiet = openOptions.find((o: any) => o.label === 'Campaign quietly');
            if (hard && status.cash >= 2.0) {
              chosenOpt = hard;
            } else if (quiet && status.cash >= 0.5) {
              chosenOpt = quiet;
            } else {
              chosenOpt = openOptions.find((o: any) => o.label.startsWith('Pass') || o.id.startsWith('pass')) ?? openOptions[0];
            }
          } else if (item.kind === 'holdout') {
            const holdoutOpt = openOptions.find((o: any) => o.id.startsWith('holdout:'));
            if (holdoutOpt && (status.meters?.heat ?? 0) >= 45) {
              chosenOpt = holdoutOpt;
            } else {
              chosenOpt = openOptions.find((o: any) => o.id.startsWith('sign:')) ?? openOptions[0];
            }
          } else if (item.kind === 'agent') {
            chosenOpt = openOptions.find((o: any) => o.label.startsWith('Sign')) ?? openOptions[0];
          } else if (item.kind === 'moment' || item.about === 'creative_input') {
            chosenOpt = openOptions.find((o: any) => o.id.includes('subtext') || o.id.includes('character_arc')) ?? openOptions[0];
          } else if (item.kind === 'prep') {
            chosenOpt = openOptions.find((o: any) => o.label?.includes('Research') || o.label?.includes('Physically transform')) ?? openOptions[0];
          } else {
            chosenOpt = openOptions.find((o: any) => o.id === item.defaultOption) ?? openOptions[0];
          }

        } else if (playerType === 'average') {
          // ==================== AVERAGE / CASUAL PLAYER ====================
          // The average player makes intuitive, human decisions:
          // - Prefers higher-paying roles and leads, but doesn't check script quality deeply
          // - Might accept a messy script if it's a lead or pays well ($50K+)
          // - Signs with agents when offered
          // - Deals: counters fee if offered, occasionally signs as-is
          // - Awards: campaigns quietly if they have some cash ($0.5M+), passes if cash-strapped
          // - Creative: varied choices (plays as written, offers to director, character arc)
          if (item.kind === 'offers') {
            const validOffers = openOptions.filter((o: any) => o.group === 'offer' && !o.id.startsWith('pass'));
            if (validOffers.length > 0) {
              // Casual heuristic: prefer higher billing (lead > supporting > small) and higher salary
              validOffers.sort((a: any, b: any) => {
                const billingScoreA = a.label.includes('lead') ? 4 : a.label.includes('supporting') ? 2 : 1;
                const billingScoreB = b.label.includes('lead') ? 4 : b.label.includes('supporting') ? 2 : 1;
                const payA = parseSalary(a.cost);
                const payB = parseSalary(b.cost);
                return (billingScoreB + payB * 2) - (billingScoreA + payA * 2);
              });
              // 90% of the time takes top attractive offer; 10% passes if tired/uninspired
              if (Math.random() < 0.1 && validOffers.length > 1) {
                chosenOpt = validOffers[1];
              } else {
                chosenOpt = validOffers[0];
              }
            } else {
              chosenOpt = openOptions[0];
            }
          } else if (item.kind === 'deal') {
            const counterOpt = openOptions.find((o: any) => o.id.includes('counter:'));
            const signOpt = openOptions.find((o: any) => o.id.includes('sign:'));
            // 50% tries to counter for better money, 50% just signs the deal happily
            if (counterOpt && Math.random() < 0.5) {
              chosenOpt = counterOpt;
            } else {
              chosenOpt = signOpt ?? openOptions[0];
            }
          } else if (item.kind === 'agent') {
            // Almost always signs with the agent
            chosenOpt = openOptions.find((o: any) => o.label.startsWith('Sign')) ?? openOptions[0];
          } else if (item.kind === 'awards') {
            // Average player: campaigns quietly if they have some money, campaigns hard if wealthy
            const hard = openOptions.find((o: any) => o.label === 'Campaign hard');
            const quiet = openOptions.find((o: any) => o.label === 'Campaign quietly');
            if (hard && status.cash >= 3.0) {
              chosenOpt = hard;
            } else if (quiet && status.cash >= 0.8) {
              chosenOpt = quiet;
            } else {
              chosenOpt = openOptions.find((o: any) => o.label.startsWith('Pass') || o.id.startsWith('pass')) ?? openOptions[0];
            }
          } else if (item.kind === 'holdout') {
            // Sometimes holds out, sometimes signs as is
            const holdoutOpt = openOptions.find((o: any) => o.id.startsWith('holdout:'));
            const signOpt = openOptions.find((o: any) => o.id.startsWith('sign:'));
            chosenOpt = (Math.random() < 0.6 && holdoutOpt) ? holdoutOpt : (signOpt ?? openOptions[0]);
          } else if (item.kind === 'moment' || item.about === 'creative_input') {
            // Intuitively picks character arc, offer to director, or play as written
            const arc = openOptions.find((o: any) => o.id.includes('character_arc'));
            const offerDir = openOptions.find((o: any) => o.id.includes('offer'));
            const written = openOptions.find((o: any) => o.id.includes('as_written'));
            chosenOpt = arc ?? offerDir ?? written ?? openOptions[0];
          } else if (item.kind === 'prep') {
            chosenOpt = openOptions[0];
          } else {
            chosenOpt = openOptions.find((o: any) => o.id === item.defaultOption) ?? openOptions[0];
          }

        } else {
          // ==================== POOR JUDGMENT PLAYER ====================
          // Impulsive, reckless, inconsistent:
          // - Passes on great prestige offers out of petulance or stubbornness
          // - Chooses messy scripts because they think it's "edgy"
          // - Overreaches in negotiations (demands First-Dollar Gross points with low heat)
          // - Blows money on expensive awards campaigns while low on funds
          if (item.kind === 'offers') {
            const validOffers = openOptions.filter((o: any) => o.group === 'offer' && !o.id.startsWith('pass'));
            const passOpt = openOptions.find((o: any) => o.id.startsWith('pass'));
            if (validOffers.length > 0) {
              // 30% of the time passes on good work to hold out for unrealistic stardom
              if (passOpt && Math.random() < 0.3) {
                chosenOpt = passOpt;
              } else {
                // Otherwise picks messy scripts or lowest pay
                validOffers.sort((a: any, b: any) => {
                  let scoreA = a.detail?.includes('script is a mess') ? 5 : 0;
                  let scoreB = b.detail?.includes('script is a mess') ? 5 : 0;
                  return scoreB - scoreA;
                });
                chosenOpt = validOffers[0];
              }
            } else {
              chosenOpt = openOptions[0];
            }
          } else if (item.kind === 'deal') {
            // Overreaches on deal: tries to demand First-Dollar Gross points with no leverage
            const grossOpt = openOptions.find((o: any) => o.id.includes('gross_points:'));
            const counterOpt = openOptions.find((o: any) => o.id.includes('counter:'));
            if (grossOpt) {
              chosenOpt = grossOpt; // will fail on low leverage
            } else if (counterOpt) {
              chosenOpt = counterOpt;
            } else {
              chosenOpt = openOptions[openOptions.length - 1];
            }
          } else if (item.kind === 'awards') {
            // Recklessly campaigns hard ($1.5M) even with little money!
            const hard = openOptions.find((o: any) => o.label === 'Campaign hard');
            chosenOpt = hard ?? openOptions[0];
          } else if (item.kind === 'holdout') {
            // Recklessly holds out even when easily replaceable
            const holdoutOpt = openOptions.find((o: any) => o.id.startsWith('holdout:'));
            chosenOpt = holdoutOpt ?? openOptions[0];
          } else if (item.kind === 'agent') {
            // 40% of the time refuses representation ("I manage myself!")
            const rejectOpt = openOptions.find((o: any) => o.id.startsWith('no_agent') || o.label.startsWith('Pass') || o.label.startsWith('Not yet'));
            chosenOpt = (Math.random() < 0.4 && rejectOpt) ? rejectOpt : openOptions[0];
          } else if (item.kind === 'moment' || item.about === 'creative_input') {
            // Clashes with directors or does impulsive unscripted adlibs
            const clash = openOptions.find((o: any) => o.id.includes('clash') || o.id.includes('adlib'));
            chosenOpt = clash ?? openOptions[openOptions.length - 1];
          } else {
            chosenOpt = openOptions[openOptions.length - 1];
          }
        }

        try {
          const ans = mcpCall('answer', { game_id: gameId, item_id: item.id, option_id: chosenOpt.id });
          roundLog.inboxAnswered = {
            kind: item.kind,
            chosen: chosenOpt.id,
            label: chosenOpt.label,
            detail: chosenOpt.detail,
          };
          roundLog.newsLines.push(...(ans.news ?? []).map((n: any) => n.text));
          if (verbose) {
            console.log(`[${currentQ} | Age ${status.age}] [${playerType.toUpperCase()}] Answered ${item.kind}: "${chosenOpt.label}" -> ${chosenOpt.id}`);
          }
        } catch {
          try {
            mcpCall('answer', { game_id: gameId, item_id: item.id, option_id: item.defaultOption });
          } catch {
            // continue
          }
        }
      }
    }

    // 2. Perform actions between turns when free
    if ((!inbox || inbox.length === 0) && actions && actions.length > 0) {
      const openActions = actions.filter((a: any) => a.blocked === null);

      if (playerType === 'good') {
        // Good player: proactive representation, small work early, percentage publicist
        const seekAgent = openActions.find((a: any) => a.id === 'seek_agent');
        const pubHire = openActions.find((a: any) => a.id === 'publicist:percent:0.05');
        const theatre = openActions.find((a: any) => a.id === 'small:theatre');
        const commercial = openActions.find((a: any) => a.id === 'small:commercial');

        if (!status.agent && seekAgent && status.credits >= 2) {
          const res = mcpCall('perform', { game_id: gameId, action_id: seekAgent.id });
          roundLog.actionTaken = 'seek_agent';
          roundLog.newsLines.push(...(res.news ?? []).map((n: any) => n.text));
          if (verbose) console.log(`[${currentQ} | Age ${status.age}] [GOOD] Performed seek_agent`);
        } else if (!status.team?.some((l: string) => l.startsWith('Publicist')) && pubHire && status.cash > 0.3 && status.credits >= 3) {
          const res = mcpCall('perform', { game_id: gameId, action_id: pubHire.id });
          roundLog.actionTaken = pubHire.id;
          roundLog.newsLines.push(...(res.news ?? []).map((n: any) => n.text));
          if (verbose) console.log(`[${currentQ} | Age ${status.age}] [GOOD] Hired publicist on percentage`);
        } else if (status.credits < 3 && theatre) {
          const res = mcpCall('perform', { game_id: gameId, action_id: theatre.id });
          roundLog.actionTaken = theatre.id;
          roundLog.newsLines.push(...(res.news ?? []).map((n: any) => n.text));
        } else if (status.cash < 0.1 && commercial) {
          const res = mcpCall('perform', { game_id: gameId, action_id: commercial.id });
          roundLog.actionTaken = commercial.id;
          roundLog.newsLines.push(...(res.news ?? []).map((n: any) => n.text));
        }

        // Adjust spending up slightly if very wealthy ($2M+)
        if (status.cash >= 2.0 && status.spendingThousands < 150) {
          mcpCall('set_spending', { game_id: gameId, thousands: 150 });
        }

      } else if (playerType === 'average') {
        // Average player:
        // - Seeks agent when they notice they have no agent and have a few credits
        const seekAgent = openActions.find((a: any) => a.id === 'seek_agent');
        const commercial = openActions.find((a: any) => a.id === 'small:commercial');

        if (!status.agent && seekAgent && status.credits >= 3 && Math.random() < 0.7) {
          const res = mcpCall('perform', { game_id: gameId, action_id: seekAgent.id });
          roundLog.actionTaken = 'seek_agent';
          roundLog.newsLines.push(...(res.news ?? []).map((n: any) => n.text));
          if (verbose) console.log(`[${currentQ} | Age ${status.age}] [AVG] Performed seek_agent`);
        } else if (status.cash < 0.05 && commercial) {
          // Takes commercial work when running low on cash
          const res = mcpCall('perform', { game_id: gameId, action_id: commercial.id });
          roundLog.actionTaken = commercial.id;
          roundLog.newsLines.push(...(res.news ?? []).map((n: any) => n.text));
          if (verbose) console.log(`[${currentQ} | Age ${status.age}] [AVG] Took commercial for quick cash`);
        }

        // Lifestyle creep: if cash > $1M, average player bumps spending to $150K
        if (status.cash >= 1.0 && status.spendingThousands < 150) {
          mcpCall('set_spending', { game_id: gameId, thousands: 150 });
          if (verbose) console.log(`[${currentQ} | Age ${status.age}] [AVG] Upgraded spending to $150K/yr`);
        } else if (status.cash >= 5.0 && status.spendingThousands < 300) {
          mcpCall('set_spending', { game_id: gameId, thousands: 300 });
          if (verbose) console.log(`[${currentQ} | Age ${status.age}] [AVG] Upgraded spending to $300K/yr`);
        }

      } else {
        // Poor judgment player: maintains excessive spending, does no small work
        if (status.spendingThousands < 300 && status.cash >= 0) {
          try {
            mcpCall('set_spending', { game_id: gameId, thousands: 300 });
          } catch {
            // blocked if in debt
          }
        }
      }
    }

    // Advance 1 quarter via MCP
    const adv = mcpCall('advance', { game_id: gameId, steps: 1 });
    over = adv.over;
    if (adv.news && adv.news.length > 0) {
      roundLog.newsLines.push(...adv.news.map((n: any) => n.text));
    }
    logs.push(roundLog);
  }

  // Final retrospective via MCP history & obituary
  const finalObit = mcpCall('obituary', { game_id: gameId });
  const finalStatus = mcpCall('look', { game_id: gameId }).status;
  const filmography = mcpCall('history', { game_id: gameId, view: 'films' });
  mcpCall('close_game', { game_id: gameId });

  const creditsCount = Array.isArray(filmography) ? filmography.length : 0;
  const leadsCount = Array.isArray(filmography) ? filmography.filter((f: any) => f.part === 'the lead' || f.part === 'lead').length : 0;
  const workingYears = new Set(Array.isArray(filmography) ? filmography.map((f: any) => f.year) : []).size;

  return {
    seed,
    playerType,
    ambition,
    name,
    startAge,
    finalAge: finalStatus.age,
    creditsCount,
    workingYears,
    leadsCount,
    nomsCount: finalStatus.honours?.nominations ?? 0,
    winsCount: finalStatus.honours?.wins ?? 0,
    peakCash: finalObit.peakMoney ?? 0,
    finalCash: finalStatus.cash ?? 0,
    debtAtEnd: (finalStatus.cash ?? 0) < 0,
    everInDebt,
    milestonesReached: finalObit.ambition?.reached?.length ?? 0,
    milestonesList: finalObit.ambition?.reached ?? [],
    verdict: finalObit.ambition?.verdict ?? '',
    measure: finalObit.ambition?.measure ?? '',
    logs,
  };
}

async function runAudit() {
  console.log('========================================================================');
  console.log('CALLBACK MCP SERVER BALANCE AUDIT: GOOD vs AVERAGE vs POOR JUDGMENT');
  console.log('========================================================================\n');

  // PART 1: Narrative Playthrough of an Average Player (Seed 101, Ambition: work)
  console.log('>>> [PART 1] DEEP PLAYTHROUGH: AVERAGE / CASUAL PLAYER (Seed 101, "work")');
  const avgSample = playCareerMcp(101, 'average', 'work', 'drama_school', true);
  console.log('\n--- Average Player Final Obituary ---');
  console.log(`Actor: ${avgSample.name} (Age ${avgSample.startAge} -> ${avgSample.finalAge})`);
  console.log(`Ambition: ${avgSample.ambition} | Measure: ${avgSample.measure}`);
  console.log(`Verdict: "${avgSample.verdict}"`);
  console.log(`Milestones Reached: ${avgSample.milestonesReached} / 4:`, avgSample.milestonesList);
  console.log(`Credits: ${avgSample.creditsCount} (Leads: ${avgSample.leadsCount}, Working Years: ${avgSample.workingYears})`);
  console.log(`Awards: ${avgSample.winsCount} Wins, ${avgSample.nomsCount} Nominations`);
  console.log(`Finances: Peak $${avgSample.peakCash.toFixed(2)}M | Final $${avgSample.finalCash.toFixed(2)}M | Debt: ${avgSample.debtAtEnd}\n`);

  // PART 2: Statistical Batch across 20 distinct seeds comparing all 3 types
  console.log('========================================================================');
  console.log('>>> [PART 2] STATISTICAL 3-WAY COMPARISON (20 SEEDS ACROSS 4 AMBITIONS)');
  console.log('========================================================================\n');

  const ambitions = ['work', 'prize', 'fortune', 'franchise'];
  const goodResults: CareerResult[] = [];
  const avgResults: CareerResult[] = [];
  const poorResults: CareerResult[] = [];

  const seeds = [10, 25, 42, 77, 99, 123, 204, 315, 444, 555, 612, 718, 808, 921, 1024, 1150, 1277, 1389, 1450, 1599];

  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i] as number;
    const amb = ambitions[i % ambitions.length] as string;
    const gr = playCareerMcp(s, 'good', amb, 'drama_school', false);
    const ar = playCareerMcp(s, 'average', amb, 'drama_school', false);
    const pr = playCareerMcp(s, 'poor', amb, 'drama_school', false);
    goodResults.push(gr);
    avgResults.push(ar);
    poorResults.push(pr);
    console.log(`Seed ${s} (${amb.padEnd(9)}): Good: ${gr.milestonesReached}ms, $${gr.finalCash.toFixed(1)}M | Avg: ${ar.milestonesReached}ms, $${ar.finalCash.toFixed(1)}M | Poor: ${pr.milestonesReached}ms, $${pr.finalCash.toFixed(1)}M (${pr.debtAtEnd ? 'DEBT' : 'ok'})`);
  }

  // Summary aggregation
  const avg = (arr: number[]) => (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2);
  const count = (arr: boolean[]) => arr.filter(Boolean).length;

  console.log('\n========================================================================');
  console.log('FINAL COMPARATIVE SUMMARY (N=20 per archetype)');
  console.log('========================================================================');

  console.log('\n--- 1. SKILLED / GOOD PLAYER ---');
  console.log(`Avg Milestones Reached: ${avg(goodResults.map(r => r.milestonesReached))} / 4`);
  console.log(`Milestones Breakdown: 4: ${goodResults.filter(r => r.milestonesReached === 4).length}, 3: ${goodResults.filter(r => r.milestonesReached === 3).length}, 2: ${goodResults.filter(r => r.milestonesReached === 2).length}, 1: ${goodResults.filter(r => r.milestonesReached === 1).length}, 0: ${goodResults.filter(r => r.milestonesReached === 0).length}`);
  console.log(`Verdicts:`);
  console.log(`  "They got everything": ${goodResults.filter(r => r.verdict.includes('everything')).length}`);
  console.log(`  "They got most": ${goodResults.filter(r => r.verdict.includes('most')).length}`);
  console.log(`  "They got some": ${goodResults.filter(r => r.verdict.includes('some')).length}`);
  console.log(`  "They wanted more": ${goodResults.filter(r => r.verdict.includes('wanted more')).length}`);
  console.log(`  "What they wanted never came": ${goodResults.filter(r => r.verdict.includes('never came')).length}`);
  console.log(`Avg Credits: ${avg(goodResults.map(r => r.creditsCount))} (Leads: ${avg(goodResults.map(r => r.leadsCount))})`);
  console.log(`Avg Final Cash: $${avg(goodResults.map(r => r.finalCash))}M (Peak: $${avg(goodResults.map(r => r.peakCash))}M)`);
  console.log(`Debt Rate: ${count(goodResults.map(r => r.debtAtEnd))} / 20 (${(count(goodResults.map(r => r.debtAtEnd)) / 20 * 100).toFixed(0)}%)`);

  console.log('\n--- 2. AVERAGE / CASUAL PLAYER ---');
  console.log(`Avg Milestones Reached: ${avg(avgResults.map(r => r.milestonesReached))} / 4`);
  console.log(`Milestones Breakdown: 4: ${avgResults.filter(r => r.milestonesReached === 4).length}, 3: ${avgResults.filter(r => r.milestonesReached === 3).length}, 2: ${avgResults.filter(r => r.milestonesReached === 2).length}, 1: ${avgResults.filter(r => r.milestonesReached === 1).length}, 0: ${avgResults.filter(r => r.milestonesReached === 0).length}`);
  console.log(`Verdicts:`);
  console.log(`  "They got everything": ${avgResults.filter(r => r.verdict.includes('everything')).length}`);
  console.log(`  "They got most": ${avgResults.filter(r => r.verdict.includes('most')).length}`);
  console.log(`  "They got some": ${avgResults.filter(r => r.verdict.includes('some')).length}`);
  console.log(`  "They wanted more": ${avgResults.filter(r => r.verdict.includes('wanted more')).length}`);
  console.log(`  "What they wanted never came": ${avgResults.filter(r => r.verdict.includes('never came')).length}`);
  console.log(`Avg Credits: ${avg(avgResults.map(r => r.creditsCount))} (Leads: ${avg(avgResults.map(r => r.leadsCount))})`);
  console.log(`Avg Final Cash: $${avg(avgResults.map(r => r.finalCash))}M (Peak: $${avg(avgResults.map(r => r.peakCash))}M)`);
  console.log(`Debt Rate: ${count(avgResults.map(r => r.debtAtEnd))} / 20 (${(count(avgResults.map(r => r.debtAtEnd)) / 20 * 100).toFixed(0)}%)`);

  console.log('\n--- 3. POOR JUDGMENT PLAYER ---');
  console.log(`Avg Milestones Reached: ${avg(poorResults.map(r => r.milestonesReached))} / 4`);
  console.log(`Milestones Breakdown: 4: ${poorResults.filter(r => r.milestonesReached === 4).length}, 3: ${poorResults.filter(r => r.milestonesReached === 3).length}, 2: ${poorResults.filter(r => r.milestonesReached === 2).length}, 1: ${poorResults.filter(r => r.milestonesReached === 1).length}, 0: ${poorResults.filter(r => r.milestonesReached === 0).length}`);
  console.log(`Verdicts:`);
  console.log(`  "They got everything": ${poorResults.filter(r => r.verdict.includes('everything')).length}`);
  console.log(`  "They got most": ${poorResults.filter(r => r.verdict.includes('most')).length}`);
  console.log(`  "They got some": ${poorResults.filter(r => r.verdict.includes('some')).length}`);
  console.log(`  "They wanted more": ${poorResults.filter(r => r.verdict.includes('wanted more')).length}`);
  console.log(`  "What they wanted never came": ${poorResults.filter(r => r.verdict.includes('never came')).length}`);
  console.log(`Avg Credits: ${avg(poorResults.map(r => r.creditsCount))} (Leads: ${avg(poorResults.map(r => r.leadsCount))})`);
  console.log(`Avg Final Cash: $${avg(poorResults.map(r => r.finalCash))}M (Peak: $${avg(poorResults.map(r => r.peakCash))}M)`);
  console.log(`Debt Rate: ${count(poorResults.map(r => r.debtAtEnd))} / 20 (${(count(poorResults.map(r => r.debtAtEnd)) / 20 * 100).toFixed(0)}%)`);
}

runAudit().catch(err => {
  console.error('Audit failed with error:', err);
  process.exit(1);
});
