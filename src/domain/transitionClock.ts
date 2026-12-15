// A slide transition's clock, as DeckCraft's show keeps it (crates/ui-egui/src/show.rs, #1385,
// 5c179822 and 877e6db6, MIT OR Apache-2.0).
//
// The first frame of a transition draws the new slide (and the transition's copies of both slides),
// which can take longer than the whole transition; were the clock started at the key press, that frame
// would already be past the end and the next slide would appear with no transition. So the first frame
// shows the start of the transition, and the clock starts on the frame after it.
//
// A show window that is hidden draws no frames at all (no animation frames run): it expires the
// transition counted from the key press, so the show never waits on a transition nobody can see.
// Once the drawn clock has started, a window hidden part-way keeps that clock (DeckCraft 440c084d), and
// a click while the drawn transition plays — also while its first frame waits for the clock — finishes
// it (bc1b2ce9): see `playing` and `drawnTransition` below.

export interface TransitionClock {
  /** The time of the key press (ms). A hidden show expires the transition from it. */
  readonly start: number;
  /** The transition's length (ms). */
  readonly duration: number;
  /** How far the drawn transition has come at frame time `now`, from 0 to 1 (see the file comment). */
  progress(now: number): number;
  /** Whether a show that draws nothing is done with the transition at `now`: from the drawn clock once it runs, else the key press. */
  expired(now: number): boolean;
  /** Whether the transition still plays at `now`: its first frame is drawn and waits for the clock, or the clock (else the key press) is not through. */
  playing(now: number): boolean;
  /** The drawn clock's start, null until the frame after the first. */
  readonly bound: number | null;
  /** Starts the drawn clock at `now` when a frame was drawn some other way (a CSS animation's start). */
  bind(now: number): void;
}

/** A transition clock started by a key press at `start` (ms) for a transition of `duration` ms. */
export function transitionClock(start: number, duration: number): TransitionClock {
  const dur = Math.max(1, Number.isFinite(duration) ? duration : 1);
  let primed = false;
  let clock: number | null = null;
  return {
    start,
    duration: dur,
    progress(now: number) {
      // The first frame renders the slides and shows the transition's start.
      if (!primed) {
        primed = true;
        return 0;
      }
      // The frame after it starts the drawn clock.
      if (clock === null) clock = now;
      return Math.min(1, Math.max(0, (now - clock) / dur));
    },
    expired(now: number) {
      return now >= (clock ?? start) + dur;
    },
    playing(now: number) {
      return (primed && clock === null) || now < (clock ?? start) + dur;
    },
    get bound() {
      return clock;
    },
    bind(now: number) {
      primed = true;
      if (clock === null) clock = now;
    },
  };
}

/**
 * The live slide's transition this window is drawing (a slide show canvas registers it, `TransitionLayer`), so a
 * click, a forward key or the wheel in this window while it plays finishes it, even once the time counted from
 * the key press is through (DeckCraft bc1b2ce9). Times are the clock's own (`performance.now()`).
 */
export const drawnTransition = {
  current: null as { slideId: string; clock: Pick<TransitionClock, 'playing'> } | null,
  set(slideId: string, clock: Pick<TransitionClock, 'playing'>) {
    this.current = { slideId, clock };
  },
  clear(clock: Pick<TransitionClock, 'playing'>) {
    if (this.current?.clock === clock) this.current = null;
  },
  /** Whether this window still draws the transition of slide `slideId` at `now`. */
  playing(slideId: string | null | undefined, now: number): boolean {
    const c = this.current;
    return !!c && !!slideId && c.slideId === slideId && c.clock.playing(now);
  },
};
