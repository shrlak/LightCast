// Design › Themes › Browse for Themes: the colour and font schemes of a PowerPoint theme, read from
// a .thmx / .pptx / .potx file (its theme part, DrawingML <a:clrScheme> and <a:fontScheme>).
import JSZip from 'jszip';

export interface ThemeFile { name: string; colors: string[]; major?: string; minor?: string; majorEa?: string; minorEa?: string }

const SLOTS = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];

/** The schemes in a theme part's XML (null when it has no complete colour scheme). */
export function parseThemeXml(xml: string): ThemeFile | null {
  const scheme = /<a:clrScheme\b[^>]*?(?:name="([^"]*)")?[^>]*>([\s\S]*?)<\/a:clrScheme>/.exec(xml);
  if (!scheme) return null;
  const colors: string[] = [];
  for (const slot of SLOTS) {
    const m = new RegExp(`<a:${slot}>([\\s\\S]*?)</a:${slot}>`).exec(scheme[2]);
    const c = m && (/srgbClr val="([0-9A-Fa-f]{6})"/.exec(m[1])?.[1] ?? /lastClr="([0-9A-Fa-f]{6})"/.exec(m[1])?.[1] ?? (/sysClr val="window"/.test(m[1]) ? 'FFFFFF' : /sysClr val="windowText"/.test(m[1]) ? '000000' : null));
    if (!c) return null;
    colors.push(`#${c.toLowerCase()}`);
  }
  const font = (part: 'majorFont' | 'minorFont', script: 'latin' | 'ea') => {
    const block = new RegExp(`<a:${part}>([\\s\\S]*?)</a:${part}>`).exec(xml)?.[1] ?? '';
    return new RegExp(`<a:${script} typeface="([^"]*)"`).exec(block)?.[1] || undefined;
  };
  const name = /<a:theme\b[^>]*name="([^"]*)"/.exec(xml)?.[1] || scheme[1] || '테마';
  return { name, colors, major: font('majorFont', 'latin'), minor: font('minorFont', 'latin'), majorEa: font('majorFont', 'ea'), minorEa: font('minorFont', 'ea') };
}

/** The scheme name the engine reads (`custom:<name>|<12 colours>`). */
export const customSchemeName = (t: ThemeFile) => `custom:${t.name.replace(/[|,]/g, ' ')}|${t.colors.join(',')}`;

interface Rel { type: string; target: string; external: boolean }

/** A relationships part's entries (type ends kept whole), in document order. */
export function parseRels(xml: string): Rel[] {
  const out: Rel[] = [];
  for (const m of xml.matchAll(/<(?:\w+:)?Relationship\b([^>]*)\/?>/g)) {
    const attr = (k: string) => new RegExp(`\\b${k}="([^"]*)"`).exec(m[1])?.[1];
    const target = attr('Target');
    if (target === undefined) continue;
    out.push({ type: attr('Type') ?? '', target: target.replace(/&amp;/g, '&'), external: attr('TargetMode') === 'External' });
  }
  return out;
}

/** The part a relationship of `source` ('' for the package) points at: the target resolved against the source's folder, `..` and `.` folded (OPC). */
export function resolveRelTarget(source: string, target: string): string {
  const base = target.startsWith('/') ? [] : source.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') base.pop();
    else if (seg && seg !== '.') base.push(seg);
  }
  return base.join('/');
}

/**
 * The zip entry a relationship target names: the name as written first, then with its `%hh` escapes decoded
 * (DeckCraft 59145e22, b9e03cf5: so `Harbour%231.xml` reaches `Harbour#1.xml`, and a part really stored as
 * `Harbour%231.xml` is still the one a literal target picks). Case is ignored as OPC part names are.
 */
export function relEntry(names: readonly string[], source: string, target: string): string | null {
  const byLower = new Map(names.map((n) => [n.toLowerCase(), n]));
  const find = (path: string) => byLower.get(path.toLowerCase()) ?? null;
  const hit = find(resolveRelTarget(source, target));
  if (hit) return hit;
  try { return find(resolveRelTarget(source, decodeURIComponent(target))); } catch { return null; }
}

const relsPath = (part: string) => part.replace(/([^/]*)$/, '_rels/$1.rels');
const rootName = (xml: string) => /<(?:[\w-]+:)?([\w-]+)[\s/>]/.exec(xml.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g, ''))?.[1] ?? '';

/**
 * The theme part a package's relationships lead to (DeckCraft 2247c1ec): `officeDocument` → a theme itself, a
 * `.thmx`'s `<a:themeManager>` → its `theme` relationship, or a presentation → its first slide master → that
 * master's theme. Null when the chain is broken.
 */
async function themePartByRels(zip: JSZip): Promise<string | null> {
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  const read = async (n: string | null) => (n ? (await zip.file(n)?.async('string')) ?? null : null);
  const follow = async (source: string, type: RegExp): Promise<string | null> => {
    const rels = await read(relEntry(names, '', relsPath(source)));
    const rel = rels ? parseRels(rels).find((r) => !r.external && type.test(r.type)) : undefined;
    return rel ? relEntry(names, source, rel.target) : null;
  };
  let part = await follow('', /\/officeDocument$/);
  for (let hop = 0; part && hop < 3; hop++) {
    const xml = await read(part);
    if (!xml) return null;
    const root = rootName(xml);
    if (root === 'theme') return part;
    if (root === 'themeManager') part = await follow(part, /\/theme$/);
    else if (root === 'presentation') part = await follow(part, /\/slideMaster$/);
    else if (root === 'sldMaster') part = await follow(part, /\/theme$/);
    else return null;
  }
  return null;
}

/** Read a theme file: a .thmx or any Office file with a theme part. */
export async function readThemeFile(file: Blob | ArrayBuffer | Uint8Array): Promise<ThemeFile | null> {
  const zip = await JSZip.loadAsync(file);
  const viaRels = await themePartByRels(zip).catch(() => null);
  const viaRelsTheme = viaRels ? parseThemeXml(await zip.file(viaRels)!.async('string')) : null;
  if (viaRelsTheme) return viaRelsTheme;
  // A package without usable relationships: the first theme part by name.
  const part = Object.keys(zip.files).filter((n) => /(^|\/)theme\/theme\d*\.xml$/.test(n)).sort()[0];
  if (!part) return null;
  return parseThemeXml(await zip.file(part)!.async('string'));
}
