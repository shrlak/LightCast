// Slide-show effects whose frames come from the Rust engine: PowerPoint slide transitions (as
// layers of the old and new slide) and object animations (per-object state over time).
import { createContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Slide, SlideElement } from '../domain/types';
import { CANVAS_H, CANVAS_W } from '../domain/canvas';
import { buildStates, byParagraph, type LiveBuild } from '../domain/animations';
import { transitionFrame, type AnimState, type TransitionLayer } from '../engine';
import { transitionClock, type TransitionClock } from '../domain/transitionClock';

/** Who wants to know about a slide show's transition clock: when it starts, when its drawn clock binds, when it stops. */
export interface TransitionWatch { start?(clock: TransitionClock): void; bound?(clock: TransitionClock): void; stop?(clock: TransitionClock): void }

type Pt = [number, number];

/** CSS matrix3d that maps the rectangle (0,0)–(w,h) onto the quad tl, tr, br, bl; null when the quad is degenerate. */
export function quadMatrix(w: number, h: number, q: [Pt, Pt, Pt, Pt]): string | null {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(den) < 1e-9 || w <= 0 || h <= 0) return null;
  const g = (dx3 * dy2 - dx2 * dy3) / den;
  const hh = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0;
  // Unit square → quad; scale the unit square up to w×h first.
  const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, hh / h, 0, 0, 1, 0, c, f, 0, 1];
  return m.every(Number.isFinite) ? `matrix3d(${m.map((v) => +v.toFixed(6)).join(',')})` : null;
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** How one layer of a transition frame is drawn: a window onto a copy of the old or new slide. */
export function layerStyle(l: TransitionLayer): { outer: CSSProperties; inner: CSSProperties } | null {
  const [sl, st, sr, sb] = l.src;
  const opacity = l.alpha * (l.fade.reduce((a, b) => a + b, 0) / 4);
  const px = (p: Pt): Pt => [p[0] * CANVAS_W, p[1] * CANVAS_H];
  const rectUv = near(l.uv[0][0], sl) && near(l.uv[0][1], st) && near(l.uv[1][0], sr) && near(l.uv[1][1], st) && near(l.uv[2][0], sr) && near(l.uv[2][1], sb) && near(l.uv[3][0], sl) && near(l.uv[3][1], sb);
  if (rectUv) {
    const w = (sr - sl) * CANVAS_W, h = (sb - st) * CANVAS_H;
    const transform = quadMatrix(w, h, [px(l.quad[0]), px(l.quad[1]), px(l.quad[2]), px(l.quad[3])]);
    if (!transform) return null;
    return {
      outer: { position: 'absolute', left: 0, top: 0, width: w, height: h, overflow: 'hidden', transformOrigin: '0 0', transform, opacity, willChange: 'transform, opacity' },
      inner: { position: 'absolute', left: -sl * CANVAS_W, top: -st * CANVAS_H, width: CANVAS_W, height: CANVAS_H },
    };
  }
  // A wedge or other cut-out shown in place (Clock, Shape…): clip the slide to the polygon.
  const poly = l.quad.map((p) => `${(p[0] * 100).toFixed(3)}% ${(p[1] * 100).toFixed(3)}%`).join(',');
  return {
    outer: { position: 'absolute', inset: 0, clipPath: `polygon(${poly})`, opacity },
    inner: { position: 'absolute', inset: 0 },
  };
}

/**
 * How far a slide transition of `duration` ms has come (0–1), then `onDone` once. The clock starts on
 * the frame after the first one, so a slow first render does not use up the transition; a hidden show
 * window (no animation frames) ends it counted from the key press, so the show never stalls (DeckCraft
 * 5c179822, 877e6db6; see transitionClock). `restart` changes start it again.
 */
