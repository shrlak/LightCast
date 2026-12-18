// Path gradients with a tile rectangle, as DeckCraft draws them (crates/render/src/paint.rs and
// pathgrad.rs, 0aaadb29, 926b7a86, b78f16a1, 0c79f0dd, e187f1d2, 5af8de0a, b4294d8f, 14c5493d, MIT OR Apache-2.0).
//
// - The tile rectangle (`a:tileRect`, insets from the box's edges) is where a path gradient ends: a
//   circle ends on the circle around the tile, a rect on the tile's edges. A rect's focus (`fillToRect`)
//   is laid out in the tile, as ECMA-376 places it (DeckCraft 14c5493d), so a centred focus sits in the
//   middle of an off-centre tile; a circle's focus stays placed in the shape's own box (DeckCraft's
//   `circle_gradient`).
// - A tile smaller than the shape on an axis repeats along it, alternate tiles mirrored when the
//   gradient's `flip` names that axis. On an axis where the tile spans the whole shape (the "from
//   corner" presets reach a box past the shape) nothing repeats and only the shape is painted.
// - DeckCraft rasterises rect / shape path gradients and had to keep enough pixels for narrow tiles
//   (b78f16a1, 0c79f0dd); LightCast draws them as SVG paint servers, which have no raster to lose
//   detail in.
//
// Coordinates here are the shape's own box (0,0)–(w,h).
import type { SlideElement } from './types';

export interface Box { x0: number; y0: number; x1: number; y1: number }
export type Insets = [number, number, number, number];
type Pt = [number, number];

const finite = (v: number) => Number.isFinite(v);
const width = (b: Box) => b.x1 - b.x0;
const height = (b: Box) => b.y1 - b.y0;

/** The tile rectangle `tile` (insets l, t, r, b as fractions of the box) laid out on a w × h box; the box itself when unset or inverted. */
export function tileBox(w: number, h: number, tile?: Insets | null): Box {
  const box = { x0: 0, y0: 0, x1: w, y1: h };
  if (!tile || tile.every((v) => v === 0) || !tile.every(finite)) return box;
  const [l, t, r, b] = tile;
  const t2 = { x0: l * w, y0: t * h, x1: w - r * w, y1: h - b * h };
  // An inverted tile (insets past each other) lays out nothing sensible: keep the box.
  return width(t2) <= 1e-9 || height(t2) <= 1e-9 ? box : t2;
}

/**
 * The part of `tile` a tiled gradient paints, and whether it repeats across and down (e187f1d2): on an
 * axis where `tile` spans all of `cover` (the shape's box) it covers `cover` and does not repeat; on any
 * other axis it is the tile, which repeats.
 */
export function tiledSample(cover: Box, tile: Box): { sample: Box; repeatX: boolean; repeatY: boolean } {
  const spansX = tile.x0 <= cover.x0 && tile.x1 >= cover.x1;
  const spansY = tile.y0 <= cover.y0 && tile.y1 >= cover.y1;
  return {
    sample: { x0: spansX ? cover.x0 : tile.x0, y0: spansY ? cover.y0 : tile.y0, x1: spansX ? cover.x1 : tile.x1, y1: spansY ? cover.y1 : tile.y1 },
    repeatX: !spansX,
    repeatY: !spansY,
  };
}

/** The focus rectangle of a path gradient (fillToRect insets, clamped to 0–1) on a w × h box; a point when the insets cross. */
export function focusBox(w: number, h: number, focus: Insets): Box {
  return focusIn({ x0: 0, y0: 0, x1: w, y1: h }, focus);
}

/** The focus rectangle (fillToRect insets, clamped to 0–1) laid out in `box` (the tile); its centre when the insets cross. */
export function focusIn(box: Box, focus: Insets): Box {
  const c = (v: number) => Math.min(1, Math.max(0, finite(v) ? v : 0));
  const w = width(box), h = height(box);
  const f = { x0: box.x0 + w * c(focus[0]), y0: box.y0 + h * c(focus[1]), x1: box.x1 - w * c(focus[2]), y1: box.y1 - h * c(focus[3]) };
  if (f.x0 <= f.x1 && f.y0 <= f.y1) return f;
  const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
  return { x0: cx, y0: cy, x1: cx, y1: cy };
}

