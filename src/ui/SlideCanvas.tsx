import { isFrontSlide } from '../domain/frontLayout';
import { OLE_NOTE } from '../domain/io/oleObjects';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject, type SyntheticEvent, type AnimationEvent as ReactAnimationEvent } from 'react';
import type { Background, ListStyle, Prop, Screen, Slide, SlideElement, TextDirection, TextRun, Theme, Timer, Transition } from '../domain/types';
import { lineRuns, slideLineRuns } from '../domain/richText';
import { drawnFamily } from '../domain/fonts';
import { BOLD_WEIGHT, REGULAR_WEIGHT } from '../domain/fontWeight';
import { morphFrame, morphPairs, smooth } from '../domain/morph';
import { DEFAULT_TAB, decimalAt, firstLineTabs, layoutTabLine, splitRunsAtTabs, wrappedLineStart } from '../domain/tabStops';
import { FRAME_PLACEHOLDERS, PLACEHOLDER_PROMPT } from '../domain/master';
import { warpGuides } from '../engine';
import { PICTURE_SLOT, PICTURE_SLOT_EM, alongPath, bandOfLine, fillGlyphs, polyD, warpChars, warpLines, warpPreset } from '../domain/textWarp';
import { BULLET_PICTURE_EM, bulletPictureOf, linePictureOf } from '../domain/pictureBullet';
import { INDENT_PX, alignCss, bulletCss, elementMarkers, lineHeightCss, listMarkers, paragraphIndent, writingCss } from '../domain/textFormat';
import { stripChords } from '../domain/lyrics';
import { CHURCH_LOGO_URL } from '../domain/defaults';
import { qrDataUrl } from '../domain/io/qr';
import { formatClock, timerValue } from '../domain/timers';
import { isDecoded, preloadImage, useMediaUrl, useNow, useReadyImage, useWidth } from './hooks';
import { mediaUrl, peekMediaUrl } from '../domain/media';
import { MotionLayer } from './MotionLayer';
import { usePictureColor } from './pictureColor';
import { AnimatedElements, FxTransition, ParagraphBuild, useTransitionProgress, type TransitionWatch } from './ShowEffects';
import { drawnBuild } from '../domain/showTransition';
import { drawnTransition, transitionClock, type TransitionClock } from '../domain/transitionClock';
import type { LiveBuild } from '../domain/animations';
import { shapeGeometry } from '../engine';
import { pictureOpacity, tileLayout } from '../domain/pictureBackground';
import { parseStopsCss, stopsCss } from '../domain/io/odpGeometry';
import { powerPointRamp } from '../domain/shapeEffects';
import { ChartElement, IconElement, InkElement, ShapeElement, TableElement, effectCss, effects, elementTransform, useEngineEpoch } from './EngineElements';

export { CANVAS_W, CANVAS_H } from '../domain/canvas';
import { CANVAS_W, CANVAS_H } from '../domain/canvas';
import { END_OF_SHOW, strokePath, type ShowStroke, type ShowZoom } from '../domain/showScreen';

/** 슬라이드 확대: the canvas scaled about the zoom point, kept inside the slide (after the canvas's own scale). */
export function zoomTransform(z: ShowZoom | null | undefined): string {
  if (!z || z.scale <= 1) return '';
  const hw = CANVAS_W / (2 * z.scale), hh = CANVAS_H / (2 * z.scale);
  const cx = Math.max(hw, Math.min(CANVAS_W - hw, z.x)), cy = Math.max(hh, Math.min(CANVAS_H - hh, z.y));
  return ` translate(${CANVAS_W / 2}px, ${CANVAS_H / 2}px) scale(${z.scale}) translate(${-cx}px, ${-cy}px)`;
}

