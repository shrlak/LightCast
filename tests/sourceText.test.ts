import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildMaterial, decodeText, officeText, xmlParagraphs } from '../src/domain/io/sourceText';

const zipOf = async (files: Record<string, string>) => {
  const z = new JSZip();
  for (const [n, c] of Object.entries(files)) z.file(n, c);
  return z.generateAsync({ type: 'uint8array' });
};

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const docx = (body: string) => zipOf({ 'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}</w:body></w:document>` });

describe('AI로 만들기 › 내 자료: reading the words of a file', () => {
  it('reads a Word sermon outline: paragraphs, line breaks and tabs, not tab-stop settings', async () => {
    const data = await docx(`
      <w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>은혜란 무엇인가</w:t></w:r></w:p>
      <w:p><w:r><w:t xml:space="preserve">1. 값없이 </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>주시는</w:t></w:r><w:r><w:t xml:space="preserve"> 선물</w:t></w:r></w:p>
      <w:p><w:r><w:t>로마서</w:t><w:tab/><w:t>3:24</w:t><w:br/><w:t>에베소서 2:8</w:t></w:r></w:p>
      <w:p></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>표 안의 글</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`);
    expect(await officeText('설교.docx', data)).toBe('은혜란 무엇인가\n1. 값없이 주시는 선물\n로마서\t3:24\n에베소서 2:8\n표 안의 글');
  });

  it('reads a 한글 (.hwpx) file section by section, with tabs and line breaks inside text', async () => {
    const hp = 'xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section"';
    const data = await zipOf({
      'mimetype': 'application/hwp+zip',
      'Contents/section1.xml': `<hs:sec ${hp}><hp:p><hp:run><hp:t>둘째 구역</hp:t></hp:run></hp:p></hs:sec>`,
      'Contents/section0.xml': `<hs:sec ${hp}><hp:p><hp:run><hp:t>주일 광고</hp:t></hp:run><hp:linesegarray><hp:lineseg/></hp:linesegarray></hp:p>
        <hp:p><hp:run><hp:t>야외예배<hp:tab/>11시<hp:lineBreak/>공원</hp:t></hp:run></hp:p>
        <hp:p><hp:run><hp:tbl><hp:tr><hp:tc><hp:subList><hp:p><hp:run><hp:t>셀</hp:t></hp:run></hp:p></hp:subList></hp:tc></hp:tr></hp:tbl><hp:t>표 뒤 글</hp:t></hp:run></hp:p></hs:sec>`,
    });
    expect(await officeText('광고.hwpx', data)).toBe('주일 광고\n야외예배\t11시\n공원\n표 뒤 글\n셀\n\n둘째 구역');
  });

  it('reads a PowerPoint\'s slides in number order, with their speaker notes', async () => {
    const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
    const sp = (t: string) => `<p:sp><p:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp>`;
    const data = await zipOf({
      'ppt/slides/slide10.xml': `<p:sld ${A}><p:cSld><p:spTree>${sp('열 번째')}</p:spTree></p:cSld></p:sld>`,
      'ppt/slides/slide2.xml': `<p:sld ${A}><p:cSld><p:spTree>${sp('두 번째')}<p:sp><p:txBody><a:p><a:r><a:t>줄</a:t></a:r><a:br/><a:r><a:t>바꿈</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
      'ppt/slides/_rels/slide2.xml.rels': '<Relationships><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>',
      'ppt/notesSlides/notesSlide1.xml': `<p:notes ${A}><p:cSld><p:spTree>${sp('노트입니다')}${sp('2')}</p:spTree></p:cSld></p:notes>`,
    });
    expect(await officeText('옛 자료.pptx', data)).toBe('[슬라이드 1]\n두 번째\n줄\n바꿈\n(발표자 노트) 노트입니다\n\n[슬라이드 2]\n열 번째');
  });

  it('reads an Excel sheet: shared, inline and number cells as tab-separated rows', async () => {
    const data = await zipOf({
      'xl/sharedStrings.xml': '<sst><si><t>행사</t></si><si><r><t>날</t></r><r><t>짜</t></r><rPh><t>ナル</t></rPh></si></sst>',
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
        <row r="2"><c r="A2" t="inlineStr"><is><t>수련회</t></is></c><c r="B2"><v>46000</v></c></row>
        <row r="3"><c r="A3"/></row></sheetData></worksheet>`,
    });
    expect(await officeText('일정.xlsx', data)).toBe('[시트 1]\n행사\t날짜\n수련회\t46000');
  });

  it('reads text files as UTF-8 or EUC-KR, and refuses what it cannot open', async () => {
    expect(await officeText('a.txt', new TextEncoder().encode('﻿안녕\n하세요\n'))).toBe('안녕\n하세요');
    const eucKr = new Uint8Array([0xbe, 0xc8, 0xb3, 0xe7]); // "안녕" in EUC-KR
    expect(decodeText(eucKr)).toBe('안녕');
    await expect(officeText('a.docx', new Uint8Array([1, 2, 3]))).rejects.toThrow(/손상/);
    await expect(officeText('a.docx', await zipOf({ 'x.xml': '<a/>' }))).rejects.toThrow(/Word/);
    await expect(officeText('a.hwpx', await zipOf({ 'x.xml': '<a/>' }))).rejects.toThrow(/한글/);
  });

  it('puts nested paragraphs (table cells) after the paragraph holding them', () => {
    expect(xmlParagraphs('<r><p><t>바깥</t><x><p><t>안</t></p></x><t> 계속</t></p></r>', { para: 'p', text: ['t'], brk: [], tab: [] })).toEqual(['바깥 계속', '안']);
  });

  it('joins the files into one material block and says when it had to cut', () => {
    const r = buildMaterial([{ name: 'a.docx', text: ' 가나다 ' }, { name: 'b.txt', text: '' }]);
    expect(r).toEqual({ material: '[파일: a.docx]\n가나다', cut: false });
    const long = buildMaterial([{ name: 'a.txt', text: 'x'.repeat(100) }], 50);
    expect(long.cut).toBe(true);
    expect(long.material.startsWith('[파일: a.txt]\nxxx')).toBe(true);
    expect(long.material.endsWith('…(이하 생략)')).toBe(true);
  });
});
