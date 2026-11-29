// /api/photos/* — 삽입 › 온라인 그림: free photos that need no credit line and may be used anywhere.
// Openverse (CC0 and Public Domain Mark only) and Wikimedia Commons (CC0 / Public Domain only), as GYEOL's
// core/media.py searches them (lsszz2100/gyeol, MIT). A Korean search is put into English first, by the
// church's AI pool or, without it, by a small word list of the words worship slides use.
//
// The browser cannot download these pictures itself (no CORS everywhere), so this local server does. It only
// answers this computer, only downloads pictures its own search returned, and never reaches private addresses.
import { z } from 'zod';
import { askJson } from './aiProviders.mjs';
import { fetchPublic, loopback } from './songPpt.mjs';

const API_LIMIT = 4 * 1024 * 1024;
const API_TIMEOUT = 25_000;
const IMAGE_LIMIT = 25 * 1024 * 1024;
const IMAGE_TIMEOUT = 60_000;
const PER_SOURCE = 20;
const MIN_WIDTH = 640;

/** Korean → English for photo searches when the AI cannot be reached. */
export const KO_EN = {
  십자가: 'cross', 교회: 'church', 예배당: 'church interior', 성당: 'cathedral', 하늘: 'sky', 빛: 'light', 햇빛: 'sunlight', 산: 'mountain',
  바다: 'sea', 꽃: 'flowers', 손: 'hands', 성경: 'bible', 말씀: 'bible', 기도: 'prayer', 예배: 'worship', 찬양: 'worship', 구름: 'clouds',
  해: 'sun', 해돋이: 'sunrise', 일출: 'sunrise', 노을: 'sunset', 일몰: 'sunset', 별: 'stars', 밤하늘: 'night sky', 숲: 'forest', 나무: 'tree',
  들판: 'field', 강: 'river', 호수: 'lake', 길: 'path', 빵: 'bread', 포도: 'grapes', 촛불: 'candle', 초: 'candle', 성탄: 'christmas',
  크리스마스: 'christmas', 부활절: 'easter', 부활: 'easter', 가을: 'autumn', 봄: 'spring', 여름: 'summer', 겨울: 'winter', 눈: 'snow',
  비: 'rain', 물: 'water', 불: 'fire', 비둘기: 'dove', 양: 'sheep', 목자: 'shepherd', 사막: 'desert', 광야: 'wilderness', 아이: 'child',
  아이들: 'children', 가족: 'family', 청년: 'young people', 사람들: 'people', 공동체: 'community', 음악: 'music', 피아노: 'piano', 기타: 'guitar',
  마이크: 'microphone', 커피: 'coffee', 식사: 'meal', 감사: 'thanksgiving', 추수: 'harvest', 밀: 'wheat', 등불: 'lamp', 문: 'door', 열쇠: 'key',
  다리: 'bridge', 도시: 'city', 세계: 'world', 지구: 'earth', 선교: 'mission', 여행: 'travel', 캠프: 'camp', 수련회: 'camp', 텐트: 'tent',
  불꽃: 'flame', 파도: 'waves', 무지개: 'rainbow', 새벽: 'dawn', 아침: 'morning', 저녁: 'evening', 평화: 'peace', 사랑: 'love', 소망: 'hope',
  기쁨: 'joy', 은혜: 'grace', 성찬: 'communion', 세례: 'baptism', 오병이어: 'bread fish', 물고기: 'fish', 배: 'boat', 등대: 'lighthouse',
  새싹: 'sprout', 열매: 'fruit', 정원: 'garden', 폭포: 'waterfall', 계곡: 'valley', 언덕: 'hill', 초원: 'meadow', 해변: 'beach', 섬: 'island',
};
const PARTICLE = /(으로|에서|에게|까지|부터|처럼|이랑|하고|과|와|을|를|이|가|은|는|의|에|도|로)$/;

export const hasHangul = (s) => /[가-힣]/.test(s);