export function useTransitionProgress(duration: number, onDone: () => void, restart: string = '', watch?: TransitionWatch): number {
  const [t, setT] = useState(0);
  const done = useRef(onDone); done.current = onDone;
  const watching = useRef(watch); watching.current = watch;
  useEffect(() => {
    const clock = transitionClock(performance.now(), duration);
    watching.current?.start?.(clock);
    let raf = 0, finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      setT(1);
      watching.current?.stop?.(clock);
      done.current();
    };
    const tick = () => {
      if (finished) return;
      const unbound = clock.bound === null;
      const p = clock.progress(performance.now());
      if (unbound && clock.bound !== null) watching.current?.bound?.(clock);
      setT(p);
      if (p < 1) raf = requestAnimationFrame(tick);
      else finish();
    };
    const hidden = () => typeof document !== 'undefined' && document.hidden;
    // A hidden window runs no animation frames: expire from the drawn clock once it runs, else the key press
    // (DeckCraft 440c084d), checking again when that time comes.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (finished || !hidden()) return;
      const now = performance.now();
      if (clock.expired(now)) finish();
      else { clearTimeout(timer); timer = setTimeout(check, Math.max(1, (clock.bound ?? clock.start) + clock.duration - now)); }
    };
    timer = setTimeout(check, clock.duration);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', check);
    raf = requestAnimationFrame(tick);
    return () => {
      finished = true;
      watching.current?.stop?.(clock);
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', check);
    };
  }, [duration, restart]);
  return t;
}

