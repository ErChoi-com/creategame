/**
 * design/open-calendar-redesign.md §3.1 and §12.1 — the words on an inbox item. The simulation
 * records what is being asked (kind, film, a short `about` fact); the story layer phrases it.
 */
import { MOMENTS } from '../actor/onset.ts';
import { personName } from '../core/names.ts';

export function itemText(seed: number, kind: string, about: string, title: string): { title: string; body: string } {
  switch (kind) {
    case 'offers': {
      const n = Number(about);
      return n === 1
        ? { title: 'An offer', body: 'Someone wants you. Take it, or pass.' }
        : { title: `${n} offers this quarter`, body: 'Pick one, or none. Whatever you don’t take goes to someone else.' };
    }
    case 'prep': return { title: `Prep for ${title}`, body: 'This one rewards preparation. How do you get ready?' };
    case 'moment': {
      const m = MOMENTS.find((x) => x.key === about);
      return { title: m?.title ?? 'On set', body: `${title}. ${m?.body ?? ''}` };
    }
    case 'deal': return { title: 'The deal', body: 'You have the weight to ask for points: a share of the profit, if there is one, for less money up front.' };
    case 'holdout': return { title: `They need you for ${title}`, body: 'You are hard to replace now. You could hold out for more money, and spend some of the studio’s goodwill doing it.' };
    case 'awards': {
      const rank = Number(about);
      return { title: 'Awards season', body: `People are talking about you in ${title}. ${rank <= 2 ? 'You’re one of the favourites.' : 'You’re on the long list.'} A campaign costs money and lunches.` };
    }
    case 'directing': return { title: 'A studio wants you to direct', body: 'They have the money and the script. They want your name on it.' };
    case 'agent': {
      const ids = about.split(',').map(Number);
      return ids.length > 1
        ? { title: 'Two agencies will take you on', body: 'It costs a cut of everything you earn.' }
        : { title: `${personName(seed, ids[0] ?? 0)} wants to represent you`, body: 'They saw your work. It costs a cut of everything you earn.' };
    }
    default: return { title: kind, body: '' };
  }
}
