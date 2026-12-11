// DeckCraft sync a198bef..5351641: a Windows metafile inserted as a picture takes its own frame size, and only a
// physical frame (a placeable WMF's box, an EMF frame with device calibration) sets it (221ffdcd, 2ee28497); the
// Symbol-font fallback leaves code 0x60, the radical-extender fragment, unmapped instead of drawing a grave accent
// (2a1e9a50).
import { describe, expect, it } from 'vitest';
import { metafileBlobFrameSize, metafileFrameSize, metafileSize } from '../src/domain/metafile/image';
import { framedBox, metafilePictureBox } from '../src/ui/ppt/svgInsert';
import { symbolFallbackChar, symbolText } from '../src/domain/symbolFont';
import { CANVAS_H, CANVAS_W } from '../src/domain/canvas';

class B {
  a: number[] = [];
  u8(...v: number[]) { this.a.push(...v.map((x) => x & 255)); return this; }
  u16(...v: number[]) { for (const x of v) this.u8(x, x >> 8); return this; }
  u32(...v: number[]) { for (const x of v) this.u8(x, x >> 8, x >> 16, x >>> 24); return this; }
  get bytes(): Uint8Array<ArrayBuffer> { return new Uint8Array(this.a); }
}

/** RECTANGLE: size (7 words), function, then bottom, right, top, left. */
const rectangle = (b: B, w: number, h: number) => b.u32(7).u16(0x041b).u16(h, w, 0, 0);

/** A placeable WMF: a `w` x `h` unit box at `inch` units per inch, with one rectangle filling it. */
function placeableWmf(w: number, h: number, inch: number): Uint8Array<ArrayBuffer> {
  const b = new B();
  b.u32(0x9ac6cdd7).u16(0).u16(0, 0, w, h).u16(inch).u32(0).u16(0);
  b.u16(1, 9, 0x300).u32(9 + 7 + 3).u16(0).u32(7).u16(0);
  rectangle(b, w, h);
  b.u32(3).u16(0);
  return b.bytes;
}

/** A plain WMF with no placeable header: a 200 x 100 rectangle in logical units (DeckCraft's plain_wmf). */
function plainWmf(): Uint8Array<ArrayBuffer> {
  const b = new B();
  b.u16(1, 9, 0x300).u32(9 + 7 + 3).u16(0).u32(7).u16(0);
  rectangle(b, 200, 100);
  b.u32(3).u16(0);
  return b.bytes;
}

/** An EMF whose frame is `wmm` x `hmm` millimetres; `calibrated` adds the device's pixel and millimetre size. */
function emf(wmm: number, hmm: number, calibrated = true): Uint8Array<ArrayBuffer> {
  const h = new B();
  const [dw, dh, mw, mh] = calibrated ? [1000, 1000, 250, 250] : [0, 0, 0, 0];
  const pxw = Math.round(wmm * 4), pxh = Math.round(hmm * 4);
  h.u32(1, 88).u32(0, 0, pxw, pxh).u32(0, 0, wmm * 100, hmm * 100).u32(0x464d4520, 0x10000, 0, 0).u16(1, 0).u32(0, 0, 0).u32(dw, dh, mw, mh);
  // RECTANGLE (43) filling the bounds, then EOF (14).
  h.u32(43, 24, 0, 0, pxw, pxh);
  h.u32(14, 20, 0, 16, 20);
  const out = h.bytes;
  new DataView(out.buffer).setUint32(48, out.length, true);
  return out;
}

describe('Insert › Picture: a metafile takes its own frame size (DeckCraft 221ffdcd)', () => {
  it('a placeable WMF is sized from its box and units per inch, kept 2:1, centred on the slide', async () => {
    const bytes = placeableWmf(200, 100, 100); // 2 x 1 inch
    expect(metafileFrameSize(bytes)).toEqual({ width: 192, height: 96 });
    const box = await metafilePictureBox(new Blob([bytes]), 'logo.wmf');
    expect(box).toEqual({ x: (CANVAS_W - 288) / 2, y: (CANVAS_H - 144) / 2, w: 288, h: 144 });
  });

  it('an EMF with device calibration is sized from its frame (50 x 25 mm), keeping its 2:1 aspect', async () => {
    const size = metafileFrameSize(emf(50, 25))!;
    expect(size.width).toBeCloseTo((50 / 25.4) * 96, 3);
    expect(size.height).toBeCloseTo((25 / 25.4) * 96, 3);
    const box = (await metafilePictureBox(new Blob([emf(50, 25)]), 'chart.emf'))!;
    expect(box.w / box.h).toBeCloseTo(2, 1);
    expect(Math.abs(box.x + box.w / 2 - CANVAS_W / 2)).toBeLessThanOrEqual(1);
  });

  it('a metafile larger than the slide is shrunk to fit 90% of it; a small one is never enlarged', () => {
    const big = framedBox(3000, 1000);
    expect(big.w).toBe(Math.round(CANVAS_W * 0.9));
    expect(big.w / big.h).toBeCloseTo(3, 1);
    const tall = framedBox(500, 2000);
    expect(tall.h).toBe(Math.round(CANVAS_H * 0.9));
    expect(framedBox(40, 20)).toMatchObject({ w: 60, h: 30 });
  });
});

describe('only a physical frame sets the size (DeckCraft 2ee28497)', () => {
  it('a plain WMF measures its drawing in logical units: no frame size, the default box stays', async () => {
    const bytes = plainWmf();
    expect(metafileSize(bytes)).not.toBeNull(); // it still draws
    expect(metafileFrameSize(bytes)).toBeNull();
    expect(await metafilePictureBox(new Blob([bytes]), 'plain.wmf')).toBeNull();
  });

  it('an EMF without device calibration, and a placeable WMF without units per inch, keep the default box', async () => {
    expect(metafileFrameSize(emf(50, 25, false))).toBeNull();
    expect(metafileFrameSize(placeableWmf(200, 100, 0))).toBeNull();
    expect(await metafilePictureBox(new Blob([emf(50, 25, false)]), 'device.emf')).toBeNull();
  });

  it('a picture that is not a metafile has no frame size', async () => {
    const png = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(64).fill(0)])], { type: 'image/png' });
    expect(await metafileBlobFrameSize(png, 'photo.png')).toBeNull();
    expect(await metafilePictureBox(png, 'photo.png')).toBeNull();
  });
});

describe('Symbol font fallback: code 0x60 is not drawn as a grave accent (DeckCraft 2a1e9a50)', () => {
  it('0x60, the radical-extender fragment, stays unmapped; the ASCII codes beside it and table codes still map', () => {
    expect(symbolFallbackChar('', 'Symbol')).toBeUndefined();
    expect(symbolFallbackChar('', 'Symbol')).toBe('<');
    expect(symbolFallbackChar('', 'Symbol')).toBe('_');
    expect(symbolFallbackChar('', 'Symbol')).toBe('α');
  });

  it('a Symbol run keeps the fragment code rather than turning it into "`"', () => {
    expect(symbolText('', 'Symbol')).toBe('α');
    expect(symbolText('', 'Symbol')).not.toContain('`');
  });
});
