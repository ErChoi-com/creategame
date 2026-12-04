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
  /**
   * What the player hears afterwards: `good` when it landed (or a gamble paid), `flat` when a gamble
   * came to little, `bad` when a craft check failed. {dir} and {costar} name the people involved.
   */
  readonly after: { readonly good: string; readonly flat?: string; readonly bad?: string };
}

export interface Moment {
  readonly key: string;
  readonly title: string;
  readonly body: string;
  readonly options: readonly MomentOption[];
  /** Which productions can produce it. */
  readonly when: 'always' | 'action' | 'costar' | 'chaos';
}

const o = (key: string, label: string, detail: string, after: MomentOption['after'], p: Partial<MomentOption>): MomentOption => ({
  key, label, detail, perf: 0, risk: 0, director: 0, costar: 0, script: 0, drive: 0, notoriety: 0, craftCheck: null, ...p, after,
});

export const MOMENTS: readonly Moment[] = [
  { key: 'scene', when: 'always', title: 'The scene that isn’t working', body: 'Third take, and it’s dead on the page. Everyone can feel it.', options: [
    o('as_written', 'Play it as written', 'Safe. Nothing gained, nothing lost.', { good: 'You played it as written. The scene stayed dead, and nobody blamed you.' }, {}),
    o('propose', 'Propose a change', 'If you’re right, the scene gets better and the director remembers. If not, you were the actor who rewrote their film.', { good: '{dir} heard you out and used it. The scene works now.', bad: '{dir} heard you out and said no. The scene is still dead, and now you’re the actor with ideas.' }, { script: 3, director: 4, craftCheck: 55 }),
    o('your_way', 'Do it your way and say nothing', 'A private swing. If it lands, they keep it. If not, you spent trust you didn’t have to.', { good: 'You did it your way. {dir} saw it in the dailies and kept it.', flat: 'You did it your way. It came out about the same. {dir} noticed you went off-plan.' }, { perf: 3, risk: 7, director: -3 }),
  ] },
  { key: 'note', when: 'always', title: 'The note you disagree with', body: 'The director wants it smaller. You think it needs to be bigger.', options: [
    o('take', 'Take the note', 'Safer, flatter. They trust you more for it.', { good: 'You took the note. It plays smaller. {dir} trusts you more.' }, { perf: -1, risk: -3, director: 5 }),
    o('both', 'Give them both takes', 'Your version is in the can too. The edit decides, and you won’t be in the room.', { good: 'You gave them both takes. Word from the edit is they’re using yours.', flat: 'You gave them both takes. The edit will decide, and nobody is saying which.' }, { perf: 1, risk: 5 }),
    o('argue', 'Argue for yours', 'Win and they adjust. Lose and now they’re watching you.', { good: 'You argued for yours and won. {dir} adjusted the scene, a little stiffly.', bad: 'You argued for yours and lost. {dir} is watching you now.' }, { perf: 3, director: -6, craftCheck: 60 }),
  ] },
  { key: 'discovery', when: 'always', title: 'The discovery', body: 'Something happened in rehearsal that isn’t in the script.', options: [
    o('offer', 'Offer it to the director', 'Shared credit. They like you for it.', { good: 'You gave it to {dir}. They put it in the film and remembered where it came from.' }, { perf: 1, director: 6 }),
    o('keep', 'Keep it for the take', 'A surprise on camera. High variance.', { good: 'You kept it for the take. It caught everyone off guard, {costar} included. It’s in.', flat: 'You kept it for the take. It didn’t surprise anyone the way it did in rehearsal.' }, { perf: 2, risk: 6, costar: 2 }),
    o('rebuild', 'Rebuild the performance around it', 'A full swing, mid-shoot. Exhausting.', { good: 'You rebuilt the whole performance around it. It cost you, and it shows on screen.', flat: 'You rebuilt the whole performance around it. It cost you, and the change is hard to see.' }, { perf: 4, risk: 9, drive: -3 }),
  ] },
  { key: 'costar', when: 'costar', title: 'Your scene partner is struggling', body: 'They keep going up on their lines. The light is going.', options: [
    o('carry', 'Carry them through it', 'You give them the scene. They won’t forget it.', { good: 'You carried {costar} through it. They won’t forget it.' }, { perf: -2, costar: 12 }),
    o('own', 'Play your own game', 'Your work stays your work.', { good: 'You played your own game. Your work stays your work.' }, { perf: 1 }),
    o('take_scene', 'Take the scene', 'Notices for you, a grudge from them, a story in the trades.', { good: 'You took the scene from {costar}. The trades noticed. So did they.' }, { perf: 4, costar: -14, notoriety: 3 }),
  ] },
  { key: 'stunt', when: 'action', title: 'The stunt', body: 'The coordinator says you could do this one yourself.', options: [
    o('do_it', 'Do it yourself', 'It reads on camera, if you land it. A wide swing.', { good: 'You did the stunt yourself and landed it. It reads on camera.', flat: 'You did the stunt yourself. It looked fine. The double would have looked fine too.' }, { perf: 3, risk: 7 }),
    o('double', 'Use the double', 'Safe. The cut is a little less alive.', { good: 'The double did the stunt. The cut is a little less alive.' }, { perf: -1 }),
  ] },
  { key: 'pages', when: 'chaos', title: 'New pages under the door', body: 'An hour before call, the scene you prepared has been rewritten.', options: [
    o('learn', 'Learn it overnight', 'You’ll be ready. It takes something out of you.', { good: 'You learned the new pages overnight. You were ready. You’re tired.' }, { perf: 1, drive: -4, director: 3 }),
    o('push_back', 'Push back on the pages', 'You might save the scene. You might be “difficult”.', { good: 'You pushed back on the pages and saved the scene. {dir} saw your point.', bad: 'You pushed back on the pages and lost. The new scene stands, and you’re “difficult” now.' }, { script: 2, director: -4, craftCheck: 58 }),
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

/** The line the player hears after a moment (§5.12): the option's own words for how it went. */
export function momentAfter(moment: string, option: string, landed: boolean, gamble: boolean, delta: number): string | null {
  const o = MOMENTS.find((m) => m.key === moment)?.options.find((x) => x.key === option);
  if (!o) return null;
  if (!landed) return o.after.bad ?? o.after.good;
  return gamble && delta <= 2 ? o.after.flat ?? o.after.good : o.after.good;
}
