// DeckCraft sync 16 (5351641..720c81d): RTF character styling between a double-byte lead and its trail byte
// (e4e93a24); the TXT outline stays CRLF (d51fd49a, already present).
import { describe, expect, it } from 'vitest';
import { rtfToText } from '../src/domain/io/songFormats';
import { outlineToText } from '../src/domain/outlineExport';

const B = '\\';
const rtf = (cpg: string, body: string) => `{${B}rtf1${B}ansi${B}ansicpg${cpg} ${body}${B}par}`;

describe('RTF: formatting words keep a pending multibyte character (DeckCraft e4e93a24)', () => {
  it('Shift-JIS: \\b \\i0 between the two bytes still make one letter', () => {
    const adjacent = rtfToText(rtf('932', `${B}'93${B}'fa`));
    expect(adjacent).toBe('日');
    expect(rtfToText(rtf('932', `${B}'93${B}b${B}i0${B}'fa`))).toBe(adjacent);
  });

  it('Korean cp949: styling inside a Hangul syllable keeps it whole', () => {
    // 한 = C7 D1, 국 = B1 B9
    expect(rtfToText(rtf('949', `${B}'c7${B}b ${B}'d1${B}b0${B}'b1${B}fs28${B}cf2${B}ul${B}'b9${B}ulnone`))).toBe('한국');
    expect(rtfToText(rtf('949', `${B}'c7${B}highlight3${B}strike${B}super${B}'d1${B}nosupersub`))).toBe('한');
  });

  it('a word that emits text (\\tab) or is not styling (\\f1) still ends the run', () => {
    expect(rtfToText(rtf('932', `${B}'93${B}tab${B}'fa`))).toBe('�\t�');
    expect(rtfToText(rtf('949', `${B}'c7${B}f1 ${B}'d1`))).toBe('��');
  });
});

describe('TXT outline export uses CRLF (DeckCraft d51fd49a, already present)', () => {
  it('two slides with nested body lines end every line with CRLF', () => {
    const txt = outlineToText([
      { number: 1, title: 'First', lines: [{ level: 1, text: 'Overview' }] },
      { number: 2, title: 'Second', lines: [{ level: 1, text: 'Details' }, { level: 2, text: 'Example' }] },
    ]);
    expect(txt).toBe('1. First\r\n    Overview\r\n2. Second\r\n    Details\r\n        Example\r\n');
    expect(txt.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });
});
