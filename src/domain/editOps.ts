// What the PowerPoint commands do to a slide's objects: Arrange (order, align, distribute, group,
// rotate, flip), clipboard, duplicate, nudge, Format Painter, and the objects Insert makes. The
// geometry of every one of them is worked out by the Rust engine (src/engine); these functions
// apply its answers to LightCast's slide objects.
import type { Slide, SlideAnimation, SlideElement } from './types';
import { CANVAS_H, CANVAS_W } from './canvas';
import { uid } from './lyrics';
import { DUPLICATE_OFFSET, freeformPath, holdsTableOrChart, movableIds } from './shapeOps';
import { copyFormat, paintElements, type CopiedStyle } from './formatPainter';
import { sampleChart } from './chartTypes';
import { recognizeStroke, type RecognizedInk } from './inkShapes';
import {
  mergeShapes, shapeSiteCrossings, shapeSites, type MergeMode, type PathShape,
  alignBoxes, boundsOf, distributeBoxes, flipBoxes, newTable, orderIds, recognizeInk, rotateBoxes, shapeCatalog, smoothInk,
  type AlignEdge, type ChartData, type ChartKind, type EBox, type OrderHow,
} from '../engine';

export type Elements = SlideElement[];

export const boxOf = (e: SlideElement): EBox => ({ id: e.id, x: e.x, y: e.y, w: e.w, h: e.h, rot: e.rotation ?? 0 });

/**
 * Groups "entered" with a second click: while one is, its members are selected one by one (PowerPoint's
 * click-into-a-group) instead of the group acting as a unit. The canvas editor enters a group on a
 * click of a selected group's member and leaves it when the selection moves elsewhere; every edit below
 * reads this, so formatting, moving and deleting follow the member without each caller passing it along.
 * Groups here are `groupId` on their members, so entering one changes nothing on the slide itself.
 */
const entered = new Set<string>();
export const enterGroup = (gid: string) => { entered.add(gid); };
export const leaveGroups = () => { entered.clear(); };
export const enteredGroups = (): ReadonlySet<string> => entered;
/** Groups no longer holding a selected member are left (the selection went elsewhere). */
export function pruneEntered(els: Elements, sel: string[]) {
  for (const g of [...entered]) if (!els.some((e) => e.groupId === g && sel.includes(e.id))) entered.delete(g);
}

/** The ids to act on for a selection: every member of a group any selected object belongs to (unless that group is entered). */
export function expandSelection(els: Elements, sel: string[], open: ReadonlySet<string> = entered): string[] {
  const groups = new Set(els.filter((e) => sel.includes(e.id) && e.groupId && !open.has(e.groupId)).map((e) => e.groupId));
  return els.filter((e) => sel.includes(e.id) || (e.groupId && groups.has(e.groupId))).map((e) => e.id);
}

/** A group left with one member is no group (deleting or copying part of a group). */
export function dropLoneGroups(els: Elements): Elements {
  const count = new Map<string, number>();
  for (const e of els) if (e.groupId) count.set(e.groupId, (count.get(e.groupId) ?? 0) + 1);
  return els.some((e) => e.groupId && count.get(e.groupId) === 1) ? els.map((e) => (e.groupId && count.get(e.groupId) === 1 ? { ...e, groupId: undefined } : e)) : els;
}

/**
 * The selection as the units Arrange works on: each group counts as one box (its bounds), each
 * other object as itself. `members` are the object ids a unit moves.
 */
export function selectionUnits(els: Elements, sel: string[], open: ReadonlySet<string> = entered): { box: EBox; members: string[] }[] {
  const ids = expandSelection(els, sel, open);
  const seen = new Set<string>();
  const out: { box: EBox; members: string[] }[] = [];
  for (const e of els) {
    if (!ids.includes(e.id) || seen.has(e.id)) continue;
    if (e.groupId && !open.has(e.groupId)) {
      const members = els.filter((x) => x.groupId === e.groupId);
      members.forEach((m) => seen.add(m.id));
      const b = boundsOf(members.map(boxOf)) ?? boxOf(e);
      out.push({ box: { id: `group:${e.groupId}`, x: b.x, y: b.y, w: b.w, h: b.h, rot: 0 }, members: members.map((m) => m.id) });
    } else {
      seen.add(e.id);
      out.push({ box: boxOf(e), members: [e.id] });
    }
  }
  return out;
}