/** A Korean search in English by the word list (unknown Korean words dropped); '' when nothing is left. */
export function dictionaryQuery(q) {
  const out = [];
  for (const w of q.trim().split(/\s+/).filter(Boolean)) {
    if (!hasHangul(w)) out.push(w);
    else if (KO_EN[w]) out.push(KO_EN[w]);
    else if (KO_EN[w.replace(PARTICLE, '')]) out.push(KO_EN[w.replace(PARTICLE, '')]);
  }
  return [...new Set(out)].join(' ');
}

const translated = new Map();
async function aiEnglish(q) {
  const r = await askJson(
    z.object({ query: z.string() }),
    'You turn a Korean photo search into a short English stock-photo search (1–4 plain words, no quotes). Answer only with the JSON.',
    [{ type: 'text', text: q }],
  );
  return r.query.replace(/["']/g, '').trim().slice(0, 80);
}

/** The search in English: as it is when it has no Korean, else by the AI, else by the word list. */
export async function englishQuery(q, translate = aiEnglish) {
  if (!hasHangul(q)) return q.trim();
  if (translated.has(q)) return translated.get(q);
  let en = '';
  try {
    en = await translate(q);
  } catch {
    en = '';
  }
  en = en || dictionaryQuery(q);
  if (en) {
    translated.set(q, en);
    if (translated.size > 300) translated.delete(translated.keys().next().value);
  }
  return en;
}

export function openverseUrl(q, wide) {
  const p = new URLSearchParams({ q, license: 'cc0,pdm', page_size: String(PER_SOURCE), mature: 'false', category: 'photograph' });
  if (wide) p.set('aspect_ratio', 'wide');
  return `https://api.openverse.org/v1/images/?${p}`;
}

/** Openverse results: CC0 / PDM photos at least 640 px wide, the stock-photo sources first. */
export function parseOpenverse(json) {
  const pref = { pixabay: 0, rawpixel: 0, stocksnap: 0, nappy: 0, flickr: 1 };
  return (json?.results ?? [])
    .filter((r) => r && typeof r.url === 'string' && /^(cc0|pdm)$/i.test(r.license ?? '') && !((r.width ?? 0) && r.width < MIN_WIDTH))
    .map((r) => ({
      thumb: r.thumbnail || r.url,
      url: r.url,
      w: r.width ?? 0,
      h: r.height ?? 0,
      title: String(r.title ?? '').slice(0, 80),
      source: `openverse${r.source ? ` · ${r.source}` : ''}`,
      license: String(r.license).toUpperCase(),
      page: r.foreign_landing_url ?? '',
      rank: pref[r.source] ?? 2,
    }))
    .sort((a, b) => a.rank - b.rank || Number(b.w >= 1200) - Number(a.w >= 1200) || Number(b.w >= b.h) - Number(a.w >= a.h))
    .map(({ rank: _r, ...p }) => p);
}

export function wikimediaUrl(q) {
  const p = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: String(PER_SOURCE),
    prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '1280', iiextmetadatafilter: 'LicenseShortName', format: 'json',
  });
  return `https://commons.wikimedia.org/w/api.php?${p}`;
}

/** Wikimedia Commons results: CC0 / Public Domain JPEG and PNG at least 640 px wide (CC BY and the like need credit, so not). */
export function parseWikimedia(json) {
  const pages = Object.values(json?.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const out = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0] ?? {};
    const lic = String(ii.extmetadata?.LicenseShortName?.value ?? '').toLowerCase();
    if (!(lic.includes('cc0') || lic.includes('public domain') || /^pd\b|^pd-/.test(lic))) continue;
    if (!['image/jpeg', 'image/png'].includes(ii.mime) || (ii.width ?? 0) < MIN_WIDTH) continue;
    const src = ii.thumburl || ii.url;
    if (!src) continue;
    out.push({
      thumb: src,
      url: src,
      w: ii.thumbwidth || ii.width || 0,
      h: ii.thumbheight || ii.height || 0,
      title: String(p.title ?? '').replace(/^File:|\.\w+$/g, '').replace(/[_-]+/g, ' ').slice(0, 80),
      source: 'wikimedia',
      license: lic.includes('cc0') ? 'CC0' : 'PD',
      page: ii.descriptionurl ?? '',
    });
  }
  return out;
}

