import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  BookProject,
  BookVolume,
  BuiltinLlmModelInfo,
  BuiltinLlmStatus,
  ChapterSnapshot,
  ChapterStatus,
  DownloadProgressEvent,
  OllamaModelInfo,
  ScenarioId,
  SessionDocument,
  SessionSummary,
  StoryBible,
  StoryCharacter,
  TranscriptSegment,
  VoiceCommandIntent,
  WhisperEngineStatus,
  WhisperModelInfo,
  WorldEntry,
  WorldEntryCategory
} from '../electron/types';
import { decodeAndChunkAudioBytes } from './audio/audioDecoder';
import { StreamingRecorder } from './audio/streamingRecorder';
import { BookSearchModal } from './components/BookSearchModal';
import { FullDocumentPanel, type RightViewMode } from './components/FullDocumentPanel';
import { HelpManualModal } from './components/HelpManualModal';
import { ImportTextModal, splitLongTextIntoChunks } from './components/ImportTextModal';
import { LibrarySidebar } from './components/LibrarySidebar';
import { SegmentFeed } from './components/SegmentFeed';
import { SettingsModal } from './components/SettingsModal';
import { WritingCalendarModal } from './components/WritingCalendarModal';
import { THEME_OPTIONS, type AppTheme } from './themes';
import {
  buildOllamaGlossaryContext,
  buildWhisperHotwordPrompt,
  createEmptyStoryBible,
  getScenarioPreset,
  getScenarioUIConfig
} from './presets';
import { formatNovelText } from './utils/textFormatter';
import { matchesShortcut, resolveShortcuts } from './utils/shortcuts';
import {
  extractMagicCommandBody,
  getEffectiveWakeWord,
  parseVoiceCommandFast
} from './utils/voiceCommands';

function createBlankSession(
  language: AppSettings['language'] = 'auto',
  bookId = 'book_default',
  bookName?: string,
  chapterNo?: number,
  volumeId = 'vol_default',
  scenarioId: ScenarioId = 'novel'
): SessionDocument {
  const now = Date.now();
  const d = new Date(now);
  const mmdd = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  let title = `第${chapterNo || 1}章`;
  if (scenarioId === 'meeting') title = `会议记录 ${mmdd} ${hhmm}`;
  else if (scenarioId === 'general') title = `速记 ${mmdd} ${hhmm}`;
  else if (scenarioId === 'interview') title = `访谈记录 ${mmdd}`;
  else if (scenarioId === 'study') title = `第${chapterNo || 1}课 笔记`;
  else if (scenarioId === 'todo') title = `待办清单 ${mmdd}`;
  else if (!bookName) title = `语音文稿 ${mmdd} ${hhmm}`;

  return {
    id: `doc_${now}_${Math.random().toString(36).slice(2, 7)}`,
    bookId,
    volumeId,
    title,
    createdAt: now,
    updatedAt: now,
    language,
    scenarioId,
    segments: [],
    fullText: '',
    isManuallyEdited: false,
    meetingMinutes: ''
  };
}

function buildFullTextFromSegments(segments: TranscriptSegment[]): string {
  return segments
    .map((s) => (s.polishedText || s.rawText || '').trim())
    .filter(Boolean)
    .join('\n');
}

interface QueuedChunk {
  sessionId: string;
  segmentId: string;
  wavBytes: Uint8Array;
  durationMs: number;
  /** True when captured in Magic XiaoLing standby mode (command-only, never writes to document) */
  commandOnly?: boolean;
}

interface QueuedPolish {
  sessionId: string;
  segmentId: string;
  rawText: string;
  appendOnFinish: boolean;
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const settingsRef = useRef<AppSettings | null>(null);

