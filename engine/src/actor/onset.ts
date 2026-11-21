/**
 * design/part-05-the-work.md §5.12 (the moments on set) and part-04 §4.6 (prep as one choice):
 * open-calendar §11.5's "only real choices". Each option trades something you can feel: the
 * performance against the director's trust, a co-star's goodwill, or your appetite for it (drive).
 */

export interface MomentOption {
  readonly key: string;
  readonly label: string;
  readonly detail: string;
  /** Shift to the performance. */
  readonly perf: number;
  /** Extra spread: a swing can land or not. */
  readonly risk: number;
  readonly director: number;
  readonly costar: number;
  readonly script: number;
  /** Cost to drive: an exhausting choice. */
  readonly drive: number;
  readonly notoriety: number;
  /** If set, the outcome turns on craft (win when craft beats this plus noise). */
  readonly craftCheck: number | null;
}

export interface Moment {
  readonly key: string;
  readonly title: string;
  readonly body: string;
  readonly options: readonly MomentOption[];
  /** Which productions can produce it. */
  readonly when: 'always' | 'action' | 'costar' | 'chaos';
}

const o = (key: string, label: string, detail: string, p: Partial<MomentOption>): MomentOption => ({
  key, label, detail, perf: 0, risk: 0, director: 0, costar: 0, script: 0, drive: 0, notoriety: 0, craftCheck: null, ...p,
});

export const MOMENTS: readonly Moment[] = [
  { key: 'scene', when: 'always', title: 'The scene that isn’t working', body: 'Third take, and it’s dead on the page. Everyone can feel it.', options: [
    o('as_written', 'Play it as written', 'Safe. Nothing gained, nothing lost.', {}),
    o('propose', 'Propose a change', 'If you’re right, the scene gets better and the director remembers. If not, you were the actor who rewrote their film.', { script: 3, director: 4, craftCheck: 55 }),
    o('your_way', 'Do it your way and say nothing', 'A private swing. If it lands, they keep it. If not, you spent trust you didn’t have to.', { perf: 3, risk: 7, director: -3 }),
  ] },
  { key: 'note', when: 'always', title: 'The note you disagree with', body: 'The director wants it smaller. You think it needs to be bigger.', options: [
    o('take', 'Take the note', 'Safer, flatter. They trust you more for it.', { perf: -1, risk: -3, director: 5 }),
    o('both', 'Give them both takes', 'Your version is in the can too. The edit decides, and you won’t be in the room.', { perf: 1, risk: 5 }),
    o('argue', 'Argue for yours', 'Win and they adjust. Lose and now they’re watching you.', { perf: 3, director: -6, craftCheck: 60 }),
  ] },
  { key: 'discovery', when: 'always', title: 'The discovery', body: 'Something happened in rehearsal that isn’t in the script.', options: [
    o('offer', 'Offer it to the director', 'Shared credit. They like you for it.', { perf: 1, director: 6 }),
    o('keep', 'Keep it for the take', 'A surprise on camera. High variance.', { perf: 2, risk: 6, costar: 2 }),
    o('rebuild', 'Rebuild the performance around it', 'A full swing, mid-shoot. Exhausting.', { perf: 4, risk: 9, drive: -3 }),
  ] },
  { key: 'costar', when: 'costar', title: 'Your scene partner is struggling', body: 'They keep going up on their lines. The light is going.', options: [
    o('carry', 'Carry them through it', 'You give them the scene. They won’t forget it.', { perf: -2, costar: 12 }),
    o('own', 'Play your own game', 'Your work stays your work.', { perf: 1 }),
    o('take_scene', 'Take the scene', 'Notices for you, a grudge from them, a story in the trades.', { perf: 4, costar: -14, notoriety: 3 }),
  ] },
  { key: 'stunt', when: 'action', title: 'The stunt', body: 'The coordinator says you could do this one yourself.', options: [
    o('do_it', 'Do it yourself', 'It reads on camera, if you land it. A wide swing.', { perf: 3, risk: 7 }),
    o('double', 'Use the double', 'Safe. The cut is a little less alive.', { perf: -1 }),
  ] },
  { key: 'pages', when: 'chaos', title: 'New pages under the door', body: 'An hour before call, the scene you prepared has been rewritten.', options: [
    o('learn', 'Learn it overnight', 'You’ll be ready. It takes something out of you.', { perf: 1, drive: -4, director: 3 }),
    o('push_back', 'Push back on the pages', 'You might save the scene. You might be “difficult”.', { script: 2, director: -4, craftCheck: 58 }),
  ] },
];

export interface PrepOption {
  readonly key: string;
  readonly label: string;
  readonly detail: string;
  readonly prep: number;
  readonly craft: number;
  /** An extra quarter booked after the shoot (the body takes time to come back). */
  readonly extraQuarter: boolean;
  /** Cost with the people around you on set. */
  readonly costar: number;
  readonly drive: number;
  readonly transformation: boolean;
}

/** §4.6's six approaches, collapsed to five (dialect folds into research). */
export const PREP: readonly PrepOption[] = [
  { key: 'table', label: 'Table work with a coach', detail: 'Solid preparation, and a little craft that stays with you.', prep: 55, craft: 0.6, extraQuarter: false, costar: 0, drive: 0, transformation: false },
  { key: 'research', label: 'Research the world', detail: 'Deep preparation. Worth more on a period or true story.', prep: 65, craft: 0.2, extraQuarter: false, costar: 0, drive: -1, transformation: false },
  { key: 'transform', label: 'Physically transform', detail: 'The kind of work that wins awards. It costs a quarter after the shoot to come back from.', prep: 75, craft: 0, extraQuarter: true, costar: 0, drive: 0, transformation: true },
  { key: 'live_it', label: 'Live it', detail: 'Method. Huge preparation, and the people on set pay for it.', prep: 85, craft: 0, extraQuarter: false, costar: -8, drive: -3, transformation: true },
  { key: 'wing_it', label: 'Wing it', detail: 'Nothing planned. A gifted actor can survive this. Most can’t.', prep: 20, craft: 0, extraQuarter: false, costar: 0, drive: 2, transformation: false },
];

export const DEFAULT_PREP = 'table';

/** The read you get of your own work: sharper with craft and with a director you know (§4.7). */
export function selfRead(performance: number, craft: number, knowsDirector: boolean, z: number): { word: string; sure: string } {
  const sd = Math.max(3, 18 - 0.13 * craft - (knowsDirector ? 5 : 0));
  const guess = performance + sd * z;
  const word = guess >= 80 ? 'extraordinary' : guess >= 65 ? 'strong' : guess >= 50 ? 'solid' : guess >= 35 ? 'uneven' : 'a rough one';
  const sure = sd <= 6 ? 'You’re sure.' : sd <= 11 ? 'You think so.' : 'You honestly can’t tell.';
  return { word, sure };
}
