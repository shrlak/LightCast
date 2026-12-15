// The slide show's automatic advance (전환 › 다음 시간 후, rehearsed timings), after DeckCraft's
// `Show::queue_clock_actions` (crates/ui-egui/src/show.rs, 7ee4e93a / ae78b4b4, MIT OR Apache-2.0).
//
// When a slide's After timing has elapsed, the show takes the next step: a click animation still left on the
// slide plays at once, but leaving the slide waits for the slide's own audio that is still playing, and goes on
// the moment that audio ends — the elapsed timer is not started again. A slide without such audio goes on at its
// authored time, and Next by hand always goes on (and stops the audio, as leaving a slide does).
import { advanceBuild } from './animations';
import { slideAudioPlaying, type AudioVoice, type ShowSound } from './mediaPlayback';
import type { LiveState } from './types';

/** Whether an elapsed After timing must still wait (true) before the show goes on: see the file comment. */
export function autoAdvanceHeld(s: { live: Pick<LiveState, 'slide' | 'build' | 'black' | 'logo' | 'ended'>; audio: ShowSound }, voice: AudioVoice, now: number): boolean {
  const { slide, build, ended } = s.live;
  if (!slide || ended) return false;
  // A pending animation step plays now (the next auto `live/next` takes it, as a click would).
  const step = !s.live.black && !s.live.logo ? advanceBuild(slide, build, now) : null;
  if (step) return false;
  return slideAudioPlaying(s.audio, slide.id, voice);
}
