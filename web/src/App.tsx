// The screens, in order: character creation, the hub (with its pushed decisions and the Reckoning),
// the obituary. The engine runs in-process; there is no server.
import { useCallback, useEffect, useRef, useState } from 'react';
import { clearSave, loadGame, newGame, saveGame, type Game } from './engine';
import { CharacterCreation, type Begin } from './screens/CharacterCreation';
import { Hub } from './screens/Hub';
import { Obituary } from './screens/Obituary';
import { Busy, ErrorNote } from './components/Data';

export default function App() {
  const game = useRef<Game | null>(null);
  const [stage, setStage] = useState<'loading' | 'menu' | 'building' | 'playing' | 'over'>('loading');
  const [, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [gen, setGen] = useState(0);

  // Pointer parallax for the key light (styles.css .stage::before).
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      document.documentElement.style.setProperty('--px', String(e.clientX / window.innerWidth - 0.5));
      document.documentElement.style.setProperty('--py', String(e.clientY / window.innerHeight - 0.5));
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Resume a saved career.
  useEffect(() => {
    void loadGame().then((g) => {
      game.current = g;
      setStage(g ? (g.isOver() ? 'over' : 'playing') : 'menu');
    });
  }, []);

  const changed = useCallback(() => {
    setTick((t) => t + 1);
    if (game.current?.isOver()) setStage('over');
  }, []);

  const [buildLabel, setBuildLabel] = useState('');
  const begin = async (b: Begin) => {
    setBuildLabel(b.size === 'full' ? 'Building the industry: twelve thousand careers, a hundred studios' : 'Building a smaller industry: three thousand careers');
    setStage('building');
    setError(null);
    try {
      game.current = await newGame({ seed: b.seed, background: b.background, ambition: b.ambition, name: b.name, size: b.size });
      await saveGame(game.current);
      setStage('playing');
    } catch (e) {
      setError((e as Error).message);
      setStage('menu');
    }
  };

  const quit = async () => {
    await clearSave();
    game.current = null;
    setStage('menu');
  };

  return (
    <div className="stage">
      <div className="shell"><ErrorNote error={error} /></div>
      {stage === 'loading' && <div className="shell"><Busy label="Loading the reel" /></div>}
      {stage === 'building' && <div className="shell" style={{ paddingTop: '30vh' }}><Busy label={buildLabel} /></div>}
      {stage === 'menu' && <CharacterCreation onBegin={begin} onLoad={(g) => { game.current = g; void saveGame(g); setStage(g.isOver() ? 'over' : 'playing'); setGen((n) => n + 1); }} />}
      {stage === 'playing' && game.current && <Hub key={gen} game={game.current} changed={changed} onQuit={quit} onLoad={(g) => { game.current = g; void saveGame(g); setStage(g.isOver() ? 'over' : 'playing'); setGen((n) => n + 1); }} />}
      {stage === 'over' && game.current && <Obituary game={game.current} onAgain={quit} />}
    </div>
  );
}
