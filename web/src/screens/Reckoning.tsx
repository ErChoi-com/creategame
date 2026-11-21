// ux/03 §7 and open-calendar §3.5: the Reckoning, a short card at the year's end (a story-layer
// reading of the log), with the year's trades.
import type { YearCard } from '../engine';
import { KeyValueList, Ledger } from '../components/Data';
import { Button } from '../components/Inputs';
import { Screen, Section } from '../components/Layout';

export function Reckoning({ card, trades, onDone }: { card: YearCard; trades: string[]; onDone: () => void }) {
  return (
    <Screen eyebrow={`The Reckoning · ${card.year}`} title={card.films.length ? card.films.join(', ') : 'A quiet year'} lede={card.drive}
      footer={<Button variant="primary" onClick={onDone}>Next year →</Button>}>
      <KeyValueList rows={[
        ['Age', String(card.age)],
        ['Standing', `${card.standing}, ${card.movement}`],
        ['Money', card.money],
        ['Ambition', card.ambition],
        ['Also', card.extra],
        ['Decisions this year', String(card.prompts)],
      ]} />
      {trades.length > 0 && <Section title="The trades" index="This year"><Ledger items={trades} /></Section>}
    </Screen>
  );
}
