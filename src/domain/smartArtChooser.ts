// Insert › SmartArt (SmartArt 그래픽 선택): the layout tiles of the chooser (DeckCraft 2ee1f076). Each layout is shown
// as a small picture of its own shapes, drawn by the engine from sample items, and the tiles are picked with the mouse
// or the arrow keys. Picking a tile changes only the dialog; the slide changes on 삽입.
import { layoutSmartArt, shapeGeometry, type SmartArtNode } from '../engine';

/** A fresh chooser starts on 기본 프로세스, as DeckCraft's does. */
export const CHOOSER_DEFAULT = 'process';

/** Tiles per row in the chooser. */
export const CHOOSER_COLUMNS = 3;

/** The picture's box: DeckCraft's 96:60 tile aspect. */
export const THUMB_W = 960, THUMB_H = 600;

const SAMPLE: SmartArtNode[] = [
  { text: '•', level: 0 }, { text: '•', level: 1 }, { text: '•', level: 0 }, { text: '•', level: 1 }, { text: '•', level: 0 },
];

export interface ThumbPart { d: string; fill: string; stroke: string | null; strokeWidth: number; transform?: string }

const thumbs = new Map<string, ThumbPart[] | null>();

/** The layout drawn as outlines and fills without text, or null when the engine cannot lay it out. Cached per layout and colour scheme. */
export function smartArtThumbnail(kind: string, scheme?: string): ThumbPart[] | null {
  const key = `${kind}|${scheme ?? ''}`;
  if (thumbs.has(key)) return thumbs.get(key)!;
  const pad = 40;
  const shapes = layoutSmartArt(kind, SAMPLE, { x: pad, y: pad, w: THUMB_W - 2 * pad, h: THUMB_H - 2 * pad }, 'flat', 'colorful', scheme);
  const parts: ThumbPart[] | null = shapes
    ? shapes.flatMap((s) => {
        const w = Math.max(1, s.w), h = Math.max(1, s.h);
        const fill = s.gradient?.[0] ?? s.fill ?? 'none';
        const stroke = s.stroke ?? null;
        const t: string[] = [`translate(${r(s.x)} ${r(s.y)})`];
        if (s.rot || s.flipH || s.flipV) {
          t.push(`translate(${r(w / 2)} ${r(h / 2)})`);
          if (s.rot) t.push(`rotate(${r(s.rot)})`);
          if (s.flipH || s.flipV) t.push(`scale(${s.flipH ? -1 : 1} ${s.flipV ? -1 : 1})`);
          t.push(`translate(${r(-w / 2)} ${r(-h / 2)})`);
        }
        const transform = t.join(' ');
        if (s.custom) {
          const sx = w / Math.max(1, s.custom.w), sy = h / Math.max(1, s.custom.h);
          return [{ d: s.custom.d, fill, stroke, strokeWidth: Math.max(1, s.strokeWidth) / Math.max(sx, sy), transform: `${transform} scale(${sx} ${sy})` }];
        }
        const geo = shapeGeometry(s.shape ?? 'rect', w, h, s.adj.length ? s.adj : undefined);
        if (!geo) return [{ d: `M0 0H${r(w)}V${r(h)}H0Z`, fill, stroke, strokeWidth: Math.max(1, s.strokeWidth), transform }];
        return geo.paths.map((p) => ({
          d: p.d, fill: p.fill === 'none' ? 'none' : fill, stroke: p.stroke ? stroke ?? (fill === 'none' ? '#7f7f7f' : null) : null,
          strokeWidth: Math.max(4, s.strokeWidth), transform,
        }));
      })
    : null;
  if (thumbs.size > 200) thumbs.clear();
  thumbs.set(key, parts);
  return parts;
}

const r = (v: number) => Math.round(v * 10) / 10;

/** The tiles in the order they are shown: by category, then as the engine lists them. */
export function chooserOrder(layouts: readonly { id: string }[], categoryOf: (id: string) => string, categories: readonly string[]): string[] {
  return categories.flatMap((c) => layouts.filter((l) => categoryOf(l.id) === c).map((l) => l.id));
}

/**
 * The tile an arrow key (or Home / End) moves to. Left and right step through the whole list, across category ends;
 * up and down move a row within the category's grid of `columns`, then on into the next or previous category.
 * Returns null for any other key.
 */
export function chooserStep(order: readonly string[], categoryOf: (id: string) => string, current: string, key: string, columns = CHOOSER_COLUMNS): string | null {
  if (!order.length) return null;
  const i = order.indexOf(current);
  if (i < 0) return key.startsWith('Arrow') || key === 'Home' || key === 'End' ? order[0] : null;
  if (key === 'Home') return order[0];
  if (key === 'End') return order[order.length - 1];
  if (key === 'ArrowLeft') return order[Math.max(0, i - 1)];
  if (key === 'ArrowRight') return order[Math.min(order.length - 1, i + 1)];
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
  const cat = categoryOf(current);
  const group = order.filter((id) => categoryOf(id) === cat);
  const at = group.indexOf(current), col = at % columns;
  if (key === 'ArrowDown') {
    if (at + columns < group.length) return group[at + columns];
    // The last row: the next category's tile in the same column (or its last), else stay.
    const nextStart = order.indexOf(group[group.length - 1]) + 1;
    if (Math.floor(at / columns) < Math.floor((group.length - 1) / columns)) return group[group.length - 1];
    if (nextStart >= order.length) return current;
    const next = order.filter((id, k) => k >= nextStart && categoryOf(id) === categoryOf(order[nextStart]));
    return next[Math.min(col, next.length - 1)];
  }
  if (at - columns >= 0) return group[at - columns];
  const prevEnd = order.indexOf(group[0]) - 1;
  if (prevEnd < 0) return current;
  const prev = order.filter((id, k) => k <= prevEnd && categoryOf(id) === categoryOf(order[prevEnd]));
  const lastRow = Math.floor((prev.length - 1) / columns) * columns;
  return prev[Math.min(lastRow + col, prev.length - 1)];
}
