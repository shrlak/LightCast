// Builds src/engine/extraIcons.ts: the Lucide icons GYEOL picked for slides (lsszz2100/gyeol, MIT,
// static/icons/icons.json, "curated" with Korean search words), plus a few worship icons, added to the
// 70 the engine ships. Each SVG element (path, circle, ellipse, rect, line, polyline, polygon) becomes one
// path `d`, as the engine's own catalog has them. Icons the engine already has are left out; their Korean
// words go into ENGINE_ICON_KO instead.
//
//   node scripts/make-icons.mjs <path to gyeol/static/icons/icons.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Worship icons GYEOL's list does not have, with their Korean search words. */
const WORSHIP = {
  church: '교회 예배당 성전 예배',
  cross: '십자가 예수 부활 고난',
  bird: '새 비둘기 성령 평화',
  'heart-handshake': '섬김 동역 사랑 협력 환영',
  book: '책 성경 말씀 교재',
  'book-heart': '성경 말씀 묵상 큐티 사랑',
  'scroll-text': '두루마리 말씀 율법 선포',
  fish: '물고기 익투스 오병이어 전도',
  grape: '포도 열매 포도나무 성찬',
  wine: '잔 포도주 성찬',
  sunrise: '해돋이 새벽 새벽기도 아침 부활',
  sunset: '해질녘 저녁 저녁예배',
  tent: '텐트 수련회 캠프 장막',
  waves: '물결 바다 세례 침례',
  flower: '꽃 봄 생명',
  rainbow: '무지개 언약 약속',
  cake: '케이크 생일 축하',
  'party-popper': '축하 잔치 기념 축제',
  guitar: '기타 찬양팀 악기',
  piano: '피아노 반주 악기',
  drum: '드럼 찬양팀 악기',
  'music-2': '음표 찬양 노래',
  'mic-vocal': '보컬 찬양 인도 싱어',
  backpack: '가방 수련회 여행 단기선교',
  'calendar-heart': '기념일 행사 결혼',
  'hand-platter': '대접 섬김 식사 봉사',
  sparkle: '빛 반짝 영광',
};

/** Extra Korean words for icons GYEOL already lists, for how a church uses them. */
const CHURCH_WORDS = {
  'book-open': '성경 말씀 큐티 성경공부',
  music: '찬양 예배 음악 노래',
  mic: '설교 마이크 찬양 방송',
  heart: '사랑',
  sun: '빛 해',
  flame: '성령 불 열정',
  'hand-heart': '섬김 봉사 헌금 구제',
  'hand-helping': '선교 구제 봉사 도움',
  gift: '선물 헌물',
  users: '공동체 성도 셀 목장 소그룹',
  'users-round': '공동체 셀 목장 소그룹',
  calendar: '일정 행사 주보',
  megaphone: '광고 공지',
  'map-pin': '장소 위치',
  bus: '차량 운행 셔틀',
  utensils: '식사 애찬 친교 점심',
  coffee: '카페 교제 친교',
  baby: '영아부 유아부 아기',
  'graduation-cap': '청년부 대학부 졸업',
  school: '주일학교 교육부',
  house: '가정 심방 집',
  handshake: '환영 새가족 인사',
  mountain: '수련회 산',
  globe: '선교 세계',
  earth: '선교 세계 지구',
  plane: '선교 여행 비행기',
  crown: '왕 왕관 영광',
  star: '별 동방박사 성탄',
  lightbulb: '빛 아이디어',
  'messages-square': '나눔 대화 소그룹',
  'message-circle': '나눔 대화 기도제목',
  smile: '기쁨 웃음',
  sprout: '새싹 성장 양육',
  leaf: '잎 생명',
  droplet: '물 세례',
  phone: '전화 연락',
  mail: '편지 메일 연락',
  video: '영상 온라인 예배 생방송',
  camera: '사진 촬영',
  presentation: '발표 설교 강의',
  ticket: '티켓 입장 등록',
};

/** Korean words for the engine's icons GYEOL's list does not cover. */
const ENGINE_KO = {
  'arrow-up': '위 화살표 올리기 위로',
  'arrow-down': '아래 화살표 내리기 아래로',
  'arrow-left': '왼쪽 화살표 이전 뒤로',
  'chevron-right': '다음 꺾쇠 오른쪽',
  'undo-2': '되돌리기 실행 취소',
  move: '이동 옮기기',
  x: '엑스 취소 닫기 아니오',
  plus: '더하기 추가 플러스',
  minus: '빼기 마이너스',
  bookmark: '책갈피 저장',
  'circle-check': '확인 완료 체크',
  'circle-user': '계정 프로필 사람',
  hand: '손 손들기 인사',
  bell: '종 알림 벨',
  'at-sign': '골뱅이 이메일 멘션',
  file: '파일 문서',
  folder: '폴더',
  paperclip: '클립 첨부',
  clipboard: '클립보드 기록',
  download: '다운로드 내려받기',
  play: '재생 시작',
  clapperboard: '영상 영화 촬영',
  'circle-alert': '경고 주의 알림',
  moon: '달 밤 저녁',
};