/** Ink written in the slide show (pen and highlighter strokes). */
export function InkLayer({ strokes }: { strokes: ShowStroke[] }) {
  return (
    <svg className="layer show-ink" viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`} width={CANVAS_W} height={CANVAS_H} aria-hidden>
      {strokes.map((s, i) => <path key={i} d={strokePath(s.points)} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap={s.highlighter ? 'square' : 'round'} strokeLinejoin="round" opacity={s.highlighter ? 0.45 : 1} />)}
    </svg>
  );
}
import { pictureLookCss } from './pictureStyles';
import { formatDateField } from '../domain/insertTools';
import { patternPath } from '../domain/patterns';
import { activeShowVideos, atEnd, fadeGain, hiddenDuringShow, playStart, playVolume } from '../domain/mediaPlayback';
import { noteEditorVideo } from './ppt/mediaControl';
import { useAutoTextBoxes, useFontEpoch } from './textBoxLayout';
import { autoFitMode, drawnText } from '../domain/textFit';
import { elementTextStyle } from '../domain/textBoxLayout';
import { fitTextNode, type TextLayout } from '../domain/boundedTextLayout';
import { slideTextFrame } from '../domain/slideTextLayout';

export interface CanvasProps {
  slide: Slide | null;
  theme: Theme;
  background: Background | null;
  black?: boolean;
  /** 흰색 화면 (W), as PowerPoint's slide show. */
  white?: boolean;
  /** The black "슬라이드 쇼 마지막입니다" screen after the last slide. */
  ended?: boolean;
  /** Ink written on this slide in the show. */
  ink?: ShowStroke[];
  /** 슬라이드 확대: the part of the slide shown larger. */
  zoom?: ShowZoom | null;
  message?: string | null;
  props?: Prop[];
  timers?: Timer[];
  outputTimerId?: string | null;
  copyright?: string | null;
  transition?: Transition;
  /** A click finished the live slide's transition (LiveState.transitionFinished): stop drawing it. */
  transitionFinished?: boolean;
  /** When the live slide's transition ends counted from the key press (LiveState.transitionEnds, ms). */
  transitionEnds?: number | null;
  screen?: Screen;
  video?: { playing: boolean; restart: number; seek?: { t: number; n: number }; loop?: boolean };
  logo?: boolean;
  logoMediaId?: string | null;
  announcement?: { slide: Slide; theme: Theme } | null;
  messageScroll?: boolean;
  bgEffect?: { dim: number; blur: number } | null;
  /** Reports background-video position (operator preview transport bar). */
  onVideoTime?: (t: number, duration: number) => void;
  /** Live rendering: play video/camera and run transitions. Off for thumbnails. */
  animate?: boolean;
  /** 미디어 컨트롤 표시: in a show, pointing at the bottom of a video shows its play bar (DeckCraft's show media bar). */
  mediaControls?: boolean;
  /** Where the slide's object animations are; without it every object is simply shown. */
  build?: LiveBuild | null;
  /** The slide's number, for Insert › Slide Number and the footer. */
  number?: number;
  className?: string;
}

function VideoBg({ url, fit, loop, video, onTime }: { url: string; fit: string; loop: boolean; video?: CanvasProps['video']; onTime?: CanvasProps['onVideoTime'] }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && video?.seek) ref.current.currentTime = video.seek.t;
  }, [video?.seek?.n]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (video?.playing === false) v.pause();
    else v.play().catch(() => undefined);
  }, [video?.playing, url]);
  useEffect(() => {
    if (ref.current && video && video.restart > 0) ref.current.currentTime = 0;
  }, [video?.restart]);
  return (
    <video ref={ref} className="layer media" style={{ objectFit: fit as 'cover' }} src={url} autoPlay muted loop={video?.loop ?? loop} playsInline
      onTimeUpdate={onTime ? (e) => onTime(e.currentTarget.currentTime, e.currentTarget.duration || 0) : undefined} />
  );
}

function CameraBg({ deviceId, label, animate }: { deviceId: string; label: string; animate: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!animate || !navigator.mediaDevices) return;
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      .getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId }, width: 1920, height: 1080 } : true, audio: false })
      .then((s) => {
        stream = s;
        if (ref.current) ref.current.srcObject = s;
      })
      .catch((e: Error) => setError(e.message));
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [deviceId, animate]);
  if (!animate || error) return <div className="layer camera-placeholder">📷 {label}{error ? ` — ${error}` : ''}</div>;
  return <video ref={ref} className="layer media" autoPlay muted playsInline />;
}

/** Format Background › Pattern fill: the 8×8 preset tiled over the background colour. */
function PatternBg({ bg }: { bg: Extract<Background, { kind: 'pattern' }> }) {
  const id = `bgp-${bg.preset}`;
  return (
    <svg className="layer" width="100%" height="100%" preserveAspectRatio="none">
      <defs><pattern id={id} patternUnits="userSpaceOnUse" width="16" height="16"><rect width="16" height="16" fill={bg.bg} /><path d={patternPath(bg.preset, 2)} fill={bg.fg} /></pattern></defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Format Background › Tile picture as texture: the picture repeated at its scale and offset, optionally mirrored. */
function TiledPicture({ src, pic }: { src: string; pic: NonNullable<Extract<Background, { kind: 'media' }>['pic']> }) {
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const lay = nat ? tileLayout(pic, nat) : null;
  const [cell, setCell] = useState<string | null>(null);
  const mx = lay?.mirrorX, my = lay?.mirrorY;
  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.onload = () => { if (alive) setNat({ w: img.naturalWidth, h: img.naturalHeight }); };
    img.src = src;
    return () => { alive = false; };
  }, [src]);
  // A mirrored tile is the picture and its reflection drawn into one cell, which then repeats.
  useEffect(() => {
    if (!nat || (!mx && !my)) { setCell(null); return; }
    const sx = (pic.scaleX ?? 100) / 100, sy = (pic.scaleY ?? 100) / 100;
    const w = Math.max(1, Math.round(nat.w * sx)), h = Math.max(1, Math.round(nat.h * sy));
    if ((mx ? 2 * w : w) * (my ? 2 * h : h) > 64e6) { setCell(null); return; }
    let alive = true;
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      const c = document.createElement('canvas');
      c.width = mx ? 2 * w : w; c.height = my ? 2 * h : h;
      const g = c.getContext('2d');
      if (!g) return;
      for (const fx of mx ? [0, 1] : [0]) for (const fy of my ? [0, 1] : [0]) {
        g.save(); g.translate(fx ? 2 * w : 0, fy ? 2 * h : 0); g.scale(fx ? -1 : 1, fy ? -1 : 1);
        g.drawImage(img, 0, 0, w, h); g.restore();
      }
      setCell(c.toDataURL('image/jpeg', 0.92));
    };
    img.src = src;
    return () => { alive = false; };
  }, [nat, mx, my, src, pic.scaleX, pic.scaleY]);
  if (!lay) return null;
  return <div className="layer" style={{ backgroundImage: `url("${cell ?? src}")`, backgroundSize: `${lay.cellW}px ${lay.cellH}px`, backgroundPosition: lay.position, backgroundRepeat: 'repeat', opacity: pictureOpacity(pic) }} />;
}

/** A two-colour background gradient blended as PowerPoint blends it (see powerPointRamp); any other CSS as it is. */
const powerPointGradientCss = (css: string) => {
  const g = parseStopsCss(css);
  return g && g.stops.length === 2 ? stopsCss({ ...g, stops: powerPointRamp(g.stops) }) : css;
};

function BackgroundLayer({ background, animate, video, onTime }: { background: Background | null; animate: boolean; video?: CanvasProps['video']; onTime?: CanvasProps['onVideoTime'] }) {
  const url = useMediaUrl(background?.kind === 'media' ? background.mediaId : null);
  const imageSrc = background?.kind === 'image' ? assetUrl(background.url) : background?.kind === 'media' && background.mediaType === 'image' ? url : null;
  const ready = useReadyImage(imageSrc);
  // What was drawn last: kept on screen while the next picture is still loading, so a slide change never shows an empty frame.
  const held = useRef<ReactNode>(null);
  if (!background) {
    held.current = null;
    return null;
  }
  const fit = background.kind === 'color' || background.kind === 'gradient' || background.kind === 'camera' || background.kind === 'motion' || background.kind === 'pattern' ? undefined : background.fit ?? 'cover';
  let node: ReactNode = null;
  let pending = false;
  if (background.kind === 'color') node = <div className="layer" style={{ background: background.value }} />;
  else if (background.kind === 'pattern') node = <PatternBg bg={background} />;
  else if (background.kind === 'gradient') node = <div className="layer" style={{ backgroundImage: powerPointGradientCss(background.value) }} />;
  else if (background.kind === 'motion') node = <MotionLayer bg={background} animate={animate} />;
  else if (background.kind === 'camera') node = <CameraBg deviceId={background.deviceId} label={background.label} animate={animate} />;
  else if (background.kind === 'image' || background.mediaType === 'image') {
    pending = !ready;
    if (ready) node = background.pic?.tile ? <TiledPicture src={ready} pic={background.pic} /> : <img className="layer media" style={{ objectFit: fit, background: background.kind === 'image' ? '#fff' : undefined, opacity: background.kind === 'media' && background.transparency ? 1 - background.transparency : background.pic?.transparency ? pictureOpacity(background.pic) : undefined }} src={ready} alt="" decoding="sync" />;
  } else if (url) {
    node = animate
      ? <VideoBg url={url} fit={fit!} loop={background.loop !== false} video={video} onTime={onTime} />
      : <video className="layer media" style={{ objectFit: fit }} src={url} muted preload="metadata" />;
  } else pending = background.kind === 'media';
  if (pending) return held.current;
  held.current = node;
  return node;
}

/** Timers available to dynamic text ({timer:Name}) inside slides. */
const TimersContext = createContext<Timer[]>([]);

const TOKEN = /\{(time|date|date:[a-z]+\d+|slide|timer:[^}]+)\}/;

/** Replace {time}, {date} and {timer:Name} with live values. */
function DynamicText({ text }: { text: string }) {
  const timers = useContext(TimersContext);
  const slideNumber = useContext(SlideNumberContext);
  const now = useNow(500);
  const out = text.replace(new RegExp(TOKEN.source, 'g'), (_, tok: string) => {
    if (tok === 'time') return new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (tok === 'date') return new Date(now).toLocaleDateString();
    if (tok.startsWith('date:')) return formatDateField(tok.slice(5), new Date(now));
    if (tok === 'slide') return String(slideNumber ?? '#');
    const name = tok.slice(6).trim().toLowerCase();
    const t = timers.find((x) => x.name.toLowerCase() === name || x.id === name);
    return t ? formatClock(timerValue(t, now)) : '--:--';
  });
  return <>{out}</>;
}

export function textStyle(theme: Theme): CSSProperties {
  const glow = theme.glowColor ? `0 0 18px ${theme.glowColor}, 0 0 36px ${theme.glowColor}` : '';
  const shadow = theme.shadow ? '0 4px 18px rgba(0,0,0,.85), 0 2px 4px rgba(0,0,0,.9)' : '';
  const effects: CSSProperties = {};
  if (theme.strokeWidth && theme.strokeColor) {
    effects.WebkitTextStroke = `${theme.strokeWidth}px ${theme.strokeColor}`;
    effects.paintOrder = 'stroke fill';
  }
  if (theme.gradient) {
    effects.backgroundImage = theme.gradient;
    effects.WebkitBackgroundClip = 'text';
    effects.backgroundClip = 'text';
  }
  return {
    ...effects,
    fontFamily: drawnFamily(theme.fontFamily),
    fontSize: theme.fontSize,
    fontWeight: theme.fontWeight,
    color: theme.color,
    ...alignCss(theme.align),
    lineHeight: theme.lineHeight,
    textTransform: theme.uppercase ? 'uppercase' : 'none',
    fontStyle: theme.italic ? 'italic' : undefined,
    textDecoration: decoration(theme),
    letterSpacing: theme.letterSpacing || undefined,
    ...columnsAndDirection(theme),
    textShadow: [glow, theme.gradient ? '' : shadow].filter(Boolean).join(', ') || 'none',
    ...(theme.gradient ? { color: 'transparent' } : {}),
  };
}

/** 밑줄 and 취소선 together. */
const decoration = (f: { underline?: boolean; strike?: boolean }) => [f.underline && 'underline', f.strike && 'line-through'].filter(Boolean).join(' ') || undefined;

/** 단 (columns) and 텍스트 방향 (vertical text). */
const columnsAndDirection = (f: { columns?: number; vertical?: boolean; direction?: TextDirection }): CSSProperties => ({
  ...(f.columns && f.columns > 1 ? { columnCount: f.columns, columnGap: '1.2em', display: 'block' } : {}),
  ...writingCss(f),
});

/** A line with its bullet / number and its highlight. */
function ListLine({ marker, highlight, picture, hang, markerStyle, children }: { marker: string | null; highlight?: string; picture?: string; /** Hanging indent (px): the marker takes this much room, so the text lines up with the wrapped lines. */ hang?: number; /** The bullet's own typeface, size and colour (imported). */ markerStyle?: CSSProperties; children: ReactNode }) {
  if (marker && picture) return <><span className="list-marker list-picture" style={{ backgroundImage: `url("${picture}")` }} />{highlight ? <span style={{ background: highlight, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{children}</span> : children}</>;
  const body = highlight ? <span style={{ background: highlight, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{children}</span> : children;
  return marker ? <><span className="list-marker" style={hang || markerStyle ? { ...(hang ? { minWidth: hang, marginRight: 0, boxSizing: 'border-box', paddingRight: '.2em' } : {}), ...markerStyle } : undefined}>{marker}</span>{body}</> : <>{body}</>;
}

/** Lines wrapped in **…** render bold (prayer topic titles); bullets / numbering and highlight as the slide sets. */
function Lines({ text, list, picture, highlight, runs }: { text: string; list?: ListStyle; picture?: string; highlight?: string; runs?: (TextRun[] | null)[] }) {
  const lines = stripChords(text).split('\n');
  const markers = listMarkers(lines, list);
  return (
    <>
      {lines.map((line, i) => {
        const bold = /^\*\*(.+)\*\*$/.exec(line);
        const content = bold ? bold[1] : line;
        // Runs only stand for a line they still spell once chords are taken out.
        const own = runs?.[i] && runs[i]!.map((r) => r.text).join('') === line ? runs[i] : null;
        const body = own ? own.map((r, k) => <RunSpan key={k} r={r} />) : TOKEN.test(content) ? <DynamicText text={content} /> : content || '\u00a0';
        return <div key={i}><ListLine marker={markers[i]} picture={picture} highlight={line.trim() ? highlight : undefined}>{bold ? <strong style={{ fontWeight: 800 }}>{body}</strong> : body}</ListLine></div>;
      })}
    </>
  );
}

const V_ALIGN = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;
const H_ALIGN = { left: 'flex-start', center: 'center', right: 'flex-end', justify: 'stretch', distributed: 'stretch', justLow: 'stretch' } as const;

/** Drawn for a slide show (output, reading view) rather than in the editor: media play by their settings. */
export const ShowContext = createContext(false);
/** Whether the show draws media controls on videos (슬라이드 쇼 › 미디어 컨트롤 표시). */
export const MediaControlsContext = createContext(false);
export const SlideNumberContext = createContext<number | undefined>(undefined);

/** Insert › Header & Footer: date (left), footer text (centre), slide number (right). */
function FooterLayer({ slide, theme }: { slide: Slide; theme: Theme }) {
  const n = useContext(SlideNumberContext);
  const f = slide.footer;
  if (!f || (!f.date && !f.slideNumber && !f.text)) return null;
  // Header & Footer › Don't show on title slide.
  // (the title slide is the first one, where a deck's title sits)
  if (f.hideOnTitle && n === 1) return null;
  const date = f.date === true ? (f.dateFormat ? formatDateField(f.dateFormat, new Date()) : new Date().toLocaleDateString('ko-KR')) : typeof f.date === 'string' ? f.date : '';
  const style: CSSProperties = { position: 'absolute', bottom: 28, fontSize: 30, color: theme.color, opacity: 0.85, fontFamily: drawnFamily(theme.fontFamily), whiteSpace: 'nowrap' };
  return (
    <div className="footer-layer">
      {date && <div style={{ ...style, left: 48 }}>{date}</div>}
      {f.text && <div style={{ ...style, left: '50%', transform: 'translateX(-50%)' }}>{f.text}</div>}
      {f.slideNumber && <div style={{ ...style, right: 48 }}>{n ?? '#'}</div>}
    </div>
  );
}

const PICTURE_STYLES: Record<string, CSSProperties> = {
  simpleFrame: { border: '12px solid #fff', boxSizing: 'border-box', boxShadow: '0 4px 10px rgba(0,0,0,.35)' },
  thickMatte: { border: '26px solid #1a1a1a', boxSizing: 'border-box', boxShadow: '0 6px 16px rgba(0,0,0,.45)' },
  polaroid: { borderStyle: 'solid', borderColor: '#fff', borderWidth: '14px 14px 52px', boxSizing: 'border-box', boxShadow: '0 6px 16px rgba(0,0,0,.4)' },
  shadowRect: { boxShadow: '10px 12px 24px rgba(0,0,0,.6)' },
  rounded: { borderRadius: '12%' },
  oval: { borderRadius: '50%' },
  softEdge: { WebkitMaskImage: 'radial-gradient(ellipse at center, #000 55%, transparent 75%)' },
  reflected: { borderRadius: 8, WebkitBoxReflect: 'below 4px linear-gradient(transparent 60%, rgba(255,255,255,.35))' },
  tilted: { transform: 'perspective(1000px) rotateY(-14deg)', boxShadow: '12px 10px 20px rgba(0,0,0,.45)' },
  beveled: { boxShadow: 'inset 4px 4px 8px rgba(255,255,255,.5), inset -4px -4px 8px rgba(0,0,0,.45), 0 4px 12px rgba(0,0,0,.4)' },
};
/** Picture Format › Picture Styles from earlier versions (still drawn; the gallery offers DeckCraft's 24, see pictureStyles). */
export const PICTURE_STYLE_IDS = Object.keys(PICTURE_STYLES);
const pictureStyleCss = (id: string | undefined, w?: number, h?: number): CSSProperties => (id ? pictureLookCss(id, w, h) ?? PICTURE_STYLES[id] ?? {} : {});
/** Picture Border › Dashes as a CSS outline style. */
const OUTLINE_DASH: Record<string, string> = { sysDot: 'dotted', dot: 'dotted', sysDash: 'dashed', dash: 'dashed', dashDot: 'dashed', lgDash: 'dashed', lgDashDot: 'dashed', lgDashDotDot: 'dashed' };

/** A paused animated GIF: its first frame, drawn once into a canvas (an <img> always animates). */
function StillPicture({ el, url, box }: { el: SlideElement; url: string; box: CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const c = ref.current;
      if (!c) return;
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')?.drawImage(img, 0, 0);
    };
    img.src = url;
  }, [url]);
  return <canvas ref={ref} aria-label={el.alt ?? ''} style={{ ...box, ...pictureStyleCss(el.pictureStyle, el.w, el.h), objectFit: el.fit ?? 'contain' }} />;
}

/** A video object: in a slide show it follows its playback settings (trim, fades, loop, rewind, volume, sound, hide, full screen). */
function VideoObject({ el, url, style, live }: { el: SlideElement; url: string; style: CSSProperties; live: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const pb = el.playback ?? {};
  const [playing, setPlaying] = useState(false);
  // Started and not played to its end: playing, loading or paused. 쇼 동안 숨기기 hides a video only
  // before it starts and after it ends, so a paused one stays visible and clickable (DeckCraft `1509fd6e`).
  const [started, setStartedState] = useState(false);
  const setStarted = (on: boolean) => {
    setStartedState(on);
    if (on && live) activeShowVideos.add(el.id); else activeShowVideos.delete(el.id);
  };
  useEffect(() => () => { activeShowVideos.delete(el.id); }, [el.id]);
  const [gain, setGain] = useState(1);
  // Stopped (or never played): the next Play starts from the trimmed start, not the poster frame.
  const fresh = useRef(true);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    setStarted(false);
    fresh.current = true;
    v.volume = playVolume(pb, v.currentTime, v.duration || 0);
    v.currentTime = live ? playStart(pb) : pb.poster ?? playStart(pb);
    if (!live) { v.pause(); return; }
    if (pb.autoplay !== false) v.play().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, url, pb.start, pb.end, pb.loop, pb.volume, pb.autoplay, pb.poster]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let raf = 0;
    const tick = () => {
      const d = v.duration || 0;
      v.volume = playVolume(pb, v.currentTime, d);
      setGain(pb.fadeIn || pb.fadeOut ? fadeGain(v.currentTime, pb, d) : 1);
      const end = atEnd(v.currentTime, pb, d);
      if (end === 'loop') v.currentTime = playStart(pb);
      else if (end !== 'play') { v.pause(); setStarted(false); if (end === 'rewind') v.currentTime = pb.poster ?? playStart(pb); }
      // Animations › Trigger › On Bookmark: tell the show how far the clip has played.
      if (live && pb.bookmarks?.length) window.dispatchEvent(new CustomEvent('lightcast-mediatime', { detail: { id: el.id, t: v.currentTime, marks: pb.bookmarks } }));
      if (!v.paused) raf = requestAnimationFrame(tick);
    };
    const onPlay = () => { setPlaying(true); setStarted(true); fresh.current = false; if (!live) noteEditorVideo(el.id, true); raf = requestAnimationFrame(tick); };
    const onPause = () => { setPlaying(false); if (!live) noteEditorVideo(el.id, false); cancelAnimationFrame(raf); };
    const onEnded = () => setStarted(false);
    // Action › Play Media and the Playback tab's Play / Pause reach the video by its id.
    const onCmd = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; action: 'toggle' | 'play' | 'pause' | 'stop' }>).detail;
      if (d?.id !== el.id) return;
      // The editor stops its own playback when the slide or selection changes (DeckCraft 9010ac38):
      // back to the poster frame, and Play starts it over. A slide show's video is not stopped so.
      if (d.action === 'stop') { if (!live) { v.pause(); v.currentTime = pb.poster ?? playStart(pb); fresh.current = true; } return; }
      if (d.action === 'pause' || (d.action === 'toggle' && !v.paused)) v.pause();
      else { if ((!live && fresh.current) || atEnd(v.currentTime, pb, v.duration || 0) !== 'play' || v.currentTime < playStart(pb)) v.currentTime = playStart(pb); fresh.current = false; v.play().catch(() => undefined); }
    };
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('ended', onEnded);
    window.addEventListener('lightcast-media', onCmd);
    return () => { cancelAnimationFrame(raf); if (!live) noteEditorVideo(el.id, false); v.removeEventListener('play', onPlay); v.removeEventListener('pause', onPause); v.removeEventListener('ended', onEnded); window.removeEventListener('lightcast-media', onCmd); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, el.id, live, pb.start, pb.end, pb.loop, pb.rewind, pb.fadeIn, pb.fadeOut, pb.volume, pb.muted, pb.poster]);
  const full = live && playing && pb.fullScreen ? { left: 0, top: 0, width: CANVAS_W, height: CANVAS_H, transform: 'none', zIndex: 5, background: '#000' } : {};
  const concealed = live && hiddenDuringShow('video', pb, started);
  const hidden = concealed ? { visibility: 'hidden' as const } : {};
  const faded = gain < 1 ? { opacity: ((style.opacity as number | undefined) ?? 1) * gain } : {};
  // Insert › Action › Play Media: a click (or pointing) at the object in the output window starts and pauses it.
  useEffect(() => {
    const on = (e: Event) => {
      const v = ref.current;
      if (!v || (e as CustomEvent<{ id?: string }>).detail?.id !== el.id) return;
      if (v.paused) v.play().catch(() => undefined); else v.pause();
    };
    window.addEventListener('lightcast:media', on);
    return () => window.removeEventListener('lightcast:media', on);
  }, [el.id]);
  // A hidden video has no play bar to point at (DeckCraft `9bfb5852`).
  const controls = useContext(MediaControlsContext) && live && !pb.fullScreen && !concealed;
  // Output windows play without sound unless the video's sound is turned on (the room hears one copy).
  const video = <video ref={ref} src={url} style={{ ...style, objectFit: el.fit ?? 'cover', ...faded, ...full, ...hidden }} muted={live && pb.muted !== false} playsInline preload="metadata" />;
  return controls ? <>{video}<MediaBar el={el} video={ref} playing={playing} /></> : video;
}

/** The show's media bar along the bottom of a video: play / pause, a seek bar and the time. Shown while pointed at. */
function MediaBar({ el, video, playing }: { el: SlideElement; video: RefObject<HTMLVideoElement | null>; playing: boolean }) {
  const [t, setT] = useState(0);
  const [d, setD] = useState(0);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const on = () => { setT(v.currentTime); setD(Number.isFinite(v.duration) ? v.duration : 0); };
    on();
    v.addEventListener('timeupdate', on);
    v.addEventListener('loadedmetadata', on);
    return () => { v.removeEventListener('timeupdate', on); v.removeEventListener('loadedmetadata', on); };
  }, [video]);
  const h = Math.min(64, Math.max(36, el.h * 0.12));
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  return (
    <div className="show-media-bar" style={{ left: el.x, top: el.y + el.h - h, width: el.w, height: h, fontSize: h * 0.42 }} onPointerDown={stop} onClick={stop} onDoubleClick={stop} data-media-bar>
      <button type="button" aria-label={playing ? '일시 중지' : '재생'} onClick={() => { const v = video.current; if (v) { if (v.paused) v.play().catch(() => undefined); else v.pause(); } }}>{playing ? '❚❚' : '▶'}</button>
      <input type="range" aria-label="재생 위치" min={0} max={d || 0} step={0.1} value={Math.min(t, d || 0)} onChange={(e) => { const v = video.current; if (v) v.currentTime = Number(e.target.value); }} />
      <span className="show-media-time">{mediaClock(t)}</span>
    </div>
  );
}

/** Whether an audio object shows the speaker: when it has no picture of its own, or its picture can't be drawn (DeckCraft 4cacee79, 8242e410). */
export const audioShowsSpeaker = (pictureUrl: string | null | undefined, failed: boolean) => !pictureUrl || failed;

/** An audio object: its own picture (the icon a .pptx stores with the sound) alone, else the speaker. */
export function AudioFace({ el, style, url, onFail }: { el: SlideElement; style: CSSProperties; url: string | null; onFail?: () => void }) {
  if (url) return <div style={style} className="audio-object" title={el.name ?? '오디오'}><img src={url} alt={el.alt ?? ''} decoding="sync" onError={onFail} style={{ width: '100%', height: '100%', objectFit: 'fill', display: 'block' }} /></div>;
  return <div style={style} className="audio-object" title={el.name ?? '오디오'}><svg viewBox="0 0 48 48" width="100%" height="100%"><circle cx="24" cy="24" r="22" fill="rgba(0,0,0,.45)" stroke="#fff" strokeWidth="2" /><path d="M12 19h7l9-8v26l-9-8h-7z" fill="#fff" /><path d="M32 17c3 3 3 11 0 14M35 13c5 5 5 17 0 22" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" /></svg></div>;
}

function AudioObject({ el, style }: { el: SlideElement; style: CSSProperties }) {
  const url = useMediaUrl(el.audioPicture ?? null);
  const [failed, setFailed] = useState<string | null>(null);
  return <AudioFace el={el} style={style} url={audioShowsSpeaker(url, failed === url) ? null : url} onFail={() => setFailed(url)} />;
}

/** m:ss of a play position. */
export const mediaClock = (s: number) => { const n = Math.max(0, Math.floor(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
/** One free-positioned object from the slide editor. */
export function ElementView({ el }: { el: SlideElement }) {
  const plainUrl = useMediaUrl(el.kind === 'image' ? el.mediaId : null);
  // The picture's own colour changes (grayscale, recolour, transparent colour …), worked as PowerPoint draws them.
  const url = usePictureColor(plainUrl, el.kind === 'image' ? el.pictureColor : undefined);
  const videoUrl = useMediaUrl(el.kind === 'video' ? el.mediaId : null);
  const box: CSSProperties = {
    position: 'absolute', left: el.x, top: el.y, width: el.w, height: el.h, opacity: el.opacity ?? 1,
    transform: elementTransform(el), filter: effects(el), ...effectCss(el),
  };
  const show = useContext(ShowContext);
  if (el.hidden) return null;
  // An empty layout placeholder: its prompt while editing, nothing in the slide show.
  if (el.placeholder && (el.placeholder in FRAME_PLACEHOLDERS || !el.text)) {
    if (show) return null;
    return (
      <div className={`placeholder-prompt ${el.placeholder}`} style={{ ...box, fontSize: el.placeholder === 'title' ? Math.min(el.fontSize ?? 64, 64) : Math.min(el.fontSize ?? 48, 44), textAlign: el.align === 'distributed' || el.align === 'justLow' ? 'justify' : el.align ?? 'left', justifyContent: el.placeholder in FRAME_PLACEHOLDERS || el.align === 'center' ? 'center' : 'flex-start', alignItems: el.vAlign === 'top' ? 'flex-start' : 'center' }}>
        <span>{FRAME_PLACEHOLDERS[el.placeholder] ? `${FRAME_PLACEHOLDERS[el.placeholder]} ` : ''}{PLACEHOLDER_PROMPT[el.placeholder]}</span>
      </div>
    );
  }
  // While a picture is still loading nothing is drawn (a placeholder box would flash); the slide waits for it, see useReadySlide.
  if (el.kind === 'image') {
    if (!url) return null;
    if (el.gifPaused) return <StillPicture el={el} url={url} box={box} />;
    const mask = el.maskShape ? shapeGeometry(el.maskShape, el.w, el.h)?.paths.map((q) => q.d).join(' ') : undefined;
    const style = { ...box, ...pictureStyleCss(el.pictureStyle, el.w, el.h), ...(el.stroke ? { outline: `${el.strokeWidth ?? 6}px ${OUTLINE_DASH[el.dash ?? ''] ?? 'solid'} ${el.stroke}`, outlineOffset: -(el.strokeWidth ?? 6) / 2 } : {}), ...(mask ? { clipPath: `path('${mask}')` } : {}) };
    const c = el.crop;
    // An embedded OLE object (Excel, Word…): drawn as its preview picture, with a note that only PowerPoint opens it.
    if (el.ole) return <>
      <img src={url} alt={el.alt ?? ''} decoding="sync" title={OLE_NOTE} style={{ ...style, objectFit: el.fit ?? 'fill' }} />
      {!show && <div className="ole-badge" title={OLE_NOTE} style={{ position: 'absolute', left: el.x, top: el.y, transform: elementTransform(el), pointerEvents: 'none', background: '#fff8e1', color: '#33691e', border: '2px solid #f9a825', fontSize: 22, lineHeight: 1.2, padding: '2px 8px', borderRadius: 4 }}>OLE · PowerPoint에서만 열림</div>}
    </>;
    // The picture's own colour (Grayscale, Brightness / Contrast) goes on the picture, ahead of the box's shadow filter.
    const tone = el.pictureFilter ? { filter: [el.pictureFilter, style.filter].filter(Boolean).join(' ') } : null;
    if (!c || c.every((v) => !v)) return <img src={url} alt={el.alt ?? ''} decoding="sync" style={{ ...style, ...tone, objectFit: el.fit ?? 'contain' }} />;
    // Cropped: the picture stretched so its kept part fills the box.
    const fw = Math.max(0.01, 1 - c[0] - c[2]), fh = Math.max(0.01, 1 - c[1] - c[3]);
    return (
      <div style={{ ...style, overflow: 'hidden' }}>
        <img src={url} alt={el.alt ?? ''} decoding="sync" style={{ position: 'absolute', left: -(c[0] / fw) * el.w, top: -(c[1] / fh) * el.h, width: el.w / fw, height: el.h / fh, objectFit: 'fill', maxWidth: 'none', ...(el.pictureFilter ? { filter: el.pictureFilter } : {}) }} />
      </div>
    );
  }
  if (el.kind === 'video') return videoUrl ? <VideoObject el={el} url={videoUrl} style={box} live={show} /> : <div style={{ ...box, outline: '2px dashed #555' }} />;
  // An audio icon set to hide stays hidden while it plays (its sound comes from the show's player).
  if (el.kind === 'audio') return show && hiddenDuringShow('audio', el.playback, true) ? null : <AudioObject el={el} style={box} />;
  if (el.kind === 'zoom') return el.zoomOf ? <div style={{ ...box, outline: '2px solid rgba(255,255,255,.6)' }} className="zoom-object"><SlideCanvas slide={el.zoomOf.slide} theme={el.zoomOf.theme} background={el.zoomOf.background} /></div> : <div style={{ ...box, outline: '2px dashed #888' }} />;
  if (el.kind === 'camera') return <div style={box}><CameraBg deviceId={el.deviceId ?? ''} label="Camera" animate /></div>;
  if (el.kind === 'qr') return el.link ? <img className="qr-object" src={qrDataUrl(el.link)} alt={el.link} title={el.link} style={box} /> : <div className="qr-object empty" style={box}>QR</div>;
  if (el.kind === 'shape') {
    // Preset shapes (and anything rotated, flipped, dashed, gradient-filled or carrying text) are drawn
    // by the engine; a plain box or circle from an older slide stays the div it always was.
    if (el.shape || el.path || el.text || el.gradient || el.dash || el.flipH || el.flipV || el.dropShadow || el.glow || el.strokeWidth) return <ShapeElement el={el} />;
    return <div style={{ ...box, background: el.fill ?? '#ffffff', borderRadius: el.ellipse ? '50%' : el.radius ?? 0, border: el.stroke ? `4px solid ${el.stroke}` : undefined }} />;
  }
  if (el.kind === 'table') return <TableElement el={el} />;
  if (el.kind === 'chart') return <ChartElement el={el} />;
  if (el.kind === 'icon') return <IconElement el={el} />;
  if (el.kind === 'ink') return <InkElement el={el} />;
  return <TextElement el={el} box={box} />;
}

export { runStyle } from './runStyle';
import { runStyle, runText, linkColorFor } from './runStyle';
import { LinkBoxContext, RunChars, RunSpan, linkInkOf } from './RunSpan';
import { linkBackground } from '../domain/linkInk';

/** Home › Paragraph › Tabs: a line whose tabs go to the box's tab stops (domain/tabStops). */
function TabbedLine({ el, runs, size, line, wrapAt }: { el: SlideElement; runs: TextRun[]; size: number; line: ReturnType<typeof firstLineTabs>; wrapAt?: number }) {
  const segs = splitRunsAtTabs(runs);
  const linkBox = useContext(LinkBoxContext);
  const font = (r?: TextRun) => `${(r?.italic ?? el.italic) ? 'italic ' : ''}${(r?.bold ?? el.bold) ? BOLD_WEIGHT : REGULAR_WEIGHT} ${r?.fontSize ?? size}px ${drawnFamily(r?.fontFamily ?? el.fontFamily) ?? 'Inter, "Noto Sans KR", sans-serif'}`;
  const measured = segs.map((seg) => {
    const ws = seg.map((r) => glyphWidths([...r.text], font(r)).reduce((a, b) => a + b, 0));
    const text = seg.map((r) => r.text).join('');
    const dot = decimalAt(text);
    let dec = 0, n = 0;
    seg.forEach((r, k) => { const take = Math.max(0, Math.min(r.text.length, dot - n)); dec += take === r.text.length ? ws[k] : glyphWidths([...r.text.slice(0, take)], font(r)).reduce((a, b) => a + b, 0); n += r.text.length; });
    // Its width without trailing spaces, for whether a tab and its text move to a new line.
    let vis = ws.reduce((a, b) => a + b, 0);
    for (let k = seg.length - 1; k >= 0; k--) {
      const r = seg[k], kept = r.text.replace(/\s+$/u, '');
      if (kept.length === r.text.length) break;
      vis -= ws[k] - (kept ? glyphWidths([...kept], font(r)).reduce((a, b) => a + b, 0) : 0);
      if (kept) break;
    }
    return { w: ws.reduce((a, b) => a + b, 0), dec, vis: Math.max(0, vis) };
  });
  // Measured from where the first line starts, with its hanging-indent stop and the right edge; a tab
  // whose aligned text does not fit what is left of the line starts the next line (DeckCraft #1663).
  const { gaps, breaks } = layoutTabLine(line.start, measured, el.tabStops ?? [], el.defaultTab ?? DEFAULT_TAB, line, wrapAt);
  return <>{segs.map((seg, i) => (
    <span key={i}>
      {i > 0 && breaks[i - 1] && <br />}
      {i > 0 && <span style={{ display: 'inline-block', width: gaps[i - 1] }} />}
      {seg.map((r, k) => { const ink = linkInkOf(r, linkBox); return <span key={k} style={ink ? { ...runStyle(r), color: ink } : runStyle(r)}><RunChars r={r} text={r.text} /></span>; })}
    </span>
  ))}</>;
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Advance widths of a line's characters in a font (canvas text metrics). */
function glyphWidths(chars: string[], font: string): number[] {
  measureCtx ??= typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  if (!measureCtx) return chars.map(() => 1);
  measureCtx.font = font;
  return chars.map((c) => measureCtx!.measureText(c).width);
}

/** WordArt › Transform: the text laid on DeckCraft's warp guides (see domain/textWarp). */
function WarpText({ el, box }: { el: SlideElement; box: CSSProperties }) {
  useEngineEpoch();
  const id = `warp-${el.id}`;
  const bands = warpGuides(warpPreset(el.warp!), el.w, el.h);
  const size = el.fontSize ?? 64;
  const family = drawnFamily(el.fontFamily) ?? 'Inter, "Noto Sans KR", sans-serif';
  const weight = el.weight ?? (el.bold ? BOLD_WEIGHT : REGULAR_WEIGHT);
  const font = `${el.italic ? 'italic ' : ''}${weight} ${size}px ${family}`;
  const lines = warpLines(el);
  const paint = {
    fill: el.color ?? '#fff', stroke: el.textOutline?.color, strokeWidth: el.textOutline?.width, paintOrder: 'stroke' as const,
    opacity: el.textTransparency ? 1 - el.textTransparency : undefined, fontFamily: family, fontWeight: weight, fontStyle: el.italic ? 'italic' : undefined,
  };
  // A picture bullet (DeckCraft e22a615b): its picture in the slot it holds among the line's glyphs, 0.8em high.
  const picH = size * BULLET_PICTURE_EM;
  const picture = (href: string, key: string, transform: string, x: number, y: number, k = 1) => (
    <image key={key} href={href} transform={transform} x={x} y={y} width={picH * k} height={picH * k} preserveAspectRatio="xMidYMid meet" opacity={paint.opacity} />
  );
  const widthsOf = (chars: string[]) => glyphWidths(chars, font).map((w, i) => (chars[i] === PICTURE_SLOT ? size * PICTURE_SLOT_EM : w));
  const content: ReactNode[] = [];
  (bands ?? []).forEach((band, bi) => {
    const mine = lines.map((l, i) => ({ l, i })).filter(({ i }) => bandOfLine(i, lines.length, (bands ?? []).length) === bi);
    if (!mine.length) return;
    if (band.kind === 'fill') {
      // One slot per picture line, the first glyph of its line: the n-th slot is the n-th picture line's.
      const pictures = mine.flatMap(({ l }) => (l.picture ? [l.picture] : []));
      let slot = 0;
      const glyphs = fillGlyphs(band, mine.map(({ l }) => { const chars = warpChars(l); return { chars, widths: widthsOf(chars) }; }), size);
      glyphs.forEach((g, k) => {
        if (g.ch !== PICTURE_SLOT) { content.push(<text key={`${bi}-${k}`} transform={`matrix(${g.matrix.join(' ')})`} y={size * 0.8} fontSize={size} {...paint}>{g.ch}</text>); return; }
        const href = pictures[slot++];
        if (href) content.push(picture(href, `${bi}-${k}`, `matrix(${g.matrix.join(' ')})`, 0, size * 0.05));
      });
    } else {
      const pid = `${id}-${bi}`;
      const len = band.path.reduce((acc, p, i, all) => acc + (i ? Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0), 0);
      content.push(<path key={pid} id={pid} d={polyD(band.path, band.closed)} fill="none" />);
      mine.forEach(({ l }, j) => {
        const chars = warpChars(l);
        const w = widthsOf(chars).reduce((a, b) => a + b, 0);
        const k = w > len && w > 0 ? len / w : 1;
        // Lines stack away from the guide: earlier lines outwards for arch up and circle, later ones for arch down.
        const off = band.anchor === 'first' ? j : band.anchor === 'last' ? j - (mine.length - 1) : j - (mine.length - 1) / 2;
        const dy = off * size * 1.1 * k;
        if (!l.picture) {
          content.push(
            <text key={`${pid}-${j}`} fontSize={size * k} dy={dy} textAnchor="middle" {...paint}>
              <textPath href={`#${pid}`} startOffset="50%">{chars.join('')}</textPath>
            </text>,
          );
          return;
        }
        // The text starts after the picture's slot; the picture stands on the guide where the line begins.
        const start = Math.max(0, (len - w * k) / 2), slot = size * PICTURE_SLOT_EM * k;
        const { p, angle } = alongPath(band.path, start + (picH * k) / 2);
        content.push(picture(l.picture, `${pid}-${j}-pic`, `translate(${p[0]} ${p[1]}) rotate(${(angle * 180) / Math.PI})`, -(picH * k) / 2, dy - size * 0.75 * k, k));
        content.push(
          <text key={`${pid}-${j}`} fontSize={size * k} dy={dy} textAnchor="start" {...paint}>
            <textPath href={`#${pid}`} startOffset={start + slot}>{l.text}</textPath>
          </text>,
        );
      });
    }
  });
  return (
    <svg data-warp-text={el.id} style={{ ...box, left: el.x, top: el.y, width: el.w, height: el.h, overflow: 'visible', ...elementTextStyle(el) }} viewBox={`0 0 ${Math.max(1, el.w)} ${Math.max(1, el.h)}`}
      aria-label={el.text} filter={el.shadow ? undefined : undefined}>
      <g style={{ filter: el.shadow ? 'drop-shadow(0 3px 6px rgba(0,0,0,.8))' : undefined }}>{content}</g>
    </svg>
  );
}

