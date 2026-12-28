import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGUAGES, languageStep } from '../src/ui/ppt/reviewPanes';
import { MENU_COMMANDS } from '../src/domain/commandSearch';

const root = new URL('../', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, root), 'utf8');

describe('DeckCraft 689277e4: the Language dialog highlights the selected row and exposes listbox state', () => {
  const src = read('src/ui/ppt/reviewPanes.tsx');
  const dialog = src.slice(src.indexOf('export function LanguageDialog'), src.indexOf('// ── Review › Compare'));

  it('the languages are a named listbox of options, the chosen one aria-selected and highlighted', () => {
    expect(dialog).toMatch(/role="listbox" aria-labelledby="lang-list-label"/);
    expect(dialog).toMatch(/<span id="lang-list-label">선택한 텍스트를 다음 언어로 표시<\/span>/);
    expect(dialog).toMatch(/role="option" aria-selected=\{lang === v\}/);
    expect(dialog).toMatch(/className=\{lang === v \? 'on' : ''\}/);
    expect(dialog).toMatch(/aria-activedescendant=\{`lang-opt-\$\{lang\}`\}/);
    // No longer a drop-down that hides the list.
    expect(dialog).not.toMatch(/<select/);
  });

  it('the highlighted row is styled in light and dark appearance', () => {
    expect(read('src/styles.css')).toMatch(/\.dlg-list > button\.on \{ background: #[0-9a-f]{6}; \}\r?\n/);
    expect(read('src/ui/ppt/dark.css')).toMatch(/html\[data-appearance="dark"\] \.dlg-list > button\.on \{ background: #[0-9a-f]{6}; \}\r?\n/);
  });

  it('Up / Down / Home / End move the selection and stop at the ends', () => {
    const tags = LANGUAGES.map(([v]) => v);
    expect(languageStep('ko-KR', 'ArrowDown')).toBe(tags[1]);
    expect(languageStep(tags[1], 'ArrowUp')).toBe('ko-KR');
    expect(languageStep('ko-KR', 'ArrowUp')).toBe('ko-KR');
    expect(languageStep(tags.at(-1)!, 'ArrowDown')).toBe(tags.at(-1));
    expect(languageStep('fr-FR', 'Home')).toBe(tags[0]);
    expect(languageStep('ko-KR', 'End')).toBe(tags.at(-1));
    expect(languageStep('ko-KR', 'a')).toBeNull();
  });

  it('a language from a file that the list does not name is listed too, so it stays selected', () => {
    expect(dialog).toMatch(/LANGUAGES\.some\(\(\[v\]\) => v === lang\) \? null : lang/);
    expect(languageStep('pt-BR', 'ArrowUp', [...LANGUAGES.map(([v]) => v), 'pt-BR'])).toBe('de-DE');
  });

  it('the current language is revealed once, when the dialog opens', () => {
    expect(dialog).toMatch(/useEffect\(\(\) => \{ list\.current\?\.querySelector\('\[aria-selected="true"\]'\)\?\.scrollIntoView\?\.\(\{ block: 'nearest' \}\); \}, \[\]\);/);
  });
});

describe('DeckCraft 613893b5 + 46d8dcf6: the Tell Me box lists only user commands and makes way for dialogs', () => {
  it('a dialog that opens dismisses the Tell Me list and takes focus from its box', () => {
    const src = read('src/ui/ppt/TellMe.tsx');
    expect(src).toMatch(/if \(!ed\.dialog\) return;\r?\n\s+setOpen\(false\);\r?\n\s+if \(document\.activeElement === input\.current\) input\.current\?\.blur\(\);\r?\n\s+\}, \[ed\.dialog\]\);/);
  });

  it('running a command from the box closes it first', () => {
    expect(read('src/ui/ppt/TellMe.tsx')).toMatch(/const run = \(e: CommandEntry\) => \{\r?\n\s+setOpen\(false\);\r?\n\s+setQ\(''\);\r?\n\s+input\.current\?\.blur\(\);/);
  });

  it('there are no automation-only entries: the index is the ribbon as drawn plus named drop-down commands', () => {
    // Entries come from the ribbon's own buttons (no engine command registry to leak `file.render`-style ids).
    for (const e of MENU_COMMANDS) {
      expect(e.id).not.toMatch(/^[a-z]+\.[a-zA-Z.]+$/);
      expect(e.via).toBeTruthy();
    }
    for (const f of ['tabsMain', 'tabsShow', 'tabsMore', 'tabsContext']) {
      expect(read(`src/ui/ppt/${f}.tsx`)).not.toMatch(/label="[^"]*(debug|inspect|디버그|개발자)[^"]*"/i);
    }
  });
});
