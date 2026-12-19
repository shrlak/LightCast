// DeckCraft sync 20, PDF export resolution: 더 작은 PDF(150DPI) in Print's PDF (slides, handouts, notes) and Export
// (06ee9a0d, efc23388). Off by default; on, the pictures in the PDF are resampled to 150 DPI at their printed size.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CSS_DPI, SMALLER_PDF_DPI, SMALLER_PDF_LABEL, keepResampled, pdfPictureSize, pdfPictureType, pdfResolution } from '../src/domain/pdfResolution';

// A picture filling a landscape A4 slide page (277 mm wide, 4:3), drawn from a 4000 × 3000 photo.
const mm = (x: number) => (x / 25.4) * CSS_DPI;
const page = { naturalWidth: 4000, naturalHeight: 3000, boxWidth: mm(277), boxHeight: mm(277) * 0.75 };

describe('더 작은 PDF(150DPI) (DeckCraft 06ee9a0d, efc23388)', () => {
  it('is off unless asked for, and then means 150 DPI', () => {
    expect(pdfResolution(false)).toBeUndefined();
    expect(pdfResolution(true)).toBe(150);
    expect(SMALLER_PDF_DPI).toBe(150);
    expect(SMALLER_PDF_LABEL).toBe('더 작은 PDF(150DPI)');
  });

  it('off keeps every picture as it is', () => {
    expect(pdfPictureSize(page, pdfResolution(false))).toBeNull();
  });

  it('on resamples a large picture to 150 DPI at its printed size, in its own proportions', () => {
    const s = pdfPictureSize(page, pdfResolution(true))!;
    expect(s.width).toBe(Math.round((277 / 25.4) * 150)); // 1636
    expect(s.width).toBeLessThan(page.naturalWidth);
    expect(s.width / s.height).toBeCloseTo(4 / 3, 2);
  });

  it('a lower DPI gives a smaller picture: 150 against 200 is 3:4', () => {
    const at150 = pdfPictureSize(page, 150)!;
    const at200 = pdfPictureSize(page, 200)!;
    expect(at150.width).toBeLessThan(at200.width);
    expect(at150.width / at200.width).toBeCloseTo(3 / 4, 2);
    expect(at150.height / at200.height).toBeCloseTo(3 / 4, 2);
  });

  it('a handout frame is printed smaller, so its picture needs fewer pixels than a full page', () => {
    const full = pdfPictureSize(page, 150)!;
    const sixUp = pdfPictureSize({ ...page, boxWidth: page.boxWidth / 2, boxHeight: page.boxHeight / 2 }, 150)!;
    expect(sixUp.width).toBeLessThan(full.width);
  });

  it('never enlarges a picture already at or under 150 DPI', () => {
    expect(pdfPictureSize({ ...page, naturalWidth: 800, naturalHeight: 600 }, 150)).toBeNull();
    expect(pdfPictureSize({ ...page, boxWidth: 0 }, 150)).toBeNull();
  });

  it('a stretched or cropped picture keeps enough pixels for its longer need', () => {
    // A square picture drawn into a wide box: the width decides.
    const s = pdfPictureSize({ naturalWidth: 3000, naturalHeight: 3000, boxWidth: 960, boxHeight: 96 }, 150)!;
    expect(s).toEqual({ width: 1500, height: 1500 });
  });

  it('writes JPEG unless a non-JPEG picture is see-through, and keeps the original when the copy is not smaller', () => {
    expect(pdfPictureType('image/jpeg', false)).toBe('image/jpeg');
    expect(pdfPictureType('image/png', false)).toBe('image/jpeg');
    expect(pdfPictureType('image/png', true)).toBe('image/png');
    expect(keepResampled(2_000_000, 300_000)).toBe(true);
    expect(keepResampled(100_000, 150_000)).toBe(false);
    expect(keepResampled(100_000, 0)).toBe(false);
  });

  it('the checkbox is in Print (slides, handouts, notes PDF) and Export, and Print passes the DPI to the PDF run', () => {
    const print = readFileSync('src/ui/ppt/printPanel.tsx', 'utf8');
    expect(print).toContain('label={SMALLER_PDF_LABEL}');
    expect(print).toContain('dpi={pdfResolution(smaller)}');
    expect(readFileSync('src/ui/ppt/exportPanel.tsx', 'utf8')).toContain('label={SMALLER_PDF_LABEL}');
    const run = readFileSync('src/ui/ppt/printing.tsx', 'utf8');
    expect(run).toMatch(/if \(pdf && dpi && root\.current\) made = await resamplePrintPictures/);
  });
});
