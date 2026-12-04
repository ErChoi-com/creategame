import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DB_FILE, gamesRoot, GameStore } from '../node/gamedb.ts';
import { Game, type SaveFile } from '../src/game/index.ts';

// This script's one game has its own folder (§12.2). The old single-file save is imported the first time and left alone.
const GAME_DIR = path.join(gamesRoot(), 'tom-holland');
const OLD_SAVE = fileURLToPath(new URL('../../save_tom_holland.json', import.meta.url));
const store = new GameStore(path.join(GAME_DIR, DB_FILE));

function loadGame(): Game {
  if (fs.existsSync(store.file)) return store.load();
  if (!fs.existsSync(OLD_SAVE)) throw new Error(`No game in ${GAME_DIR}. Run "init" first.`);
  return Game.load(JSON.parse(fs.readFileSync(OLD_SAVE, 'utf-8')) as SaveFile);
}

function saveGame(g: Game): void {
  fs.mkdirSync(GAME_DIR, { recursive: true });
  store.save(g.state);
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
  const news = g.perform(actionId, process.argv[4] === undefined ? undefined : Number(process.argv[4]));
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
