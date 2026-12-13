// ux/02's hub, rebuilt on the open calendar (open-calendar §3, §4.4): who you are, the calendar,
// the stance, what's asking for you (the inbox, pushed), what happened (news and reveals), what
// you can do (actions by relevance), and "Your career" (pulled, never pushed, §11.9). Every option
// on screen comes from the engine: calendar(), inbox(), availableActions().
import { useEffect, useRef, useState } from 'react';
import { downloadLog, exportSave, Game, importSave, nextFrame, saveGame, type NewsView, type YearCard } from '../engine';
import { ActionCard } from '../components/ActionCard';
import { Attribution, ErrorNote, Ledger } from '../components/Data';
import { Button, Segmented, TextField } from '../components/Inputs';
import { CardGrid, Section } from '../components/Layout';
import { Career } from './Career';
import { Projects } from './Projects';
import { Decision } from './Decision';
import { Reckoning } from './Reckoning';

export function Hub({ game, changed, onQuit, onLoad }: { game: Game; changed: () => void; onQuit: () => void; onLoad: (g: Game) => void }) {
  const [news, setNews] = useState<NewsView[]>([]);
  const [reckoning, setReckoning] = useState<YearCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [spend, setSpend] = useState('');
  const [showBlocked, setShowBlocked] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const s = game.status();
  const cal = game.calendar();
  const inbox = game.inbox();
  const actions = game.availableActions();
  const stances = Game.options().stances;

  const add = (more: NewsView[]) => { if (more.length) setNews((n) => [...more.reverse(), ...n].slice(0, 30)); };
  // Every move goes through here: it runs, its news lands in "What happened", and the career is saved.
  const run = async (f: () => NewsView[] | void, onError: (m: string) => void = setError) => {
    setError(null);
    setBusy(true);
    await nextFrame();
    try {
      const out = f();
      if (Array.isArray(out)) add(out);
    } catch (e) { onError((e as Error).message); }
    setBusy(false);
    changed();
    void saveGame(game);
  };

  const advance = () => run(() => {
    const out = game.advance();
    add([...out.news]);
    if (out.recap) { setReckoning(out.recap); void saveGame(game); }
  });

  const asking = inbox[0];
  // Actions that need an amount or a source stay open: what blocks them may be the amount. The rest that are
  // blocked (a studio you cannot afford, a job while you are booked) fold away so the open ones are easy to find.
  const isOpen = (a: (typeof actions)[number]) => !a.blocked || !!a.budget || !!a.source;
  const open_ = actions.filter(isOpen);
  const closed = actions.filter((a) => !isOpen(a));
  const groups = [...new Set(open_.map((a) => a.group))];

  // Keys: Space lets time pass when nothing is asking; Enter opens what is asking.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (open || reckoning || busy || (t && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return;
      if (e.key === ' ' && !asking) { e.preventDefault(); void advance(); }
      else if (e.key === 'Enter' && asking) { e.preventDefault(); setOpen(asking.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <main className="shell" style={{ paddingTop: 40, paddingBottom: 96 }}>
      <header className="spread rise" style={{ alignItems: 'flex-end', borderBottom: '1px solid var(--line)', paddingBottom: 28 }}>
        <div>
          <p className="eyebrow">{s.name}, {s.background}. {s.season} {s.year}.</p>
          <h1 className="display" style={{ fontSize: 'clamp(56px, 11vw, 148px)', marginTop: 10 }}>{s.age}</h1>
        </div>
        <div style={{ textAlign: 'right', maxWidth: 440 }}>
          <p className="headline" style={{ fontSize: 'clamp(24px, 3.4vw, 40px)' }}><em style={{ fontWeight: 400 }}>{s.standing}</em>, {s.movement}</p>
          <p className="dim" style={{ marginTop: 8 }}>{s.money}</p>
          <p className="mono faint" style={{ marginTop: 6 }}>{s.agent ? `Repped by ${s.agent}` : 'No agent'}</p>
        </div>
      </header>

      <section className="rise" style={{ padding: '22px 0', borderBottom: '1px solid var(--line)' }}>
        <div className="spread"><span className="eyebrow">The calendar</span><span className="mono faint">{s.ambition.name}: {s.ambition.progress}</span></div>
        <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(130px, 100%), 1fr))', marginTop: 14 }}>
          {cal.quarters.map((q) => (
            <div key={q.label} className="card" style={{ padding: 12, opacity: q.state === 'free' && !q.what ? 0.6 : 1, boxShadow: q.state === 'now' ? 'inset 2px 0 0 var(--accent)' : undefined }}>
              <div className="eyebrow">{q.label}</div>
              <div className="dim" style={{ marginTop: 6 }}>{q.what ?? (q.state === 'now' ? 'Now' : 'Free')}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="spread rise" style={{ padding: '22px 0', borderBottom: '1px solid var(--line)' }}>
        <div>
          <span className="eyebrow">What you do with free time</span>
          <p className="dim" style={{ marginTop: 6 }}>{game.stance().detail}</p>
        </div>
        <Segmented label="Stance" value={s.stance} onChange={(k) => run(() => game.setStance(k as typeof s.stance))}
          items={stances.map((x) => ({ value: x.key, label: x.label }))} />
      </section>

      <section className="spread rise" style={{ padding: '22px 0', borderBottom: '1px solid var(--line)' }}>
        <div>
          <span className="eyebrow">What you live on</span>
          <p className="dim" style={{ marginTop: 6 }}>${s.spendingThousands}K a year, {s.lifestyle}. Any amount from $60K up. Spending more helps a little, less each time. Cutting back costs Affection.</p>
        </div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (spend) void run(() => { setSpend(''); return game.setSpending(Number(spend)); }); }}>
          <TextField label="$K a year" value={spend} onChange={setSpend} placeholder={String(s.spendingThousands)} numeric />
          <Button type="submit" disabled={busy || !spend}>Set</Button>
        </form>
      </section>

      <section className="card rise" style={{ marginTop: 32, padding: 'clamp(24px, 4vw, 44px)' }}>
        {asking ? (
          <>
            <p className="eyebrow">Someone is asking</p>
            <p className="headline" style={{ marginTop: 12 }}>{asking.title}</p>
            <p className="dim" style={{ marginTop: 8 }}>{inbox.length > 1 ? `${inbox.length} things are waiting for an answer.` : asking.body}</p>
            <div className="row" style={{ marginTop: 24 }}><Button variant="primary" onClick={() => setOpen(asking.id)}>Answer →</Button><span className="mono faint">or press Enter</span></div>
          </>
        ) : (
          <>
            <p className="eyebrow">Nothing is asking for you</p>
            <p className="headline" style={{ marginTop: 12 }}>{s.drive}</p>
            <div className="row" style={{ marginTop: 24 }}>
              <Button variant="primary" disabled={busy} onClick={advance}>{busy ? 'Time passes…' : 'Let time pass →'}</Button>
              <span className="mono faint">or press Space</span>
            </div>
          </>
        )}
        <ErrorNote error={error} />
      </section>

      {news.length > 0 && (
        <Section title="What happened" index="News">
          <Ledger items={news.slice(0, 10).map((n, i) => (
            <div key={i}>
              <span className="mono faint">{n.when} · </span>{n.text}
              {n.lines.length > 0 && <div style={{ marginTop: 12 }}><Attribution lines={n.lines.map(([k, v]) => [k, v] as [string, string])} /></div>}
            </div>
          ))} />
        </Section>
      )}

      <Projects game={game} busy={busy} run={(f) => void run(f)} />

      {actions.length > 0 && (
        <Section title="What you could do" index="Actions" hint="Nothing here is required. Each costs what it says.">
          {groups.map((grp) => (
            <div key={grp} style={{ marginBottom: 24 }}>
              <p className="eyebrow" style={{ marginBottom: 10 }}>{grp}</p>
              <CardGrid min={260}>
                {open_.filter((a) => a.group === grp).map((a) => (
                  <ActionCard key={a.id} game={game} action={a} disabled={busy || !!asking}
                    onDo={(budget, source) => void run(() => game.perform(a.id, budget, source))} />
                ))}
              </CardGrid>
            </div>
          ))}
          {closed.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <Button variant="ghost" onClick={() => setShowBlocked((v) => !v)}>{showBlocked ? 'Hide' : 'Show'} what isn’t open to you yet ({closed.length})</Button>
              {showBlocked && (
                <Ledger items={closed.map((a) => <span><strong>{a.label}</strong> <span className="mono faint">· {a.cost} · </span><span className="dim">{a.blocked}</span></span>)} />
              )}
            </div>
          )}
        </Section>
      )}

      <Career game={game} />

      <footer className="spread" style={{ marginTop: 64, paddingTop: 20, borderTop: '1px solid var(--line)' }}>
        <div className="row" style={{ gap: 8 }}>
          <Button variant="ghost" onClick={() => exportSave(game)}>Save to a file</Button>
          <Button variant="ghost" onClick={() => file.current?.click()}>Load a file</Button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void importSave(f).then(onLoad, (err: Error) => setError(err.message));
          }} />
          <Button variant="ghost" onClick={() => downloadLog(game)}>Export the world’s log</Button>
        </div>
        <Button variant="ghost" onClick={onQuit}>New career</Button>
      </footer>

      {open && inbox.find((i) => i.id === open) && (
        <Decision game={game} item={inbox.find((i) => i.id === open)!} onAnswer={(opt) => {
          const id = open;
          setOpen(null);
          void run(() => {
            const out = game.answer(id, opt);
            const next = game.inbox()[0];
            if (next) setOpen(next.id);
            return out;
          });
        }} onClose={() => setOpen(null)} />
      )}
      {reckoning && <Reckoning card={reckoning} trades={game.trades(reckoning.year)} onDone={() => setReckoning(null)} />}
    </main>
  );
}
