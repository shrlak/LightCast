// Transitions › Morph, as DeckCraft does it (crates/anim/src/morph.rs): objects on the two slides
// are paired — first by a forced `!!name` (pairs anything), then by name when the two are the same
// object, then by the same kind and text, then by the same kind and preset shape when neither
// carries text and they are the same object — and each pair moves, resizes, turns (the short way
// round) and changes colour from the old slide's look to the new one. Objects with no partner fade
// out (old) or in (new). "The same object" (DeckCraft #2467) means the same content apart from what
// Morph interpolates, or a difference only in the outline of a shape or picture, or only in a
// picture's crop: a same-named object with other text or another picture fades in place.
import type { SlideElement } from './types';

/** What Morph interpolates or what only identifies an object: left out of its content. Group ids
 * are identity too: LightCast's groups are flat, so a duplicated group is members with new ids and
 * a new `groupId` — they are still the same objects as the group they were copied from. */
const IDENTITY = new Set<string>([
  'id', 'name', 'x', 'y', 'w', 'h', 'rotation', 'flipH', 'flipV', 'opacity', 'color', 'stroke', 'fontSize',
  'groupId', 'groupName', 'prevGroupId',
  'fill', 'gradient', 'gradientStops', 'gradientAngle', 'gradientType', 'gradientScaled', 'gradientCenter',
  'gradientPath', 'gradientFocus', 'gradientTile', 'gradientFlip', 'fillImage', 'pattern', 'fillTransparency',
]);
/** An outline Morph can turn into another (DeckCraft's geometry of shapes, pictures and connectors). */
const GEOMETRY = ['shape', 'adj', 'radius', 'ellipse', 'maskShape'];
const outlined = (e: SlideElement) => e.kind === 'shape' || e.kind === 'image';

/** A stable text of a value: keys sorted, undefined left out, -0 written as 0 (JSON's own rule). */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stable(x))).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** An object's content apart from `drop`; a glued connector keeps its sites but not the ids of the
 * objects it is glued to (a duplicated group's connector is glued to the copies). */
function contentOf(e: SlideElement, drop: readonly string[] = []): string {
  const c: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e)) if (!IDENTITY.has(k) && !drop.includes(k)) c[k] = v;
  if (e.connect) c.connect = { from: e.connect.from && { site: e.connect.from.site }, to: e.connect.to && { site: e.connect.to.site } };
  return stable(c);
}

/** The content signatures a strict pass files an object under: its exact content, its content
 * without the outline (shapes and pictures) and without the crop (pictures). Two objects are the
 * same object when they share one of these. */
function signatures(e: SlideElement): string[] {
  const s = [`=${contentOf(e)}`];
  if (outlined(e)) s.push(`g${contentOf(e, GEOMETRY)}`);
  if (e.kind === 'image') s.push(`c${contentOf(e, ['crop'])}`);
  return s;
}

/** Whether `a` and `b` are the same object for Morph's name and geometry passes. */
export function sameMorphObject(a: SlideElement, b: SlideElement): boolean {
  const sb = new Set(signatures(b));
  return signatures(a).some((s) => sb.has(s));
}

type Key = (e: SlideElement) => string | null;
const passes: [Key, boolean][] = [
  [(e) => (e.name?.startsWith('!!') ? `n:${e.name}` : null), false],
  [(e) => (e.name ? `n:${e.name}` : null), true],
  [(e) => (e.text?.trim() ? `t:${e.kind}:${e.text}` : null), false],
  [(e) => (!e.text?.trim() && e.shape ? `g:${e.kind}:${e.shape}` : null), true],
];

/** Pairs of (old object id, new object id); each object is used once. Each pass indexes the
 * unused new objects by key — a strict pass by key and content signature — so a lookup never scans
 * candidates that are other objects, and an incompatible same-named candidate is passed over for
 * the next compatible one. Matching stays linear in the two object lists (DeckCraft #2467). */
