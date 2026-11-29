# Features taken from GYEOL (결)

[GYEOL](https://github.com/lsszz2100/gyeol) (v1.4.4, MIT) is an AI presentation studio written in Python
that makes 16:9 HTML slide decks. LightCast does not use its code as it is. The features below were
rebuilt in LightCast's own slide model (4:3, Korean UI) and its existing AI pool (`server/aiProviders.mjs`).

| GYEOL | In LightCast | Files |
| --- | --- | --- |
| 200+ icons with Korean search (`static/icons/icons.json`) | 삽입 › 아이콘: 188 more Lucide icons (258 in all), plus worship icons, searchable in Korean and English | `scripts/make-icons.mjs`, `src/engine/extraIcons.ts`, `src/domain/iconSearch.ts` |
| ✨ AI fix (`rewrite_slide`): rewrite one slide, or add one after it, as a conversation | 도구 › AI로 고치기 and right-click › ✨ AI로 고치기…: a task pane; only the slide's words change | `server/aiSlides.mjs`, `src/domain/aiSlide.ts`, `src/ui/ppt/AiSlidePane.tsx` |
| A speaker script for every slide | ✨ 발표자 노트 채우기 (bottom of the same pane): fills empty notes only, unless asked; songs are skipped | same |
| Generation options; build from your files (`core/sources.py`) | AI로 만들기: slide count, tone, density, language (한국어 + 영어 줄), notes; 📎 .hwpx · .docx · .pptx · .xlsx · .pdf · .txt · photos | `src/domain/io/sourceText.ts`, `src/ui/AiModal.tsx` |
| Free stock photos (`core/media.py`, Openverse and Wikimedia) | 삽입 › 온라인 그림: CC0 and public domain only; Korean searches turned into English | `server/photos.mjs`, `src/ui/ppt/OnlinePictureDialog.tsx` |
| Script and outline (.md) | 파일 › 내보내기 › 개요 내보내기 › 대본 · 개요 (.md) | `src/domain/outlineExport.ts` |

Not taken: the 216 CSS themes and canvas effects (built for 16:9 HTML slides), web research and the
sources slide, the RFP guide checklist, business deck presets, AI visual review, AI image generation,
the English UI, license keys and CLI logins.

To rebuild the icon list after changing the word lists in the script:

```bash
node scripts/make-icons.mjs <gyeol>/static/icons/icons.json
```

## GYEOL's license

The Korean icon search words in `src/engine/extraIcons.ts` come from GYEOL's `static/icons/icons.json`, and
some prompt rules follow GYEOL's `ai_engine.py`.

```
MIT License

Copyright (c) 2026 lsszz2100

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The icons themselves are Lucide (ISC; Feather-derived icons MIT): see `engine/freecast-engine/LICENSE-ICONS`.
