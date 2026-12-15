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
const forced: Key = (e) => (e.name?.startsWith('!!') ? `n:${e.name}` : null);
const passes: [Key, boolean][] = [
  [(e) => (e.name ? `n:${e.name}` : null), true],
  [(e) => (e.text?.trim() ? `t:${e.kind}:${e.text}` : null), false],
  [(e) => (!e.text?.trim() && e.shape ? `g:${e.kind}:${e.shape}` : null), true],
];

/** A line or connector: Morph pairs these after the objects they join (DeckCraft 9166e618). */
const isConnector = (e: SlideElement) => !!e.connect || (e.kind === 'shape' && /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/.test(e.shape ?? ''));

/**
 * How a connector is filed for pairing: `any` is the plain rule (objects, and every candidate
 * connector); `unsupported`, a connector glued to nothing or to something not on the slide;
 * `unpaired`, one glued to an object that has no counterpart; `e:…`, its ends in order, each as the
 * old slide's id of the object it is glued to and the glue site.
 */
type Attachment = 'any' | 'unsupported' | 'unpaired' | `e:${string}`;
/** Each object (not connector) of a slide → the old slide's id of the object it corresponds to, if any. */
type Targets = Map<string, string | null>;
function attachmentOf(e: SlideElement, targets: Targets): Attachment {
  const ends = [e.connect?.from, e.connect?.to];
  if (!ends[0] && !ends[1]) return 'unsupported';
  if (ends.some((x) => x && !targets.has(x.id))) return 'unsupported';
  const out: string[] = [];
  for (const x of ends) {
    if (!x) { out.push('-'); continue; }
    const partner = targets.get(x.id);
    if (!partner) return 'unpaired';
    out.push(`${partner}#${x.site}`);
  }
  return `e:${JSON.stringify(out)}`;
}

/** Pairs of (old object id, new object id); each object is used once. Each pass indexes the
 * unused new objects by key — a strict pass by key and content signature — so a lookup never scans
 * candidates that are other objects, and an incompatible same-named candidate is passed over for
 * the next compatible one. Matching stays linear in the two object lists (DeckCraft #2467).
 *
 * Lines and connectors are paired last (DeckCraft 9166e618 · f820ab88 · 59a93195): a connector glued
 * to objects pairs with one glued, in the same order and at the same sites, to their counterparts, and
 * before any fallback. An object left without a partner (its text or outline edited) still counts as
 * the counterpart of a same-kind, same-named one left over on the other slide, for its connectors only.
 * A connector glued to an object without a counterpart pairs only with one glued to nothing known; a
 * connector glued to nothing known pairs as any object does. A forced `!!name` pairs anything first. */
