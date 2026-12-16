import type { PrayerTopic } from './sunday/prayer';
import type { Announcement } from './sunday/announcements';
import type { AiSlideRequest, AiSlideResult, NotesLength } from './aiSlide';
import type { ContiLyrics, ContiPlan } from './retreatConti';

export interface AiServiceInfo {
  date: string;
  scripture: string;
  sermonTitle: string;
  preacher: string;
  confession: string;
}
export interface AiNotice extends AiServiceInfo {
  songs: { title: string; key: string }[];
  prayerTopics: PrayerTopic[];
  announcements: Announcement[];
}
export interface AiSlides {
  title: string;
  slides: { group: string; title: string; text: string; subtext: string; notes?: string }[];
}

/** AI로 만들기 options (after GYEOL's generation options): 0 slides = as many as needed. */
export interface AssistOptions {
  count: number;
  tone: '' | 'formal' | 'friendly' | 'concise';
  density: 'light' | 'normal' | 'dense';
  language: 'auto' | 'ko' | 'en' | 'ko_en';
  notes: 'none' | 'short' | 'normal';
}
export const DEFAULT_ASSIST_OPTIONS: AssistOptions = { count: 0, tone: '', density: 'normal', language: 'auto', notes: 'none' };
export interface AssistInput {
  prompt: string;
  options?: AssistOptions;
  /** The words of the person's own files (sourceText.buildMaterial). */
  material?: string;
  /** Scanned pages and photos for the AI to read. */
  images?: { name: string; mime: string; data: string }[];
}

async function post<T>(name: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/ai/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Cannot reach the LightCast server (AI needs `npm run dev` or `npm start`).');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `AI request failed (${res.status})`);
  return data as T;
}

/** A page of a 수련회 콘티 for the AI: the picture (base64 JPEG) and its text layer when it reads as words. */
export interface AiPage { page: number; data: string; text?: string }

/** One model's count for the current period, as the church Worker reports it (GET /usage). */
export interface AiUsageModel {
  provider: string;
  model: string;
  period: 'day' | 'month';
  periodKey: string;
  requests: number;
  successfulRequests: number;
  failedRequests: number;
  totalTokens: number;
  used: number;
  limit: number | null;
  updatedAt: string | null;
}
export interface AiUsage {
  generatedAt: string;
  models: AiUsageModel[];
  via: string;
  /** This computer uses its own API keys, which the Worker does not count. */
  ownKeys: boolean;
}

export const ai = {
  usage: async (): Promise<AiUsage> => {
    const r = await fetch('/api/ai/usage');
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((data as { error?: string }).error ?? `AI 사용량을 불러오지 못했습니다 (${r.status})`);
    return data as AiUsage;
  },
  /** 수련회 콘티, pass 1: meetings, dates, songs, sermons and the sheet pages, from every page (small). */
  retreatPlan: (pages: AiPage[]) => post<ContiPlan>('retreatPlan', { pages }),
  /** Pass 2: the lyrics on a few sheet pages (full size), with the titles the plan found on them. */
  retreatLyrics: (pages: AiPage[], titles: string[]) => post<ContiLyrics>('retreatLyrics', { pages, titles }),
  status: () => fetch('/api/ai/status').then((r) => (r.ok ? r.json() as Promise<{ model: string; configured: boolean }> : null)).catch(() => null),
  notice: (text: string) => post<AiNotice>('notice', { text }),
  translate: (title: string, slides: { id: string; text: string }[], target = 'English') =>
    post<{ lines: { id: string; text: string }[] }>('translate', { title, slides, target }),
  assist: (input: string | AssistInput) => post<AiSlides>('assist', typeof input === 'string' ? { prompt: input } : input),
  /** ✨ AI로 고치기: one slide rewritten as asked, or a new one to go after it. */
  slide: (req: AiSlideRequest) => post<AiSlideResult>('slide', req),
  /** ✨ 발표자 노트 채우기: notes for the slides sent, one per id in order. */
  notes: (req: { deckTitle: string; length: NotesLength; slides: { id: string; title: string; text: string }[] }) =>
    post<{ notes: { id: string; notes: string }[] }>('notes', req),
};
