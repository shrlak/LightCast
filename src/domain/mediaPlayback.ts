// Playback (재생) of audio and video objects, after DeckCraft's media.options and Trim Media
// dialog (crates/engine/src/cmd/shape/picture.rs, crates/ui-egui/src/dialogs/trim.rs): the trimmed
// span, fades and what happens at the end.
import type { MediaPlayback, Slide, SlideElement } from './types';

/** Where playback starts (the trimmed start). */
export const playStart = (pb: MediaPlayback | undefined) => Math.max(0, pb?.start ?? 0);

/** Where playback stops: the trimmed end, else the clip's end. */
export const playEnd = (pb: MediaPlayback | undefined, duration: number) => (pb?.end && pb.end > playStart(pb) ? Math.min(pb.end, duration || pb.end) : duration);

/** 0–1 loudness (and, for video, opacity) at time `t` seconds from the fades in and out. */
export function fadeGain(t: number, pb: MediaPlayback | undefined, duration: number): number {
  if (!pb) return 1;
  const from = playStart(pb), to = playEnd(pb, duration);
  let g = 1;
  if (pb.fadeIn && pb.fadeIn > 0) g = Math.min(g, (t - from) / pb.fadeIn);
  if (pb.fadeOut && pb.fadeOut > 0 && Number.isFinite(to) && to > 0) g = Math.min(g, (to - t) / pb.fadeOut);
  return Math.max(0, Math.min(1, g));
}

/** The volume to set: the object's volume (낮게 / 중간 / 높게 / 음소거) times the fade. */
export const playVolume = (pb: MediaPlayback | undefined, t: number, duration: number, master = 1) =>
  pb?.muted ? 0 : Math.max(0, Math.min(1, master * (pb?.volume ?? 1) * fadeGain(t, pb, duration)));

/** What to do at time `t`: keep going, loop back to the start, or stop (rewinding when asked). */
export function atEnd(t: number, pb: MediaPlayback | undefined, duration: number): 'play' | 'loop' | 'stop' | 'rewind' {
  const to = playEnd(pb, duration);
  if (!(to > 0) || t < to - 0.05) return 'play';
  if (pb?.loop) return 'loop';
  return pb?.rewind ? 'rewind' : 'stop';
}

/** The Volume menu (DeckCraft: 낮게 25 %, 중간 50 %, 높게 100 %, 음소거). */
export const VOLUME_STEPS: [label: string, patch: Partial<MediaPlayback>][] = [
  ['낮게', { volume: 0.25, muted: undefined }], ['중간', { volume: 0.5, muted: undefined }], ['높게', { volume: undefined, muted: undefined }], ['음소거', { muted: true }],
];

