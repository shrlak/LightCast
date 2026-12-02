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

export interface TransitionClock {
  /** The time of the key press (ms). A hidden show expires the transition from it. */
  readonly start: number;
  /** The transition's length (ms). */
  readonly duration: number;
  /** How far the drawn transition has come at frame time `now`, from 0 to 1 (see the file comment). */
  progress(now: number): number;
  /** Whether a show that draws nothing is done with the transition at `now`: counted from the key press. */
  expired(now: number): boolean;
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
      return now - start >= dur;
    },
  };
}
