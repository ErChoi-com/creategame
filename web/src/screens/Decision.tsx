// ux/02's push interrupt, for one inbox item (open-calendar §3.1): someone is asking you something.
// The options, their costs and the default all come from the engine's inbox().
import { useState } from 'react';
import type { InboxView } from '../engine';
import { Button, ChoiceGroup } from '../components/Inputs';
import { Screen } from '../components/Layout';

export function Decision({ item, onAnswer, onClose }: { item: InboxView; onAnswer: (optionId: string) => void; onClose: () => void }) {
  const [choice, setChoice] = useState<string | null>(item.defaultOption);
  return (
    <Screen eyebrow={item.kind === 'offers' ? 'The phone' : item.kind === 'moment' ? 'On set' : item.kind === 'awards' ? 'Awards season' : 'A decision'}
      title={item.title} lede={item.body} onClose={onClose}
      footer={<div className="row"><Button variant="primary" disabled={!choice} onClick={() => choice && onAnswer(choice)}>Decide →</Button></div>}>
      <ChoiceGroup label={item.title} value={choice} onChange={setChoice}
        items={item.options.map((o) => ({
          value: o.id, label: o.label, disabled: !!o.blocked,
          sub: `${o.detail}${o.blocked ? ` (${o.blocked})` : ''}`,
          aside: <span className="mono faint">{o.cost}{o.id === item.defaultOption ? ' · default' : ''}</span>,
        }))} />
    </Screen>
  );
}
