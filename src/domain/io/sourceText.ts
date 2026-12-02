// AI로 만들기 › 📎 내 자료: the words of a file people already have — a sermon outline in 한글 (.hwpx) or Word
// (.docx), an announcement sheet in Excel (.xlsx), an old PowerPoint (.pptx), a PDF, a text file — taken out
// in the browser and given to the AI as material to make slides from. The file itself is not kept. A PDF
// page without a text layer (a scan) and a photo go to the AI as a picture for it to read.
// After GYEOL's core/sources.py (lsszz2100/gyeol, MIT).
import JSZip from 'jszip';
import { elementsOf, parseXml, type XNode } from './miniXml';

/** Characters of material sent with one request, all files together. */
export const MAX_MATERIAL = 50_000;
/** Pictures (scanned pages, photos) sent with one request. */
export const MAX_SOURCE_IMAGES = 8;
const MAX_ROWS = 2000;

export const SOURCE_FILE = /\.(docx|hwpx|pptx|xlsx|pdf|txt|md|csv|png|jpe?g|webp)$/i;
export const SOURCE_ACCEPT = '.docx,.hwpx,.pptx,.xlsx,.pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp';

export interface SourceImage { name: string; mime: string; data: string }
export interface SourceText {
  name: string;
  text: string;
  images: SourceImage[];
  /** What could not be read, in Korean. */
  warnings: string[];
}

const local = (name: string) => name.slice(name.indexOf(':') + 1);
/** Paragraph properties hold tab-stop definitions (`w:tabs/w:tab`) that are not text. */
const SKIP = new Set(['pPr', 'rPr', 'tabs', 'delText', 'instrText', 'fldSimple', 'drawing', 'pict', 'linesegarray']);

interface Words { para: string; text: string[]; brk: string[]; tab: string[] }
const WORD: Words = { para: 'p', text: ['t'], brk: ['br', 'cr'], tab: ['tab'] };
const HWPX: Words = { para: 'p', text: ['t'], brk: ['lineBreak'], tab: ['tab'] };
const DRAWING: Words = { para: 'p', text: ['t'], brk: ['br'], tab: [] };

/** The paragraphs of an XML part, in reading order; a paragraph inside another (a table cell) comes after it. */
export function xmlParagraphs(xml: string, w: Words): string[] {
  const out: string[] = [];
  const isPara = (n: XNode) => local(n.name) === w.para;
  const textIn = (n: XNode): string => n.children.map((c) => {
    if (typeof c === 'string') return c;
    const ln = local(c.name);
    return w.brk.includes(ln) ? '\n' : w.tab.includes(ln) ? '\t' : textIn(c);
  }).join('');
  const para = (p: XNode) => {
    let buf = '';
    const nested: XNode[] = [];
    const walk = (n: XNode) => {
      for (const c of elementsOf(n)) {
        const ln = local(c.name);
        if (SKIP.has(ln)) continue;
        if (isPara(c)) nested.push(c);
        else if (w.text.includes(ln)) buf += textIn(c);
        else if (w.brk.includes(ln)) buf += '\n';
        else if (w.tab.includes(ln)) buf += '\t';
        else walk(c);
      }
    };
    walk(p);
    const t = buf.replace(/[  ]+$/gm, '').trim();
    if (t) out.push(t);
    nested.forEach(para);
  };
  const visit = (n: XNode) => {
    for (const c of elementsOf(n)) (isPara(c) ? para(c) : visit(c));
  };
  visit(parseXml(xml));
  return out;
}

const numbered = (names: string[], re: RegExp) =>
  names.filter((n) => re.test(n)).sort((a, b) => Number(re.exec(a)![1]) - Number(re.exec(b)![1]));
const read = (zip: JSZip, name: string) => zip.file(name)?.async('string') ?? Promise.resolve('');

export async function docxText(zip: JSZip): Promise<string> {
  const xml = await read(zip, 'word/document.xml');
  if (!xml) throw new Error('Word 문서(.docx) 형식이 아닙니다.');
  return xmlParagraphs(xml, WORD).join('\n');
}