export function morphPairs(a: SlideElement[], b: SlideElement[]): [string, string][] {
  const pairs: [string, string][] = [];
  const usedA = new Set<number>(), usedB = new Set<number>();
  const sigsA = new Map<number, string[]>(), sigsB = new Map<number, string[]>();
  const sigs = (cache: Map<number, string[]>, i: number, e: SlideElement) => {
    let s = cache.get(i);
    if (!s) cache.set(i, (s = signatures(e)));
    return s;
  };
  for (const [key, strict] of passes) {
    // Queues of unused new objects (by index, in slide order); used ones are dropped lazily from
    // the front, so a candidate filed under several signatures is retired from all of them.
    const index = new Map<string, number[]>();
    const heads = new Map<string, number>();
    b.forEach((e, j) => {
      if (usedB.has(j)) return;
      const k = key(e);
      if (!k) return;
      for (const s of strict ? sigs(sigsB, j, e) : ['']) {
        const q = index.get(`${k}\u0000${s}`);
        if (q) q.push(j);
        else index.set(`${k}\u0000${s}`, [j]);
      }
    });
    if (!index.size) continue;
    const front = (id: string) => {
      const q = index.get(id);
      if (!q) return undefined;
      let h = heads.get(id) ?? 0;
      while (h < q.length && usedB.has(q[h])) h++;
      heads.set(id, h);
      return q[h];
    };
    a.forEach((e, i) => {
      if (usedA.has(i)) return;
      const k = key(e);
      if (!k) return;
      let j: number | undefined;
      for (const s of strict ? sigs(sigsA, i, e) : ['']) {
        const c = front(`${k}\u0000${s}`);
        if (c !== undefined && (j === undefined || c < j)) j = c;
      }
      if (j === undefined) return;
      usedA.add(i);
      usedB.add(j);
      pairs.push([e.id, b[j].id]);
    });
  }
  return pairs;
}

/** Cubic smoothstep, DeckCraft's Morph easing. */
export const smooth = (p: number) => { const t = Math.max(0, Math.min(1, p)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function mixHex(a: string | undefined, b: string | undefined, t: number): string | undefined {
  const re = /^#([0-9a-f]{6})$/i;
  if (!a || !b || !re.test(a) || !re.test(b)) return t < 0.5 ? a : b;
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(lerp((ca >> s) & 255, (cb >> s) & 255, t));
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}

/** An object between its old and new look at `t` (0..1, already eased). */
export function morphElement(a: SlideElement, b: SlideElement, t: number): SlideElement {
  let d = ((((b.rotation ?? 0) - (a.rotation ?? 0)) % 360) + 360) % 360;
  if (d > 180) d -= 360;
  const late = t >= 0.5;
  return {
    ...(late ? b : a),
    id: b.id,
    x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t),
    rotation: (a.rotation ?? 0) + d * t || undefined,
    fill: mixHex(a.fill, b.fill, t), color: mixHex(a.color, b.color, t), stroke: mixHex(a.stroke, b.stroke, t),
    fontSize: a.fontSize && b.fontSize ? lerp(a.fontSize, b.fontSize, t) : (late ? b : a).fontSize,
    opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, t),
  };
}

export interface MorphFrame {
  /** Paired objects with the same content, drawn once between their two looks. */
  moving: SlideElement[];
  /** Paired objects whose text changes: the old one fading out and the new one in, both moving. */
  fadingOut: SlideElement[];
  fadingIn: SlideElement[];
  /** Unpaired objects: old ones fade out, new ones fade in, where they are. */
  oldOnly: SlideElement[];
  newOnly: SlideElement[];
}

/** One frame of Morph at `progress` (0..1). `pairs` from `morphPairs(a, b)` can be passed in so a
 * transition pairs its two slides once rather than on every frame. */
export function morphFrame(a: SlideElement[], b: SlideElement[], progress: number, pairs: [string, string][] = morphPairs(a, b)): MorphFrame {
  const t = smooth(progress);
  const A = new Map(a.map((e) => [e.id, e])), B = new Map(b.map((e) => [e.id, e]));
  const f: MorphFrame = { moving: [], fadingOut: [], fadingIn: [], oldOnly: [], newOnly: [] };
  for (const [ia, ib] of pairs) {
    const ea = A.get(ia)!, eb = B.get(ib)!;
    const m = morphElement(ea, eb, t);
    if ((ea.text ?? '') === (eb.text ?? '')) f.moving.push(m);
    else {
      f.fadingOut.push({ ...m, id: `${ia}~old`, text: ea.text, runs: ea.runs, paragraphs: ea.paragraphs, opacity: (m.opacity ?? 1) * (1 - t) });
      f.fadingIn.push({ ...m, text: eb.text, runs: eb.runs, paragraphs: eb.paragraphs, opacity: (m.opacity ?? 1) * t });
    }
  }
  const pa = new Set(pairs.map((p) => p[0])), pb = new Set(pairs.map((p) => p[1]));
  f.oldOnly = a.filter((e) => !pa.has(e.id)).map((e) => ({ ...e, opacity: (e.opacity ?? 1) * (1 - t) }));
  f.newOnly = b.filter((e) => !pb.has(e.id)).map((e) => ({ ...e, opacity: (e.opacity ?? 1) * t }));
  return f;
}