/** A hanging first line (negative first-line indent) of paragraph `i`, as a positive px width, or 0. */
const hangOf = (el: SlideElement, i: number) => Math.max(0, -(el.paragraphs?.[i]?.firstIndent ?? el.firstIndent ?? 0));

function TextElement({ el: stored, box }: { el: SlideElement; box: CSSProperties }) {
  // Shrink text on overflow: drawn at its fontScale, the stored sizes unchanged.
  const el = drawnText(stored);
  // Built by paragraph (Effect Options › 단락별로): every line its own element, so it can animate alone.
  const byPara = useContext(ParagraphBuild);
  if (el.warp && el.text) return <WarpText el={el} box={box} />;
  const base = el.fontSize ?? 64;
  const lines = el.paragraphs ? el.paragraphs.map((p) => p.text) : (el.text ?? '').split('\n');
  const { markers, levels } = elementMarkers(el);
  const perPara = !!el.paragraphs?.some((p) => p.list !== undefined || p.level || p.marginLeft !== undefined || p.firstIndent !== undefined || p.spaceBefore || p.spaceAfter || p.lineHeight);
  const runs = lineRuns(el);
  // A line with tabs is laid out by tabStops.ts when the box has stops of its own or the line is a
  // hanging first line (its first tab goes to the margin, DeckCraft 87af3184); otherwise CSS tab-size.
  const tabLine = (text: string, i: number) => (text.includes('\t') ? firstLineTabs(el, i, !!markers[i], levels[i] ?? 0) : null);
  const tabbedAt = (text: string, i: number) => { const t = tabLine(text, i); return !!t && (!!el.tabStops?.length || t.hang !== undefined); };
  const tabbed = lines.some((l, i) => tabbedAt(l, i));
  const styled = !!(el.list || perPara || el.highlight || runs.some(Boolean) || tabbed) || byPara;
  const lineBody = (text: string, i: number) => (
    <ListLine marker={markers[i]} picture={linePictureOf(el, i)} hang={hangOf(el, i)} highlight={text.trim() ? el.highlight : undefined} markerStyle={markers[i] ? bulletCss(el.paragraphs?.[i]?.bulletStyle ?? el.bulletStyle, runs[i]?.find((r) => r.text)?.fontSize ?? el.paragraphs?.[i]?.fontSize ?? base) : undefined}>
      {tabbedAt(text, i) ? <TabbedLine el={el} runs={runs[i] ?? [{ text }]} size={base} line={tabLine(text, i)!} wrapAt={el.wrap === false || el.rtl || el.vertical ? undefined : wrappedLineStart(el, i, levels[i] ?? 0)} />
        : runs[i] ? runs[i]!.map((r, k) => <RunSpan key={k} r={r} />) : TOKEN.test(text) ? <DynamicText text={text} /> : runText(text)}
    </ListLine>
  );
  return (
    <LinkBoxContext.Provider value={{ text: el.color ?? '#fff' }}>
    <div data-text-element={el.id} style={{
      ...box, left: el.x, top: el.y, width: el.w, height: el.h, ...elementTextStyle(el), display: 'flex', flexDirection: 'column', whiteSpace: 'pre-wrap',
      justifyContent: V_ALIGN[el.vAlign ?? 'middle'], ...alignCss(el.align ?? 'center'),
      fontSize: base, fontFamily: drawnFamily(el.fontFamily), color: el.color ?? '#fff', ['--link-color' as string]: linkColorFor(el.color, undefined, linkBackground(el.highlight, undefined)), tabSize: `${el.defaultTab ?? DEFAULT_TAB}px`,
      fontWeight: el.weight ?? (el.bold ? BOLD_WEIGHT : REGULAR_WEIGHT), fontStyle: el.italic ? 'italic' : undefined, lineHeight: lineHeightCss(el, base, el.paragraphs ? 1.2 : 1.25),
      textDecoration: decoration(el), letterSpacing: el.letterSpacing ? el.letterSpacing : undefined,
      paddingLeft: el.indent ? el.indent * INDENT_PX : undefined, ...columnsAndDirection(el),
      // A box that does not fit itself to its text (a font size set by hand, Front) lets the text show
      // past its edge, as PowerPoint does, instead of cutting it off.
      textShadow: el.shadow ? '0 3px 12px rgba(0,0,0,.8)' : undefined, overflow: autoFitMode(el) === 'legacy' ? 'hidden' : 'visible',
      ...(el.textTransparency ? { color: `color-mix(in srgb, ${el.color ?? '#fff'} ${Math.round((1 - el.textTransparency) * 100)}%, transparent)` } : {}),
      ...(el.margins ? { padding: `${el.margins[1]}px ${el.margins[2]}px ${el.margins[3]}px ${el.margins[0]}px` } : {}),
      ...(el.spaceBefore || el.spaceAfter ? { ['--sp-before' as string]: `${el.spaceBefore ?? 0}px`, ['--sp-after' as string]: `${el.spaceAfter ?? 0}px` } : {}),
    }} className={el.spaceBefore || el.spaceAfter ? 'para-spaced' : undefined}>
      {el.paragraphs
        ? el.paragraphs.map((p, i) => (
            <div key={i} data-para={i} style={{
              // The line is as high as its own text (its first run's size), not the box's default size, as in PowerPoint.
              fontSize: (p.fontSize ?? runs[i]?.find((r) => r.text)?.fontSize ?? base), fontWeight: p.weight !== undefined ? Math.min(900, Math.max(100, Math.round(p.weight / 100) * 100)) : p.bold ? 700 : undefined, fontStyle: p.italic ? 'italic' : undefined,
              color: p.color, ...alignCss(p.align), minHeight: '1.2em', flexShrink: 0,
              ...(p.marginLeft !== undefined || levels[i] ? { paddingLeft: paragraphIndent(p, levels[i]).left } : {}),
              ...(p.firstIndent !== undefined ? { textIndent: p.firstIndent } : {}),
              // PowerPoint leaves out the space before the first paragraph of a text box.
              ...(p.spaceBefore && i > 0 ? { marginTop: p.spaceBefore } : {}), ...(p.spaceAfter ? { marginBottom: p.spaceAfter } : {}),
              ...(p.lineHeight ? { lineHeight: p.lineHeight } : {}),
            }}>
              {lineBody(p.text, i)}
            </div>
          ))
        : styled ? lines.map((l, i) => <div key={i} data-para={i}>{l ? lineBody(l, i) : '\u00a0'}</div>)
          : el.text && TOKEN.test(el.text) ? <DynamicText text={el.text} /> : el.text && runText(el.text)}
    </div>
    </LinkBoxContext.Provider>
  );
}