/** The focus insets an element's path gradient uses: its focus rectangle, else the point at gradientCenter (the middle by default). */
export function focusInsets(el: Pick<SlideElement, 'gradientFocus' | 'gradientCenter'>): Insets {
  if (el.gradientFocus) return el.gradientFocus;
  const [fx, fy] = el.gradientCenter ?? [0.5, 0.5];
  return [fx, fy, 1 - fx, 1 - fy];
}

/**
 * A `circle` path gradient on a w × h box: the first stop a point at the focus (placed in the box), the
 * last the circle around the tile (its centre, half its diagonal). A focus on or past that circle is kept
 * just inside it.
 */
export function circleGradient(w: number, h: number, focus: Insets, tile: Box): { cx: number; cy: number; r: number; fx: number; fy: number } {
  const f = focusBox(w, h, focus);
  const cx = (tile.x0 + tile.x1) / 2, cy = (tile.y0 + tile.y1) / 2;
  const r = Math.max(1e-6, Math.hypot(width(tile), height(tile)) / 2);
  let fx = (f.x0 + f.x1) / 2, fy = (f.y0 + f.y1) / 2;
  const d = Math.hypot(fx - cx, fy - cy);
  if (d > r * 0.999) { fx = cx + ((fx - cx) * r * 0.999) / d; fy = cy + ((fy - cy) * r * 0.999) / d; }
  return { cx, cy, r, fx, fy };
}

/**
 * The colour position (0 at the focus, 1 at the tile's edge) of point `p` for a `rect` path gradient:
 * the larger of the distances outside the focus rectangle (laid out in the tile) across and down, each
 * over the room from the focus to that side of the tile (DeckCraft's position_in_tile, 14c5493d).
 */
export function rectPosition(focus: Insets, tile: Box, p: Pt): number {
  const f = focusIn(tile, focus);
  const axis = (v: number, lo: number, hi: number, edgeLo: number, edgeHi: number) =>
    v < lo ? (lo - v) / Math.max(1e-9, lo - edgeLo) : v > hi ? (v - hi) / Math.max(1e-9, edgeHi - hi) : 0;
  return Math.min(1, Math.max(0, Math.max(axis(p[0], f.x0, f.x1, tile.x0, tile.x1), axis(p[1], f.y0, f.y1, tile.y0, tile.y1))));
}

export interface RectWedge {
  /** The region (a polygon) where this side's distance is the larger one. */
  points: Pt[];
  /** The ramp along the side: position 0 at (x1, y1), 1 at (x2, y2); null = the last stop throughout. */
  ramp: { x1: number; y1: number; x2: number; y2: number } | null;
}

/**
 * A `rect` path gradient as SVG can draw it: the focus rectangle in the first stop and four wedges, one
 * per side, each a linear ramp from the focus (laid out in the tile) to that side of the tile. A wedge's sides are the lines
 * from the focus rectangle's corners through the tile's corners, where the two distances are equal, and
 * it reaches `reach` past the focus so it covers everything the shape can be.
 */