/** The units an edit may move, size or turn: a locked object (or a group holding one) stays put. */
const freeUnits = (els: Elements, sel: string[]) => selectionUnits(els, sel).filter((u) => movableIds(els, u.members).length === u.members.length);

const moveBy = (els: Elements, deltas: Map<string, { dx: number; dy: number }>): Elements =>
  els.map((e) => { const d = deltas.get(e.id); return d && (d.dx || d.dy) ? { ...e, x: Math.round(e.x + d.dx), y: Math.round(e.y + d.dy) } : e; });

function applyUnitDeltas(els: Elements, units: { box: EBox; members: string[] }[], deltas: { id: string; dx: number; dy: number }[]): Elements {
  const map = new Map<string, { dx: number; dy: number }>();
  for (const d of deltas) units.find((u) => u.box.id === d.id)?.members.forEach((m) => map.set(m, d));
  return moveBy(els, map);
}

/** 맞춤: one object (or 슬라이드에 맞춤) aligns to the slide, several align to each other. */
export function alignSelection(els: Elements, sel: string[], edge: AlignEdge, toSlide = false): Elements {
  const units = freeUnits(els, sel);
  if (!units.length) return els;
  return applyUnitDeltas(els, units, alignBoxes(units.map((u) => u.box), edge, toSlide || units.length < 2 ? 'slide' : 'selection'));
}

/** 가로 / 세로 간격을 동일하게. */
export function distributeSelection(els: Elements, sel: string[], dir: 'horizontal' | 'vertical', toSlide = false): Elements {
  const units = freeUnits(els, sel);
  if (!units.length) return els;
  return applyUnitDeltas(els, units, distributeBoxes(units.map((u) => u.box), dir, toSlide || units.length < 3 ? 'slide' : 'selection'));
}

/** 맨 앞으로 / 앞으로 / 뒤로 / 맨 뒤로 가져오기. */
export function orderSelection(els: Elements, sel: string[], how: OrderHow): Elements {
  const ids = expandSelection(els, sel);
  const order = orderIds(els.map((e) => e.id), ids, how);
  const byId = new Map(els.map((e) => [e.id, e]));
  const next = order.map((id) => byId.get(id)).filter((e): e is SlideElement => !!e);
  return next.length === els.length ? next : els;
}

/** 그룹: the selected objects become one unit (kept next to each other in the stacking order). */
export function groupSelection(els: Elements, sel: string[]): Elements {
  const ids = expandSelection(els, sel);
  if (ids.length < 2) return els;
  const groupId = uid('g');
  const lastAt = Math.max(...ids.map((id) => els.findIndex((e) => e.id === id)));
  const members = els.filter((e) => ids.includes(e.id)).map((e) => ({ ...e, groupId }));
  const before = els.slice(0, lastAt + 1).filter((e) => !ids.includes(e.id));
  return [...before, ...members, ...els.slice(lastAt + 1)];
}

/** 그룹 해제. */
export function ungroupSelection(els: Elements, sel: string[]): Elements {
  // Ungrouping from inside a group takes the whole group apart, not just the member picked.
  const ids = expandSelection(els, sel, new Set());
  return els.map((e) => (ids.includes(e.id) && e.groupId ? { ...e, groupId: undefined, prevGroupId: e.groupId } : e));
}

/** 다시 그룹: the objects of the group the selected object was last in, grouped again. */
export function regroupSelection(els: Elements, sel: string[]): { elements: Elements; ids: string[] } {
  const prev = els.find((e) => sel.includes(e.id) && e.prevGroupId && !e.groupId)?.prevGroupId;
  if (!prev) return { elements: els, ids: [] };
  const ids = els.filter((e) => e.prevGroupId === prev && !e.groupId).map((e) => e.id);
  if (ids.length < 2) return { elements: els, ids: [] };
  const grouped = groupSelection(els, ids);
  const gid = grouped.find((e) => e.id === ids[0])?.groupId;
  return { elements: grouped.map((e) => (ids.includes(e.id) ? { ...e, groupId: gid, prevGroupId: undefined } : e)), ids };
}
export const canRegroup = (els: Elements, sel: string[]) => regroupSelection(els, sel).ids.length > 1;

export const canGroup = (els: Elements, sel: string[]) => selectionUnits(els, sel).length > 1;
export const canUngroup = (els: Elements, sel: string[]) => els.some((e) => sel.includes(e.id) && e.groupId);

/**
 * 회전 and 대칭 are open to the selection: none of its units (a group as a whole) holds a table or
 * chart, which PowerPoint cannot rotate or flip (DeckCraft's NO_TURN).
 */