  const [whisperStatus, setWhisperStatus] = useState<WhisperEngineStatus | null>(null);
  const [whisperModels, setWhisperModels] = useState<WhisperModelInfo[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressEvent | null>(null);

  const [ollamaConnected, setOllamaConnected] = useState(false);
  const [ollamaError, setOllamaError] = useState<string | undefined>(undefined);
  const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([]);
  const [ollamaLoading, setOllamaLoading] = useState(false);

  const [builtinLlmStatus, setBuiltinLlmStatus] = useState<BuiltinLlmStatus | null>(null);
  const [builtinLlmModels, setBuiltinLlmModels] = useState<BuiltinLlmModelInfo[]>([]);
  const [llmDownloadProgress, setLlmDownloadProgress] = useState<DownloadProgressEvent | null>(null);

  const [session, setSession] = useState<SessionDocument>(() => createBlankSession());
  const sessionRef = useRef<SessionDocument>(session);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [books, setBooks] = useState<BookProject[]>([]);
  const booksRef = useRef<BookProject[]>([]);
  const [activeBookId, setActiveBookId] = useState<string>('book_default');
  const activeBookIdRef = useRef<string>('book_default');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<RightViewMode>('polished');
  const [extractingStory, setExtractingStory] = useState(false);
  const [generatingMinutes, setGeneratingMinutes] = useState(false);
  const [polishingSelection, setPolishingSelection] = useState(false);

  const todayKey = new Date().toISOString().slice(0, 10);
  const [dailyGoal, setDailyGoal] = useState<number>(() => {
    const saved = Number(window.localStorage.getItem('voicescribe_daily_goal'));
    return Number.isFinite(saved) && saved >= 100 ? saved : 3000;
  });
  const [todayWords, setTodayWords] = useState<number>(() => {
    try {
      const parsed = JSON.parse(
        window.localStorage.getItem('voicescribe_daily_progress') || '{}'
      ) as { date?: string; count?: number };
      return parsed.date === todayKey && typeof parsed.count === 'number' ? parsed.count : 0;
    } catch {
      return 0;
    }
  });
  const goalCelebratedRef = useRef(todayWords >= dailyGoal);

  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [voiceControlActive, setVoiceControlActive] = useState(false);
  const voiceControlActiveRef = useRef(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [importTextOpen, setImportTextOpen] = useState(false);
  const [bookSearchOpen, setBookSearchOpen] = useState(false);
  const [bookSearchInitQuery, setBookSearchInitQuery] = useState('');
  const [pinnedRefDoc, setPinnedRefDoc] = useState<SessionDocument | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [prevChapterTail, setPrevChapterTail] = useState<{
    id: string;
    title: string;
    tail: string;
  } | null>(null);
  const [dailyHistory, setDailyHistory] = useState<Record<string, number>>(() => {
    try {
      const raw = window.localStorage.getItem('voicescribe_daily_history_v1');
      if (raw) return JSON.parse(raw) as Record<string, number>;
    } catch {
      // ignore
    }
    return {};
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'ai' | 'whisper' | 'advanced'>('ai');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = Number(window.localStorage.getItem('voicescribe_sidebar_w_v2'));
    return Number.isFinite(saved) && saved >= 240 && saved <= 480 ? saved : 310;
  });
  const [middleRatio, setMiddleRatio] = useState<number>(() => {
    const saved = Number(window.localStorage.getItem('voicescribe_mid_ratio_v2'));
    return Number.isFinite(saved) && saved >= 0.3 && saved <= 0.82 ? saved : 0.7;
  });
  const [draggingHandle, setDraggingHandle] = useState<'left' | 'middle' | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [cursorPosition, setCursorPosition] = useState<number | null>(null);
  const cursorPositionRef = useRef<number | null>(null);
  const [theme, setTheme] = useState<AppTheme>(() => {
    const saved = window.localStorage.getItem('voicescribe_theme');
    if (saved === 'night') return 'obsidian';
    if (saved === 'paper') return 'cloud';
    if (
      saved === 'lingbi-light' ||
      saved === 'lingbi-dark' ||
      saved === 'cloud' ||
      saved === 'sage' ||
      saved === 'rose' ||
      saved === 'obsidian' ||
      saved === 'forest' ||
      saved === 'amber'
    ) {
      return saved;
    }
    return 'lingbi-light';
  });
  const [toast, setToast] = useState<string | null>(null);

  const recorderRef = useRef<StreamingRecorder | null>(null);
  const executeVoiceCommandRef = useRef<(cmd: VoiceCommandIntent) => Promise<void> | void>(
    () => {}
  );
  const isRecordingRef = useRef(false);
  const isPausedRef = useRef(false);
  const bufferedSegRef = useRef<{ sessionId: string; segmentId: string; rawText: string } | null>(
    null
  );
  const bufferFlushTimerRef = useRef<number | null>(null);
  const queueRef = useRef<QueuedChunk[]>([]);
  const processingRef = useRef(false);
  const polishQueueRef = useRef<QueuedPolish[]>([]);
  const polishingRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const opt = THEME_OPTIONS.find((t) => t.id === theme);
    void window.voiceAPI.setTitleBarTheme(opt?.mode === 'dark');
  }, [theme]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    booksRef.current = books;
  }, [books]);

  useEffect(() => {
    activeBookIdRef.current = activeBookId;
  }, [activeBookId]);

  const getActiveBook = useCallback((): BookProject | null => {
    const list = booksRef.current;
    return list.find((b) => b.id === activeBookIdRef.current) || list[0] || null;
  }, []);

  const updateActiveBookStoryBible = useCallback((nextStoryBible: StoryBible) => {
    const current = getActiveBook();
    if (!current) return;
    const updatedBook: BookProject = {
      ...current,
      storyBible: nextStoryBible,
      updatedAt: Date.now()
    };
    setBooks((prev) => {
      const next = prev.map((b) => (b.id === updatedBook.id ? updatedBook : b));
      booksRef.current = next;
      return next;
    });
    void window.voiceAPI.saveBook(updatedBook);
  }, [getActiveBook]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const refreshSessionsList = useCallback(async () => {
    const list = await window.voiceAPI.listSessions();
    setSessions(list);
  }, []);

  const persistSessionNow = useCallback(
    async (docToSave?: SessionDocument) => {
      const target = docToSave || sessionRef.current;
      // Avoid writing completely empty brand new docs unless they already have text or segments
      if (target.segments.length === 0 && !target.fullText.trim()) {
        return;
      }
      const saved = await window.voiceAPI.saveSession(target);
      setLastSavedAt(saved.updatedAt);
      await refreshSessionsList();
    },
    [refreshSessionsList]
  );

  const scheduleAutoSave = useCallback(
    (doc: SessionDocument) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void persistSessionNow(doc);
      }, 600);
    },
    [persistSessionNow]
  );

  const recordDailyWordDelta = useCallback(
    (delta: number) => {
      if (delta <= 0) return;
      setTodayWords((prev) => {
        const next = prev + delta;
        window.localStorage.setItem(
          'voicescribe_daily_progress',
          JSON.stringify({ date: todayKey, count: next })
        );
        setDailyHistory((hist) => {
          const updated = { ...hist, [todayKey]: next };
          try {
            window.localStorage.setItem('voicescribe_daily_history_v1', JSON.stringify(updated));
          } catch {
            // ignore
          }
          return updated;
        });
        if (!goalCelebratedRef.current && next >= dailyGoal) {
          goalCelebratedRef.current = true;
          showToast(`恭喜达成今日 ${dailyGoal.toLocaleString()} 字码字目标！`);
        }
        return next;
      });
    },
    [dailyGoal, showToast, todayKey]
  );

  const handleCycleChapterStatus = async (sessionId: string, nextStatus: ChapterStatus) => {
    await window.voiceAPI.updateSessionMeta({
      id: sessionId,
      patch: { chapterStatus: nextStatus }
    });
    if (sessionId === sessionRef.current.id) {
      setSession((prev) => {
        const next = { ...prev, chapterStatus: nextStatus };
        sessionRef.current = next;
        return next;
      });
    }
    await refreshSessionsList();
  };

  const handleMoveChapter = async (
    volumeId: string,
    sessionId: string,
    direction: 'up' | 'down'
  ) => {
    const currBook = getActiveBook();
    if (!currBook) return;
    const defaultVolId = currBook.volumes[0]?.id || 'vol_default';
    const volChapters = sessions
      .filter((s) => {
        if ((s.bookId || 'book_default') !== currBook.id) return false;
        const assigned =
          s.volumeId && currBook.volumes.some((v) => v.id === s.volumeId)
            ? s.volumeId
            : defaultVolId;
        return assigned === volumeId;
      })
      .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));

    const idx = volChapters.findIndex((c) => c.id === sessionId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= volChapters.length) return;

    const reordered = [...volChapters];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    for (let i = 0; i < reordered.length; i++) {
      await window.voiceAPI.updateSessionMeta({
        id: reordered[i].id,
        patch: { order: i + 1 }
      });
    }
    await refreshSessionsList();
  };

  const handleRenumberChapters = async () => {
    const currBook = getActiveBook();
    if (!currBook) return;
    await persistSessionNow();
    const res = await window.voiceAPI.renumberBookChapters({ bookId: currBook.id });
    const reloaded = await window.voiceAPI.loadSession(sessionRef.current.id);
    if (reloaded) {
      setSession(reloaded);
      sessionRef.current = reloaded;
    }
    await refreshSessionsList();
    showToast(`已顺延重排章号，共更新 ${res.updatedCount} 章`);
  };

  const handleExportBookBackup = async () => {
    const currBook = getActiveBook();
    if (!currBook) return;
    await persistSessionNow();
    try {
      const res = await window.voiceAPI.exportBookBackup(currBook.id);
      if (!res.canceled && res.filePath) {
        showToast(`整书备份包已保存（含 ${res.chapterCount || 0} 章与全部设定）`);
      }
    } catch (err) {
      showToast(`备份失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleImportBookBackup = async () => {
    try {
      const res = await window.voiceAPI.importBookBackup();
      if (res.canceled || !res.book) return;
      const allBooks = await window.voiceAPI.listBooks();
      setBooks(allBooks);
      booksRef.current = allBooks;
      await refreshSessionsList();
      await handleSelectBook(res.book.id);
      showToast(`已成功导入《${res.book.name}》（共 ${res.chapterCount || 0} 章）`);
    } catch (err) {
      showToast(`导入备份失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleDailyGoalChange = useCallback((goal: number) => {
    setDailyGoal(goal);
    window.localStorage.setItem('voicescribe_daily_goal', String(goal));
    goalCelebratedRef.current = false;
  }, []);

  const handleReplaceAcrossBook = async (search: string, replace: string) => {
    await persistSessionNow();
    const currBook = getActiveBook();
    if (!currBook) return;
    const res = await window.voiceAPI.replaceAcrossBook({
      bookId: currBook.id,
      search,
      replace
    });
    const reloaded = await window.voiceAPI.loadSession(sessionRef.current.id);
    if (reloaded) {
      setSession(reloaded);
      sessionRef.current = reloaded;
      setLastSavedAt(reloaded.updatedAt);
    }
    await refreshSessionsList();
    showToast(`全书替换完成：更新了 ${res.chaptersUpdated} 章，共替换 ${res.replacements} 处`);
  };

  const handleCreateSnapshot = (label: string) => {
    const text = sessionRef.current.fullText;
    const snap: ChapterSnapshot = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      createdAt: Date.now(),
      label,
      charCount: text.length,
      fullText: text
    };
    updateSession(
      (prev) => ({
        ...prev,
        snapshots: [snap, ...(prev.snapshots || [])].slice(0, 20)
      }),
      true
    );
    showToast(`已保存章节快照：${label}`);
  };

  const handleRestoreSnapshot = (snap: ChapterSnapshot) => {
    const currentText = sessionRef.current.fullText;
    const autoBackup: ChapterSnapshot = {
      id: `snap_${Date.now()}_bak`,
      createdAt: Date.now(),
      label: '恢复前自动备份',
      charCount: currentText.length,
      fullText: currentText
    };
    updateSession(
      (prev) => ({
        ...prev,
        fullText: snap.fullText,
        isManuallyEdited: true,
        snapshots: [autoBackup, ...(prev.snapshots || [])].slice(0, 20)
      }),
      true
    );
    showToast(`已恢复到快照：${snap.label}`);
  };

  const handleDeleteSnapshot = (id: string) => {
    updateSession(
      (prev) => ({
        ...prev,
        snapshots: (prev.snapshots || []).filter((s) => s.id !== id)
      }),
      true
    );
  };

  const lastAutoDeleteSnapRef = useRef<number>(0);

  const updateSession = useCallback(
    (updater: (prev: SessionDocument) => SessionDocument, saveImmediately = false) => {
      setSession((prev) => {
        let next = updater(prev);
        const prevLen = (prev.fullText || '').length;
        const nextLen = (next.fullText || '').length;
        const delta = nextLen - prevLen;
        if (delta > 0 && next.id === prev.id) {
          recordDailyWordDelta(delta);
        }
        // Safety net: if a single edit removes >= 200 chars, auto-save a rollback snapshot
        if (
          delta <= -200 &&
          next.id === prev.id &&
          prevLen >= 200 &&
          Date.now() - lastAutoDeleteSnapRef.current > 10_000
        ) {
          lastAutoDeleteSnapRef.current = Date.now();
          const autoSnap: ChapterSnapshot = {
            id: `snap_del_${Date.now()}`,
            createdAt: Date.now(),
            label: `大段删除前自动备份 (-${Math.abs(delta)}字)`,
            charCount: prevLen,
            fullText: prev.fullText
          };
          next = {
            ...next,
            snapshots: [autoSnap, ...(next.snapshots || [])].slice(0, 20)
          };
        }
        sessionRef.current = next;
        if (saveImmediately) {
          void persistSessionNow(next);
        } else {
          scheduleAutoSave(next);
        }
        return next;
      });
    },
    [persistSessionNow, recordDailyWordDelta, scheduleAutoSave]
  );

  const refreshOllama = useCallback(async (baseUrl?: string) => {
    const url = baseUrl || settingsRef.current?.ollamaBaseUrl || 'http://127.0.0.1:11434';
    setOllamaLoading(true);
    try {
      const res = await window.voiceAPI.listOllamaModels(url);
      setOllamaConnected(res.connected);
      setOllamaError(res.error);
      setOllamaModels(res.models);

      // Auto-select first local model if none selected yet
      if (res.connected && res.models.length > 0 && settingsRef.current && !settingsRef.current.ollamaModel) {
        const nextSettings = { ...settingsRef.current, ollamaModel: res.models[0].name };
        setSettings(nextSettings);
        void window.voiceAPI.saveSettings(nextSettings);
      }
    } finally {
      setOllamaLoading(false);
    }
  }, []);

  const refreshWhisperModels = useCallback(async () => {
    const [status, models] = await Promise.all([
      window.voiceAPI.getWhisperStatus(),
      window.voiceAPI.listWhisperModels()
    ]);
    setWhisperStatus(status);
    setWhisperModels(models);

    // Auto-select first installed model if none selected
    if (settingsRef.current && !settingsRef.current.whisperModelPath) {
      const firstInstalled = models.find((m) => m.installed && m.filePath);
      if (firstInstalled?.filePath) {
        const next = { ...settingsRef.current, whisperModelPath: firstInstalled.filePath };
        setSettings(next);
        void window.voiceAPI.saveSettings(next);
      }
    }
  }, []);

  const refreshBuiltinLlmModels = useCallback(async () => {
    const [status, models] = await Promise.all([
      window.voiceAPI.getBuiltinLlmStatus(),
      window.voiceAPI.listBuiltinLlmModels()
    ]);
    setBuiltinLlmStatus(status);
    setBuiltinLlmModels(models);

    if (settingsRef.current && !settingsRef.current.builtinLlmModelPath) {
      const firstInstalled = models.find((m) => m.installed && m.filePath);
      if (firstInstalled?.filePath) {
        const next = { ...settingsRef.current, builtinLlmModelPath: firstInstalled.filePath };
        setSettings(next);
        settingsRef.current = next;
        void window.voiceAPI.saveSettings(next);
      }
    }
  }, []);

  // Initial boot
  useEffect(() => {
    let unsubProgress: (() => void) | null = null;
    let unsubLlmProgress: (() => void) | null = null;
    let unsubLanSync: (() => void) | null = null;

    async function init() {
      const loaded = await window.voiceAPI.loadSettings();
      setSettings(loaded);
      settingsRef.current = loaded;

      const [status, models, existingSessions, existingBooks, llmStatus, llmModels] =
        await Promise.all([
          window.voiceAPI.getWhisperStatus(),
          window.voiceAPI.listWhisperModels(),
          window.voiceAPI.listSessions(),
          window.voiceAPI.listBooks(),
          window.voiceAPI.getBuiltinLlmStatus(),
          window.voiceAPI.listBuiltinLlmModels()
        ]);

      setWhisperStatus(status);
      setWhisperModels(models);
      setSessions(existingSessions);
      setBooks(existingBooks);
      booksRef.current = existingBooks;
      setBuiltinLlmStatus(llmStatus);
      setBuiltinLlmModels(llmModels);

      if (!loaded.builtinLlmModelPath) {
        const firstLlm = llmModels.find((m) => m.installed && m.filePath);
        if (firstLlm?.filePath) {
          const updatedLlm = { ...loaded, builtinLlmModelPath: firstLlm.filePath };
          setSettings(updatedLlm);
          settingsRef.current = updatedLlm;
          await window.voiceAPI.saveSettings(updatedLlm);
        }
      }

      const scenarioBooks = existingBooks.filter((b) => (b.scenarioId || 'novel') === loaded.scenarioId);
      const preferredBookId =
        loaded.activeBookByScenario?.[loaded.scenarioId] || loaded.activeBookId;
      let resolvedBook =
        scenarioBooks.find((b) => b.id === preferredBookId) || scenarioBooks[0];

      if (!resolvedBook) {
        const ui = getScenarioUIConfig(loaded.scenarioId);
        const now = Date.now();
        const created: BookProject = {
          id: `book_${loaded.scenarioId}_${now}`,
          scenarioId: loaded.scenarioId,
          name: `默认${ui.collectionUnit}`,
          createdAt: now,
          updatedAt: now,
          volumes: [
            {
              id: `vol_${loaded.scenarioId}_${now}`,
              name: ui.defaultVolumeName,
              createdAt: now
            }
          ],
          storyBible: createEmptyStoryBible()
        };
        const nextAllBooks = await window.voiceAPI.saveBook(created);
        setBooks(nextAllBooks);
        booksRef.current = nextAllBooks;
        resolvedBook = created;
      }

      const resolvedBookId = resolvedBook.id;
      setActiveBookId(resolvedBookId);
      activeBookIdRef.current = resolvedBookId;

      // Auto-pick first installed whisper model if needed
      if (!loaded.whisperModelPath) {
        const firstInstalled = models.find((m) => m.installed && m.filePath);
        if (firstInstalled?.filePath) {
          const updated = { ...loaded, whisperModelPath: firstInstalled.filePath };
          setSettings(updated);
          settingsRef.current = updated;
          await window.voiceAPI.saveSettings(updated);
        }
      }

      // Restore most recent session belonging to active book
      const bookSessions = existingSessions.filter(
        (s) => (s.bookId || 'book_default') === resolvedBookId
      );
      const targetSessionSummary = bookSessions[0];
      if (targetSessionSummary) {
        const latest = await window.voiceAPI.loadSession(targetSessionSummary.id);
        if (latest) {
          setSession(latest);
          sessionRef.current = latest;
          setLastSavedAt(latest.updatedAt);
        }
      } else {
        const fresh = createBlankSession(
          loaded.language,
          resolvedBookId,
          resolvedBook.name,
          1,
          resolvedBook.volumes[0]?.id || 'vol_default',
          loaded.scenarioId
        );
        const saved = await window.voiceAPI.saveSession(fresh);
        setSession(saved);
        sessionRef.current = saved;
        setLastSavedAt(saved.updatedAt);
        await refreshSessionsList();
      }

      void refreshOllama(loaded.ollamaBaseUrl);

      unsubProgress = window.voiceAPI.onWhisperDownloadProgress((ev) => {
        setDownloadProgress(ev);
        if (ev.status === 'done') {
          void refreshWhisperModels();
          showToast('Whisper 模型下载完成');
        }
      });

      unsubLlmProgress = window.voiceAPI.onLlmDownloadProgress((ev) => {
        setLlmDownloadProgress(ev);
        if (ev.status === 'done') {
          void refreshBuiltinLlmModels();
          showToast('内置 GGUF 大模型下载完成');
        }
      });

      unsubLanSync = window.voiceAPI.onLanSyncDataChanged(() => {
        void (async () => {
          const [latestBooks, latestSessions] = await Promise.all([
            window.voiceAPI.listBooks(),
            window.voiceAPI.listSessions()
          ]);
          setBooks(latestBooks);
          booksRef.current = latestBooks;
          setSessions(latestSessions);

          const currentId = sessionRef.current?.id;
          if (currentId) {
            const reloaded = await window.voiceAPI.loadSession(currentId);
            if (reloaded && reloaded.updatedAt >= (sessionRef.current?.updatedAt || 0)) {
              if (saveTimerRef.current) {
                window.clearTimeout(saveTimerRef.current);
                saveTimerRef.current = null;
              }
              setSession(reloaded);
              sessionRef.current = reloaded;
              setLastSavedAt(reloaded.updatedAt);
            }
          }
          showToast('已同步来自灵读的最新数据');
        })();
      });
    }

    void init();

    return () => {
      if (unsubProgress) unsubProgress();
      if (unsubLlmProgress) unsubLlmProgress();
      if (unsubLanSync) unsubLanSync();
      void recorderRef.current?.stop();
    };
  }, [refreshBuiltinLlmModels, refreshOllama, refreshWhisperModels, showToast]);

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecording || isPaused) return;
    const id = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording, isPaused]);

  const handleCursorPositionChange = useCallback((pos: number | null) => {
    cursorPositionRef.current = pos;
    setCursorPosition(pos);
  }, []);

  const switchToScenarioWorkspace = useCallback(
    async (nextScenarioId: ScenarioId, nextSettings: AppSettings) => {
      await persistSessionNow();

      const ui = getScenarioUIConfig(nextScenarioId);
      let allBooks = booksRef.current;
      const scenarioBooks = allBooks.filter((b) => (b.scenarioId || 'novel') === nextScenarioId);
      const preferredBookId = nextSettings.activeBookByScenario?.[nextScenarioId];
      let targetBook =
        scenarioBooks.find((b) => b.id === preferredBookId) || scenarioBooks[0] || null;

      if (!targetBook) {
        const now = Date.now();
        const created: BookProject = {
          id: `book_${nextScenarioId}_${now}_${Math.random().toString(36).slice(2, 5)}`,
          scenarioId: nextScenarioId,
          name: `默认${ui.collectionUnit}`,
          createdAt: now,
          updatedAt: now,
          volumes: [
            {
              id: `vol_${nextScenarioId}_${now}`,
              name: ui.defaultVolumeName,
              createdAt: now
            }
          ],
          storyBible: createEmptyStoryBible()
        };
        allBooks = await window.voiceAPI.saveBook(created);
        setBooks(allBooks);
        booksRef.current = allBooks;
        targetBook = created;
      }

      setActiveBookId(targetBook.id);
      activeBookIdRef.current = targetBook.id;

      const updatedSettings: AppSettings = {
        ...nextSettings,
        activeBookId: targetBook.id,
        activeBookByScenario: {
          ...(nextSettings.activeBookByScenario || {}),
          [nextScenarioId]: targetBook.id
        }
      };
      setSettings(updatedSettings);
      settingsRef.current = updatedSettings;
      void window.voiceAPI.saveSettings(updatedSettings);

      const allSessions = await window.voiceAPI.listSessions();
      setSessions(allSessions);
      const bookSessions = allSessions.filter((s) => (s.bookId || 'book_default') === targetBook!.id);

      if (bookSessions.length > 0) {
        const loaded = await window.voiceAPI.loadSession(bookSessions[0].id);
        if (loaded) {
          setSession(loaded);
          sessionRef.current = loaded;
          setLastSavedAt(loaded.updatedAt);
          handleCursorPositionChange(null);
          return;
        }
      }

      const fresh = createBlankSession(
        updatedSettings.language,
        targetBook.id,
        targetBook.name,
        1,
        targetBook.volumes[0]?.id || 'vol_default',
        nextScenarioId
      );
      const saved = await window.voiceAPI.saveSession(fresh);
      setSession(saved);
      sessionRef.current = saved;
      setLastSavedAt(saved.updatedAt);
      handleCursorPositionChange(null);
      await refreshSessionsList();
    },
    [handleCursorPositionChange, persistSessionNow, refreshSessionsList]
  );

  const handleUpdateSettings = useCallback(
    (next: AppSettings) => {
      const prevScenario = settingsRef.current?.scenarioId;
      setSettings(next);
      settingsRef.current = next;
      void window.voiceAPI.saveSettings(next);
      recorderRef.current?.updateOptions({
        vadThreshold: next.vadThreshold,
        vadSilenceMs: next.vadSilenceMs,
        maxChunkMs: next.maxChunkMs
      });

      // Auto-adapt right-panel tab if current tab is hidden in the newly selected scenario
      const ui = getScenarioUIConfig(next.scenarioId);
      setViewMode((curr) => {
        if (curr === 'story' && !ui.showStoryTab) return 'polished';
        if (curr === 'minutes' && !ui.showMinutesTab) return 'polished';
        return curr;
      });

      if (prevScenario && prevScenario !== next.scenarioId) {
        void switchToScenarioWorkspace(next.scenarioId, next);
      }
    },
    [switchToScenarioWorkspace]
  );

  const applySegmentTextToDocument = useCallback(
    (
      segmentId: string,
      patch: Partial<TranscriptSegment>,
      textToInsert?: string,
      targetSessionId?: string
    ) => {
      // Cross-chapter safety: if user switched chapters while a chunk was transcribing/polishing,
      // write the finished text directly back into the original chapter on disk instead of polluting the new one!
      if (targetSessionId && targetSessionId !== sessionRef.current.id) {
        void (async () => {
          const orig = await window.voiceAPI.loadSession(targetSessionId);
          if (!orig) return;
          const nextSegments = orig.segments.map((seg) =>
            seg.id === segmentId ? { ...seg, ...patch } : seg
          );
          let nextFullText = orig.fullText || '';
          if (textToInsert && textToInsert.trim()) {
            const cleanInsert = textToInsert.trim();
            nextFullText = nextFullText ? `${nextFullText.trimEnd()}\n${cleanInsert}` : cleanInsert;
          }
          await window.voiceAPI.saveSession({
            ...orig,
            segments: nextSegments,
            fullText: nextFullText
          });
          await refreshSessionsList();
        })();
        return;
      }

      updateSession((prev) => {
        const nextSegments = prev.segments.map((seg) =>
          seg.id === segmentId ? { ...seg, ...patch } : seg
        );

        let nextFullText = prev.fullText;
        let nextManuallyEdited = prev.isManuallyEdited;

        if (textToInsert && textToInsert.trim()) {
          const cleanInsert = textToInsert.trim();
          const pos = cursorPositionRef.current;

          if (pos !== null && pos >= 0 && pos < prev.fullText.length) {
            // Insert precisely at the user's cursor position in the chapter
            const before = prev.fullText.slice(0, pos);
            const after = prev.fullText.slice(pos);
            nextFullText = `${before}${cleanInsert}${after}`;
            nextManuallyEdited = true;
            const newPos = pos + cleanInsert.length;
            cursorPositionRef.current = newPos;
            setCursorPosition(newPos);
            window.requestAnimationFrame(() => {
              const el = editorTextareaRef.current;
              if (el && document.activeElement !== el) {
                el.setSelectionRange(newPos, newPos);
              }
            });
          } else {
            // Append cleanly at the end of the chapter
            nextFullText = prev.fullText
              ? `${prev.fullText.trimEnd()}\n${cleanInsert}`
              : cleanInsert;
            const endPos = nextFullText.length;
            if (pos !== null) {
              cursorPositionRef.current = endPos;
              setCursorPosition(endPos);
            }
          }
        }

        return {
          ...prev,
          segments: nextSegments,
          fullText: nextFullText,
          isManuallyEdited: nextManuallyEdited
        };
      }, true);
    },
    [refreshSessionsList, updateSession]
  );

  const updatePendingCount = useCallback(() => {
    const activeWhisper = processingRef.current ? 1 : 0;
    const activePolish = polishingRef.current ? 1 : 0;
    setPendingCount(
      queueRef.current.length + polishQueueRef.current.length + activeWhisper + activePolish
    );
  }, []);

  const mergeStoryExtraction = useCallback(
    (
      result: {
        newCharacters: Array<{
          name: string;
          notes: string;
          traits?: string;
          relation?: string;
          action?: string;
        }>;
        characterUpdates?: Array<{
          name: string;
          traits?: string;
          relation?: string;
          action: string;
        }>;
        newTerms: string[];
        newWorldEntries?: Array<{
          name: string;
          category: WorldEntryCategory;
          description: string;
        }>;
        plotSummary: string;
      },
      segmentIndex?: number
    ) => {
      const currentBook = getActiveBook();
      const bible = currentBook?.storyBible || createEmptyStoryBible();
      const currSession = sessionRef.current;
      const chapterTitle = currSession.title || '当前章节';
      const now = Date.now();

      const updatedChars: StoryCharacter[] = bible.characters.map((c) => ({
        ...c,
        history: [...(c.history || [])]
      }));

      const charByName = new Map<string, StoryCharacter>();
      for (const c of updatedChars) {
        if (c.name.trim()) charByName.set(c.name.trim(), c);
      }

      const mentionedIds = new Set<string>(currSession.chapterCharacterIds || []);

      const applyTraitAndAction = (
        target: StoryCharacter,
        traits?: string,
        action?: string,
        relation?: string
      ) => {
        if (relation && relation.trim() && target.role !== 'protagonist' && !target.relationToProtagonist?.trim()) {
          target.relationToProtagonist = relation.trim();
        }
        if (traits && traits.trim()) {
          const existingTraits = (target.traits || '')
            .split(/[,，、\s]+/)
            .map((t) => t.trim())
            .filter(Boolean);
          const incoming = traits
            .split(/[,，、\s]+/)
            .map((t) => t.trim())
            .filter(Boolean);
          for (const t of incoming) {
            if (!existingTraits.includes(t)) existingTraits.push(t);
          }
          target.traits = existingTraits.slice(0, 10).join('、');
        }
        if (action && action.trim()) {
          const cleanAction = action.trim();
          const alreadyLogged = (target.history || []).some(
            (h) => h.chapterId === currSession.id && h.action === cleanAction
          );
          if (!alreadyLogged) {
            target.history = [
              ...(target.history || []),
              {
                id: `log_${now}_${Math.random().toString(36).slice(2, 6)}`,
                chapterId: currSession.id,
                chapterTitle,
                createdAt: now,
                action: cleanAction
              }
            ];
          }
        }
      };

      // 1. Add newly discovered characters
      for (const nc of result.newCharacters || []) {
        const name = nc.name.trim();
        if (!name) continue;
        let target = charByName.get(name);
        if (!target) {
          target = {
            id: `ch_${now}_${Math.random().toString(36).slice(2, 6)}`,
            name,
            role: 'supporting',
            relationToProtagonist: (nc.relation || '').trim(),
            aliases: '',
            traits: '',
            notes: (nc.notes || '').trim(),
            history: []
          };
          updatedChars.push(target);
          charByName.set(name, target);
        }
        applyTraitAndAction(target, nc.traits, nc.action, nc.relation);
        mentionedIds.add(target.id);
      }

      // 2. Apply character updates (traits, relation & what they did in this chapter)
      for (const upd of result.characterUpdates || []) {
        const name = upd.name.trim();
        if (!name) continue;
        let target = charByName.get(name);
        if (!target) {
          target = {
            id: `ch_${now}_${Math.random().toString(36).slice(2, 6)}`,
            name,
            role: 'supporting',
            relationToProtagonist: (upd.relation || '').trim(),
            aliases: '',
            traits: '',
            notes: '',
            history: []
          };
          updatedChars.push(target);
          charByName.set(name, target);
        }
        applyTraitAndAction(target, upd.traits, upd.action, upd.relation);
        mentionedIds.add(target.id);
      }

      // 3. Merge new world entries (place/faction/item/system) & terms
      const updatedWorldEntries: WorldEntry[] = [...(bible.worldEntries || [])];
      const worldByName = new Map<string, WorldEntry>();
      for (const w of updatedWorldEntries) {
        if (w.name.trim()) worldByName.set(w.name.trim(), w);
      }
      const mentionedWorldIds = new Set<string>(currSession.chapterWorldEntryIds || []);

      for (const nw of result.newWorldEntries || []) {
        const wName = nw.name.trim();
        if (!wName) continue;
        let existing = worldByName.get(wName);
        if (!existing) {
          existing = {
            id: `we_${now}_${Math.random().toString(36).slice(2, 6)}`,
            name: wName,
            category: nw.category || 'place',
            aliases: '',
            description: (nw.description || '').trim()
          };
          updatedWorldEntries.unshift(existing);
          worldByName.set(wName, existing);
        } else if (!existing.description && nw.description?.trim()) {
          existing.description = nw.description.trim();
        }
        mentionedWorldIds.add(existing.id);
      }

      const existingTerms = (bible.glossary || '')
        .split(/[\n,，、;；]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const termSet = new Set(existingTerms);
      const addedTerms = (result.newTerms || [])
        .map((t) => t.trim())
        .filter((t) => t && !termSet.has(t));
      const nextGlossary =
        addedTerms.length > 0 ? [...existingTerms, ...addedTerms].join('、') : bible.glossary;

      if (
        addedTerms.length > 0 ||
        mentionedIds.size !== (currSession.chapterCharacterIds || []).length ||
        mentionedWorldIds.size !== (currSession.chapterWorldEntryIds || []).length
      ) {
        updateSession((prev) => {
          const prevPlaces = (prev.chapterPlaces || '')
            .split(/[\n,，、;；]+/)
            .map((t) => t.trim())
            .filter(Boolean);
          const placeSet = new Set(prevPlaces);
          const newPlacesForChapter = addedTerms.filter((t) => !placeSet.has(t));
          return {
            ...prev,
            chapterCharacterIds: Array.from(mentionedIds),
            chapterWorldEntryIds: Array.from(mentionedWorldIds),
            chapterPlaces:
              newPlacesForChapter.length > 0
                ? [...prevPlaces, ...newPlacesForChapter].join('、')
                : prev.chapterPlaces
          };
        }, true);
      }

      const nextPlotEvents = result.plotSummary.trim()
        ? [
            ...bible.plotEvents,
            {
              id: `ev_${now}_${Math.random().toString(36).slice(2, 6)}`,
              createdAt: now,
              segmentIndex,
              summary: `[${chapterTitle}] ${result.plotSummary.trim()}`
            }
          ]
        : bible.plotEvents;

      updateActiveBookStoryBible({
        ...bible,
        characters: updatedChars,
        worldEntries: updatedWorldEntries,
        glossary: nextGlossary,
        plotEvents: nextPlotEvents
      });
    },
    [getActiveBook, updateActiveBookStoryBible, updateSession]
  );

  const isAiConfigured = useCallback((s: AppSettings | null): boolean => {
    if (!s || !s.ollamaEnabled) return false;
    if ((s.aiProvider || 'builtin') === 'builtin') {
      return Boolean(s.builtinLlmModelPath);
    }
    return Boolean(s.ollamaModel);
  }, []);

  const runOllamaPolishForSegment = useCallback(
    async (
      segmentId: string,
      rawText: string,
      appendOnFinish: boolean,
      targetSessionId?: string
    ) => {
      const currSettings = settingsRef.current;
      if (!isAiConfigured(currSettings) || !currSettings) {
        applySegmentTextToDocument(
          segmentId,
          { status: 'raw-only', polishedText: rawText, error: undefined },
          appendOnFinish ? rawText : undefined,
          targetSessionId
        );
        return;
      }

      applySegmentTextToDocument(segmentId, { status: 'polishing', error: undefined }, undefined, targetSessionId);

      try {
        const preset = getScenarioPreset(currSettings.scenarioId);
        const activeStoryBible = getActiveBook()?.storyBible;
        const glossaryContext = buildOllamaGlossaryContext(
          activeStoryBible,
          sessionRef.current.chapterCharacterIds,
          sessionRef.current.chapterPlaces,
          sessionRef.current.chapterWorldEntryIds
        );
        const res = await window.voiceAPI.polishText({
          provider: currSettings.aiProvider || 'builtin',
          builtinModelPath: currSettings.builtinLlmModelPath,
          threads: currSettings.whisperThreads,
          enableThinking: Boolean(currSettings.enableThinking),
          baseUrl: currSettings.ollamaBaseUrl,
          model: currSettings.ollamaModel,
          text: rawText,
          systemPrompt: currSettings.ollamaPrompt,
          glossaryContext,
          temperature: preset.temperature
        });

        applySegmentTextToDocument(
          segmentId,
          {
            status: 'done',
            polishedText: res.text,
            polishMs: res.elapsedMs,
            error: undefined
          },
          appendOnFinish ? res.text : undefined,
          targetSessionId
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // Fallback to raw text so nothing is lost even if AI fails
        applySegmentTextToDocument(
          segmentId,
          {
            status: 'raw-only',
            polishedText: rawText,
            error: `AI 修正失败，已保留原文 (${msg})`
          },
          appendOnFinish ? rawText : undefined,
          targetSessionId
        );
      }
    },
    [applySegmentTextToDocument, getActiveBook, isAiConfigured]
  );

  const processPolishQueue = useCallback(async () => {
    if (polishingRef.current) return;
    polishingRef.current = true;
    updatePendingCount();

    try {
      while (polishQueueRef.current.length > 0) {
        const task = polishQueueRef.current.shift()!;
        updatePendingCount();
        await runOllamaPolishForSegment(
          task.segmentId,
          task.rawText,
          task.appendOnFinish,
          task.sessionId
        );
      }
    } finally {
      polishingRef.current = false;
      updatePendingCount();
    }
  }, [runOllamaPolishForSegment, updatePendingCount]);

  const enqueuePolish = useCallback(
    (segmentId: string, rawText: string, appendOnFinish: boolean, targetSessionId?: string) => {
      polishQueueRef.current.push({
        sessionId: targetSessionId || sessionRef.current.id,
        segmentId,
        rawText,
        appendOnFinish
      });
      updatePendingCount();
      void processPolishQueue();
    },
    [processPolishQueue, updatePendingCount]
  );

  const isLikelyIncompleteSentence = useCallback((text: string): boolean => {
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (/[。！？!?…\.”’"」』）】]$/.test(trimmed)) return false;
    return true;
  }, []);

  const joinRawVoiceTexts = useCallback((prev: string, next: string): string => {
    const a = prev.trim();
    const b = next.trim();
    if (!a) return b;
    if (!b) return a;
    if (/[A-Za-z0-9]$/.test(a) && /^[A-Za-z0-9]/.test(b)) {
      return `${a} ${b}`;
    }
    return `${a}${b}`;
  }, []);

  const flushBufferedSegment = useCallback(() => {
    if (bufferFlushTimerRef.current) {
      window.clearTimeout(bufferFlushTimerRef.current);
      bufferFlushTimerRef.current = null;
    }
    const buf = bufferedSegRef.current;
    if (!buf) return;
    bufferedSegRef.current = null;

    if (!buf.rawText.trim()) return;
    if (buf.sessionId === sessionRef.current.id) {
      const exists = sessionRef.current.segments.some((s) => s.id === buf.segmentId);
      if (!exists) return;
    }

    const currSettings = settingsRef.current;
    const willPolish = isAiConfigured(currSettings);
    applySegmentTextToDocument(
      buf.segmentId,
      {
        rawText: buf.rawText,
        status: willPolish ? 'polishing' : 'raw-only',
        polishedText: willPolish ? '' : buf.rawText
      },
      willPolish ? undefined : buf.rawText,
      buf.sessionId
    );
    if (willPolish) {
      enqueuePolish(buf.segmentId, buf.rawText, true, buf.sessionId);
    }
  }, [applySegmentTextToDocument, enqueuePolish, isAiConfigured]);

  const processQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    updatePendingCount();

    try {
      while (queueRef.current.length > 0) {
        const item = queueRef.current.shift()!;
        updatePendingCount();
        const currSettings = settingsRef.current;

        if (!currSettings || !currSettings.whisperModelPath) {
          applySegmentTextToDocument(item.segmentId, {
            status: 'error',
            error: '未选择 Whisper 语音模型'
          });
          continue;
        }

        try {
          const basePrompt = buildWhisperHotwordPrompt(
            getActiveBook()?.storyBible,
            sessionRef.current.chapterCharacterIds,
            sessionRef.current.chapterPlaces,
            sessionRef.current.chapterWorldEntryIds
          );
          const activeWake = getEffectiveWakeWord(currSettings.wakeWord);
          const initialPrompt = voiceControlActiveRef.current
            ? [basePrompt, `语音唤醒词：${activeWake}。`].filter(Boolean).join(' ')
            : basePrompt;
          const result = await window.voiceAPI.transcribeChunk({
            wavBytes: item.wavBytes,
            modelPath: currSettings.whisperModelPath,
            language: currSettings.language,
            threads: currSettings.whisperThreads,
            initialPrompt
          });

          const rawText = result.text.trim();
          if (!rawText) {
            if (!item.commandOnly) {
              // Remove empty noise segments automatically
              updateSession((prev) => {
                const filtered = prev.segments.filter((s) => s.id !== item.segmentId);
                return {
                  ...prev,
                  segments: filtered,
                  fullText: prev.isManuallyEdited
                    ? prev.fullText
                    : buildFullTextFromSegments(filtered)
                };
              });
            }
            continue;
          }

          // Check custom wake-word voice control ONLY when voice control switch is ON
          if (voiceControlActiveRef.current) {
            const magicBody = extractMagicCommandBody(
              rawText,
              currSettings.wakeWord,
              currSettings.wakeWordAliases
            );
            if (magicBody) {
              if (!item.commandOnly) {
                updateSession((prev) => ({
                  ...prev,
                  segments: prev.segments.filter((s) => s.id !== item.segmentId)
                }));
              }
              let intent = parseVoiceCommandFast(magicBody);
              if (!intent && isAiConfigured(currSettings)) {
                showToast(`🪄 ${activeWake}正在理解指令...`);
                intent = await window.voiceAPI.parseVoiceCommandWithAi({
                  provider: currSettings.aiProvider || 'builtin',
                  builtinModelPath: currSettings.builtinLlmModelPath,
                  threads: currSettings.whisperThreads,
                  baseUrl: currSettings.ollamaBaseUrl,
                  model: currSettings.ollamaModel,
                  utterance: magicBody
                });
              }
              if (intent) {
                void executeVoiceCommandRef.current(intent);
              } else if (!item.commandOnly) {
                showToast(`🪄 ${activeWake}未识别为系统指令：「${magicBody}」`);
              }
              continue;
            }
          }

          // In standby command-only mode, silently ignore any non-command speech
          if (item.commandOnly) {
            continue;
          }

          // Stitch onto an active buffered incomplete segment if present (same chapter only)
          const existingBuf = bufferedSegRef.current;
          const sameChapter = item.sessionId === sessionRef.current.id;
          const canStitch =
            sameChapter &&
            existingBuf &&
            existingBuf.sessionId === item.sessionId &&
            sessionRef.current.segments.some((s) => s.id === existingBuf.segmentId);

          let targetSegId = item.segmentId;
          let combinedRaw = rawText;

          if (canStitch && existingBuf) {
            targetSegId = existingBuf.segmentId;
            combinedRaw = joinRawVoiceTexts(existingBuf.rawText, rawText);
            updateSession((prev) => ({
              ...prev,
              segments: prev.segments
                .filter((s) => s.id !== item.segmentId)
                .map((s) =>
                  s.id === targetSegId
                    ? {
                        ...s,
                        rawText: combinedRaw,
                        durationMs: s.durationMs + item.durationMs,
                        transcribeMs: (s.transcribeMs || 0) + result.elapsedMs
                      }
                    : s
                )
            }));
          }

          const batchMode = Boolean(currSettings.batchPolishOnStop);
          const activelyRecording = sameChapter && isRecordingRef.current && !isPausedRef.current;
          const shouldHoldInBuffer =
            activelyRecording &&
            (batchMode || (isLikelyIncompleteSentence(combinedRaw) && combinedRaw.length < 180));

          if (shouldHoldInBuffer) {
            bufferedSegRef.current = {
              sessionId: item.sessionId,
              segmentId: targetSegId,
              rawText: combinedRaw
            };
            applySegmentTextToDocument(
              targetSegId,
              {
                rawText: combinedRaw,
                transcribeMs: canStitch ? undefined : result.elapsedMs,
                status: 'buffering',
                polishedText: ''
              },
              undefined,
              item.sessionId
            );
            if (bufferFlushTimerRef.current) {
              window.clearTimeout(bufferFlushTimerRef.current);
              bufferFlushTimerRef.current = null;
            }
            // In real-time mode, auto-flush after 4.5s of no new chunks so nothing gets stuck
            if (!batchMode) {
              bufferFlushTimerRef.current = window.setTimeout(() => {
                flushBufferedSegment();
              }, 4500);
            }
            continue;
          }

          // Otherwise flush immediately (clear any previous buffer pointer)
          bufferedSegRef.current = null;
          if (bufferFlushTimerRef.current) {
            window.clearTimeout(bufferFlushTimerRef.current);
            bufferFlushTimerRef.current = null;
          }

          const willPolish = isAiConfigured(currSettings);
          applySegmentTextToDocument(
            targetSegId,
            {
              rawText: combinedRaw,
              transcribeMs: canStitch ? undefined : result.elapsedMs,
              status: willPolish ? 'polishing' : 'raw-only',
              polishedText: willPolish ? '' : combinedRaw
            },
            willPolish ? undefined : combinedRaw,
            item.sessionId
          );

          if (willPolish) {
            enqueuePolish(targetSegId, combinedRaw, true, item.sessionId);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          applySegmentTextToDocument(
            item.segmentId,
            {
              status: 'error',
              error: `转写失败: ${msg}`
            },
            undefined,
            item.sessionId
          );
        }
      }
    } finally {
      processingRef.current = false;
      updatePendingCount();
      if ((!isRecordingRef.current || isPausedRef.current) && queueRef.current.length === 0) {
        flushBufferedSegment();
      }
    }
  }, [
    applySegmentTextToDocument,
    enqueuePolish,
    flushBufferedSegment,
    getActiveBook,
    isAiConfigured,
    isLikelyIncompleteSentence,
    joinRawVoiceTexts,
    updatePendingCount,
    updateSession
  ]);

  const handleChunkCaptured = useCallback(
    (wavBytes: Uint8Array, durationMs: number) => {
      const isDictating = isRecordingRef.current && !isPausedRef.current;

      // Standby command-only mode: do not create cards or write to document
      if (!isDictating) {
        if (!voiceControlActiveRef.current) return;
        const pendingStandby = queueRef.current.filter((q) => q.commandOnly).length;
        if (pendingStandby >= 2) return;
        queueRef.current.push({
          sessionId: sessionRef.current.id,
          segmentId: '__standby__',
          wavBytes,
          durationMs,
          commandOnly: true
        });
        void processQueue();
        return;
      }

      const segId = `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      updateSession((prev) => {
        const nextIndex = (prev.segments[prev.segments.length - 1]?.index || 0) + 1;
        const newSeg: TranscriptSegment = {
          id: segId,
          index: nextIndex,
          createdAt: Date.now(),
          durationMs,
          rawText: '',
          polishedText: '',
          status: 'transcribing'
        };
        return {
          ...prev,
          segments: [...prev.segments, newSeg]
        };
      });

      queueRef.current.push({
        sessionId: sessionRef.current.id,
        segmentId: segId,
        wavBytes,
        durationMs,
        commandOnly: false
      });
      setPendingCount(queueRef.current.length);
      void processQueue();
    },
    [processQueue, updateSession]
  );

  const ensureRecorderStarted = async (): Promise<boolean> => {
    if (!settings) return false;
    if (!whisperStatus?.ready) {
      showToast('缺少 whisper-cli.exe 引擎，请检查 resources/whisper 目录');
      return false;
    }
    if (!settings.whisperModelPath) {
      showToast('请先在设置中下载或选择一个 Whisper 语音模型');
      setSettingsInitialTab('whisper');
      setSettingsOpen(true);
      return false;
    }
    if (recorderRef.current) {
      recorderRef.current.setPaused(false);
      return true;
    }
    try {
      const recorder = new StreamingRecorder({
        vadThreshold: settings.vadThreshold,
        vadSilenceMs: settings.vadSilenceMs,
        maxChunkMs: settings.maxChunkMs,
        onLevel: (level, speaking) => {
          if (isRecordingRef.current && !isPausedRef.current) {
            setAudioLevel(level);
            setIsSpeaking(speaking);
          } else {
            setAudioLevel(0);
            setIsSpeaking(false);
          }
        },
        onChunk: handleChunkCaptured
      });
      await recorder.start();
      recorderRef.current = recorder;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`无法启动麦克风: ${msg}`);
      return false;
    }
  };

  const handleSetVoiceControl = async (enabled: boolean) => {
    if (enabled) {
      const ok = await ensureRecorderStarted();
      if (!ok) return;
      voiceControlActiveRef.current = true;
      setVoiceControlActive(true);
      const wake = getEffectiveWakeWord(settingsRef.current?.wakeWord);
      showToast(`🪄 ${wake}已开启待命！可直接喊“${wake}，开始录音 / 朗读 / 换主题…”`);
    } else {
      voiceControlActiveRef.current = false;
      setVoiceControlActive(false);
      if (!isRecordingRef.current) {
        await recorderRef.current?.stop();
        recorderRef.current = null;
        setAudioLevel(0);
        setIsSpeaking(false);
      } else if (isPausedRef.current) {
        recorderRef.current?.setPaused(true);
      }
      const wake = getEffectiveWakeWord(settingsRef.current?.wakeWord);
      showToast(`🪄 ${wake}语音控制已关闭`);
    }
  };

  const handleStartRecording = async () => {
    const ok = await ensureRecorderStarted();
    if (!ok) return;
    isRecordingRef.current = true;
    isPausedRef.current = false;
    setIsRecording(true);
    setIsPaused(false);
  };

  const handleTogglePause = () => {
    if (!recorderRef.current) return;
    const nextPaused = !isPaused;
    isPausedRef.current = nextPaused;
    // Keep mic listening in standby if Magic XiaoLing voice control is active
    if (nextPaused && !voiceControlActiveRef.current) {
      recorderRef.current.setPaused(true);
    } else if (!nextPaused) {
      recorderRef.current.setPaused(false);
    }
    setIsPaused(nextPaused);
    if (nextPaused && queueRef.current.length === 0 && !processingRef.current) {
      flushBufferedSegment();
    }
  };

  const handleStopRecording = async () => {
    isRecordingRef.current = false;
    isPausedRef.current = false;
    setIsRecording(false);
    setIsPaused(false);
    setAudioLevel(0);
    setIsSpeaking(false);
    // Keep mic alive in silent standby if Magic XiaoLing voice control is still ON
    if (!voiceControlActiveRef.current) {
      await recorderRef.current?.stop();
      recorderRef.current = null;
    }
    if (queueRef.current.length === 0 && !processingRef.current) {
      flushBufferedSegment();
    }
  };

  const handleForceCut = () => {
    recorderRef.current?.forceFlush();
    if (queueRef.current.length === 0 && !processingRef.current) {
      flushBufferedSegment();
    }
  };

  const handleDownloadModel = async (modelId: string) => {
    if (!settings) return;
    try {
      const savedPath = await window.voiceAPI.downloadWhisperModel({
        modelId,
        mirror: settings.modelDownloadMirror
      });
      const next = { ...settings, whisperModelPath: savedPath };
      handleUpdateSettings(next);
      await refreshWhisperModels();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`模型下载失败: ${msg}`);
    }
  };

  const handlePickModelFile = async () => {
    if (!settings) return;
    const picked = await window.voiceAPI.pickWhisperModelFile();
    if (picked) {
      handleUpdateSettings({ ...settings, whisperModelPath: picked });
      showToast('已选择本地 Whisper 模型');
    }
  };

  const handleDownloadLlmModel = async (modelId: string) => {
    if (!settings) return;
    try {
      const savedPath = await window.voiceAPI.downloadBuiltinLlmModel({
        modelId,
        mirror: settings.modelDownloadMirror
      });
      const next: AppSettings = {
        ...settings,
        aiProvider: 'builtin',
        builtinLlmModelPath: savedPath
      };
      handleUpdateSettings(next);
      await refreshBuiltinLlmModels();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`内置模型下载失败: ${msg}`);
    }
  };

  const handlePickLlmModelFile = async () => {
    if (!settings) return;
    const picked = await window.voiceAPI.pickLlmModelFile();
    if (picked) {
      handleUpdateSettings({
        ...settings,
        aiProvider: 'builtin',
        builtinLlmModelPath: picked
      });
      showToast('已选用本地 GGUF 模型');
    }
  };

  const handleRetryPolish = (segmentId: string) => {
    const seg = sessionRef.current.segments.find((s) => s.id === segmentId);
    if (!seg || !seg.rawText) return;
    enqueuePolish(segmentId, seg.rawText, false);
  };

  const handleWhisperTranscribeSegment = async (segmentId: string, filePath: string) => {
    const currSettings = settingsRef.current;
    if (!currSettings) return;
    if (!currSettings.whisperModelPath) {
      showToast('请先在设置中下载或选择本地 Whisper 模型');
      return;
    }
    updateSession((prev) => ({
      ...prev,
      segments: prev.segments.map((s) =>
        s.id === segmentId ? { ...s, status: 'transcribing', error: undefined } : s
      )
    }));
    try {
      const initialPrompt = buildWhisperHotwordPrompt(
        getActiveBook()?.storyBible,
        sessionRef.current.chapterCharacterIds,
        sessionRef.current.chapterPlaces,
        sessionRef.current.chapterWorldEntryIds
      );

      // Decode webm/m4a/ogg/wav via Web Audio API into 16kHz WAV chunks so whisper-cli.exe always succeeds
      let decodedChunks: Array<{ wavBytes: Uint8Array; durationMs: number }> | null = null;
      try {
        const rawBytes = await window.voiceAPI.readFileBytes(filePath);
        decodedChunks = await decodeAndChunkAudioBytes(rawBytes, {
          minChunkSec: 25,
          targetChunkSec: 35,
          maxChunkSec: 45
        });
      } catch {
        decodedChunks = null;
      }

      let text = '';
      let elapsedMs = 0;
      if (decodedChunks && decodedChunks.length > 0) {
        const parts: string[] = [];
        for (const chunk of decodedChunks) {
          const res = await window.voiceAPI.transcribeChunk({
            wavBytes: chunk.wavBytes,
            modelPath: currSettings.whisperModelPath,
            language: currSettings.language,
            threads: currSettings.whisperThreads,
            initialPrompt
          });
          elapsedMs += res.elapsedMs || 0;
          if (res.text && res.text.trim()) {
            parts.push(res.text.trim());
          }
        }
        text = parts.join('\n').trim();
      } else {
        const res = await window.voiceAPI.transcribeAudioFile({
          filePath,
          modelPath: currSettings.whisperModelPath,
          language: currSettings.language,
          threads: currSettings.whisperThreads,
          initialPrompt
        });
        text = (res.text || '').trim();
        elapsedMs = res.elapsedMs || 0;
      }

      updateSession((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        segments: prev.segments.map((s) =>
          s.id === segmentId
            ? {
                ...s,
                rawText: text || s.rawText,
                transcribeMs: elapsedMs,
                status: 'raw-only'
              }
            : s
        )
      }));
      if (text && isAiConfigured(currSettings)) {
        enqueuePolish(segmentId, text, false);
      } else {
        showToast('Whisper 精转完成');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      updateSession((prev) => ({
        ...prev,
        segments: prev.segments.map((s) =>
          s.id === segmentId ? { ...s, status: 'error', error: msg } : s
        )
      }));
      showToast(`Whisper 精转失败：${msg}`);
    }
  };

  const handleMergeWithPrevious = async (segmentId: string) => {
    const segs = sessionRef.current.segments;
    const idx = segs.findIndex((s) => s.id === segmentId);
    if (idx <= 0) return;
    const prevSeg = segs[idx - 1];
    const currSeg = segs[idx];

    const mergedRaw = joinRawVoiceTexts(
      prevSeg.rawText || prevSeg.polishedText,
      currSeg.rawText || currSeg.polishedText
    );
    if (!mergedRaw) return;

    const oldPrevOut = (prevSeg.polishedText || prevSeg.rawText || '').trim();
    const oldCurrOut = (currSeg.polishedText || currSeg.rawText || '').trim();
    const currSettings = settingsRef.current;
    const willPolish = isAiConfigured(currSettings);

    const replaceMergedInFullText = (fullText: string, replacement: string): string => {
      if (oldPrevOut && oldCurrOut) {
        const candidates = [
          `${oldPrevOut}\n${oldCurrOut}`,
          `${oldPrevOut}\n\n${oldCurrOut}`,
          `${oldPrevOut}${oldCurrOut}`
        ];
        for (const cand of candidates) {
          const at = fullText.indexOf(cand);
          if (at !== -1) {
            return `${fullText.slice(0, at)}${replacement}${fullText.slice(at + cand.length)}`;
          }
        }
      }
      return fullText;
    };

    // Merge segments immediately in UI
    updateSession((prev) => {
      const nextSegments = prev.segments
        .filter((s) => s.id !== currSeg.id)
        .map((s) =>
          s.id === prevSeg.id
            ? {
                ...s,
                rawText: mergedRaw,
                durationMs: s.durationMs + currSeg.durationMs,
                status: (willPolish ? 'polishing' : 'raw-only') as TranscriptSegment['status'],
                polishedText: willPolish ? s.polishedText : mergedRaw,
                error: undefined
              }
            : s
        );

      const nextFullText = willPolish
        ? prev.fullText
        : prev.isManuallyEdited
          ? replaceMergedInFullText(prev.fullText, mergedRaw)
          : buildFullTextFromSegments(nextSegments);

      return {
        ...prev,
        segments: nextSegments,
        fullText: nextFullText
      };
    }, true);

    if (!willPolish || !currSettings) {
      showToast('已合并两段原文');
      return;
    }

    try {
      const preset = getScenarioPreset(currSettings.scenarioId);
      const activeStoryBible = getActiveBook()?.storyBible;
      const glossaryContext = buildOllamaGlossaryContext(
        activeStoryBible,
        sessionRef.current.chapterCharacterIds,
        sessionRef.current.chapterPlaces
      );
      const res = await window.voiceAPI.polishText({
        provider: currSettings.aiProvider || 'builtin',
        builtinModelPath: currSettings.builtinLlmModelPath,
        threads: currSettings.whisperThreads,
        enableThinking: Boolean(currSettings.enableThinking),
        baseUrl: currSettings.ollamaBaseUrl,
        model: currSettings.ollamaModel,
        text: mergedRaw,
        systemPrompt: currSettings.ollamaPrompt,
        glossaryContext,
        temperature: preset.temperature
      });

      const finalText = res.text.trim() || mergedRaw;
      updateSession((prev) => {
        const nextSegments = prev.segments.map((s) =>
          s.id === prevSeg.id
            ? {
                ...s,
                polishedText: finalText,
                polishMs: res.elapsedMs,
                status: 'done' as const,
                error: undefined
              }
            : s
        );
        const replaced = replaceMergedInFullText(prev.fullText, finalText);
        return {
          ...prev,
          segments: nextSegments,
          fullText: prev.isManuallyEdited
            ? replaced
            : replaced !== prev.fullText
              ? replaced
              : buildFullTextFromSegments(nextSegments)
        };
      }, true);
      showToast('已合并上一段并重新校对完成');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      applySegmentTextToDocument(prevSeg.id, {
        status: 'raw-only',
        polishedText: mergedRaw,
        error: `合并重校失败，已保留合并原文 (${msg})`
      });
    }
  };

  const handleImportRawText = useCallback(
    (rawText: string, maxCharsPerChunk = 300) => {
      const pieces = splitLongTextIntoChunks(rawText, maxCharsPerChunk);
      if (pieces.length === 0) return;

      const currSettings = settingsRef.current;
      const shouldPolish = isAiConfigured(currSettings);
      const createdIds: Array<{ id: string; text: string }> = [];

      updateSession((prev) => {
        let nextIndex = (prev.segments[prev.segments.length - 1]?.index || 0) + 1;
        const now = Date.now();
        const added: TranscriptSegment[] = pieces.map((piece, idx) => {
          const id = `seg_txt_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
          createdIds.push({ id, text: piece });
          return {
            id,
            index: nextIndex++,
            createdAt: now + idx,
            durationMs: 0,
            rawText: piece,
            polishedText: shouldPolish ? '' : piece,
            status: shouldPolish ? 'polishing' : 'raw-only'
          };
        });

        let nextFullText = prev.fullText;
        let nextManuallyEdited = prev.isManuallyEdited;

        if (!shouldPolish) {
          const combined = pieces.join('\n');
          const pos = cursorPositionRef.current;
          if (pos !== null && pos >= 0 && pos < prev.fullText.length) {
            nextFullText = `${prev.fullText.slice(0, pos)}${combined}${prev.fullText.slice(pos)}`;
            nextManuallyEdited = true;
            const newPos = pos + combined.length;
            cursorPositionRef.current = newPos;
            setCursorPosition(newPos);
          } else {
            nextFullText = prev.fullText
              ? `${prev.fullText.trimEnd()}\n${combined}`
              : combined;
          }
        }

        return {
          ...prev,
          segments: [...prev.segments, ...added],
          fullText: nextFullText,
          isManuallyEdited: nextManuallyEdited
        };
      }, true);

      if (shouldPolish) {
        for (const item of createdIds) {
          enqueuePolish(item.id, item.text, true);
        }
        showToast(`已导入 ${pieces.length} 段文本，正在逐段通过 Ollama 修正`);
      } else {
        showToast(`已导入 ${pieces.length} 段原始文本`);
      }
    },
    [enqueuePolish, showToast, updateSession]
  );

  const handleImportAudioFiles = async () => {
    const currSettings = settingsRef.current;
    if (!currSettings) return;
    if (!whisperStatus?.ready) {
      showToast('缺少 whisper-cli.exe 引擎，请检查 resources/whisper 目录');
      return;
    }
    if (!currSettings.whisperModelPath) {
      showToast('请先在设置中下载或选择一个 Whisper 语音模型');
      setSettingsInitialTab('whisper');
      setSettingsOpen(true);
      return;
    }

    const filePaths = await window.voiceAPI.pickAudioFiles();
    if (filePaths.length === 0) return;

    showToast(`开始离线解析 ${filePaths.length} 个音频文件...`);

    for (const filePath of filePaths) {
      const initialPrompt = buildWhisperHotwordPrompt(
        getActiveBook()?.storyBible,
        sessionRef.current.chapterCharacterIds,
        sessionRef.current.chapterPlaces,
        sessionRef.current.chapterWorldEntryIds
      );
      const willPolish = isAiConfigured(currSettings);

      // Try silence-aware chunking first so large 1-2h recordings stream out incrementally
      let decodedChunks: Array<{ wavBytes: Uint8Array; durationMs: number }> | null = null;
      try {
        const rawBytes = await window.voiceAPI.readFileBytes(filePath);
        decodedChunks = await decodeAndChunkAudioBytes(rawBytes, {
          minChunkSec: 25,
          targetChunkSec: 35,
          maxChunkSec: 45
        });
      } catch {
        decodedChunks = null;
      }

      if (decodedChunks && decodedChunks.length > 0) {
        const total = decodedChunks.length;
        if (total > 1) {
          showToast(`大音频已按静音气口切分为 ${total} 段，开始边转写边校对...`);
        }

        for (let i = 0; i < total; i++) {
          const chunk = decodedChunks[i];
          const segId = `seg_file_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`;
          updateSession((prev) => {
            const nextIndex = (prev.segments[prev.segments.length - 1]?.index || 0) + 1;
            return {
              ...prev,
              segments: [
                ...prev.segments,
                {
                  id: segId,
                  index: nextIndex,
                  createdAt: Date.now(),
                  durationMs: chunk.durationMs,
                  rawText: '',
                  polishedText: '',
                  status: 'transcribing'
                }
              ]
            };
          });

          if (total > 1) {
            showToast(`正在转写大音频：第 ${i + 1} / ${total} 段...`);
          }

          try {
            const res = await window.voiceAPI.transcribeChunk({
              wavBytes: chunk.wavBytes,
              modelPath: currSettings.whisperModelPath,
              language: currSettings.language,
              threads: currSettings.whisperThreads,
              initialPrompt
            });
            const rawText = res.text.trim();
            if (!rawText) {
              updateSession((prev) => ({
                ...prev,
                segments: prev.segments.filter((s) => s.id !== segId)
              }));
              continue;
            }
            applySegmentTextToDocument(
              segId,
              {
                rawText,
                transcribeMs: res.elapsedMs,
                status: willPolish ? 'polishing' : 'raw-only',
                polishedText: willPolish ? '' : rawText
              },
              willPolish ? undefined : rawText
            );
            if (willPolish) {
              enqueuePolish(segId, rawText, true);
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            applySegmentTextToDocument(segId, {
              status: 'error',
              error: `第 ${i + 1}/${total} 段转写失败: ${msg}`
            });
          }
        }
        if (total > 1) {
          showToast(`大音频全部 ${total} 段转写完成`);
        }
        continue;
      }

      // Fallback: direct native whisper-cli transcription if browser couldn't decode codec
      const placeholderId = `seg_file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      updateSession((prev) => {
        const nextIndex = (prev.segments[prev.segments.length - 1]?.index || 0) + 1;
        return {
          ...prev,
          segments: [
            ...prev.segments,
            {
              id: placeholderId,
              index: nextIndex,
              createdAt: Date.now(),
              durationMs: 0,
              rawText: '',
              polishedText: '',
              status: 'transcribing'
            }
          ]
        };
      });

      try {
        const res = await window.voiceAPI.transcribeAudioFile({
          filePath,
          modelPath: currSettings.whisperModelPath,
          language: currSettings.language,
          threads: currSettings.whisperThreads,
          initialPrompt
        });

        const text = res.text.trim();
        updateSession((prev) => {
          const filtered = prev.segments.filter((s) => s.id !== placeholderId);
          return {
            ...prev,
            segments: filtered,
            fullText: prev.isManuallyEdited ? prev.fullText : buildFullTextFromSegments(filtered)
          };
        });

        if (text) {
          handleImportRawText(text, 300);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        applySegmentTextToDocument(placeholderId, {
          status: 'error',
          error: `音频转写失败: ${msg}`
        });
      }
    }
  };

  const handleDeleteSegment = (segmentId: string) => {
    updateSession((prev) => {
      const nextSegments = prev.segments.filter((s) => s.id !== segmentId);
      return {
        ...prev,
        segments: nextSegments,
        fullText: prev.isManuallyEdited ? prev.fullText : buildFullTextFromSegments(nextSegments)
      };
    }, true);
  };

  const handleSelectBook = async (bookId: string) => {
    flushBufferedSegment();
    await persistSessionNow();
    setActiveBookId(bookId);
    activeBookIdRef.current = bookId;
    const currScenario = settingsRef.current?.scenarioId || 'novel';
    if (settingsRef.current) {
      const nextSettings: AppSettings = {
        ...settingsRef.current,
        activeBookId: bookId,
        activeBookByScenario: {
          ...(settingsRef.current.activeBookByScenario || {}),
          [currScenario]: bookId
        }
      };
      setSettings(nextSettings);
      settingsRef.current = nextSettings;
      void window.voiceAPI.saveSettings(nextSettings);
    }
    const targetBook = booksRef.current.find((b) => b.id === bookId);
    const allSessions = await window.voiceAPI.listSessions();
    setSessions(allSessions);
    const bookSessions = allSessions.filter((s) => (s.bookId || 'book_default') === bookId);
    if (bookSessions.length > 0) {
      const loaded = await window.voiceAPI.loadSession(bookSessions[0].id);
      if (loaded) {
        setSession(loaded);
        sessionRef.current = loaded;
        setLastSavedAt(loaded.updatedAt);
        handleCursorPositionChange(null);
        showToast(`已切换到：${targetBook?.name || ''}`);
        return;
      }
    }
    const fresh = createBlankSession(
      settingsRef.current?.language || 'auto',
      bookId,
      targetBook?.name,
      1,
      targetBook?.volumes[0]?.id || 'vol_default',
      currScenario
    );
    const saved = await window.voiceAPI.saveSession(fresh);
    setSession(saved);
    sessionRef.current = saved;
    setLastSavedAt(saved.updatedAt);
    handleCursorPositionChange(null);
    await refreshSessionsList();
    showToast(`已切换到：${targetBook?.name || ''}`);
  };

  const handleCreateBook = async (name: string) => {
    await persistSessionNow();
    const currScenario = settingsRef.current?.scenarioId || 'novel';
    const ui = getScenarioUIConfig(currScenario);
    const now = Date.now();
    const defaultVol: BookVolume = {
      id: `vol_${currScenario}_${now}_1`,
      name: ui.defaultVolumeName,
      createdAt: now
    };
    const newBook: BookProject = {
      id: `book_${currScenario}_${now}_${Math.random().toString(36).slice(2, 6)}`,
      scenarioId: currScenario,
      name,
      createdAt: now,
      updatedAt: now,
      volumes: [defaultVol],
      storyBible: createEmptyStoryBible()
    };
    const nextBooks = await window.voiceAPI.saveBook(newBook);
    setBooks(nextBooks);
    booksRef.current = nextBooks;
    setActiveBookId(newBook.id);
    activeBookIdRef.current = newBook.id;
    if (settingsRef.current) {
      const nextSettings: AppSettings = {
        ...settingsRef.current,
        activeBookId: newBook.id,
        activeBookByScenario: {
          ...(settingsRef.current.activeBookByScenario || {}),
          [currScenario]: newBook.id
        }
      };
      setSettings(nextSettings);
      settingsRef.current = nextSettings;
      void window.voiceAPI.saveSettings(nextSettings);
    }
    const fresh = createBlankSession(
      settingsRef.current?.language || 'auto',
      newBook.id,
      newBook.name,
      1,
      defaultVol.id,
      currScenario
    );
    const saved = await window.voiceAPI.saveSession(fresh);
    setSession(saved);
    sessionRef.current = saved;
    setLastSavedAt(saved.updatedAt);
    handleCursorPositionChange(null);
    await refreshSessionsList();
    showToast(`已创建${ui.collectionUnit}：${name}`);
  };

  const handleRenameBook = async (bookId: string, name: string) => {
    const target = booksRef.current.find((b) => b.id === bookId);
    if (!target) return;
    const nextBooks = await window.voiceAPI.saveBook({ ...target, name });
    setBooks(nextBooks);
    booksRef.current = nextBooks;
    showToast(`已重命名为《${name}》`);
  };

  const handleDeleteBook = async (bookId: string) => {
    const currScenario = settingsRef.current?.scenarioId || 'novel';
    const nextBooks = await window.voiceAPI.deleteBook(bookId);
    setBooks(nextBooks);
    booksRef.current = nextBooks;
    const scenarioRemaining = nextBooks.filter((b) => (b.scenarioId || 'novel') === currScenario);
    if (activeBookIdRef.current === bookId && scenarioRemaining[0]) {
      await handleSelectBook(scenarioRemaining[0].id);
    }
    showToast('已删除');
  };

  const handleCreateVolume = async (name: string) => {
    const currBook = getActiveBook();
    if (!currBook) return;
    const newVol: BookVolume = {
      id: `vol_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name,
      createdAt: Date.now()
    };
    const nextBooks = await window.voiceAPI.saveBook({
      ...currBook,
      volumes: [...currBook.volumes, newVol]
    });
    setBooks(nextBooks);
    booksRef.current = nextBooks;
    showToast(`已新建分篇「${name}」`);
  };

  const handleRenameVolume = async (volumeId: string, name: string) => {
    const currBook = getActiveBook();
    if (!currBook) return;
    const nextBooks = await window.voiceAPI.saveBook({
      ...currBook,
      volumes: currBook.volumes.map((v) => (v.id === volumeId ? { ...v, name } : v))
    });
    setBooks(nextBooks);
    booksRef.current = nextBooks;
    showToast(`分篇已改名为「${name}」`);
  };

  const handleDeleteVolume = async (volumeId: string) => {
    const currBook = getActiveBook();
    if (!currBook || currBook.volumes.length <= 1) return;
    const remainingVols = currBook.volumes.filter((v) => v.id !== volumeId);
    const fallbackVolId = remainingVols[0].id;

    // Move chapters in deleted volume to fallback volume
    const toMove = sessions.filter(
      (s) => (s.bookId || 'book_default') === currBook.id && s.volumeId === volumeId
    );
    for (const ch of toMove) {
      const loaded = await window.voiceAPI.loadSession(ch.id);
      if (loaded) {
        await window.voiceAPI.saveSession({ ...loaded, volumeId: fallbackVolId });
      }
    }
    if (sessionRef.current.volumeId === volumeId) {
      updateSession((prev) => ({ ...prev, volumeId: fallbackVolId }), true);
    }

    const nextBooks = await window.voiceAPI.saveBook({
      ...currBook,
      volumes: remainingVols
    });
    setBooks(nextBooks);
    booksRef.current = nextBooks;
    await refreshSessionsList();
    showToast('已删除分篇，原章节已移入第一篇');
  };

  const handleNewSession = async (targetVolumeId?: string) => {
    await persistSessionNow();
    const currBook = getActiveBook();
    const currBookId = currBook?.id || 'book_default';
    const resolvedVolId =
      targetVolumeId ||
      sessionRef.current.volumeId ||
      currBook?.volumes[0]?.id ||
      'vol_default';
    const bookCount = sessions.filter((s) => (s.bookId || 'book_default') === currBookId).length;
    const fresh = createBlankSession(
      settings?.language || 'auto',
      currBookId,
      currBook?.name,
      bookCount + 1,
      resolvedVolId,
      settings?.scenarioId || 'novel'
    );
    const saved = await window.voiceAPI.saveSession(fresh);
    setSession(saved);
    sessionRef.current = saved;
    setRecordingSeconds(0);
    setLastSavedAt(saved.updatedAt);
    handleCursorPositionChange(null);
    await refreshSessionsList();
    showToast(`已新建章节：${saved.title}`);
  };

  const handleRenameChapter = async (sessionId: string, newTitle: string) => {
    if (sessionId === sessionRef.current.id) {
      updateSession((prev) => ({ ...prev, title: newTitle }), true);
    } else {
      const target = await window.voiceAPI.loadSession(sessionId);
      if (target) {
        await window.voiceAPI.saveSession({ ...target, title: newTitle });
        await refreshSessionsList();
      }
    }
    showToast(`章节已改名为：${newTitle}`);
  };

  const handleSelectSession = async (id: string) => {
    if (id === sessionRef.current.id) return;
    flushBufferedSegment();
    await persistSessionNow();
    const loaded = await window.voiceAPI.loadSession(id);
    if (loaded) {
      setSession(loaded);
      sessionRef.current = loaded;
      setLastSavedAt(loaded.updatedAt);
      handleCursorPositionChange(null);
    }
  };

  const handleDeleteSession = async (id: string) => {
    await window.voiceAPI.deleteSession(id);
    const nextList = await window.voiceAPI.listSessions();
    setSessions(nextList);
    if (id === sessionRef.current.id) {
      const currBookId = activeBookIdRef.current;
      const remaining = nextList.filter((s) => (s.bookId || 'book_default') === currBookId);
      if (remaining[0]) {
        const loaded = await window.voiceAPI.loadSession(remaining[0].id);
        if (loaded) {
          setSession(loaded);
          sessionRef.current = loaded;
          setLastSavedAt(loaded.updatedAt);
          handleCursorPositionChange(null);
        }
      } else {
        await handleNewSession();
      }
    }
    showToast('已删除章节');
  };

  const handleSplitChapterAtCursor = async (pos: number) => {
    const curr = sessionRef.current;
    const text = curr.fullText || '';
    if (pos <= 0 || pos >= text.length) {
      showToast('请先在正文中间点击定位拆分点');
      return;
    }
    const firstPart = text.slice(0, pos).trimEnd();
    const secondPart = text.slice(pos).trimStart();
    if (!firstPart || !secondPart) {
      showToast('拆分后的前后两章内容不能为空');
      return;
    }

    const currBook = getActiveBook();
    const targetBookId = currBook?.id || curr.bookId || 'book_default';
    const targetVolId = curr.volumeId || currBook?.volumes[0]?.id || 'vol_default';

    // Save trimmed current chapter first
    const updatedCurr: SessionDocument = {
      ...curr,
      fullText: firstPart,
      isManuallyEdited: true
    };
    const savedCurr = await window.voiceAPI.saveSession(updatedCurr);
    setSession(savedCurr);
    sessionRef.current = savedCurr;

    // Determine order in current volume so the new chapter sits immediately after current
    const volChapters = sessions
      .filter(
        (s) =>
          (s.bookId || 'book_default') === targetBookId &&
          (s.volumeId || targetVolId) === targetVolId
      )
      .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));

    const currIdx = volChapters.findIndex((s) => s.id === curr.id);
    const baseOrder = currIdx >= 0 ? currIdx + 1 : volChapters.length + 1;

    // Bump orders of chapters after currIdx
    for (let i = 0; i < volChapters.length; i++) {
      const desired = i <= currIdx ? i + 1 : i + 2;
      if (volChapters[i].order !== desired) {
        await window.voiceAPI.updateSessionMeta({
          id: volChapters[i].id,
          patch: { order: desired }
        });
      }
    }

    const fresh = createBlankSession(
      settingsRef.current?.language || 'auto',
      targetBookId,
      currBook?.name,
      volChapters.length + 1,
      targetVolId,
      settingsRef.current?.scenarioId || 'novel'
    );
    const nextDoc: SessionDocument = {
      ...fresh,
      title: `${curr.title}（下）`,
      fullText: secondPart,
      isManuallyEdited: true,
      order: baseOrder + 1
    };
    const savedNext = await window.voiceAPI.saveSession(nextDoc);
    setSession(savedNext);
    sessionRef.current = savedNext;
    setLastSavedAt(savedNext.updatedAt);
    handleCursorPositionChange(null);
    await refreshSessionsList();
    showToast(`已从光标处拆分出新章节：${savedNext.title}`);
  };

  const handleMergeIntoPreviousChapter = async () => {
    if (!prevChapterTail) return;
    const curr = sessionRef.current;
    const ok = window.confirm(
      `确定将当前《${curr.title}》的内容合并到上一章《${prevChapterTail.title}》末尾，并删除当前章节吗？`
    );
    if (!ok) return;

    await persistSessionNow();
    const prevDoc = await window.voiceAPI.loadSession(prevChapterTail.id);
    if (!prevDoc) {
      showToast('未找到上一章存档');
      return;
    }

    const mergedText = [prevDoc.fullText.trimEnd(), curr.fullText.trimStart()]
      .filter(Boolean)
      .join('\n\n');

    const savedPrev = await window.voiceAPI.saveSession({
      ...prevDoc,
      fullText: mergedText,
      isManuallyEdited: true
    });
    await window.voiceAPI.deleteSession(curr.id);

    setSession(savedPrev);
    sessionRef.current = savedPrev;
    setLastSavedAt(savedPrev.updatedAt);
    handleCursorPositionChange(null);
    await refreshSessionsList();
    showToast(`已合并到《${savedPrev.title}》`);
  };

  useEffect(() => {
    const currBook = booksRef.current.find((b) => b.id === activeBookId) || booksRef.current[0];
    if (!currBook) {
      setPrevChapterTail(null);
      return;
    }
    const defaultVolId = currBook.volumes[0]?.id || 'vol_default';
    const ordered: SessionSummary[] = [];
    for (const vol of currBook.volumes) {
      const volItems = sessions
        .filter((s) => {
          if ((s.bookId || 'book_default') !== currBook.id) return false;
          const assigned =
            s.volumeId && currBook.volumes.some((v) => v.id === s.volumeId)
              ? s.volumeId
              : defaultVolId;
          return assigned === vol.id;
        })
        .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
      ordered.push(...volItems);
    }

    const currIdx = ordered.findIndex((s) => s.id === session.id);
    if (currIdx <= 0) {
      setPrevChapterTail(null);
      return;
    }

    const prevSummary = ordered[currIdx - 1];
    let cancelled = false;
    void window.voiceAPI.loadSession(prevSummary.id).then((doc) => {
      if (cancelled) return;
      const raw = (doc?.fullText || '').trim();
      if (!raw) {
        setPrevChapterTail({
          id: prevSummary.id,
          title: prevSummary.title,
          tail: '（上一章暂无正文内容）'
        });
        return;
      }
      const tail = raw.length > 280 ? `…${raw.slice(-280)}` : raw;
      setPrevChapterTail({
        id: prevSummary.id,
        title: doc?.title || prevSummary.title,
        tail
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeBookId, books, session.id, sessions]);

  const handleExtractStoryNow = async () => {
    const currSettings = settingsRef.current;
    if (!isAiConfigured(currSettings) || !currSettings) {
      showToast('请先在顶部设置中下载内置模型或连接 Ollama');
      return;
    }
    const text = sessionRef.current.fullText.trim();
    if (!text) return;

    setExtractingStory(true);
    try {
      const pieces = splitLongTextIntoChunks(text, 800);
      for (const piece of pieces) {
        const bible = getActiveBook()?.storyBible || createEmptyStoryBible();
        const existingCharacters = bible.characters.map((c) => c.name.trim()).filter(Boolean);
        const existingTerms = (bible.glossary || '')
          .split(/[\n,，、;；]+/)
          .map((t) => t.trim())
          .filter(Boolean);
        const extracted = await window.voiceAPI.extractStoryUpdates({
          provider: currSettings.aiProvider || 'builtin',
          builtinModelPath: currSettings.builtinLlmModelPath,
          threads: currSettings.whisperThreads,
          enableThinking: Boolean(currSettings.enableThinking),
          baseUrl: currSettings.ollamaBaseUrl,
          model: currSettings.ollamaModel,
          text: piece,
          existingCharacters,
          existingTerms
        });
        mergeStoryExtraction(extracted);
      }
      showToast('已从当前正文提取并更新人物与剧情脉络');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`提取失败: ${msg}`);
    } finally {
      setExtractingStory(false);
    }
  };

  const handleGenerateMinutes = async () => {
    const currSettings = settingsRef.current;
    if (!isAiConfigured(currSettings) || !currSettings) {
      showToast('请先在顶部设置中下载内置模型或连接 Ollama');
      return;
    }
    const text = sessionRef.current.fullText.trim();
    if (!text) return;

    setGeneratingMinutes(true);
    try {
      const res = await window.voiceAPI.generateMeetingMinutes({
        provider: currSettings.aiProvider || 'builtin',
        builtinModelPath: currSettings.builtinLlmModelPath,
        threads: currSettings.whisperThreads,
        enableThinking: Boolean(currSettings.enableThinking),
        baseUrl: currSettings.ollamaBaseUrl,
        model: currSettings.ollamaModel,
        fullText: text
      });
      updateSession((prev) => ({ ...prev, meetingMinutes: res.minutes }), true);
      showToast(`会议纪要已生成 (${(res.elapsedMs / 1000).toFixed(1)}s)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`生成会议纪要失败: ${msg}`);
    } finally {
      setGeneratingMinutes(false);
    }
  };

  const handleExportWholeBook = async (format: 'txt' | 'md' | 'doc') => {
    await persistSessionNow();
    const currBook = getActiveBook();
    if (!currBook) return;
    try {
      const res = await window.voiceAPI.exportWholeBook({
        bookId: currBook.id,
        format,
        includeStoryBible: true
      });
      if (!res.canceled && res.filePath) {
        showToast(`已合并导出 ${res.chapterCount || 0} 篇到: ${res.filePath}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`整本导出失败: ${msg}`);
    }
  };

  const handleGenerateChapterTitles = async (): Promise<string[]> => {
    const currSettings = settingsRef.current;
    if (!isAiConfigured(currSettings) || !currSettings) {
      showToast('请先在顶部设置中下载内置模型或连接 Ollama');
      return [];
    }
    try {
      const titles = await window.voiceAPI.generateChapterTitles({
        provider: currSettings.aiProvider || 'builtin',
        builtinModelPath: currSettings.builtinLlmModelPath,
        threads: currSettings.whisperThreads,
        enableThinking: Boolean(currSettings.enableThinking),
        baseUrl: currSettings.ollamaBaseUrl,
        model: currSettings.ollamaModel,
        content: sessionRef.current.fullText,
        scenarioId: currSettings.scenarioId
      });
      if (titles.length === 0) {
        showToast('未生成有效标题，请多写几句后再试');
      }
      return titles;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`AI 起标题失败: ${msg}`);
      return [];
    }
  };

  const handleGenerateCreativeNames = async (
    category: 'male' | 'female' | 'faction' | 'place' | 'item' | 'book',
    styleHint: string
  ): Promise<string[]> => {
    const currSettings = settingsRef.current;
    if (!isAiConfigured(currSettings) || !currSettings) {
      showToast('请先在顶部设置中下载内置模型或连接 Ollama');
      return [];
    }
    try {
      const names = await window.voiceAPI.generateCreativeNames({
        provider: currSettings.aiProvider || 'builtin',
        builtinModelPath: currSettings.builtinLlmModelPath,
        threads: currSettings.whisperThreads,
        enableThinking: Boolean(currSettings.enableThinking),
        baseUrl: currSettings.ollamaBaseUrl,
        model: currSettings.ollamaModel,
        category,
        styleHint
      });
      if (names.length > 0) {
        showToast(`已生成 ${names.length} 个候选名，点选即可加入词库`);
      }
      return names;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`AI 起名失败: ${msg}`);
      return [];
    }
  };

  const handlePolishSelection = async (start: number, end: number, selectedText: string) => {
    const currSettings = settingsRef.current;
    if (!isAiConfigured(currSettings) || !currSettings) {
      showToast('请先在顶部设置中下载内置模型或连接 Ollama');
      return;
    }
    const clean = selectedText.trim();
    if (!clean) return;

    setPolishingSelection(true);
    try {
      const preset = getScenarioPreset(currSettings.scenarioId);
      const glossaryContext = buildOllamaGlossaryContext(
        getActiveBook()?.storyBible,
        sessionRef.current.chapterCharacterIds,
        sessionRef.current.chapterPlaces
      );
      const res = await window.voiceAPI.polishText({
        provider: currSettings.aiProvider || 'builtin',
        builtinModelPath: currSettings.builtinLlmModelPath,
        threads: currSettings.whisperThreads,
        enableThinking: Boolean(currSettings.enableThinking),
        baseUrl: currSettings.ollamaBaseUrl,
        model: currSettings.ollamaModel,
        text: clean,
        systemPrompt: currSettings.ollamaPrompt,
        glossaryContext,
        temperature: preset.temperature
      });

      updateSession((prev) => {
        const nextText =
          prev.fullText.slice(0, start) + res.text + prev.fullText.slice(end);
        return {
          ...prev,
          fullText: nextText,
          isManuallyEdited: true
        };
      }, true);
      showToast(`已完成局部 AI 校对 (${(res.elapsedMs / 1000).toFixed(1)}s)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`局部校对失败: ${msg}`);
    } finally {
      setPolishingSelection(false);
    }
  };

  const handleReloadAfterDataDirChange = async () => {
    const [nextBooks, nextSessions] = await Promise.all([
      window.voiceAPI.listBooks(),
      window.voiceAPI.listSessions()
    ]);
    setBooks(nextBooks);
    booksRef.current = nextBooks;
    setSessions(nextSessions);
    showToast('已切换本地存档目录并自动同步书库');
  };

  const handleExportRawTranscript = async () => {
    const rawContent = sessionRef.current.segments
      .map((s) => s.rawText.trim())
      .filter(Boolean)
      .join('\n');
    if (!rawContent) {
      showToast('本章暂无语音/录入原文可导出');
      return;
    }
    const res = await window.voiceAPI.exportFullText({
      title: `${sessionRef.current.title || '文稿'}-语音原文`,
      content: rawContent,
      format: 'txt'
    });
    if (!res.canceled && res.filePath) {
      showToast(`语音原文已导出到: ${res.filePath}`);
    }
  };

  const handleExport = async (format: 'txt' | 'md' | 'doc') => {
    let content = '';
    if (viewMode === 'minutes' && session.meetingMinutes) {
      content = session.meetingMinutes;
    } else if (viewMode === 'raw') {
      content = session.segments
        .map((s) => s.rawText.trim())
        .filter(Boolean)
        .join('\n');
    } else {
      content = session.fullText;
    }

    let finalContent = format === 'md' ? `# ${session.title}\n\n${content}\n` : content;
    const activeStoryBible = getActiveBook()?.storyBible;
    if (format === 'md' && viewMode === 'story' && activeStoryBible) {
      const b = activeStoryBible;
      finalContent = [
        `# 《${getActiveBook()?.name || session.title}》— 人物设定与剧情大纲`,
        '',
        '## 人物列表',
        ...b.characters.map(
          (c) => `- **${c.name}**${c.aliases ? `（常见误写：${c.aliases}）` : ''}：${c.notes}`
        ),
        '',
        '## 专有名词',
        b.glossary || '无',
        '',
        '## 框架与大纲',
        b.outline || '无',
        '',
        '## 剧情脉络',
        ...b.plotEvents.map((e, i) => `${i + 1}. ${e.summary}`),
        ''
      ].join('\n');
    }

    const res = await window.voiceAPI.exportFullText({
      title: viewMode === 'minutes' ? `${session.title}-会议纪要` : session.title,
      content: finalContent,
      format
    });
    if (!res.canceled && res.filePath) {
      showToast(`已导出到: ${res.filePath}`);
    }
  };

  const selectTheme = useCallback((next: AppTheme) => {
    setTheme(next);
    window.localStorage.setItem('voicescribe_theme', next);
  }, []);

  useEffect(() => {
    if (!draggingHandle) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (draggingHandle === 'left') {
        const nextW = Math.max(240, Math.min(480, e.clientX));
        setSidebarWidth(nextW);
        window.localStorage.setItem('voicescribe_sidebar_w_v2', String(Math.round(nextW)));
      } else if (draggingHandle === 'middle' && workspaceRef.current) {
        const rect = workspaceRef.current.getBoundingClientRect();
        if (rect.width > 200) {
          const ratio = Math.max(0.3, Math.min(0.82, (e.clientX - rect.left) / rect.width));
          setMiddleRatio(ratio);
          window.localStorage.setItem('voicescribe_mid_ratio_v2', ratio.toFixed(4));
        }
      }
    };

    const handleMouseUp = () => {
      setDraggingHandle(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [draggingHandle]);

  useEffect(() => {
    executeVoiceCommandRef.current = async (cmd: VoiceCommandIntent) => {
      switch (cmd.type) {
        case 'start_recording':
          if (!isRecordingRef.current) {
            await handleStartRecording();
          } else if (isPausedRef.current) {
            handleTogglePause();
          }
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'resume_recording':
          if (isRecordingRef.current && isPausedRef.current) {
            handleTogglePause();
          } else if (!isRecordingRef.current) {
            await handleStartRecording();
          }
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'disable_voice_control':
          await handleSetVoiceControl(false);
          break;
        case 'pause_recording':
          if (isRecordingRef.current && !isPausedRef.current) {
            handleTogglePause();
          }
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'stop_recording':
          if (isRecordingRef.current) {
            await handleStopRecording();
          }
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'undo_last_segment': {
          flushBufferedSegment();
          const segs = sessionRef.current.segments;
          const last = segs[segs.length - 1];
          if (!last) {
            showToast('🪄 魔法小灵：没有可撤销的上一句');
            break;
          }
          const lastOut = (last.polishedText || last.rawText || '').trim();
          updateSession((prev) => {
            const nextSegs = prev.segments.filter((s) => s.id !== last.id);
            let nextFull = prev.fullText;
            if (!prev.isManuallyEdited) {
              nextFull = buildFullTextFromSegments(nextSegs);
            } else if (lastOut && nextFull.trimEnd().endsWith(lastOut)) {
              const idx = nextFull.lastIndexOf(lastOut);
              if (idx >= 0) {
                nextFull = nextFull.slice(0, idx).trimEnd();
              }
            }
            return { ...prev, segments: nextSegs, fullText: nextFull };
          }, true);
          showToast(`🪄 魔法小灵：已撤销上一段`);
          break;
        }
        case 'merge_last_two': {
          const segs = sessionRef.current.segments;
          if (segs.length >= 2) {
            void handleMergeWithPrevious(segs[segs.length - 1].id);
            showToast(`🪄 魔法小灵：${cmd.label}`);
          } else {
            showToast('🪄 魔法小灵：至少需要两段才能合并');
          }
          break;
        }
        case 'insert_newline':
          updateSession(
            (prev) => ({
              ...prev,
              fullText: prev.fullText ? `${prev.fullText.trimEnd()}\n\n` : '',
              isManuallyEdited: true
            }),
            true
          );
          showToast(`🪄 魔法小灵：已换行分段`);
          break;
        case 'one_click_format':
          updateSession(
            (prev) => ({
              ...prev,
              fullText: formatNovelText(prev.fullText, {
                indent: true,
                blankLineBetween: false,
                cleanWhitespace: true,
                fixQuotes: true
              }),
              isManuallyEdited: true
            }),
            true
          );
          showToast(`🪄 魔法小灵：已完成一键排版`);
          break;
        case 'new_chapter':
          await handleNewSession();
          showToast(`🪄 魔法小灵：已新建下一章`);
          break;
        case 'enter_zen':
          setZenMode(true);
          showToast(`🪄 魔法小灵：已进入专注模式`);
          break;
        case 'exit_zen':
          setZenMode(false);
          showToast(`🪄 魔法小灵：已退出专注模式`);
          break;
        case 'save_now':
          await persistSessionNow();
          showToast(`🪄 魔法小灵：已保存当前章节`);
          break;
        case 'add_foreshadow': {
          const bible = getActiveBook()?.storyBible || createEmptyStoryBible();
          updateActiveBookStoryBible({
            ...bible,
            foreshadows: [
              {
                id: `fs_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                createdAt: Date.now(),
                text: cmd.content,
                resolved: false
              },
              ...(bible.foreshadows || [])
            ]
          });
          showToast(`🪄 已记入便签：${cmd.content}`);
          break;
        }
        case 'start_tts':
          window.dispatchEvent(
            new CustomEvent('lingbi:tts', {
              detail: { action: 'start', mode: cmd.mode, value: cmd.value }
            })
          );
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'stop_tts':
          window.dispatchEvent(
            new CustomEvent('lingbi:tts', { detail: { action: 'stop' } })
          );
          showToast(`🪄 魔法小灵：已停止朗读`);
          break;
        case 'set_theme':
          selectTheme(cmd.theme);
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'set_ambient':
          window.dispatchEvent(new CustomEvent('lingbi:ambient', { detail: cmd.kind }));
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'start_sprint':
          window.dispatchEvent(new CustomEvent('lingbi:sprint', { detail: cmd.minutes }));
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'create_snapshot':
          handleCreateSnapshot(cmd.note);
          showToast(`🪄 魔法小灵：已存快照「${cmd.note}」`);
          break;
        case 'set_chapter_status':
          await handleCycleChapterStatus(sessionRef.current.id, cmd.status);
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'search_book':
          setBookSearchInitQuery(cmd.query);
          setBookSearchOpen(true);
          showToast(`🪄 魔法小灵：正在全书检索「${cmd.query}」`);
          break;
        case 'add_chapter_place':
          updateSession((prev) => {
            const existing = (prev.chapterPlaces || '')
              .split(/[\n,，、;；]+/)
              .map((t) => t.trim())
              .filter(Boolean);
            if (!existing.includes(cmd.place)) existing.push(cmd.place);
            return { ...prev, chapterPlaces: existing.join('、') };
          }, true);
          showToast(`🪄 魔法小灵：已添加本章地名「${cmd.place}」`);
          break;
        case 'extract_story':
          void handleExtractStoryNow();
          showToast(`🪄 魔法小灵：正在整理本章角色与剧情`);
          break;
        case 'toggle_thinking':
          if (settingsRef.current) {
            handleUpdateSettings({ ...settingsRef.current, enableThinking: cmd.enabled });
          }
          showToast(`🪄 魔法小灵：已${cmd.enabled ? '开启' : '关闭'}深度思考`);
          break;
        case 'toggle_batch_polish':
          if (settingsRef.current) {
            handleUpdateSettings({ ...settingsRef.current, batchPolishOnStop: cmd.enabled });
          }
          showToast(
            `🪄 魔法小灵：已切至${cmd.enabled ? '停录整段校对' : '实时防断句校对'}`
          );
          break;
        case 'pause_tts':
          window.dispatchEvent(new CustomEvent('lingbi:tts', { detail: { action: 'pause' } }));
          showToast('🪄 魔法小灵：已暂停朗读');
          break;
        case 'resume_tts':
          window.dispatchEvent(new CustomEvent('lingbi:tts', { detail: { action: 'resume' } }));
          showToast('🪄 魔法小灵：继续朗读');
          break;
        case 'tts_rate':
          window.dispatchEvent(
            new CustomEvent('lingbi:tts', { detail: { action: 'rate', rateAction: cmd.action } })
          );
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'prev_chapter':
        case 'next_chapter':
        case 'jump_chapter': {
          const currBook = getActiveBook();
          if (!currBook) break;
          const defaultVolId = currBook.volumes[0]?.id || 'vol_default';
          const ordered: SessionSummary[] = [];
          for (const vol of currBook.volumes) {
            const volItems = sessions
              .filter((s) => {
                if ((s.bookId || 'book_default') !== currBook.id) return false;
                const assigned =
                  s.volumeId && currBook.volumes.some((v) => v.id === s.volumeId)
                    ? s.volumeId
                    : defaultVolId;
                return assigned === vol.id;
              })
              .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
            ordered.push(...volItems);
          }
          const currIdx = ordered.findIndex((s) => s.id === sessionRef.current.id);
          let target: SessionSummary | undefined;
          if (cmd.type === 'prev_chapter' && currIdx > 0) {
            target = ordered[currIdx - 1];
          } else if (cmd.type === 'next_chapter' && currIdx >= 0 && currIdx < ordered.length - 1) {
            target = ordered[currIdx + 1];
          } else if (cmd.type === 'jump_chapter') {
            if (cmd.chapterNo && cmd.chapterNo >= 1 && cmd.chapterNo <= ordered.length) {
              target = ordered[cmd.chapterNo - 1];
            }
            if (!target && cmd.query) {
              const q = cmd.query.toLowerCase();
              target = ordered.find((s) => s.title.toLowerCase().includes(q));
            }
          }
          if (target) {
            await handleSelectSession(target.id);
            showToast(`🪄 魔法小灵：已切换到《${target.title}》`);
          } else {
            showToast('🪄 魔法小灵：没有找到对应的目标章节');
          }
          break;
        }
        case 'rename_chapter':
          await handleRenameChapter(sessionRef.current.id, cmd.title);
          showToast(`🪄 魔法小灵：章节已改名为「${cmd.title}」`);
          break;
        case 'switch_view':
          setViewMode(cmd.view);
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'open_tool':
          if (cmd.tool === 'calendar') {
            setCalendarOpen(true);
          } else {
            window.dispatchEvent(
              new CustomEvent('lingbi:ui', { detail: { action: 'open_tool', tool: cmd.tool } })
            );
          }
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'toggle_prev_tail':
          setViewMode('polished');
          window.dispatchEvent(new CustomEvent('lingbi:ui', { detail: { action: 'toggle_prev_tail' } }));
          showToast('🪄 魔法小灵：已切换上一章结尾预览');
          break;
        case 'toggle_sidebar':
          setSidebarCollapsed(cmd.collapsed);
          showToast(`🪄 魔法小灵：${cmd.collapsed ? '已收起侧栏' : '已展开侧栏'}`);
          break;
        case 'editor_font':
          window.dispatchEvent(
            new CustomEvent('lingbi:ui', { detail: { action: 'editor_font', font: cmd.font } })
          );
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'editor_size':
          window.dispatchEvent(
            new CustomEvent('lingbi:ui', {
              detail: { action: 'editor_size', sizeAction: cmd.action }
            })
          );
          showToast(`🪄 魔法小灵：${cmd.label}`);
          break;
        case 'report_words': {
          const chCount = (sessionRef.current.fullText || '').replace(/\s+/g, '').length;
          const pct = Math.min(100, Math.round((todayWords / Math.max(100, dailyGoal)) * 100));
          const msg = `本章已写 ${chCount} 字，今日累计 ${todayWords} 字，完成日更目标 ${pct}%`;
          showToast(`🪄 ${msg}`);
          if (!isRecordingRef.current || isPausedRef.current) {
            window.dispatchEvent(
              new CustomEvent('lingbi:tts', { detail: { action: 'speak_text', text: msg } })
            );
          }
          break;
        }
        case 'backup_now': {
          await persistSessionNow();
          const res = await window.voiceAPI.runDailyAutoBackup();
          showToast(`🪄 魔法小灵：已备份全部 ${res.bookCount} 本书到 ${res.backupDir}`);
          break;
        }
        case 'switch_scenario':
          if (settingsRef.current) {
            const preset = getScenarioPreset(cmd.scenario);
            handleUpdateSettings({
              ...settingsRef.current,
              scenarioId: cmd.scenario,
              ollamaPrompt: preset.prompt
            });
            showToast(`🪄 魔法小灵：${cmd.label}`);
          }
          break;
      }
    };
  });

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      // Do not hijack global shortcuts while Settings modal is open or during IME composition
      if (settingsOpen || e.isComposing) return;

      // If user presses standalone Space while actively typing in an input/textarea/editor, let them type normally
      const target = e.target as HTMLElement | null;
      const isEditingText =
        Boolean(target) &&
        (target!.tagName === 'INPUT' ||
          target!.tagName === 'TEXTAREA' ||
          target!.isContentEditable);
      const isBareSpace =
        e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      if (isBareSpace && isEditingText) return;

      const sc = resolveShortcuts(settingsRef.current?.shortcuts);

      if (matchesShortcut(e, sc.bookSearch)) {
        e.preventDefault();
        setBookSearchOpen(true);
        return;
      }
      if (matchesShortcut(e, sc.toggleZen)) {
        e.preventDefault();
        setZenMode((v) => !v);
        return;
      }
      if (matchesShortcut(e, sc.saveNow)) {
        e.preventDefault();
        void persistSessionNow();
        showToast('已保存到本地存档');
        return;
      }
      if (matchesShortcut(e, sc.toggleRecord)) {
        e.preventDefault();
        if (!isRecordingRef.current) {
          void handleStartRecording();
        } else {
          void handleStopRecording();
        }
        return;
      }
      if (matchesShortcut(e, sc.togglePause) && isRecordingRef.current) {
        e.preventDefault();
        handleTogglePause();
        return;
      }
      if (matchesShortcut(e, sc.forceCut) && isRecordingRef.current) {
        e.preventDefault();
        handleForceCut();
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  });

  if (!settings) {
    return <div className="boot-screen">正在加载本地配置...</div>;
  }

  const scenarioBooks = books.filter((b) => (b.scenarioId || 'novel') === settings.scenarioId);
  const activeBook =
    scenarioBooks.find((b) => b.id === activeBookId) || scenarioBooks[0] || null;
  const activeStoryBible = activeBook?.storyBible || createEmptyStoryBible();
  const activeBookChapters = sessions.filter(
    (s) => (s.bookId || 'book_default') === (activeBook?.id || 'book_default')
  );
  const scenarioBookIds = new Set(scenarioBooks.map((b) => b.id));
  const scenarioSessions = sessions.filter((s) =>
    scenarioBookIds.has(s.bookId || 'book_default')
  );

  const hotwordCount =
    activeStoryBible.characters.filter((c) => c.name.trim()).length +
    (activeStoryBible.glossary
      ? activeStoryBible.glossary
          .split(/[\n,，、;；]+/)
          .map((t) => t.trim())
          .filter(Boolean).length
      : 0);

  const canRecord = Boolean(whisperStatus?.ready && settings.whisperModelPath);
  const recordDisabledReason = !whisperStatus?.ready
    ? '缺少 whisper-cli.exe 引擎'
    : !settings.whisperModelPath
      ? '请先在左侧下载或选择一个 Whisper 语音模型'
      : undefined;

  const openSettingsAt = (tab: 'ai' | 'whisper' | 'advanced') => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  };

  const aiReady = isAiConfigured(settings);
  const activeAiLabel = !settings.ollamaEnabled
    ? 'AI 校对已关'
    : (settings.aiProvider || 'builtin') === 'builtin'
      ? settings.builtinLlmModelPath
        ? `内置: ${
            builtinLlmModels.find((m) => m.filePath === settings.builtinLlmModelPath)?.name.split(
              ' ('
            )[0] || settings.builtinLlmModelPath.split(/[\\/]/).pop()
          }`
        : '点击下载内置 AI 模型'
      : ollamaConnected && settings.ollamaModel
        ? `Ollama: ${settings.ollamaModel}`
        : 'Ollama 未连接';

  return (
    <div className={`app-frame theme-${theme}`}>
      {/* Full-Height 3-Pane Modern Writing Workspace (No Double Header) */}
      <div className="app-shell">
        {!sidebarCollapsed && !zenMode && (
          <>
            <div className="sidebar-slot" style={{ width: `${sidebarWidth}px` }}>
              <LibrarySidebar
                scenarioId={settings.scenarioId}
                onSelectScenario={(nextId) => {
                  const preset = getScenarioPreset(nextId);
                  handleUpdateSettings({
                    ...settings,
                    scenarioId: nextId,
                    ollamaPrompt: preset.prompt
                  });
                }}
                books={scenarioBooks}
                activeBook={activeBook}
                bookChapters={activeBookChapters}
                activeSessionId={session.id}
                onSelectBook={(id) => void handleSelectBook(id)}
                onCreateBook={(name) => void handleCreateBook(name)}
                onRenameBook={(id, name) => void handleRenameBook(id, name)}
                onDeleteBook={(id) => void handleDeleteBook(id)}
                onCreateVolume={(name) => void handleCreateVolume(name)}
                onRenameVolume={(id, name) => void handleRenameVolume(id, name)}
                onDeleteVolume={(id) => void handleDeleteVolume(id)}
                onSelectChapter={(id) => void handleSelectSession(id)}
                onCreateChapter={(volId) => void handleNewSession(volId)}
                onRenameChapter={(id, title) => void handleRenameChapter(id, title)}
                onDeleteChapter={(id) => void handleDeleteSession(id)}
                onCycleChapterStatus={(id, next) => void handleCycleChapterStatus(id, next)}
                onMoveChapter={(volId, id, dir) => void handleMoveChapter(volId, id, dir)}
                onRenumberChapters={() => void handleRenumberChapters()}
                onExportWholeBook={(fmt) => void handleExportWholeBook(fmt)}
                onExportBookBackup={() => void handleExportBookBackup()}
                onImportBookBackup={() => void handleImportBookBackup()}
                onOpenBookSearch={() => setBookSearchOpen(true)}
                onCollapseSidebar={() => setSidebarCollapsed(true)}
                theme={theme}
                onSelectTheme={selectTheme}
                canRecord={canRecord}
                aiReady={aiReady}
                activeAiLabel={activeAiLabel}
                dailyGoal={dailyGoal}
                onOpenSettings={openSettingsAt}
                onOpenHelp={() => setHelpOpen(true)}
              />
            </div>
            <div
              className={`resize-handle ${draggingHandle === 'left' ? 'active' : ''}`}
              onMouseDown={() => setDraggingHandle('left')}
              onDoubleClick={() => {
                setSidebarWidth(310);
                window.localStorage.setItem('voicescribe_sidebar_w_v2', '310');
              }}
              title="拖动调整侧栏宽度（双击恢复默认）"
            />
          </>
        )}

        <div className="workspace-split unified-studio">
          <FullDocumentPanel
            session={session}
            sessions={scenarioSessions}
            activeBookName={activeBook?.name || '默认作品'}
            activeBookId={activeBook?.id || 'book_default'}
            storyBible={activeStoryBible}
            scenarioId={settings.scenarioId}
            ollamaReady={aiReady}
            lastSavedAt={lastSavedAt}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onTitleChange={(title) => updateSession((prev) => ({ ...prev, title }))}
            onFullTextChange={(fullText) =>
              updateSession((prev) => ({ ...prev, fullText, isManuallyEdited: true }))
            }
            cursorPosition={cursorPosition}
            onCursorPositionChange={handleCursorPositionChange}
            onStoryBibleChange={(nextStoryBible: StoryBible) =>
              updateActiveBookStoryBible(nextStoryBible)
            }
            onChapterScopeChange={(patch: {
              chapterCharacterIds?: string[];
              chapterWorldEntryIds?: string[];
              chapterPlaces?: string;
            }) => updateSession((prev) => ({ ...prev, ...patch }), true)}
            onMeetingMinutesChange={(meetingMinutes: string) =>
              updateSession((prev) => ({ ...prev, meetingMinutes }))
            }
            onExtractStoryNow={() => void handleExtractStoryNow()}
            extractingStory={extractingStory}
            onGenerateMinutes={() => void handleGenerateMinutes()}
            generatingMinutes={generatingMinutes}
            onPolishSelection={handlePolishSelection}
            polishingSelection={polishingSelection}
            onRebuildFromSegments={() =>
              updateSession(
                (prev) => ({
                  ...prev,
                  fullText: buildFullTextFromSegments(prev.segments),
                  isManuallyEdited: false
                }),
                true
              )
            }
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            zenMode={zenMode}
            onToggleZenMode={() => setZenMode((v) => !v)}
            isRecording={isRecording}
            isPaused={isPaused}
            recordingSeconds={recordingSeconds}
            audioLevel={audioLevel}
            isSpeaking={isSpeaking}
            pendingCount={pendingCount}
            canRecord={canRecord}
            onStartRecording={() => void handleStartRecording()}
            onTogglePause={handleTogglePause}
            onStopRecording={() => void handleStopRecording()}
            onForceCut={handleForceCut}
            onGenerateChapterTitles={handleGenerateChapterTitles}
            onGenerateCreativeNames={handleGenerateCreativeNames}
            onNewSession={() => void handleNewSession()}
            onSelectSession={(id) => void handleSelectSession(id)}
            onDeleteSession={(id) => void handleDeleteSession(id)}
            onExport={(fmt) => void handleExport(fmt)}
            onExportRawTranscript={() => void handleExportRawTranscript()}
            onManualSave={() => {
              void persistSessionNow();
              showToast('已保存到本地存档');
            }}
            todayWords={todayWords}
            dailyGoal={dailyGoal}
            onDailyGoalChange={handleDailyGoalChange}
            onReplaceAcrossBook={handleReplaceAcrossBook}
            onCreateSnapshot={handleCreateSnapshot}
            onRestoreSnapshot={handleRestoreSnapshot}
            onDeleteSnapshot={handleDeleteSnapshot}
            onOpenBookSearch={() => setBookSearchOpen(true)}
            onOpenCalendar={() => setCalendarOpen(true)}
            onOpenHelp={() => setHelpOpen(true)}
            prevChapterTail={prevChapterTail}
            onSplitChapterAtCursor={(pos) => void handleSplitChapterAtCursor(pos)}
            onMergeIntoPreviousChapter={() => void handleMergeIntoPreviousChapter()}
            batchPolishOnStop={Boolean(settings.batchPolishOnStop)}
            onToggleBatchPolish={() =>
              handleUpdateSettings({
                ...settings,
                batchPolishOnStop: !settings.batchPolishOnStop
              })
            }
            voiceControlActive={voiceControlActive}
            wakeWord={getEffectiveWakeWord(settings.wakeWord)}
            onToggleVoiceControl={() => void handleSetVoiceControl(!voiceControlActive)}
            middleRatio={middleRatio}
            draggingMiddle={draggingHandle === 'middle'}
            onStartDragMiddle={() => setDraggingHandle('middle')}
            onResetMiddleRatio={() => {
              setMiddleRatio(0.7);
              window.localStorage.setItem('voicescribe_mid_ratio_v2', '0.7');
            }}
            workspaceRef={workspaceRef}
            rightRail={
              pinnedRefDoc ? (
                <div className="ref-rail-panel">
                  <div className="ref-rail-header">
                    <div className="ref-rail-title">
                      <strong>对照前文：{pinnedRefDoc.title}</strong>
                      <span className="muted">
                        {(pinnedRefDoc.fullText || '').length.toLocaleString()} 字
                      </span>
                    </div>
                    <button
                      className="btn btn-xs btn-secondary"
                      onClick={() => setPinnedRefDoc(null)}
                      title="关闭对照并返回右侧语音流"
                    >
                      切回语音流
                    </button>
                  </div>
                  <div className="ref-rail-body">
                    {pinnedRefDoc.fullText || '（该章暂无正文内容）'}
                  </div>
                </div>
              ) : (
                <SegmentFeed
                  hideHeader
                  segments={session.segments}
                  pendingCount={pendingCount}
                  ollamaEnabled={aiReady}
                  scenarioName={getScenarioPreset(settings.scenarioId).name}
                  batchPolishOnStop={Boolean(settings.batchPolishOnStop)}
                  onToggleBatchPolish={() =>
                    handleUpdateSettings({
                      ...settings,
                      batchPolishOnStop: !settings.batchPolishOnStop
                    })
                  }
                  onFlushBuffered={flushBufferedSegment}
                  isRecording={isRecording}
                  isPaused={isPaused}
                  recordingSeconds={recordingSeconds}
                  audioLevel={audioLevel}
                  isSpeaking={isSpeaking}
                  canRecord={canRecord}
                  recordDisabledReason={recordDisabledReason}
                  onStartRecording={() => void handleStartRecording()}
                  onTogglePause={handleTogglePause}
                  onStopRecording={() => void handleStopRecording()}
                  onForceCut={handleForceCut}
                  onSubmitText={(text) => handleImportRawText(text, 300)}
                  onImportAudioFiles={() => void handleImportAudioFiles()}
                  onOpenImportTextModal={() => setImportTextOpen(true)}
                  onRetryPolish={handleRetryPolish}
                  onWhisperTranscribeSegment={(id, fp) => void handleWhisperTranscribeSegment(id, fp)}
                  onMergeWithPrevious={(id) => void handleMergeWithPrevious(id)}
                  onDeleteSegment={handleDeleteSegment}
                />
              )
            }
          />
        </div>
      </div>

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsInitialTab}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        hotwordCount={hotwordCount}
        whisperStatus={whisperStatus}
        whisperModels={whisperModels}
        downloadProgress={downloadProgress}
        onDownloadModel={(id) => void handleDownloadModel(id)}
        onPickModelFile={() => void handlePickModelFile()}
        onRefreshModels={() => void refreshWhisperModels()}
        ollamaConnected={ollamaConnected}
        ollamaError={ollamaError}
        ollamaModels={ollamaModels}
        ollamaLoading={ollamaLoading}
        onRefreshOllama={() => void refreshOllama()}
        builtinLlmStatus={builtinLlmStatus}
        builtinLlmModels={builtinLlmModels}
        llmDownloadProgress={llmDownloadProgress}
        onDownloadLlmModel={(id) => void handleDownloadLlmModel(id)}
        onPickLlmModelFile={() => void handlePickLlmModelFile()}
        onRefreshLlmModels={() => void refreshBuiltinLlmModels()}
        onDataDirChanged={() => void handleReloadAfterDataDirChange()}
      />

      <ImportTextModal
        open={importTextOpen}
        ollamaReady={aiReady}
        onClose={() => setImportTextOpen(false)}
        onSubmit={handleImportRawText}
      />

      <BookSearchModal
        open={bookSearchOpen}
        bookId={activeBook?.id || 'book_default'}
        bookName={activeBook?.name || '默认作品'}
        initialQuery={bookSearchInitQuery}
        onClose={() => {
          setBookSearchOpen(false);
          setBookSearchInitQuery('');
        }}
        onJumpToChapter={(id) => void handleSelectSession(id)}
        onPinToRightRail={(doc) => {
          setPinnedRefDoc(doc);
          showToast(`已将《${doc.title}》钉在右侧对照阅读`);
        }}
      />

      <WritingCalendarModal
        open={calendarOpen}
        dailyHistory={dailyHistory}
        todayWords={todayWords}
        dailyGoal={dailyGoal}
        onDailyGoalChange={handleDailyGoalChange}
        onClose={() => setCalendarOpen(false)}
      />

      <HelpManualModal
        open={helpOpen}
        shortcuts={settings.shortcuts}
        wakeWord={settings.wakeWord}
        onClose={() => setHelpOpen(false)}
      />

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
