// 더 작은 PDF(150DPI): before the print pages are written to a PDF, each picture on them is resampled to the DPI
// at the size it is printed (see domain/pdfResolution.ts). The pages are laid out for a moment off screen so the
// pictures' printed boxes can be measured.
import { keepResampled, pdfPictureSize, pdfPictureType } from '../domain/pdfResolution';

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function hasTransparency(g: CanvasRenderingContext2D, w: number, h: number): boolean {
  const d = g.getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
  return false;
}

async function resample(img: HTMLImageElement, dpi: number, made: string[]): Promise<void> {
  try { await img.decode(); } catch { return; }
  const r = img.getBoundingClientRect();
  const size = pdfPictureSize({ naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, boxWidth: r.width, boxHeight: r.height }, dpi);
  if (!size) return;
  const src = img.currentSrc || img.src;
  const original = await fetch(src).then((x) => x.blob()).catch(() => null);
  if (!original) return;
  const c = document.createElement('canvas');
  c.width = size.width;
  c.height = size.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, size.width, size.height);
  let type: string;
  try { type = pdfPictureType(original.type, !/jpe?g/i.test(original.type) && hasTransparency(g, size.width, size.height)); } catch { return; } // a cross-origin picture: keep it
  let blob: Blob | null;
  try { blob = await new Promise<Blob | null>((res) => c.toBlob(res, type, 0.85)); } catch { return; }
  if (!blob || !keepResampled(original.size, blob.size)) return;
  const url = URL.createObjectURL(blob);
  made.push(url);
  img.srcset = '';
  img.src = url;
  try { await img.decode(); } catch { /* the print still has the box */ }
}

/** Resamples the pictures under `root` to `dpi` at their printed size. Returns the object URLs made, to revoke when done. */
export async function resamplePrintPictures(root: HTMLElement, dpi: number): Promise<string[]> {
  const made: string[] = [];
  root.classList.add('measuring');
  try {
    // Let the slide canvases measure their printed width first.
    await frame();
    await frame();
    await new Promise((r) => setTimeout(r, 50));
    await Promise.all(Array.from(root.querySelectorAll('img')).map((img) => resample(img, dpi, made).catch(() => undefined)));
  } finally {
    root.classList.remove('measuring');
  }
  return made;
}

/** The File view's 더 작은 PDF(150DPI) choice, shared by Print's PDF and Export's PDF link (DeckCraft keeps one on its
 *  Backstage for every PDF it makes there). Off until it is ticked. */
let smallerPdf = false;
export const smallerPdfChosen = (): boolean => smallerPdf;
export const chooseSmallerPdf = (on: boolean): void => { smallerPdf = on; };
