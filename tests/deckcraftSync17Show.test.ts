// DeckCraft sync 17 (720c81d..e330d6e) — slide show timing: an After timing waits for the slide's own audio
// (7ee4e93a, ae78b4b4), the deferred entrance and the drawn transition clock (9a978032, 0a292613, 68be8aa2,
// 440c084d, bc1b2ce9).
import { describe, expect, it } from 'vitest';
import { initialBuild, transitionHold } from '../src/domain/animations';
import { createSeedLibrary } from '../src/domain/defaults';
import { goLive } from '../src/domain/live';
import { showAudioVoice, slideAudioPlaying, type AudioVoice } from '../src/domain/mediaPlayback';
import { createInitialState, reducer } from '../src/domain/reducer';
import { autoAdvanceHeld } from '../src/domain/showAdvance';
import { drawnBuild, finishTransition, transitionPlaying } from '../src/domain/showTransition';
import { drawnTransition, transitionClock } from '../src/domain/transitionClock';
import { liveCanvasProps } from '../src/ui/liveProps';
import type { Slide, SlideElement } from '../src/domain/types';

const el = (id: string, more: Partial<SlideElement> = {}): SlideElement => ({ id, kind: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, ...more });
const audio = (more: Partial<SlideElement['playback']> = {}): SlideElement => el('snd', { kind: 'audio', mediaId: 'm_silence', playback: { autoplay: true, ...more } });

function show(slides: Slide[]) {
  const lib = createSeedLibrary();
  lib.presentations = [{ id: 'deck', title: '발표', themeId: 'theme_classic', slides } as (typeof lib.presentations)[number]];
  return goLive(createInitialState(lib), { presentationId: 'deck', seq: 0 }, 0);
}

const timed = (id: string, more: Partial<Slide> = {}): Slide => ({ id, group: 'Slide', text: '', autoAdvance: 1, ...more });
const playing = (s: ReturnType<typeof show>, more: Partial<AudioVoice> = {}): AudioVoice => ({ nonce: s.audio.nonce, playing: true, duration: 3, ...more });

