import { exportFontNotice } from '../domain/embeddedFonts';
import { serverNow } from '../domain/serverClock';
import { useSundayBackup } from '../ui/useSundayBackup';
import { useLibraryFonts } from '../ui/useLibraryFonts';
import { readShowSettings } from '../domain/io/pptxShow';
import { Dialog } from '../ui/ppt/dialogs';
import { SHOW_ALL_EVENT, screenAction, hasInk, keepShowInk, showKey, zoomStep, type ShowInk } from '../domain/showScreen';
import { CANVAS_H, CANVAS_W } from '../domain/canvas';
import { useFontFileDrop } from '../ui/ppt/FontImport';
import { RecoveryNotice } from '../ui/RecoveryNotice';
import { SaveFailurePrompt } from '../ui/SaveFailurePrompt';
import { nextSaveFailure, saveFailedNotice, type SaveFailure, type SaveFailureAnswer } from '../domain/saveFailure';
import { beginSession, noteSaveFailed } from '../domain/sessionRecovery';
import { TeamRequestsModal } from '../ui/TeamRequestsModal';
import { blockedProtectedAction, protectedMediaIds, PROTECTED_MESSAGE } from '../domain/materialProtection';
import type { TeamRequest } from '../domain/teamRequests';
import { TrashModal } from '../ui/TrashModal';
import { ImportReportDialog } from '../ui/ImportReportDialog';
import { reportSummary, type ImportReport } from '../domain/io/importReport';
import { RehearsalModal } from '../ui/RehearsalModal';
import { RemoteControlModal } from '../ui/RemoteControlModal';
import type { RemoteControlState } from '../domain/remoteControl';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createInitialState, reducer, type Action, type AppState } from '../domain/reducer';
import { loadLibrary, normalizeLibrary, saveLibrary } from '../domain/persistence';
import { activePlaylist } from '../domain/live';
import { playlistsToAutoDelete } from '../domain/playlistCleanup';
import { sequence } from '../domain/arrangement';
import { getDevice } from '../domain/device';
import { loadSession } from '../domain/cloud';
import { uid } from '../domain/lyrics';
import { presentationFromSongFile } from '../domain/io/songFormats';
import { exportBackup, importBackup } from '../domain/io/backup';
import { exportPptx } from '../domain/io/pptxExport';
import type { Library, Presentation } from '../domain/types';
import { AUTO_INTERVAL, newestRestorePointAt, saveRestorePoint } from '../domain/restorePoints';
import { ActivityModal } from '../ui/ActivityModal';
import { FindPalette } from '../ui/FindPalette';
import { RestorePointsModal } from '../ui/RestorePointsModal';
import { useLiveBroadcast, useRelay } from '../ui/hooks';
import { isRemoteLaser } from '../domain/laserPointer';
import { sendRemoteLaser } from '../ui/ppt/showTools';
import { liveActionFor, noteVisit, showHistory } from '../domain/showActions';
import { SlideEditorModal } from '../ui/SlideEditorModal';
import { isSong } from '../domain/templates/fill';
import { EditorModal } from '../ui/EditorModal';
import { ThemeModal } from '../ui/ThemeModal';
import { BibleModal } from '../ui/BibleModal';
import { AiModal } from '../ui/AiModal';
import { SettingsModal } from '../ui/SettingsModal';
import { SongLibraryModal } from '../ui/sunday/SongLibraryModal';
import { SundayWizard } from '../ui/sunday/SundayWizard';
import { RetreatWizard } from '../ui/RetreatWizard';
import { RetreatBackgroundModal } from '../ui/RetreatBackgroundModal';
import { ChordSheetModal } from '../ui/ChordSheetModal';
import { SyncStatusModal } from '../ui/SyncStatusModal';
import { buildVerseDeck, loadVerseDefaults, verseActions } from '../domain/bible/liveVerse';
import { fetchOnlineSongs } from '../domain/online';
import { runExternal } from '../domain/effects';
import type { Macro, SlideAction } from '../domain/types';
import { AudioPlayer } from '../ui/AudioPanel';
import { SLIDE_DECK_FILE, filesToSlides } from '../ui/importFiles';
import { remoteInfoMessages, remotePositionMessage, remoteSlideInfo } from '../domain/remoteSlides';
import { mediaIdsFor, resetSentMedia, sendMediaToRemotes } from '../domain/remoteMedia';
import { x32 } from '../ui/x32';
import { loadX32Settings, saveX32Settings, type X32Settings } from '../domain/x32';
import { UpdateBanner } from '../ui/UpdateBanner';
import { useCloudSync } from '../ui/useCloudSync';
import { useWindowSync } from '../ui/useWindowSync';
import { deleteMedia, forgetMediaUrl } from '../domain/media';
import { showAudioVoice } from '../domain/mediaPlayback';
import { autoAdvanceHeld } from '../domain/showAdvance';
import { drawnTransition } from '../domain/transitionClock';
import { finishedServices } from '../domain/sunday/cleanup';
import { useServiceUploads } from '../ui/ppt/useServiceUploads';
import { AccountModal } from '../ui/AccountModal';
import { dropMediaFiles } from '../domain/serverMediaDrop';
import { mediaFreedByPurge } from '../domain/trash';
import { DeviceSetupDialog } from '../ui/DeviceSetupDialog';
import { deviceProfileSaved } from '../domain/device';
import { ConfessionSetting } from '../ui/sunday/ConfessionSetting';
import { AiUsage } from '../ui/AiUsage';
import { PrayerSetting } from '../ui/sunday/PrayerSetting';
import { SongEditor } from '../ui/sunday/SongEditor';
import { reviewNote } from '../ui/ppt/contiReview';
import { PptLayout } from '../ui/ppt/PptLayout';
import { presentOutput } from '../ui/outputWindows';
import { desktop } from '../domain/desktop';
import type { Commands, Modal, PptViewMode } from '../ui/ppt/commands';
import { FollowDock } from '../ui/FollowDock';
import { SongStatsModal } from '../ui/SongStatsModal';
import { CcliModal } from '../ui/CcliModal';
import { TemplateMarketModal } from '../ui/TemplateMarketModal';
import { featureEnabled } from '../domain/features';


