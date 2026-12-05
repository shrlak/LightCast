// A click during a slide's transition finishes the transition, as DeckCraft's show does
// (crates/ui-egui/src/show.rs `Show::finish_transition`, cf3aa057 / 4dbcf0e6 / 7e3c6d13, #2084,
// MIT OR Apache-2.0) and PowerPoint: a click, the wheel, a forward key (→, ↓, Space, Page Down, N,
// Enter) or a Next button (the show toolbar's ▶, Presenter View's 다음) while the transition still
// plays shows the slide in full; the slide's next animation (or the next slide) waits for another
// click.
//
// The transition's end is kept on the live state (`transitionEnds`, from the moment the slide went
// live, like DeckCraft's clock from the key press), so every window drawing the show — the audience
// screens, Presenter View — cuts it short together (`transitionFinished`).
import type { LiveState } from './types';

/** Whether the live slide's transition is still playing at `now` (ms). */
export function transitionPlaying(live: Pick<LiveState, 'transitionEnds' | 'transitionFinished' | 'ended' | 'slide'>, now: number): boolean {
  return !!live.slide && !live.ended && !live.transitionFinished && live.transitionEnds != null && now < live.transitionEnds;
}

/**
 * The live state with its playing transition finished at `now`, or null when no transition plays (the
 * click goes on as usual). A first animation that was to start With / After Previous once the
 * transition ended (DeckCraft #2089) starts now.
 */
export function finishTransition<L extends LiveState>(live: L, now: number): L | null {
  if (!transitionPlaying(live, now)) return null;
  const b = live.build;
  const build = b && b.startedAt != null && b.startedAt > now ? { ...b, startedAt: now } : b;
  return { ...live, transitionFinished: true, transitionEnds: now, build };
}