/** Plays one engine transition from `oldBody` to `newBody`, then calls `onDone`. */
export function FxTransition({ kind, option, duration, oldBody, newBody, onDone, watch }: { kind: string; option: string; duration: number; oldBody: ReactNode; newBody: ReactNode; onDone: () => void; watch?: TransitionWatch }) {
  const t = useTransitionProgress(duration, onDone, `${kind}|${option}`, watch);
  const layers = transitionFrame(kind, option, t) ?? [
    // Engine unavailable: a plain cross-fade.
    { source: 'Old', src: [0, 0, 1, 1], quad: [[0, 0], [1, 0], [1, 1], [0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], alpha: 1 - t, fade: [1, 1, 1, 1] } as TransitionLayer,
    { source: 'New', src: [0, 0, 1, 1], quad: [[0, 0], [1, 0], [1, 1], [0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], alpha: t, fade: [1, 1, 1, 1] } as TransitionLayer,
  ];
  return (
    <div className="layer fx-transition" style={{ overflow: 'hidden' }}>
      {layers.map((l, i) => {
        if (l.source === 'OldBack' || l.source === 'NewBack') return null;
        const s = layerStyle(l);
        if (!s) return null;
        if (l.source === 'Black' || l.source === 'White') return <div key={i} style={{ ...s.outer, background: l.source === 'Black' ? '#000' : '#fff' }} />;
        return <div key={i} style={s.outer}><div style={s.inner}>{l.source.startsWith('Old') ? oldBody : newBody}</div></div>;
      })}
    </div>
  );
}

function applyState(node: HTMLElement, el: SlideElement, s: AnimState | undefined) {
  if (!s) {
    node.style.cssText = 'position:absolute;inset:0';
    return;
  }
  const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
  const st = node.style;
  st.visibility = s.visible ? 'visible' : 'hidden';
  st.opacity = String(s.opacity);
  st.transformOrigin = `${cx}px ${cy}px`;
  st.transform = `translate(${s.dx}px, ${s.dy}px) rotate(${s.rotate}deg) scale(${s.sx}, ${s.sy})`;
  st.clipPath = s.clip
    ? `inset(${el.y + s.clip[1] * el.h}px ${CANVAS_W - (el.x + s.clip[2] * el.w)}px ${CANVAS_H - (el.y + s.clip[3] * el.h)}px ${el.x + s.clip[0] * el.w}px)`
    : '';
  // Desaturate: the whole object when it grays its own fill, else only its text (a text box keeps its fill).
  const { fill, text } = grayOf(s);
  st.filter = fill ? `grayscale(${fill})` : '';
  node.querySelectorAll<HTMLElement>(TEXT_LINES).forEach((line) => { line.style.filter = text > fill ? `grayscale(${text})` : ''; });
}

/**
 * The lines of an object's text: a text box's (`data-text-element`) and a shape's (`data-shape-text`), and a
 * WordArt box's warped text as a whole (`data-warp-text`, with its shadow and picture bullets: DeckCraft 985e76a6).
 */
export const TEXT_LINES = '[data-text-element] > *, [data-shape-text] > *, [data-warp-text]';

/** How far Desaturate has grayed an object itself and its text (0–1 each). */
export function grayOf(s: AnimState | undefined): { fill: number; text: number } {
  const g = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
  return { fill: g(s?.fillGray), text: g(s?.textGray) };
}

/**
 * Set around an object built paragraph by paragraph: its text draws each paragraph in its own
 * element marked `data-para`, so each one can take its own animation state.
 */
export const ParagraphBuild = createContext(false);

const pct = (v: number) => `${+(v * 100).toFixed(4)}%`;

/**
 * The style a paragraph of a by-paragraph build takes from its state (relative to its object, whose
 * wrapper carries the object's own state): it turns about its own centre, and a reveal clip is cut
 * in the paragraph's own box. No state: the paragraph is left as the text draws it.
 */
export function paragraphStyle(s: AnimState | undefined): { visibility: string; opacity: string; transform: string; clipPath: string; filter?: string } {
  if (!s) return { visibility: '', opacity: '', transform: '', clipPath: '' };
  const { text } = grayOf(s);
  return {
    ...(text ? { filter: `grayscale(${text})` } : {}),
    visibility: s.visible ? 'visible' : 'hidden',
    opacity: String(s.opacity),
    transform: `translate(${s.dx}px, ${s.dy}px) rotate(${s.rotate}deg) scale(${s.sx}, ${s.sy})`,
    clipPath: s.clip ? `inset(${pct(s.clip[1])} ${pct(1 - s.clip[2])} ${pct(1 - s.clip[3])} ${pct(s.clip[0])})` : '',
  };
}

function applyParagraphs(node: HTMLElement, id: string, states: Record<string, AnimState> | undefined) {
  node.querySelectorAll<HTMLElement>('[data-para]').forEach((p) => {
    const css = paragraphStyle(states?.[`${id}#${p.dataset.para}`]);
    p.style.visibility = css.visibility;
    p.style.opacity = css.opacity;
    p.style.transform = css.transform;
    p.style.clipPath = css.clipPath;
    // A paragraph's own Desaturate; without one the object's text gray (applyState) stays.
    if (css.filter) p.style.filter = css.filter;
  });
}

/**
 * A slide's objects with its animations playing: each object sits in a slide-sized wrapper whose
 * opacity, transform and clip follow the engine's timeline for the current click step; in an object
 * built by paragraph each paragraph (`data-para`) follows its own state inside it.
 */
export function AnimatedElements({ slide, elements, build, render }: { slide: Slide; elements: SlideElement[]; build: LiveBuild; render: (el: SlideElement) => ReactNode }) {
  const nodes = useRef(new Map<string, HTMLDivElement>());
  const key = useMemo(() => JSON.stringify([slide.animations, elements.map((e) => [e.id, e.x, e.y, e.w, e.h, e.rotation, e.hidden])]), [slide.animations, elements]);
  const latest = useRef({ slide, elements }); latest.current = { slide, elements };
  const paraIds = new Set((slide.animations ?? []).filter((a) => byParagraph(a, elements.find((e) => e.id === a.elementId))).map((a) => a.elementId));
  useLayoutEffect(() => {
    let raf = 0;
    const tick = () => {
      const { slide, elements } = latest.current;
      const r = buildStates(slide, elements, build, Date.now());
      for (const el of elements) {
        const node = nodes.current.get(el.id);
        if (!node) continue;
        applyState(node, el, r?.states[el.id]);
        applyParagraphs(node, el.id, r?.states);
      }
      if (r && !r.settled) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [key, build.step, build.startedAt, build.all, JSON.stringify(build.triggers ?? null)]);
  return (
    <>
      {elements.map((el) => (
        <div key={el.id} data-anim={el.id} style={{ position: 'absolute', inset: 0 }} ref={(n) => { if (n) nodes.current.set(el.id, n); else nodes.current.delete(el.id); }}>
          <ParagraphBuild.Provider value={paraIds.has(el.id)}>{render(el)}</ParagraphBuild.Provider>
        </div>
      ))}
    </>
  );
}
