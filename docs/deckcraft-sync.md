# Keeping LightCast in step with DeckCraft

LightCast's editor follows [DeckCraft](https://github.com/storytold/deckcraft) (a Rust PowerPoint
clone, MIT / Apache-2.0). Its commands live in `crates/engine/src/cmd/**/*.rs`; the engine inside
LightCast (`engine/`) is built from DeckCraft's crates plus `engine/freecast-engine`.

Last DeckCraft commit LightCast has been compared against and brought up to date with:

```
DECKCRAFT_SYNCED=c405f4005f61c3f914d9abedd8eb870f5de6a92c
```

(DeckCraft `origin/main` on 2026-12-04, `c405f400`, #2534.)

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
