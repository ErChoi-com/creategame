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

export function runAuteurPlaytest(seed: number) {
  console.log(`\n======================================================`);
  console.log(`STARTING AUTEUR RUN (Seed ${seed})`);
  console.log(`======================================================`);

  const startRes = callMCP('new_game', {
    seed,
    background: 'industry_family',
    ambition: 'voice',
    size: 'small',
  });
  const gameId = startRes.game_id;
  console.log(`Created player: ${startRes.status.name}, Age: ${startRes.status.age}, Ambition: Voice`);

  let turn = 0;
  let over = false;
  let directedCount = 0;
  let pitchAttempts = 0;
  let pitchSuccesses = 0;
  const directingLog: any[] = [];
  const logEvents: any[] = [];

  while (!over && turn < 140) {
    turn++;
    let state = callMCP('look', { game_id: gameId });

    // Answer inbox items one by one, refreshing state after each answer
    while ((state.inbox ?? []).length > 0) {
      const item = state.inbox[0];
      const open = item.options.filter((o: any) => !o.blocked);
      let chosen = item.defaultOption;

      if (item.kind === 'directing') {
        console.log(`[Q${state.status.age}y turn ${turn}] DIRECTING OFFER RECEIVED! "${item.title}"`);
        // As an auteur, try to negotiate final cut or counter
        const finalCutOpt = open.find((o: any) => o.id.includes('direct:final_cut'));
        const counterOpt = open.find((o: any) => o.id.includes('direct:counter'));
        const acceptOpt = open.find((o: any) => o.id.startsWith('direct:yes'));
        chosen = finalCutOpt ? finalCutOpt.id : counterOpt ? counterOpt.id : acceptOpt ? acceptOpt.id : item.defaultOption;
        directedCount++;
        directingLog.push({ type: 'studio_hire', turn, title: item.title, option: chosen });
      } else if (item.kind === 'shoot_style') {
        console.log(`[Turn ${turn}] SHOOT STYLE PROMPT: "${item.title}"`);
        const styleOpt = open.find((o: any) => o.id.includes('long_takes') || o.id.includes('improvisation'));
        chosen = styleOpt ? styleOpt.id : item.defaultOption;
        directingLog.push({ type: 'shoot_style', turn, title: item.title, style: chosen });
      } else if (item.kind === 'script_note') {
        console.log(`[Turn ${turn}] SCRIPT NOTE PROMPT: "${item.title}" (${item.body})`);
        // Auteur defends vision
        const noteOpt = open.find((o: any) => o.id.includes('ambiguity'));
        chosen = noteOpt ? noteOpt.id : item.defaultOption;
        directingLog.push({ type: 'script_note', turn, title: item.title, choice: chosen });
      } else if (item.kind === 'edit_cut') {
        console.log(`[Turn ${turn}] EDIT CUT PROMPT: "${item.title}"`);
        const contestOpt = open.find((o: any) => o.id.includes('contest_cut') || o.id.includes('test_screen'));
        chosen = contestOpt ? contestOpt.id : item.defaultOption;
        directingLog.push({ type: 'edit_cut', turn, title: item.title, choice: chosen });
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
      if (ansRes.news && ansRes.news.length > 0) {
        logEvents.push(...ansRes.news);
      }
      state = callMCP('look', { game_id: gameId });
    }

    // Free turn actions: Prioritize PITCHING!
    const actions = state.actions ?? [];
    const pitchMicro = actions.find((a: any) => a.id === 'pitch:micro' && !a.blocked);
    const pitchIndie = actions.find((a: any) => a.id === 'pitch:indie' && !a.blocked);
    const pitchPrestige = actions.find((a: any) => a.id === 'pitch:prestige' && !a.blocked);
    const pitchToUse = directedCount >= 2 ? (pitchPrestige ?? pitchIndie ?? pitchMicro) : (pitchIndie ?? pitchMicro);

    if (pitchToUse) {
      pitchAttempts++;
      const perfRes = callMCP('perform', { game_id: gameId, action_id: pitchToUse.id });
      if (perfRes.news && perfRes.news.length > 0) {
        logEvents.push(...perfRes.news);
        const pitchedNews = perfRes.news.find((n: any) => n.kind === 'work' && n.text?.includes('directing'));
        if (pitchedNews) {
          pitchSuccesses++;
          directedCount++;
          console.log(`>>> [Turn ${turn}] PITCH SUCCESS! ${pitchedNews.text}`);
          directingLog.push({ type: 'pitch_success', turn, text: pitchedNews.text });
        }
      }
    }

    // Advance 1 step
    const adv = callMCP('advance', { game_id: gameId, steps: 1 });
    if (adv.news && adv.news.length > 0) {
      logEvents.push(...adv.news);
      for (const n of adv.news) {
        if (n.kind === 'work' && (n.text?.includes('directing') || n.text?.includes('fell apart'))) {
          console.log(`[News] ${n.text}`);
        }
        if (n.kind === 'awards' && n.text?.includes('festival')) {
          console.log(`[Festival Award!] ${n.text}`);
        }
      }
    }
    over = adv.over;
  }

  const finalLook = callMCP('look', { game_id: gameId });
  const obit = callMCP('obituary', { game_id: gameId });
  const films = callMCP('history', { game_id: gameId, view: 'films' });
  const expectations = callMCP('studio_expectations', { game_id: gameId }).expectations;
  const directedFilms = films.filter((f: any) => f.director === 'you');

  console.log(`\n======================================================`);
  console.log(`CAREER SUMMARY (Seed ${seed})`);
  console.log(`======================================================`);
  console.log(`Final Age: ${finalLook.status.age}`);
  console.log(`Total Film Credits: ${films.length}`);
  console.log(`Pitch Attempts: ${pitchAttempts}, Successes: ${pitchSuccesses}`);
  console.log(`Total Directed Films Released: ${directedFilms.length}`);
  console.log(`Cash: $${finalLook.status.cash.toFixed(2)}M`);
  console.log(`Prestige: ${finalLook.status.prestige}, Heat: ${finalLook.status.heat}`);
  console.log(`Ambition: ${obit.ambition?.measure}`);
  console.log(`Verdict: ${obit.ambition?.verdict}`);
  console.log(`Milestones: ${obit.ambition?.reached?.join(', ') || 'None'}`);

  console.log(`\nDirected Films (${directedFilms.length}):`);
  for (const df of directedFilms) {
    console.log(`- "${df.title}" (${df.year}): Reviews: ${df.reviews}, Box Office: ${df.boxOffice}, Gross: $${df.gross ?? 0}M, Budget: $${df.budget ?? 0}M`);
    if (df.finance) console.log(`  Finance: ${JSON.stringify(df.finance)}`);
  }

  console.log(`\nDirecting Log Interventions (${directingLog.length}):`);
  for (const dl of directingLog) {
    console.log(`  [Turn ${dl.turn}] ${dl.type}: ${dl.title ?? dl.text ?? dl.style ?? dl.choice}`);
  }

  console.log(`\nStudio Trust / Jail Status:`);
  for (const exp of expectations) {
    if (exp.trust !== 0 || exp.inDirectorJail) {
      console.log(`  Studio ${exp.name} (id ${exp.studioId}): Trust ${exp.trust}, In Jail: ${exp.inDirectorJail}`);
    }
  }

  callMCP('close_game', { game_id: gameId });
  return {
    seed,
    age: finalLook.status.age,
    credits: films.length,
    directedCount: directedFilms.length,
    pitchAttempts,
    pitchSuccesses,
    verdict: obit.ambition?.verdict,
    measure: obit.ambition?.measure,
    expectations,
    directingLog,
  };
}

runAuteurPlaytest(42);
runAuteurPlaytest(123);
runAuteurPlaytest(777);