describe('After timings wait for the slide’s own audio (7ee4e93a, ae78b4b4)', () => {
  const deck = [timed('s0'), timed('s1', { elements: [audio()] }), timed('s2')];
  const onAudioSlide = () => reducer(show(deck), { type: 'live/next', now: 1_000, auto: true });

  it('an elapsed timing waits while the audio plays and goes on when it ends', () => {
    const s = onAudioSlide();
    expect(s.live.slide?.id).toBe('s1');
    expect(s.audio).toMatchObject({ mediaId: 'm_silence', slideId: 's1' });
    expect(autoAdvanceHeld(s, playing(s), 2_250)).toBe(true);
    // Ended (or paused at its trimmed end): the next check goes on at once.
    expect(autoAdvanceHeld(s, playing(s, { playing: false }), 4_000)).toBe(false);
    const next = reducer(s, { type: 'live/next', now: 4_000, auto: true });
    expect(next.live.slide?.id).toBe('s2');
    // The slide without media is not held by anything.
    expect(autoAdvanceHeld(next, playing(next), 4_500)).toBe(false);
  });

  it('only finite, healthy audio of this slide holds it', () => {
    const s = onAudioSlide();
    expect(autoAdvanceHeld(s, playing(s, { duration: Number.POSITIVE_INFINITY }), 2_000)).toBe(false);
    expect(autoAdvanceHeld(s, playing(s, { duration: Number.NaN }), 2_000)).toBe(false);
    expect(autoAdvanceHeld(s, playing(s, { error: true }), 2_000)).toBe(false);
    // A report about an earlier sound (another nonce) says nothing about this one.
    expect(autoAdvanceHeld(s, playing(s, { nonce: s.audio.nonce - 1 }), 2_000)).toBe(false);
    expect(slideAudioPlaying({ ...s.audio, loop: true }, 's1', playing(s))).toBe(false);
    expect(slideAudioPlaying(s.audio, 's0', playing(s))).toBe(false);
    for (const more of [{ loop: true }, { acrossSlides: true }]) {
      const other = reducer(show([timed('s0'), timed('s1', { elements: [audio(more)] })]), { type: 'live/next', now: 1_000, auto: true });
      expect(autoAdvanceHeld(other, playing(other), 2_000)).toBe(false);
    }
    // A transition sound is not the slide's own audio.
    const sound = reducer(show([timed('s0'), timed('s1', { transition: { kind: 'cut', duration: 1, sound: 'm_chime' } })]), { type: 'live/next', now: 1_000, auto: true });
    expect(sound.audio.mediaId).toBe('m_chime');
    expect(autoAdvanceHeld(sound, playing(sound), 2_000)).toBe(false);
  });

  it('a click animation still left plays first; Next by hand still leaves and stops the audio', () => {
    const anims = [{ id: 'k', elementId: 'b', effect: 'fade', class: 'entrance' as const, start: 'click' as const, durationMs: 500, delayMs: 0 }];
    const stepped = reducer(show([timed('s0'), timed('s1', { elements: [audio(), el('b')], animations: anims })]), { type: 'live/next', now: 1_000, auto: true });
    expect(autoAdvanceHeld(stepped, playing(stepped), 2_000)).toBe(false);
    const s = onAudioSlide();
    const manual = reducer(s, { type: 'live/next', now: 1_500 });
    expect(manual.live.slide?.id).toBe('s2');
    expect(manual.audio.mediaId).toBeNull();
  });

  it('the audio voice wakes the waiting timer only when it changes (no expired-timer wakes)', () => {
    let wakes = 0;
    const off = showAudioVoice.subscribe(() => wakes++);
    const v = { nonce: 9_001, playing: true, duration: 3 };
    showAudioVoice.set(v);
    showAudioVoice.set({ ...v });
    expect(wakes).toBe(1);
    showAudioVoice.set({ ...v, playing: false });
    expect(wakes).toBe(2);
    off();
    showAudioVoice.set({ ...v, nonce: 9_002 });
    expect(wakes).toBe(2);
  });
});

const first: Slide = { id: 's1', group: 'Slide', text: '' };
const faded: Slide = {
  id: 's2', group: 'Slide', text: '', elements: [el('b')],
  transition: { kind: 'fade', duration: 500 },
  animations: [{ id: 'w', elementId: 'b', effect: 'fade', class: 'entrance', start: 'with', durationMs: 500, delayMs: 0 }],
};
const last: Slide = { id: 's3', group: 'Slide', text: '' };