/** The theme with this slide's own formatting applied on top. */
export const slideTheme = (theme: Theme, slide: Slide): Theme => (slide.style ? { ...theme, ...slide.style } : theme);

/** Slide text already fitted, by its layout key (slide, theme, bounds, font epoch). */
const fitCache = new Map<string, TextLayout>();

function SlideBody({ slide, theme: base, build }: { slide: Slide; theme: Theme; build?: LiveBuild | null }) {
  const originalTheme = { ...slideTheme(base, slide), ...(!isFrontSlide(slide) && slide.preferredFontSize !== undefined ? { fontSize: slide.preferredFontSize } : {}), ...(isFrontSlide(slide) ? { autoFit: false } : {}) };
  const fontEpoch = useFontEpoch();
  const { box: baseBox, bounds, noWrap: lyricLines } = slideTextFrame(slide, originalTheme);
  const hasQr = !!slide.qr?.length;
  const elements = useAutoTextBoxes(slide.elements ?? [], undefined, isFrontSlide(slide));
  const key = JSON.stringify([slide.id, slide.title, slide.text, slide.subtext, originalTheme, bounds, fontEpoch]);
  const [layout, setLayout] = useState<{ key: string; result: TextLayout } | null>(null);
  // A slide laid out before (the output lays out the next slide unseen) is drawn fitted from its first frame.
  const known = fitCache.get(key);
  const resolved = layout?.key === key ? layout.result : known ?? { box: baseBox, fontSize: originalTheme.fontSize, wrap: false };
  const frame = resolved.box, noWrap = lyricLines && !resolved.wrap;
  const theme = { ...originalTheme, fontSize: resolved.fontSize };
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!inner.current || originalTheme.autoFit === false || fitCache.has(key)) return;
    const result = fitTextNode(inner.current, baseBox, bounds, originalTheme.align, originalTheme.vAlign, lyricLines);
    if (fitCache.size > 300) fitCache.clear();
    fitCache.set(key, result);
    setLayout({ key, result });
  }, [key]);
  const t = theme;
  return (
    <>
      <div
        className="layer text-layer"
        style={{ inset: 'auto', left: frame.x, top: frame.y, width: frame.w, height: frame.h, justifyContent: V_ALIGN[theme.vAlign], alignItems: H_ALIGN[theme.align] }}
      >
        <div ref={inner} data-slide-text-box data-fitted-font-size={resolved.fontSize} data-preferred-font-size={originalTheme.fontSize} style={{ ...textStyle(t), width: frame.w, flexShrink: 0, whiteSpace: noWrap ? 'pre' : 'pre-wrap', overflowWrap: 'anywhere', paddingLeft: theme.indent ? theme.indent * INDENT_PX : undefined }}>
          {slide.title && <div className="slide-title" style={{ fontSize: t.fontSize * 0.72, marginBottom: t.fontSize * 0.35 }}>{slide.title}</div>}
          {slide.text && <Lines text={slide.text} list={theme.list} picture={bulletPictureOf(theme)} highlight={theme.highlight} runs={slide.textRuns ? slideLineRuns(slide) : undefined} />}
          {slide.subtext && (
            <div data-slide-subtext style={{ fontSize: t.fontSize * (theme.subScale ?? 0.62), color: theme.subColor ?? theme.color, marginTop: t.fontSize * 0.35, fontWeight: Math.min(theme.fontWeight, 500) }}>
              <Lines text={slide.subtext} />
            </div>
          )}
        </div>
      </div>
      {build && slide.animations?.length
        ? <AnimatedElements slide={slide} elements={elements} build={build} render={(el) => <ElementView el={el} />} />
        : elements.map((el) => <ElementView key={el.id} el={el} />)}
      {/* QR codes float over the text boxes in the corner; the boxes keep their own place. */}
      {hasQr && (
          <div className="qr-stack">
            {slide.qr!.map((link) => <img key={link} src={qrDataUrl(link)} alt={link} />)}
          </div>
      )}
      {slide.caption && <div className="slide-caption" style={{ fontFamily: drawnFamily(theme.fontFamily), color: theme.color }}>{slide.caption}</div>}
      <FooterLayer slide={slide} theme={theme} />
    </>
  );
}