/** Pictures a search returned (only these are downloaded), with when. */
const known = new Map();
const KNOWN_FOR = 60 * 60 * 1000;
const remember = (url) => {
  known.set(url, Date.now());
  if (known.size > 2000) known.delete(known.keys().next().value);
};
export const isKnownPhoto = (url) => {
  const at = known.get(url);
  return at !== undefined && Date.now() - at < KNOWN_FOR;
};

async function getJson(href) {
  const r = await fetchPublic(href, { limit: API_LIMIT, timeout: API_TIMEOUT });
  return JSON.parse(r.body.toString('utf8'));
}

/** One search: both sources (either may fail), interleaved, without repeats. */
export async function searchPhotos(q, { wide = false, fetchJson = getJson, translate } = {}) {
  const query = q.trim().slice(0, 120);
  const english = await englishQuery(query, translate);
  if (!english) return { query, english: '', photos: [], error: '영어 검색어로 바꾸지 못했습니다. 영어로 입력해 보세요 (예: cross, sunrise).' };
  const [ov, wm] = await Promise.allSettled([fetchJson(openverseUrl(english, wide)).then(parseOpenverse), fetchJson(wikimediaUrl(english)).then(parseWikimedia)]);
  if (ov.status === 'rejected' && wm.status === 'rejected') throw new Error(ov.reason?.message ?? 'search failed');
  const a = ov.status === 'fulfilled' ? ov.value : [];
  const b = wm.status === 'fulfilled' ? wm.value : [];
  const photos = [];
  const seen = new Set();
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    for (const p of [a[i], b[i]]) {
      if (!p || seen.has(p.url)) continue;
      seen.add(p.url);
      photos.push(p);
      remember(p.url);
      remember(p.thumb);
    }
  }
  return { query, english, photos };
}

/** The kind of picture in these bytes (null: not a picture this app takes). */
export function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf.length > 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString('latin1'))) return 'image/gif';
  return null;
}

function send(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

export async function photosMiddleware(req, res, next) {
  if (!req.url?.startsWith('/api/photos/')) return next?.();
  if (req.headers['sec-fetch-site'] === 'cross-site' || !loopback(req)) return send(res, 403, { error: '이 컴퓨터에서만 찾을 수 있습니다' });
  const url = new URL(req.url, 'http://local');
  const route = url.pathname.slice('/api/photos/'.length);
  try {
    if (route === 'search' && req.method === 'GET') {
      const q = (url.searchParams.get('q') ?? '').trim();
      if (!q) return send(res, 400, { error: '찾을 낱말을 입력해 주세요' });
      return send(res, 200, await searchPhotos(q, { wide: url.searchParams.get('wide') === '1' }));
    }
    if (route === 'file' && req.method === 'GET') {
      const href = url.searchParams.get('url') ?? '';
      if (!isKnownPhoto(href)) return send(res, 404, { error: '검색 결과에 없는 그림입니다 — 다시 찾아 주세요' });
      const file = await fetchPublic(href, { limit: IMAGE_LIMIT, timeout: IMAGE_TIMEOUT });
      const type = imageType(file.body);
      if (!type) return send(res, 415, { error: '그림 파일이 아닙니다' });
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      return res.end(file.body);
    }
    return send(res, 404, { error: 'Unknown photos route' });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    send(res, timedOut ? 504 : 502, { error: timedOut ? '인터넷 응답 시간 초과' : `인터넷에서 가져오지 못했습니다 (${err.message})` });
  }
}