export const canTurn = (els: Elements, sel: string[]) => {
  const units = selectionUnits(els, sel);
  return units.length > 0 && !units.some((u) => holdsTableOrChart(els.filter((e) => u.members.includes(e.id))));
};

/** 회전: 오른쪽 / 왼쪽으로 90도. A group turns about its own centre. Refused (nothing turns) for a table or chart. */
export function rotateSelection(els: Elements, sel: string[], by: number): Elements {
  if (!canTurn(els, sel)) return els;
  let next = els;
  for (const u of freeUnits(els, sel)) {
    const members = next.filter((e) => u.members.includes(e.id));
    const placed = rotateBoxes(members.map(boxOf), by, members.length > 1);
    next = next.map((e) => { const p = placed.find((x) => x.id === e.id); return p ? { ...e, x: Math.round(p.x), y: Math.round(p.y), rotation: p.rot || undefined } : e; });
  }
  return next;
}

/** 상하 / 좌우 대칭. Refused (nothing flips) for a table or chart. */
export function flipSelection(els: Elements, sel: string[], axis: 'horizontal' | 'vertical'): Elements {
  if (!canTurn(els, sel)) return els;
  let next = els;
  for (const u of freeUnits(els, sel)) {
    const members = next.filter((e) => u.members.includes(e.id));
    const placed = flipBoxes(members.map(boxOf), axis, members.length > 1);
    next = next.map((e) => {
      const p = placed.find((x) => x.id === e.id);
      if (!p) return e;
      const flipped = axis === 'horizontal' ? { flipH: e.flipH ? undefined : true } : { flipV: e.flipV ? undefined : true };
      return { ...e, x: Math.round(p.x), y: Math.round(p.y), rotation: p.rot || undefined, ...flipped };
    });
  }
  return next;
}

export function nudgeSelection(els: Elements, sel: string[], dx: number, dy: number): Elements {
  const ids = freeUnits(els, sel).flatMap((u) => u.members);
  return els.map((e) => (ids.includes(e.id) ? { ...e, x: e.x + dx, y: e.y + dy } : e));
}

export function deleteSelection(slide: Slide, sel: string[]): Partial<Slide> {
  const els = slide.elements ?? [];
  const ids = expandSelection(els, sel);
  const elements = dropLoneGroups(els.filter((e) => !ids.includes(e.id)));
  const animations = slide.animations?.filter((a) => !ids.includes(a.elementId));
  return { elements: elements.length ? elements : undefined, animations: animations?.length ? animations : undefined };
}

/**
 * Copies of `source` with fresh ids (groups stay grouped among themselves), moved by `offset` (or [dx, dy]).
 * A copied connector's end glued to an object copied with it is glued to that copy; an end glued to an
 * object left behind comes unglued, keeping where it is, so a copy never snaps back onto the original
 * (DeckCraft's `reid`, which Morph's connector pairing relies on: f820ab88 · 9166e618).
 */
export function cloneElements(source: Elements, offset: number | [number, number] = 0): Elements {
  const [ox, oy] = typeof offset === 'number' ? [offset, offset] : offset;
  const groups = new Map<string, string>();
  const ids = new Map(source.map((e) => [e.id, uid('el')] as const));
  const end = (x: { id: string; site: number } | undefined) => (x && ids.has(x.id) ? { ...x, id: ids.get(x.id)! } : undefined);
  return dropLoneGroups(source.map((e) => {
    let groupId = e.groupId;
    if (groupId) {
      if (!groups.has(groupId)) groups.set(groupId, uid('g'));
      groupId = groups.get(groupId);
    }
    const copy: SlideElement = { ...e, id: ids.get(e.id)!, groupId, x: e.x + ox, y: e.y + oy };
    if (e.connect) {
      const connect = { from: end(e.connect.from), to: end(e.connect.to) };
      copy.connect = connect.from || connect.to ? connect : undefined;
    }
    return copy;
  }));
}

/**
 * A slide's objects with fresh ids for a copy that goes into another presentation (슬라이드 다시 사용),
 * the references among them following: a connector's glued ends, an animation's object and its
 * trigger, a comment's object. Nothing keeps naming the source slide's ids (DeckCraft 55037911:
 * what belongs to one owner is never shared with another).
 */
