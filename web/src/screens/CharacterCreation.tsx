// ux/01's opening: a background and an ambition, both read from the engine (Game.options()).
import { useState } from 'react';
import { Game, type Ambition, type BackgroundKey } from '../engine';
import { Button, ChoiceGroup, TextField } from '../components/Inputs';
import { Section } from '../components/Layout';

export interface Begin { background: BackgroundKey; ambition: Ambition; name: string; seed: number }

export function CharacterCreation({ onBegin }: { onBegin: (b: Begin) => void }) {
  const options = Game.options();
  const [background, setBackground] = useState<string | null>(null);
  const [ambition, setAmbition] = useState<string | null>(null);
  const [name, setName] = useState('');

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

      <section className="spread rise" style={{ marginTop: 56 }}>
        <TextField label="Your name" value={name} onChange={setName} placeholder="any" />
        <Button variant="primary" disabled={!background || !ambition}
          onClick={() => onBegin({ background: background as BackgroundKey, ambition: ambition as Ambition, name, seed: Math.floor(Math.random() * 1e9) })}>
          Take the bus to L.A. →
        </Button>
      </section>
    </main>
  );
}
