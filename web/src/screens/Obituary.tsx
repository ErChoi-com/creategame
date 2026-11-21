// part-11 §11.8 and open-calendar §12.3: the obituary, a story-layer view over the whole log,
// scored against the ambition you chose.
import { downloadLog, type Game } from '../engine';
import { KeyValueList, Ledger } from '../components/Data';
import { Button } from '../components/Inputs';
import { Section } from '../components/Layout';

export function Obituary({ game, onAgain }: { game: Game; onAgain: () => void }) {
  const ob = game.obituary();
  return (
    <main className="shell" style={{ paddingTop: 'clamp(48px, 10vh, 120px)', paddingBottom: 96 }}>
      <header className="rise">
        <p className="eyebrow">{ob.born}–{ob.born + ob.age}</p>
        <h1 className="display" style={{ marginTop: 18 }}>{ob.name}</h1>
        <p className="lede" style={{ marginTop: 28 }}>{ob.ambition.verdict}</p>
      </header>
      <Section title={ob.ambition.name} index="What they wanted">
        <KeyValueList rows={[
          ['Measured by', ob.ambition.measure],
          ['Reached', ob.ambition.reached.join(' ') || 'none of it'],
          ['Changed what they wanted', ob.ambition.refocusedAt ? String(ob.ambition.refocusedAt) : null],
          ['Also', ob.others.join('; ') || null],
          ['Honours', `${ob.honours.wins} wins, ${ob.honours.nominations} nominations`],
          ['Years with real work', String(ob.workingYears)],
          ['Money', `${ob.money} At the peak, $${ob.peakMoney}M.`],
          ['The best work nobody saw', ob.bestHiddenPerformance ? `${ob.bestHiddenPerformance.title} (${ob.bestHiddenPerformance.year})` : null],
        ]} />
      </Section>
      <Section title="By decade" index="A life"><Ledger items={ob.eras.map((e) => `${e.label}: ${e.standing}. ${e.money}`)} /></Section>
      <Section title="The films" index={`${ob.credits.length} credits`}>
        <Ledger items={ob.credits.map((c) => `${c.year}: ${c.title} — ${c.part}. ${c.reviews}, ${c.boxOffice}.${c.awards.length ? ` ${c.awards.join(', ')}.` : ''}${c.whatItDid ? ` ${c.whatItDid}` : ''}`)} empty="No credits." />
      </Section>
      <Section title="The roles they turned down" index="And what became of them">
        <Ledger items={ob.passed.map((p) => `${p.year}: ${p.title} (${p.part}). ${p.tookIt} took it. ${p.outcome}`)} empty="They never said no." />
      </Section>
      <Section title="The people" index="Who was there">
        <Ledger items={ob.collaborators.map((c) => `${c.name}: ${c.films} film(s) together, ${c.relation}.`)} empty="They worked alone." />
      </Section>
      <footer className="spread" style={{ marginTop: 64 }}>
        <Button variant="ghost" onClick={() => downloadLog(game)}>Export the world’s log (.json)</Button>
        <Button variant="primary" onClick={onAgain}>Another life →</Button>
      </footer>
    </main>
  );
}