/** Pictures a slide needs on screen with it: its background picture and its image elements. */
function frameAssets(slide: Slide | null, background: Background | null) {
  const urls: string[] = [];
  const ids: string[] = [];
  if (background?.kind === 'image') urls.push(assetUrl(background.url));
  else if (background?.kind === 'media' && background.mediaType === 'image') ids.push(background.mediaId);
  for (const e of slide?.elements ?? []) if (e.kind === 'image' && e.mediaId) ids.push(e.mediaId);
  return { urls, ids };
}

/**
 * The slide and background to draw. A new slide waits (at most 0.6 s, the old one staying up) until its
 * background and pictures are decoded, and then slide, background and pictures appear in the same frame:
 * no black flash from a dark-on-white slide over the old background, no logo popping in late.
 * Slides without pictures, and pictures shown before, switch at once.
 */
function useReadyFrame(slide: Slide | null, background: Background | null, theme: Theme): Frame {
  const [shown, setShown] = useState<Frame>({ slide, background, theme });
  const same = shown.slide === slide && shown.background === background && shown.theme === theme;
  const { urls, ids } = frameAssets(slide, background);
  const ready = urls.every(isDecoded) && ids.every((id) => {
    const u = peekMediaUrl(id);
    return !!u && isDecoded(u);
  });
  if (!same && ready) setShown({ slide, background, theme });
  useEffect(() => {
    if (same) return;
    let alive = true;
    const go = () => alive && setShown({ slide, background, theme });
    Promise.all([...urls.map(preloadImage), ...ids.map((id) => mediaUrl(id).then((u) => (u ? preloadImage(u) : undefined)))]).then(go, go);
    const t = setTimeout(go, 600);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide, background, theme, same]);
  return shown;
}