describe('the deferred entrance and the drawn transition clock (9a978032, 0a292613, 68be8aa2, 440c084d, bc1b2ce9)', () => {
  it('cutting the transition starts the deferred entrance at the cut (9a978032, already present)', () => {
    const s = reducer(show([first, faded, last]), { type: 'live/next', now: 0 });
    expect(s.live.build?.startedAt).toBe(500);
    expect(finishTransition(s.live, 100)?.build?.startedAt).toBe(100);
  });

  it('a window draws the entrance from its own drawn transition end (0a292613)', () => {
    const s = reducer(show([first, faded, last]), { type: 'live/next', now: 0 });
    // The first frame took 1.95 s: the drawn Fade ends at 2.5 s, and so the entrance starts there.
    expect(drawnBuild(s.live.build, s.live, 2_500)?.startedAt).toBe(2_500);
    expect(drawnBuild(s.live.build, s.live, null)).toBe(s.live.build);
    expect(drawnBuild(s.live.build, s.live, 400)).toBe(s.live.build);
    // Once the transition is cut the state's start (the cut) counts.
    const cut = finishTransition(s.live, 100)!;
    expect(drawnBuild(cut.build, cut, 2_500)?.startedAt).toBe(100);
    // An On Click first step and a later step are not the deferred entrance.
    expect(drawnBuild({ step: 0, startedAt: null }, s.live, 2_500)).toEqual({ step: 0, startedAt: null });
    expect(drawnBuild({ step: 1, startedAt: 500 }, s.live, 2_500)).toEqual({ step: 1, startedAt: 500 });
    expect(liveCanvasProps(s.live).transitionEnds).toBe(500);
  });

  it('a 0 s transition still holds the first cue through its 1 ms clock (68be8aa2)', () => {
    const zero = { ...faded, transition: { kind: 'fade' as const, duration: 0 } };
    expect(transitionHold(first, zero, zero.transition)).toBe(1);
    expect(transitionHold(first, zero, { kind: 'fade', duration: Number.NaN })).toBe(1);
    expect(transitionHold(first, zero, { kind: 'cut', duration: 0 })).toBe(0);
    const s = reducer(show([first, zero]), { type: 'live/next', now: 10_000 });
    expect(s.live.transitionEnds).toBe(10_001);
    expect(s.live.build?.startedAt).toBe(10_001);
    expect(initialBuild(zero, 10_000, 1)?.startedAt).toBe(10_001);
  });

  it('a window hidden once the drawn clock runs keeps that clock (440c084d)', () => {
    const c = transitionClock(0, 500);
    expect(c.progress(1_950)).toBe(0);
    expect(c.progress(2_000)).toBe(0);
    expect(c.bound).toBe(2_000);
    // Hidden now: not over at the key press's deadline, over at the bound one.
    expect(c.expired(2_100)).toBe(false);
    expect(c.expired(2_499)).toBe(false);
    expect(c.expired(2_500)).toBe(true);
    expect(c.progress(2_250)).toBe(0.5);
    // Never drawn: the key press still counts.
    expect(transitionClock(0, 500).expired(500)).toBe(true);
  });

  it('a late-drawn transition can still be finished (bc1b2ce9)', () => {
    // Before and after its clock is bound, the Fade is on screen at 2.1 s.
    const primed = transitionClock(0, 500);
    primed.progress(1_950);
    expect(primed.playing(2_100)).toBe(true);
    const bound = transitionClock(0, 500);
    bound.progress(1_950); bound.progress(2_000);
    expect(bound.playing(2_100)).toBe(true);
    expect(bound.playing(2_500)).toBe(false);
    expect(transitionClock(0, 500).playing(600)).toBe(false);

    // The window's registry answers for the live slide only.
    drawnTransition.set('s2', bound);
    expect(drawnTransition.playing('s2', 2_100)).toBe(true);
    expect(drawnTransition.playing('s3', 2_100)).toBe(false);
    drawnTransition.clear(transitionClock(0, 1));
    expect(drawnTransition.playing('s2', 2_100)).toBe(true);
    drawnTransition.clear(bound);
    expect(drawnTransition.playing('s2', 2_100)).toBe(false);

    // Past the key press's deadline, a Next from a window still drawing it finishes the transition and
    // starts the entrance from the cut; without that the click goes on to the next slide.
    const s = reducer(show([first, faded, last]), { type: 'live/next', now: 0 });
    expect(transitionPlaying(s.live, 2_100)).toBe(false);
    const finished = reducer(s, { type: 'live/next', now: 2_100, drawn: true });
    expect(finished.live.slide?.id).toBe('s2');
    expect(finished.live.transitionFinished).toBe(true);
    expect(finished.live.build?.startedAt).toBe(2_100);
    expect(reducer(finished, { type: 'live/next', now: 2_200, drawn: true }).live.slide?.id).toBe('s3');
    expect(reducer(s, { type: 'live/next', now: 2_100 }).live.slide?.id).toBe('s3');
    // An automatic advance never takes the drawn flag; a slide without a transition has nothing to finish.
    expect(finishTransition(reducer(show([first, last]), { type: 'live/next', now: 0 }).live, 100, true)).toBeNull();
  });
});
