/**
 * design/open-calendar-redesign.md §12.2 — query a saved game, read-only.
 *   npm run query                                   lists saved games and queries
 *   npm run query -- <folder> <query|"SELECT ..."> [name=value ...]
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { findGameFolder, gamesRoot, listGameFolders, queryGame } from '../node/gamedb.ts';

const queries = fileURLToPath(new URL('../queries', import.meta.url));
const root = gamesRoot();
// vite-node drops the script path from argv, so the arguments start at 2.
const [game, what, ...rest] = process.argv.slice(2).filter((a) => a !== '--');

if (!game || !what) {
  console.log('usage: npm run query -- <folder> <query|"SELECT ..."> [name=value ...]');
  console.log(`queries: ${readdirSync(queries).map((f) => f.replace(/\.sql$/, '')).join(', ')}`);
  console.table(listGameFolders(root));
} else {
  const dir = findGameFolder(root, game);
  if (!dir) throw new Error(`no saved game ${game} (looked in ${root})`);
  const file = `${queries}/${what}.sql`;
  const sql = /^[a-z_]+$/.test(what) && existsSync(file) ? readFileSync(file, 'utf-8') : what;
  const params = Object.fromEntries(rest.map((p) => {
    const [name, ...value] = p.split('=');
    const text = value.join('=');
    return [name!, text !== '' && !Number.isNaN(Number(text)) ? Number(text) : text];
  }));
  console.table(queryGame(dir, sql, params));
}
