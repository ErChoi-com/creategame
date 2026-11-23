import fs from 'node:fs';
import path from 'node:path';
import { Game, type SaveFile } from '../src/game/index.ts';

const SAVE_PATH = path.resolve('c:/Users/warfr/callbackgame/save_tom_holland.json');

function loadGame(): Game {
  if (!fs.existsSync(SAVE_PATH)) {
    throw new Error(`Save file not found at ${SAVE_PATH}. Run "init" first.`);
  }
  const raw = fs.readFileSync(SAVE_PATH, 'utf-8');
  const save = JSON.parse(raw) as SaveFile;
  return Game.load(save);
}

function saveGame(g: Game): void {
  const save = g.save();
  fs.writeFileSync(SAVE_PATH, JSON.stringify(save, null, 2), 'utf-8');
}

function hub(g: Game) {
  return {
    status: g.status(),
    calendar: g.calendar(),
    stance: g.stance(),
    inbox: g.inbox(),
    actions: g.availableActions(),
  };
}

const cmd = process.argv[2];

if (cmd === 'init') {
  const seed = process.argv[3] ? Number(process.argv[3]) : 1996; // 1996: Tom Holland birth year
  const g = Game.create({
    seed,
    name: 'Tom Holland',
    background: 'custom',
    custom: {
      age: 19,
      training: 2,
      talent: 3,
      fame: 1,
      money: 1,
      connections: 3,
      lane: ['action', 'hero'],
    },
    ambition: 'franchise',
    size: 'medium',
  });
  saveGame(g);
  console.log(JSON.stringify({ ok: true, seed, hub: hub(g) }, null, 2));
} else if (cmd === 'look') {
  const g = loadGame();
  console.log(JSON.stringify(hub(g), null, 2));
} else if (cmd === 'answer') {
  const itemId = process.argv[3];
  const optionId = process.argv[4];
  const g = loadGame();
  const news = g.answer(itemId, optionId);
  saveGame(g);
  console.log(JSON.stringify({ ok: true, news, hub: hub(g) }, null, 2));
} else if (cmd === 'perform') {
  const actionId = process.argv[3];
  const g = loadGame();
  const news = g.perform(actionId);
  saveGame(g);
  console.log(JSON.stringify({ ok: true, news, hub: hub(g) }, null, 2));
} else if (cmd === 'advance') {
  const g = loadGame();
  const result = g.advance();
  saveGame(g);
  console.log(JSON.stringify({ ok: true, result, hub: hub(g) }, null, 2));
} else if (cmd === 'history') {
  const g = loadGame();
  console.log(JSON.stringify({
    films: g.filmography(),
    timeline: g.timeline(),
    trades: g.trades(),
    roadNotTaken: g.roadNotTaken(),
  }, null, 2));
} else {
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}
