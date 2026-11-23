import { handle } from '../mcp/server.ts';

function callMCP(name: string, args: Record<string, unknown> = {}): any {
  const req = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  };
  const res: any = handle(req);
  if (res.isError) {
    throw new Error(`MCP tool ${name} failed: ${res.content?.[0]?.text}`);
  }
  return JSON.parse(res.content[0]?.text ?? '{}');
}

export function playtestAuteurCareer(seed: number) {
  console.log(`\n======================================================================`);
  console.log(`PLAYTEST SESSION: 30-YEAR AUTEUR VISIONARY CAREER (Seed ${seed})`);
  console.log(`======================================================================`);

  const startRes = callMCP('new_game', {
    seed,
    background: 'industry_family',
    ambition: 'voice',
    size: 'small',
  });
  const gameId = startRes.game_id;
  const startStatus = startRes.status;
  console.log(`Player: ${startStatus.name}, Background: ${startStatus.background}, Starting Cash: $${startStatus.cash}M`);

  let turn = 0;
  let over = false;
  let selfFinancedCount = 0;
  let devProjectsStarted = 0;
  let scriptPolishes = 0;
  let starsAttached = 0;
  let pitchesMade = 0;
  let pitchWins = 0;
  let studioOffers = 0;
  let notesDefended = 0;
  let notesConceded = 0;
  let shootStylesChosen: Record<string, number> = {};
  let cutsContested = 0;
  let cutsLocked = 0;
  let disownedCount = 0;
  let backendPayoutsObserved = 0;
  let totalBackendEarned = 0;

  const highlights: string[] = [];
  const narrativeLogs: string[] = [];

  while (!over && turn < 120) {
    turn++;
    let hubState = callMCP('look', { game_id: gameId });
    const currentAge = hubState.status.age;

    // 1. Process all pending inbox items
    while ((hubState.inbox ?? []).length > 0) {
      const item = hubState.inbox[0];
      const open = item.options.filter((o: any) => !o.blocked);
      let chosen = item.defaultOption;

      if (item.kind === 'directing') {
        studioOffers++;
        narrativeLogs.push(`[Age ${currentAge}] Directing Offer: "${item.title}" - ${item.body}`);
        // Auteur strategy: Try Final Cut first, then backend points counter, then accept
        const finalCutOpt = open.find((o: any) => o.id.includes('direct:final_cut'));
        const counterOpt = open.find((o: any) => o.id.includes('direct:counter'));
        const acceptOpt = open.find((o: any) => o.id.startsWith('direct:yes'));
        chosen = finalCutOpt ? finalCutOpt.id : counterOpt ? counterOpt.id : acceptOpt ? acceptOpt.id : item.defaultOption;
        highlights.push(`[Age ${currentAge}] Accepted directing job for "${item.title}" (${chosen.includes('final_cut') ? 'Guaranteed Final Cut' : chosen.includes('counter') ? 'Negotiated Points' : 'Standard Terms'})`);
      } else if (item.kind === 'shoot_style') {
        const styleOpt = open.find((o: any) => o.id.includes('long_takes') || o.id.includes('improvisation')) ?? open[0];
        chosen = styleOpt ? styleOpt.id : item.defaultOption;
        const styleKey = chosen.split(':').pop() ?? 'unknown';
        shootStylesChosen[styleKey] = (shootStylesChosen[styleKey] ?? 0) + 1;
        narrativeLogs.push(`[Age ${currentAge}] Shoot Style Prompt: "${item.title}" -> Chose: ${styleOpt?.label}`);
      } else if (item.kind === 'script_note') {
        narrativeLogs.push(`[Age ${currentAge}] Script Note: "${item.title}" - ${item.body}`);
        // Defend vision 70% of the time, occasionally concede on ensemble
        const defendOpt = open.find((o: any) => o.id.includes('ambiguity'));
        const ensembleOpt = open.find((o: any) => o.id.includes('whole_film'));
        if (defendOpt && (turn % 3 !== 0)) {
          chosen = defendOpt.id;
          notesDefended++;
          highlights.push(`[Age ${currentAge}] Defended artistic vision against studio note on ${item.title}`);
        } else if (ensembleOpt) {
          chosen = ensembleOpt.id;
          notesConceded++;
          highlights.push(`[Age ${currentAge}] Conceded script note to balance ensemble on ${item.title}`);
        } else {
          chosen = open[0]?.id ?? item.defaultOption;
        }
      } else if (item.kind === 'edit_cut') {
        narrativeLogs.push(`[Age ${currentAge}] Edit Cut Prompt: "${item.title}" - ${item.body}`);
        const lockOpt = open.find((o: any) => o.id.includes('lock_cut'));
        const contestOpt = open.find((o: any) => o.id.includes('contest_cut'));
        const testOpt = open.find((o: any) => o.id.includes('test_screen'));
        const disownOpt = open.find((o: any) => o.id.includes('disown'));

        if (lockOpt) {
          chosen = lockOpt.id;
          cutsLocked++;
          highlights.push(`[Age ${currentAge}] Locked Director's Cut on ${item.title}`);
        } else if (contestOpt) {
          chosen = contestOpt.id;
          cutsContested++;
          highlights.push(`[Age ${currentAge}] Fought studio for auteur cut on ${item.title}`);
        } else if (testOpt) {
          chosen = testOpt.id;
        } else if (disownOpt && turn % 20 === 0) {
          // Probe disowning once per career if in conflict
          chosen = disownOpt.id;
          disownedCount++;
          highlights.push(`[Age ${currentAge}] DISOWNED FILM AS ALAN SMITHEE: ${item.title}!`);
        } else {
          chosen = open[0]?.id ?? item.defaultOption;
        }
      } else if (item.kind === 'offers') {
        // Take an open prestigious acting offer if available and unblocked, else pass
        const prestige = open.find((o: any) => o.group === 'offer' && (o.label.includes('critics') || o.detail?.includes('indie')));
        if (prestige) {
          chosen = prestige.id;
        } else {
          const pass = open.find((o: any) => o.id.startsWith('pass'));
          chosen = pass ? pass.id : (open[0]?.id ?? item.defaultOption);
        }
      } else if (item.kind === 'deal') {
        const creativeOpt = open.find((o: any) => o.id.includes('creative_clause') || o.id.includes('points'));
        chosen = creativeOpt ? creativeOpt.id : item.defaultOption;
      } else if (item.about === 'creative_input') {
        const subtextOpt = open.find((o: any) => o.id.includes('elevate_subtext'));
        chosen = subtextOpt ? subtextOpt.id : item.defaultOption;
      } else {
        chosen = open[0]?.id ?? item.defaultOption;
      }

      const ansRes = callMCP('answer', { game_id: gameId, item_id: item.id, option_id: chosen });
      hubState = callMCP('look', { game_id: gameId });
    }

    // 2. Free Quarter Actions: Active Auteur Slate Management
    const actions = hubState.actions ?? [];
    const isFree = !actions.some((a: any) => a.id.startsWith('pitch:') && a.blocked);

    if (isFree) {
      // Check current development slate
      const slateRes = callMCP('development_slate', { game_id: gameId });
      const slate = slateRes.slate ?? [];

      // A. If cash >= $1.5M and we haven't self-financed recently, execute self_finance_film!
      if (hubState.status.cash >= 1.2 && selfFinancedCount < 3 && turn % 15 === 0) {
        console.log(`>>> [Age ${currentAge}] EXECUTING SELF-FINANCED MICRO FEATURE ($500K Personal Investment)...`);
        const sfRes = callMCP('self_finance_film', { game_id: gameId });
        selfFinancedCount++;
        highlights.push(`[Age ${currentAge}] Self-financed original micro-budget feature with $500K personal funds (25% backend, guaranteed Final Cut)`);
        if (sfRes.news) narrativeLogs.push(...sfRes.news.map((n: any) => `[Self-Finance News] ${n.text}`));
      }
      // B. If we have a project in development, polish its script!
      else if (slate.length > 0 && scriptPolishes < devProjectsStarted * 2) {
        const targetProj = slate[0];
        console.log(`>>> [Age ${currentAge}] Polishing script for development project "${targetProj.title}" (Current momentum: ${targetProj.momentum})...`);
        const polRes = callMCP('polish_script', { game_id: gameId, film: targetProj.film });
        scriptPolishes++;
        highlights.push(`[Age ${currentAge}] Spent quarter polishing screenplay for "${targetProj.title}"`);
        if (polRes.news) narrativeLogs.push(...polRes.news.map((n: any) => `[Polish News] ${n.text}`));
      }
      // C. If slate has room (under 2), option a new original screenplay into development!
      else if (slate.length < 2 && devProjectsStarted < 8 && turn % 6 === 0) {
        const scale = turn % 12 === 0 ? 'prestige' : 'indie';
        console.log(`>>> [Age ${currentAge}] Optioning new ${scale} project into development slate...`);
        const devRes = callMCP('develop_project', { game_id: gameId, scale });
        devProjectsStarted++;
        highlights.push(`[Age ${currentAge}] Optioned new ${scale} original screenplay into development`);
        if (devRes.news) narrativeLogs.push(...devRes.news.map((n: any) => `[Develop News] ${n.text}`));
      }
      // D. Otherwise, pitch an indie film to finance immediately
      else {
        const pitchIndie = actions.find((a: any) => a.id === 'pitch:indie' && !a.blocked);
        const pitchMicro = actions.find((a: any) => a.id === 'pitch:micro' && !a.blocked);
        const pitchToUse = pitchIndie ?? pitchMicro;
        if (pitchToUse) {
          pitchesMade++;
          const perfRes = callMCP('perform', { game_id: gameId, action_id: pitchToUse.id });
          const won = perfRes.news?.find((n: any) => n.kind === 'work' && n.text?.includes('directing'));
          if (won) {
            pitchWins++;
            highlights.push(`[Age ${currentAge}] Pitch Financed: ${won.text}`);
          }
        }
      }

      // Check active projects casting: Self-cast or name cast!
      const myProjs = callMCP('my_projects', { game_id: gameId }).projects ?? [];
      for (const p of myProjs) {
        if (p.parts && p.parts.includes(1) && turn % 5 === 0) {
          // Find player id and cast self in supporting/lead
          const pSearch = callMCP('find_person', { game_id: gameId, name: hubState.status.name });
          const myId = pSearch.people?.[0]?.id;
          if (myId !== undefined) {
            try {
              const castNews = callMCP('cast', { game_id: gameId, film: p.film, billing: 0, person: myId });
              highlights.push(`[Age ${currentAge}] Successfully cast self as lead in directed film "${p.title}"`);
            } catch (e) {
              // Ignore if already booked
            }
          }
        }
      }
    }

    // 3. Advance simulation
    const adv = callMCP('advance', { game_id: gameId, steps: 1 });
    if (adv.news && adv.news.length > 0) {
      for (const n of adv.news) {
        if (n.kind === 'awards' && n.text?.includes('premiered')) {
          highlights.push(`[Festival Premiere] ${n.text}`);
        }
        if (n.kind === 'world' && (n.text?.includes('pleased') || n.text?.includes('disappointed') || n.text?.includes('Director Jail'))) {
          narrativeLogs.push(`[Studio Feedback] ${n.text}`);
        }
      }
    }
    over = adv.over;
  }

  // Final career analysis
  const finalLook = callMCP('look', { game_id: gameId });
  const obit = callMCP('obituary', { game_id: gameId });
  const filmography = callMCP('history', { game_id: gameId, view: 'films' });
  const timeline = callMCP('history', { game_id: gameId, view: 'timeline' });
  const trades = callMCP('history', { game_id: gameId, view: 'trades' });
  const milestones = callMCP('history', { game_id: gameId, view: 'milestones' });
  const expectations = callMCP('studio_expectations', { game_id: gameId }).expectations;

  const directedFilms = filmography.filter((f: any) => f.part?.includes('director'));
  const actingFilms = filmography.filter((f: any) => !f.part?.includes('director'));

  // Calculate backend bonuses observed in finance lines
  for (const df of directedFilms) {
    if (df.finance) {
      for (const line of df.finance) {
        if (line[0]?.includes('profit') || line[0]?.includes('pay') || line[0]?.includes('Gross')) {
          // Track finance details
        }
      }
    }
  }

  console.log(`\n======================================================================`);
  console.log(`CAREER OUTCOME REPORT: ${startStatus.name} (Seed ${seed})`);
  console.log(`======================================================================`);
  console.log(`Age: ${finalLook.status.age} | Final Cash: $${finalLook.status.cash.toFixed(2)}M | Spend: $${finalLook.status.spendingThousands}K/yr`);
  console.log(`Total Film Credits: ${filmography.length} (Directed: ${directedFilms.length}, Acted: ${actingFilms.length})`);
  console.log(`Credits Breakdown in Status:`, finalLook.status.creditsBreakdown);
  console.log(`Ambition: ${obit.ambition?.measure}`);
  console.log(`Verdict: ${obit.ambition?.verdict}`);
  console.log(`Milestones Reached: ${obit.ambition?.reached?.join(' | ') || 'None'}`);

  console.log(`\nAuteur Systems Activity:`);
  console.log(`- Development Projects Started: ${devProjectsStarted}`);
  console.log(`- Screenplays Polished in Development: ${scriptPolishes}`);
  console.log(`- Self-Financed Features ($500K Personal Equity): ${selfFinancedCount}`);
  console.log(`- Studio Directing Gigs Offered: ${studioOffers}`);
  console.log(`- Pitches Attempted: ${pitchesMade}, Won: ${pitchWins}`);
  console.log(`- Script Notes Defended: ${notesDefended}, Conceded: ${notesConceded}`);
  console.log(`- Shoot Styles Chosen:`, shootStylesChosen);
  console.log(`- Cuts Locked: ${cutsLocked}, Cuts Contested: ${cutsContested}, Disowned (Alan Smithee): ${disownedCount}`);

  console.log(`\nDirected Films Filmography (${directedFilms.length}):`);
  for (const df of directedFilms) {
    console.log(`- "${df.title}" (${df.year}, ${df.kind}, ${df.genre}):`);
    console.log(`  Role: ${df.part} | Reviews: ${df.reviews} | Box Office: ${df.boxOffice} | Notes: ${df.whatItDid ?? 'Released'}`);
    if (df.finance) {
      console.log(`  Financials: ${df.finance.map((l: any) => `${l[0]}: ${l[1]}`).join(' | ')}`);
    }
  }

  console.log(`\nRecent Trades News:`);
  for (const t of trades.slice(-8)) {
    console.log(`  * ${t}`);
  }

  console.log(`\nStudio Trust & Director Jail Status:`);
  let jailedStudios = 0;
  for (const exp of expectations) {
    if (exp.inDirectorJail) {
      jailedStudios++;
      console.log(`  [IN JAIL] Studio ${exp.name} (id ${exp.studioId}): Trust ${exp.trust}`);
    } else if (exp.trust !== 0) {
      console.log(`  [Active] Studio ${exp.name} (id ${exp.studioId}): Trust ${exp.trust}`);
    }
  }
  console.log(`Total Studios in Director Jail: ${jailedStudios} / ${expectations.length}`);

  console.log(`\nTop Career Highlights (Chronological Sample):`);
  for (const h of highlights.slice(0, 15)) {
    console.log(`  > ${h}`);
  }

  callMCP('close_game', { game_id: gameId });

  return {
    seed,
    name: startStatus.name,
    finalAge: finalLook.status.age,
    credits: filmography.length,
    directedCount: directedFilms.length,
    actingCount: actingFilms.length,
    cash: finalLook.status.cash,
    selfFinancedCount,
    devProjectsStarted,
    scriptPolishes,
    pitchesMade,
    pitchWins,
    studioOffers,
    notesDefended,
    disownedCount,
    jailedStudios,
    measure: obit.ambition?.measure,
    verdict: obit.ambition?.verdict,
  };
}

const run1 = playtestAuteurCareer(555);
const run2 = playtestAuteurCareer(888);