/** Category by name, in the engine's English categories plus new ones. */
const CATEGORY_RULES = [
  ['Worship', /^(church|cross|bird|heart-handshake|book|book-heart|book-open|scroll-text|fish|grape|wine|hand-heart|hand-helping|hand-platter)$/],
  ['Charts', /^(chart|trending|activity|percent|calculator|sigma|gauge|file-chart)/],
  ['People', /^(user|users|baby|person|accessibility|smile|thumbs|hand$|handshake)/],
  ['Time', /^(clock|calendar|hourglass|history|timer)/],
  ['Communication', /^(mail|phone|message|megaphone|headphones|mic|share|link|network|bell|newspaper|radio)/],
  ['Transport', /^(plane|ship|truck|car|bus|train|bike|fuel|route|milestone)/],
  ['Nature', /^(sun|wind|leaf|recycle|droplet|flame|thermometer|tree|sprout|wheat|waves|flower|rainbow|cloud|mountain|tent|umbrella|earth|sparkle)/],
  ['Food', /^(apple|utensils|coffee|cake|party-popper)/],
  ['Money', /^(shopping|package|box$|boxes|gift|tag|receipt|credit|wallet|banknote|coins|piggy|hand-coins|dollar|badge-percent|circle-dollar|scale|gavel)/],
  ['Health', /^(heart-pulse|stethoscope|pill|dna|flask|microscope|atom|hospital|siren|life-buoy)/],
  ['Tech', /^(cpu|microchip|server|database|bot|brain|laptop|monitor|smartphone|wifi|battery|zap|plug|tv|gamepad|cog|settings|toggle|sliders|filter|component|blocks|puzzle|layers|layout)/],
  ['Media', /^(video|camera|image|palette|pen-tool|pencil|film|music|guitar|piano|drum|ticket|clapperboard|presentation|mic-vocal)/],
  ['Places', /^(building|factory|store|landmark|school|house|warehouse|hotel|map|globe|compass|library|graduation|backpack|hard-hat|construction|wrench|hammer|briefcase)/],
  ['Arrows', /^(arrow|move|repeat|refresh|git-branch|workflow|infinity)/],
  ['Marks', /^(check|circle-check|circle-help|triangle-alert|info|star|flag|trophy|award|medal|crown|badge|target|crosshair|rocket|lightbulb|shield|lock|key|eye|search|telescope|binoculars)/],
  ['Files', /^(file|files|clipboard|list-checks)/],
];
const categoryOf = (name) => CATEGORY_RULES.find(([, re]) => re.test(name))?.[0] ?? 'Objects';

const label = (name) => {
  const s = name.replace(/-/g, ' ');
  return s[0].toUpperCase() + s.slice(1);
};

const num = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`bad number ${v}`);
  return String(Math.round(n * 1000) / 1000);
};
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const points = (s) => {
  const v = s.trim().split(/[\s,]+/).map(num);
  const out = [];
  for (let i = 0; i + 1 < v.length; i += 2) out.push(`${v[i]} ${v[i + 1]}`);
  return out;
};

/** One SVG element as path data, or null for an element that draws nothing. */
export function elementToPath(tagName, a) {
  switch (tagName) {
    case 'path':
      return a.d?.trim() || null;
    case 'line':
      return `M${num(a.x1 ?? 0)} ${num(a.y1 ?? 0)}L${num(a.x2 ?? 0)} ${num(a.y2 ?? 0)}`;
    case 'polyline':
    case 'polygon': {
      const p = points(a.points ?? '');
      if (p.length < 2) return null;
      return `M${p[0]}${p.slice(1).map((x) => `L${x}`).join('')}${tagName === 'polygon' ? 'Z' : ''}`;
    }
    case 'circle':
    case 'ellipse': {
      const cx = Number(a.cx ?? 0), cy = Number(a.cy ?? 0);
      const rx = Number(tagName === 'circle' ? a.r : a.rx), ry = Number(tagName === 'circle' ? a.r : a.ry);
      if (!(rx > 0) || !(ry > 0)) return null;
      return `M${num(cx - rx)} ${num(cy)}a${num(rx)} ${num(ry)} 0 1 0 ${num(2 * rx)} 0a${num(rx)} ${num(ry)} 0 1 0 ${num(-2 * rx)} 0`;
    }
    case 'rect': {
      const x = Number(a.x ?? 0), y = Number(a.y ?? 0), w = Number(a.width), h = Number(a.height);
      if (!(w > 0) || !(h > 0)) return null;
      let rx = a.rx !== undefined ? Number(a.rx) : a.ry !== undefined ? Number(a.ry) : 0;
      let ry = a.ry !== undefined ? Number(a.ry) : rx;
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      if (!(rx > 0) || !(ry > 0)) return `M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}Z`;
      return `M${num(x + rx)} ${num(y)}h${num(w - 2 * rx)}a${num(rx)} ${num(ry)} 0 0 1 ${num(rx)} ${num(ry)}v${num(h - 2 * ry)}a${num(rx)} ${num(ry)} 0 0 1 ${num(-rx)} ${num(ry)}h${num(-(w - 2 * rx))}a${num(rx)} ${num(ry)} 0 0 1 ${num(-rx)} ${num(-ry)}v${num(-(h - 2 * ry))}a${num(rx)} ${num(ry)} 0 0 1 ${num(rx)} ${num(-ry)}Z`;
    }
    default:
      throw new Error(`unknown SVG element <${tagName}>`);
  }
}

