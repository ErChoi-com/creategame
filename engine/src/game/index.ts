/**
 * The engine's public entry (design/open-calendar-redesign.md §4.4): a UI imports Game and its
 * plain-data view types from here, and nothing else.
 */
export { Game, BACKGROUNDS } from './game.ts';
export type { AdvanceResult, BackgroundKey, CalendarView, ChoiceView, CreateOptions, InboxView, NewsView } from './game.ts';
export type { Stance, YearCard } from './player.ts';
export type { Ambition } from '../actor/ambition.ts';
