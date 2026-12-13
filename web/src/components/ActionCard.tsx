// One action from availableActions(), with what it needs before it can run: a budget in $M for the actions that
// make a film of your own size (and for borrowing and repaying), a source for optioning one. As you type, the card
// asks the engine what the action would be at that amount (game.preview) and shows its odds and cost in the
// engine's own words. Actions that change a life for good ask twice.
import { useMemo, useState } from 'react';
import type { ChoiceView, Game } from '../engine';
import { Tag } from './Data';
import { Button } from './Inputs';
import { Card } from './Layout';

const SOURCES = [
  { key: 'novel', label: 'A novel' }, { key: 'comic', label: 'A comic' }, { key: 'true_story', label: 'A true story' },
  { key: 'video_game', label: 'A video game' }, { key: 'stage', label: 'A stage play' },
] as const;

/** Actions you cannot take back: ask twice. */
const FOR_GOOD = /^(bankruptcy|refocus:|company:start|company:buy|drop_agent)/;

/** A budget typed as a person would ("2.5", "$40M", "500k") into $M, or null. */
export function parseMillions(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/[$,\s]/g, '');
  if (!t) return null;
  const m = /^(\d+(?:\.\d+)?)(k|m|b)?$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  const scale = m[2] === 'k' ? 0.001 : m[2] === 'b' ? 1000 : 1;
  return Math.round(n * scale * 1000) / 1000;
}

export function ActionCard({ game, action, disabled, onDo }: {
  game: Game;
  action: ChoiceView;
  disabled: boolean;
  onDo: (budget?: number, source?: string) => void;
}) {
  const [amount, setAmount] = useState('');
  const [source, setSource] = useState<string>('');
  const [sure, setSure] = useState(false);
  const budget = action.budget ? parseMillions(amount) : null;

  // What the action would be with what has been typed so far.
  const view = useMemo<ChoiceView>(() => {
    if ((action.budget && budget === null) || (action.source && !source)) return action;
    try { return game.preview(action.id, budget ?? undefined, source || undefined); } catch (e) {
      return { ...action, blocked: (e as Error).message };
    }
  }, [game, action, budget, source]);

  const needs = (action.budget && budget === null) ? 'Name an amount' : (action.source && !source) ? 'Choose a source' : null;
  const blocked = needs ? null : view.blocked;
  const forGood = FOR_GOOD.test(action.id);
  const go = () => {
    if (forGood && !sure) { setSure(true); return; }
    setSure(false);
    onDo(budget ?? undefined, source || undefined);
    setAmount('');
  };

  return (
    <Card title={view.label} tags={<Tag>{view.cost}</Tag>} muted={!!blocked && !action.budget && !action.source}
      actions={<>
        {action.budget && (
          <label className="row mono faint" style={{ gap: 8 }}>
            {action.id.startsWith('borrow') || action.id.startsWith('repay') ? 'Amount' : 'Budget'}
            <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$M, e.g. 2.5"
              inputMode="decimal" aria-label={`${action.label}: amount in millions`}
              onKeyDown={(e) => { if (e.key === 'Enter' && !disabled && !needs && !blocked) go(); }}
              style={{ background: 'transparent', border: 0, borderBottom: '1px solid var(--line-strong)', color: 'var(--ink)', font: 'inherit', width: 120, padding: '6px 2px' }} />
          </label>
        )}
        {action.source && (
          <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source to option" className="mono"
            style={{ background: 'transparent', color: 'var(--ink)', border: '1px solid var(--line-strong)', padding: '6px 8px', font: 'inherit' }}>
            <option value="">Source…</option>
            {SOURCES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        )}
        <Button variant={sure ? 'primary' : 'outline'} disabled={disabled || !!needs || !!blocked} onClick={go}>
          {blocked ?? needs ?? (sure ? 'Yes, for good' : 'Do it')}
        </Button>
        {sure && <Button variant="ghost" onClick={() => setSure(false)}>Not yet</Button>}
      </>}>
      {view.detail}
      {budget !== null && !blocked && <p className="mono faint" style={{ marginTop: 8 }}>At ${budget >= 1 ? `${budget}M` : `${Math.round(budget * 1000)}K`}.</p>}
    </Card>
  );
}
