/**
 * The engine's public entry (design/open-calendar-redesign.md §4.4): a UI imports Game and its
 * plain-data view types from here, and nothing else.
 */
export { Game, BACKGROUNDS } from './game.ts';
export type { AdvanceResult, BackgroundKey, CalendarView, ChoiceView, CreateOptions, InboxView, NewsView, PersonMatch, ProjectView, YearCard } from './game.ts';
export type { ShootStyleKey } from '../director/shoot_style.ts';
export type { TradeArticle } from '../story/trades.ts';
export type { Stance } from './player.ts';
export type { SaveFile } from './save.ts';
export type { WorldEvent } from '../core/events.ts';
export type { Ambition } from '../actor/ambition.ts';
export type { StoryBrief, BriefFilm, BriefPerson, BriefArc, PersonSketch, Scored } from '../story/brief.ts';
export { BRIEF_FORMAT } from '../story/brief.ts';
