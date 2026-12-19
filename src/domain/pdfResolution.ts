// File › Print / Export › PDF: 더 작은 PDF(150DPI) (DeckCraft 06ee9a0d, efc23388 "Smaller PDF (150 DPI)"). DeckCraft
// rasterises each slide into its PDF and the option lowers that raster from the exporter's default to 150 DPI.
// LightCast's PDF is the print pages written by Chromium (real, selectable text), where the size comes from the
// pictures, which are embedded at their own full resolution. So the option keeps the text and shapes as they are and
// resamples each picture to 150 DPI at the size it is printed (never up, and only when that makes it smaller) — the
// same lever as PowerPoint's 최소 크기(온라인 게시). Off, nothing changes. Pure, so it can be tested.

export const SMALLER_PDF_DPI = 150;
export const SMALLER_PDF_LABEL = '더 작은 PDF(150DPI)';
/** CSS pixels per inch: print pages are laid out in mm, so a box's CSS size is its printed size at 96 per inch. */
export const CSS_DPI = 96;

/** The DPI pictures are resampled to: 150 when the smaller PDF is asked for, otherwise none (keep the exporter default). */
export function pdfResolution(smaller: boolean): number | undefined {
  return smaller ? SMALLER_PDF_DPI : undefined;
}

export interface PictureBox {
  /** The picture's own pixels. */
  naturalWidth: number;
  naturalHeight: number;
  /** The drawn box on the print page, in CSS pixels (1/96 in). */
  boxWidth: number;
  boxHeight: number;
}

/**
 * The pixel size a printed picture needs at `dpi`: enough for the box in both directions (so 'cover' and stretched
 * pictures stay sharp), in the picture's own proportions, never more than it has. `null` = keep the picture as it is
 * (no DPI, nothing drawn, or already at or under the size).
 */
export function pdfPictureSize(b: PictureBox, dpi: number | undefined): { width: number; height: number } | null {
  if (!dpi || !(b.naturalWidth > 0) || !(b.naturalHeight > 0) || !(b.boxWidth > 0) || !(b.boxHeight > 0)) return null;
  const k = dpi / CSS_DPI;
  const scale = Math.max((b.boxWidth * k) / b.naturalWidth, (b.boxHeight * k) / b.naturalHeight);
  if (scale >= 1) return null;
  const width = Math.max(1, Math.round(b.naturalWidth * scale));
  const height = Math.max(1, Math.round(b.naturalHeight * scale));
  return width >= b.naturalWidth && height >= b.naturalHeight ? null : { width, height };
}

/** The format a resampled picture is written in: JPEG unless it has see-through pixels (and was not a JPEG). */
export function pdfPictureType(sourceType: string, transparent: boolean): 'image/jpeg' | 'image/png' {
  return /jpe?g/i.test(sourceType) || !transparent ? 'image/jpeg' : 'image/png';
}

/** A resampled picture replaces the original only when it is really smaller. */
export const keepResampled = (originalBytes: number, resampledBytes: number): boolean => resampledBytes > 0 && resampledBytes < originalBytes;