const sameSlide = (a: Slide, b: Slide) => a === b || (a.id === b.id && JSON.stringify(a) === JSON.stringify(b));

/** Transitions › Morph: paired objects travel from the old slide to the new one (domain/morph). */
function MorphTransition({ from, to, duration, onDone, watch }: { from: { slide: Slide; theme: Theme }; to: { slide: Slide; theme: Theme }; duration: number; onDone: () => void; watch?: TransitionWatch }) {
  const t = useTransitionProgress(duration, onDone, '', watch);
  const pairs = useMemo(() => morphPairs(from.slide.elements ?? [], to.slide.elements ?? []), [from.slide, to.slide]);
  const f = morphFrame(from.slide.elements ?? [], to.slide.elements ?? [], t, pairs);
  const e = smooth(t);
  // The slides' own text cross-fades unless it stays the same.
  const sameText = from.slide.text === to.slide.text && from.slide.title === to.slide.title && from.slide.subtext === to.slide.subtext;
  const oldText = useMemo(() => <SlideBody slide={{ ...from.slide, elements: undefined }} theme={from.theme} />, [from]);
  const newText = useMemo(() => <SlideBody slide={{ ...to.slide, elements: undefined }} theme={to.theme} />, [to]);
  return (
    <>
      {!sameText && <div className="layer" style={{ opacity: 1 - e }}>{oldText}</div>}
      <div className="layer" style={{ opacity: sameText ? 1 : e }}>{newText}</div>
      <div className="layer">
        {[...f.oldOnly, ...f.fadingOut, ...f.moving, ...f.fadingIn, ...f.newOnly].map((el) => <ElementView key={el.id} el={el} />)}
      </div>
    </>
  );
}

