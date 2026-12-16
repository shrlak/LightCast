// DeckCraft sync 18 (e330d6e..9e31bf1): the SmartArt chooser (SmartArt 그래픽 선택) shows a picture of each layout
// and picks tiles with the arrow keys, starting on 기본 프로세스 (2ee1f076, 13ba105e); its item editor is a multiline
// field (d345ce17), and choosing a tile changes only the dialog until 삽입.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { smartArtCatalog } from '../src/engine';
import { CHOOSER_DEFAULT, chooserOrder, chooserStep, smartArtThumbnail } from '../src/domain/smartArtChooser';
import { nodesFromText } from '../src/domain/smartArt';
import { SMARTART_CATEGORIES, SMARTART_LAYOUT } from '../src/ui/ppt/ko';
import { SmartArtDialog } from '../src/ui/ppt/dialogsMore';
import type { Ed } from '../src/ui/ppt/editor';

const categoryOf = (id: string) => SMARTART_LAYOUT[id]?.[1] ?? '목록형';

describe('the chooser draws each layout (DeckCraft 2ee1f076)', () => {
  it('every catalog layout has a picture of its own shapes', () => {
    const cat = smartArtCatalog()!;
    expect(cat.layouts.length).toBeGreaterThan(6);
    const pictures = new Set<string>();
    for (const l of cat.layouts) {
      const parts = smartArtThumbnail(l.id);
      expect(parts?.length, l.id).toBeGreaterThan(0);
      expect(parts!.every((p) => p.d.length > 0), l.id).toBe(true);
      pictures.add(JSON.stringify(parts));
    }
    // Layouts look different from one another (not one placeholder picture).
    expect(pictures.size).toBeGreaterThan(cat.layouts.length / 2);
  });

  it('the dialog shows tiles with pictures, the default 기본 프로세스 selected, and a multiline item editor', () => {
    const ed = { elements: [], selEls: [], sel: [], p: undefined, theme: undefined, slide: undefined, canEdit: true, setElements: () => {}, setSel: () => {} } as unknown as Ed;
    const html = renderToStaticMarkup(createElement(SmartArtDialog, { ed, onClose: () => {} }));
    expect(html).toContain('SmartArt 그래픽 선택');
    expect(html).toContain('role="listbox"');
    const tiles = html.match(/role="option"/g) ?? [];
    expect(tiles.length).toBe(smartArtCatalog()!.layouts.length);
    expect((html.match(/class="smartart-thumb"/g) ?? []).length).toBe(tiles.length);
    expect(html).toMatch(/id="sa-tile-process"[^>]*aria-selected="true"/);
    expect(html).toMatch(/id="sa-tile-list"[^>]*aria-selected="false"/);
    expect(html).toContain('<textarea');
    expect(CHOOSER_DEFAULT).toBe('process');
  });
});

describe('arrow keys pick layouts beyond the old six', () => {
  const order = chooserOrder(smartArtCatalog()!.layouts, categoryOf, SMARTART_CATEGORIES);

  it('shows the tiles by category', () => {
    const cats = order.map(categoryOf);
    expect(cats.filter((c, i) => i === 0 || c !== cats[i - 1])).toEqual(SMARTART_CATEGORIES.filter((c) => cats.includes(c)));
  });

  it('right from 기본 프로세스 is 기본 갈매기형 수장 프로세스, as in DeckCraft', () => {
    expect(chooserStep(order, categoryOf, 'process', 'ArrowRight')).toBe('chevron');
    expect(chooserStep(order, categoryOf, 'chevron', 'ArrowLeft')).toBe('process');
  });

  it('left and right cross category ends and stop at the list ends', () => {
    const firstProcess = order.find((id) => categoryOf(id) === '프로세스형')!;
    const before = order[order.indexOf(firstProcess) - 1];
    expect(chooserStep(order, categoryOf, firstProcess, 'ArrowLeft')).toBe(before);
    expect(chooserStep(order, categoryOf, order[0], 'ArrowLeft')).toBe(order[0]);
    expect(chooserStep(order, categoryOf, order.at(-1)!, 'ArrowRight')).toBe(order.at(-1));
    expect(chooserStep(order, categoryOf, order[3], 'Home')).toBe(order[0]);
    expect(chooserStep(order, categoryOf, order[3], 'End')).toBe(order.at(-1));
  });

  it('up and down move a row in the grid, then into the next category', () => {
    const a = ['a1', 'a2', 'a3', 'a4', 'a5', 'b1', 'b2', 'b3', 'b4'];
    const cat = (id: string) => id[0];
    expect(chooserStep(a, cat, 'a1', 'ArrowDown', 3)).toBe('a4');
    expect(chooserStep(a, cat, 'a3', 'ArrowDown', 3)).toBe('a5'); // the shorter last row
    expect(chooserStep(a, cat, 'a5', 'ArrowDown', 3)).toBe('b2'); // same column in the next category
    expect(chooserStep(a, cat, 'b2', 'ArrowUp', 3)).toBe('a5');
    expect(chooserStep(a, cat, 'b3', 'ArrowUp', 3)).toBe('a5'); // column past the short row: its last tile
    expect(chooserStep(a, cat, 'b4', 'ArrowUp', 3)).toBe('b1');
    expect(chooserStep(a, cat, 'a2', 'ArrowUp', 3)).toBe('a2');
    expect(chooserStep(a, cat, 'b4', 'ArrowDown', 3)).toBe('b4');
    expect(chooserStep(a, cat, 'a2', 'Enter', 3)).toBeNull();
  });
});

describe('the item editor (DeckCraft d345ce17)', () => {
  it('one line per item, blank lines dropped, a tab a level down', () => {
    expect(nodesFromText('Survey\n\nBuild').map((n) => n.text)).toEqual(['Survey', 'Build']);
    expect(nodesFromText('하나\n\t둘').map((n) => n.level)).toEqual([0, 1]);
  });
});
