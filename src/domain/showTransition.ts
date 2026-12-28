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
import type { LiveBuild } from './animations';

/** Whether the live slide's transition is still playing at `now` (ms). */
export function transitionPlaying(live: Pick<LiveState, 'transitionEnds' | 'transitionFinished' | 'ended' | 'slide'>, now: number): boolean {
  return !!live.slide && !live.ended && !live.transitionFinished && live.transitionEnds != null && now < live.transitionEnds;
}

/**
 * The live state with its playing transition finished at `now`, or null when no transition plays (the
 * click goes on as usual). A first animation that was to start With / After Previous once the
 * transition ended (DeckCraft #2089) starts now: also when the window the click came from still draws
 * the transition after the time counted from the key press (DeckCraft 9a978032).
 *
 * `drawn`: the window the input came from still draws this slide's transition (`drawnTransition`): a
 * slow first frame starts the drawn clock well after the key press, and the transition on screen is
 * finished rather than the animation under it (DeckCraft bc1b2ce9).
 */
export function finishTransition<L extends LiveState>(live: L, now: number, drawn = false): L | null {
  const shown = !!live.slide && !live.ended && !live.transitionFinished && live.transitionEnds != null;
  if (!transitionPlaying(live, now) && !(drawn && shown)) return null;
  const b = live.build;
  // The first step deferred by the transition: still waiting, or (drawn late) waiting in the window.
  const deferred = b && b.startedAt != null && (b.startedAt > now || (b.step === 0 && b.startedAt === live.transitionEnds));
  const build = deferred ? { ...b, startedAt: now } : b;
  return { ...live, transitionFinished: true, transitionEnds: now, build };
}

/**
 * The builds as one window draws them (DeckCraft 0a292613): a first step that waits for the slide's
 * transition starts when the transition this window draws ends (`drawnEnd`, ms on the live clock), not
 * at the time counted from the key press, so a slow first frame does not let the entrance play under
 * the transition. Other steps, a finished (cut) transition and a window drawing it no later stay as they are.
 */
export function drawnBuild(build: LiveBuild | null | undefined, live: Pick<LiveState, 'transitionEnds' | 'transitionFinished'>, drawnEnd: number | null): LiveBuild | null | undefined {
  if (!build || drawnEnd == null || live.transitionFinished || live.transitionEnds == null) return build;
  if (build.step !== 0 || build.startedAt == null || build.startedAt !== live.transitionEnds || drawnEnd <= build.startedAt) return build;
  return { ...build, startedAt: drawnEnd };
}

/**
 * Whether picking this transition (or one of its effect options) in 전환 plays its preview at
 * once, as PowerPoint and DeckCraft do (f9e2910c, #1655): every transition but 없음.
 */
export function autoPreviewsTransition(t: { kind: string } | undefined): boolean {
  return !!t && t.kind !== 'cut' && t.kind !== 'fx:none';
}
