# Keeping LightCast in step with DeckCraft

LightCast's editor follows [DeckCraft](https://github.com/storytold/deckcraft) (a Rust PowerPoint
clone, MIT / Apache-2.0). Its commands live in `crates/engine/src/cmd/**/*.rs`; the engine inside
LightCast (`engine/`) is built from DeckCraft's crates plus `engine/freecast-engine`.

Last DeckCraft commit LightCast has been compared against and brought up to date with:

```
DECKCRAFT_SYNCED=5cd454d0aa28015be27d60e14a7d46a175baa430
```

(DeckCraft `origin/main` on 2026-12-31, `5cd454d0`.)

## The routine (run by a scheduled Claude session; also fine to run by hand)

1. Clone or update DeckCraft (`git clone https://github.com/storytold/deckcraft` into a scratch
   folder, or `git pull` there). Read `DECKCRAFT_SYNCED` above.
2. `git log --oneline $DECKCRAFT_SYNCED..origin/main` in DeckCraft. If it is empty: stop, do nothing,
   do not open a PR.
3. Read each new commit's diff (`git show`, limited to `crates/` and the app UI). Classify the change:
   - **Behaviour or feature in an area LightCast has** (text, shapes, pictures, tables, SmartArt,
     animations, transitions, review, view, master, find, clipboard…): port it. Engine logic goes
     into `engine/freecast-engine` (or the vendored DeckCraft crates under `engine/`) and the app
     side into `src/`; run `cd engine && cargo test` and `npm run engine` when Rust changed.
   - **A new DeckCraft feature LightCast lacks:** add it, with Korean UI labels matching PowerPoint's
     Korean UI, the app's green/yellow look, and tests.
   - **Not applicable** (16:9 slide sizes — slides stay 4:3; desktop file dialogs; automation-only
     queries) or **removed on purpose** (accessibility checker; stage / worship-team / preacher
     screens; 예배 전 준비·점검, 안전 모드, 대기 컴퓨터; the six moving background presets): skip it.
4. Update `DECKCRAFT_SYNCED` in this file to DeckCraft's current `origin/main` commit, and add a line
   per ported commit to the list below.
5. Release as in `CLAUDE.md`: `npx tsc --noEmit -p .` and `npx vitest run` must pass; bump the
   version (odometer rule), commit, push, open a PR, merge it once its checks pass, and check that the
   release has the universal Mac `.dmg`, the Windows `.exe` and the update files.
6. If a change is too large or unclear to port safely in one run, port what is safe, leave
   `DECKCRAFT_SYNCED` at the last fully handled commit, and say what is left in the PR description.

## Ported so far

- Everything up to `6eebec7` (see README, "더 많은 DeckCraft 기능").
- `6eebec7..9b1fe3f` (10 commits, 2026-11-12): nothing to port. They fix DeckCraft's own PPTX reader, writer and
  renderer (chart legend entries `c:legendEntry`, a picture in a placeholder showing the layout fill, custom
  geometry guide lists). Since then LightCast's own PPTX reader (`src/domain/io/pptxDeck.ts`) does read charts
  (`pptxChart.ts`, cached values into an editable chart), placeholder inheritance from layout and master, and
  `custGeom` with literal coordinates (guide formulas are still drawn as a rectangle and reported): compare
  DeckCraft's PPTX reader changes against those files on the next sync.
- `9b1fe3f..ef9ac9a` (60 commits, 2026-11-13):
  - Ported: `edit.duplicate` keeps a member of a group in its group (`duplicateSelection`; the copy goes after the
    group's last member; a group duplicated whole still gets a new group); `shape.merge` on group members (LightCast
    keeps flat coordinates, so no refusal is needed, but the merge no longer leaves a one-member group behind);
    forward Delete removes a whole grapheme cluster (the browser's own Delete in the editors and `charMove` /
    `deleteWord` already step by cluster; tests added).
  - Not applicable: `arrange.ungroup` of a nested group (LightCast groups are one level, `groupId`), a shape copied
    from a group pastes where it was drawn (members carry slide coordinates, no group transform), PPTX reader fixes
    (paragraph-build inference, master text styles, picture backing, large adjustment guides, series `c:dLbls`,
    slide-list limits and unresolved relationships), automation roots, About window, CI.
  - WMF / EMF / EMF+ reading (`craft-metafile`, a new external crate replacing `crates/metafile`) was ported later, in
    TypeScript: see "Windows metafiles" below. No Rust changed, so the wasm was not rebuilt.
- `ef9ac9a..69379cf` (2 commits, 2026-11-14): nothing to port. `7a24b20c` only documents DeckCraft's PPTX
  slide-list import limit; `69379cf6` renames DeckCraft's own feature labels in English ("Diagram", "Decorative
  Text"), while LightCast uses PowerPoint's Korean names (SmartArt, WordArt). The Rust renames are display strings
  only; the wasm was not rebuilt.

## Windows metafiles (WMF, EMF, EMF+): handled in TypeScript, not by the engine

DeckCraft reads `.wmf`, `.emf` and EMF+ inside `.emf` with the external `craft-metafile` crate
(`storytold/craft-libs`, pinned in DeckCraft's `Cargo.toml`; before `ac3e46b` it was `crates/metafile` in DeckCraft
itself, which is where this port was read from). LightCast does **not** link that crate and the engine wasm was not
rebuilt for it: `src/domain/metafile/` is a self-contained TypeScript reader that draws a metafile as an SVG
(`metafileToSvg`) and, with a DOM, as a PNG (`metafileToBlob`, `pictureBlob` in `image.ts`).

- Used by: PPTX import (`io/pptxRender.ts`, `io/pptxImport.ts`), pasted PowerPoint objects (`io/drawingml.ts`
  `readGvml`), 삽입 › 그림 and every other picture chooser (accept `.wmf,.emf`), drag-and-drop and paste of
  `.wmf` / `.emf` files (`ui/importFiles.ts`, `ui/ppt/pasteObjects.ts`), and `putMedia` (`domain/media.ts`), which
  draws any metafile it is handed into an ordinary image before it is stored.
- When `craft-metafile` changes (check `git log -- Cargo.toml Cargo.lock` and commits mentioning "metafile"): port the
  change into `src/domain/metafile/` and add a test to `tests/metafile.test.ts` or `tests/metafileReal.test.ts` (real files
  in `tests/fixtures/real/metafile/`, see its README; the gaps closed later are in `tests/metafileGaps.test.ts`).
  Flood fills go through a small software rasteriser (`raster.ts`), EMF+ path gradients and blends through
  `gradient.ts`, image effects through `effects.ts` (SVG filters), glyph-index text and text widths through the
  font files registered in `fonts.ts` (imported fonts and fonts from decks). Still not drawn (see the header of
  `src/domain/metafile/index.ts`): ImageAttributes colour matrices / remap tables (EMF+ cannot store them),
  red-eye correction of PNG / JPEG images, glyph indices in WMF text.
- DeckCraft plays the GDI records of an EMF+ "dual" file; LightCast prefers the EMF+ records and uses the GDI
  fallback only when EMF+ draws nothing, or between an EMF+ `GetDC` and the next EMF+ record.
- `69379cf..5c69849` (38 commits, 2026-11-14 to 2026-11-16):
  - Ported: the 3- and 4-bend elbow and curved connectors (`bentConnector4/5`, `curvedConnector2/4/5`) follow
    presetShapeDefinitions, with `adjust_defaults()` giving the spec's 50000 to presets outside the gallery (the
    reader's guides are read by name, so a file giving only `adj2` no longer loses the others: `presetAdjust` in
    `drawingml.ts`); a slide show that advances to a slide starts it over so its animations play again
    (`ShowState::enter_forward`, patch applied to the vendored `anim` crate); `arrange.align` / `arrange.distribute`
    refuse an `edge`, `dir` or `to` they do not name (`freecast-engine/src/arrange.rs`).
  - Not applicable: the shared-library cutovers (craft-drawingml, craft-cfb, craft-deckcraft-format, Base64, RTF,
    OPC names, XML escaping), PPTX import budgets, the Greek sigma / Arabic Letter Mark / engineering-notation text
    fixes (DeckCraft's own formatting engine), CI and release housekeeping.
- `5c69849..5b422e8` (73 commits, 2026-11-17 to 2026-11-20), ported by importance, redesigned to LightCast's own code:
  - Ported: a slide's animations wait for its transition (`e1ca7149`: `transitionHold` and `initialBuild(…, afterMs)` in
    `animations.ts`, used by `goLive` and the reading view); separate Latin / East Asian / complex-script typefaces
    (`3a1a74d2`, `e39e693d`, `1a16bf97`: `TextRun.fontFamilyEa` / `fontFamilyCs`, Hangul drawn in the 한글 글꼴, `a:ea` /
    `a:cs` read and written, 글꼴 dialog 영어 글꼴 / 한글 글꼴); text shadow from the run, `defRPr`, list style and default
    text style (from `53044b2c`; glow is not modelled); table cell cap of 100,000 (`1629e4d9`: vendored
    `deckcraft/model/src/table.rs` now matches DeckCraft at that commit, `freecast-engine/src/table.rs`, `drawTable.ts`,
    `pptxTable.ts`, `odp.ts`); PPTX media timing round trip (`8c85789c`, `9fb1c5f9`, `0fabcf1d`, `ea85b041`, `fc6a3c4d`:
    `readMediaTiming` in `pptxTiming.ts`, `pptxMedia.ts`; export now embeds video and audio); 머리글/바닥글 keeps and
    remembers the date format (`372c0e6c`, `370b38e6`: `applyFooter` in `insertTools.ts`, format and language lists).
  - Already in LightCast (tests added): line-chart value labels (`8d51427d`, `b5dfac13`), text in scaled groups
    (`ba63277c`), empty notes slides (`e4b1a609`), every slide as PNG / JPEG (`53f09a02`).
  - Not applicable / skipped: `.ppt` 97-2003 reader (LightCast has its own, `io/pptImport.ts`), outline RTF, Serbian
    proofing languages, gradient-stop double-click (LightCast's stops are colour inputs that open on one click), the
    transparent-background picture option, footer date import (LightCast does not read footers into `Slide.footer`),
    egui canvas clipping, Preferences slider and Save As list, craft-libs cutovers (rtf, numfmt, mcp, media, table-style
    writer), docs, CI.
- `5b422e8..0ccc68f` (8 commits, 2026-11-20 to 2026-11-21):
  - Ported: the craft-rtf tokenizer's RTF reading (`c355c063`) in LightCast's own RTF reader, `rtfToText` in
    `io/songFormats.ts` (ProPresenter 6 `RTFData`): `\uN` is now read (before, it was swallowed as an unknown control
    word, so Hangul stored only as RTF was lost), its `\ucN` fallback is skipped (a `\'hh` or control symbol counts as
    one character, the skip ends at a group boundary), `\*` destinations are skipped wherever they appear, `\'hh` is
    cp1252, `\bin` data is skipped (`tests/rtfText.test.ts`); strict shape-owner scoping in post-export XML patches
    (`6ebac8b9`): `patchMediaClips` in `io/pptxMedia.ts` only renames a clip and points its timing at it when the
    `lcm-N` marker is in that picture's own `p:nvPicPr` and no other shape opens inside the picture (`ownsCNvPr`,
    `tests/deckcraftSync4.test.ts`).
  - Not applicable: the craft-pptx reader/writer cutover and its follow-ups (`05d99074`, `94e7d0cf`: they restore
    DeckCraft's own behaviour on top of the shared crate, such as `grpFill` on pictures in groups and preset
    adjustments beyond ±2e9; LightCast writes with its own exporter, groups are flat); notes / handout master shape
    bounds and POTX / PPSX export parity (`b16257a8`, `0ccc68f6`: LightCast's notes and handout masters are print
    settings, not shape trees, and it exports `.pptx` / `.ppt` only); MCP transcript tests (`83d9383c`, automation
    only); the shared AGENTS.md (`3ffeffcd`, docs). No Rust changed, so the wasm was not rebuilt.
- `0ccc68f..9db2fa0` (7 commits, 2026-11-20 to 2026-11-24):
  - Ported: WMF scale and offset mapping records place sub-pictures (`921b4558`, #2069: the craft-metafile pin moved
    to craft-libs `f428c3d3`, which brings `aaa72308`, `7585d2df` and `8644532e`). LightCast's reader already read
    SCALEVIEWPORTEXT / SCALEWINDOWEXT / OFFSETVIEWPORTORG / OFFSETWINDOWORG, but in WMF mode its mapping ignored the
    viewport and later window extents, so they did nothing. Now (`Gdi.pageXf` in `metafile/gdi.ts`, `offsetOrg`) a WMF
    plays into its frame (first window extent, else the placeable box): the viewport is that frame, scaled by
    SCALEVIEWPORTEXT (also when given before the first window) and moved by OFFSETVIEWPORTORG, and the current window
    maps onto it, so SCALEWINDOWEXT and a later SETWINDOWEXT scale the drawing and the frame itself never changes. The
    file's own SETVIEWPORTEXT / SETVIEWPORTORG are still not applied in a WMF. Tests: DeckCraft's two-halves render test
    (which LightCast already drew right) and craft-metafile's mapping tests, in `tests/metafile.test.ts`.
  - Not applicable: release workflow changes and the revert of one (`26620f59`, `14ff0938`, `2d031bb6`, CI), the
    ROADMAP / parity docs (`9db2fa0c`), merge commits (`06c77015`, `7fbdc085`: their net change is `921b4558`). No Rust
    changed, so the wasm was not rebuilt.
- 2026-11-24, full feature comparison (not one commit at a time): every DeckCraft command, ribbon tab, pane and dialog
  against LightCast. What was added, what stays different and why: `docs/deckcraft-parity.md` (v1.3.0).
