// The mouse wheel in a running slide show (DeckCraft 076a95b7, #1724): every notch of a mouse wheel moves the show
// one step, however quickly the notches come, while a trackpad's continuous scrolling keeps its cooldown so one flick
// does not run through the whole deck.

/** The parts of a DOM `WheelEvent` the show reads (`wheelDeltaY` is Chromium's and Safari's legacy notch count × 120). */
export interface WheelInput {
  deltaX: number;
  deltaY: number;
  /** 0: pixels, 1: lines, 2: pages (`WheelEvent.DOM_DELTA_*`). */
  deltaMode: number;
  wheelDeltaY?: number;
}

/** Lines a browser scrolls for one notch of a mouse wheel at the system's default setting (Firefox reports lines). */
export const LINES_PER_NOTCH = 3;
/** A trackpad (continuous scrolling) moves the show at most once in this many milliseconds. */
export const SCROLL_COOLDOWN_MS = 250;
/** At most this many notches are taken from one event, so a runaway free-spinning wheel cannot fly through a deck. */
export const MAX_NOTCHES = 10;

/**
 * Whether a wheel event comes from a notched mouse wheel, and how many notches it holds (signed: positive is down,
 * forward). Null for continuous scrolling (a trackpad, a Magic Mouse, a pixel-precise wheel without notches).
 * - Pages (`deltaMode` 2): one page is one notch.
 * - Lines (`deltaMode` 1, Firefox's mouse wheel): notches of {@link LINES_PER_NOTCH} lines; fractions are returned as
 *   they are, for the caller to add up.
 * - Pixels (`deltaMode` 0, Chromium / Electron / Safari): a mouse notch is a `wheelDeltaY` of ±120; a trackpad's
 *   `wheelDeltaY` is −3 × `deltaY` (and rarely a whole multiple of 120), which marks it as scrolling.
 */
export function wheelNotches(e: WheelInput): number | null {
  if (!Number.isFinite(e.deltaY) || !Number.isFinite(e.deltaX)) return null;
  if (e.deltaMode === 2) return e.deltaY;
  if (e.deltaMode === 1) {
    // A wheel set to one line per notch still turns one step per notch.
    if (Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 1 && Math.abs(e.deltaY) < LINES_PER_NOTCH) return Math.sign(e.deltaY);
    return e.deltaY / LINES_PER_NOTCH;
  }
  const w = e.wheelDeltaY;
  if (w == null || !Number.isFinite(w) || w === 0 || w % 120 !== 0 || w === -3 * e.deltaY) return null;
  return -w / 120;
}

/**
 * The show's wheel: turns wheel events into steps (+1 forward, −1 back), in the order they arrive.
 * Notches are added up (a high-resolution wheel sends fractions of one; a change of direction drops the leftover)
 * and are never held back; continuous scrolling gives one step per {@link SCROLL_COOLDOWN_MS}.
 */
export class ShowWheel {
  private carry = 0;
  private scrolledAt = -Infinity;

  take(e: WheelInput, now: number): number[] {
    // Sideways scrolling does not move the show.
    if (!e.deltaY || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return [];
    const notches = wheelNotches(e);
    if (notches === null) {
      if (now - this.scrolledAt < SCROLL_COOLDOWN_MS) return [];
      this.scrolledAt = now;
      return [e.deltaY > 0 ? 1 : -1];
    }
    if (!notches) return [];
    if (this.carry * notches < 0) this.carry = 0;
    this.carry += notches;
    // The small slack keeps sums such as 10 × 0.1 from falling just short of a notch.
    const whole = Math.floor(Math.abs(this.carry) + 1e-4);
    if (!whole) return [];
    this.carry -= Math.sign(this.carry) * whole;
    if (Math.abs(this.carry) < 1e-4) this.carry = 0;
    return new Array(Math.min(whole, MAX_NOTCHES)).fill(notches > 0 ? 1 : -1);
  }
}

/**
 * The show actions for the steps of one wheel event: forward is the next step (on the end screen it ends the show,
 * and nothing is done after that), back is the previous one (from the end screen, back to the last slide).
 */
export function wheelActions(steps: number[], ended: boolean): ('next' | 'prev' | 'end')[] {
  const out: ('next' | 'prev' | 'end')[] = [];
  let atEnd = ended;
  for (const s of steps) {
    if (s > 0 && atEnd) { out.push('end'); break; }
    out.push(s > 0 ? 'next' : 'prev');
    if (s < 0) atEnd = false;
  }
  return out;
}