export function svgToPaths(svg) {
  const out = [];
  for (const m of svg.matchAll(/<(\w+)\b([^>]*)\/?>/g)) {
    const d = elementToPath(m[1], attrs(m[2]));
    if (d) out.push(d);
  }
  return out;
}

const merge = (...words) => [...new Set(words.join(' ').split(/\s+/).filter(Boolean))].join(' ');

function main(src) {
  const data = JSON.parse(readFileSync(src, 'utf8'));
  const engineRs = readFileSync(join(root, 'engine/freecast-engine/src/icon_data.rs'), 'utf8');
  const engineNames = new Set([...engineRs.matchAll(/Icon \{ name: "([^"]+)"/g)].map((m) => m[1]));

  const icons = [];
  const engineKo = { ...ENGINE_KO };
  const seen = new Set();
  const add = (name, ko) => {
    if (seen.has(name)) return;
    seen.add(name);
    const words = merge(ko, CHURCH_WORDS[name] ?? '');
    if (engineNames.has(name)) {
      engineKo[name] = merge(engineKo[name] ?? '', words);
      return;
    }
    const svg = data.icons[name];
    if (!svg) {
      console.warn(`skipped ${name}: not in icons.json`);
      return;
    }
    const d = svgToPaths(svg);
    if (!d.length) throw new Error(`${name}: no path data`);
    icons.push({ name, label: label(name), category: categoryOf(name), stroke: 2, d, ko: words });
  };
  for (const c of data.curated) add(c.n, c.k);
  for (const [name, ko] of Object.entries(WORSHIP)) add(name, ko);
  for (const name of engineNames) if (CHURCH_WORDS[name] && !engineKo[name]) engineKo[name] = CHURCH_WORDS[name];
  // Worship icons first, right after the engine's own (a stable sort keeps the rest in GYEOL's order).
  icons.sort((a, b) => Number(b.category === 'Worship') - Number(a.category === 'Worship'));

  const q = (s) => JSON.stringify(s);
  const lines = [
    '// Generated by scripts/make-icons.mjs; do not edit by hand.',
    "// Lucide icons (ISC; Feather-derived icons MIT, see engine/freecast-engine/LICENSE-ICONS) as GYEOL picked them for",
    '// slides, with GYEOL\'s Korean search words (lsszz2100/gyeol static/icons/icons.json, MIT, Copyright (c) 2026 lsszz2100),',
    '// plus worship icons and church words added for LightCast. Each SVG element is one path `d` on a 24×24 viewBox.',
    "import type { IconDef } from './index';",
    '',
    `/** Icons beyond the engine's ${engineNames.size}, in gallery order. */`,
    'export const EXTRA_ICONS: IconDef[] = [',
    ...icons.map((i) => `  { name: ${q(i.name)}, label: ${q(i.label)}, category: ${q(i.category)}, stroke: ${i.stroke}, ko: ${q(i.ko)}, d: [${i.d.map(q).join(', ')}] },`),
    '];',
    '',
    "/** Korean search words for the engine's own icons. */",
    'export const ENGINE_ICON_KO: Record<string, string> = {',
    ...Object.entries(engineKo).filter(([n]) => engineNames.has(n)).sort(([a], [b]) => a.localeCompare(b)).map(([n, k]) => `  ${q(n)}: ${q(k)},`),
    '};',
    '',
  ];
  writeFileSync(join(root, 'src/engine/extraIcons.ts'), lines.join('\n'));
  console.log(`wrote ${icons.length} extra icons, Korean words for ${Object.keys(engineKo).filter((n) => engineNames.has(n)).length} engine icons`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) {
    console.error('usage: node scripts/make-icons.mjs <gyeol/static/icons/icons.json>');
    process.exit(1);
  }
  main(process.argv[2]);
}
