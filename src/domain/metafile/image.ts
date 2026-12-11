// Metafile pictures as ordinary images: an SVG blob, or (with a DOM) a PNG drawn from it, so every
// place that shows or processes pictures (img, canvas, createImageBitmap) can use them.
import { isMetafile, metafileToSvg } from './index';

/** File types offered wherever a picture is chosen. */
export const METAFILE_ACCEPT = '.wmf,.emf';
export const isMetafileName = (name: string | undefined | null) => /\.(wmf|emf)$/i.test(name ?? '');

const hasDom = () => typeof document !== 'undefined' && typeof Image !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';

/** Draws an SVG string into a PNG (about `long` px on the longer side). Null when no canvas is available or the drawing fails. */
async function rasterize(svg: string, w: number, h: number, long: number): Promise<Blob | null> {
  if (!hasDom()) return null;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('svg')); img.src = url; });
    const k = long / Math.max(w, h, 1);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    if (!g) return null;
    g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A metafile's bytes as an image blob (PNG when a DOM can draw it, else SVG); null when it cannot be read. */
export async function metafileToBlob(bytes: ArrayBuffer | ArrayBufferView): Promise<Blob | null> {
  const r = metafileToSvg(bytes);
  if (!r) return null;
  const long = Math.min(3000, Math.max(1024, Math.max(r.width, r.height) * 2));
  return (await rasterize(r.svg, r.width, r.height, long)) ?? new Blob([r.svg], { type: 'image/svg+xml' });
}

/** The size, in pixels at 96 dpi, a metafile picture is meant to have. */
export function metafileSize(bytes: ArrayBuffer | ArrayBufferView): { width: number; height: number } | null {
  const r = metafileToSvg(bytes);
  return r ? { width: r.width, height: r.height } : null;
}

/**
 * The size, in pixels at 96 dpi, of a metafile whose header gives a physical frame; null for any
 * other metafile (DeckCraft 221ffdcd, 2ee28497). Only a placeable WMF's box (with its units per inch)
 * and an EMF frame with its device calibration measure the picture; a plain WMF draws in logical
 * units and an EMF without calibration in device units, which are not the picture's natural size.
 */
export function metafileFrameSize(input: ArrayBuffer | ArrayBufferView): { width: number; height: number } | null {
  const u8 = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (!hasFrameInPoints(u8)) return null;
  const size = metafileSize(u8);
  return size && size.width > 0 && size.height > 0 ? size : null;
}

function hasFrameInPoints(b: Uint8Array): boolean {
  if (b.length < 18) return false;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o: number) => (o + 4 <= b.length ? v.getUint32(o, true) : 0);
  const i32 = (o: number) => (o + 4 <= b.length ? v.getInt32(o, true) : 0);
  const i16 = (o: number) => (o + 2 <= b.length ? v.getInt16(o, true) : 0);
  const u16 = (o: number) => (o + 2 <= b.length ? v.getUint16(o, true) : 0);
  if (u32(0) === 0x9ac6cdd7) {
    // Placeable WMF: left, top, right, bottom, then units per inch.
    return i16(10) > i16(6) && i16(12) > i16(8) && u16(14) > 0;
  }
  if (u32(0) === 1 && u32(40) === 0x464d4520) {
    // EMF: rclFrame (0.01 mm), and szlDevice with szlMillimeters (or the micrometre extension) as calibration.
    const frame = i32(32) > i32(24) && i32(36) > i32(28);
    const pixels = i32(72) > 0 && i32(76) > 0;
    const mm = i32(80) > 0 && i32(84) > 0;
    let end = Math.min(u32(4), b.length);
    if (u32(60) !== 0) end = Math.min(end, u32(64));
    if (end >= 100 && u32(88) !== 0) end = Math.min(end, u32(92));
    const um = end >= 108 && i32(100) > 0 && i32(104) > 0;
    return frame && pixels && (mm || um);
  }
  return false;
}

/** {@link metafileFrameSize} of a picture file or blob that is a metafile; null for any other picture. */
export async function metafileBlobFrameSize(blob: Blob, name?: string): Promise<{ width: number; height: number } | null> {
  if (!(await looksLikeMetafile(blob, name))) return null;
  try {
    return metafileFrameSize(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

const PREFIX = 64;

/**
 * A picture file or blob as something the editor can show: a metafile (by its bytes, or by its
 * .wmf / .emf name) is converted; anything else comes back as it is.
 */
export async function pictureBlob(blob: Blob, name?: string): Promise<Blob> {
  if (!(await looksLikeMetafile(blob, name))) return blob;
  try {
    return (await metafileToBlob(await blob.arrayBuffer())) ?? blob;
  } catch {
    return blob;
  }
}

/** A metafile by its .wmf / .emf name, a metafile or unknown type, and its first bytes. */
async function looksLikeMetafile(blob: Blob, name?: string): Promise<boolean> {
  const type = blob.type;
  const maybe = isMetafileName(name) || isMetafileName((blob as File).name) || !type || /emf|wmf|octet-stream|metafile/i.test(type);
  if (!maybe || blob.size < 18) return false;
  try {
    return isMetafile(new Uint8Array(await blob.slice(0, PREFIX).arrayBuffer()));
  } catch {
    return false;
  }
}

/**
 * The size a picture file that is a metafile (found as `pictureBlob` finds one) is meant to have,
 * from its frame; null for any other picture. The browser's image decoder can't size an EMF or WMF
 * (DeckCraft be6c83ac: the photo album lays a metafile out with its own aspect, not 4:3).
 */
export async function metafileBlobSize(blob: Blob, name?: string): Promise<{ width: number; height: number } | null> {
  if (!(await looksLikeMetafile(blob, name))) return null;
  try {
    return metafileSize(await blob.arrayBuffer());
  } catch {
    return null;
  }
}