export function cloneSlideObjects(slide: Pick<Slide, 'elements' | 'animations' | 'comments'>): Pick<Slide, 'elements' | 'animations' | 'comments'> {
  const ids = new Map((slide.elements ?? []).map((e) => [e.id, uid('el')] as const));
  const to = (id: string) => ids.get(id) ?? id;
  const end = <T extends { id: string }>(x: T | undefined) => (x ? { ...x, id: to(x.id) } : x);
  return {
    elements: slide.elements?.map((e) => ({ ...e, id: to(e.id), ...(e.connect ? { connect: { from: end(e.connect.from), to: end(e.connect.to) } } : {}) })),
    animations: slide.animations?.map((a) => ({ ...a, id: uid('an'), elementId: to(a.elementId), ...(a.trigger ? { trigger: to(a.trigger) } : {}) })),
    // A comment follows the copy of its object; one naming no object of the slide is left on the slide (DeckCraft
    // a0145d81). Each copy is its own comment, with its own id.
    comments: slide.comments?.map(({ elementId, ...c }) => ({ ...c, id: uid('c'), ...(elementId && ids.has(elementId) ? { elementId: ids.get(elementId) } : {}) })),
  };
}

/** 복제 (Ctrl+D): the copies and their ids, to select, set off by `offset` (12 pt; see shapeOps.duplicateOffset). */
export function duplicateSelection(els: Elements, sel: string[], offset: [number, number] = [DUPLICATE_OFFSET, DUPLICATE_OFFSET]): { elements: Elements; ids: string[]; pairs: [string, string][] } {
  const ids = expandSelection(els, sel);
  const sources = els.filter((e) => ids.includes(e.id));
  const copies = cloneElements(sources, offset);
  // A member copied on its own (its group entered) stays in its group, as in DeckCraft's edit.duplicate;
  // a group copied whole keeps the copies grouped among themselves.
  const inCopy = new Set(ids);
  const whole = (gid: string) => els.every((e) => e.groupId !== gid || inCopy.has(e.id));
  const into = new Map<string, SlideElement[]>();
  const loose: SlideElement[] = [];
  sources.forEach((src, i) => {
    if (src.groupId && !whole(src.groupId)) {
      const c = { ...copies[i], groupId: src.groupId };
      copies[i] = c;
      into.set(src.groupId, [...(into.get(src.groupId) ?? []), c]);
    } else loose.push(copies[i]);
  });
  // Copies kept in a group go right after the group's last member, so the group stays together in the stacking order.
  const out: Elements = [];
  els.forEach((e, i) => {
    out.push(e);
    const gid = e.groupId;
    if (gid && into.has(gid) && !els.slice(i + 1).some((x) => x.groupId === gid)) out.push(...into.get(gid)!);
  });
  return { elements: [...out, ...loose], ids: copies.map((c) => c.id), pairs: sources.map((e, i) => [e.id, copies[i].id]) };
}

/** The look Format Painter (서식 복사) carries from one object to another (see formatPainter). */
export type { CopiedStyle } from './formatPainter';
export const copyStyle = copyFormat;
export function pasteStyle(els: Elements, sel: string[], style: CopiedStyle): Elements {
  return paintElements(els, expandSelection(els, sel), style);
}

// ── Insert ────────────────────────────────────────────────────────────────────────────────────
const centred = (w: number, h: number) => ({ x: Math.round((CANVAS_W - w) / 2), y: Math.round((CANVAS_H - h) / 2), w, h });

/** A new preset shape, in the box dragged on the slide (or a default one in the middle). */
export function makeShape(name: string, box?: { x: number; y: number; w: number; h: number }): SlideElement {
  const info = shapeCatalog().find((p) => p.name === name);
  const line = !!info?.line;
  const b = box ?? (line ? centred(480, 0.001) : centred(360, 270));
  if (name === 'textBox') {
    return { id: uid('el'), kind: 'text', text: '텍스트', ...(box ?? centred(800, 200)), fontSize: 64, color: '#ffffff', align: 'center', bold: false, autoFit: !box };
  }
  // Insert › Shapes › Action Buttons do what they show when clicked in the slide show.
  const ACTION_BUTTONS: Record<string, NonNullable<SlideElement['action']>['kind']> = {
    actionButtonForwardNext: 'next', actionButtonBackPrevious: 'prev', actionButtonBeginning: 'first', actionButtonHome: 'first', actionButtonEnd: 'last', actionButtonReturn: 'prev',
  };
  const act = ACTION_BUTTONS[name];
  return {
    ...(act ? { action: { kind: act } } : {}),
    id: uid('el'), kind: 'shape', shape: name, ...b, h: line && b.h < 1 ? 0 : b.h,
    ...(line ? { stroke: '#ffffff', strokeWidth: 6, ...(name === 'straightConnector1' ? { arrowEnd: true } : {}) } : { fill: '#2E6FD8', stroke: '#1B4FA8', strokeWidth: 3 }),
  };
}

