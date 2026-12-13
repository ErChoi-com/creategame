import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Game, BRIEF_FORMAT, type StoryBrief } from '../../engine/src/game/index.ts';
import { editorMessage, editorSystemPrompt, endingOf, lint, STOCK_PHRASES, systemPrompt, userMessage } from '../src/prompt.ts';
import { VOICES, VOICE_KEYS, voiceOf } from '../src/voices.ts';

function brief(): StoryBrief {
  const g = Game.create({ seed: 3, background: 'drama_school', ambition: 'work', name: 'Robin Ash', size: 'small' });
  for (let q = 0; q < 8; q++) {
    for (let k = 0; g.inbox().length && k < 40; k++) { const it = g.inbox()[0]!; g.answer(it.id, it.options[0]!.id); }
    g.advance(1);
  }
  return g.storyBrief();
}

describe('narrator prompts', () => {
  const b = brief();

  it('works from a real brief', () => {
    expect(b.format).toBe(BRIEF_FORMAT);
    expect(b.protagonist.name).toBe('Robin Ash');
    expect(b.chapter).toBeGreaterThanOrEqual(1);
  });

  it('gives every voice the shared fidelity rules and its own craft', () => {
    for (const k of VOICE_KEYS) {
      const s = systemPrompt(VOICES[k]);
      expect(s).toContain('# What you may and may not change');
      expect(s).toContain('they/them');
      expect(s).toContain(VOICES[k].name);
      for (const line of VOICES[k].craft) expect(s).toContain(line);
      // The system prompt is cached, so it must not change with the year.
      expect(s).not.toContain(String(b.year));
    }
  });

  it('puts the brief and the continuity in the user message', () => {
    const m = userMessage({ brief: b, voice: voiceOf('lean'), previousEnding: 'They left the lot at dusk.', words: 1200 });
    expect(m).toContain('<brief>');
    expect(JSON.parse(m.slice(m.indexOf('<brief>') + 7, m.indexOf('</brief>')))).toEqual(JSON.parse(JSON.stringify(b)));
    expect(m).toContain('<previous_chapter_ending>');
    expect(m).toContain(`chapter ${b.chapter}`);
    expect(m).toContain('1200 words');
  });

  it('asks the editor to hold the draft to the brief', () => {
    expect(editorSystemPrompt(voiceOf('cool'))).toContain('Fidelity');
    expect(editorMessage(b, 'draft text')).toContain('<draft>\ndraft text\n</draft>');
  });

  it('lints headings, pronouns and stock phrases', () => {
    const good = `## Chapter ${b.chapter}: The Folded Review\n\nRobin read it in the car and said nothing.`;
    expect(lint(good, b)).toEqual([]);
    const bad = `# ${b.year}\n\nShe felt a wave of relief. ${STOCK_PHRASES[0]}.`;
    const problems = lint(bad, b);
    expect(problems.some(p => p.startsWith('heading'))).toBe(true);
    expect(problems.some(p => p.includes('pronoun'))).toBe(true);
    expect(problems.some(p => p.includes('a wave of'))).toBe(true);
  });

  it('keeps the end of a chapter for the next one', () => {
    expect(endingOf('one two three four five', 2)).toBe('four five');
  });

  it('rejects an unknown voice', () => {
    expect(() => voiceOf('purple')).toThrow(/Voices:/);
  });

  it('never puts a key in the repository', () => {
    for (const f of ['../src/narrate.ts', '../src/cli.ts', '../src/server.ts']) {
      let src = '';
      try { src = readFileSync(new URL(f, import.meta.url), 'utf8'); } catch { continue; }
      expect(src).not.toMatch(/sk-ant-/);
    }
  });
});
