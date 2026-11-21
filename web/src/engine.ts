// The web's only door into the engine (design/open-calendar-redesign.md §4.4, T4): the Game facade,
// run in-process. Everything a screen shows is plain data from Game; nothing here knows a formula.
// Saves live in IndexedDB (§12.2: a save is the seed, a state snapshot and the log); the log can be
// downloaded as one .json file.
import { Game, type SaveFile } from '../../engine/src/game/index.ts';

export { Game };
export type { AdvanceResult, Ambition, BackgroundKey, ChoiceView, InboxView, NewsView, YearCard } from '../../engine/src/game/index.ts';

export type Status = ReturnType<Game['status']>;
export type Obituary = ReturnType<Game['obituary']>;
export type FilmRow = ReturnType<Game['filmography']>[number];
export type Person = ReturnType<Game['people']>[number];

const DB = 'callback';
const STORE = 'saves';
const KEY = 'current';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = f(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveGame(g: Game): Promise<void> {
  try { await tx('readwrite', (s) => s.put(g.save(), KEY)); } catch { /* storage unavailable: play on without saving */ }
}

export async function loadGame(): Promise<Game | null> {
  try {
    const save = (await tx('readonly', (s) => s.get(KEY))) as SaveFile | undefined;
    return save ? Game.load(save) : null;
  } catch {
    return null;
  }
}

export async function clearSave(): Promise<void> {
  try { await tx('readwrite', (s) => s.delete(KEY)); } catch { /* ignore */ }
}

/** Give the browser a moment to paint before a long synchronous engine call. */
export const nextFrame = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

export async function newGame(o: Parameters<typeof Game.create>[0]): Promise<Game> {
  await nextFrame();
  return Game.create(o);
}

/** The world event log as a .json download (§12.2). */
export function downloadLog(g: Game): void {
  const blob = new Blob([JSON.stringify({ format: 'callback-log', v: 1, events: g.events() })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `callback-log-${g.status().name.replace(/\s+/g, '-').toLowerCase()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