- `9db2fa0..5b7b22d` (22 non-merge commits, 2026-11-24 to 2026-11-26), v1.3.4:
  - Ported: the slide canvas as one real Tab stop that keeps the keyboard (`44c80663`, `c74671d7`, `d532ff66`,
    `24bdb62f`), redesigned for the browser in `src/ui/ppt/canvasFocus.ts` (`useCanvasKeyboard`, used by
    `CanvasEditor`): Tab / Shift+Tab step through the objects only while one is left (`tabHasWork` in
    `domain/shapeOps.ts`, DeckCraft's `tab_has_work`; LightCast's is direction-aware), and past the last (first) one
    the browser moves the keyboard on instead of the canvas trapping it; a pointer press on a ribbon or QAT button that
    opens no field, dialog or menu leaves the keyboard with the slide; when a dialog, menu or popup closes, or the focus
    leaves the canvas, a toolbar or an overlay for nothing, the canvas takes it back, as does a newly shown slide when
    nothing has it; Tab with nothing focused goes to the slide. Text fields, open dialogs and menus keep their keys, and
    on a touch screen the focus is not moved by itself (it would raise the on-screen keyboard). Alt+1..9 for the Quick
    Access Toolbar (`0d8d4b75`: DeckCraft already had the shortcut and claimed it on its canvas; LightCast lacked it):
    `qatShortcut` in `domain/qat.ts`, handled in `Qat.tsx`, by key position, off on macOS, named in each button's
    tooltip. Excel's `?` placeholders show a space for a missing digit (`3791ce11`, from the craft-numfmt repin): the
    vendored `deckcraft/model/src/numfmt.rs` (`fixed`) and its chart tests; the wasm was rebuilt. LightCast's PPTX
    chart reader does not read axis or label formats yet, so this shows only once it does. Tests:
    `tests/deckcraftSync5.test.ts`, `tests/e2e/canvasFocus.e2e.ts`.
  - Not applicable: craft-libs / egui repins and Cargo.lock (`c57f6347`, `93567cf2`, `57a22b94`, `96a244dc`,
    `b5a0f61c`, `9fb14fa6`, `65df3159`, `49fb5cf7` (two craft-pptx chart fields DeckCraft leaves at their defaults),
    `20500569`, `8a41a44b` (egui API renames)); the craft-ui runtime hosting (`1afbb0ec`: its window Escape and dialog
    host are egui plumbing, LightCast's dialogs already close on Escape); egui-only fixes in `c74671d7` (Enter and Space
    as fake clicks of the focused canvas in the context menu and the Eyedropper; browsers do not do that); clippy
    (`53e994b4`); update-dialog test timing (`bfdca1ce`); nightly packaging, signing and CI (`02f7fcdf`, `08ba5072`,
    `a3386f3f`).
- `5b7b22d..74591ab` (10 non-merge commits, several from older branches merged on 2026-11-27), v1.3.6:
  - Ported, text tab stops (`src/domain/tabStops.ts`, `TabbedLine` in `src/ui/SlideCanvas.tsx`): a hanging first line's
    first tab goes to the paragraph's margin, an implicit left stop (`87af3184`; the nearer of it and an explicit stop
    wins, a stop within half a point of it keeps its own alignment); only on the first line and only left to right, and
    not when a bullet already fills the hanging indent (`fc253bdb`); a stop past the text area's right edge acts as one
    at the edge, so right-aligned text after it ends at the margin (`5a6add63`), the edge being absolute, not moved in by
    the line's indent (`1add4c13`); a stop past the edge is compared with the hanging indent where it takes effect
    (`a0f0ad57`). `tabAdvance` / `layoutTabLine` take the line's `hang` and `right` (`TabLine`), `firstLineTabs` works
    them out for a paragraph, and a tabbed line is now measured from where it really starts (box indent, margin and
    first-line indent) instead of 0. A line with tabs in a hanging paragraph is laid out this way even without stops of
    its own (before, CSS `tab-size` placed it). A wrapped later line of a tabbed paragraph is still not re-laid out.
  - Already in LightCast (helper and test added): an audio icon with 쇼 동안 숨기기 stays hidden while it plays, a video
    shows while it plays (`edb303d9`): `hiddenDuringShow` in `domain/mediaPlayback.ts`, used by `SlideCanvas`.
  - Ported, charts (engine `freecast-engine/src/chart.rs`, the wasm was rebuilt): a line series' legend key is a stretch
    of its line, with its marker where the series has markers (`0175c6c2`; line, lineMarkers, lineStacked, the line
    series of a combo and of Pareto's 누적 %, and radar (`ca819f14`; LightCast's radar marks its points, so its key has
    a marker); filled radar, columns, areas keep the square); a pie or doughnut takes each slice's own colour, `c:dPt`,
    for the slice and its legend key (`6df9331b`): `ChartSeries.pointColors`, read by `readChart` in
    `io/pptxChart.ts` and written back as the pie's slice colours by `io/pptxExport.ts`.
  - Not applicable: the macOS nightly launcher (`ab3aaa19`). Tests: `tests/deckcraftSync6.test.ts` and the legend-key
    tests in `engine/freecast-engine/src/tests.rs`.
- `74591ab..7c5bbed` (243 non-merge commits, 2026-11-27 to 2026-12-01, mostly DeckCraft's egui UI port merged onto
  craft-libs), v1.3.9. Ported by behaviour, redesigned for LightCast; pure look changes were skipped:
  - Ported, slide text: Tab and Shift+Tab at the start of a paragraph, or over a range, change the list level instead of
    typing a tab; elsewhere both type a tab (before, Shift+Tab left the box and ended typing) (`402fcc09`, `0f6e8546`:
    `tabLevelParas` in `domain/textEditing.ts`, `shiftLevel` in `domain/textFormat.ts` (levels 0-8; a paragraph with its
    own `marginLeft` moves by one indent; a box without paragraphs changes its `indent`, as 목록 수준 늘림), the
    `onTabLevel` / `indents` props of `RichTextEditor`, wired in `CanvasEditor`). Alt+1..9 no longer runs a Quick Access
    Toolbar button while text is being typed anywhere (`8974f3b9`: `qatShortcut(…, typing)`). Pressing the paragraph
    ruler or a marker on it no longer takes the keyboard from the text being typed (`477f1c62`, `Ruler.tsx`). From the
    ribbon-w3 merge (`1c7f9ace`): an armed 서식 복사 can be turned off with its button after its source was deselected
    (`painterButtonEnabled` in `domain/formatPainter.ts`).
  - Already in LightCast (tests added): Ctrl+←/→ by word, Ctrl+↑/↓ by paragraph (Shift extends), Ctrl+Backspace/Delete by
    word, rich Copy/Cut (`402fcc09`); 반복 단어 삭제 removes only the word it was found on (`12604caa`: `changeWord`
    refuses changed text); the 탭 dialog uses the ruler's unit (`b9185dec`); chart zero labels keep `?` spaces
    (`64903b70`, already in the vendored `numfmt.rs` since `3791ce11`; `cargo test` re-run). No test: the editor takes the
    keyboard when editing starts (`82479720`, `b73a6a50`, `032eab33`), a pasted image inserts a picture (`1c0e0576`).
    Tests: `tests/deckcraftSync7Text.test.ts`.
  - Not applicable: the rest of `1c0e0576` (egui ribbon focus, twist and preview clock, DIAG prints), `766ce5c1` (egui key
    loop), egui merges ribbon-w3..w11, widgets-w4/w5. No Rust changed; the wasm was not rebuilt.
  - Ported, the slide canvas: a cancelled press (pointercancel, lost pointer capture, or Esc with the button down)
    abandons its drag instead of committing it on the next release, and clears its previews and smart guides, band,
    connection sites, ink, table and point previews, guide drag and crop draft; a freeform, curve or motion path being
    clicked out ends the press as a release (`97a6f1c5`, `ca339a8e`: `cancelledPress` in `domain/canvasGestures.ts`,
    `cancelDrag` in `CanvasEditor.tsx`). The grid draws a line every spacing at any zoom (`7336202a`: `gridStep` in
    `domain/guides.ts`). Ruler numbers sit on whole centimetres, every 1, 2, 5, 10 … cm by zoom, never running together
    (`6028b62d`: `rulerLabelStep`, `rulerTicks(…, scale)` in `domain/tabStops.ts`). 투명한 색 설정 ends when another
    presentation is shown (`5f87b680`: `toolEndsOnDocumentSwitch`). Ctrl+wheel and trackpad pinch zoom the slide about
    the point under the pointer, also from 창에 맞춤 (`f4761dc7`, `2d9061bb`: `wheelZoom` / `anchoredScroll`, used by
    `PptLayout.tsx`; LightCast had no wheel zoom). The slide pane reveals the current slide when another slide takes its
    place (`3c267a5c`: `paneRevealKey`); Ctrl+A in the slide pane selects every slide (`0811adbf`: `paneSelectAll`).
    `routeConnectors` keeps unchanged objects and returns the same list when nothing moved (`4f338e03`).
  - Already in LightCast: typing or IME on a selected shape starts editing it (`55c47804`), the eyedropper ignores its
    arming press and 그룹화 / 회전 follow their entries (`0ae21b38`), the current slide shows selected when none is
    (`bad5045a`), eye and padlock on every 선택 창 row (`6f590e2e`), Shift-click keeps its anchor (`16209810`), section
    headers scroll with the slides (`c29631b0`), consecutive notes edits are one undo step (from panels-w7 `5f4cb054`:
    `reducer.ts` coalesces same-key updates). Tests: `tests/deckcraftSync7Canvas.test.ts`.
  - Not applicable: signed ruler numbers from the slide edge, inches and slide-wide text-ruler numbers (`6028b62d`,
    `106e5f6f`: LightCast numbers from the centre, unsigned, in centimetres, as PowerPoint); look only (`106e5f6f`,
    `7336202a` ink, `0afe42dd`, `6b912066`, `33c0eeeb`, `bb9744d5`, `70440643`, the outline rows of `bad5045a`); control
    protocol and egui plumbing (`9b8f0049`); `dbeef34c` (stops open on one click); egui merges canvas-w6..w14 and
    panels-w4..w14.
  - Ported, slide show and Presenter View: Esc and Backspace act on a slide number being typed first (`481d531f`,
    `4261c104`, `3d46edda`, show-w4 `be48fe86`): Esc clears the typed number (before, `3` then Esc ended the show),
    Backspace removes its last digit; with nothing typed they still mean 축소 / 쇼 마침 and 이전 (`showKey` in
    `domain/showScreen.ts`); plain Enter already went to the typed slide once. Esc turns off an armed 슬라이드 확대
    before it reaches the show (`OutputView`, and a capture listener in `PresenterView.tsx`). Ctrl/⌘ + wheel over the
    shown slide zooms one 확대 step about the pointer and takes over an armed zoom click (`53fbe300`: `wheelZoom`, a
    non-passive wheel listener in `PointerSurface`, used in both windows; the audience window's wheel-to-advance now
    skips Ctrl/⌘). With 자동 the idle arrow still hides over everything, but not while the zoom click is armed
    (`a53e165d`: `arrowHidden`).
  - Already in LightCast (tests added): black letterbox, dark show surfaces and the black end screen (`ef1dd235`,
    `34296c9c`); the presenter's 확대 reads on while the audience is zoomed (`162975ee`, `aria-pressed` added; the Icons
    search was already a flat list); 다음 shows the whole slide (`b99f4987`); a zoom at the slide's edge stays over the
    slide (`c928365a`); arrows run show commands and G opens the grid from either window (`a53e165d`, `0811adbf`).
    Tests: `tests/deckcraftSync7Show.test.ts`.
  - Not applicable: the automation held clock and readout drawing (`34296c9c`), egui prepared-frame bookkeeping, presenter
    window kind and placement and New Window padding (`b0e7f71e`, `d3133444`, `023f93bb`: egui viewports; LightCast's
    presenter is the console window), control-protocol key completion (`f4c75d9b`), the web presenter popout protocol
    (`c53cefd4`, `733ac61d`), egui merges show-w4..w10 and platform-w3..w5. Left different: show keys still move the show
    while the 모든 슬라이드 grid is open (DeckCraft ignores them there).
  - Ported, dialogs and panes: 사진 앨범 편집 edits an album saved without an id instead of adding a second one
    (`81bd1793`: `AlbumRef`, `albumRefAt`, `albumToEdit`, `albumIndexes` in `domain/photoAlbum.ts`; the id-less album is
    the run of id-less album slides around the current slide and gets an id when rebuilt); every comment card replies,
    resolves, reopens and deletes its own comment through `editComment` in `domain/comments.ts` (`a40f5f1e`: an empty
    reply or unknown comment is ignored, reopening drops `resolved`, the reply box is disabled without edit rights);
    하이퍼링크 › 현재 문서 starts on slide 1, an existing slide link keeps its slide (`a75f3c91`); 글꼴 바꾸기 moves 현재 글꼴
    to the first font still used after a replacement (`a75f3c91`); `.pptx` export writes `saveSubsetFonts="0"`, since
    LightCast embeds whole faces (`b4cf72c7`: `wholeFontFaces` in `io/pptxFonts.ts`, patched on every write).
  - Already in LightCast (tests added where useful): the SmartArt layout gallery marks the current layout (`4f56b9f0`),
    삽입 › 그림 (`d29da044`), one Escape closes the Icons library and its grid is capped (`422ec973`, `467fd6bd`), a fresh
    자동 고침 form each time with 바꿀 내용 / 결과 (`ce2f17b3`), the animation timeline keeps its width (`64c1a82d`), a
    failed open posts its error (`beaf0c89`), compress and pattern colour openers (`33788668`, `f50ee30a`). Tests:
    `tests/deckcraftSync7Dialogs.test.ts`.
  - Not applicable: closing answers held for a document state (`f22922ec`, the closing part of `d29da044`: LightCast
    saves as you work and asks nothing on close); automation `ui.dialog.open` / `file.save` plumbing (`ae3b354e`,
    `6f80bf8b`); JPEG export and the transparent option (`149ca6ec`: LightCast's export has no such option); DeckCraft's
    font catalogue (`701d142e`); render and harness tests (`5d2e4eb3`, `36d9eb2a`); the look-only parts of `a75f3c91`,
    Reuse titles (LightCast shows thumbnails) and album item JSON (automation); ribbon, format pane, overlay and
    backstage look (`1d710d36`, `6ed8efc5`, `30eaf5a9`, `d59e6555`, `02a6625c`, `eaa22c0e`, `9877e57f`, `ba30bdea`,
    `2d7711a4`, `56935cee`, `2fde397a`, `378872f4`, `f7820a77`, `e82eec3a`, `4fab4ded`); egui merges dialogs-w4..w19 and
    shell-w3..w12.
  - Also not applicable (the rest of the range): craft-libs / egui repins, contract stubs, local egui overrides and
    compile fixes (`c9f490e4`, `0750909b`, `df8f2bae`, `fce9c9a7`, `87271ea9`, `d7f11666`, `f8023e17`, `6b4b3ed8`,
    `9f4e5ecd`, `36074c64`, `837475a1`, `f73c59ae`, `61566237`, `8cdff9cc`, `d1ebb5a3`, `20bb9fb9`, `71989241`,
    `3a4d0631`, `13ea89fa`, `f08fbeae`, `8d162e02`, `1eb1f038`, `59c98f36`, `08a631ad`, `30735ede`, `72db0631`); the
    production merges (`0348d881`, `0274166b`, `a456296b`, `83ea3039`, `5d73414b`, `41c04f0d`) and egui look and sizes
    ("as production", `7714f322`, `f923daba`, `320d98f8`, `8d04c256`, `d0fae037`, `16209810`'s look, `cd4cf5ae`,
    `0f2e72ed`, `02044715`, `40f49ed6`, `ad7e52e5`, `a3cfbc35`, `8bd6056c`, `1ed59f28`, `65b86d6e`, `f040c882`,
    `57a854e0`, `34ecd101`); control protocol and test harness (`cc932416`, `cbd3c49c`, `a5fa8ed3`, `b760926b`,
    `46eed359`, `6c329b6c`, `8e7a3325`, `bd1a4196`, `8d8cfc4d`, `ca67e4c7`, `71486f44`, `54e7dc9b`, `414f2a39`,
    `58892b83`, `836dc36b`, `7447c3a8`, `af963475`, `d44cee71`, `fecdb875`, `f67d07f1`); clippy and cargo fmt; the
    DeckCraft v0.20.0 release (`08a36bf6`); nightly packaging, signing and CI (`03365c2d`, `06bb0be9`, `d3fce58f`,
    `05874efd`, `b6dd921b`, `39ab63b8`, `04037f47`, `51da74cb`, `cc4245a8`, `274ec864`, `62b8306b`, `a31d74c5`).
- `7c5bbed..e7b67fb` (88 non-merge commits, many from October–November branches merged on 2026-11-28 to 2026-12-02),
  v1.4.0. Ported by behaviour, redesigned for LightCast:
  - Ported, sections and custom shows: accepting a compared slide puts an inserted slide in the section it lands in and
    drops an accepted deletion from every custom show (`80cc9b65`: `accept`, `acceptPatch`, `acceptAllPatch` in
    `domain/compare.ts`, `sectionAt` in `domain/sections.ts`, used by `reviewPanes.tsx`); 구역 및 슬라이드 제거 prunes its
    slides from custom shows (`432db38d`: `pruneCustomShows`, `slidesPatch`), and so do ordinary slide deletion
    (`deleteSlides` in `domain/slideEditing.ts`, before it left dangling ids) and removing hidden slides in 문서 검사.
    슬라이드 다시 사용 keeps each reused slide's internal links (`55037911`, LightCast's form of the problem: there are no
    tags parts, but connector ends, animation targets and triggers and comments pointed at the source's old ids;
    `cloneSlideObjects` in `domain/editOps.ts`).
  - Ported, connectors (`ffcb3fe6`, `6cf52800`, `39d8c5d7`, `f0c4bd6e`): with no site, each end takes the site facing the
    other shape along the line between the box centres, a tie goes to the lower site index, and with one site given the
    other end is the site closest to it (`connectorSites`, `shapeSites` in `domain/editOps.ts`; `routeConnectors` keeps
    valid stored sites and places the ends itself). The engine's `shape.connect` ignored `fromSite` / `toSite` (no
    camelCase on `ConnectReq` in `freecast-engine/src/merge.rs`): fixed, with snake_case aliases, and tested.
    Formatting set on an empty shape survives typed text (`ffcb3fe6`'s second half, taken back out by `996d67c1`): already
    in LightCast, test added.
  - Ported, tables (engine, wasm rebuilt): 열 삽입 makes the new column as wide as its neighbour, leaves the other widths
    alone and grows the table (also past the slide edge); 열 삭제 narrows the table by that column (`76c05c12`, `d3161f6b`,
    `54a9f741`, `555e12c1`, `41063f36`: `column_templates` / `edit` in `freecast-engine/src/table.rs`,
    `widthAfterColumnEdit` in `domain/tableBorders.ts`, used by `tabsContext.tsx`); the new column copies the neighbour's
    cell formatting, not its text, a covered neighbour resolving to its merge anchor across and down (`f0c202dc`,
    `c86eee03`, `f65e481c`); a `keepWidth` that is not a bool is refused (`63d1d2e5`). Already in LightCast (tests added):
    resizes past the table are refused (`4ca6a795`, `setTrackSize`), merges grow only when the new column lands inside
    them (`522f097f`, `8b6fdce1`, vendored `model/src/table.rs` already matches), one undo step per insert (`6d04a70c`).
  - Ported, spelling (`freecast-engine/src/spell.rs`, LightCast's copy of DeckCraft's Hunspell-style checker):
    `e79e6538`, `77cc922b`, `74f6e2c9`, `4bc331c4`, `d163b84e`, `6921db0f`, `62e00839` (COMPOUNDPERMITFLAG, compound parts
    taking flags from affixes, ONLYINCOMPOUND affixes, affixes that need another, a prefix completing a suffix, the
    compound-end exclusion only for the plain compound flag), with DeckCraft's tests.
  - Ported, text and colours: 글꼴 dialog OK with 글꼴 색 untouched keeps every run's stored colour, alpha included
    (`25dc8b9d`: `fontDialogColor` in `domain/textFormat.ts`, `colorPicked` in `FontDialog`); a colour transform with a
    non-integer value is skipped, not zeroed (`0bce1064`: `colorOf` in `io/drawingml.ts`); symbol-font bullets, inherited
    ones included, and `<a:sym>` / symbol-font runs draw their symbol, not a literal or private-use character (`6cee207f`,
    `29296c87`, `77d0ad61`, `f3de3f71`: new `domain/symbolFont.ts`, `bulletOf` / `readRun` in `drawingml.ts`,
    `bulletStyle` in `io/pptImport.ts`). Paste: LightCast objects on the clipboard paste as objects while a text box is
    being edited (`93caf4d2`: `pastesAsObjects` in `domain/clipboard.ts`, `onPasteObjects` on `RichTextEditor`,
    `pasteObjectsWhileTyping` in `CanvasEditor`); pasting into the notes while editing them already worked (`0d190bc0`,
    test added).
  - Not applicable, text: the 글꼴 dialog's preset / system bases, inv / comp / gray, transform order and 256-mod cap
    (`78b64ed2`, `aa0afa14`, `37ac38ca`, `36bf5591`, `d379334e`, `c3aab3ac`, `2427c605`: LightCast resolves imported
    colours to hex when reading, so there is no colour structure to keep); automation commands refused with none of their
    keys (`a1217166`, `d542b35b`, `90e44a61`, `456cecdc`: no command layer).
  - Ported, import / export: 개요에서 슬라이드 reads UTF-16 LE / BE by BOM and drops the UTF-8 BOM (`e1ce3b95`:
    `decodeText` in `io/sourceText.ts`, `OutlineDialog` now reads bytes); RTF `\'hh` bytes are decoded in the
    `\ansicpg` code page, including double-byte 949 / 932 / 936 / 950 (`ca1cc70a`: `rtfToText` in `io/songFormats.ts`;
    LightCast has no RTF outline import, so this is the ProPresenter reader); sound in a video container stays sound in
    PPTX both ways (`d01e5a1c`, `4f959912`, `cf7d35c9`: `clipMime` / `mediaExtension` in `io/pptxMedia.ts`,
    `mediaKindOf` in `io/pptxDeck.ts`); a singly flipped `.ppt` shape's stored angle is mirrored back (`e00af8ee`:
    `visualRotation` in `io/pptBinary.ts`; the `pptImportDeep` fixture now stores 330° for a 30° flipped shape); an OLE
    object without its own picture falls back to its VML preview, found by `o:spid` through conditional comments
    (`348014c7`, `8f82023a`, `3e8da178`, `d0fd5d8d`: `stripVmlConditionals`, `vmlPreviewRels` in `io/oleObjects.ts`).
    Already in LightCast: save / export names and formats it cannot write (`fce2a88d`, `f9a328a1`, `488aca4e`,
    `e8c207e6`, `0da7712a`: the extension always follows the chosen format, `safeFileName`, test added). Not applicable:
    empty presentation text styles kept on save (`237718c8`: LightCast's exporter writes its own defaults and resolves
    inherited styles on import).
  - Ported, rendering: path gradients read and write `path="rect" / "shape"`, `fillToRect`, `a:tileRect` and `flip`
    (new `SlideElement` fields `gradientPath`, `gradientFocus`, `gradientTile`, `gradientFlip`; `gradientTilingOf` in
    `drawingml.ts`, `fillXml` in `io/shapeXml.ts`); circles end on the circle around the tile with the focus in the shape
    box, rect paths draw X-shaped contours, and tiles repeat (mirrored for flips) only on an axis the tile does not span
    (`0aaadb29`, `926b7a86`, `e187f1d2`, `5af8de0a`: new `domain/gradientTile.ts`, `ui/PathGradientPaint.tsx`). Left: a
    `shape` path is still drawn as a circle, `tileRect` on linear gradients, the tile in 도형 서식. Not applicable:
    raster detail in narrow tiles (`b78f16a1`, `0c79f0dd`: LightCast draws vector SVG), docs (`b4294d8f`).
  - Ported, slide show: a transition's clock starts on the frame after its first is drawn, and a hidden show window ends
    a transition counted from the key press (`5c179822`, `877e6db6`: new `domain/transitionClock.ts`,
    `useTransitionProgress` in `ui/ShowEffects.tsx`, used by `FxTransition` and `MorphTransition`).
  - Not applicable: accessibility checker findings (`2ee3785c`, `eec73f33`, `43815b28`: removed on purpose); Symphonia
    decode caps (`0540fe22`, `4ab850e2`: LightCast plays media in the browser); RPM packaging (`767221ca`, `e779415c`,
    `8a9159a4`, `f41ae047`); MCP schema (`75f79812`); Rust import tidy-up (`0666ef99`); docs (`5529c695`, `d403e047`,
    `1da4e334`, `11362ac7`, `b697455e`). Tests: `tests/deckcraftSync8{Model,Table,Text,Io,Render}.test.ts` and the new
    Rust tests in `freecast-engine`.