export async function hwpxText(zip: JSZip): Promise<string> {
  const sections = numbered(Object.keys(zip.files), /^Contents\/section(\d+)\.xml$/);
  if (!sections.length) throw new Error('한글 문서(.hwpx) 형식이 아닙니다. 한글에서 .hwpx로 저장한 파일을 넣어 주세요.');
  const parts: string[] = [];
  for (const s of sections) parts.push(xmlParagraphs(await read(zip, s), HWPX).join('\n'));
  return parts.filter(Boolean).join('\n\n');
}

export async function pptxText(zip: JSZip): Promise<string> {
  const slides = numbered(Object.keys(zip.files), /^ppt\/slides\/slide(\d+)\.xml$/);
  if (!slides.length) throw new Error('PowerPoint 파일(.pptx) 형식이 아닙니다.');
  const out: string[] = [];
  for (const [i, s] of slides.entries()) {
    const lines = xmlParagraphs(await read(zip, s), DRAWING);
    const rels = await read(zip, s.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels'));
    const target = /Type="[^"]*\/notesSlide"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Type="[^"]*\/notesSlide"/.exec(rels);
    const notesPath = target ? `ppt/${(target[1] ?? target[2]).replace(/^\.\.\//, '')}` : '';
    const notes = notesPath ? xmlParagraphs(await read(zip, notesPath), DRAWING).filter((l) => !/^\d+$/.test(l)) : [];
    if (lines.length || notes.length) out.push([`[슬라이드 ${i + 1}]`, ...lines, ...(notes.length ? [`(발표자 노트) ${notes.join(' ')}`] : [])].join('\n'));
  }
  return out.join('\n\n');
}

export async function xlsxText(zip: JSZip): Promise<string> {
  const sheets = numbered(Object.keys(zip.files), /^xl\/worksheets\/sheet(\d+)\.xml$/);
  if (!sheets.length) throw new Error('엑셀 파일(.xlsx) 형식이 아닙니다.');
  const sharedXml = await read(zip, 'xl/sharedStrings.xml');
  const shared = sharedXml ? elementsOf(parseXml(sharedXml)).filter((n) => local(n.name) === 'si').map((si) => {
    const parts: string[] = [];
    const walk = (n: XNode) => elementsOf(n).forEach((c) => (local(c.name) === 't' ? parts.push(c.children.filter((x) => typeof x === 'string').join('')) : local(c.name) === 'rPh' ? undefined : walk(c)));
    walk(si);
    return parts.join('');
  }) : [];
  const out: string[] = [];
  let rows = 0;
  for (const [i, s] of sheets.entries()) {
    const lines: string[] = [];
    const walk = (n: XNode) => {
      for (const c of elementsOf(n)) {
        if (local(c.name) !== 'row') { walk(c); continue; }
        if (++rows > MAX_ROWS) return;
        const cells = elementsOf(c).filter((x) => local(x.name) === 'c').map((cell) => {
          const v = elementsOf(cell).find((x) => local(x.name) === 'v');
          const raw = v ? v.children.join('') : '';
          if (cell.attrs.t === 's') return shared[Number(raw)] ?? '';
          if (cell.attrs.t === 'inlineStr') {
            const is = elementsOf(cell).find((x) => local(x.name) === 'is');
            return is ? elementsOf(is).filter((x) => local(x.name) === 't').map((x) => x.children.join('')).join('') : '';
          }
          return raw;
        });
        if (cells.some((x) => x.trim())) lines.push(cells.join('\t').replace(/\t+$/, ''));
      }
    };
    walk(parseXml(await read(zip, s)));
    if (lines.length) out.push([`[시트 ${i + 1}]`, ...lines].join('\n'));
  }
  return out.join('\n\n');
}

/**
 * Text from bytes: UTF-16LE / UTF-16BE when a byte-order mark says so (Windows Notepad's "Unicode"), UTF-8 (BOM
 * dropped), or EUC-KR when that is what an older Korean file is in (DeckCraft e1ce3b95).
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  const utf8 = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
  if (!utf8.includes('�')) return utf8;
  try {
    return new TextDecoder('euc-kr').decode(bytes);
  } catch {
    return utf8;
  }
}

/** The words of an Office / 한글 / text file (not PDF or pictures, which need the browser). */
export async function officeText(name: string, data: ArrayBuffer | Uint8Array): Promise<string> {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  if (ext === 'txt' || ext === 'md' || ext === 'csv') return decodeText(data instanceof Uint8Array ? data : new Uint8Array(data)).trim();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new Error(`${name}: 파일이 손상되었거나 암호가 걸려 있습니다.${ext === 'hwpx' ? '' : ' (예전 .doc · .xls · .ppt · .hwp는 새 형식으로 저장해 넣어 주세요.)'}`);
  }
  const text = ext === 'docx' ? await docxText(zip) : ext === 'hwpx' ? await hwpxText(zip) : ext === 'pptx' ? await pptxText(zip) : ext === 'xlsx' ? await xlsxText(zip) : null;
  if (text === null) throw new Error(`${name}: 읽을 수 없는 파일 형식입니다.`);
  return text.trim();
}

