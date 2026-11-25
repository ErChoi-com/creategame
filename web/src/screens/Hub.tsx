// ux/02's hub, rebuilt on the open calendar (open-calendar §3, §4.4): who you are, the calendar,
// the stance, what's asking for you (the inbox, pushed), what happened (news and reveals), what
// you can do (actions by relevance), and "Your career" (pulled, never pushed, §11.9). Every option
// on screen comes from the engine: calendar(), inbox(), availableActions().
import { useState } from 'react';
import { downloadLog, Game, nextFrame, saveGame, type NewsView, type YearCard } from '../engine';
import { Attribution, ErrorNote, Ledger, Tag } from '../components/Data';
import { Button, Segmented, TextField } from '../components/Inputs';
import { Card, CardGrid, Section } from '../components/Layout';
import { Career } from './Career';
import { Decision } from './Decision';
import { Reckoning } from './Reckoning';

export function Hub({ game, changed, onQuit }: { game: Game; changed: () => void; onQuit: () => void }) {
  const [news, setNews] = useState<NewsView[]>([]);
  const [reckoning, setReckoning] = useState<YearCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [spend, setSpend] = useState('');

  const s = game.status();
  const cal = game.calendar();
  const inbox = game.inbox();
  const actions = game.availableActions();
  const stances = Game.options().stances;

  const add = (more: NewsView[]) => { if (more.length) setNews((n) => [...more.reverse(), ...n].slice(0, 30)); };
  const run = async (f: () => void) => {
    setError(null);
    setBusy(true);
    await nextFrame();
    try { f(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
    changed();
  };

  const advance = () => run(() => {
    const out = game.advance();
    add([...out.news]);
    if (out.recap) { setReckoning(out.recap); void saveGame(game); }
  });

  const groups = [...new Set(actions.map((a) => a.group))];
  const asking = inbox[0];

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
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (spend) void run(() => { add(game.setSpending(Number(spend))); setSpend(''); }); }}>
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
            <div className="row" style={{ marginTop: 24 }}><Button variant="primary" onClick={() => setOpen(asking.id)}>Answer →</Button></div>
          </>
        ) : (
          <>
            <p className="eyebrow">Nothing is asking for you</p>
            <p className="headline" style={{ marginTop: 12 }}>{s.drive}</p>
            <div className="row" style={{ marginTop: 24 }}>
              <Button variant="primary" disabled={busy} onClick={advance}>{busy ? 'Time passes…' : 'Let time pass →'}</Button>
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

      {actions.length > 0 && (
        <Section title="What you could do" index="Actions" hint="Nothing here is required. Each costs what it says.">
          {groups.map((grp) => (
            <div key={grp} style={{ marginBottom: 24 }}>
              <p className="eyebrow" style={{ marginBottom: 10 }}>{grp}</p>
              <CardGrid min={240}>
                {actions.filter((a) => a.group === grp).map((a) => (
                  <Card key={a.id} title={a.label} tags={<Tag>{a.cost}</Tag>} muted={!!a.blocked}
                    actions={<Button disabled={!!a.blocked || busy || !!asking} onClick={() => run(() => add(game.perform(a.id)))}>{a.blocked ?? 'Do it'}</Button>}>
                    {a.detail}
                  </Card>
                ))}
              </CardGrid>
            </div>
          ))}
        </Section>
      )}

      <Career game={game} />

      <footer className="spread" style={{ marginTop: 64, paddingTop: 20, borderTop: '1px solid var(--line)' }}>
        <Button variant="ghost" onClick={() => downloadLog(game)}>Export the world’s log (.json)</Button>
        <Button variant="ghost" onClick={onQuit}>New career</Button>
      </footer>

      {open && inbox.find((i) => i.id === open) && (
        <Decision item={inbox.find((i) => i.id === open)!} onAnswer={(opt) => {
          const id = open;
          setOpen(null);
          void run(() => {
            add(game.answer(id, opt));
            const next = game.inbox()[0];
            if (next) setOpen(next.id);
          });
        }} onClose={() => setOpen(null)} />
      )}
      {reckoning && <Reckoning card={reckoning} trades={game.trades(reckoning.year)} onDone={() => setReckoning(null)} />}
    </main>
  );
}