- `e7b67fb..c405f40` (3 commits, 2026-12-02 to 2026-12-03), v1.4.1:
  - Ported: each mouse-wheel notch moves the slide show, without the trackpad cooldown (`076a95b7`, #1724): new
    `domain/showWheel.ts` (`wheelNotches` tells a notched wheel — `wheelDeltaY` ±120, lines, pages — from continuous
    scrolling; `ShowWheel` adds up fractional notches, drops the leftover on a change of direction, caps one event at
    10 notches and keeps the 250 ms cooldown for trackpads only; `wheelActions` applies notches in arrival order, so
    forward on the end screen ends the show and back resumes the last slide), used by the projector window
    (`views/OutputView.tsx`). LightCast's wheel stays PowerPoint's Page Down / Page Up (an animation build is a step),
    so DeckCraft's clamping of a multi-notch event to the last slide and its looping-show wrap are left to the
    console's `live/next`. Tests: `tests/deckcraftSync9.test.ts`.
  - Already in LightCast: standalone `.emf` / `.wmf` files insert as pictures (`c405f400`, #2392): every picture
    chooser accepts `.wmf,.emf` and `pictureBlob` finds a metafile by name, MIME type or bytes (an empty or
    `application/octet-stream` type included) and draws it through `src/domain/metafile/`; tests added for the real
    LibreOffice EMF / WMF fixtures given with the MIME types browsers report.
  - Skipped: `75c29c27` (DeckCraft's PPT many-runs import test compares two sizes instead of a 20 s limit; tests only,
    and LightCast has no wall-clock PPT import test — the 20 s limit in `tests/metafile.test.ts` is a fuzz guard for
    the metafile reader, not an import timing).
- `c405f40..c2e9cb6` (77 non-merge commits, many from October–November branches merged on 2026-12-02 to 2026-12-04),
  v1.4.2. Ported by behaviour, redesigned for LightCast:
  - Ported, Morph pairing (`e1738a5b`, `218bf7fa`, `b6c8adba`, `29f90a37`, `7df135e8`, `04588182`, `f51dc225`,
    `ef4a4f4f`, #2467: `morphPairs` / `sameMorphObject` in `domain/morph.ts`): a forced `!!name` pairs anything; a name
    pairs only the same object; the same kind and text is unchanged; the same kind and preset shape without text also
    pairs only the same object. The same object is the same content apart from what LightCast's Morph interpolates or
    what only identifies an object (id, name, box, rotation, flips, opacity, colour, outline colour, font size, fill,
    group ids), or a difference only in the outline (`shape` / `adj` / `radius` / `ellipse` / `maskShape`, on shapes and
    pictures) or only in a picture's `crop`; a same-named object with other text, another picture or another outline
    style fades in place. Each pass indexes the unused new objects by key plus a content signature (exact, without
    outline, without crop; key-sorted JSON, which writes -0 as 0), so an incompatible same-named candidate is passed over
    for the next compatible one and a candidate taken through one signature is retired from all. A duplicated group
    (flat in LightCast: new member ids and a new `groupId` / `groupName`) pairs member by member, a glued connector being
    compared by its sites, not by the ids it is glued to. `MorphTransition` now pairs once per transition, not per frame.
    The vendored `engine/deckcraft/anim/src/morph.rs` and `tests.rs` take DeckCraft's patch as is (`freecast-engine`
    does not call it; its Morph falls back to a fade).
  - Ported, slide show (`cf3aa057`, `4dbcf0e6`, `7e3c6d13`, #2084: new `domain/showTransition.ts`): a click, a forward
    key, a forward wheel event (however many notches), the show toolbar's ▶ and Presenter View's 다음 all reach
    `live/next`, and while the slide's transition plays that only finishes it; the next click goes on. `goLive` records
    `transitionEnds` (from when the slide went live, as DeckCraft counts from the key press); `finishTransition` sets
    `transitionFinished`, which every screen reads through `liveCanvasProps` and which makes `TransitionLayer` stop
    drawing the transition and start a With / After Previous first animation at once. Auto-advance (`live/next` with
    `auto`) still moves on.
  - Ported, engine: animated slide-show frames are prepared faster (`052435f0`, #2584: vendored `anim/src/timeline.rs`
    with its tests). LightCast has the same cost: `anim.sample` calls `Timeline::state_with` per animated object and
    paragraph every frame, and each call sorted that object's effects again; the timeline index now keeps them in
    Animation Pane order and media cues per step are found by binary search. The wasm was rebuilt. Tests:
    `tests/deckcraftSync10Show.test.ts`, `cargo test -p deckcraft-anim`.
  - Ported, text tab stops (#1663; `domain/tabStops.ts`, `TabbedLine` in `ui/SlideCanvas.tsx`): a centre or decimal
    stop past the right margin is moved in by the text after its alignment point, so the whole segment ends at the
    margin (`fface303`); a right stop past the margin already acted at the edge (`89a2746e`, from `5a6add63`), and stops
    were already chosen by where they are set, clamping only past the margin (`cbbc3347`). A tab now moves to the next
    line with its text when its right, centre or decimal stop's text does not fit what is left of the line but fits
    with the tab on a fresh line, counting the fresh line's tab advance (`e662477f`) and leaving trailing spaces out
    (`e770e72f`, `55427463`); left and default tabs still wrap between the words after them (`5cc5d9b8`); a tab running
    past the edge also starts the next line (`1f4a7afc`). `layoutTabLine` takes where wrapped lines start
    (`wrappedLineStart`) and returns `breaks`; `TabbedLine` breaks the line there. Not for boxes set not to wrap,
    right-to-left or vertical text, or a tab after text the browser already wrapped. `e3423744` (Rust test signatures)
    and `ec53a162` (doc comments): nothing to port.
  - Already in LightCast (test added): 위 첨자 Ctrl+Shift+= and 아래 첨자 Ctrl+= while typing (`39d54845`, `c3deb83e`), now
    `scriptShortcut` in `domain/textFormat.ts`; DeckCraft's egui zoom-key clash does not apply.
  - Ported, text: formatting set while typing in an empty shape goes to the shape, so the text typed next has it
    (`3e221ccb`, `c8b0ea54`: `emptyBoxFormat` in `domain/richText.ts`, `reformat` in `RichTextEditor`; before, Ctrl+B in
    an empty box did nothing); text set next already kept it (test added). With a table selected, the 글꼴 toggles show
    the first selected cell's bold, italic, underline, strikethrough and colour and set them on the selected cells, or on
    every cell when only the table frame is selected, as in PowerPoint (`6b766e8d`: new `domain/tableCellFormat.ts`,
    `textTarget` in `ui/ppt/editor.ts`; before, 굵게 set the frame's `bold`, which the table drawing ignores). AutoCorrect:
    Ctrl+Z right after a replaced word, sentence capital or ordinal superscript takes back only the correction, with the
    caret after the space (`2359e5c0`: `corrected` in `RichTextEditor`), and a space after punctuation does not correct
    the word again (`0b1399df`: `autoCorrectAt` looks past trailing punctuation only for text that came in one piece).
    Not applicable: `d4bfc8c8` (Rust paragraph normalisation), `d276e5df` (web smoke test). Left: italic, underline and
    strikethrough in a table cell are runs, which retyping the cell in the format pane drops (as before). Tests:
    `tests/deckcraftSync10Text.test.ts`.
  - Ported, import / export: RTF code-page runs follow DeckCraft's outline reader: a double-byte lead byte takes a raw
    ASCII trail byte (`\'b0a`, `\'83A`) and an escaped literal (`\'95\\`, `\'93\{`, the same as `\'5c` / `\'7b`), and a
    group boundary or any control word ends the run, so a lone lead byte decodes as U+FFFD instead of swallowing the
    next letter (`88151762`, `865198fd`, `1ab27665`, #2556: `rtfToText` in `io/songFormats.ts`; LightCast has no RTF
    outline import — 개요에서 슬라이드 reads .txt / .md only — so this is the ProPresenter reader; 932 / 936 / 949 / 950
    decoding itself was there since `ca1cc70a`). The .txt outline export ends every line CRLF, turns a lone CR into a
    space and does not double an existing CRLF (`d2a4dd03`, `2092cc97`, `cc634de3`, #2387: `crlfText` / `outlineToText`
    in `domain/outlineExport.ts`; LightCast has one .txt outline target, so `2092cc97`'s explicit-export routing has
    nothing to route; the tests of `5ee6022a`, `58e0aa3a` are ported). A group's fill reaches members that say
    `a:grpFill` (before, they came in unfilled), and a group picture fill is one picture across the group: each member
    gets the stretch insets of its part (new `SlideElement.fillImageRect`; `groupFillFields` / `walk` and
    `a:stretch/a:fillRect` in `fillFromNode` in `io/drawingml.ts`; drawn stretched in `ui/EngineElements.tsx`; exported
    as each member's `blipFill` with `fillRect` insets by `fillXml` in `io/shapeXml.ts`, since LightCast groups are
    flat; a new picture fill clears it). This covers DeckCraft's render and PPTX tests (`949562d9`, `057dba07`,
    `ad6e1759`, `7ebc2cb9`, `2327905e`, #1798); `e3781b10` only fixes the Rust test's XML lookup. Left: a group gradient
    is drawn per member, member rotation / flip is ignored in the picture's insets, the format painter does not copy
    `fillImageRect`.
  - Not applicable, import / export: MP4 sample tables checked before the probe demuxes for a duration (`0091d8c9`,
    `65debf46`: LightCast only writes MP4 in `domain/videoMux.ts`, the browser plays media, nothing reads `stsz` /
    `mvhd`). Tests: `tests/deckcraftSync10Io.test.ts`.
  - Ported, editor: 구역 및 슬라이드 제거 keeps the current slide by id; when the current slide goes with its section, the
    slide that takes its place (the last slide when the section ended the deck) becomes current and the object selection
    is cleared (`700d4dbb`: new `currentAfterSectionEdit` in `domain/sections.ts`, used by the 구역 menu in
    `ui/ppt/tabsMain.tsx`); the same rule fixes 구역을 위로 / 아래로 이동 and 구역 제거, which kept the old position, so a moved
    section put a different slide on screen. 도형 모양 변경 goes through the new `changeShape` in `domain/shapeOps.ts`, which
    reshapes only `kind: 'shape'` objects: an icon from 삽입 › 아이콘 is its own `kind: 'icon'` and never turns into a
    preset that still counts as an icon (`a01bc8f8`; DeckCraft clears its `DECKCRAFT_INSERTED_ICON` tag, LightCast has no
    such tag). 사진 앨범 lays out a metafile (EMF / WMF) picture with its own aspect, not 4:3 (`be6c83ac`: new
    `metafileBlobSize` in `domain/metafile/image.ts`, finding a metafile as `pictureBlob` does; the album dialog's
    `pixelSize` in `ui/ppt/albumDialog.tsx` uses it before the browser decoder, which cannot size a metafile).
  - Already in LightCast (test added): slide deletion reports only the slides it deleted (`39fd7ed9`): `deleteSlides` /
    `deleteSlidesAt` take each slide once, ignore ids and positions that name no slide and return the deck unchanged
    when nothing matches; `trashSlides`, the cursor fix-up and `pruneCustomShows` count only slides really gone.
  - Not applicable, editor: table resize errors naming their source (`239f293c`: LightCast's `table.rs` clamps the row
    and column and has no out-of-range resize error, nor does the vendored model); `smartArt.colors` / `layout` / `style`
    answering `{id, ids}` (`1fdc52ce`, `46b8dfa2`: LightCast's `smartart_fc.rs` is a layout function with no command
    layer or shape ids); Save refusing to overwrite files it cannot write (`ad49f99b`, `d1b9662e`: LightCast saves into
    its library, never in place, and exports always take the chosen format's extension); an already-open presentation
    coming forward on Open (`ca3b0265`, `51958983`: Open imports a copy into the library, no document is tied to a file
    path, and 보기 › 새 창 deliberately shows a deck in a second window). Tests: `tests/deckcraftSync10Editor.test.ts`.
  - Skipped: picture-file-name checks for alt text (`910f4e86`, `6dfad567`, `d7702e74`, `10a319f0`, #2514: the
    accessibility checker was removed on purpose); interface languages from craft-i18n (`352ecf87`: LightCast's UI is
    Korean); FreeBSD docs (`0eccc71a`); soak and memory tests (`8519680d`, `dd18f64d`, `bb345f28`, `23f0cd1c`,
    `9e00c7ae`, `4885a172`, `9e73fef1`); WASM smoke tests (`9c600da8`, `657686d6`); freeform press-cap test hooks
    (`82c2bf33`, `0cc4e2ab`: test-only, no behaviour); colour-crate lints (`e9dbf104`, `25ea1eb0`).
- `c2e9cb6..d87969e` (26 non-merge commits, some from November branches merged on 2026-12-05 to 2026-12-07), v1.4.3:
  - Ported, picture format: a correction that changes nothing adds no edit and no undo step, also when a typed
    percentage differs from the stored fraction only by round-off (`68a03baf`, `68e25c02`, `d87969e9`, `5fcaad19`:
    `pictureAdjustChanges` / `opacityChanges` in `domain/pictureFormat.ts`, checked by `adjust` and the 투명도 menu in
    `PictureFormatTab`, `ui/ppt/tabsContext.tsx`; before, picking the same 밝기/대비, 채도 or 다시 칠하기 again made a new
    picture and an undo step). Numbers can be typed for 선명도, 밝기, 대비 (수정 › 그림 수정 옵션), 채도 (색) and 투명도, applied
    on Enter or when the box is left, clamped to PowerPoint's ranges (`c0fb0778`: `CORRECTION_FIELDS`, `parseCorrection`,
    `correctionPercent`, `CorrectionBox`). LightCast has no Format Shape slider pane; the boxes sit in the ribbon menus.
  - Ported, slide pane: the thumbnail menu's 슬라이드 숨기기 acts on every selected slide in one edit, reads
    슬라이드 숨기기 취소 only when all of them are hidden (a mixed selection hides) and carries no single-slide mark
    (`6fc7c0a7`, `e1e0e010`: `allSlidesHidden` / `toggleSlidesHidden` in `domain/slideEditing.ts`, `hideTargets` in
    `ui/ppt/PptLayout.tsx`). The ribbon's 슬라이드 숨기기 still acts on the current slide.
  - Ported, animations: easing (`886ba4b7`, `82ce5caf`): `SlideAnimation.smoothStart` / `smoothEnd` / `bounceEnd`
    (fractions of the duration, new `domain/animEasing.ts`: `easingOf`, `easingPatch` — an omitted value is kept, out of
    range is refused, start + end never pass the duration), sent to the engine (`AnimIn` in
    `freecast-engine/src/animation.rs`, which the vendored timeline already eased by), set in 애니메이션 › 타이밍 as
    부드럽게 시작 / 부드럽게 종료 / 바운스 종료 in seconds (`ui/ppt/tabsShow.tsx`), read from PPTX `accel` / `decel` /
    `p14:bounceEnd` (`io/pptxTiming.ts`) and ODP `smil:accelerate` / `smil:decelerate`, and written to ODP
    (`io/odpAnim.ts`). LightCast's PPTX export does not write object animations, so easing is not exported to PPTX.
  - Ported, animations: Desaturate grays the text of a text box, placeholder or shape with text, and the fill only of a
    shape (not a text box) with a solid fill of its own, or of an object with no text (`bed4db6f`, `8667029f`,
    `669aa15c`, `11f10a85`: vendored `anim/src/{effects,lib,timeline}.rs` take DeckCraft's `has_text`, `grays_own_fill`,
    `text_desaturation`, `desaturate_color` and its test; LightCast adds `fill_desaturation`, the amount behind the
    tint). The app sends `text` / `textBox` / `fill` for objects with emphasis (`boxLook` in `domain/animations.ts`) and,
    since its show ignores `tint`, draws the grays itself: `grayscale()` on the object wrapper for `fillGray`, on the
    text lines (`[data-text-element] > *`, `[data-shape-text] > *`, a paragraph's own state) for `textGray`
    (`ui/ShowEffects.tsx`). Before, Desaturate showed nothing at all in LightCast. Left: the other colour emphases
    (어둡게, 밝게, 개체 색, 보색 …) still only produce an engine `tint` that the show does not draw. The wasm was rebuilt.
  - Already in LightCast (test added): paragraph animations honour triggers (`9b2c47f3`): `anim.sample` gives paragraph
    states the trigger playheads as it does objects. DeckCraft's click-order stamps (an exit and an entrance on two
    triggers played in the order clicked) are not modelled in LightCast for objects or paragraphs.
  - Not applicable: preferred fallback font families pre-checked by cmap (`49079879`: the browser picks fallback glyphs,
    LightCast has no font database); AutoRecover folder made owner-only (`053061d8`: LightCast saves into its library
    and has no AutoRecover folder); a compound's first part before a hyphen ending in a linking s (`c4e10cd8`: German
    Hunspell compounds; LightCast ships only en_US and checks Hangul with its own list).
  - Skipped: accessibility reports of media names (`616d5645`, `e3b6e501`: the checker was removed on purpose);
    MCP / automation / agents / ArtCraft Launcher (`108ee6be`, `b495f9dd`, `cae5964a`, `a6f0cacc`, `bbf4ecdf`,
    `9152ba1e`); macOS packaging of deckcraft-cli (`6c1eb280`). Tests: `tests/deckcraftSync11.test.ts`,
    `cargo test -p deckcraft-anim`, `cargo test -p freecast-engine`.
- `d87969e..680f2bb` (28 non-merge commits; the show-media and Preferences ones are November branches merged on
  2026-12-07 / 2026-12-08), v1.4.4:
  - Ported, slide show media set to 쇼 동안 숨기기 (`68184a20`, `0bdb5a18`, `9bfb5852`, `1509fd6e`, `a4a1e4eb`,
    `0992527d`, `8f340777`): a video set to hide shows from its start until it ends, so a paused video stays visible
    and clickable (before, LightCast hid it again on pause); one not started yet or played to its end stays hidden
    (`VideoObject` in `ui/SlideCanvas.tsx` keeps a started state, reported to the window's `activeShowVideos` in
    `domain/mediaPlayback.ts`); a hidden video draws no 미디어 컨트롤 bar; hidden media are not click or pointing
    targets, so the object below gets the click (`hiddenInShow`, used by `actionAt` / `hoverAt` in
    `domain/showActions.ts`); 발표자 보기's 다음 preview leaves media hidden on entry out (`hiddenOnEntry`,
    `slideAsEntered`, `ui/ppt/PresenterView.tsx`).
  - Already in LightCast: hidden audio stays hidden while it plays, in the show and in transition pictures (the
    departing slide is drawn by the same show canvas, which leaves a hidden audio icon out); `8f340777`'s Fade texture
    guard has no counterpart.
  - Ported, 모든 애니메이션 popup (`27dd4570`): its tiles already stood at the ribbon strip's size; they now have one fixed
    height and the popup is capped at eight rows (`ANIM_POPUP_ROWS`, `animPopupMaxHeight` in `ui/ppt/tabsShow.tsx`,
    never more than 70 % of the window), scrolling the rest.
  - Not ported, Preferences (`eceecf1f`, `8c3fa192`, `1ca9ba8c`, `fb85aaf5`, `eaa2df55`, `2be3237c`, `a04a7cb0`,
    `8fd8d1f3`): LightCast's ⚙ 설정 is a page of the console, not a modal with OK / Cancel, and Esc and Enter do not close
    it, so a dialog closed above it with Esc or Enter already leaves it open; a separate modeless window would mean a new
    Electron window for the console's settings, which is not done. The typed interface size (화면 크기, %, 다시 설정) was
    left out on purpose: the desktop app would have to use Chromium page zoom, which is per origin, and the console,
    projector, stage and mixer windows share one origin, so it would also resize the projector output. 보기 › 확대 /
    축소 / 실제 크기 in the app menu already sizes the window. Port it once the console's zoom can be kept to its own window.
  - Not applicable: the macOS status bar moving the window (`22fab7d0`, `e50a459f`, `8628ae7e`, `a229dd3f`,
    `e349383f`, `7e31f9d7`, `6815a888`; `ace39457` reverted by `2b029336`): DeckCraft draws its macOS window under an
    inset title bar, LightCast's windows keep the system title bar (no `titleBarStyle`), which already moves the
    window, and `-webkit-app-region: drag` works only in frameless windows.
  - Skipped: automation `engine.key` reaching a modal dialog's Escape (`e81c726c`, `529d6003`). No Rust changed, so the
    wasm was not rebuilt. Tests: `tests/deckcraftSync12.test.ts`.
- `680f2bb..d7f9148` (33 non-merge commits; many are October–November branches merged on 2026-12-08 to 2026-12-09), v1.4.5:
  - Ported, long chart titles (`4d961fea`, `9195d752`, `327877a7`, `40f0c445`): a title wider than the chart wraps at
    spaces (inside a word, e.g. unspaced Hangul, when one word is too long; at its own line breaks), the plot starts under
    its last line, and the title never takes the axis-label band (3.7 label sizes) and a 1 px plot; lines past that are
    clipped (`wrap_title`, `title_advance`, `auto_plot_bottom` in `engine/freecast-engine/src/chart.rs`; a one-line title
    is drawn as before). The plot's bottom edge stays at least 1 px under its top in a tiny chart.
  - Ported, whole-word Find / Replace keeps combining marks in the word (`ce733bef`): `word_char` in
    `engine/freecast-engine/src/find.rs` counts Unicode marks (U+0301, Hebrew niqqud, the Hangul tone marks U+302E/F) as
    word characters, via the `unicode-properties` crate DeckCraft uses. Hangul syllables and conjoining jamo were already
    letters.
  - Ported, a picture part's declared content type (`66276498`, `e0d910b9`): `[Content_Types].xml` is read
    (`declaredContentType` in `domain/io/pptxDeck.ts`, Override by part name then Default by extension) and every picture
    part, VML previews of OLE objects included, is stored as its declared image type (`pictureMime`), a declared EMF / WMF
    is converted as a metafile whatever its name (`isMetafilePart`), and a name without its type gets the extension
    (so 움직이는 GIF tools still find it). The extension fallback already covered jpe, bmp, tif/tiff and webp.
  - Ported, the 새 슬라이드 layout gallery scrolls on its own (`fc0af2c6`, `e48e0349`): whole 104 px rows of the room the
    menu has below (or above) its button, minus the three commands under it, at most seven rows; under two rows the menu
    scrolls as before (`ui/ppt/galleryHeight.ts`; `DropButton`'s `render` gets the room). 레이아웃 (apply a layout) is a
    plain list with nothing under it, and the menu already scrolls within the window: already present.
  - Already in LightCast: animated GIFs play every frame (`2963c30b`, `63166e78`): the editor and the show draw a GIF with
    the browser's own `<img>`, which has no frame budget, and Compress Pictures leaves GIFs alone (`compressElement`).
  - Not applicable: export formats that conflict with the path (`800267db`): LightCast's exports name the file from the
    format chosen, there is no path + format command; Quick Access Toolbar labels staying literal (`60502905`,
    `b209c54c`): LightCast's UI is Korean only, its 빠른 실행 도구 모음 labels are never translated; audio output retry
    (`4aabe125`): LightCast plays media in the browser, it has no native audio output; FreeBSD / PulseAudio / CPAL audio
    backends and nightlies (`e18e5180`, `b240d28c`, `208e4440`, `1fd47b7b`, `d2f47ffb`); wgpu on Intel Macs (`64830ac6`).
  - Skipped: craft-i18n interface languages and their follow-ups (`82dabedd`, `0497b826`, `87e51745`, `e12c30e9`,
    `ac37d8c8`, `aa695875`, `20870af1`, `7d138e0e`, `5c1f35f2`, `e90bbb1a`, `abd0f5d8`; LightCast's UI is Korean),
    formatting only (`5b50cc8c`). Rust changed, so the wasm was rebuilt. Tests: `tests/deckcraftSync13.test.ts`, engine
    tests `long_chart_titles_wrap_reserve_their_height_and_leave_the_plot_room`,
    `whole_word_find_keeps_combining_marks_in_the_word`.
- `d7f9148..a198bef` (38 non-merge commits; many are November branches merged on 2026-12-08 to 2026-12-09), v1.4.6:
  - Ported, hyperlink colour (`413e36fc`, `f2a1ebd1`, `56668b8c`, `47da4dc4`, `adff1d22`, `93c2f0f4`; `148d7c2c` docs
    only): new `domain/linkInk.ts`. A link is read against an opaque run highlight, else the shape's opaque solid fill
    (`linkBackground`, `solidFillOf`); a translucent highlight keeps the link colour. LightCast's automatic link colour
    (`autoLinkColor` in `ui/runStyle.ts`: #0563c1, or #8ab4f8 under light text) that reads below 4.5 : 1 becomes the other
    link blue when that reads, else the box's text colour, else black or white (`readableLinkColor`). A picked hyperlink
    colour (a theme's `linkColor`, LightCast's counterpart of Create New Theme Colors' hyperlink, which LightCast does not
    draw on slide text) is kept; transparent ink is always replaced. Box level: `--link-color` in `SlideCanvas`,
    `EngineElements` and `CanvasEditor`; a link run with its own highlight: `LinkBoxContext` / `linkInkOf` in
    `ui/RunSpan.tsx` (also tabbed lines).
  - Tables (`80579a3f`, `efc6fe1f`, `8c6ca7c7`, `ee546f0e`, `8e1281a6`, `2ca898d4`): the Slide Size command does not apply
    (slides stay 4:3); its counterpart is the PPTX import fit. Already present (tests): columns, rows, margins and run sizes
    scale by the fit, and master / layout text is scaled once. Ported in `readTable` (`io/pptxTable.ts`, called from
    `frameOf` in `pptxDeck.ts`): unsized cell text takes the cell's own list-style size, then the master's other-text size,
    then `defaultTextStyle`, then 18 pt, and the table returns its font size (`TableResult.fontSize`); a table of empty
    cells takes its size from the cells' `endParaRPr`. format.state's counterpart: with a table selected the ribbon's size
    box and alignment show the cell (`cellParagraph` / `paragraphCells` in `domain/tableCellFormat.ts`, `textTarget` in
    `ui/ppt/editor.ts`); alignment now goes to the cells instead of the frame.
  - Paste (`f3632f7c`, `a4f70678`, `9f03e908`, `ab466cda`, `c07b37d0`, `78fe988a`, `a4f21ce2`): one paste command for the
    ribbon button, its options and the slide's right-click menu (`runPaste` / `runPasteOption` in `ui/ppt/pasteCommand.ts`);
    while typing it pastes into the text (`RichTextApi.paste`), 텍스트만 유지 takes text only, a copy with no text pastes
    nothing (`typedPaste` in `domain/pasteRequest.ts`); a clipboard read that never answers ends (3.5 s desktop, 15 s
    browser, `readSystemClipboard` in `pasteObjects.ts`) and falls back to the desktop clipboard scan or this window's last
    copy (`lastTypedCopy`). Options read 대상 테마 사용 / 원본 서식 유지 / 그림 / 텍스트만 유지. The right-click menu opens on an
    empty slide too. The expired-request half of `9f03e908` has no counterpart (no pending paste request).
  - Dialogs (`705dc8c1`, `abf5990c`, `7b34bc33`): LightCast's pickers are `<input type=file>` and never block. Insert ›
    그림 puts the picture on the slide showing when the picker opened, 그림 바꾸기 changes only the pictures selected then
    (`dialogTarget` / `addAtTarget` in `ui/ppt/dialogTarget.ts`, `changePictures` in `tabsContext.tsx`). Not applicable:
    `0c9ef536` (Linux portal retry), Reuse Slides (an in-app modal).
  - File view: reopening the active presentation from 최근 항목 already closes it (`a965802d`, `987c7933`, test added);
    Ctrl formatting keys, Ctrl+= / Ctrl+Shift+= included, do nothing in the text editor while the File view is open
    (`cb4851ae`: `fileViewOpen` in `ui/ppt/canvasFocus.ts`, guard in `RichTextEditor`).
  - Not applicable: hyphen-compound case forms (`e6d268a6`: LightCast's `spell.rs` has no `check_before_hyphen`, and
    `wordsIn` checks each hyphen part on its own).
  - Skipped: accessibility-check additions (`e69375b2`, `194c54dd`, `e2f06ab1`, `c0645770`, `10f7b7a7`, `70817e3b`,
    `f3cb1457`, `6d0c32db`; the checker was removed on purpose); ROADMAP (`8fab585c`); formatting only (`16c9cf19`).
    No Rust changed, so the wasm was not rebuilt. Tests: `tests/deckcraftSync14{Link,Table,Paste,FileView}.test.ts`.
- `a198bef..5351641` (10 non-merge commits, 2026-12-10 to 2026-12-11), v1.4.7:
  - Insert Picture sizes a metafile from its own frame (`221ffdcd`, `2ee28497`): `metafileFrameSize` in
    `domain/metafile/image.ts` gives a size only for a physical frame (a placeable WMF's box with its units per inch, an
    EMF frame with `szlDevice` and `szlMillimeters` or the micrometre extension); a plain WMF or an uncalibrated EMF
    returns null. `metafilePictureBox` / `framedBox` in `ui/ppt/svgInsert.ts` turn it into a box at its own size, shrunk
    (never enlarged) to 90% of the slide and centred. Used by 삽입 › 그림 (`InsertTab` in `tabsMain.tsx`) and by pasting a
    `.wmf` / `.emf` file (`pasteObjects.ts`, which used to size it from the drawn PNG's pixels). A metafile without a
    physical frame keeps the default box. One difference from DeckCraft: a placeable WMF whose units-per-inch is 0 has no
    size in LightCast's reader, so it keeps the default box too.
  - Symbol-font fallback (`2a1e9a50`): `symbolFallbackChar` in `domain/symbolFont.ts` leaves Symbol code 0x60 (the
    radical-extender fragment) unmapped instead of drawing it as a grave accent.
  - Already present: the File view stays open while a file loads (`b9ff56a9`). 최근 항목 are library presentations and
    open at once; the `.lcast` open (`NativeOpenCard`) closes the File view only after the file has opened, and keeps it
    open on a password prompt or an error.
  - Not applicable: the raster PDF text layer's vertical glyph offsets (`b3f2f373`): LightCast saves PDF through
    Chromium's print (`printToPDF` / the print dialog), which writes real text, with no raster page and hidden text layer.
  - Skipped: Flatpak / CI release workflow (`16a65577`, `5edf5d90`, `3e882846`); accessibility reading-order review
    (`e64668a1`, `b2f2499c`; the checker was removed on purpose).
    No Rust changed, so the wasm was not rebuilt. Tests: `tests/deckcraftSync15.test.ts`.
- `5351641..720c81d` (12 non-merge commits, 2026-12-10 to 2026-12-12), v1.4.8:
  - RTF keeps a double-byte character across character styling (`e4e93a24`): `rtfToText` in `domain/io/songFormats.ts`
    (ProPresenter 6 RTF text) no longer ends a run of `\'hh` code-page bytes at `\b`, `\i`, `\ul`, `\ulnone`,
    `\strike`, `\striked`, `\super`, `\sub`, `\nosupersub`, `\fs`, `\cf` or `\highlight` (`RTF_STYLE_WORDS`), so a
    Hangul syllable in a cp949 RTF whose two bytes are split by a bold or colour change stays one letter. Any other control
    word (`\tab`, `\f1`, `\par`…) still ends the run. The old test that expected `\'83\b B` to break now reads ィ, as in
    DeckCraft.
  - Already present: text outline export uses CRLF (`d51fd49a`): `outlineToText` ends every line with CRLF (`crlfText`),
    and 내보내기 › 개요 always downloads it as `.txt`; the `.rtf` and `.md` outlines are separate buttons. A test was added.
  - Already present: Save stays in presentation formats (`f90e7604`): LightCast saves to its library as you edit, and every
    저장 card downloads a fixed presentation format (`.lcast`, `.pptx`, `.odp`); there is no document path that Save could
    overwrite with an outline or image, which only come from 내보내기.
  - Not applicable: macOS install-location hint, `/Volumes` disk-image detection and the Finder default-app message
    (`7180af25`, `b40c6b22`, `decd6eaa`): LightCast's Electron app has no "running from a disk image / move to
    Applications" hint and no default-app setting (`electron/main.mjs`).
  - Skipped: macOS nightly packaging, native Intel / Apple silicon updates and the cross-arch CLI guard (`59208361`,
    `bc784335`, `6a5abac8`; LightCast builds its own universal `.dmg` in `.github/workflows/release.yml`); docs / README
    links (`49d3f8f6`, `720c81d9`); font test scratch-dir isolation (`51c983a3`, DeckCraft's own test harness).
    No Rust changed, so the wasm was not rebuilt. Tests: `tests/deckcraftSync16.test.ts`, `tests/deckcraftSync10Io.test.ts`.
- `720c81d..e330d6e` (72 non-merge commits, 2026-11-25 to 2026-12-15), v1.4.9:
  - Connectors: default sites that would run through either shape are avoided, judged on each filled outline path under
    its own fill rule, grazing an edge not counting, boundary distance measured on the curve (`b774a93d`, `80065e2f`,
    `80ec074a`, `0a96d35d`): new engine call `shape.siteCrossings` (`site_crossings` / `crosses_paths` in
    `freecast-engine/src/merge.rs`), `shapeSiteCrossings` in `src/engine/index.ts`, and `connectorSites(…, crosses)` in
    `domain/editOps.ts` picks the best-aligned pair that crosses nothing (the facing pair when every pair crosses);
    `routeConnectors` asks only when it must choose sites again. A glued `bentConnector3` between rectangle sites that
    face up and down is turned 90° (`c9b5c52a`, `rectSiteVertical` / `verticalElbow`), a rotation-only change reroutes
    (`4b837467`), an out-of-range middle-leg adjustment keeps it vertical (`e10ce83f`, `daebfb9f`). Already present: an
    elbow whose target is deleted stays where it was, only that end's glue is dropped (`31247cc6`). Edits made through the
    ribbon / panes (`ed.setElements` in `PptLayout.tsx`) and on a slide that is not shown (`editAtTarget` in
    `dialogTarget.ts`) now reroute glued connectors too (`e330d6e5`). Copying (`cloneElements`: duplicate, Ctrl-drag,
    paste) re-glues a copied connector to the copies of its shapes, or unglues it, instead of leaving it on the originals.
  - Morph (`9166e618`, `59a93195`, `f820ab88`): `morphPairs` pairs lines and connectors after the other objects, by their
    ends' counterpart objects and glue sites (exact first, then DeckCraft's fallback queues); objects left over with the
    same kind and name count as counterparts for connectors. The fading texts keep their own bullets (`76b7fe2b`, `textOf`).
  - Merge Shapes (`ea6ddf70`, `f03c1bc0`, `aa43f55b`, `268c989c`): `area_of` in `merge.rs` reads even-odd paths (donut,
    frame) as outer edge plus hole, so every operation keeps the hole empty; Fragment separates the connected parts of an
    uncut operand, skips operands with no area as cutters, and gives each connected part its own shape
    (`overlay_components`). Custom paths stay nonzero, as `EngineElements` draws them. LightCast closes an open freeform in
    a merge, so it still cuts. Not applicable: `7bde0323` (DeckCraft's freeform crossing test, covered above), `2c424d81`
    (DeckCraft's point cap test; LightCast's freeform tool has no cap).
  - Picture bullets: drawn in WordArt (`e22a615b`: `WarpText` in `SlideCanvas.tsx` now draws list markers, a picture as
    an SVG `<image>` slot, `warpLines` / `warpChars` / `alongPath` in `textWarp.ts`; `linePictureOf` in `pictureBullet.ts`
    draws the picture only on picture-styled paragraphs). Already present (tests): embedded `buBlip` pictures
    (`1bc794c0`), builds carrying them (`a36e9b2f`; LightCast's editor shows no markers, so there is no empty-marker
    preview). Not applicable: table-cell overflow (`f733b987`, table cells have no lists) and draw bounds (`119f6b3c`,
    DOM text).
  - Desaturate grays WordArt text, its shadow and picture bullets (`985e76a6`: `data-warp-text`, `TEXT_LINES` in
    `ShowEffects.tsx`); boxes were already grayed by CSS `grayscale()`. Not applicable: Thai distributed clusters
    (`3b2dd78d`): 균등 분할 is CSS justify with `text-align-last`, which never splits a grapheme cluster, and Hangul
    syllables are single code points; Paragraph dialog units (`b3390a52`): 단락 shows pt only, there is no cm / inch setting.
  - Slide show: after a 다음 시간 후 timing, leaving the slide waits for the slide's own finite, non-looping audio
    (`7ee4e93a`: `autoAdvanceHeld` in new `domain/showAdvance.ts`, `showAudioVoice` / `slideAudioPlaying` in
    `mediaPlayback.ts`, fed by `AudioPlayer`); the wait wakes only on a real audio change (`ae78b4b4`; its hidden media
    cues were already present: audio plays in the console's always-mounted player). A first entrance deferred to the
    transition starts when this window's drawn transition ends (`0a292613`, `drawnBuild`, `TransitionWatch`); a played
    0 s transition holds at least 1 ms (`68be8aa2`, `transitionHold`); `TransitionClock.expired` counts from the bound drawn
    clock in a hidden window too (`440c084d`); Next finishes a transition the window still draws (`bc1b2ce9`:
    `TransitionClock.playing` / `bind`, `drawnTransition`, `live/next` `drawn`). Already present: the deferred entrance
    starts at a cut (`9a978032`, test).
  - Find: the current match is marked on the slide canvas (`1ccf0828`: CSS Custom Highlight `lc-find`,
    `ui/ppt/findHighlight.ts`, text boxes, shapes and the slide's title / text / subtext, not table cells or notes), and
    every match scrolls the slide pane to its slide (`00e1ed5e`). Not applicable: folded sections (`c8b48d1d`,
    `fe361dce`; LightCast's pane sections do not fold).
  - Tables: 왼쪽에 삽입 / 오른쪽에 삽입 keep the table width (`927ec4fc`, `tableLayoutAction` in `tableBorders.ts`).
    Selection: Shift-pressing a selected object moves the whole selection and deselects it only on a click (`24074e41`,
    `modifierPress` in `canvasGestures.ts`).
  - Chart data: already present (`cbd9651a`: the sheet writes every keystroke, no OK); not applicable (`86fb94a1`,
    `ef5d0c5d`: no OK / Reset dialog, no automated replacements).
  - PPTX media: embedded FLAC is exported as PCM WAV (`fb0f0ab0`, `5d83e66e`, `fd2f5e6b`: pure-TS decoder
    `domain/flac.ts`, `exportAudioBytes` in `pptxExport.ts`, one 64 MiB budget per export, empty or malformed FLAC refused).
    Audio-only WebM next to video was already right (`b3a448ac`), and the test found PptxGenJS's made-up content types
    (`audio/weba`, `audio/m4a`, `audio/mka`), now replaced (`mediaContentTypes` in `pptxMedia.ts`). Already present: VML
    decoded before its preview markers are stripped (`d3372e1d`, six encodings tested); one-slide picture export names
    (`7376fc3a`, `feb71195`). Not applicable: transition sounds (`333b8420`, the PPTX export writes no transitions).
  - Deleted-slide cleanup shared between delete and accept (`172ae8fd`): `deletedSlidesPatch` in `slideEditing.ts`, used by
    `deleteSlides`, Compare's accept / accept all (which pruned only custom shows), section delete and Inspect Document.
  - Not applicable: `7c0c0c7a` (every open imports a new library copy), `abe92d35` / `b4662d5b` (no save dialog or source
    folder), ID-targeted automation and `insert.smartArt` ids (`337238a5`, `0a6d0d23`, `9e0297eb`, `89e4dbca`, `8d3a84e7`;
    no automation command API).
  - Skipped: About community flag (`28a0f844`, `9ac78d27`, `e0588f2d`), FreeBSD / Debian packaging (`d702395b`,
    `52152eb7`), Ribbon harness query (`db1dc3dd`), test / lint / docs only (`81b887ac`, `82b80793`, `0eaee435`,
    `0fc516e8`, `022c23bb`).
  - Left: a connector glued at only one end still does not follow its shape (an existing test expects that); the Find
    mark does not cover table cells or notes. Rust changed, so the wasm was rebuilt. Tests:
    `tests/deckcraftSync17{Connectors,Text,Show,Editor,Files}.test.ts`, engine tests in `freecast-engine/src/tests.rs`
    and `merge.rs`.
- `e330d6e..9e31bf1` (3 non-merge commits, 2026-12-11), v1.5.0:
  - Ported: 삽입 › SmartArt (SmartArt 그래픽 선택) shows a picture of every layout instead of a list of names
    (`2ee1f076`): new `domain/smartArtChooser.ts` (`smartArtThumbnail` lays sample items out with the engine in a 96:60
    box and draws the shapes without text, cached per layout and colour scheme; `chooserOrder` / `chooserStep`), tiles
    three to a row under their category in `SmartArtDialog` (`ui/ppt/dialogsMore.tsx`), a `listbox` whose arrow keys,
    Home and End move the selection (left / right through the whole list, up / down a row and on into the next
    category). A fresh chooser now starts on 기본 프로세스 as DeckCraft's does (it started on the first list layout);
    Convert to SmartArt and SmartArt 편집 keep their own layout. Choosing a tile changes only the dialog; 삽입 inserts and
    취소 leaves the slide untouched (already so).
  - Already present: the item editor (텍스트 창) is a multiline field (`d345ce17`, a `textarea`, Tab / Shift+Tab change
    the level, blank lines are dropped); test added.
  - Not applicable: `13ba105e` (Rust `use` list only). Not ported: the 레이아웃 menu of SmartArt 디자인 is still a list
    of names (DeckCraft's ribbon gallery already had pictures before this range). No Rust changed; the wasm was not
    rebuilt. Tests: `tests/deckcraftSync18.test.ts`.
- `9e31bf1..b7bec54` (38 non-merge commits, 2026-12-11 to 2026-12-18), v1.6.2:
  - Placeholders stop inheriting the presentation's `defaultTextStyle` (`d05457e9`, #3094): `inheritOf` in
    `domain/io/pptxDeck.ts` layers a placeholder's text style from the master's title / body / other style and the master
    and layout placeholders' list styles only. A bold `defaultTextStyle` used to make every imported title and body bold;
    text boxes, shapes (`drawingml.ts`, `inh ? null : defaults`) and table cells (`readTable(…, [otherStyle, defaults])`)
    still take the default, as in DeckCraft.
  - A `rect` path gradient's focus rectangle is laid out in its tile (`14c5493d`, ECMA-376 `a:fillToRect` relative to
    `a:tileRect`): new `focusIn` in `domain/gradientTile.ts`; `rectPosition` and `rectWedges` take the focus and the tile
    (no box size any more), so a centred focus sits in the middle of an off-centre tile and ramps to both tile edges. The
    corner presets are unchanged (the focus edge is shared by box and tile). A `circle` path keeps its focus in the shape
    box, as DeckCraft's `circle_gradient` still does. The sync-8 tests that pinned the old placement were updated.
  - SmartArt chooser: the chosen layout's name is shown above its larger preview (`40f38dc2`, `smartart-preview-title` in
    `SmartArtDialog`, `ui/ppt/dialogsMore.tsx`); DeckCraft's change is the hover picture of its ribbon gallery, and
    LightCast's 레이아웃 menu of SmartArt 디자인 is still a list of names.
  - Already present: Escape cancels a live move / resize / rotation / adjustment / line-end drag without committing or
    deselecting, later pointer events commit nothing, and the connection-site preview goes with it (`5c10932d`, `97208fc6`,
    `3e7e0252`): `CanvasEditor.onKeyDown` → `cancelDrag` (`cancelledPress` in `domain/canvasGestures.ts`, `setSites(null)`);
    test added. Designer previews already have a frame (`a90319e7`, `.designer-idea .canvas-frame` border).
  - Not applicable: framed effect preset cards at card size (`a418ef22`, `e3b0ef73`, `b7bec54a`): LightCast's 도형 효과
    menu lists shadow / glow / soft-edge presets by name and size, with no preview pictures to frame. Presenter snapshot
    merge by move (`55f3c24e`): DeckCraft's popup presenter receives snapshot deltas; LightCast's 발표자 보기 has no such
    path.
  - Skipped: French / Spanish interface languages, translated placeholder prompts and localization docs (`2d9d02a0`,
    `65a240e2`, `118ae2fa`, `c49c4eac`, `2e6b0806`, `94da5f2e`, `41f3062a`, `92036d76`, `77f3bc8b`, `a3adf4fb`,
    `6a4cdec9`, `eac279f9`, `9d280025`, `3f7700c7`, `f66c7d10`, `987fc362`; LightCast's UI and prompts are Korean),
    Flatpak font store (`7d05ec79`), hosted PNG capture (`b4a15330`, `d7697f8b`), browser command adapter smoke test
    (`9b3f33c8`), module-split docs (`3ba187c3`, `34757a93`, `45dc1957`), Linux packaging (`8942aa57`), table keepWidth
    doc wording (`cacb5087`), test-only (`e8cb71e6`).
    No Rust changed; the wasm was not rebuilt. Tests: `tests/deckcraftSync19.test.ts`, `tests/deckcraftSync8Render.test.ts`.
- `b7bec54..3944129` (51 non-merge commits, 2026-11-22 to 2026-12-18; several are older branches merged only now), v1.6.3:
  - Editor media (`9010ac38`, `b826466e`, `c4833ed5`, `a6fe958d`, `f18dab52`): a clip played in the editor stops when the
    slide changes (also onto a slide whose clip has the same id) or when a selection change leaves it out; it is judged
    against the slide and selection recorded when 재생 started it, its saved selection follows later changes, and
    selections compare as sets. New `domain/editorMediaStop.ts` (`judgeEditorClip(s)`), `playEditorMedia` /
    `useEditorMediaStop` in `ui/ppt/mediaControl.ts`, a `'stop'` action in `VideoObject` (`SlideCanvas.tsx`, editor only:
    back to the poster frame), the 재생 tab's button shows the real play state. Not applicable: the hover bar selecting an
    unselected clip (LightCast's editor clips have no bar) and command-started clips (`3f9dca6c`; no `media.play`
    command API, 재생 records slide and selection at the click). Slide-show playback is unchanged.
  - 글꼴 색 (`7c1ea5ea`, `84da6a25`): the button applies the colour last picked from its menu (dark red `#C00000` until a
    pick) and draws its bar in it, remembered app-wide (`domain/fontColor.ts`, `TextFormatPanel.tsx`); a 테마 색 pick is kept
    as a theme reference and resolved through the presentation's colour scheme (LightCast has one master per
    presentation, so that is the slide's own). Runs still store the hex. The side panels still use the default scheme
    for the menu chips.
  - 더 작은 PDF(150DPI) (`06ee9a0d`, `efc23388`): a checkbox under 인쇄 › PDF로 저장 (slides, handouts, notes pages; not
    outline) and in 내보내기, off by default, shared for the session. LightCast's PDF is vector (Chromium print), so instead
    of rasterising slides at 150 DPI it resamples each picture to 150 DPI at its printed size, never enlarging and only when
    smaller (`domain/pdfResolution.ts`, `ui/pdfPictures.ts`, `PrintRun` `dpi`). CSS-background pictures are not resampled.
  - Design › 이 프레젠테이션 (`56d14985`, `96f86e6d`, `cd722c8f`, `93b4064d`, `413ecabe`, `da44adbe`): the look a
    presentation was first shown with (text theme, colour scheme, fonts, effects, presentation and master background) is
    captured; the 테마 gallery (only when a library theme alone cannot bring it back), 색 and 글꼴 menus offer it, colours and
    fonts restore independently, and background media is reused when identical bytes exist, re-added otherwise, never
    overwriting a different file under the old id (`domain/openedTheme.ts`, `designTab.tsx`, `tabsShow.tsx`). Per-slide
    backgrounds are not reverted; a deleted library theme is not re-created.
  - Save failure (`dc461cc6`, `d4bdc901`, `56420f7c`, `be4ca312`, `4867a110`, `e6541fcc`, `4658cf94`, `24b73690`,
    `a5085bd2`, `6184b917`): when the library cannot be written on this computer, a 파일을 저장하지 못했습니다. prompt
    (다시 시도 / 다른 이름으로 저장… / 취소) stays until a save succeeds; retry saves the same library to the same place,
    다른 이름으로 저장… downloads the backup file, Escape dismisses, and no second alert is shown while the recovery notice
    already reports the failure (`domain/saveFailure.ts`, `ui/SaveFailurePrompt.tsx`, `OperatorView.tsx`). Before, a
    failed autosave was silent until the next start. Downloads (`.pptx`, `.lcast`…) cannot report a write failure.
  - Already present: an OLE object's VML preview is looked up only for real `oleObj` elements (`fb01148a`,
    `pptxDeck.ts`).
  - Not applicable: deferred activation and background-open retries (`02c92eb4`, `38d5d372`, `aa3b3d02`, `2682662b`,
    `98fa6668`, `0f853845`; LightCast imports a file into its one library, no open-document set), deep group nesting test
    stack (`0f0c37ad`; groups are one level), title-bar appearance icon (`f18a5a33`, `25bb2900`; 어두운 모드 is a ribbon
    toggle).
  - Skipped: scoped / confined background opens and control-scope authorization (`77f0139e`, `80effe94`, `54eb6c2a`,
    `bc9b3ed5`, `5555fc06`, `8713e5f4`, `67a1f9de`), web embed presenter opt-out (`2955f155`, `a674a056`, `451846d1`,
    `7236fc80`), separate Intel / Apple-silicon Mac artifacts (`1df091db`, `c7321ecc`, `13a36bf1`; LightCast ships one
    universal `.dmg`), formatting only (`08fb3704`).
    No Rust changed; the wasm was not rebuilt. Tests: `tests/deckcraftSync20{Media,FontColor,Pdf,Design,Files}.test.ts`.
- `3944129..68caaba` (1 commit, 2026-12-19), v1.6.6:
  - Ported, PPTX chart data labels (`68caaba7`, #3137): DeckCraft keeps an unchanged chart whose series delete their
    data labels (`<c:dLbls><c:delete val="1"/>`) byte-for-byte, with its workbook, style and colour parts. LightCast
    never passes a chart part through: `readChart` (`io/pptxChart.ts`) makes an editable chart and `buildPptx` writes a
    new chart with a workbook from the current data on every save, so no stale workbook can be kept and nothing needs
    an unchanged-chart check. What did apply is the reading: labels were on when any `c:dLbls` in the plot showed a
    value, so a series that deleted its group's labels got them back on screen and on every save. Now a series' own
    `c:delete` (val defaults to true) or own show flags win over its chart group's `c:dLbls` (`effectiveLabels`);
    labels are on when any series still shows them, and a mix (LightCast labels the whole chart) is reported as
    계열별 데이터 레이블. Edits to values or labels are still written.
    No Rust changed; the wasm was not rebuilt. Tests: `tests/deckcraftSync21Charts.test.ts`.
- `68caaba..3551bfe` (4 non-merge commits, 2026-12-20), v1.6.7, all in DeckCraft's `cmd/slide.rs` and `cmd/arrange.rs`:
  - Ported, text never goes into a picture placeholder (`1220c529`): in Home › 레이아웃 (`applyLayout`,
    `domain/master.ts`) a text placeholder (title, body, text, content: `holdsText`) only falls back onto another text
    placeholder, so body or subtitle text no longer moves into a chart, table or media placeholder (picture was already
    excluded); those take only their own kind. New-slide placement: `slideFromLayout(…, text)` takes an optional title
    and body, the body going to `bodySlot` (a body or content placeholder before a text / subtitle one, never an
    object-only placeholder: 그림 및 캡션 puts it in the caption).
  - Ported in part (`10b64de6`): the placement rules (object-only placeholders excluded, empty strings valid). The
    "layout cannot display this text" error is not: LightCast has no command that adds a slide with text (새 슬라이드
    makes empty placeholders), so `slideFromLayout` leaves such text out.
  - Already present (tests added): a leftover placeholder with content keeps where it was drawn on a layout change
    (`f2a99ed8`; LightCast's placeholders always carry their own box, so it never moves onto the new layout's slot);
    grouping keeps a placeholder's look (`6ccd0144`; `groupSelection` only sets `groupId`, every format is on the
    element itself, and the placeholder link stays).
  - Skipped: `docs/mcp.md` (automation docs). No Rust changed; the wasm was not rebuilt. Tests:
    `tests/deckcraftSync22Layout.test.ts`.
- `3551bfe..553cbd8` (52 non-merge commits, 2026-10 to 2026-12-24; several are older branches merged only now), v1.6.8:
  Ported:
  - Tables and charts are never rotated or flipped (`31f794a3`, `d188f9f8`; LightCast rotated and flipped them freely):
    `holdsTableOrChart` / `normTurn` (`domain/shapeOps.ts`); `sizeUnit` (크기 및 위치, the ribbon 회전 box) refuses a new
    angle on a table or chart, the current angle (compared normalized, so a stored -10 or 0.1 sent back is fine) or 0 is
    taken; `resizeFlip(…, noFlip)` moves a table or chart across the opposite edge without a flip; `canTurn`
    (`domain/editOps.ts`) makes `rotateSelection` / `flipSelection` refuse a selection holding one (a group counts as a
    whole through its members). UI: no rotation handle on them (`CanvasEditor.tsx`), the 회전 items (오른쪽으로 90도 회전,
    왼쪽으로 90도 회전, 상하 대칭, 좌우 대칭) disabled in 정렬 (`tabsMain.tsx`) and Shape Format › 회전 (`tabsContext.tsx`),
    the 회전 boxes disabled in the 크기 group and the 크기 및 위치 dialog (`dialogsMore.tsx`). DeckCraft's left-open
    "Rotation" interaction fix does not apply (no engine interaction for rotation).
  - A table's cell selection belongs to the table it was picked in (`9017ba41`, `b8b2df34`, `05f60c6e`): `ed.cell` kept
    one range per slide with no table id, so a range picked in one table was applied by 음영, 테두리, 병합, 삽입/삭제 and
    cell format to another. New `TableRange` / `rangeFor(range, tableId)` (`domain/tableBorders.ts`: another table gets
    its first cell, DeckCraft's index-zero fallback); `TableGrid`, `TableDesignTab`, `TableLayoutTab` and the Format pane
    record and use the table id.
  - Animation / transition refusals:
    - Ported, no loop without a transition sound (`37998c86`): Transitions › 다음 소리까지 반복 was already disabled with no
      sound, and [소리 없음] / [이전 소리 중지] already cleared it; now every 전환 tab edit goes through `patchTransition`
      (`domain/transitionSounds.ts`, used by `TransitionsTab` in `tabsShow.tsx`), which keeps no `soundLoop` on a
      transition without a `sound`.
    - Already present, a slide index that does not exist (`4265f701`): LightCast has no index-based transition or
      animation-clear command; the 전환 and 애니메이션 tabs edit only the slide being edited (`slide/update` by id), and
      an unknown slide changes nothing.
    - Already present, unknown text-build values (`cd203370`): 효과 옵션 › 순서 offers only 하나의 개체로 and 단락별로;
      `byParagraph` / `animSpec` and the engine (`animation.rs`) treat any other value as one object. An unknown value
      already in a file is kept but has no effect.
    - Not applicable, ungrouping drops the group's own animations (`5f6a14f6`): groups are flat (`groupId`), there is no
      group object an animation could target (PPTX import fans a group target out to its members), and
      `ungroupSelection` keeps every member.
  - 글꼴 바꾸기 belongs to the presentation it was opened for (`075d4c3e`, `5d81b9c8`, `1e9ca2a1`, `d559c310`, `e26adcac`,
    `e30f58a0`): the dialog records the presentation it opened on, closes as soon as another presentation is shown or that
    one is deleted (LightCast ids are never reused, so no activation generation is needed), and a 바꾸기 that still arrives
    is refused with 글꼴 바꾸기를 연 뒤 프레젠테이션이 바뀌었습니다. 대화 상자를 닫고 다시 여세요. and changes nothing. New
    `domain/replaceFonts.ts` (`usedFonts`, `replaceFontIn`, `replaceFontsTarget`, `replaceFontsStale`), used by
    `ReplaceFontsDialog` (`ui/ppt/dialogs.tsx`).
  - A failed save keeps its message (`7ad4a424`, the bug part; the i18n of `d063837c` is skipped): the failure notices
    used `(e as Error).message`, which showed "undefined" or nothing for a non-Error; new `saveErrorText` /
    `saveFailedNotice` (`domain/saveFailure.ts`) always keep the reason (else 알 수 없는 오류가 발생했습니다.), used by the
    OpenDocument, PowerPoint 암호 and LightCast 파일 save failures (`ui/ppt/fileFormats.tsx`) and the 다른 이름으로 저장…
    backup failure (`answerSaveFailure`, `OperatorView.tsx`). LightCast has no multi-file save batch.
  - Already present (tests added): Save is reserved for editable formats (`e6d08ad0`, `9dfb87ac`, `4b1ff16f`): the library
    saves itself, there is no per-presentation save destination, and 파일 › 저장 offers only editable files (.pptx, .ppt,
    .odp, .lcast, backup); PDF and pictures are copies under 인쇄 / 내보내기. Save before an IME composition is settled
    (`782380f5`): LightCast has no Ctrl+S; the toolbar's Alt+1–9 does nothing in a text field and ignores `isComposing`
    keydowns, so a Hangul composition is never committed by it.
  - Find / Replace, all or nothing (`5367d7fa`, `2530866f`, `e27bb2fd`, `ea3de67d`): new `matchesValid`
    (`domain/findReplace.ts`) checks every match first (a complete key naming a text still on its slide, whole-number
    offsets with 0 ≤ start ≤ end ≤ length, no overlaps in one text, and, when the query is given, the text there still
    equals it, folded per character as the engine's `find.rs` does); `replaceMatches(slides, matches, to, query?,
    matchCase?)` returns `slides` unchanged when any match fails. In the 찾기 dialog (`views.tsx`) 바꾸기 replaces the match
    last found, only in the presentation it was found in, and after any change finds it again first; a refused replace says
    찾은 위치가 바뀌어 바꾸지 않았습니다. 다시 찾아 주세요. 모두 바꾸기 passes the query and 대/소문자 구분. The engine's
    `replaceText` is unchanged (nothing calls it). Caret affinity at a soft wrap (`a9214fcc`, test-only): not applicable,
    in-place text editing is the browser's own.
  - Opening several files keeps the first failure (`16f02db9`, `2241997d`; `c7d641fb`, `85b03b2d`, `435bf181` test-only):
    `importFilesWithSummary` (`ui/importSummary.ts`, 주일예배 마법사 and 기도회 찬양) shows the first failed file's line as
    soon as it fails, and every later progress message carries it (`… (name: 가져오지 못함 — reason)`), so a later file's
    progress or success never hides it. Already so: 파일 › 열기, the 설교 drop and `filesToSlides` stop at the first failed
    file and report it.
  - Not applicable: fragmented MP4 bounds (`a315f4c4`, `3c2ed8e8`, `7444a680`; LightCast does not parse MP4, `videoMux.ts`
    only writes it), font manifest paths (`0ac645af`, `62fed563`; no bundled font manifest with paths, `fontSync.ts`'s
    manifest is hashes and ids).
  - Skipped: interface-language commits (status messages, labels, Font dialog rows, bullets colour list, craft-i18n pin:
    `90876e6b`, `22b6d420`, `24617a3f`, `ceced2d6`, `e3ff65f0`, `d063837c`, `1e069193`, `154737f0`, `def9e1b7`,
    `7de4f9cb`, `8533f8c2`, `f4c3705c`; LightCast's UI is Korean), SECURITY.md (`54bbcbda`), SonarCloud / packaging
    (`1263edbb`, `be959b1c`), test / docs only (`f5501a04`, `0095f5b3`).
    No Rust changed; the wasm was not rebuilt. Tests: `tests/deckcraftSync23{Tables,Anim,Save,Find}.test.ts`.
- `553cbd8..abfafff` (46 non-merge commits, several from October–November branches merged on 2026-12-27), v1.6.9:
  - Ported, Outline view (`2bbfa3e2`, `7fdbcd48`, `8a000370`; in simplified form `015a4201`, `7ec78df6`, `41880036`,
    `98d1dfb7`, `0f9c1747`, `0b7bf195`, `3189fd66`, `c24490d0`): editing a text box or the slide text in 개요 보기 no
    longer drops `runs` / `paragraphs`. New `domain/outlineEdit.ts` (`matchOutline`, `editLineRuns`, `outlineText`,
    `outlineElementPatch`, `outlineSlideTextPatch`, `outlineIndent`): old lines are matched onto new ones (same text and
    level under the same heading, then anywhere, then at another level, then aligned in their gap by shared prefix and
    suffix); unchanged lines keep their paragraph, edited lines keep paragraph and run formatting (typed text takes the
    format before the edit point), inserted lines copy the paragraph above, emptied lines keep their format on an empty
    run, and in a box with paragraphs leading tabs (Tab / Shift+Tab) set the level with an explicit `marginLeft` shifted
    per level. DeckCraft's exchange rules between sections are not copied one for one; LightCast's outline does not move
    slides. Not applicable: `c713fe4e` (CLI help text).
  - Ported, animation timing (`ba19a1bb`, `4f0553f8`, `26367451`, `d74fdc6c`): the vendored
    `engine/deckcraft/anim/src/timeline.rs` (identical to DeckCraft at `553cbd8`) now matches `d74fdc6c`, with its tests;
    the wasm was rebuilt. LightCast's own clock had the same faults: `buildPosition` (모두 재생 and chained show steps)
    counts step boundaries in whole milliseconds without the 1e-4 s nudge, new `stepSeconds` keeps either side of a
    boundary (`domain/animations.ts`), and `timelineBars` sums in milliseconds; in a triggered sequence a shorter 이전 효과와
    함께 effect no longer pulls the next 이전 효과 다음에 bar in (`domain/animTimeline.ts`).
  - Slide show: `e259f941` already present (`useTransitionProgress` finishes at progress 1 and `TransitionLayer` clears the
    previous slide). `efb17108`: pinch-zoom was already allowed (no `user-scalable=no`); a remote slide tile that fails to
    draw now shows a placeholder instead of taking down the list (`ui/ThumbBoundary.tsx`, `views/RemoteView.tsx`); the
    48-slide cap is not applicable (the remote has no cap, its slide list comes in chunks).
  - Ported, slides and comments: 슬라이드 다시 사용 puts the reused slides in the section of the slide they follow, or the
    first section at the start (`ac4198eb`: `joinSectionAt` in `domain/sections.ts`, `insertSlides(…, joinSection)` in
    `ui/ppt/dialogsMore.tsx`); `3c58814a` not applicable (every LightCast slide is in a section). Reused slides keep their
    comments, each following the copy of its shape, an anchor to no copied shape cleared (`a0145d81`: `cloneSlideObjects`
    in `domain/editOps.ts`; before, reuse dropped comments). Already present: 복제 keeps shape ids, so anchors hold
    (`a0145d81`, test added); `d8aad4a5` not applicable (no in-app slide clipboard; pasted decks come through importers);
    Esc cancels a shape-creation drag (`35635928`, `cancelledPress('draw')`, test added).
  - Pictures / PPTX / themes: `6a44ba15`, `85a7b2a2`, `16228701` already present (the svgBlip is the picture's media and is
    written back as PNG + svgBlip; a rewritten bitmap replaces `mediaId`, so no stale SVG is written; `picture.original`
    keeps the SVG); tests added. `.thmx` / `.pptx` themes are found by following relationships (`2247c1ec`: `_rels/.rels`
    → theme part, a themeManager's `theme` relationship, or the first slide master's theme; file-name search is the
    fallback; `readThemeFile`, `parseRels`, `resolveRelTarget`, `relEntry` in `io/themeFile.ts`); `59145e22`, `c66f1e2e`,
    `b9e03cf5` ported as the matching reader rule (target as written first, then percent-decoded). 새 테마 색 만들기 fills a
    missing or unreadable slot from the active scheme (`34dc0b01`: `themeColorsDraft` in `domain/themeStyles.ts`).
  - Ported, render (`4cacee79`, `8242e410`): an audio clip's own picture is kept on import (`SlideElement.audioPicture`,
    `io/drawingml.ts`), drawn without the speaker, saved in `.lcast` (`mediaIdsOf`) and written back as the cover; the
    speaker shows when there is no picture or it cannot be drawn (`AudioObject` / `audioShowsSpeaker` in
    `ui/SlideCanvas.tsx`).
  - UI: Notes Page in Dark Mode keeps a white page and notes box (`880dd6b7`: `scripts/darkCss.mjs` skips `.notes-page`,
    `dark.css` regenerated); 디자인 › 테마 tiles 112px so captions fit, 화면 전환 tiles already fit (`e33678e0`); the 수식
    dialog says equations go in as plain text, the 맞춤법 검사 pane already showed no paths or jargon (`79c682d8`);
    `ae6b0343` not applicable (no 녹화 tab or 카메오). Start-up failures (`a1045b40`, `1ff6b144`, `1713d01a`, `c6542c2c`,
    `86089bd4`) ported to the Electron main process: the built-in server failing, the main page failing to load or its
    process stopping before the window shows now close the start screen and show a plain Korean message, with graphics
    driver advice only after the GPU process stopped (`electron/startFailure.mjs`, `electron/main.mjs`).
  - Not applicable: Flatpak and DMG packaging (`29c207b6`, `1507c011`, `70a1c454`; LightCast uses electron-builder),
    accesskit_macos (`fa8ec686`). Tests: `tests/deckcraftSync24{Outline,Anim,Slides,Pptx,Ui}.test.ts` and the anim crate's
    new Rust tests.
- `abfafff..d65eca6` (14 non-merge commits, 2026-12-27 to 2026-12-28), v1.7.1 (#191: transitions and the SmartArt pane) and v1.7.2 (the full port below, which
  replaces #191's `autoPreviewsTransition` and `domain/smartArtKeys.ts`):
  - Sections (`dab6de98`, `aaca86fb`, `d22cbf47`, `284ff982`, `7847c638`, `d124d03e`): re-checked against LightCast's model
    (a section is a run of one `group`, so every slide is in a section). Ported: 슬라이드 복제 (Ctrl+D, the slide-pane menu,
    새 슬라이드 › 선택한 슬라이드 복제) now copies every picked slide, not only the current one; the copies, in deck order, go
    as one run after the last picked slide and all join its section, so no section is split (`duplicateSlides` in
    `domain/sections.ts`, `dupSlides` in `ui/ppt/PptLayout.tsx`, `Ed.duplicateSlides`); a copy moved into another section
    drops its part label; ids not in the deck change nothing. Not applicable: the "slide in no section" cases (copies
    staying in none, the Slide Sorter listing slides in no section last).
  - Pasted slides (`14d92926`, `d179900c`): already joined the current slide's section; now `pastedSlidesAt` also uses the
    slide before (or the first section) when there is no current slide, instead of starting a "붙여넣은 슬라이드" section.
  - Summary Zoom (`2b76abf8`): already so; the summary slide opens its own 요약 section before the first part, as in
    PowerPoint, and splits none (test added).
  - Transitions (`f9e2910c`): picking a transition in the 전환 gallery or its ▾ menu, or a 효과 옵션, plays 미리 보기 by
    itself (not for 없음), on a 설정 › 일반 › 편집 switch "전환 선택 시 자동으로 미리 보기" (default on;
    `domain/transitionPreview.ts`, `TransitionsTab` in `ui/ppt/tabsShow.tsx`, `ui/SettingsModal.tsx`); a new pick while a
    preview plays starts it over (`PlayPreview` keyed). Already so: the preview never changes the slide or advances.
  - SmartArt 텍스트 창 (`d65eca65`): Tab / Shift+Tab no longer change the level; they move focus. Alt+Shift+← / → promote /
    demote a line with its sub-points (not on macOS, where the pane's new 수준 올리기 / 수준 내리기 buttons do it), and focus
    moves to the other button when one disables itself (`textPaneOutlineKey`, `outlineLine`, `focusAfterOutline` in
    `ui/ppt/tabSmartArt.tsx`). The SmartArt insert dialog's textarea still takes Tab as a tab character.
  - 언어 dialog (`689277e4`): the drop-down is now a list with `role="listbox"` and `role="option"` / `aria-selected` rows,
    the selected row highlighted, Up / Down / Home / End, and the current language scrolled into view
    (`LanguageDialog`, `languageStep` in `ui/ppt/reviewPanes.tsx`).
  - Command palette (`613893b5`, `46d8dcf6`): LightCast's 검색 box (Tell Me) lists only ribbon buttons and named menu items,
    so it has no internal commands to hide (guard test added); it now closes when a dialog opens while it is open
    (`ui/ppt/TellMe.tsx`). DeckCraft's icon sheet has no LightCast form.
  - Skipped: ROADMAP and parity docs. No Rust changed; the wasm was not rebuilt. Tests:
    `tests/deckcraftSync25{Sections,Transitions,SmartArt,Ui}.test.ts`.
- `d65eca6..28d8cb9` (8 non-merge commits, 2026-12-28 to 2026-12-29), v1.7.3:
  - 슬라이드 다시 사용 (`875e0899`): the copies' links to another slide of the source deck follow the copy when that slide is
    reused in the same insert; a link to a slide not reused (클릭 / 마우스를 가져갈 때 actions, a Slide Zoom's slide) is
    removed and a zoom's 확대/축소로 돌아가기 after such a slide is cleared; next / previous / web links stay. The status
    message says how many links were removed (`domain/reuseLinks.ts`, `ReuseDialog` in `ui/ppt/dialogsMore.tsx`). A zoom
    whose slide was not reused stays as its picture. DeckCraft's master / layout / list-style link handling has no
    LightCast form: text-run links are web addresses only, and reused slides carry their master objects on the slide.
  - Charts (`1518d24a`): the outer chart border (`c:chartSpace/c:spPr/a:ln`) is read on PPTX import into the chart
    object's outline (`chartBorder` in `io/pptxChart.ts`; 선 없음 or no colour is none, no width is 0.75 pt), drawn inside
    the chart's frame (`chartBorderCss` in `ui/EngineElements.tsx`) and saved as the chart area's line (`io/pptxExport.ts`).
  - Text boxes (`4daa5f9d`): already so. A `txBox` whose `a:bodyPr` has no autofit element imports as 자동 맞춤 안 함
    (`autoFit: false`) and keeps its size; text boxes drawn in LightCast store `'resize'` themselves (test added).
  - 파일 › 인쇄 and the Quick Access Toolbar (`791f87ca`): the preview box takes the window's height (160–560 px) and its
    first page is scaled to fit whole, both ways (`domain/printPreviewFit.ts`, `FittedPreview` in `ui/ppt/printPanel.tsx`;
    a portrait page used to be cut off at the bottom). Backstage already covers the toolbar; its Alt+1…9 keys now run only
    홈 and 열기 while Backstage is open (`qatRunsInBackstage` in `domain/qat.ts`), and those switch Backstage's page.
  - Skipped: Linux package repository setup (`28d8cb94`), CI Harden-Runner egress (`d5c95346`), ACCESSIBILITY.md
    (`b1698c3d`), roadmap and parity docs (`e7d16e6a`). No Rust changed; the wasm was not rebuilt. Tests:
    `tests/deckcraftSync26.test.ts`.
- `28d8cb9..4771b48` (23 non-merge commits, 2026-12-29 to 2026-12-31), v1.7.4:
  - 발표자 보기 over 모든 슬라이드 (`f4be76ff`, #3360): 일시 중지 / 다시 설정, 검정 / 흰색 화면 and 모든 슬라이드 itself were
    already live there (the grid covers only the slide pane; tests added). New: ◀ 이전, 다음 ▶, 확대 and the next-slide
    preview are disabled while the grid is open (title: 모든 슬라이드 보기를 닫으면 사용할 수 있습니다), and the keys that need
    the slide (다음, 이전, a slide number, Home / End, + / −, E) wait for the grid to close instead of moving the show behind
    it; G / − again closes the grid, and Enter / Space on a slide in the grid presses only that slide. The same holds on the
    audience screen's own grid, where 검정 / 흰색 화면 wait too (DeckCraft's `works_over_grid`: `worksOverGrid` and
    `gridKey` in `domain/showScreen.ts`, used by `ui/ppt/PresenterView.tsx` and `views/OutputView.tsx`).
  - Skipped: automation-roots file access (`1d801bbc`, `f1bf2db3`, `6659d520`, `76cac098`, `57838066`, `e03cac9e`,
    `56a72569`, `14c3bf73`, `0eba3697`, `a461ff46`, `66e96de7`, `d8aa9376`, `bb7ae2c1`, `33d56381`, `5dfae7d2`; LightCast
    has no automation file access), the deckcraft-web postMessage host bridge with its confirmed saves (`4771b483`; its
    `Session::confirm_saved` / `save_origin` path runs only when the page keeps the file, `saves_to_page`, and the desktop
    Save is unchanged; LightCast is Electron, keeps no saved/unsaved document state, and its engine has no
    `recovery::instance_id`, so the wasm `std::process::id` fix does not apply either), nightly signer CI (`c2ba5db6`,
    `dba399f6`, `f279e50a`, `fe772c64`, `6a3377d9`) and Linux postinst packaging (`930e440b`). No Rust changed; the wasm
    was not rebuilt. Tests: `tests/deckcraftSync27Show.test.ts`.
- `4771b48..5cd454d` (8 non-merge commits, 2026-12-31), v1.7.5:
  - Charts, major gridline styling (`bd94d004`, `ef3c29ff`, `aaff7ad3`, `f5a3ef22`, `e11a2f2f`, `d7b514fb`; #3321, #3330):
    the primary value axis' `c:majorGridlines/c:spPr/a:ln` is read on PPTX import into `ChartData.gridline` (colour, width
    in canvas pixels at 2 px per point, DrawingML preset dash; `majorGridlines` and `primaryValAx` in `io/pptxChart.ts`).
    The axis is chosen as DeckCraft does: of the value axes the chart groups use (a group's vertical one first), the first
    not placed as a secondary axis (`c:crosses max`, right or top), else the first used, the first vertical, the last. A
    line set to 선 없음 is no gridlines (before, any `c:majorGridlines` anywhere in the plot, a category axis' or a noFill
    one included, turned them on) and no line is kept, so 눈금선 switched back on draws them; an unreadable colour or a
    pattern draws in the default colour and keeps the width and dash; a gradient uses its first stop. The engine draws
    the line on the value axis' gridlines, horizontal bars included, and on a radar's gridline polygons
    (`major_grid_stroke` / `dash_array` in `freecast-engine/src/chart.rs`, `chart_ex.rs` `radar`; width 0 is a hairline;
    unset is the default, the text colour at 25 %). Imported widths scale with the slide (`scaleElement` in
    `io/pptxDeck.ts`). LightCast's own addition, asked for in the sync brief: the PPTX export writes the line back
    (`gridLineOpts` in `io/pptxExport.ts`: colour, width, dash; a preset pptxgenjs does not take, such as `sysDot` or
    `lgDashDot`, is written as the nearest of solid / dash / dot and restored in the chart part on write by
    `patchChartGridDash`), so a round trip keeps it. A line without a readable colour is saved in pptxgenjs' default grey.
    DeckCraft's `chart.type` / `chart.options` clearing of a noFill line does not apply: LightCast never stores one. The
    vendored `deckcraft/model` was not changed (LightCast's charts are `ChartReq`, not `dm::Chart`). The wasm was rebuilt.
  - Skipped: the suite's egui design lint and `clippy.toml` (`17b7e4f1`, `9016a7f5`; LightCast's UI is React, not egui).
  - Tests: `tests/deckcraftSync28Charts.test.ts`, `major_gridlines_take_the_charts_own_line` in
    `freecast-engine/src/tests.rs`.