const KEYS: Record<string, Action> = {
  ArrowRight: { type: 'live/next' }, ArrowDown: { type: 'live/next' }, PageDown: { type: 'live/next' }, ' ': { type: 'live/next' },
  ArrowLeft: { type: 'live/prev' }, ArrowUp: { type: 'live/prev' }, PageUp: { type: 'live/prev' },
  // As in PowerPoint's slide show: B or . turns the screen black and back.
  b: { type: 'live/toggleBlack' }, B: { type: 'live/toggleBlack' }, '.': { type: 'live/toggleBlack' },
};

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  // The slide canvas's hidden typing field (CanvasEditor `sink`) is not typing.
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) && !el.closest('[data-ime-sink]');
}

function download(name: string, data: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function OperatorView() {
  const [state, dispatchRaw] = useReducer(reducer, undefined, () => createInitialState(loadLibrary()));
  const [modal, setModal] = useState<Modal>(null);
  const [importReports, setImportReports] = useState<ImportReport[] | null>(null);
  /** 단계별 수정: the wizard step opened alone (undefined = the whole 주일예배 마법사). */
  const [sundayStep, setSundayStep] = useState<number | undefined>(undefined);
  const [followOn, setFollowOn] = useState(false);
  const [marketOn, setMarketOn] = useState(() => featureEnabled('templateMarket'));
  const modalRef = useRef(modal); modalRef.current = modal;
  const rehearsalCommandRef = useRef<((command: Record<string, unknown>) => void) | null>(null);
  const [rehearsalPreview, setRehearsalPreview] = useState<AppState | null>(null);
  const [teamRequests, setTeamRequests] = useState<TeamRequest[]>([]);
  const knownRequests = useRef(new Set<string>());
  const [remoteControl, setRemoteControl] = useState<RemoteControlState | null>(null);
  useEffect(() => { const expire = () => {
    const now = Date.now();
    const lib = stateRef.current.library;
    const ids = (lib.trash ?? []).filter((e) => e.expiresAt <= now).map((e) => e.id);
    const freed = ids.length ? mediaFreedByPurge(lib, ids) : [];
    dispatchRaw({ type: 'trash/expire', now });
    if (freed.length) void dropMediaFiles(freed);
  }; expire(); const t = setInterval(expire, 60000); return () => clearInterval(t); }, []);
  // 비어 있는 재생목록 자동 삭제: empty lists go at start-up at once; while the app runs, after they stayed empty for
  // a while and were not the active one (so a list that is being created or filled in steps is left alone).
  const emptySince = useRef(new Map<string, number>());
  const cleanupStarted = useRef(false);
  const latestForCleanup = useRef(state); latestForCleanup.current = state;
  useEffect(() => {
    const pass = () => {
      const st = latestForCleanup.current;
      const startup = !cleanupStarted.current;
      cleanupStarted.current = true;
      const gone = playlistsToAutoDelete(st.library, st.activePlaylistId, emptySince.current, Date.now(), startup);
      if (!gone.length) return;
      // A list that still has section headers took some work to set up: keep a restore point before removing it.
      const label = `빈 재생목록 ${gone.length}개 자동 삭제: ${gone.map((p) => p.name).slice(0, 3).join(', ')}`;
      const done = () => { for (const pl of gone) dispatchRaw({ type: 'playlist/autoDelete', id: pl.id }); };
      if (gone.some((p) => p.items.length)) void saveRestorePoint(st.library, 'safety', Date.now(), label).catch(() => undefined).then(done);
      else done();
    };
    pass();
    const t = setInterval(pass, 30_000);
    return () => clearInterval(t);
  }, []);
  const [toast, setToast] = useState<string | null>(null);
  const [mixer, setMixerState] = useState(loadX32Settings);
  const setMixer = (next: X32Settings) => { setMixerState(next); saveX32Settings(next); };
  const [online, setOnline] = useState<{ status: 'loading' | 'ok' | 'error'; count: number; error?: string }>({ status: 'loading', count: 0 });
  const [view, setView] = useState<PptViewMode>('normal');
  /** A slide number being typed in the show (number + Enter). */
  const typedRef = useRef('');
  /** "잉크 주석을 유지하시겠습니까?" after a show with ink. */
  const [inkPrompt, setInkPrompt] = useState<ShowInk | null>(null);
  const [slideId, setSlideIdState] = useState<string | null>(null);
  const [slideSeq, setSlideSeq] = useState<number | null>(null);
  const setSlideId = (id: string | null, seq?: number) => { setSlideIdState(id); setSlideSeq(seq ?? null); };
  const [locked, setLockedState] = useState(() => localStorage.getItem('freecast.lock') !== '0');
  const setLocked = (on: boolean) => { localStorage.setItem('freecast.lock', on ? '1' : '0'); setLockedState(on); };
  const fileRef = useRef<HTMLInputElement>(null);
  const importKind = useRef<'library' | 'slides' | 'lyrics' | 'backup'>('slides');
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Stamp time on actions that record usage or touch timers, keeping the reducer pure.
  // DMX steps in macros/schedules are side effects, so they run here rather than in the reducer.
  const macrosRef = useRef<Macro[]>([]);
  const schedulesRef = useRef<{ id: string; macroId: string }[]>([]);
  const dispatch = useMemo(() => (a: Action) => {
    const blocked = blockedProtectedAction(latestLib.current, a);
    if (blocked) { notifyRef.current(`${blocked}: ${PROTECTED_MESSAGE}`); return; }
    if ((a.type === 'live/go' || a.type === 'live/next') && a.now == null) a = { ...a, now: Date.now() };
    // A Next from this window while it still draws the slide's transition finishes it (DeckCraft bc1b2ce9).
    if (a.type === 'live/next' && !a.auto && a.drawn == null && drawnTransition.playing(showStateRef.current.live.slide?.id, performance.now())) a = { ...a, drawn: true };
    const macroId = a.type === 'macro/run' ? a.id : a.type === 'schedule/ran' ? schedulesRef.current.find((x) => x.id === a.id)?.macroId : undefined;
    const macro = macroId ? macrosRef.current.find((m) => m.id === macroId) : undefined;
    macro?.steps.forEach(runExternal);
    dispatchRaw({ ...a, actor: getDevice(), account: loadSession()?.username ?? null, eventId: crypto.randomUUID(), occurredAt: serverNow() });
  }, []);
  const notifyRef = useRef<(m: string) => void>(() => undefined);
  const notify = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  };

  const [recovery, setRecovery] = useState<{ saveFailed: boolean } | null>(null);
  useEffect(() => beginSession((r) => setRecovery({ saveFailed: r.saveFailed })), []);
  const lastFailedSnap = useRef(0);
  // 파일을 저장하지 못했습니다 (src/domain/saveFailure.ts): shown while the copy on this computer cannot be written.
  const [saveFailure, setSaveFailure] = useState<SaveFailure | null>(null);
  // The recovery notice already says the last changes were not saved: no second alert for that same failure.
  const failureShownElsewhere = !!recovery?.saveFailed;
  useEffect(() => { if (failureShownElsewhere) setSaveFailure((f) => nextSaveFailure(f, { type: 'reportedElsewhere' })); }, [failureShownElsewhere, saveFailure?.open]);
  useEffect(() => {
    // Another window saved meanwhile: its save is merged in first (this effect runs again for the merged library).
    if (beforeSave()) return;
    const ok = saveLibrary(state.library);
    noteSaveFailed(!ok);
    setSaveFailure((f) => nextSaveFailure(f, ok ? { type: 'saved' } : { type: 'failed' }));
    // The copy on this computer could not be written: keep one in IndexedDB instead (at most once a minute).
    if (!ok && Date.now() - lastFailedSnap.current > 60_000) {
      lastFailedSnap.current = Date.now();
      void saveRestorePoint(state.library, 'auto').catch(() => undefined);
    }
  }, [state.library]);
  // Restore points: a snapshot of the library every 10 minutes while it keeps changing.
  const snapped = useRef<Library | null>(null);
  useEffect(() => {
    let busy = false;
    const tick = async () => {
      const lib = latestLib.current;
      if (busy || snapped.current === lib) return;
      busy = true;
      try {
        const newest = await newestRestorePointAt();
        if (newest === null || Date.now() - newest >= AUTO_INTERVAL) {
          await saveRestorePoint(lib, 'auto');
          snapped.current = lib;
        }
      } catch {
        // IndexedDB blocked: no restore points, the app carries on.
      }
      busy = false;
    };
    const first = setTimeout(tick, 20_000);
    const t = setInterval(tick, 60_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);
  const cloud = useCloudSync(state.library, dispatch, (m) => notifyRef.current(m));
  // Sunday 1:55 PM: a .pptx copy of this Sunday's service when it is not playing yet (church computer, or the newest open device).
  useSundayBackup({ library: state.library, dispatch, showing: view === 'presenter', notify: (m) => notifyRef.current(m) });
  // Fonts the whole library uses: shared from this computer, or downloaded when free, then synced to every computer.
  useLibraryFonts(state.library, (m) => notifyRef.current(m));
  const beforeSave = useWindowSync(state.library, dispatch);
  // The first login on this computer (or a logged-in computer never named): register its name and user right away.
  const [deviceSetup, setDeviceSetup] = useState(false);
  useEffect(() => {
    if (!cloud.status.session || deviceProfileSaved()) return;
    setModal((m) => (m === 'account' ? null : m));
    setDeviceSetup(true);
  }, [cloud.status.session?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // The server deletes blobs atomically with the library update; remove this device's cache too.
  const previousMedia = useRef(state.library.media);
  useEffect(() => {
    const remaining = new Set(state.library.media.map((m) => m.id));
    for (const m of previousMedia.current) if (!remaining.has(m.id)) {
      forgetMediaUrl(m.id);
      void deleteMedia(m.id).catch(() => notifyRef.current('이 기기의 미디어 캐시를 정리하지 못했습니다.'));
    }
    previousMedia.current = state.library.media;
  }, [state.library.media]);
  // Sunday 5 pm: the finished 주일예배 (playlist + its decks) is removed here and from the church server.
  useEffect(() => {
    const clear = () => {
      const done = finishedServices(latestLib.current, new Date());
      if (done.playlistIds.length || done.presentationIds.length) dispatch({ type: 'services/finish', ...done });
    };
    clear();
    const t = setInterval(clear, 60_000);
    return () => clearInterval(t);
  }, [dispatch]);
  const service = useServiceUploads(state.library, dispatch, (m) => notifyRef.current(m), state.activePlaylistId);
  useFontFileDrop((m) => notifyRef.current(m));
  // Files dragged onto the window go straight into this week's 주일예배.
  const [dragging, setDragging] = useState(false);
  const serviceRef = useRef(service);
  serviceRef.current = service;
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(true); } };
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) serviceRef.current.drop(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
  macrosRef.current = state.library.macros;
  schedulesRef.current = state.library.schedules;

  // DMX steps in slide actions (directly or through a macro) run when the slide goes live.
  useEffect(() => {
    const run = (acts: SlideAction[] | undefined) => acts?.forEach((a) => {
      if (a.type === 'runMacro') macrosRef.current.find((m) => m.id === a.macroId)?.steps.forEach(runExternal);
      else runExternal(a);
    });
    run(state.live.slide?.actions);
  }, [state.live.slide]);

  // The 찬양 라이브러리 comes from the online server every session (kept in memory, never saved).
  const loadOnline = () => {
    setOnline({ status: 'loading', count: 0 });
    fetchOnlineSongs(state.library.sunday.linesPerSlide)
      .then((list) => {
        dispatch({ type: 'online/songs', presentations: list });
        setOnline({ status: 'ok', count: list.length });
      })
      .catch((e: Error) => setOnline({ status: 'error', count: 0, error: e.message }));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(loadOnline, []);
  const latestLib = useRef(state.library);
  latestLib.current = state.library;

  const [remotes, setRemotes] = useState(0);
  const lastLibrary = useRef(state.library);
  const lastRemoteCatalog = useRef<null | { snapshot: typeof state.library; selected: typeof state.selectedId; playlist: typeof state.activePlaylistId; connected: boolean }>(null);
  const showVerseRef = useRef<(refs: string, live: boolean) => Promise<void>>(async () => undefined);
  const relay = useRelay({ type: 'hello', role: 'host' }, (m) => {
    if (m.type === 'team-requests') {
      const entries = m.requests as TeamRequest[];
      for (const r of entries) if (!knownRequests.current.has(r.id) && r.status === 'pending') notifyRef.current(`${r.name}: ${r.text}`);
      knownRequests.current = new Set(entries.map((r) => r.id)); setTeamRequests(entries);
    }
    if (m.type === 'remote-control') setRemoteControl(m as unknown as RemoteControlState);
    if (m.type === 'remotes') setRemotes(Number(m.count) || 0);
    // The laser dot from the phone that holds the controls: drawn on the audience screens (and passed on to audience devices).
    if (m.type === 'laser' && isRemoteLaser(m)) { sendRemoteLaser(m); return; }
    if (m.type !== 'command' || !m.command) return;
    if (modalRef.current === 'rehearsal') { rehearsalCommandRef.current?.(m.command as Record<string, unknown>); return; }
    let c = m.command as Action & { now?: number };
    // Slide show from the remote: same as the Start / End buttons on this computer.
    const show = (m.command as { type: string }).type;
    if (show === 'show/start') return startShowRef.current(false);
    if (show === 'show/end') return endShowRef.current();
    // A verse called for from a tablet (pastor view): built here, placed after the slide on screen.
    if (show === 'bible/show') {
      const { refs, live: goLive } = m.command as { refs?: unknown; live?: unknown };
      if (typeof refs === 'string') void showVerseRef.current(refs, goLive !== false);
      return;
    }
    if (c.type === 'macro/run') {
      const id = c.id;
      const macro = latestLib.current.macros.find((x) => x.id === id) ?? latestLib.current.macros.find((x) => x.name.toLowerCase() === id.toLowerCase());
      if (!macro) return;
      c = { ...c, id: macro.id };
    }
    if (c.type === 'macro/run' || c.type === 'timer/op') dispatch({ ...c, now: Date.now() } as Action);
    else dispatch(c);
  });
  // Objects clicked on the projector window (Action Settings, slide zooms) drive the live show.
  const showStateRef = useRef(state);
  showStateRef.current = state;
  // "Last slide viewed" buttons go back along the pages the live show visited (a new presentation starts over).
  const visitedPres = useRef<string | null>(null);
  useEffect(() => {
    if (state.cursor?.presentationId !== visitedPres.current) { visitedPres.current = state.cursor?.presentationId ?? null; showHistory.list = []; }
    showHistory.list = noteVisit(showHistory.list, state.cursor?.seq);
  }, [state.cursor?.presentationId, state.cursor?.seq]);
  useLiveBroadcast(state.live, relay.send, (a) => {
    if (a.kind === 'end') { if (viewRef.current === 'presenter') endShowRef.current(); else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); return; }
    const act = liveActionFor(showStateRef.current, a);
    if (act) dispatch(act);
  }, (a) => {
    // 검정/흰색 화면, ink and 확대 from an audience window: only while a show is running.
    const act = viewRef.current === 'presenter' ? screenAction(a) : null;
    if (act) dispatch(act);
  }, relay.connected);
  useEffect(() => { relay.send({ type: 'rehearsal', active: !!rehearsalPreview, state: rehearsalPreview?.live, cursor: rehearsalPreview?.cursor }); }, [rehearsalPreview, relay.connected]);

  // Share the complete running order and the upcoming slides with remotes.
  const selected = state.library.presentations.find((p) => p.id === state.selectedId) ?? null;

  const playlist = activePlaylist(state);
  useEffect(() => {
    let cancelled = false;
    const info = remoteSlideInfo(rehearsalPreview ?? state, rehearsalPreview?.selectedId ?? state.selectedId);
    const source = rehearsalPreview ?? state;
    const stamp = { snapshot: source.library, selected: source.selectedId, playlist: source.activePlaylistId, connected: relay.connected };
    const previous = lastRemoteCatalog.current;
    const unchanged = previous?.snapshot === stamp.snapshot && previous.selected === stamp.selected &&
      previous.playlist === stamp.playlist && previous.connected === stamp.connected;
    const position = unchanged ? remotePositionMessage(info) : null;
    const messages = position ? [position] : remoteInfoMessages(info);
    // Current/next previews arrive first; earlier slides also need their media for browsing.
    const previews = [...info.upcoming, ...(info.all ?? [])];
    const ids = mediaIdsFor({ slides: previews.map((x) => x.slide), backgrounds: previews.map((x) => x.background) });
    const edited = lastLibrary.current !== state.library;
    lastLibrary.current = state.library;
    const t = setTimeout(() => {
      if (cancelled) return;
      for (const message of messages) relay.send(message);
      if (!position) lastRemoteCatalog.current = stamp;
      if (remotes > 0) sendMediaToRemotes(ids);
    }, edited ? 300 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.library, state.selectedId, state.cursor, state.playlistIndex, state.activePlaylistId, relay.connected, remotes, rehearsalPreview]);

  // A restarted server has forgotten the media it was given.
  useEffect(() => resetSentMedia(), [relay.connected]);

  // What is live (background, logo, props) goes to remotes too.
  useEffect(() => {
    if (remotes > 0) sendMediaToRemotes(mediaIdsFor({ live: state.live }));
  }, [remotes, state.live]);

  // The X32 link lives in the LightCast server; the console only says which mixer to talk to.
  const mixerIp = mixer.on && mixer.ip ? mixer.ip : null;
  useEffect(() => {
    if (!mixerIp && x32.state.status === 'off') return;
    x32.connect(mixerIp);
  }, [mixerIp]);

  // Slide auto-advance ("go to next" timers) — restarts whenever a different slide goes live.
  const liveSlide = state.live.slide;
  // Set Up Slide Show › Advance slides manually: timings are kept but not used.
  const manual = !!state.library.presentations.find((p) => p.id === state.cursor?.presentationId)?.showSetup?.manual;
  // Once the time is up, leaving the slide waits for its own audio still playing and goes on as it ends,
  // without starting the timer again (domain/showAdvance, DeckCraft 7ee4e93a / ae78b4b4).
  useEffect(() => {
    if (!liveSlide?.autoAdvance || manual) return;
    let unsubscribe = () => {};
    const go = () => {
      if (autoAdvanceHeld(showStateRef.current, showAudioVoice.current, Date.now())) return false;
      dispatch({ type: 'live/next', auto: true });
      return true;
    };
    const t = setTimeout(() => {
      if (go()) return;
      unsubscribe = showAudioVoice.subscribe(() => { if (go()) unsubscribe(); });
    }, liveSlide.autoAdvance * 1000);
    return () => { clearTimeout(t); unsubscribe(); };
  }, [liveSlide, dispatch, manual]);

  // Announcements layer loops on its own: each slide's auto-advance, or 8 seconds.
  const ann = state.live.announcement;
  useEffect(() => {
    if (!ann) return;
    const t = setTimeout(() => dispatch({ type: 'announce/next' }), (ann.slide.autoAdvance ?? 8) * 1000);
    return () => clearTimeout(t);
  }, [ann, dispatch]);

  // Scheduled macros: checked every 15 s; each schedule fires once per day/time slot.
  const schedules = state.library.schedules;
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const slot = `${now.toISOString().slice(0, 10)} ${hhmm}`;
      for (const sc of schedules) {
        if (sc.enabled && sc.time === hhmm && sc.days.includes(now.getDay()) && sc.lastRun !== slot) {
          dispatch({ type: 'schedule/ran', id: sc.id, slot, now: Date.now() });
          notify(`Scheduled: ${sc.name}`);
        }
      }
    };
    tick();
    const t = setInterval(tick, 15000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedules, dispatch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modal === 'rehearsal') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && !modal) {
        e.preventDefault();
        window.dispatchEvent(new Event('freecast:find-library'));
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && (!modal || modal === 'find')) {
        e.preventDefault();
        setModal(modal === 'find' ? null : 'find');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isTyping(e.target)) {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
        return;
      }
      if (modal || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'F5') {
        e.preventDefault();
        startShowRef.current(e.shiftKey);
        return;
      }
      // A running slide show answers to PowerPoint's keys (also when they are pressed on the audience window).
      if (viewRef.current === 'presenter') {
        const st = stateRef.current;
        const pres = st.cursor ? st.library.presentations.find((x) => x.id === st.cursor!.presentationId) : null;
        const count = pres ? sequence(pres).length : 0;
        const k = showKey(e.key, typedRef.current, { ended: st.live.ended, zoomed: !!st.live.zoom, count });
        if (k) {
          e.preventDefault();
          typedRef.current = k.do === 'type' ? k.typed : '';
          const go = (seq: number) => pres && dispatch({ type: 'live/go', presentationId: pres.id, seq: Math.max(0, Math.min(count - 1, seq)) });
          switch (k.do) {
            case 'next': dispatch({ type: 'live/next' }); break;
            case 'prev': dispatch({ type: 'live/prev' }); break;
            case 'go': go(k.seq); break;
            case 'first': go(0); break;
            case 'last': go(count - 1); break;
            case 'black': dispatch({ type: 'live/toggleBlack' }); break;
            case 'white': dispatch({ type: 'live/white' }); break;
            case 'clearInk': dispatch({ type: 'live/ink', op: 'clear' }); break;
            case 'end': endShowRef.current(); break;
            case 'all': window.dispatchEvent(new Event(SHOW_ALL_EVENT)); break;
            case 'zoom': dispatch({ type: 'live/zoom', zoom: zoomStep(st.live.zoom, k.dir, CANVAS_W / 2, CANVAS_H / 2) }); break;
            case 'unzoom': dispatch({ type: 'live/zoom', zoom: null }); break;
          }
          return;
        }
      }
      if (viewRef.current !== 'presenter' && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'PageDown', 'PageUp', ' '].includes(e.key)) return;
      const action = KEYS[e.key];
      if (!action) return;
      e.preventDefault();
      dispatch(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, dispatch, state.library.presentations, state.selectedId]);

  const startShow = (fromCurrent: boolean) => {
    const pres = state.library.presentations.find((x) => x.id === state.selectedId);
    if (!pres) return notify('먼저 프레젠테이션을 선택하세요');
    void saveRestorePoint(state.library, 'show', Date.now(), activePlaylist(state)?.name ?? pres.title).catch(() => notify('발표는 시작했지만 복원 지점을 저장하지 못했습니다. 저장 공간을 확인하세요.'));
    dispatch({ type: 'activity/record', entry: { id: crypto.randomUUID(), at: serverNow(), action: 'show/start', detail: activePlaylist(state)?.name ?? pres.title, device: getDevice(), account: loadSession()?.username ?? null } });
    const seq = fromCurrent && slideId ? slideSeq ?? Math.max(0, sequence(pres).findIndex((x) => x.slide.id === slideId)) : 0;
    dispatch({ type: 'live/go', presentationId: pres.id, seq });
    setView('presenter');
    presentOutput();
  };
  const endShow = () => {
    // Ink written in the show: PowerPoint asks whether to keep it on the slides.
    if (hasInk(state.live.ink)) setInkPrompt(state.live.ink!);
    if (view === 'presenter') dispatch({ type: 'activity/record', entry: { id: crypto.randomUUID(), at: serverNow(), action: 'show/end', detail: activePlaylist(state)?.name ?? '발표', device: getDevice(), account: loadSession()?.username ?? null } });
    dispatch({ type: 'live/clearAll' });
    setView('normal');
    desktop?.endShow();
  };
  const stateRef = useRef(state);
  stateRef.current = state;
  const showVerse = async (refs: string, live: boolean) => {
    const built = await buildVerseDeck(refs, loadVerseDefaults());
    if ('error' in built) { notify(`📖 ${built.error}`); return; }
    for (const action of verseActions(stateRef.current, built.deck, live)) dispatch(action);
    notify(`📖 ${built.label}${live ? '' : ' — 준비됨'}`);
  };
  showVerseRef.current = showVerse;
  const startShowRef = useRef(startShow);
  startShowRef.current = startShow;
  const endShowRef = useRef(endShow);
  endShowRef.current = endShow;
  const viewRef = useRef(view);
  viewRef.current = view;

  const pickFiles = (kind: typeof importKind.current, accept: string) => {
    importKind.current = kind;
    if (fileRef.current) {
      fileRef.current.accept = accept;
      fileRef.current.click();
    }
  };

  const onFiles = async (files: File[]) => {
    if (!files.length) return;
    const kind = importKind.current;
    try {
      await saveRestorePoint(state.library, 'import', Date.now(), activePlaylist(state)?.name ?? '자료 가져오기');
      if (kind === 'backup') {
        notify('Restoring backup…');
        const lib = await importBackup(files[0], protectedMediaIds(latestLib.current));
        if (confirm('Replace your current library with this backup? (You can undo with ⌘Z.)')) dispatch({ type: 'library/replace', library: lib });
      } else if (kind === 'library') {
        const lib = normalizeLibrary(JSON.parse(await files[0].text()));
        if (!lib) throw new Error('Not a LightCast library file');
        if (confirm('Replace your current library with this file? (You can undo with ⌘Z.)')) dispatch({ type: 'library/replace', library: lib });
      } else if (kind === 'lyrics') {
        const created: Presentation[] = [];
        for (const f of files) created.push(presentationFromSongFile(f.name, await f.text(), state.library.sunday.linesPerSlide));
        dispatch({ type: 'presentation/createMany', presentations: created });
        notify(`Imported ${created.length} song${created.length === 1 ? '' : 's'}`);
      } else {
        notify('Importing…');
        const approx: string[] = [];
        const reports: ImportReport[] = [];
        const toSlides = (list: File[]) => filesToSlides(list, (m) => dispatch({ type: 'media/add', media: m }), notify, (n) => approx.push(n), notify, (r) => reports.push(r));
        const isPptx = (f: File) => SLIDE_DECK_FILE.test(f.name);
        let total = 0;
        // Each PowerPoint or OpenDocument (.odp) file becomes its own presentation in a new 재생목록 named after the file.
        for (const f of files.filter(isPptx)) {
          const title = f.name.replace(/\.[^.]+$/, '');
          const existing = state.library.presentations.filter((p) => p.folder === 'Imported' && p.title === title);
          if (existing.some((p) => p.protected)) throw new Error(`${title}: ${PROTECTED_MESSAGE}`);
          const slides = await toSlides([f]);
          // 쇼 설정 the file carries (반복, 내레이션, 애니메이션, 타이밍, 미디어 컨트롤).
          const show = /\.(pptx|pptm|ppsx|ppsm|potx|potm)$/i.test(f.name) ? await readShowSettings(await f.arrayBuffer()) : {};
          if (existing.length > 1) throw new Error(`같은 이름의 PPT가 여러 개입니다: ${title}. 프레젠테이션 이름을 구분해 주세요.`);
          if (!slides.length) throw new Error(`${title}: 슬라이드를 읽지 못했습니다. 기존 PPT를 유지합니다.`);
          if (existing.length === 1) {
            dispatch({ type: 'presentation/update', id: existing[0].id, patch: { slides, ...show } });
            dispatch({ type: 'select', id: existing[0].id });
            total += slides.length;
            continue;
          }
          const id = uid('p');
          dispatch({
            type: 'presentation/createMany',
            presentations: [{ id, title, slides, themeId: 'theme_classic', folder: 'Imported', ...show }],
            playlist: { id: uid('pl'), name: title, items: [{ id: uid('pli'), presentationId: id }] },
          });
          // Opening a file shows it: the new 재생목록's deck becomes the one on screen.
          dispatch({ type: 'playlist/select', index: 0 });
          total += slides.length;
        }
        const others = files.filter((f) => !isPptx(f));
        if (others.length) {
          const slides = await toSlides(others);
          const title = others.length === 1 ? others[0].name.replace(/\.[^.]+$/, '') : 'Imported slides';
          dispatch({ type: 'presentation/create', presentation: { id: uid('p'), title, slides, themeId: 'theme_classic', folder: 'Imported' } });
          total += slides.length;
        }
        notify(approx.length
          ? `Imported ${total} slides — ${approx.join(', ')} was imported with simplified layout; text remains editable`
          : `Imported ${total} slides`);
        // PowerPoint files: what was approximated or left out, in Korean; the full report opens when something was left out.
        if (reports.length) {
          notify(reports.map(reportSummary).join(' '));
          if (reports.some((r) => r.items.some((i) => i.status === 'dropped'))) setImportReports(reports);
        }
      }
    } catch (e) {
      notify(`Import failed: ${(e as Error).message}`);
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const exportUsage = () => {
    const rows = [['date', 'time', 'title', 'ccli'], ...state.library.usage.map((u) => {
      const d = new Date(u.at);
      return [d.toISOString().slice(0, 10), d.toTimeString().slice(0, 5), u.title, u.ccli ?? ''];
    })];
    download(`freecast-song-usage-${new Date().toISOString().slice(0, 10)}.csv`, rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  };

  const exportPlaylistPptx = () => {
    if (!playlist) return notify('재생목록이 없습니다');
    exportPptx(state.library, { playlist }, playlist.name.replace(/\s*주일예배$/, '') || 'playlist').then((r) => { const m = exportFontNotice(r); if (m) notify(m); }).catch((e) => notify(String(e)));
  };
  const exportBackupZip = async () => {
    notify('Packing backup…');
    const blob = await exportBackup(state.library);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `freecast-backup-${new Date().toISOString().slice(0, 10)}.zip`;
    a.click();
  };
  const answerSaveFailure = (a: SaveFailureAnswer) => {
    if (a === 'cancel') return setSaveFailure((f) => nextSaveFailure(f, { type: 'dismiss' }));
    if (a === 'retry') {
      // The same library to the same place. Another window's save is merged first; that merge saves again by itself.
      if (beforeSave()) return;
      const ok = saveLibrary(latestLib.current);
      noteSaveFailed(!ok);
      return setSaveFailure((f) => nextSaveFailure(f, ok ? { type: 'saved' } : { type: 'failed', retry: true }));
    }
    // 다른 이름으로 저장…: a backup file of the whole library, kept wherever the download goes.
    exportBackupZip().then(() => setSaveFailure((f) => nextSaveFailure(f, { type: 'savedElsewhere' })), (e) => notify(saveFailedNotice('백업 파일', e)));
  };
  const cmd: Commands = {
    open: (m) => {
      if (m === 'follow') return setFollowOn((on) => !on);
      if (m === 'sunday') setSundayStep(undefined);
      setModal(m);
    },
    editSundayStep: (step) => { setSundayStep(step); setModal('sunday'); },
    followOn,
    templateMarket: marketOn,
    notify,
    pickFiles,
    exportPlaylistPptx,
    exportBackup: exportBackupZip,
    exportLibrary: () => download(`freecast-library-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ ...state.library, presentations: state.library.presentations.filter((p) => !p.online) }, null, 2), 'application/json'),
    exportUsage,
    clearUsage: () => confirm('Clear the song usage log?') && dispatch({ type: 'usage/clear' }),
    reloadOnline: loadOnline,
    startShow,
    endShow,
    setView,
    online,
    relayConnected: relay.connected,
    remoteCount: remotes,
    teamRequestCount: teamRequests.filter((r) => r.status === 'pending').length,
    remoteRequests: remoteControl?.clients.filter((c) => c.connected && c.requested && c.id !== remoteControl.controllerId).length ?? 0,
    view,
    slideId,
    slideSeq,
    setSlideId,
    cloud: cloud.status,
    locked,
    setLocked,
    service,
  };
  notifyRef.current = notify;

  return (
    <div className="app app-ppt">
      <input ref={fileRef} type="file" multiple hidden onChange={(e) => onFiles(Array.from(e.target.files ?? []))} />
      <PptLayout state={state} dispatch={dispatch} cmd={cmd} />
      {dragging && (
        <div className="drop-overlay">
          <div>
            <b>이번 주 주일예배에 바로 넣기</b>
            <span>콘티 PDF (이름에 “콘티”) → 찬양 · 가사 파일 → 찬양 · PPTX/PDF/그림 → 설교</span>
          </div>
        </div>
      )}
      {modal === 'activity' && <ActivityModal library={state.library} onClose={() => setModal(null)} />}
      {modal === 'songStats' && <SongStatsModal state={state} dispatch={dispatch} notify={notify} onClose={() => setModal(null)} />}
      {modal === 'ccli' && <CcliModal library={state.library} dispatch={dispatch} notify={notify} onClose={() => setModal(null)} />}
      {modal === 'templateMarket' && marketOn && <TemplateMarketModal library={state.library} dispatch={dispatch} notify={notify} onClose={() => setModal(null)} />}
      {followOn && <FollowDock state={state} dispatch={dispatch} onClose={() => setFollowOn(false)} />}
      <UpdateBanner />
      {inkPrompt && (
        <Dialog title="Microsoft PowerPoint" okLabel="유지" onClose={() => setInkPrompt(null)} onOk={() => {
          // 유지: the show's ink becomes ink objects on the slides it was written on.
          for (const p of state.library.presentations) {
            if (p.protected) continue;
            for (const [slideId, els] of keepShowInk(p, inkPrompt)) {
              const slide = p.slides.find((x) => x.id === slideId);
              if (slide) dispatch({ type: 'slide/update', presentationId: p.id, slideId, patch: { elements: [...(slide.elements ?? []), ...els] } });
            }
          }
          dispatch({ type: 'live/ink', op: 'clearAll' });
          setInkPrompt(null);
        }}>
          <p>잉크 주석을 유지하시겠습니까?</p>
          <div className="dlg-row right"><button type="button" onClick={() => { dispatch({ type: 'live/ink', op: 'clearAll' }); setInkPrompt(null); }}>취소</button></div>
        </Dialog>
      )}
      <AudioPlayer state={state} dispatch={dispatch} />
      {toast && <div className="toast" onClick={() => setToast(null)}>{toast}</div>}

      {importReports && <ImportReportDialog reports={importReports} onClose={() => setImportReports(null)} />}
      {modal === 'trash' && <TrashModal state={state} dispatch={dispatch} onClose={() => setModal(null)} />}
      {modal === 'rehearsal' && <RehearsalModal state={state} onPreview={setRehearsalPreview} commandRef={rehearsalCommandRef} onClose={() => setModal(null)} />}
      {modal === 'teamRequests' && <TeamRequestsModal requests={teamRequests} send={relay.send} onClose={() => setModal(null)} />}
      {modal === 'remoteControl' && <RemoteControlModal control={remoteControl} send={relay.send} onClose={() => setModal(null)} />}
      {modal === 'edit' && selected && <SlideEditorModal key={selected.id} state={state} dispatch={dispatch} presentation={selected} slideId={slideId} slideSeq={slideSeq}
        onSelect={setSlideId} onClose={() => setModal(null)} onSource={() => setModal(isSong(selected) ? 'song' : 'source')} />}
      {(modal === 'source' || modal === 'new') && (
        <EditorModal
          presentation={modal === 'new' ? null : selected}
          themes={state.library.themes}
          onClose={() => setModal(null)}
          onSave={(p, isNew) => {
            if (isNew) dispatch({ type: 'presentation/create', presentation: p });
            else dispatch({ type: 'presentation/update', id: p.id, patch: p });
          }}
        />
      )}
      {modal === 'themes' && (
        <ThemeModal themes={state.library.themes} initialId={selected?.themeId ?? state.library.themes[0].id}
          background={selected?.background ?? state.live.background} dispatch={dispatch} onClose={() => setModal(null)} />
      )}
      {modal === 'bible' && (
        <BibleModal service={service.scripture} onClose={() => setModal(null)} onCreate={(p, live) => {
          dispatch({ type: 'presentation/create', presentation: p });
          if (live) dispatch({ type: 'live/go', presentationId: p.id, seq: 0 });
          setModal(null);
        }} />
      )}
      {modal === 'ai' && <AiModal onClose={() => setModal(null)} onCreate={(p) => { dispatch({ type: 'presentation/create', presentation: p }); setModal(null); }} />}
      {(modal === 'settings' || modal === 'screens') && (
        <SettingsModal state={state} dispatch={dispatch} relayConnected={relay.connected} mixer={mixer} initialPage={modal === 'screens' ? 'outputs' : 'general'}
          onMixer={setMixer}
          onFeatures={() => setMarketOn(featureEnabled('templateMarket'))} onClose={() => setModal(null)} />
      )}
      {modal === 'sunday' && <SundayWizard key={sundayStep ?? 'all'} only={sundayStep} state={state} dispatch={dispatch} onClose={() => setModal(null)} notify={notify} service={service} onSongsShared={loadOnline} />}
      {modal === 'retreat' && <RetreatWizard state={state} dispatch={dispatch} onClose={() => setModal(null)} notify={notify} onSongsShared={loadOnline} />}
      {modal === 'chords' && <ChordSheetModal state={state} dispatch={dispatch} onClose={() => setModal(null)} notify={notify} />}
      {modal === 'retreatBg' && <RetreatBackgroundModal library={state.library} dispatch={dispatch} onClose={() => setModal(null)} notify={notify} />}
      {modal === 'sync' && <SyncStatusModal cloud={cloud} library={state.library} onClose={() => setModal(null)} onAccount={() => setModal('account')} />}
      {modal === 'account' && <AccountModal cloud={cloud} library={state.library} dispatch={dispatch} onClose={() => setModal(null)} onActivity={() => setModal('activity')} onSync={() => setModal('sync')} />}
      {deviceSetup && <DeviceSetupDialog cloud={cloud} onClose={() => setDeviceSetup(false)} />}
      {(modal === 'song' || modal === 'songNew') && (
        <SongEditor library={state.library} dispatch={dispatch} song={modal === 'song' ? selected ?? null : null} notify={notify} reloadOnline={loadOnline} onClose={() => setModal(null)} />
      )}
      {modal === 'songLibrary' && (
        <SongLibraryModal songs={state.library.presentations} dispatch={dispatch} reloadOnline={loadOnline} notify={notify} onClose={() => setModal(null)}
          onEdit={(id) => { dispatch({ type: 'select', id }); setSlideId(null); setModal('edit'); }} />
      )}
      {service.review && (() => {
        const r = service.review;
        const song = r.reading.songs[r.index];
        return (
          <SongEditor key={song.id} library={state.library} dispatch={dispatch} song={null} notify={notify} reloadOnline={loadOnline} onClose={service.cancelReview}
            review={{ draft: song.draft, index: r.index, total: r.reading.songs.length, note: reviewNote(song, r), warn: song.needsReview, pageImages: song.pageImages,
              fromLibrary: song.source === 'library', webOptions: song.webOptions,
              onAccept: service.answerReview, onSkip: () => service.answerReview(null), onCancel: () => confirm('콘티 확인을 그만둘까요? 아직 예배에 넣지 않은 곡은 버려집니다.') && service.cancelReview() }} />
        );
      })()}
      {modal === 'prayer' && <PrayerSetting library={state.library} dispatch={dispatch} notify={notify} onClose={() => setModal(null)} />}
      {modal === 'aiUsage' && <AiUsage onClose={() => setModal(null)} />}
      {modal === 'find' && (
        <FindPalette library={state.library} onClose={() => setModal(null)}
          onLive={(f) => {
            dispatch({ type: 'select', id: f.presentationId });
            dispatch({ type: 'live/go', presentationId: f.presentationId, seq: f.seq });
            setModal(null);
          }}
          onEdit={(f) => {
            dispatch({ type: 'select', id: f.presentationId });
            setSlideId(f.slideId);
            setView('normal');
            setModal(null);
          }} />
      )}
      {modal === 'restore' && (
        <RestorePointsModal library={state.library} notify={notify} onClose={() => setModal(null)}
          onRestore={(lib) => { dispatch({ type: 'library/replace', library: lib }); notify('복원했습니다 (⌘Z로 되돌릴 수 있습니다)'); }} />
      )}
      {saveFailure?.open && !failureShownElsewhere && <SaveFailurePrompt reason={saveFailure.reason} onAnswer={answerSaveFailure} />}
      {recovery && <RecoveryNotice saveFailed={recovery.saveFailed} onClose={() => setRecovery(null)} onRestorePoints={() => { setRecovery(null); setModal('restore'); }} />}
      {modal === 'confession' && <ConfessionSetting library={state.library} dispatch={dispatch} notify={notify} onClose={() => setModal(null)} />}

    </div>
  );
}
