/**
 * Calls Claude to write a chapter from a story brief: a draft in the chosen voice, then an editor's pass that holds
 * it to the brief. The API key is read by the SDK from the environment (ANTHROPIC_API_KEY, or a profile from
 * `ant auth login`); nothing here stores or logs it.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { StoryBrief } from '../../engine/src/game/index.ts';
import { editorMessage, editorSystemPrompt, systemPrompt, userMessage } from './prompt.ts';
import type { Voice } from './voices.ts';

export const MODEL = 'claude-opus-5-5';
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface NarrateOptions {
  readonly brief: StoryBrief;
  readonly voice: Voice;
  readonly previousEnding?: string | null;
  readonly words?: number;
  /** Run the editor's pass after the draft (default true). */
  readonly edit?: boolean;
  /** How hard the model thinks (default high: fiction repays it). */
  readonly effort?: Effort;
  /** Called with each piece of text as it streams, and which pass it belongs to. */
  readonly onText?: (delta: string, pass: 'draft' | 'edit') => void;
  readonly client?: Anthropic;
  readonly signal?: AbortSignal;
}

export interface Chapter {
  readonly text: string;
  readonly draft: string;
  readonly usage: { readonly input: number; readonly output: number; readonly cacheRead: number };
}

export class NarrationError extends Error {}

async function pass(client: Anthropic, system: string, user: string, effort: Effort, maxTokens: number,
  onText: ((d: string) => void) | undefined, signal: AbortSignal | undefined) {
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: maxTokens,
    // Server-side fallback: if a safety classifier declines, the request is retried on a suitable model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort },
    // The system prompt is the same for every chapter in a voice, so it is cached.
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
  }, { signal });
  if (onText) stream.on('text', delta => onText(delta));
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new NarrationError('The model declined to write this chapter.');
  const text = msg.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('').trim();
  if (msg.stop_reason === 'max_tokens') throw new NarrationError(`The chapter ran past the length limit (${maxTokens} tokens) and was cut off.`);
  if (!text) throw new NarrationError('The model returned no text.');
  const u = msg.usage;
  return { text, usage: { input: u.input_tokens + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0 } };
}

export async function narrate(o: NarrateOptions): Promise<Chapter> {
  const client = o.client ?? new Anthropic();
  const effort = o.effort ?? 'high';
  // Thinking shares max_tokens with the text, so leave generous room above the chapter itself.
  const maxTokens = 32000;
  const draft = await pass(client, systemPrompt(o.voice),
    userMessage({ brief: o.brief, voice: o.voice, previousEnding: o.previousEnding, words: o.words }),
    effort, maxTokens, o.onText && (d => o.onText!(d, 'draft')), o.signal);
  if (o.edit === false) return { text: draft.text, draft: draft.text, usage: draft.usage };
  const edited = await pass(client, editorSystemPrompt(o.voice), editorMessage(o.brief, draft.text),
    effort, maxTokens, o.onText && (d => o.onText!(d, 'edit')), o.signal);
  return {
    text: edited.text, draft: draft.text,
    usage: {
      input: draft.usage.input + edited.usage.input, output: draft.usage.output + edited.usage.output,
      cacheRead: draft.usage.cacheRead + edited.usage.cacheRead,
    },
  };
}