/** All files' text as one material block, cut to MAX_MATERIAL; `cut` says whether anything was left out. */
export function buildMaterial(sources: Pick<SourceText, 'name' | 'text'>[], max = MAX_MATERIAL): { material: string; cut: boolean } {
  const blocks = sources.filter((s) => s.text.trim()).map((s) => `[파일: ${s.name}]\n${s.text.trim()}`);
  const all = blocks.join('\n\n');
  if (all.length <= max) return { material: all, cut: false };
  return { material: `${all.slice(0, max)}\n…(이하 생략)`, cut: true };
}

/** The pictures to send, at most MAX_SOURCE_IMAGES. */
export const sourceImages = (sources: SourceText[]): SourceImage[] => sources.flatMap((s) => s.images).slice(0, MAX_SOURCE_IMAGES);

/** A PDF page with fewer letters than this is treated as a scan and sent as a picture. */
const SCAN_TEXT = 20;

/** Read one file (browser): Office and text files here, PDF pages with pdf.js, photos as pictures. */
export async function readSourceFile(file: File): Promise<SourceText> {
  const out: SourceText = { name: file.name, text: '', images: [], warnings: [] };
  if (/\.pdf$/i.test(file.name)) {
    const { renderPdf, blobToBase64 } = await import('./pdf');
    const pages = await renderPdf(file, { scale: 1.3, maxPages: 60, quality: 0.75 });
    const texts: string[] = [];
    for (const pg of pages) {
      if (pg.text.length >= SCAN_TEXT) texts.push(`[${pg.page}쪽] ${pg.text}`);
      else if (out.images.length < MAX_SOURCE_IMAGES) out.images.push({ name: `${file.name} ${pg.page}쪽`, mime: 'image/jpeg', data: await blobToBase64(pg.blob) });
      else if (!out.warnings.length) out.warnings.push(`글자가 없는(스캔한) 쪽이 많아 앞의 ${MAX_SOURCE_IMAGES}쪽만 AI가 읽습니다.`);
    }
    out.text = texts.join('\n');
    if (pages.length >= 60) out.warnings.push('앞의 60쪽만 읽었습니다.');
    return out;
  }
  if (/\.(png|jpe?g|webp)$/i.test(file.name)) {
    if (file.size > 6_000_000) throw new Error(`${file.name}: 사진이 너무 큽니다 (6 MB까지).`);
    const { blobToBase64 } = await import('./pdf');
    out.images.push({ name: file.name, mime: file.type || 'image/jpeg', data: await blobToBase64(file) });
    return out;
  }
  if (file.size > 40_000_000) throw new Error(`${file.name}: 파일이 너무 큽니다 (40 MB까지).`);
  out.text = await officeText(file.name, await file.arrayBuffer());
  if (!out.text) out.warnings.push('글자를 찾지 못했습니다.');
  return out;
}
