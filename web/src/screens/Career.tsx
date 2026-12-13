// open-calendar §11.9 — "Your career": pulled, never pushed. The filmography (each film opens its
// reveal and cause lines), the timeline, the road not taken, the people, you by era, and your
// standing as four simple bars. All of it is the story layer reading the world's log.
import { useState } from 'react';
import type { Game } from '../engine';
import { Attribution, EmptyState, KeyValueList, Ledger, Tag, TagList } from '../components/Data';
import { Button, Tabs } from '../components/Inputs';
import { Card, CardGrid, Section } from '../components/Layout';
import { Story } from './Story';

type Tab = 'story' | 'films' | 'timeline' | 'road' | 'people' | 'trades' | 'money' | 'you';
const TABS: { id: Tab; label: string }[] = [
  { id: 'story', label: 'The story' }, { id: 'films', label: 'Credits' }, { id: 'timeline', label: 'Timeline' },
  { id: 'road', label: 'The road not taken' }, { id: 'people', label: 'People' }, { id: 'trades', label: 'The trades' },
  { id: 'money', label: 'Money' }, { id: 'you', label: 'You' },
];

export function Career({ game }: { game: Game }) {
  const [tab, setTab] = useState<Tab>('films');
  const [film, setFilm] = useState<number | null>(null);
  const [person, setPerson] = useState<number | null>(null);
  return (
    <Section title="Your career" index="Pull" hint="Look back any time. Nothing here asks anything of you.">
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      <div style={{ marginTop: 20 }}>
        {tab === 'films' && <Films game={game} open={film} setOpen={setFilm} />}
        {tab === 'timeline' && <Ledger items={game.timeline().map((m) => <span><span className="mono faint">{m.year} · {m.age} · </span>{m.text}</span>)} empty="Nothing has happened yet." />}
        {tab === 'road' && <Ledger items={game.roadNotTaken().map((r) => <span><span className="mono faint">{r.year} · </span>You passed on <em>{r.title}</em> ({r.part}). {r.tookIt} took it. {r.outcome}</span>)} empty="You haven’t turned anything down, or it hasn’t come out yet." />}
        {tab === 'people' && <People game={game} open={person} setOpen={setPerson} />}
        {tab === 'you' && <You game={game} />}
        {tab === 'story' && <Story game={game} />}
        {tab === 'trades' && <Trades game={game} />}
        {tab === 'money' && <Money game={game} />}
      </div>
    </Section>
  );
}

function Films({ game, open, setOpen }: { game: Game; open: number | null; setOpen: (f: number | null) => void }) {
  const films = [...game.filmography()].reverse();
  if (!films.length) return <EmptyState>No credits yet.</EmptyState>;
  const departments = [
    { name: 'Acting', rows: films.filter((f) => f.roles.acting.length > 0), as: (f: (typeof films)[number]) => f.roles.acting.join(', ') },
    { name: 'Directing', rows: films.filter((f) => f.roles.directing), as: () => 'director' },
    { name: 'Writing', rows: films.filter((f) => f.roles.writing), as: () => 'writer' },
  ].filter((d) => d.rows.length > 0);
  // A film can sit in more than one department; each row opens on its own.
  return (<>{departments.map((dept, n) => (
    <div key={dept.name} style={{ marginTop: n ? 32 : 0 }}>
    <p className="eyebrow">{dept.name} · {dept.rows.length}</p>
    <Ledger items={dept.rows.map((f) => { const key = n * 1_000_000 + f.film; return (
      <div>
        <div className="spread">
          <span><span className="mono faint">{f.year} · {f.age} · </span><strong>{f.title}</strong> — {dept.as(f)}, {f.kind}, {f.genre}. Directed by {f.director}.{f.writer ? ` Written by ${f.writer}.` : ''}</span>
          <Button variant="ghost" onClick={() => setOpen(open === key ? null : key)}>{open === key ? 'Close' : 'Open'}</Button>
        </div>
        <div className="row" style={{ marginTop: 8, gap: 6 }}>
          <TagList tags={[f.reviews, f.boxOffice, ...f.awards.map((a) => ({ label: a, accent: true }))]} />
          {f.whatItDid && <Tag accent>{f.whatItDid}</Tag>}
        </div>
        {open === key && (
          <div style={{ marginTop: 16 }}>
            <Reviews game={game} film={f.film} />
            {f.costars.length > 0 && <p className="dim">With {f.costars.join(' and ')}.</p>}
            <Attribution lines={f.reveal.map(([k, v]) => [k, v] as [string, string])} />
            <KeyValueList rows={f.finance.map(([k, v]) => [k, v] as [string, string])} />
          </div>
        )}
      </div>
    ); })} />
    </div>
  ))}</>);
}