export function makeTable(rows: number, cols: number): SlideElement | null {
  const table = newTable(rows, cols);
  if (!table) return null;
  const w = Math.min(1240, cols * 240), h = Math.min(900, rows * 90);
  return { id: uid('el'), kind: 'table', table, ...centred(w, h), fontSize: 32, color: '#ffffff' };
}

export const CHART_SAMPLE: ChartData = sampleChart('column');
export function makeChart(kind: ChartKind): SlideElement {
  return { id: uid('el'), kind: 'chart', chart: sampleChart(kind), ...centred(960, 640), color: '#ffffff' };
}

export const makeIcon = (name: string): SlideElement => ({ id: uid('el'), kind: 'icon', icon: name, ...centred(240, 240), color: '#ffffff' });

/** A pen stroke (canvas points) as an ink object; null when it is too short to keep. */
export function makeInk(points: [number, number][], color: string, width: number, highlighter: boolean): SlideElement | null {
  const s = smoothInk(points, highlighter ? 2.5 : 1.5);
  if (!s || !s.d) return null;
  const pad = width;
  // The path is kept in its own box's coordinates so the object can be moved and stretched.
  const shifted = s.d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x: string, y: string) => `${Math.round((Number(x) - s.x + pad) * 10) / 10} ${Math.round((Number(y) - s.y + pad) * 10) / 10}`);
  const w = Math.max(1, s.w + pad * 2), h = Math.max(1, s.h + pad * 2);
  return { id: uid('el'), kind: 'ink', path: shifted, pathW: w, pathH: h, x: Math.round(s.x - pad), y: Math.round(s.y - pad), w: Math.round(w), h: Math.round(h), stroke: color, strokeWidth: width, opacity: highlighter ? 0.45 : undefined, name: highlighter ? '형광펜' : '잉크' };
}

/** 잉크를 셰이프로: a recognised stroke becomes the shape it draws; anything else stays ink. */
export function inkToShape(points: [number, number][], color: string, width: number): SlideElement | null {
  const r = recognizeStroke(points) ?? engineRecognize(points);
  if (!r) return null;
  const look = { stroke: color, strokeWidth: width, fill: 'transparent' };
  if (r.kind === 'line' || r.kind === 'arrow') {
    const el: SlideElement = { id: uid('el'), kind: 'shape', shape: r.kind === 'arrow' ? 'straightConnector1' : 'line', ...lineBox(r.x0, r.y0, r.x1, r.y1), ...look };
    return r.kind === 'arrow' ? { ...el, arrowEnd: true, name: '화살표' } : el;
  }
  if (r.kind === 'polygon') return makeFreeform(r.points, true, { ...look, name: '다각형' });
  const shape = r.kind === 'rect' ? 'rect' : r.kind === 'ellipse' ? 'ellipse' : 'triangle';
  return { id: uid('el'), kind: 'shape', shape, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), ...look, flipV: r.kind === 'triangle' && r.flipV ? true : undefined };
}

/** The engine's own recogniser, used when ours finds nothing. */
function engineRecognize(points: [number, number][]): RecognizedInk | null {
  try { return recognizeInk(points); } catch { return null; }
}

// ── Animations ────────────────────────────────────────────────────────────────────────────────
export function addAnimation(slide: Slide, elementIds: string[], effect: { id: string; class: SlideAnimation['class']; durationMs: number; options: string[] }): SlideAnimation[] {
  const list = slide.animations ?? [];
  const added = elementIds.map((elementId, i): SlideAnimation => ({
    id: uid('an'), elementId, effect: effect.id, class: effect.class, option: effect.options[0], start: i === 0 ? 'click' : 'with', durationMs: effect.durationMs || 500, delayMs: 0,
  }));
  return [...list, ...added];
}

/** Replace what the selected objects do (the gallery click) — or add when they have no effect yet. */
export function setAnimation(slide: Slide, elementIds: string[], effect: { id: string; class: SlideAnimation['class']; durationMs: number; options: string[] } | null): SlideAnimation[] | undefined {
  const rest = (slide.animations ?? []).filter((a) => !elementIds.includes(a.elementId));
  if (!effect) return rest.length ? rest : undefined;
  return addAnimation({ ...slide, animations: rest }, elementIds, effect);
}