/** Keeps the outgoing slide on screen while the new one transitions in. */
function TransitionLayer({ slide, theme, transition, animate, build, finished, transitionEnds }: { slide: Slide | null; theme: Theme; transition?: Transition; animate: boolean; build?: LiveBuild | null; finished?: boolean; transitionEnds?: number | null }) {
  const [prev, setPrev] = useState<{ slide: Slide; theme: Theme } | null>(null);
  // When the transition this window draws ends (ms on the live clock): a first animation waiting for the
  // transition starts then (domain/showTransition drawnBuild, DeckCraft 0a292613), and a click before then
  // finishes the transition (drawnTransition, DeckCraft bc1b2ce9).
  const [drawnEnd, setDrawnEnd] = useState<number | null>(null);
  const slideId = slide?.id;
  const watch = useMemo<TransitionWatch | undefined>(() => (animate && slideId ? {
    start: (c) => drawnTransition.set(slideId, c),
    bound: (c) => setDrawnEnd(Date.now() + ((c.bound ?? c.start) + c.duration - performance.now())),
    stop: (c) => drawnTransition.clear(c),
  } : undefined), [animate, slideId]);
  // A CSS transition's drawn clock is its animation's start.
  const cssClock = useRef<TransitionClock | null>(null);
  const cssStart = (e: ReactAnimationEvent) => {
    if (e.target !== e.currentTarget || !watch) return;
    const now = performance.now();
    const c = transitionClock(now, transition?.duration ?? 1);
    c.bind(now);
    cssClock.current = c;
    watch.start?.(c);
    watch.bound?.(c);
  };
  const cssEnd = (e: ReactAnimationEvent) => {
    if (e.target !== e.currentTarget || !cssClock.current) return;
    watch?.stop?.(cssClock.current);
    cssClock.current = null;
  };
  useEffect(() => () => { if (cssClock.current) drawnTransition.clear(cssClock.current); }, [slideId]);
  const last = useRef<{ slide: Slide | null; theme: Theme }>({ slide, theme });
  const kind = animate ? transition?.kind ?? 'cut' : 'cut';
  const fx = kind.startsWith('fx:') ? kind.slice(3) : null;
  const duration = transition?.duration ?? 1;
  useEffect(() => {
    const old = last.current;
    last.current = { slide, theme };
    // The same slide delivered twice (computer and network) must not fade into itself.
    if (kind === 'cut' || !old.slide || (slide && sameSlide(old.slide, slide))) return;
    setPrev({ slide: old.slide, theme: old.theme });
    // An engine transition ends itself (FxTransition); the timer is its safety net.
    const t = setTimeout(() => setPrev(null), fx ? duration + 400 : duration);
    return () => clearTimeout(t);
  }, [slide, theme, kind, duration]);
  // A click during the transition finishes it (domain/showTransition, DeckCraft #2084).
  useEffect(() => { if (finished) setPrev(null); }, [finished]);
  const style = { ['--tr' as string]: `${duration}ms` } as CSSProperties;
  // One element each for the outgoing and incoming slide, so the frames of an engine transition
  // re-place them without drawing them again.
  const oldBody = useMemo(() => (prev ? <SlideBody slide={prev.slide} theme={prev.theme} /> : null), [prev]);
  const shownBuild = useMemo(() => drawnBuild(build, { transitionEnds, transitionFinished: finished }, drawnEnd), [build, transitionEnds, finished, drawnEnd]);
  const newBody = useMemo(() => (slide ? <SlideBody slide={slide} theme={theme} build={shownBuild} /> : null), [slide, theme, shownBuild]);
  if (fx === 'morph' && prev && slide) {
    return <MorphTransition key={`morph-${prev.slide.id}-${slide.id}`} from={prev} to={{ slide, theme }} duration={duration} onDone={() => setPrev(null)} watch={watch} />;
  }
  if (fx && prev && slide) {
    return <FxTransition key={`fx-${prev.slide.id}-${slide.id}`} kind={fx} option={transition?.option ?? ''} duration={duration} oldBody={oldBody} newBody={newBody} onDone={() => setPrev(null)} watch={watch} />;
  }
  return (
    <>
      {prev && kind !== 'cut' && !fx && (
        <div className={`layer tr-out tr-${kind}`} style={style} key={`out-${prev.slide.id}`}>{oldBody}</div>
      )}
      {slide && (
        <div className={`layer ${kind !== 'cut' && !fx && !finished ? `tr-in tr-${kind}` : ''}`} style={style} key={`in-${slide.id}-${slide.text.length}`} onAnimationStart={cssStart} onAnimationEnd={cssEnd}>
          {newBody}
        </div>
      )}
    </>
  );
}

