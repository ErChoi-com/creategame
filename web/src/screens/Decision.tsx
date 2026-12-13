// ux/02's push interrupt, for one inbox item (open-calendar §3.1): someone is asking you something.
// The options, their costs and the default all come from the engine's inbox(). When the item is about a film
// (a casting call, an offer), the casting room shows what the world knows about it: who is directing, for which
// studio, at what budget, and who else is in it.
import { useEffect, useState } from 'react';
import type { Game, InboxView } from '../engine';
import { KeyValueList } from '../components/Data';
import { Button, ChoiceGroup } from '../components/Inputs';
import { Screen } from '../components/Layout';

function CastingRoom({ game, film }: { game: Game; film: number }) {
  const row = game.find('film', { id: film }, { limit: 1 }).rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const cast = game.find('person', { filmId: film }, { limit: 12 }).rows
    .filter((r) => (r as Record<string, unknown>).role === 'actor').map((r) => String((r as Record<string, unknown>).name));
  const money = (m: unknown) => (typeof m === 'number' ? (m >= 1 ? `$${m}M` : `$${Math.round(m * 1000)}K`) : '');
  const rows: [string, string][] = [
    ['The film', `${String(row.title)}, ${String(row.kind)} ${String(row.genre)}${row.animated === true ? ' (animated)' : ''}`],
    ['Directing', String(row.director ?? 'not yet attached')],
    ...(row.writer ? [['Written by', String(row.writer)] as [string, string]] : []),
    ['Studio', String(row.studio ?? 'none')],
    ['Budget', money(row.budget)],
    ...(cast.length ? [['Already in it', cast.join(', ')] as [string, string]] : []),
  ];
  return (
    <div style={{ marginBottom: 28 }}>
      <p className="eyebrow" style={{ marginBottom: 10 }}>The casting room</p>
      <KeyValueList rows={rows} />
    </div>
  );
}

export function Decision({ game, item, onAnswer, onClose }: { game: Game; item: InboxView; onAnswer: (optionId: string) => void; onClose: () => void }) {
  const [choice, setChoice] = useState<string | null>(item.defaultOption);
  useEffect(() => setChoice(item.defaultOption), [item.id, item.defaultOption]);
  return (
    <Screen eyebrow={item.kind === 'offers' ? 'The phone' : item.kind === 'moment' ? 'On set' : item.kind === 'awards' ? 'Awards season' : 'A decision'}
      title={item.title} lede={item.body} onClose={onClose}
      footer={<div className="row"><Button variant="primary" disabled={!choice} onClick={() => choice && onAnswer(choice)}>Decide →</Button></div>}>
      {item.film !== undefined && <CastingRoom game={game} film={item.film} />}
      <ChoiceGroup label={item.title} value={choice} onChange={setChoice}
        items={item.options.map((o) => ({
          value: o.id, label: o.label, disabled: !!o.blocked,
          sub: `${o.detail}${o.blocked ? ` (${o.blocked})` : ''}`,
          aside: <span className="mono faint">{o.cost}{o.id === item.defaultOption ? ' · default' : ''}</span>,
        }))} />
    </Screen>
  );
}
