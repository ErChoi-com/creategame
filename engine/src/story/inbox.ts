/**
 * design/open-calendar-redesign.md §3.1 and §12.1 — the words on an inbox item. The simulation
 * records what is being asked (kind, film, a short `about` fact); the story layer phrases it.
 */
import { MOMENTS } from '../actor/onset.ts';
import { personName, studioName } from '../core/names.ts';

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
    case 'casting': return { title: `Green light: ${title}`, body: 'Your film is going ahead. Name your cast now if you want a say; the casting director fills whatever you leave open.' };
    case 'directing': return { title: 'A studio wants you to direct', body: 'They have the money and the script. They want your name on it.' };
    case 'script_note': return {
      title: `Studio script note: ${title}`,
      body: 'The studio sent over development notes. Conceding preserves goodwill and momentum; defending your vision protects artistic depth.',
    };
    case 'rewrite': return {
      title: `Rewrite: ${title}`,
      body: 'The parts you added have to be written in before the shoot. The writer on the film does it unless you choose someone else. A better rewriter costs the script less.',
    };
    case 'release_date': return {
      title: `When ${title} comes out`,
      body: 'The film is shot, and the date is yours. Some quarters draw more people, and a quarter full of big films, above all ones like yours, leaves fewer screens. Waiting for a better date costs time.',
    };
    case 'overrun': return {
      title: `The shoot runs long: ${title}`,
      body: 'The shoot needs more time, and you are due on your next film. Stay to finish and the next film recasts your part, or leave on schedule and this one finishes your part without you.',
    };
    case 'shoot_style': return {
      title: `Director's approach: ${title}`,
      body: 'Select your shoot style for principal photography. Heavy coverage is safe; long takes and improvisation demand craft and carry schedule risks.',
    };
    case 'edit_cut': return {
      title: `The cut of ${title}`,
      body: 'Post-production is wrapping. Lock your director’s cut, preview for test audiences, accept the studio’s commercial recut, or disown the picture.',
    };
    case 'agent': {
      const ids = about.split(',').map(Number);
      return ids.length > 1
        ? { title: 'Two agencies will take you on', body: 'It costs a cut of everything you earn.' }
        : { title: `${personName(seed, ids[0] ?? 0)} wants to represent you`, body: 'They saw your work. It costs a cut of everything you earn.' };
    }
    case 'studio_rescue': {
      const name = studioName(seed, Number(about));
      return { title: `${name} cannot pay its lenders`, body: `It owes more than its films, series and companies are worth. Pay the gap and it stays open, or let it close: the lenders take the library, and it is no longer yours.` };
    }
    case 'film_bids': return { title: 'Studios want to buy your film', body: 'Your film is finished and other studios are bidding for it. Sell it for money now, or keep it and take what it earns: more if it hits, less if it flops.' };
    default: return { title: kind, body: '' };
  }
}
