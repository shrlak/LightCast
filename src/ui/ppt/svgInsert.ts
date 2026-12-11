// Where an inserted SVG picture goes: its own aspect, centred on the slide, so the selection frame
// hugs the drawing (a vector has no pixels to run out of, so any size is sharp).
import { isSvgBlob, prepareMediaBlob, svgIntrinsicSize } from '../../domain/svgPicture';
import { CANVAS_H, CANVAS_W } from '../../domain/canvas';
import { metafileBlobFrameSize } from '../../domain/metafile/image';

/** The box for an SVG blob that fits 1000 × 760 canvas px (or its own size when smaller); null when `blob` is not an SVG. */
export async function svgPictureBox(file: Blob): Promise<{ x: number; y: number; w: number; h: number } | null> {
  const blob = await prepareMediaBlob(file);
  if (!isSvgBlob(blob)) return null;
  let size: { w: number; h: number } | null = null;
  try { size = svgIntrinsicSize(await blob.text()); } catch { /* no size */ }
  if (!size) return null;
  const own = { w: size.w * 1.5, h: size.h * 1.5 }; // CSS px → canvas px (96 dpi → 144 per inch)
  const k = Math.min(1000 / own.w, 760 / own.h);
  // A small drawing is shown at least 400 px wide: a logo drawn 24 px wide is still a usable object.
  const scale = Math.max(k < 1 ? k : 1, Math.min(k, 400 / Math.max(own.w, own.h)));
  const w = own.w * scale, h = own.h * scale;
  return { x: Math.round((CANVAS_W - w) / 2), y: Math.round((CANVAS_H - h) / 2), w: Math.round(w), h: Math.round(h) };
}

/**
 * The box for a Windows metafile picture (.wmf, .emf) with a physical frame: its own size, shrunk (never
 * enlarged) to fit 90% of the slide and centred, as DeckCraft's Insert Picture does (221ffdcd, 2ee28497).
 * Null for any other file, and for a metafile without a frame in physical units (plain WMF, EMF without
 * device calibration), which keeps the caller's default box.
 */
export async function metafilePictureBox(file: Blob, name?: string): Promise<{ x: number; y: number; w: number; h: number } | null> {
  const size = await metafileBlobFrameSize(file, name);
  return size ? framedBox(size.width, size.height) : null;
}

/** A picture `w` × `h` CSS px (96 dpi) on the slide: canvas px at 144 per inch, within 90% of the slide, centred. */
export function framedBox(w: number, h: number): { x: number; y: number; w: number; h: number } {
  const own = { w: w * 1.5, h: h * 1.5 };
  const k = Math.min((CANVAS_W * 0.9) / Math.max(own.w, 1), (CANVAS_H * 0.9) / Math.max(own.h, 1), 1);
  const bw = own.w * k, bh = own.h * k;
  return { x: Math.round((CANVAS_W - bw) / 2), y: Math.round((CANVAS_H - bh) / 2), w: Math.round(bw), h: Math.round(bh) };
}