export function moveAnimation(list: SlideAnimation[], id: string, by: -1 | 1): SlideAnimation[] {
  const i = list.findIndex((a) => a.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

// ── Merge Shapes, freeform, connectors ───────────────────────────────────────────────────────
export const pathShapeOf = (e: SlideElement): PathShape => ({
  shape: e.shape ?? (e.kind === 'shape' ? (e.ellipse ? 'ellipse' : e.radius ? 'roundRect' : 'rect') : 'rect'), adj: e.adj, path: e.kind === 'shape' ? e.path : undefined,
  pathW: e.pathW, pathH: e.pathH, x: e.x, y: e.y, w: e.w, h: e.h, rot: e.rotation ?? 0, flipH: !!e.flipH, flipV: !!e.flipV,
});

export const canMerge = (els: Elements, sel: string[]) => els.filter((e) => sel.includes(e.id) && (e.kind === 'shape' || e.kind === 'image')).length >= 2;

/** Merge Shapes: the selected shapes (in the order picked) become new outlines with the first one's look. */
export function mergeSelection(els: Elements, sel: string[], mode: MergeMode): { elements: Elements; ids: string[] } {
  const picked = sel.map((id) => els.find((e) => e.id === id)).filter((e): e is SlideElement => !!e && (e.kind === 'shape' || e.kind === 'image'));
  if (picked.length < 2) return { elements: els, ids: [] };
  const out = mergeShapes(mode, picked.map(pathShapeOf));
  if (!out.length) return { elements: els, ids: [] };
  const first = picked[0];
  const look: Partial<SlideElement> = first.kind === 'shape' ? first : { fill: '#2E6FD8', stroke: '#1B4FA8', strokeWidth: 3 };
  const made: SlideElement[] = out.map((o, i) => ({
    id: uid('el'), kind: 'shape', x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.w), h: Math.round(o.h), path: o.path, pathW: o.pathW, pathH: o.pathH,
    fill: look.fill, stroke: look.stroke, strokeWidth: look.strokeWidth, gradient: look.gradient, dropShadow: look.dropShadow, glow: look.glow, opacity: first.opacity,
    text: i === 0 ? first.text : undefined, color: first.color, fontSize: first.fontSize, name: `자유형 ${i + 1}`,
  }));
  const at = els.findIndex((e) => e.id === first.id);
  const rest = els.filter((e) => !picked.includes(e));
  const insertAt = Math.min(at, rest.length);
  // A group left with one member is no group (merged members leave theirs).
  return { elements: dropLoneGroups([...rest.slice(0, insertAt), ...made, ...rest.slice(insertAt)]), ids: made.map((m) => m.id) };
}

/** A freeform (clicked / dragged points, canvas pixels) as a shape: closed and filled, or an open line. */
export function makeFreeform(points: [number, number][], closed: boolean, look: Partial<SlideElement> = {}, smooth = false): SlideElement | null {
  if (points.length < 2) return null;
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(1, Math.max(...xs) - x), h = Math.max(1, Math.max(...ys) - y);
  // Curve: a smooth line through the clicked points (DeckCraft's freeform_path).
  const d = smooth
    ? freeformPath(points.map((p) => [p[0] - x, p[1] - y]), closed, true)
    : points.map((p, i) => `${i ? 'L' : 'M'}${Math.round((p[0] - x) * 10) / 10} ${Math.round((p[1] - y) * 10) / 10}`).join(' ') + (closed ? ' Z' : '');
  return {
    id: uid('el'), kind: 'shape', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), path: d, pathW: w, pathH: h, name: smooth ? '곡선' : closed ? '자유형: 도형' : '자유형: 자유 곡선',
    ...(closed ? { fill: '#2E6FD8', stroke: '#1B4FA8', strokeWidth: 3 } : { fill: 'transparent', stroke: '#ffffff', strokeWidth: 6 }), ...look,
  };
}

/** A line object from (x0, y0) to (x1, y1): its box and which way it is mirrored. */
export function lineBox(x0: number, y0: number, x1: number, y1: number): Pick<SlideElement, 'x' | 'y' | 'w' | 'h' | 'flipH' | 'flipV'> {
  return { x: Math.round(Math.min(x0, x1)), y: Math.round(Math.min(y0, y1)), w: Math.round(Math.abs(x1 - x0)), h: Math.round(Math.abs(y1 - y0)), flipH: x1 < x0 || undefined, flipV: y1 < y0 || undefined };
}