function People({ game, open, setOpen }: { game: Game; open: number | null; setOpen: (p: number | null) => void }) {
  const people = game.people();
  if (!people.length) return <EmptyState>You don’t really know anyone yet.</EmptyState>;
  const sel = open !== null ? game.person(open) : null;
  return (
    <>
      <CardGrid min={240}>
        {people.map((p) => (
          <Card key={p.id} eyebrow={p.role} title={p.name} highlight={p.owesYou} muted={!p.alive}
            tags={<TagList tags={[p.relation, ...(p.owesYou ? [{ label: 'owes you', accent: true }] : []), ...(p.alive ? [] : ['died'])]} />}
            actions={<Button variant="ghost" onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? 'Close' : 'Your history'}</Button>}>
            You met {p.met}. {p.films.length ? `${p.films.length} film(s) together.` : 'No films together yet.'}{p.favours ? ` ${p.favours} favour(s) between you.` : ''}{p.fallings ? ` ${p.fallings} falling-out(s).` : ''}
          </Card>
        ))}
      </CardGrid>
      {sel && (
        <div style={{ marginTop: 24 }}>
          <p className="eyebrow">{sel.name}, {sel.age}{sel.alive ? '' : ' (died)'}</p>
          <Ledger items={sel.films.slice(-8).reverse().map((f) => `${f.year}: ${f.title} — ${f.part}. ${f.reviews}, ${f.boxOffice}.`)} empty="No films the log knows of." />
        </div>
      )}
    </>
  );
}

function You({ game }: { game: Game }) {
  const s = game.status();
  const bars: [string, number][] = [['Heat', s.meters.heat], ['Prestige', s.meters.prestige], ['Affection', s.meters.affection], ['Notoriety', s.meters.notoriety]];
  return (
    <>
      <KeyValueList rows={[
        ['How the town sees you', s.persona],
        ['What they think you take', s.saysYesTo],
        ['On camera', s.gift],
        ['What you want', `${s.ambition.name}: ${s.ambition.progress}`],
        ['How you feel about it', s.drive],
        ['Honours', `${s.honours.wins} wins, ${s.honours.nominations} nominations`],
      ]} />
      <div style={{ marginTop: 24 }}>
        {bars.map(([k, v]) => (
          <div key={k} className="spread" style={{ padding: '8px 0' }}>
            <span className="mono faint" style={{ width: 110 }}>{k}</span>
            <span style={{ flex: 1, height: 6, background: 'var(--line)', marginLeft: 12 }}><span style={{ display: 'block', height: 6, width: `${v}%`, background: 'var(--accent)' }} /></span>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 24 }}>
        <Ledger items={game.eras().map((e) => `${e.label}: ${e.standing}. ${e.money}`)} empty="Your story is just starting." />
      </div>
    </>
  );
}

function Reviews({ game, film }: { game: Game; film: number }) {
  const r = game.filmReviews(film);
  if (!r || !r.reviews.length) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <p className="dim" style={{ marginBottom: 8 }}>{r.consensus}</p>
      <Ledger items={r.reviews.slice(0, 4).map((q) => <span><em>“{q.quote}”</em> <span className="mono faint">· {q.criticName}, {q.publication}{q.fresh ? '' : ' · rotten'}</span></span>)} />
    </div>
  );
}

function Trades({ game }: { game: Game }) {
  const now = game.status().year;
  const [year, setYear] = useState(now - 1);
  const articles = game.tradeArticles(year, 12);
  return (
    <>
      <div className="row" style={{ gap: 8 }}>
        <Button variant="ghost" onClick={() => setYear((y) => y - 1)}>← {year - 1}</Button>
        <span className="eyebrow">{year}</span>
        <Button variant="ghost" disabled={year >= now} onClick={() => setYear((y) => y + 1)}>{year + 1} →</Button>
      </div>
      <div style={{ marginTop: 16 }}>
        <Ledger items={articles.map((a) => (
          <div>
            <p className="mono faint">{a.outletName}{a.isRumor ? ' · rumour' : ''}</p>
            <p><strong>{a.headline}</strong></p>
            <p className="dim" style={{ marginTop: 4 }}>{a.snippet}</p>
            <p className="mono faint" style={{ marginTop: 4 }}>{a.byline}</p>
          </div>
        ))} empty="The trades had nothing on you or your films that year." />
      </div>
    </>
  );
}

function Money({ game }: { game: Game }) {
  const l = game.ledger();
  const s = game.status();
  const k = (thousands: number) => {
    const neg = thousands < 0;
    const a = Math.abs(thousands);
    const t = a >= 1000 ? `$${Math.round(a / 100) / 10}M` : `$${a}K`;
    return neg ? `−${t}` : t;
  };
  const rows: [string, string][] = [
    ['In the bank now', k(l.bankNow)],
    ['Earned so far this year', k(l.earnedThisYear)],
    ['Your team’s cut', k(l.teamCut)],
    ['Tax', k(l.tax)],
    ['What you spend a year', `${k(l.spendPerYear)}, ${s.lifestyle}`],
    ['In the bank at year end, if nothing changes', k(l.bankAtYearEnd)],
    ...(l.debt > 0 ? [['You owe', k(l.debt)] as [string, string], ['Interest paid', k(l.interestPaid)] as [string, string]] : []),
    ...(l.lastYear ? [['Last year', `earned ${k(l.lastYear.earned)}, kept ${k(l.lastYear.kept)}, spent ${k(l.lastYear.spent)}`] as [string, string]] : []),
  ];
  return (
    <>
      <p className="dim" style={{ marginBottom: 16 }}>{s.money}. Pay is collected through the year and settled at year end.</p>
      <KeyValueList rows={rows} />
    </>
  );
}