const POS: Record<Prop['position'], CSSProperties> = {
  'top-left': { top: 40, left: 40 }, top: { top: 40, left: '50%', transform: 'translateX(-50%)' }, 'top-right': { top: 40, right: 40 },
  center: { top: '50%', left: '50%', transform: 'translate(-50%,-50%)' },
  'bottom-left': { bottom: 40, left: 40 }, bottom: { bottom: 40, left: '50%', transform: 'translateX(-50%)' }, 'bottom-right': { bottom: 40, right: 40 },
  full: { inset: 0 },
};

function PropBox({ prop, timers }: { prop: Prop; timers: Timer[] }) {
  const url = useMediaUrl(prop.kind === 'image' ? prop.mediaId : null);
  const now = useNow(prop.kind === 'clock' || prop.kind === 'timer' ? 250 : 60000);
  let content: ReactNode = prop.text ?? '';
  if (prop.kind === 'clock') content = new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (prop.kind === 'timer') {
    const t = timers.find((x) => x.id === prop.timerId);
    content = t ? formatClock(timerValue(t, now)) : '--:--';
  }
  if (prop.kind === 'image') {
    content = url ? <img src={url} alt="" style={prop.position === 'full' ? { width: '100%', height: '100%', objectFit: 'cover' } : { height: prop.size * 3 }} /> : null;
  }
  return (
    <div className="prop" style={{ ...POS[prop.position], color: prop.color, background: prop.background, fontSize: prop.size, padding: prop.kind === 'image' || prop.background === 'transparent' ? 0 : '0.25em 0.6em' }}>
      {content}
    </div>
  );
}

function TimerOverlay({ timer }: { timer: Timer }) {
  const now = useNow(250);
  const v = timerValue(timer, now);
  return <div className={`countdown-overlay ${v < 0 && timer.kind !== 'elapsed' ? 'over' : ''}`}>{formatClock(v)}</div>;
}

const KEY_FILL = { black: '#000', green: '#00b140', transparent: 'transparent', matte: '#000' } as const;

/** App-relative asset path → absolute URL (works for the console and output windows). */
export const assetUrl = (url: string) => (/^(https?:|data:|blob:)/.test(url) ? url : `${location.origin}${document.body?.dataset.view === 'team' && location.pathname.startsWith('/freecast/team/') ? '/freecast/team' : ''}/${url.replace(/^\//, '')}`);

/** Full-screen church logo ("clear to logo"); falls back to the LightCast mark. */
function LogoLayer({ mediaId }: { mediaId: string | null }) {
  const url = useMediaUrl(mediaId);
  // Without a chosen logo, show the church logo from the templates on white.
  return (
    <div className="layer logo-layer" style={url ? undefined : { background: '#fff' }}>
      <img src={url ?? assetUrl(CHURCH_LOGO_URL)} alt="" />
    </div>
  );
}

/** Renders a slide at 1440x1080 (4:3) and scales it to fit its container. */
/** Pictures this window has already put on screen once: showing one again paints at once. */
const paintedAssets = new Set<string>();

type Frame = { slide: Slide | null; background: Background | null; theme: Theme };

/**
 * Double buffering for a picture's first appearance. A large picture takes a few frames to paint the
 * first time, and until it does the new slide would show over an empty (black) background. So when the
 * new frame has a picture never shown before, the previous frame stays on top for 0.1 s while the new
 * one paints underneath, then it is removed. Returns that previous frame while it is held.
 */
function useFrameHold(frame: Frame): Frame | null {
  const [view, setView] = useState<{ frame: Frame; ghost: Frame | null }>({ frame, ghost: null });
  if (view.frame !== frame) {
    const { urls, ids } = frameAssets(frame.slide, frame.background);
    const fresh = [...urls, ...ids].some((k) => !paintedAssets.has(k));
    setView({ frame, ghost: fresh && (view.frame.slide || view.frame.background) ? view.frame : null });
  }
  useEffect(() => {
    const { urls, ids } = frameAssets(view.frame.slide, view.frame.background);
    [...urls, ...ids].forEach((k) => paintedAssets.add(k));
    if (!view.ghost) return;
    const t = setTimeout(() => setView((v) => (v.ghost ? { ...v, ghost: null } : v)), 100);
    return () => clearTimeout(t);
  }, [view]);
  return view.ghost;
}

export function SlideCanvas(p: CanvasProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const layers = p.screen?.layers ?? { background: true, slide: true, props: true, messages: true, timer: true };
  const fill = KEY_FILL[p.screen?.key ?? 'black'];
  const activeProps = layers.props ? p.props ?? [] : [];
  const timer = layers.timer && p.outputTimerId ? p.timers?.find((t) => t.id === p.outputTimerId) : undefined;
  const matte = p.screen?.key === 'matte';
  const fx = p.bgEffect;
  const m = p.screen?.mask;
  const frame = useReadyFrame(p.slide, p.background, p.theme);
  const ghost = useFrameHold(frame);
  const mask: CSSProperties | null = m && m.kind !== 'none'
    ? { boxShadow: `0 0 0 3000px ${fill === 'transparent' ? '#000' : fill}`, inset: m.inset, borderRadius: m.kind === 'oval' ? '50%' : 0 }
    : null;
  return (
    <div ref={ref} className={`canvas-frame ${p.className ?? ''}`} style={{ background: fill }}>
      <TimersContext.Provider value={p.timers ?? []}>
      <ShowContext.Provider value={!!p.animate}>
      <MediaControlsContext.Provider value={!!p.animate && !!p.mediaControls}>
      <SlideNumberContext.Provider value={p.number}>
      <div className={`canvas ${matte ? 'matte' : ''}`} style={{ transform: `scale(${width / CANVAS_W})${zoomTransform(p.zoom)}`, width: CANVAS_W, height: CANVAS_H }}>
        {layers.background && !matte && (
          <div className="layer bg-layer" style={fx?.blur ? { filter: `blur(${fx.blur}px)`, inset: -fx.blur * 2 } : undefined}>
            <BackgroundLayer background={frame.background} animate={!!p.animate} video={p.video} onTime={p.onVideoTime} />
          </div>
        )}
        {layers.background && !matte && fx?.dim ? <div className="layer" style={{ background: `rgba(0,0,0,${fx.dim})` }} /> : null}
        {layers.slide && <TransitionLayer slide={frame.slide} theme={frame.theme} transition={p.transition} animate={!!p.animate} build={p.build} finished={p.transitionFinished} transitionEnds={p.transitionEnds} />}
        {ghost && (
          <>
            {layers.background && !matte && <div className="layer bg-layer"><BackgroundLayer background={ghost.background} animate={false} /></div>}
            {layers.slide && ghost.slide && <div className="layer"><SlideBody slide={ghost.slide} theme={ghost.theme} /></div>}
          </>
        )}
        {(layers.announcements ?? true) && p.announcement && (
          <div className="layer announcement-layer" key={p.announcement.slide.id}><SlideBody slide={p.announcement.slide} theme={p.announcement.theme} /></div>
        )}
        {activeProps.map((prop) => <PropBox key={prop.id} prop={prop} timers={p.timers ?? []} />)}
        {timer && <TimerOverlay timer={timer} />}
        {layers.slide && p.copyright && <div className="copyright-line">{p.copyright}</div>}
        {layers.messages && p.message && (
          <div className={`message-bar ${p.messageScroll ? 'ticker' : ''}`}>{p.messageScroll ? <span>{p.message}</span> : p.message}</div>
        )}
        {p.logo && <LogoLayer mediaId={p.logoMediaId ?? null} />}
        {!!p.ink?.length && <InkLayer strokes={p.ink} />}
        {p.black && <div className="layer" style={{ background: '#000' }} />}
        {p.white && <div className="layer" style={{ background: '#fff' }} />}
        {p.ended && <div className="layer show-ended"><span>{END_OF_SHOW}</span></div>}
        {mask && <div className="layer screen-mask" style={mask} />}
      </div>
      </SlideNumberContext.Provider>
      </MediaControlsContext.Provider>
      </ShowContext.Provider>
      </TimersContext.Provider>
    </div>
  );
}