type SitePt = [number, number];
const boxCentre = (e: Pick<SlideElement, 'x' | 'y' | 'w' | 'h'>): SitePt => [e.x + e.w / 2, e.y + e.h / 2];

/**
 * The connection sites a connector joins when not both are given (DeckCraft shape.connect,
 * ffcb3fe6 · 6cf52800 · 39d8c5d7 · f0c4bd6e). With neither given, each shape uses the site that
 * faces the other along the direction between the shapes' box centres (a box mostly below is left
 * from its bottom), a tie going to the lower site index (an exact diagonal joins bottom to top;
 * shapes with one centre both take site 0). With one given, the other end is the other shape's
 * site closest to it. `a`, `b`: each shape's sites in slide space; `ca`, `cb`: their box centres.
 * `crosses(i, j)`: whether the segment from a's site i to b's site j runs through either shape's
 * inside (`shapeSiteCrossings`). When the facing pair does (a wide header over a child near its
 * right end), the default is the best-aligned pair that crosses neither, the shorter on a tie; when
 * every pair crosses (concentric shapes), the facing pair (DeckCraft b774a93d · 80065e2f · 80ec074a).
 */
export function connectorSites(a: SitePt[], b: SitePt[], ca: SitePt, cb: SitePt, fromSite?: number, toSite?: number, crosses?: (i: number, j: number) => boolean): [number, number] {
  const siteCos = (v: SitePt[], c: SitePt, dx: number, dy: number) => {
    const len = Math.max(Math.hypot(dx, dy), 1e-9);
    return v.map(([x, y]) => { const sx = x - c[0], sy = y - c[1]; return (sx * dx + sy * dy) / (Math.max(Math.hypot(sx, sy), 1e-9) * len); });
  };
  const facing = (cos: number[]) => {
    const best = Math.max(...cos);
    return Math.max(0, cos.findIndex((x) => x >= best - 1e-9));
  };
  const closest = (v: SitePt[], p: SitePt) => {
    let best = 0, d = Infinity;
    v.forEach(([x, y], i) => { const k = Math.hypot(x - p[0], y - p[1]); if (k < d) { d = k; best = i; } });
    return best;
  };
  const has = (i: number | undefined, v: SitePt[]): i is number => i !== undefined && Number.isInteger(i) && i >= 0 && i < v.length;
  const fi = has(fromSite, a) ? fromSite : undefined, ti = has(toSite, b) ? toSite : undefined;
  if (fi !== undefined && ti !== undefined) return [fi, ti];
  if (fi !== undefined) return [fi, closest(b, a[fi])];
  if (ti !== undefined) return [closest(a, b[ti]), ti];
  const dx = cb[0] - ca[0], dy = cb[1] - ca[1];
  const cosA = siteCos(a, ca, dx, dy), cosB = siteCos(b, cb, -dx, -dy);
  const pair: [number, number] = [facing(cosA), facing(cosB)];
  if (!crosses?.(pair[0], pair[1])) return pair;
  let best: [number, number, number, number] | null = null;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      if (crosses(i, j)) continue;
      const score = cosA[i] + cosB[j], len = Math.hypot(b[j][0] - a[i][0], b[j][1] - a[i][1]);
      if (!best || score > best[2] + 1e-9 || (Math.abs(score - best[2]) <= 1e-9 && len < best[3] - 1e-9)) best = [i, j, score, len];
    }
  }
  return best ? [best[0], best[1]] : pair;
}

/** Whether a rectangle's site `i` (0 top, 1 left, 2 bottom, 3 right) faces straight up or down on the
 * slide, on a horizontal edge: the way it faces (-1 up, 1 down), else null (DeckCraft c9b5c52a). */
function rectSiteVertical(e: SlideElement, i: number): number | null {
  const ps = pathShapeOf(e);
  if (ps.shape !== 'rect' || ps.path || !(e.w > 0) || !(e.h > 0) || i < 0 || i > 3) return null;
  const r = ((e.rotation ?? 0) * Math.PI) / 180;
  const turn = ([x, y]: SitePt): SitePt => {
    const fx = e.flipH ? -x : x, fy = e.flipV ? -y : y;
    return [fx * Math.cos(r) - fy * Math.sin(r), fx * Math.sin(r) + fy * Math.cos(r)];
  };
  const [out, edge] = ([[[0, -1], [1, 0]], [[-1, 0], [0, 1]], [[0, 1], [1, 0]], [[1, 0], [0, 1]]] as SitePt[][])[i].map(turn);
  return Math.abs(out[0]) <= Math.abs(out[1]) * 1e-9 && Math.abs(edge[1]) <= Math.abs(edge[0]) * 1e-9 ? Math.sign(out[1]) : null;
}