export function rectWedges(focus: Insets, tile: Box, reach: number): { focus: Box; wedges: RectWedge[] } {
  const f = focusIn(tile, focus);
  // A tile edge on the wrong side of the focus leaves no room: that side is the last stop throughout.
  const e = { x0: Math.min(tile.x0, f.x0), y0: Math.min(tile.y0, f.y0), x1: Math.max(tile.x1, f.x1), y1: Math.max(tile.y1, f.y1) };
  const dir = (from: Pt, to: Pt, fallback: Pt): Pt => {
    const dx = to[0] - from[0], dy = to[1] - from[1], n = Math.hypot(dx, dy);
    return n > 1e-9 ? [dx / n, dy / n] : fallback;
  };
  const s = Math.SQRT1_2;
  const tl: Pt = [f.x0, f.y0], tr: Pt = [f.x1, f.y0], br: Pt = [f.x1, f.y1], bl: Pt = [f.x0, f.y1];
  const dTl = dir(tl, [e.x0, e.y0], [-s, -s]), dTr = dir(tr, [e.x1, e.y0], [s, -s]);
  const dBr = dir(br, [e.x1, e.y1], [s, s]), dBl = dir(bl, [e.x0, e.y1], [-s, s]);
  const at = (p: Pt, d: Pt): Pt => [p[0] + d[0] * reach, p[1] + d[1] * reach];
  const ramp = (x1: number, y1: number, x2: number, y2: number) => (Math.hypot(x2 - x1, y2 - y1) > 1e-9 ? { x1, y1, x2, y2 } : null);
  return {
    focus: f,
    wedges: [
      // Left, top, right, bottom: each through the outward direction of its side, so the wedge stays whole even when its sides are parallel.
      { points: [tl, at(tl, dTl), at(tl, [-1, 0]), at(bl, [-1, 0]), at(bl, dBl), bl], ramp: ramp(f.x0, 0, e.x0, 0) },
      { points: [tl, at(tl, dTl), at(tl, [0, -1]), at(tr, [0, -1]), at(tr, dTr), tr], ramp: ramp(0, f.y0, 0, e.y0) },
      { points: [tr, at(tr, dTr), at(tr, [1, 0]), at(br, [1, 0]), at(br, dBr), br], ramp: ramp(f.x1, 0, e.x1, 0) },
      { points: [bl, at(bl, dBl), at(bl, [0, 1]), at(br, [0, 1]), at(br, dBr), br], ramp: ramp(0, f.y1, 0, e.y1) },
    ],
  };
}

export interface TilePattern {
  /** The pattern tile, in the shape's box: x, y, width, height. */
  x: number; y: number; width: number; height: number;
  /** The painted area of one copy (the sample, padded far out on an axis that does not repeat). */
  area: Box;
  /** One transform per copy inside the tile: the gradient as drawn, then its mirror images along flipped axes. */
  copies: string[];
}

/**
 * How a path gradient with a tile rectangle repeats over a w × h shape (926b7a86, e187f1d2): null when it
 * does not repeat (no tile, or one spanning the shape both ways). Along a repeating axis the pattern is
 * one tile (two, mirrored, when `flip` names the axis); along the other it reaches far past the shape.
 */
export function tilePattern(w: number, h: number, tile: Box, flip?: 'x' | 'y' | 'xy'): TilePattern | null {
  if (!(w > 0 && h > 0)) return null;
  const { sample, repeatX, repeatY } = tiledSample({ x0: 0, y0: 0, x1: w, y1: h }, tile);
  if (!repeatX && !repeatY) return null;
  const pad = Math.max(w, h) * 4;
  const fx = repeatX && (flip === 'x' || flip === 'xy'), fy = repeatY && (flip === 'y' || flip === 'xy');
  const area = {
    x0: repeatX ? sample.x0 : -pad, y0: repeatY ? sample.y0 : -pad,
    x1: repeatX ? sample.x1 : w + pad, y1: repeatY ? sample.y1 : h + pad,
  };
  const r = (v: number) => +v.toFixed(4);
  const copies = ['translate(0 0)'];
  // A mirror image about the tile's right (bottom) edge fills the next tile along.
  if (fx) copies.push(`translate(${r(2 * area.x1)} 0) scale(-1 1)`);
  if (fy) copies.push(`translate(0 ${r(2 * area.y1)}) scale(1 -1)`);
  if (fx && fy) copies.push(`translate(${r(2 * area.x1)} ${r(2 * area.y1)}) scale(-1 -1)`);
  return { x: area.x0, y: area.y0, width: width(area) * (fx ? 2 : 1), height: height(area) * (fy ? 2 : 1), area, copies };
}

/** Whether an element's gradient is drawn by PathGradientPaint (a rect path gradient, or a path gradient with a tile rectangle). */
export function usesPathGradientPaint(el: Pick<SlideElement, 'gradientType' | 'gradientPath' | 'gradientTile'>): boolean {
  return el.gradientType === 'radial' && (el.gradientPath === 'rect' || !!el.gradientTile);
}