/** Seconds for a Trim / Fade field, three decimals with trailing zeros dropped (DeckCraft ms_as_seconds). */
export function secondsText(s: number | undefined): string {
  const t = (Math.round((s ?? 0) * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
  return t || '0';
}

/** A Trim / Fade field back to seconds: blank, junk and negatives are 0, rounded to the millisecond. */
export function parseSeconds(text: string): number {
  const v = Number(text.trim());
  return Number.isFinite(v) && v > 0 ? Math.round(v * 1000) / 1000 : 0;
}

/** Playback settings without the defaults, so an object with none stores none. */
export function cleanPlayback(pb: MediaPlayback): MediaPlayback | undefined {
  const out = Object.fromEntries(Object.entries(pb).filter(([k, v]) => v !== undefined && v !== false && (v !== 0 || k === 'volume'))) as MediaPlayback;
  return Object.keys(out).length ? out : undefined;
}

/**
 * Whether a media object's frame (an audio icon, a video's picture) stays out of the slide show
 * (재생 › 쇼 동안 숨기기, DeckCraft `MediaClip::hidden_during_show`): audio set to hide stays hidden
 * even while it plays; a video set to hide shows while it plays.
 */
export const hiddenDuringShow = (kind: 'audio' | 'video', pb: MediaPlayback | undefined, playing: boolean) =>
  !!pb?.hideDuringShow && (kind === 'audio' || !playing);

/**
 * Videos of the open slide show that have started and not reached their end: playing, loading or paused
 * (DeckCraft `1509fd6e`: a paused video stays visible and can be clicked again; one not started yet or
 * played to its end stays hidden when set to 쇼 동안 숨기기). Each window keeps its own, filled by the
 * show's video objects, and read by the click targets (`actionAt`, `hoverAt`).
 */
export const activeShowVideos = new Set<string>();

/** Whether an object is a media frame the slide show keeps out of sight now (its `active` videos show). */
export function hiddenInShow(el: Pick<SlideElement, 'id' | 'kind' | 'playback'>, active: ReadonlySet<string> = activeShowVideos): boolean {
  if (el.kind !== 'audio' && el.kind !== 'video') return false;
  return hiddenDuringShow(el.kind, el.playback, el.kind === 'video' && active.has(el.id));
}

/** Media on a slide hidden when the slide is entered, before anything plays (DeckCraft `hidden_on_entry`). */
export const hiddenOnEntry = (slide: Pick<Slide, 'elements'>): string[] =>
  (slide.elements ?? []).filter((e) => hiddenInShow(e, new Set())).map((e) => e.id);

/**
 * A slide as the show enters it, for pictures of a slide that is not playing yet (발표자 보기's 다음 preview):
 * media set to 쇼 동안 숨기기 left out, so a hidden audio icon does not appear there (DeckCraft `68184a20`).
 */
export function slideAsEntered<S extends Pick<Slide, 'elements'>>(slide: S): S {
  const hidden = hiddenOnEntry(slide);
  return hidden.length ? { ...slide, elements: (slide.elements ?? []).filter((e) => !hidden.includes(e.id)) } : slide;
}

/** What the console's audio player is doing with the sound it was last told to play (`AppState.audio`, by its nonce). */
export interface AudioVoice {
  /** `AppState.audio.nonce` of the sound this is about. */
  nonce: number;
  /** Playing now (not paused, not ended). */
  playing: boolean;
  /** The clip's length in seconds (NaN or Infinity while unknown or streaming). */
  duration: number;
  /** The clip failed to load or play. */
  error?: boolean;
}

/**
 * The console's audio voice, kept by the always-mounted player (`AudioPlayer`) and read by the slide show's
 * automatic advance in the same window (DeckCraft `MediaHost::playing_slide_audio`, 7ee4e93a).
 */
export const showAudioVoice = {
  current: { nonce: -1, playing: false, duration: 0 } as AudioVoice,
  listeners: new Set<() => void>(),
  set(v: AudioVoice) {
    const c = this.current;
    if (c.nonce === v.nonce && c.playing === v.playing && c.duration === v.duration && !!c.error === !!v.error) return;
    this.current = v;
    for (const f of [...this.listeners]) f();
  },
  subscribe(f: () => void): () => void {
    this.listeners.add(f);
    return () => { this.listeners.delete(f); };
  },
};

/** The sound the console plays (`AppState.audio`). */
export interface ShowSound { mediaId: string | null; nonce: number; playback?: MediaPlayback; slideId?: string; loop?: boolean }

/**
 * Whether slide `slideId`'s own audio is still playing to an end it will reach (DeckCraft 7ee4e93a): an audio
 * object of that slide (not a transition sound, not one that plays across slides or loops), playing, with no
 * error and a known, finite length. Such audio holds the slide's 다음 시간 후 departure until it ends.
 */
export function slideAudioPlaying(sound: ShowSound, slideId: string | null | undefined, voice: AudioVoice): boolean {
  return !!sound.mediaId && !!slideId && sound.slideId === slideId && !sound.loop && !sound.playback?.loop && !sound.playback?.acrossSlides &&
    voice.nonce === sound.nonce && voice.playing && !voice.error && Number.isFinite(voice.duration) && voice.duration > 0;
}