/** An elbow (bentConnector3) from p0 to p1 turned a quarter, so both its end legs run up or down: its
 * box swaps width and height about the same centre, its flips keep the ends (DeckCraft c9b5c52a). */
function verticalElbow(p0: SitePt, p1: SitePt): Pick<SlideElement, 'x' | 'y' | 'w' | 'h' | 'flipH' | 'flipV' | 'rotation'> {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], w = Math.abs(dy), h = Math.abs(dx);
  return { x: (p0[0] + p1[0] - w) / 2, y: (p0[1] + p1[1] - h) / 2, w, h, rotation: 90, flipH: dy < 0 || undefined, flipV: dx > 0 || undefined };
}

/** Glued connectors follow the objects they join (after a move, resize or rotation). */
export function routeConnectors(els: Elements): Elements {
  if (!els.some((e) => e.connect)) return els;
  const byId = new Map(els.map((e) => [e.id, e]));
  // What did not move is kept as it was, the list too (DeckCraft 4f338e03: rerouting copies only what it changes).
  let changed = false;
  const out = els.map((e) => {
    const next = route(e);
    if (next !== e) changed = true;
    return next;
  });
  return changed ? out : els;

  function route(e: SlideElement): SlideElement {
    if (!e.connect) return e;
    const a = e.connect.from && byId.get(e.connect.from.id), b = e.connect.to && byId.get(e.connect.to.id);
    // An end whose object is gone stays where it is, unglued.
    if (!a || !b) {
      if ((!e.connect.from || a) && (!e.connect.to || b)) return e;
      const connect = { from: a ? e.connect.from : undefined, to: b ? e.connect.to : undefined };
      return connect.from || connect.to ? { ...e, connect } : { ...e, connect: undefined };
    }
    // The sites are read here and the ends placed on them: the engine's shape.connect does not read
    // the sites it is given (its request misses camelCase), so it always took the closest pair.
    const sa = shapeSites(pathShapeOf(a)) as SitePt[], sb = shapeSites(pathShapeOf(b)) as SitePt[];
    if (!sa.length || !sb.length) return e;
    // A site the object does not have (its shape changed, or a file named one it lacks) is chosen
    // again as DeckCraft's shape.connect does for a site left unsaid, and the end keeps the new one.
    // Sites chosen again leave out pairs whose segment runs through either shape (asked of the engine only then).
    let crossings: boolean[][] | null | undefined;
    const crosses = (i: number, j: number) => !!(crossings === undefined ? (crossings = shapeSiteCrossings(pathShapeOf(a), pathShapeOf(b))) : crossings)?.[i]?.[j];
    const [i, j] = connectorSites(sa, sb, boxCentre(a), boxCentre(b), e.connect.from!.site, e.connect.to!.site, crosses);
    const from = i === e.connect.from!.site ? e.connect.from! : { ...e.connect.from!, site: i };
    const to = j === e.connect.to!.site ? e.connect.to! : { ...e.connect.to!, site: j };
    const p0 = sa[i], p1 = sb[j];
    // An elbow between rectangle sites that face each other up and down leaves and enters vertically:
    // it is turned a quarter, whatever its middle leg's adjustment (DeckCraft c9b5c52a · daebfb9f); ends
    // in line stay a straight run. Otherwise it is an ordinary unturned frame again (4b837467).
    const up = e.shape === 'bentConnector3' ? [rectSiteVertical(a, i), rectSiteVertical(b, j)] : [null, null];
    const dy = p1[1] - p0[1];
    const vertical = up[0] !== null && up[1] !== null && Math.abs(p1[0] - p0[0]) > 1e-6 && dy * up[0] > 0 && dy * up[1] < 0;
    const box = vertical ? verticalElbow(p0, p1) : { ...lineBox(p0[0], p0[1], p1[0], p1[1]), rotation: undefined };
    const resited = from !== e.connect.from || to !== e.connect.to;
    const same = !resited && box.x === e.x && box.y === e.y && box.w === e.w && box.h === e.h && !!box.flipH === !!e.flipH && !!box.flipV === !!e.flipV
      && (box.rotation ?? 0) === (e.rotation ?? 0);
    return same ? e : { ...e, ...box, ...(resited ? { connect: { from, to } } : {}) };
  }
}