export function morphPairs(a: SlideElement[], b: SlideElement[]): [string, string][] {
  const pairs: [string, string][] = [];
  const usedA = new Set<number>(), usedB = new Set<number>();
  const sigsA = new Map<number, string[]>(), sigsB = new Map<number, string[]>();
  const sigs = (cache: Map<number, string[]>, i: number, e: SlideElement) => {
    let s = cache.get(i);
    if (!s) cache.set(i, (s = signatures(e)));
    return s;
  };
  /** `scope(e, old)`: the attachment `e` is filed under, or null when this pass leaves it out. */
  const runPass = (key: Key, strict: boolean, scope: (e: SlideElement, old: boolean) => Attachment | null) => {
    // Queues of unused new objects (by index, in slide order); used ones are dropped lazily from
    // the front, so a candidate filed under several signatures is retired from all of them.
    const index = new Map<string, number[]>();
    const heads = new Map<string, number>();
    const file = (id: string, j: number) => {
      const q = index.get(id);
      if (q) q.push(j);
      else index.set(id, [j]);
    };
    b.forEach((e, j) => {
      if (usedB.has(j)) return;
      const at = scope(e, false);
      const k = at && key(e);
      if (!at || !k) return;
      for (const s of strict ? sigs(sigsB, j, e) : ['']) {
        if (at === 'unsupported' || at.startsWith('e:')) file(`${k}\u0000${at}\u0000${s}`, j);
        file(`${k}\u0000any\u0000${s}`, j);
      }
    });
    if (!index.size) return;
    const front = (id: string) => {
      const q = index.get(id);
      if (!q) return undefined;
      let h = heads.get(id) ?? 0;
      while (h < q.length && usedB.has(q[h])) h++;
      heads.set(id, h);
      return q[h];
    };
    const take = (k: string, at: Attachment, i: number, e: SlideElement) => {
      let j: number | undefined;
      for (const s of strict ? sigs(sigsA, i, e) : ['']) {
        const c = front(`${k}\u0000${at}\u0000${s}`);
        if (c !== undefined && (j === undefined || c < j)) j = c;
      }
      return j;
    };
    // Connectors whose ends have counterparts go first and take only an exact match, so one with an
    // unresolved end cannot take the candidate they wait for (59a93195).
    for (const exactOnly of [true, false]) {
      a.forEach((e, i) => {
        if (usedA.has(i)) return;
        const at = scope(e, true);
        if (!at || (exactOnly && !at.startsWith('e:'))) return;
        const k = key(e);
        if (!k) return;
        const j = at === 'any' || at === 'unsupported' ? take(k, 'any', i, e)
          : at === 'unpaired' ? take(k, 'unsupported', i, e)
          : take(k, at, i, e) ?? (exactOnly ? undefined : take(k, 'unsupported', i, e));
        if (j === undefined) return;
        usedA.add(i);
        usedB.add(j);
        pairs.push([e.id, b[j].id]);
      });
    }
  };
  runPass(forced, false, () => 'any');
  for (const [key, strict] of passes) runPass(key, strict, (e) => (isConnector(e) ? null : 'any'));
  if (a.some(isConnector) && b.some(isConnector)) {
    const ta: Targets = new Map(a.filter((e) => !isConnector(e)).map((e) => [e.id, null]));
    const tb: Targets = new Map(b.filter((e) => !isConnector(e)).map((e) => [e.id, null]));
    for (const [x, y] of pairs) if (ta.has(x) && tb.has(y)) { ta.set(x, x); tb.set(y, x); }
    // Objects left over on both slides with the same kind and name correspond as connector ends (f820ab88).
    const left = new Map<string, string[]>();
    for (const e of a) if (!isConnector(e) && e.name && ta.get(e.id) === null) {
      const k = `${e.kind}\u0000${e.name}`;
      left.set(k, [...(left.get(k) ?? []), e.id]);
    }
    for (const e of b) {
      if (isConnector(e) || !e.name || tb.get(e.id) !== null) continue;
      const from = left.get(`${e.kind}\u0000${e.name}`)?.shift();
      if (from !== undefined) { ta.set(from, from); tb.set(e.id, from); }
    }
    for (const [key, strict] of passes) runPass(key, strict, (e, old) => (isConnector(e) ? attachmentOf(e, old ? ta : tb) : null));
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

/** The text of an object with its own list markers, for the fading halves of a text morph. */
const textOf = (e: SlideElement): Partial<SlideElement> => ({ text: e.text, runs: e.runs, paragraphs: e.paragraphs, list: e.list, bulletPicture: e.bulletPicture, bulletStyle: e.bulletStyle });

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
      // Each text keeps its own list markers, picture bullets too (DeckCraft 76b7fe2b): the moving look
      // switches at the half way, the old text's bullets must not turn into the new one's.
      f.fadingOut.push({ ...m, id: `${ia}~old`, ...textOf(ea), opacity: (m.opacity ?? 1) * (1 - t) });
      f.fadingIn.push({ ...m, ...textOf(eb), opacity: (m.opacity ?? 1) * t });
    }
  }
  const pa = new Set(pairs.map((p) => p[0])), pb = new Set(pairs.map((p) => p[1]));
  f.oldOnly = a.filter((e) => !pa.has(e.id)).map((e) => ({ ...e, opacity: (e.opacity ?? 1) * (1 - t) }));
  f.newOnly = b.filter((e) => !pb.has(e.id)).map((e) => ({ ...e, opacity: (e.opacity ?? 1) * t }));
  return f;
}
