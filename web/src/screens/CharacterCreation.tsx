// ux/01's opening: a background and an ambition, both read from the engine (Game.options()).
import { useRef, useState } from 'react';
import { Game, importSave, type Ambition, type BackgroundKey } from '../engine';
import { ErrorNote } from '../components/Data';
import { Button, ChoiceGroup, Segmented, TextField } from '../components/Inputs';
import { Section } from '../components/Layout';

export interface Begin { background: BackgroundKey; ambition: Ambition; name: string; seed: number; size: 'full' | 'medium' }

export function CharacterCreation({ onBegin, onLoad }: { onBegin: (b: Begin) => void; onLoad: (g: Game) => void }) {
  const options = Game.options();
  const [background, setBackground] = useState<string | null>(null);
  const [ambition, setAmbition] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [size, setSize] = useState<'full' | 'medium'>('full');
  const [seed, setSeed] = useState('');
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  return (
    <main className="shell" style={{ paddingTop: 'clamp(48px, 12vh, 140px)', paddingBottom: 96 }}>
      <header className="rise">
        <p className="eyebrow">A Hollywood life</p>
        <h1 className="display" style={{ marginTop: 18 }}>Call<em>back</em></h1>
        <p className="lede" style={{ marginTop: 28 }}>You do not control whether the film is good. You control what you say yes to.</p>
      </header>

      <Section title="Where you came from" index="01 / Background" style={{ marginTop: 80 }}>
        <ChoiceGroup label="Background" columns="auto" value={background} onChange={setBackground}
          items={options.backgrounds.map((b) => ({ value: b.key, label: b.name, sub: b.tagline }))} />
      </Section>

      <Section title="What you’re chasing" index="02 / Ambition" hint="What your life will be measured against. You can change it once.">
        <ChoiceGroup label="Ambition" columns="auto" value={ambition} onChange={setAmbition}
          items={options.ambitions.map((a) => ({ value: a.key, label: a.name, sub: a.line }))} />
      </Section>

      <Section title="The town" index="03 / World" hint="The full industry is about twelve thousand careers and takes a moment to build; the smaller one is quicker. The same seed builds the same town.">
        <div className="row" style={{ gap: 24, flexWrap: 'wrap' }}>
          <Segmented label="World size" value={size} onChange={setSize}
            items={[{ value: 'full', label: 'The whole industry' }, { value: 'medium', label: 'A smaller town' }]} />
          <TextField label="Seed" value={seed} onChange={setSeed} placeholder="random" numeric />
        </div>
      </Section>

      <section className="spread rise" style={{ marginTop: 56 }}>
        <TextField label="Your name" value={name} onChange={setName} placeholder="any" />
        <Button variant="primary" disabled={!background || !ambition}
          onClick={() => onBegin({ background: background as BackgroundKey, ambition: ambition as Ambition, name, size, seed: seed ? Number(seed) : Math.floor(Math.random() * 1e9) })}>
          Take the bus to L.A. →
        </Button>
      </section>
      <section className="rise" style={{ marginTop: 24 }}>
        <Button variant="ghost" onClick={() => file.current?.click()}>Or load a saved career from a file</Button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void importSave(f).then(onLoad, (err: Error) => setError(err.message));
        }} />
        <ErrorNote error={error} />
      </section>
    </main>
  );
}
