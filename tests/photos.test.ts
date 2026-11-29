import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { dictionaryQuery, englishQuery, hasHangul, imageType, isKnownPhoto, openverseUrl, parseOpenverse, parseWikimedia, searchPhotos, wikimediaUrl } from '../server/photos.mjs';
import { pictureBox } from '../src/ui/ppt/OnlinePictureDialog';

const OPENVERSE = {
  results: [
    { url: 'https://live.staticflickr.com/1/a.jpg', thumbnail: 'https://api.openverse.org/v1/images/a/thumb/', width: 2000, height: 1500, title: 'Cross at dawn', source: 'flickr', license: 'cc0', foreign_landing_url: 'https://flickr.com/a' },
    { url: 'https://pixabay.com/b.jpg', thumbnail: 'https://api.openverse.org/v1/images/b/thumb/', width: 1280, height: 853, title: 'Sunrise', source: 'pixabay', license: 'pdm' },
    { url: 'https://x.org/small.jpg', width: 300, height: 200, title: 'small', source: 'x', license: 'cc0' },
    { url: 'https://x.org/by.jpg', width: 2000, height: 1000, title: 'needs credit', source: 'x', license: 'by' },
  ],
};
const WIKIMEDIA = {
  query: {
    pages: {
      '2': { index: 2, title: 'File:Church_in-snow.png', imageinfo: [{ mime: 'image/png', width: 3000, height: 2000, thumburl: 'https://upload.wikimedia.org/c.png', thumbwidth: 1280, thumbheight: 853, extmetadata: { LicenseShortName: { value: 'Public domain' } } }] },
      '1': { index: 1, title: 'File:Cross.jpg', imageinfo: [{ mime: 'image/jpeg', width: 1600, height: 1200, thumburl: 'https://upload.wikimedia.org/d.jpg', extmetadata: { LicenseShortName: { value: 'CC0' } } }] },
      '3': { index: 3, title: 'File:Credit.jpg', imageinfo: [{ mime: 'image/jpeg', width: 1600, height: 1200, thumburl: 'https://upload.wikimedia.org/e.jpg', extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' } } }] },
      '4': { index: 4, title: 'File:Map.svg', imageinfo: [{ mime: 'image/svg+xml', width: 1600, height: 1200, thumburl: 'https://upload.wikimedia.org/f.png', extmetadata: { LicenseShortName: { value: 'CC0' } } }] },
    },
  },
};

describe('삽입 › 온라인 그림 (server)', () => {
  it('asks Openverse and Wikimedia only for pictures that need no credit', () => {
    const ov = new URL(openverseUrl('cross', true));
    expect(ov.host).toBe('api.openverse.org');
    expect(ov.searchParams.get('license')).toBe('cc0,pdm');
    expect(ov.searchParams.get('aspect_ratio')).toBe('wide');
    expect(ov.searchParams.get('mature')).toBe('false');
    expect(new URL(wikimediaUrl('cross')).searchParams.get('gsrsearch')).toBe('cross filetype:bitmap');
  });

  it('keeps CC0 / public-domain photos at least 640 px wide, stock sources first', () => {
    const ov = parseOpenverse(OPENVERSE);
    expect(ov.map((p: { title: string }) => p.title)).toEqual(['Sunrise', 'Cross at dawn']);
    expect(ov[0]).toMatchObject({ url: 'https://pixabay.com/b.jpg', license: 'PDM', source: 'openverse · pixabay' });
    const wm = parseWikimedia(WIKIMEDIA);
    expect(wm.map((p: { title: string }) => p.title)).toEqual(['Cross', 'Church in snow']);
    expect(wm[1]).toMatchObject({ url: 'https://upload.wikimedia.org/c.png', w: 1280, h: 853, license: 'PD' });
    expect(parseOpenverse({})).toEqual([]);
    expect(parseWikimedia({})).toEqual([]);
  });

  it('puts Korean searches into English: the AI first, else the word list', async () => {
    expect(hasHangul('cross')).toBe(false);
    expect(dictionaryQuery('십자가와 해돋이')).toBe('cross sunrise');
    expect(dictionaryQuery('교회 cross 모르는말')).toBe('church cross');
    expect(dictionaryQuery('모르는말')).toBe('');
    expect(await englishQuery(' cross ', () => { throw new Error('not used'); })).toBe('cross');
    expect(await englishQuery('산 위의 십자가', async () => 'cross on a hill')).toBe('cross on a hill');
    expect(await englishQuery('바다의 파도', async () => { throw new Error('offline'); })).toBe('sea waves');
  });

  it('searches both sources, interleaves them, and remembers only what it returned', async () => {
    const asked: string[] = [];
    const fetchJson = async (href: string) => { asked.push(new URL(href).host); return href.includes('openverse') ? OPENVERSE : WIKIMEDIA; };
    const r = await searchPhotos('꽃밭의 꽃', { fetchJson, translate: async () => 'flowers' });
    expect(r.english).toBe('flowers');
    expect(asked.sort()).toEqual(['api.openverse.org', 'commons.wikimedia.org']);
    expect(r.photos.map((p: { url: string }) => p.url)).toEqual(['https://pixabay.com/b.jpg', 'https://upload.wikimedia.org/d.jpg', 'https://live.staticflickr.com/1/a.jpg', 'https://upload.wikimedia.org/c.png']);
    expect(isKnownPhoto('https://pixabay.com/b.jpg')).toBe(true);
    expect(isKnownPhoto('https://api.openverse.org/v1/images/b/thumb/')).toBe(true);
    expect(isKnownPhoto('https://x.org/by.jpg')).toBe(false);
    expect(isKnownPhoto('http://127.0.0.1/secret')).toBe(false);
  });

  it('still answers when one source is down, and fails only when both are', async () => {
    const one = await searchPhotos('cross', { fetchJson: async (h: string) => { if (h.includes('openverse')) throw new Error('429'); return WIKIMEDIA; } });
    expect(one.photos).toHaveLength(2);
    await expect(searchPhotos('cross', { fetchJson: async () => { throw new Error('offline'); } })).rejects.toThrow('offline');
    const none = await searchPhotos('모르는말', { fetchJson: async () => OPENVERSE, translate: async () => '' });
    expect(none.photos).toEqual([]);
    expect(none.error).toContain('영어');
  });

  it('takes only real pictures', () => {
    expect(imageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('image/jpeg');
    expect(imageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    expect(imageType(Buffer.from('RIFF0000WEBPVP8 '))).toBe('image/webp');
    expect(imageType(Buffer.from('<html>login</html>'))).toBeNull();
  });
});

describe('삽입 › 온라인 그림 (app)', () => {
  it('places a picture as large as fits in 5/6 of the 4:3 slide, centred', () => {
    expect(pictureBox(1600, 900)).toEqual({ x: 120, y: 203, w: 1200, h: 675 });
    expect(pictureBox(900, 1600)).toEqual({ x: 467, y: 90, w: 506, h: 900 });
    expect(pictureBox(0, 0)).toEqual({ x: 120, y: 90, w: 1200, h: 900 });
  });
});
