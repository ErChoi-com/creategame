// "Your films" (design §14.2–14.3, §7.4): the films you are directing, from development to post. A film in
// development shows its odds of a green light and lets you polish the script or attach a star; a film casting
// shows its parts, and any part still open can be offered to anyone alive; any film can take a new writer and a
// way of shooting. Every number and every refusal comes from the engine.
import { useState } from 'react';
import { Game, type NewsView, type PersonMatch, type ProjectView, type ShootStyleKey } from '../engine';
import { ErrorNote, TagList } from '../components/Data';
import { Button } from '../components/Inputs';
import { Card, CardGrid, Section } from '../components/Layout';

const BILLING: Record<string, number> = { lead: 0, supporting: 1, bit: 2 };

const skillWord = (s: number): string => s >= 80 ? 'one of the best' : s >= 65 ? 'very good' : s >= 50 ? 'solid' : s >= 35 ? 'uneven' : 'green';
const salaryWords = (m: number): string => m >= 1 ? `$${Math.round(m * 10) / 10}M` : `$${Math.round(m * 1000)}K`;

/** Search anyone in the world by name (or the best paid of a role, with no name), and pick one. */
export function PersonPicker({ game, role, label, onPick }: {
  game: Game; role: 'actor' | 'writer' | 'director'; label: string; onPick: (p: PersonMatch) => void;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const rows = open ? game.findPeople(q, 8, { role, alive: true }) : [];
  return (
    <div style={{ width: '100%' }}>
      {!open ? <Button variant="ghost" onClick={() => setOpen(true)}>{label}</Button> : (
        <div className="card" style={{ padding: 12 }}>
          <div className="spread">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Any ${role}, by name (blank: the best paid)`}
              aria-label={`Search for an ${role}`}
              style={{ background: 'transparent', border: 0, borderBottom: '1px solid var(--line-strong)', color: 'var(--ink)', font: 'inherit', flex: 1, padding: '6px 2px' }} />
            <Button variant="ghost" onClick={() => { setOpen(false); setQ(''); }}>Close</Button>
          </div>
          <div style={{ marginTop: 8 }}>
            {rows.length === 0 && <p className="faint mono" style={{ padding: '6px 0' }}>{q ? 'Nobody by that name.' : 'Type a name.'}</p>}
            {rows.map((p) => (
              <button key={p.id} className="choice" style={{ width: '100%', marginTop: 6 }} onClick={() => { onPick(p); setOpen(false); setQ(''); }}>
                <span className="spread"><span className="label">{p.name}, {p.age}</span><span className="mono faint">asks {salaryWords(p.salary)}</span></span>
                <span className="sub">{skillWord(p.skill)}; {p.credits} credit{p.credits === 1 ? '' : 's'}{p.noms ? `, ${p.noms} nomination${p.noms === 1 ? '' : 's'}` : ''}{p.wins ? `, ${p.wins} win${p.wins === 1 ? '' : 's'}` : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Projects({ game, busy, run }: { game: Game; busy: boolean; run: (f: () => NewsView[] | void) => void }) {
  const projects = game.projects();
  const slate = game.developmentSlate();
  if (!projects.length) return null;
  const styles = Game.options().shootStyles;
  return (
    <Section title="Your films" index="Directing" hint="The films you are making. Name a part, change the writer, decide how you shoot.">
      <CardGrid min={320}>
        {projects.map((p) => <ProjectCard key={p.film} game={game} p={p} slate={slate.find((s) => s.film === p.film)} styles={styles} busy={busy} run={run} />)}
      </CardGrid>
    </Section>
  );
}

function ProjectCard({ game, p, slate, styles, busy, run }: {
  game: Game; p: ProjectView; slate?: ReturnType<Game['developmentSlate']>[number];
  styles: readonly { key: ShootStyleKey; label: string; detail: string }[]; busy: boolean; run: (f: () => NewsView[] | void) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [style, setStyle] = useState<string>('');
  const act = (f: () => NewsView[] | void) => { setError(null); try { run(f); } catch (e) { setError((e as Error).message); } };
  const casting = p.stage === 'casting';
  return (
    <Card eyebrow={`${p.stage} · ${p.kind}`} title={p.title}
      tags={<TagList tags={[p.budget, p.writer ? `written by ${p.writer}` : 'no writer yet', ...p.studioPicks.map((j) => `studio picks the ${j}`)]} />}
      actions={<div style={{ display: 'grid', gap: 10, width: '100%' }}>
        {slate && (
          <div className="row" style={{ gap: 8 }}>
            <Button disabled={busy} onClick={() => act(() => game.polishScript(p.film))}>Polish the script</Button>
            <PersonPicker game={game} role="actor" label="Attach a star" onPick={(x) => act(() => game.attachStar(p.film, x.id))} />
          </div>
        )}
        <PersonPicker game={game} role="writer" label={p.writer ? 'Bring in a new writer' : 'Hire a writer'} onPick={(x) => act(() => game.hireWriter(p.film, x.id))} />
        {p.stage !== 'post' && p.stage !== 'shooting' && (
          <div className="row" style={{ gap: 8 }}>
            <select value={style} onChange={(e) => setStyle(e.target.value)} aria-label="How you shoot" className="mono"
              style={{ background: 'transparent', color: 'var(--ink)', border: '1px solid var(--line-strong)', padding: '6px 8px', font: 'inherit', flex: 1 }}>
              <option value="">How you shoot it…</option>
              {styles.map((s) => <option key={s.key} value={s.key} title={s.detail}>{s.label}</option>)}
            </select>
            <Button disabled={busy || !style} onClick={() => act(() => game.setShootStyle(p.film, style as ShootStyleKey))}>Set</Button>
          </div>
        )}
        {style && <p className="faint" style={{ fontSize: 13 }}>{styles.find((s) => s.key === style)?.detail}</p>}
        <ErrorNote error={error} />
      </div>}>
      {slate && (
        <p>In development, {slate.momentum}. As it stands, the odds of a green light are {Math.round(slate.greenlightChance)} in 100; a stronger package (a better script, a star) raises them.</p>
      )}
      {p.slots.length > 0 && (
        <div style={{ marginTop: 10 }}>
          {p.slots.map((s, k) => (
            <div key={k} className="spread" style={{ padding: '6px 0', borderTop: k ? '1px solid var(--line)' : undefined, gap: 8, flexWrap: 'wrap' }}>
              <span><span className="mono faint">{s.part} · </span>{s.person ?? <em>open</em>}</span>
              {casting && !s.person && (
                <span style={{ flex: '1 1 200px' }}>
                  <PersonPicker game={game} role="actor" label="Name someone" onPick={(x) => act(() => game.castNamed(p.film, BILLING[s.part] ?? 2, x.id))} />
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {casting && p.slots.length === 0 && (
        <div style={{ marginTop: 10 }}>
          <p>Casting is open: {p.parts[0]} lead{p.parts[0] === 1 ? '' : 's'}, {p.parts[1]} supporting, {p.parts[2]} small part{p.parts[2] === 1 ? '' : 's'}. Anyone you do not name, casting fills.</p>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            {(['lead', 'supporting', 'bit'] as const).map((part) => (
              <PersonPicker key={part} game={game} role="actor" label={`Name a ${part === 'bit' ? 'small part' : part}`} onPick={(x) => act(() => game.castNamed(p.film, BILLING[part]!, x.id))} />
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
