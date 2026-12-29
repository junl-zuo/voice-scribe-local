import React, { useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  ArrowDownToLine,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  CloudRain,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  GitMerge,
  Globe,
  HelpCircle,
  History,
  Lightbulb,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  MapPin,
  MoreHorizontal,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  RefreshCcw,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Sparkles,
  Square,
  Star,
  Stethoscope,
  Timer,
  Trash2,
  Type,
  UserPlus,
  Volume2,
  Wand2,
  X
} from 'lucide-react';
import type {
  CharacterRole,
  ChapterSnapshot,
  ForeshadowNote,
  ScenarioId,
  SessionDocument,
  SessionSummary,
  StoryBible,
  StoryCharacter,
  WorldEntry,
  WorldEntryCategory
} from '../../electron/types';
import { getScenarioUIConfig } from '../presets';
import { AmbientNoisePlayer, type AmbientSoundKind } from '../utils/ambientNoise';
import { formatNovelText } from '../utils/textFormatter';
import { LongTextTtsPlayer, type TtsState } from '../utils/ttsPlayer';
import { ParagraphEditor } from './ParagraphEditor';
import { CheckupModal, ForeshadowModal, SnapshotsModal } from './WriterToolsModals';

export type RightViewMode = 'polished' | 'raw' | 'story' | 'minutes';

interface FullDocumentPanelProps {
  session: SessionDocument;
  sessions: SessionSummary[];
  activeBookName: string;
  activeBookId: string;
  storyBible: StoryBible;
  scenarioId: ScenarioId;
  ollamaReady: boolean;
  lastSavedAt: number | null;
  viewMode: RightViewMode;
  onViewModeChange: (mode: RightViewMode) => void;
  onTitleChange: (title: string) => void;
  onFullTextChange: (text: string) => void;
  cursorPosition: number | null;
  onCursorPositionChange: (pos: number | null) => void;
  onStoryBibleChange: (next: StoryBible) => void;
  onChapterScopeChange: (patch: {
    chapterCharacterIds?: string[];
    chapterWorldEntryIds?: string[];
    chapterPlaces?: string;
  }) => void;
  onMeetingMinutesChange: (minutes: string) => void;
  onExtractStoryNow: () => void;
  extractingStory: boolean;
  onGenerateMinutes: () => void;
  generatingMinutes: boolean;
  onPolishSelection: (start: number, end: number, selectedText: string) => Promise<void>;
  polishingSelection: boolean;
  onRebuildFromSegments: () => void;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
  isRecording: boolean;
  isPaused: boolean;
  recordingSeconds: number;
  audioLevel: number;
  isSpeaking: boolean;
  pendingCount: number;
  canRecord: boolean;
  onStartRecording: () => void;
  onTogglePause: () => void;
  onStopRecording: () => void;
  onForceCut: () => void;
  onGenerateChapterTitles: () => Promise<string[]>;
  onGenerateCreativeNames: (
    category: 'male' | 'female' | 'faction' | 'place' | 'item' | 'book',
    styleHint: string
  ) => Promise<string[]>;
  onNewSession: () => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onExport: (format: 'txt' | 'md' | 'doc') => void;
  onExportRawTranscript: () => void;
  onManualSave: () => void;
  todayWords: number;
  dailyGoal: number;
  onDailyGoalChange: (goal: number) => void;
  onReplaceAcrossBook: (search: string, replace: string) => Promise<void>;
  onCreateSnapshot: (label: string) => void;
  onRestoreSnapshot: (snap: ChapterSnapshot) => void;
  onDeleteSnapshot: (id: string) => void;
  onOpenBookSearch: () => void;
  onOpenCalendar: () => void;
  onOpenHelp: () => void;
  prevChapterTail?: { id: string; title: string; tail: string } | null;
  onSplitChapterAtCursor: (pos: number) => void;
  onMergeIntoPreviousChapter: () => void;
  batchPolishOnStop?: boolean;
  onToggleBatchPolish?: () => void;
  voiceControlActive?: boolean;
  wakeWord?: string;
  onToggleVoiceControl?: () => void;
  rightRail?: React.ReactNode;
  middleRatio?: number;
  draggingMiddle?: boolean;
  onStartDragMiddle?: () => void;
  onResetMiddleRatio?: () => void;
  workspaceRef?: React.RefObject<HTMLDivElement>;
}

function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const FullDocumentPanel: React.FC<FullDocumentPanelProps> = ({
  session,
  sessions,
  activeBookName,
  activeBookId,
  storyBible,
  scenarioId,
  ollamaReady,
  lastSavedAt,
  viewMode,
  onViewModeChange,
  onTitleChange,
  onFullTextChange,
  cursorPosition,
  onCursorPositionChange,
  onStoryBibleChange,
  onChapterScopeChange,
  onMeetingMinutesChange,
  onExtractStoryNow,
  extractingStory,
  onGenerateMinutes,
  generatingMinutes,
  onPolishSelection,
  polishingSelection,
  onRebuildFromSegments,
  sidebarCollapsed,
  onExpandSidebar,
  zenMode,
  onToggleZenMode,
  isRecording,
  isPaused,
  recordingSeconds,
  audioLevel,
  isSpeaking,
  pendingCount,
  canRecord,
  onStartRecording,
  onTogglePause,
  onStopRecording,
  onForceCut,
  onGenerateChapterTitles,
  onGenerateCreativeNames,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  onExport,
  onExportRawTranscript,
  onManualSave,
  todayWords,
  dailyGoal,
  onDailyGoalChange,
  onReplaceAcrossBook,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onOpenBookSearch,
  onOpenCalendar,
  onOpenHelp,
  prevChapterTail,
  onSplitChapterAtCursor,
  onMergeIntoPreviousChapter,
  batchPolishOnStop = false,
  onToggleBatchPolish,
  voiceControlActive = false,
  wakeWord = '魔法小灵',
  onToggleVoiceControl,
  rightRail,
  middleRatio = 0.7,
  draggingMiddle = false,
  onStartDragMiddle,
  onResetMiddleRatio,
  workspaceRef
}) => {
  const [copied, setCopied] = useState<'none' | 'raw' | 'platform'>('none');
  const [showHistory, setShowHistory] = useState(false);
  const [openMenu, setOpenMenu] = useState<'none' | 'copy' | 'typo' | 'tts' | 'ambient' | 'more'>('none');
  const [charStats, setCharStats] = useState<
    Record<string, { chapterCount: number; lastChapterTitle: string }>
  >({});
  const [showPrevTail, setShowPrevTail] = useState(false);
  const [ambientKind, setAmbientKind] = useState<AmbientSoundKind>('off');
  const [ambientVolume, setAmbientVolume] = useState(0.3);
  const ambientPlayerRef = useRef<AmbientNoisePlayer | null>(null);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [foreshadowOpen, setForeshadowOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [checkupOpen, setCheckupOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(dailyGoal));
  const savedPrefs = (() => {
    try {
      return JSON.parse(window.localStorage.getItem('voicescribe_editor_prefs_v1') || '{}') as {
        editorFont?: 'serif' | 'sans';
        editorSize?: 'sm' | 'md' | 'lg';
        editorLineHeight?: 'tight' | 'normal' | 'loose';
        paraGap?: 'none' | 'half' | 'wide';
        fmtIndent?: boolean;
        fmtBlankLine?: boolean;
        fmtFixQuotes?: boolean;
        ttsRate?: number;
      };
    } catch {
      return {};
    }
  })();

  const [historyScope, setHistoryScope] = useState<'book' | 'all'>('book');
  const [editorFont, setEditorFont] = useState<'serif' | 'sans'>(savedPrefs.editorFont || 'sans');
  const [editorSize, setEditorSize] = useState<'sm' | 'md' | 'lg'>(savedPrefs.editorSize || 'md');
  const [editorLineHeight, setEditorLineHeight] = useState<'tight' | 'normal' | 'loose'>(
    savedPrefs.editorLineHeight || 'normal'
  );
  const [paraGap, setParaGap] = useState<'none' | 'half' | 'wide'>(savedPrefs.paraGap || 'half');
  const [fmtIndent, setFmtIndent] = useState(savedPrefs.fmtIndent ?? true);
  const [fmtBlankLine, setFmtBlankLine] = useState(savedPrefs.fmtBlankLine ?? false);
  const [fmtFixQuotes, setFmtFixQuotes] = useState(savedPrefs.fmtFixQuotes ?? true);
  const [undoFormatSnapshot, setUndoFormatSnapshot] = useState<string | null>(null);
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number } | null>(null);
  const [plotSearch, setPlotSearch] = useState('');

  // Writing Sprint / Pomodoro Timer
  const [sprintMenuOpen, setSprintMenuOpen] = useState(false);
  const [sprintTotalSec, setSprintTotalSec] = useState(0);
  const [sprintRemainSec, setSprintRemainSec] = useState(0);
  const [sprintStartWords, setSprintStartWords] = useState(0);
  const [sprintSummary, setSprintSummary] = useState<string | null>(null);
  const todayWordsRef = useRef(todayWords);
  useEffect(() => {
    todayWordsRef.current = todayWords;
  }, [todayWords]);

  useEffect(() => {
    if (sprintRemainSec <= 0) return;
    const id = window.setInterval(() => {
      setSprintRemainSec((prev) => {
        if (prev <= 1) {
          const gained = Math.max(0, todayWordsRef.current - sprintStartWords);
          const mins = Math.max(1, Math.round(sprintTotalSec / 60));
          const speed = Math.round((gained / mins) * 60);
          setSprintSummary(
            `冲刺完成！用时 ${mins} 分钟，净增 +${gained.toLocaleString()} 字（时速 ${speed.toLocaleString()} 字/小时）`
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sprintRemainSec, sprintStartWords, sprintTotalSec]);

  const startSprint = (minutes: number) => {
    setSprintSummary(null);
    setSprintStartWords(todayWords);
    setSprintTotalSec(minutes * 60);
    setSprintRemainSec(minutes * 60);
    setSprintMenuOpen(false);
  };

  const stopSprintEarly = () => {
    const elapsedSec = Math.max(1, sprintTotalSec - sprintRemainSec);
    const gained = Math.max(0, todayWords - sprintStartWords);
    const mins = Math.max(1, Math.round(elapsedSec / 60));
    const speed = Math.round((gained / (elapsedSec / 60)) * 60);
    setSprintRemainSec(0);
    setSprintSummary(
      `已结束冲刺：用时约 ${mins} 分钟，净增 +${gained.toLocaleString()} 字（时速 ${speed.toLocaleString()} 字/小时）`
    );
  };

  const [ttsState, setTtsState] = useState<TtsState>({
    speaking: false,
    paused: false,
    currentChunk: 0,
    totalChunks: 0
  });
  const [ttsRate, setTtsRate] = useState(savedPrefs.ttsRate || 1.1);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'voicescribe_editor_prefs_v1',
        JSON.stringify({
          editorFont,
          editorSize,
          editorLineHeight,
          paraGap,
          fmtIndent,
          fmtBlankLine,
          fmtFixQuotes,
          ttsRate
        })
      );
    } catch {
      // ignore
    }
  }, [editorFont, editorSize, editorLineHeight, paraGap, fmtIndent, fmtBlankLine, fmtFixQuotes, ttsRate]);
  const [ttsVoices, setTtsVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsVoiceName, setTtsVoiceName] = useState('');
  const ttsPlayerRef = useRef<LongTextTtsPlayer | null>(null);

  const [newCharName, setNewCharName] = useState('');
  const [newCharRole, setNewCharRole] = useState<CharacterRole>('supporting');
  const [newCharRelation, setNewCharRelation] = useState('');
  const [newCharAliases, setNewCharAliases] = useState('');
  const [newCharTraits, setNewCharTraits] = useState('');
  const [newCharNotes, setNewCharNotes] = useState('');
  const [showAddCharForm, setShowAddCharForm] = useState(false);
  const [chapterCharQuery, setChapterCharQuery] = useState('');
  const [charSearch, setCharSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | CharacterRole>('all');
  const [expandedCharId, setExpandedCharId] = useState<string | null>(null);
  const [titleCandidates, setTitleCandidates] = useState<string[]>([]);
  const [generatingTitles, setGeneratingTitles] = useState(false);

  const [nameCategory, setNameCategory] = useState<
    'male' | 'female' | 'faction' | 'place' | 'item' | 'book'
  >('male');
  const [nameStyle, setNameStyle] = useState('');
  const [nameCandidates, setNameCandidates] = useState<string[]>([]);
  const [generatingNames, setGeneratingNames] = useState(false);

  // World entries state
  const [worldCatFilter, setWorldCatFilter] = useState<'all' | WorldEntryCategory>('all');
  const [worldSearch, setWorldSearch] = useState('');
  const [showAddWorldForm, setShowAddWorldForm] = useState(false);
  const [newWorldName, setNewWorldName] = useState('');
  const [newWorldCat, setNewWorldCat] = useState<WorldEntryCategory>('place');
  const [newWorldAliases, setNewWorldAliases] = useState('');
  const [newWorldDesc, setNewWorldDesc] = useState('');

  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const player = new LongTextTtsPlayer((st) => setTtsState(st));
    ttsPlayerRef.current = player;
    const loadVoices = () => {
      const list = player.getVoices();
      setTtsVoices(list);
      if (list.length > 0) {
        setTtsVoiceName((prev) => prev || list[0].name);
      }
    };
    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
    return () => {
      player.stop();
    };
  }, []);

  useEffect(() => {
    const ambient = new AmbientNoisePlayer();
    ambientPlayerRef.current = ambient;
    return () => {
      ambient.stop();
    };
  }, []);

  useEffect(() => {
    ambientPlayerRef.current?.setMutedForVoice(isRecording && !isPaused);
  }, [isRecording, isPaused]);

  useEffect(() => {
    const onVoiceTts = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          action: 'start' | 'stop' | 'pause' | 'resume' | 'rate' | 'speak_text';
          mode?: 'full' | 'from_paragraph' | 'from_last_paragraph' | 'last_chars';
          value?: number;
          rateAction?: 'faster' | 'slower' | 'normal';
          text?: string;
        }>
      ).detail;
      if (!detail || detail.action === 'stop') {
        ttsPlayerRef.current?.stop();
        return;
      }
      if (detail.action === 'pause') {
        ttsPlayerRef.current?.pause();
        return;
      }
      if (detail.action === 'resume') {
        ttsPlayerRef.current?.resume();
        return;
      }
      if (detail.action === 'rate') {
        setTtsRate((prev) => {
          const next =
            detail.rateAction === 'faster'
              ? Math.min(2.0, Number((prev + 0.2).toFixed(1)))
              : detail.rateAction === 'slower'
                ? Math.max(0.7, Number((prev - 0.2).toFixed(1)))
                : 1.1;
          ttsPlayerRef.current?.setRate(next);
          return next;
        });
        return;
      }
      if (detail.action === 'speak_text' && detail.text) {
        const player = ttsPlayerRef.current;
        if (player) {
          player.setRate(ttsRate);
          player.setVoiceName(ttsVoiceName);
          player.start(detail.text);
        }
        return;
      }
      const raw = session.fullText.trim();
      if (!raw) return;
      const player = ttsPlayerRef.current;
      if (!player) return;

      let textToRead = raw;
      const paras = raw
        .replace(/\r\n/g, '\n')
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean);

      if (detail.mode === 'from_paragraph') {
        const idx = Math.max(0, Math.min(paras.length - 1, (detail.value || 1) - 1));
        textToRead = paras.slice(idx).join('\n');
      } else if (detail.mode === 'from_last_paragraph') {
        const count = Math.max(1, detail.value || 1);
        const startIdx = Math.max(0, paras.length - count);
        textToRead = paras.slice(startIdx).join('\n');
      } else if (detail.mode === 'last_chars') {
        const n = Math.max(20, detail.value || 300);
        textToRead = raw.slice(-n);
      }

      if (!textToRead.trim()) return;
      player.setRate(ttsRate);
      player.setVoiceName(ttsVoiceName);
      player.start(textToRead);
    };

    const onVoiceAmbient = (e: Event) => {
      const kind = (e as CustomEvent<AmbientSoundKind>).detail;
      if (!kind) return;
      setAmbientKind(kind);
      ambientPlayerRef.current?.setVolume(ambientVolume);
      ambientPlayerRef.current?.play(kind);
    };

    const onVoiceSprint = (e: Event) => {
      const minutes = (e as CustomEvent<number>).detail;
      if (Number.isFinite(minutes) && minutes > 0) {
        startSprint(minutes);
      }
    };

    const onVoiceUi = (e: Event) => {
      const detail = (
        e as CustomEvent<
          | { action: 'open_tool'; tool: 'foreshadow' | 'checkup' | 'snapshots' }
          | { action: 'toggle_prev_tail' }
          | { action: 'editor_font'; font: 'serif' | 'sans' }
          | { action: 'editor_size'; sizeAction: 'larger' | 'smaller' | 'normal' }
        >
      ).detail;
      if (!detail) return;
      if (detail.action === 'open_tool') {
        if (detail.tool === 'foreshadow') setForeshadowOpen(true);
        else if (detail.tool === 'checkup') setCheckupOpen(true);
        else if (detail.tool === 'snapshots') setSnapshotsOpen(true);
      } else if (detail.action === 'toggle_prev_tail') {
        setShowPrevTail((v) => !v);
      } else if (detail.action === 'editor_font') {
        setEditorFont(detail.font);
      } else if (detail.action === 'editor_size') {
        setEditorSize((prev) => {
          if (detail.sizeAction === 'normal') return 'md';
          if (detail.sizeAction === 'larger') return prev === 'sm' ? 'md' : 'lg';
          return prev === 'lg' ? 'md' : 'sm';
        });
      }
    };

    window.addEventListener('lingbi:tts', onVoiceTts);
    window.addEventListener('lingbi:ambient', onVoiceAmbient);
    window.addEventListener('lingbi:sprint', onVoiceSprint);
    window.addEventListener('lingbi:ui', onVoiceUi);
    return () => {
      window.removeEventListener('lingbi:tts', onVoiceTts);
      window.removeEventListener('lingbi:ambient', onVoiceAmbient);
      window.removeEventListener('lingbi:sprint', onVoiceSprint);
      window.removeEventListener('lingbi:ui', onVoiceUi);
    };
  }, [ambientVolume, session.fullText, ttsRate, ttsVoiceName]);

  useEffect(() => {
    if (viewMode !== 'story' || scenarioId !== 'novel' || storyBible.characters.length === 0) {
      return;
    }
    const names = storyBible.characters.map((c) => c.name.trim()).filter(Boolean);
    if (names.length === 0) return;
    let cancelled = false;
    void window.voiceAPI.getBookCharacterStats({ bookId: activeBookId, names }).then((res) => {
      if (!cancelled) setCharStats(res);
    });
    return () => {
      cancelled = true;
    };
  }, [activeBookId, scenarioId, storyBible.characters, viewMode]);

  useEffect(() => {
    // Stop TTS when switching chapters
    ttsPlayerRef.current?.stop();
    setUndoFormatSnapshot(null);
  }, [session.id]);

  useEffect(() => {
    const onFindHotkey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
        e.preventDefault();
        setFindBarOpen(true);
      } else if (e.key === 'Escape' && findBarOpen) {
        setFindBarOpen(false);
      }
    };
    window.addEventListener('keydown', onFindHotkey);
    return () => window.removeEventListener('keydown', onFindHotkey);
  }, [findBarOpen]);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [openMenu]);

  const ui = getScenarioUIConfig(scenarioId);

  const filteredSessions =
    historyScope === 'book'
      ? sessions.filter((s) => (s.bookId || 'book_default') === activeBookId)
      : sessions;

  const rawCombined = session.segments
    .map((s) => s.rawText.trim())
    .filter(Boolean)
    .join('\n');

  const displayText =
    viewMode === 'polished'
      ? session.fullText
      : viewMode === 'raw'
        ? rawCombined
        : viewMode === 'minutes'
          ? session.meetingMinutes || ''
          : '';

  const charCount = session.fullText.length;
  const foreshadowNotes: ForeshadowNote[] = storyBible.foreshadows || [];
  const unresolvedForeshadowCount = foreshadowNotes.filter((n) => !n.resolved).length;
  const findMatchCount =
    findQuery && session.fullText ? session.fullText.split(findQuery).length - 1 : 0;
  const goalPercent = dailyGoal > 0 ? Math.min(100, Math.round((todayWords / dailyGoal) * 100)) : 0;

  const handleReplaceInCurrentChapter = () => {
    if (!findQuery || findMatchCount === 0) return;
    onFullTextChange(session.fullText.split(findQuery).join(replaceQuery));
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const handleOneClickFormat = () => {
    if (!session.fullText.trim()) return;
    setUndoFormatSnapshot(session.fullText);
    const formatted = formatNovelText(session.fullText, {
      indent: fmtIndent,
      blankLineBetween: fmtBlankLine,
      cleanWhitespace: true,
      fixQuotes: fmtFixQuotes
    });
    onFullTextChange(formatted);
    setOpenMenu('none');
  };

  const handleUndoFormat = () => {
    if (undoFormatSnapshot === null) return;
    onFullTextChange(undoFormatSnapshot);
    setUndoFormatSnapshot(null);
    setOpenMenu('none');
  };

  const handleStartTts = (mode: 'full' | 'cursor') => {
    const player = ttsPlayerRef.current;
    if (!player) return;
    player.setRate(ttsRate);
    player.setVoiceName(ttsVoiceName);

    let textToRead = session.fullText;
    if (mode === 'cursor') {
      if (selectionRange && selectionRange.end > selectionRange.start) {
        textToRead = session.fullText.slice(selectionRange.start, selectionRange.end);
      } else if (cursorPosition !== null && cursorPosition < session.fullText.length) {
        textToRead = session.fullText.slice(cursorPosition);
      }
    }
    if (!textToRead.trim()) return;
    player.start(textToRead);
    setOpenMenu('none');
  };

  const handleCopy = async (mode: 'raw' | 'platform' = 'raw') => {
    let textToCopy =
      viewMode === 'story'
        ? [
            `# ${session.title} - 设定与剧情`,
            '',
            '## 人物列表',
            ...storyBible.characters.map(
              (c) => `- **${c.name}**${c.aliases ? `（常见误写：${c.aliases}）` : ''}：${c.notes}`
            ),
            '',
            '## 专有名词 / 热词',
            storyBible.glossary || '无',
            '',
            '## 故事框架与大纲',
            storyBible.outline || '无',
            '',
            '## 实时剧情脉络',
            ...storyBible.plotEvents.map((e, i) => `${i + 1}. ${e.summary}`)
          ].join('\n')
        : displayText;

    if (!textToCopy.trim()) return;
    if (mode === 'platform' && viewMode !== 'story') {
      textToCopy = textToCopy
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.replace(/^[\s\u3000]+/, '').trimEnd())
        .filter((line) => line.length > 0)
        .join('\n\n');
    }
    await navigator.clipboard.writeText(textToCopy);
    setCopied(mode);
    setOpenMenu('none');
    setTimeout(() => setCopied('none'), 1600);
  };

  const handleClickAiTitles = async () => {
    setGeneratingTitles(true);
    try {
      const list = await onGenerateChapterTitles();
      setTitleCandidates(list);
    } finally {
      setGeneratingTitles(false);
    }
  };

  const handleApplyCandidateTitle = (picked: string) => {
    const prefixMatch = session.title.match(/^(第[\d一二三四五六七八九十百千]+[章节回])\s*/);
    const nextTitle = prefixMatch ? `${prefixMatch[1]} ${picked}` : picked;
    onTitleChange(nextTitle);
    setTitleCandidates([]);
  };

  const handleClickGenerateNames = async () => {
    setGeneratingNames(true);
    try {
      const list = await onGenerateCreativeNames(nameCategory, nameStyle);
      setNameCandidates(list);
    } finally {
      setGeneratingNames(false);
    }
  };

  const handleAdoptGeneratedName = (name: string) => {
    if (nameCategory === 'male' || nameCategory === 'female') {
      if (storyBible.characters.some((c) => c.name.trim() === name)) return;
      onStoryBibleChange({
        ...storyBible,
        characters: [
          ...storyBible.characters,
          {
            id: `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name,
            aliases: '',
            notes: nameStyle.trim() || (nameCategory === 'male' ? '男角色' : '女角色')
          }
        ]
      });
    } else if (nameCategory === 'book') {
      void navigator.clipboard.writeText(name);
    } else {
      const existing = (storyBible.glossary || '')
        .split(/[\n,，、;；]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      if (!existing.includes(name)) {
        onStoryBibleChange({
          ...storyBible,
          glossary: [...existing, name].join('、')
        });
      }
    }
  };

  const handleAddCharacter = () => {
    const name = newCharName.trim();
    if (!name) return;
    const newId = `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextChar: StoryCharacter = {
      id: newId,
      name,
      role: newCharRole,
      relationToProtagonist: newCharRole === 'protagonist' ? '' : newCharRelation.trim(),
      aliases: newCharAliases.trim(),
      traits: newCharTraits.trim(),
      notes: newCharNotes.trim(),
      history: []
    };
    onStoryBibleChange({
      ...storyBible,
      characters: [...storyBible.characters, nextChar]
    });
    // Automatically select newly added character into the current chapter
    const prevIds = session.chapterCharacterIds || [];
    onChapterScopeChange({
      chapterCharacterIds: prevIds.includes(newId) ? prevIds : [...prevIds, newId]
    });
    setNewCharName('');
    setNewCharRole('supporting');
    setNewCharRelation('');
    setNewCharAliases('');
    setNewCharTraits('');
    setNewCharNotes('');
    setShowAddCharForm(false);
  };

  const handleToggleChapterCharacter = (charId: string) => {
    const prevIds = session.chapterCharacterIds || [];
    const nextIds = prevIds.includes(charId)
      ? prevIds.filter((id) => id !== charId)
      : [...prevIds, charId];
    onChapterScopeChange({ chapterCharacterIds: nextIds });
  };

  const handleUpdateCharacter = (id: string, patch: Partial<StoryCharacter>) => {
    onStoryBibleChange({
      ...storyBible,
      characters: storyBible.characters.map((c) => (c.id === id ? { ...c, ...patch } : c))
    });
  };

  const handleDeleteCharacter = (id: string) => {
    onStoryBibleChange({
      ...storyBible,
      characters: storyBible.characters.filter((c) => c.id !== id)
    });
  };

  const handleDeletePlotEvent = (id: string) => {
    onStoryBibleChange({
      ...storyBible,
      plotEvents: storyBible.plotEvents.filter((e) => e.id !== id)
    });
  };

  const handleAddWorldEntry = () => {
    const cleanName = newWorldName.trim();
    if (!cleanName) return;
    const newId = `we_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const nextEntry: WorldEntry = {
      id: newId,
      name: cleanName,
      category: newWorldCat,
      aliases: newWorldAliases.trim(),
      description: newWorldDesc.trim()
    };
    onStoryBibleChange({
      ...storyBible,
      worldEntries: [nextEntry, ...(storyBible.worldEntries || [])]
    });
    const prevIds = session.chapterWorldEntryIds || [];
    if (!prevIds.includes(newId)) {
      onChapterScopeChange({ chapterWorldEntryIds: [...prevIds, newId] });
    }
    setNewWorldName('');
    setNewWorldAliases('');
    setNewWorldDesc('');
    setShowAddWorldForm(false);
  };

  const handleDeleteWorldEntry = (id: string) => {
    onStoryBibleChange({
      ...storyBible,
      worldEntries: (storyBible.worldEntries || []).filter((w) => w.id !== id)
    });
    const prevIds = session.chapterWorldEntryIds || [];
    if (prevIds.includes(id)) {
      onChapterScopeChange({ chapterWorldEntryIds: prevIds.filter((x) => x !== id) });
    }
  };

  const handleToggleChapterWorldEntry = (id: string) => {
    const prevIds = session.chapterWorldEntryIds || [];
    const exists = prevIds.includes(id);
    onChapterScopeChange({
      chapterWorldEntryIds: exists ? prevIds.filter((x) => x !== id) : [...prevIds, id]
    });
  };

  return (
    <section className={`panel panel-right ${zenMode ? 'is-zen' : ''}`}>
      {/* Ultra-Clean Single-Row Editorial Bar */}
      <div className="editorial-topbar" ref={menuRef}>
        <div className="editorial-left">
          {sidebarCollapsed && !zenMode && (
            <button
              className="nav-icon-btn"
              onClick={onExpandSidebar}
              title="展开书库侧栏"
            >
              <PanelLeftOpen size={15} />
            </button>
          )}
          <nav className="editorial-tabs">
          <button
            className={viewMode === 'polished' ? 'active' : ''}
            onClick={() => onViewModeChange('polished')}
          >
            {ui.polishedTabLabel}
          </button>
          <button
            className={viewMode === 'raw' ? 'active' : ''}
            onClick={() => onViewModeChange('raw')}
          >
            纯原文
          </button>
          {ui.showStoryTab && (
            <button
              className={viewMode === 'story' ? 'active' : ''}
              onClick={() => onViewModeChange('story')}
            >
              <BookOpen size={13} />
              <span>{ui.storyTabLabel}</span>
              {storyBible.characters.length > 0 && (
                <em className="tab-count">{storyBible.characters.length}</em>
              )}
            </button>
          )}
          {ui.showMinutesTab && (
            <button
              className={viewMode === 'minutes' ? 'active' : ''}
              onClick={() => onViewModeChange('minutes')}
            >
              <ClipboardList size={13} />
              <span>会议纪要</span>
            </button>
          )}
        </nav>
        </div>

        <div className="editorial-actions">
          {viewMode === 'polished' &&
            selectionRange &&
            selectionRange.end > selectionRange.start && (
              <button
                className="btn btn-xs btn-primary"
                disabled={!ollamaReady || polishingSelection}
                onClick={() => {
                  const text = session.fullText.slice(selectionRange.start, selectionRange.end);
                  void onPolishSelection(selectionRange.start, selectionRange.end, text).then(() =>
                    setSelectionRange(null)
                  );
                }}
              >
                {polishingSelection ? (
                  <Loader2 size={12} className="spin" />
                ) : (
                  <Sparkles size={12} />
                )}
                <span>校对选中 ({selectionRange.end - selectionRange.start}字)</span>
              </button>
            )}

          <button
            className="btn btn-xs btn-ghost"
            onClick={() => setForeshadowOpen(true)}
            title="伏笔与灵感便签（随时记脑洞，标记已填坑）"
          >
            <Lightbulb size={13} />
            <span>便签</span>
            {unresolvedForeshadowCount > 0 && (
              <em className="tab-count">{unresolvedForeshadowCount}</em>
            )}
          </button>

          <div className="popover-anchor">
            <button
              className={`btn btn-xs btn-ghost ${openMenu === 'copy' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'copy' ? 'none' : 'copy'))}
              title="原样复制或平台发文纯净复制"
            >
              {copied !== 'none' ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied === 'platform' ? '已纯净复制' : copied === 'raw' ? '已复制' : '复制'}</span>
            </button>
            {openMenu === 'copy' && (
              <div className="popover-menu popover-menu-list" style={{ minWidth: 215 }}>
                <button onClick={() => void handleCopy('raw')}>
                  <Copy size={13} /> 原样复制全文
                </button>
                <button onClick={() => void handleCopy('platform')}>
                  <AlignLeft size={13} /> 平台发文纯净复制（去缩进）
                </button>
              </div>
            )}
          </div>

          {/* Read Aloud (TTS) Popover */}
          <div className="popover-anchor">
            <button
              className={`btn btn-xs ${
                ttsState.speaking ? 'btn-primary' : 'btn-ghost'
              } ${openMenu === 'tts' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'tts' ? 'none' : 'tts'))}
              disabled={!session.fullText.trim() && !ttsState.speaking}
              title="朗读正文听校"
            >
              <Volume2 size={13} />
              <span>{ttsState.speaking ? '朗读中' : '朗读'}</span>
            </button>
            {openMenu === 'tts' && (
              <div className="popover-menu" style={{ minWidth: 236 }}>
                <div className="popover-section-label">语音朗读（写完听校）</div>
                <div className="popover-pill-row">
                  <button onClick={() => handleStartTts('full')}>从头朗读</button>
                  <button onClick={() => handleStartTts('cursor')}>
                    {selectionRange && selectionRange.end > selectionRange.start
                      ? '读选中段'
                      : '从光标起读'}
                  </button>
                </div>

                <div className="popover-section-label">朗读语速 ({ttsRate.toFixed(2)}x)</div>
                <div className="popover-pill-row">
                  {[0.9, 1.1, 1.3, 1.6].map((r) => (
                    <button
                      key={r}
                      className={ttsRate === r ? 'active' : ''}
                      onClick={() => {
                        setTtsRate(r);
                        ttsPlayerRef.current?.setRate(r);
                      }}
                    >
                      {r}x
                    </button>
                  ))}
                </div>

                {ttsVoices.length > 0 && (
                  <>
                    <div className="popover-section-label">系统音色</div>
                    <select
                      className="popover-select"
                      value={ttsVoiceName}
                      onChange={(e) => {
                        setTtsVoiceName(e.target.value);
                        ttsPlayerRef.current?.setVoiceName(e.target.value);
                      }}
                    >
                      {ttsVoices.map((v) => (
                        <option key={v.name} value={v.name}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {ttsState.speaking && (
                  <div className="popover-pill-row">
                    <button
                      onClick={() =>
                        ttsState.paused
                          ? ttsPlayerRef.current?.resume()
                          : ttsPlayerRef.current?.pause()
                      }
                    >
                      {ttsState.paused ? '继续' : '暂停'}
                    </button>
                    <button onClick={() => ttsPlayerRef.current?.stop()}>停止朗读</button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Typography & One-Click Format Popover */}
          <div className="popover-anchor">
            <button
              className={`btn btn-xs btn-ghost ${openMenu === 'typo' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'typo' ? 'none' : 'typo'))}
              title="一键排版、缩进隔行与字体设置"
            >
              <Type size={13} />
              <span>排版</span>
              <ChevronDown size={11} />
            </button>
            {openMenu === 'typo' && (
              <div className="popover-menu" style={{ minWidth: 224 }}>
                <div className="popover-section-label">一键正文排版</div>
                <label className="popover-check">
                  <input
                    type="checkbox"
                    checked={fmtIndent}
                    onChange={(e) => setFmtIndent(e.target.checked)}
                  />
                  <span>段首空两格（全角缩进）</span>
                </label>
                <label className="popover-check">
                  <input
                    type="checkbox"
                    checked={fmtBlankLine}
                    onChange={(e) => setFmtBlankLine(e.target.checked)}
                  />
                  <span>段间插入整行空行</span>
                </label>
                <label className="popover-check">
                  <input
                    type="checkbox"
                    checked={fmtFixQuotes}
                    onChange={(e) => setFmtFixQuotes(e.target.checked)}
                  />
                  <span>自动修中文弯引号（“”）与省略号</span>
                </label>
                <div className="inline-row">
                  <button
                    className="btn btn-xs btn-primary"
                    style={{ flex: 1 }}
                    disabled={!session.fullText.trim()}
                    onClick={handleOneClickFormat}
                  >
                    <AlignLeft size={12} /> 一键排版
                  </button>
                  {undoFormatSnapshot !== null && (
                    <button
                      className="btn btn-xs btn-secondary"
                      onClick={handleUndoFormat}
                      title="恢复排版前的正文"
                    >
                      <RotateCcw size={12} /> 撤销
                    </button>
                  )}
                </div>

                <div className="popover-divider" />
                <div className="popover-section-label">正文字体</div>
                <div className="popover-pill-row">
                  <button
                    className={editorFont === 'serif' ? 'active' : ''}
                    onClick={() => setEditorFont('serif')}
                  >
                    书卷宋体
                  </button>
                  <button
                    className={editorFont === 'sans' ? 'active' : ''}
                    onClick={() => setEditorFont('sans')}
                  >
                    现代黑体
                  </button>
                </div>
                <div className="popover-section-label">文字大小</div>
                <div className="popover-pill-row">
                  <button
                    className={editorSize === 'sm' ? 'active' : ''}
                    onClick={() => setEditorSize('sm')}
                  >
                    紧凑
                  </button>
                  <button
                    className={editorSize === 'md' ? 'active' : ''}
                    onClick={() => setEditorSize('md')}
                  >
                    舒适
                  </button>
                  <button
                    className={editorSize === 'lg' ? 'active' : ''}
                    onClick={() => setEditorSize('lg')}
                  >
                    大字
                  </button>
                </div>
                <div className="popover-section-label">段间距（半行呼吸感）</div>
                <div className="popover-pill-row">
                  <button
                    className={paraGap === 'none' ? 'active' : ''}
                    onClick={() => setParaGap('none')}
                  >
                    紧密
                  </button>
                  <button
                    className={paraGap === 'half' ? 'active' : ''}
                    onClick={() => setParaGap('half')}
                  >
                    半行(推荐)
                  </button>
                  <button
                    className={paraGap === 'wide' ? 'active' : ''}
                    onClick={() => setParaGap('wide')}
                  >
                    宽松
                  </button>
                </div>
                <div className="popover-section-label">行高间距</div>
                <div className="popover-pill-row">
                  <button
                    className={editorLineHeight === 'tight' ? 'active' : ''}
                    onClick={() => setEditorLineHeight('tight')}
                  >
                    紧凑
                  </button>
                  <button
                    className={editorLineHeight === 'normal' ? 'active' : ''}
                    onClick={() => setEditorLineHeight('normal')}
                  >
                    适中
                  </button>
                  <button
                    className={editorLineHeight === 'loose' ? 'active' : ''}
                    onClick={() => setEditorLineHeight('loose')}
                  >
                    宽松
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Offline Ambient White Noise Popover */}
          <div className="popover-anchor">
            <button
              className={`btn btn-xs ${
                ambientKind !== 'off' ? 'btn-primary' : 'btn-ghost'
              } ${openMenu === 'ambient' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'ambient' ? 'none' : 'ambient'))}
              title="离线氛围白噪音（录音时自动静音避让）"
            >
              <CloudRain size={13} />
            </button>
            {openMenu === 'ambient' && (
              <div className="popover-menu" style={{ minWidth: 220 }}>
                <div className="popover-section-label">离线氛围白噪音</div>
                <div className="popover-pill-row">
                  {(
                    [
                      ['off', '关闭'],
                      ['rain', '雨声'],
                      ['wind', '夜风'],
                      ['stream', '溪流']
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      className={ambientKind === k ? 'active' : ''}
                      onClick={() => {
                        setAmbientKind(k);
                        ambientPlayerRef.current?.setVolume(ambientVolume);
                        ambientPlayerRef.current?.play(k);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="popover-section-label">
                  音量: {Math.round(ambientVolume * 100)}%
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.9}
                  step={0.05}
                  value={ambientVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setAmbientVolume(v);
                    ambientPlayerRef.current?.setVolume(v);
                  }}
                />
                <div className="field-hint">
                  纯本地合成，零网络依赖；开始语音录入时会自动静音避让。
                </div>
              </div>
            )}
          </div>

          {/* More / Export Popover */}
          <div className="popover-anchor">
            <button
              className={`btn btn-xs btn-ghost ${openMenu === 'more' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'more' ? 'none' : 'more'))}
              title="保存、导出、历史与路径"
            >
              <MoreHorizontal size={15} />
            </button>
            {openMenu === 'more' && (
              <div className="popover-menu popover-menu-list">
                <button
                  onClick={() => {
                    setFindBarOpen(true);
                    setOpenMenu('none');
                  }}
                >
                  <Search size={13} /> 查找与替换 (Ctrl+F)
                </button>
                <button
                  onClick={() => {
                    onOpenBookSearch();
                    setOpenMenu('none');
                  }}
                >
                  <BookOpen size={13} /> 全书剧情检索对照 (Ctrl+Shift+F)
                </button>
                <button
                  onClick={() => {
                    setCheckupOpen(true);
                    setOpenMenu('none');
                  }}
                  disabled={!session.fullText.trim()}
                >
                  <Stethoscope size={13} /> 文稿体检 (口癖 / 重复词)
                </button>
                <button
                  onClick={() => {
                    setSnapshotsOpen(true);
                    setOpenMenu('none');
                  }}
                >
                  <Clock size={13} /> 章节时光机 ({session.snapshots?.length || 0})
                </button>
                <div className="popover-divider" />
                <button
                  onClick={() => {
                    const pos =
                      cursorPosition !== null &&
                      cursorPosition > 0 &&
                      cursorPosition < session.fullText.length
                        ? cursorPosition
                        : Math.floor(session.fullText.length / 2);
                    onSplitChapterAtCursor(pos);
                    setOpenMenu('none');
                  }}
                  disabled={session.fullText.trim().length < 20}
                  title="从当前光标位置将后半部分拆成新的一章（未定位光标时默认从中间拆）"
                >
                  <Scissors size={13} /> 从光标处拆分为下一章
                </button>
                <button
                  onClick={() => {
                    onMergeIntoPreviousChapter();
                    setOpenMenu('none');
                  }}
                  disabled={!prevChapterTail}
                  title="把本章内容追加到上一章末尾并删除本章"
                >
                  <GitMerge size={13} /> 合并到上一章
                </button>
                <div className="popover-divider" />
                <button
                  onClick={() => {
                    onOpenHelp();
                    setOpenMenu('none');
                  }}
                >
                  <HelpCircle size={13} /> 灵笔使用说明书与语音口令
                </button>
                <div className="popover-divider" />
                <button
                  onClick={() => {
                    onManualSave();
                    setOpenMenu('none');
                  }}
                >
                  <Save size={13} /> 立即保存
                </button>
                <button
                  onClick={() => {
                    onExport('txt');
                    setOpenMenu('none');
                  }}
                  disabled={!session.fullText && !session.meetingMinutes}
                >
                  <Download size={13} /> 导出为 TXT
                </button>
                <button
                  onClick={() => {
                    onExport('md');
                    setOpenMenu('none');
                  }}
                  disabled={!session.fullText && !session.meetingMinutes}
                >
                  <Download size={13} /> 导出为 Markdown
                </button>
                <button
                  onClick={() => {
                    onExport('doc');
                    setOpenMenu('none');
                  }}
                  disabled={!session.fullText && !session.meetingMinutes}
                >
                  <Download size={13} /> 导出为 Word (.doc)
                </button>
                <button
                  onClick={() => {
                    onExportRawTranscript();
                    setOpenMenu('none');
                  }}
                  disabled={!session.segments.some((s) => s.rawText.trim())}
                  title="一键导出未经 AI 校对的原始语音转写记录"
                >
                  <Download size={13} /> 导出语音纯原文 (.txt)
                </button>
                <div className="popover-divider" />
                <button
                  onClick={() => {
                    onManualSave();
                    void window.voiceAPI.revealSessionFile(session.id);
                    setOpenMenu('none');
                  }}
                >
                  <FolderOpen size={13} /> 打开本地文件路径
                </button>
                <button
                  onClick={() => {
                    setShowHistory((v) => !v);
                    setOpenMenu('none');
                  }}
                >
                  <History size={13} /> 历史文稿 ({sessions.length})
                </button>
                <button
                  onClick={() => {
                    onNewSession();
                    setOpenMenu('none');
                  }}
                >
                  <FilePlus2 size={13} /> 新建空白文稿
                </button>
                {viewMode === 'polished' && session.isManuallyEdited && (
                  <>
                    <div className="popover-divider" />
                    <button
                      onClick={() => {
                        onRebuildFromSegments();
                        setOpenMenu('none');
                      }}
                    >
                      <RefreshCcw size={13} /> 从右侧分段重新汇总
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {onToggleVoiceControl && (
            <button
              className={`voice-ctrl-toggle ${voiceControlActive ? 'active' : ''}`}
              onClick={onToggleVoiceControl}
              title={
                voiceControlActive
                  ? `${wakeWord}语音控制待命中（可随时喊“${wakeWord}，开始录音 / 朗读 / 关闭语音控制”）。点击手动关闭`
                  : `开启「${wakeWord}」全局语音控制（开启后常驻待命，可在设置中自定义唤醒词）`
              }
            >
              <span className={`vc-dot ${voiceControlActive ? 'on' : ''}`} />
              <span>{voiceControlActive ? `${wakeWord}待命` : '语音控制'}</span>
            </button>
          )}

          <button
            className={`btn btn-xs ${zenMode ? 'btn-primary' : 'btn-ghost'}`}
            onClick={onToggleZenMode}
            title={zenMode ? '退出专注写作' : '全屏专注写作'}
          >
            {zenMode ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span>{zenMode ? '退出专注' : '专注'}</span>
          </button>

          {!zenMode && onToggleBatchPolish && (
            <>
              <span className="topbar-vsep" />
              <button
                className={`batch-mode-pill ${batchPolishOnStop ? 'active' : ''}`}
                onClick={onToggleBatchPolish}
                title={
                  batchPolishOnStop
                    ? '当前：停录后再整段统一校对。点击切回实时防断句'
                    : '当前：实时防断句校对。点击切至停录整段校对'
                }
              >
                {batchPolishOnStop ? '停录整段校对' : '实时防断句'}
              </button>
              <span className="pill-count">{session.segments.length} 段</span>
              {pendingCount > 0 && (
                <span className="pill-busy">
                  <Loader2 size={11} className="spin" /> {pendingCount}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <div className="studio-body-split" ref={workspaceRef}>
        <div
          className="studio-main-col"
          style={zenMode || !rightRail ? undefined : { flex: `0 0 ${middleRatio * 100}%` }}
        >

      {showHistory && (
        <div className="history-drawer">
          <div className="history-drawer-head">
            <div className="inline-row">
              <span>历史文稿</span>
              <button
                className={`btn btn-xs ${historyScope === 'book' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setHistoryScope('book')}
              >
                仅当前
              </button>
              <button
                className={`btn btn-xs ${historyScope === 'all' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setHistoryScope('all')}
              >
                全部 ({sessions.length})
              </button>
            </div>
            <button
              className="btn btn-xs btn-ghost"
              onClick={() => setShowHistory(false)}
            >
              关闭
            </button>
          </div>
          {filteredSessions.length === 0 ? (
            <div className="history-empty">暂无已保存文稿</div>
          ) : (
            <div className="history-list">
              {filteredSessions.map((item) => (
                <div
                  key={item.id}
                  className={`history-item ${item.id === session.id ? 'active' : ''}`}
                >
                  <button
                    className="history-select"
                    onClick={() => {
                      onSelectSession(item.id);
                      setShowHistory(false);
                    }}
                  >
                    <div className="history-title">{item.title}</div>
                    <div className="history-meta">
                      {item.charCount.toLocaleString()} 字 ·{' '}
                      {new Date(item.updatedAt).toLocaleString()}
                    </div>
                  </button>
                  {item.id !== session.id && (
                    <button
                      className="icon-btn-sm danger"
                      onClick={() => onDeleteSession(item.id)}
                      title="删除"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {findBarOpen && viewMode === 'polished' && (
        <div className="find-replace-bar">
          <Search size={13} className="muted" />
          <input
            type="text"
            className="find-input"
            autoFocus
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="查找词（如旧人名/口癖）..."
          />
          <span className="find-count">{findQuery ? `本章 ${findMatchCount} 处` : ''}</span>
          <input
            type="text"
            className="find-input"
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="替换为..."
          />
          <button
            className="btn btn-xs btn-secondary"
            disabled={!findQuery || findMatchCount === 0}
            onClick={handleReplaceInCurrentChapter}
          >
            替换本章
          </button>
          <button
            className="btn btn-xs btn-primary"
            disabled={!findQuery}
            onClick={() => void onReplaceAcrossBook(findQuery, replaceQuery)}
            title="一键替换当前整本书所有章节中的该词"
          >
            全书替换
          </button>
          <button className="icon-btn-sm" onClick={() => setFindBarOpen(false)} title="关闭">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Main Right Body */}
      {viewMode === 'story' && ui.showStoryTab && scenarioId !== 'novel' ? (
        <div className="story-board">
          {/* Dedicated Scenario-Adapted Knowledge Panel (Study / Interview / Custom) */}
          <div className="story-page-head">
            <div>
              <h2 className="story-page-title">{ui.storyBannerTitle}</h2>
              <p className="story-page-sub">
                {session.title} · {ui.storyBannerDesc}
              </p>
            </div>
            <div className="story-banner-actions">
              <button
                className="btn btn-xs btn-primary"
                disabled={!ollamaReady || extractingStory || !session.fullText.trim()}
                onClick={onExtractStoryNow}
              >
                {extractingStory ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                <span>{extractingStory ? '整理中...' : `AI 提炼${ui.plotSectionTitle}`}</span>
              </button>
            </div>
          </div>

          {/* Card 1: Domain Terms & Acronyms Hotwords */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                <Mic size={14} /> {ui.glossarySectionTitle}
              </span>
            </div>
            <textarea
              className="prompt-textarea"
              rows={3}
              value={storyBible.glossary}
              onChange={(e) => onStoryBibleChange({ ...storyBible, glossary: e.target.value })}
              placeholder={ui.glossaryPlaceholder}
            />
          </div>

          {/* Card 2: Entities / Concepts / Speakers Anti-Typo Table */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                <UserPlus size={14} /> {ui.charSectionTitle}（{storyBible.characters.length} 项）
              </span>
              <div className="inline-row">
                <div className="search-input-wrap">
                  <Search size={12} className="muted" />
                  <input
                    type="text"
                    className="char-search-input"
                    value={charSearch}
                    onChange={(e) => setCharSearch(e.target.value)}
                    placeholder="搜索关键词 / 说明..."
                  />
                </div>
                <button
                  className="btn btn-xs btn-secondary"
                  onClick={() => setShowAddCharForm((v) => !v)}
                >
                  <Plus size={12} /> {showAddCharForm ? '收起' : '新增条目'}
                </button>
              </div>
            </div>

            {showAddCharForm && (
              <div className="char-create-box">
                <div className="char-edit-grid">
                  <input
                    type="text"
                    autoFocus
                    placeholder={ui.charNamePlaceholder}
                    value={newCharName}
                    onChange={(e) => setNewCharName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddCharacter()}
                  />
                  <input
                    type="text"
                    placeholder="常见同音误写（逗号分隔，防识别出错）"
                    value={newCharAliases}
                    onChange={(e) => setNewCharAliases(e.target.value)}
                  />
                  <input
                    type="text"
                    style={{ gridColumn: '1 / -1' }}
                    placeholder={ui.charNotesPlaceholder}
                    value={newCharNotes}
                    onChange={(e) => setNewCharNotes(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddCharacter()}
                  />
                </div>
                <div className="char-create-actions">
                  <button className="btn btn-xs btn-ghost" onClick={() => setShowAddCharForm(false)}>
                    取消
                  </button>
                  <button
                    className="btn btn-xs btn-primary"
                    disabled={!newCharName.trim()}
                    onClick={handleAddCharacter}
                  >
                    <Check size={12} /> 确认添加
                  </button>
                </div>
              </div>
            )}

            {storyBible.characters.length === 0 ? (
              <div className="story-empty">
                暂无条目，点击右上角「+ 新增条目」录入关键术语、学者或嘉宾姓名，语音转写时自动防错。
              </div>
            ) : (
              <div className="world-entry-list">
                {storyBible.characters
                  .filter((ch) => {
                    const q = charSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      ch.name.toLowerCase().includes(q) ||
                      (ch.aliases || '').toLowerCase().includes(q) ||
                      (ch.notes || '').toLowerCase().includes(q)
                    );
                  })
                  .map((ch) => (
                    <div key={ch.id} className="world-entry-row">
                      <div className="world-entry-main" style={{ cursor: 'default' }}>
                        <strong>{ch.name}</strong>
                        {ch.aliases && (
                          <span className="muted" style={{ fontSize: 11 }}>
                            （误写：{ch.aliases}）
                          </span>
                        )}
                        {ch.notes && <span className="world-entry-desc">{ch.notes}</span>}
                      </div>
                      <button
                        className="icon-btn-sm danger"
                        onClick={() => handleDeleteCharacter(ch.id)}
                        title="删除条目"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Card 3: Course Outline / Interview Framework */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                <BookOpen size={14} /> {ui.outlineSectionTitle}
              </span>
            </div>
            <textarea
              className="prompt-textarea"
              rows={6}
              value={storyBible.outline}
              onChange={(e) => onStoryBibleChange({ ...storyBible, outline: e.target.value })}
              placeholder={ui.outlinePlaceholder}
            />
          </div>

          {/* Card 4: Extracted Key Points / Takeaways */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                {ui.plotSectionTitle}（{storyBible.plotEvents.length} 条）
              </span>
              <div className="search-input-wrap">
                <Search size={12} className="muted" />
                <input
                  type="text"
                  className="char-search-input"
                  value={plotSearch}
                  onChange={(e) => setPlotSearch(e.target.value)}
                  placeholder="搜索要点..."
                />
              </div>
            </div>
            {storyBible.plotEvents.length === 0 ? (
              <div className="story-empty">
                写完本节内容后，点击顶部「AI 提炼{ui.plotSectionTitle}」即可自动汇总核心要点。
              </div>
            ) : (
              <div className="plot-list">
                {storyBible.plotEvents
                  .filter((ev) => {
                    const q = plotSearch.trim().toLowerCase();
                    return !q || ev.summary.toLowerCase().includes(q);
                  })
                  .map((ev, idx) => (
                    <div key={ev.id} className="plot-item">
                      <span className="plot-num">{idx + 1}</span>
                      <span className="plot-text">{ev.summary}</span>
                      <button
                        className="icon-btn-sm danger"
                        onClick={() => handleDeletePlotEvent(ev.id)}
                        title="删除"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      ) : viewMode === 'story' && ui.showStoryTab ? (
        <div className="story-board">
          {/* Clean Header Row */}
          <div className="story-page-head">
            <div>
              <h2 className="story-page-title">本章设定与角色档案</h2>
              <p className="story-page-sub">
                {session.title} · 仅用本章勾选的角色与地名做语音防错，大长篇绝不串音
              </p>
            </div>
            <div className="story-banner-actions">
              <button
                className="btn btn-xs btn-primary"
                disabled={!ollamaReady || extractingStory || !session.fullText.trim()}
                onClick={onExtractStoryNow}
              >
                {extractingStory ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                <span>{extractingStory ? '整理中...' : 'AI 整理本章角色与剧情'}</span>
              </button>
            </div>
          </div>

          {/* Card 1: Chapter-Scoped Voice Hotwords */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                <Mic size={14} /> 本章语音防错焦点
              </span>
              <span className="story-badge">
                已选 {(session.chapterCharacterIds || []).length} 位本章角色
              </span>
            </div>

            <div className="story-field-group">
              <div className="settings-row-between">
                <span className="story-field-label">本章出场角色（已选角色置顶，支持搜索）</span>
                <div className="search-input-wrap">
                  <Search size={12} className="muted" />
                  <input
                    type="text"
                    className="char-search-input"
                    value={chapterCharQuery}
                    onChange={(e) => setChapterCharQuery(e.target.value)}
                    placeholder="搜人名加入本章..."
                  />
                </div>
              </div>
              {storyBible.characters.length === 0 ? (
                <div className="story-empty">
                  还没有角色，点击下方「+ 新增角色」创建后会自动勾选到本章。
                </div>
              ) : (
                <div className="chapter-char-picker">
                  {[...storyBible.characters]
                    .sort((a, b) => {
                      const aSel = (session.chapterCharacterIds || []).includes(a.id) ? 0 : 1;
                      const bSel = (session.chapterCharacterIds || []).includes(b.id) ? 0 : 1;
                      if (aSel !== bSel) return aSel - bSel;
                      const tier = (r?: CharacterRole) =>
                        r === 'protagonist' ? 0 : r === 'major' ? 1 : 2;
                      return tier(a.role) - tier(b.role);
                    })
                    .filter((ch) => {
                      const q = chapterCharQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        ch.name.toLowerCase().includes(q) ||
                        (ch.relationToProtagonist || '').toLowerCase().includes(q)
                      );
                    })
                    .map((ch) => {
                      const selected = (session.chapterCharacterIds || []).includes(ch.id);
                      return (
                        <button
                          key={ch.id}
                          className={`chapter-char-chip ${selected ? 'active' : ''}`}
                          onClick={() => handleToggleChapterCharacter(ch.id)}
                        >
                          {selected && <Check size={11} />}
                          {ch.role === 'protagonist' && <Star size={11} />}
                          <span>{ch.name}</span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="story-field-group">
              <span className="story-field-label">本章地名 / 场景词（逗号或顿号分隔）</span>
              <input
                type="text"
                className="story-text-input"
                value={session.chapterPlaces || ''}
                onChange={(e) => onChapterScopeChange({ chapterPlaces: e.target.value })}
                placeholder="例如：青石镇、藏经阁、黑风崖、百草堂..."
              />
            </div>
          </div>

          {/* Card 2: Character Profiles & Action History */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                <UserPlus size={14} /> 角色档案（性格 / 关系 / 各章事迹 · {storyBible.characters.length} 人）
              </span>
              <div className="inline-row">
                <div className="search-input-wrap">
                  <Search size={12} className="muted" />
                  <input
                    type="text"
                    className="char-search-input"
                    value={charSearch}
                    onChange={(e) => setCharSearch(e.target.value)}
                    placeholder="搜索姓名 / 关系 / 性格..."
                  />
                </div>
                <button
                  className="btn btn-xs btn-secondary"
                  onClick={() => setShowAddCharForm((v) => !v)}
                >
                  <Plus size={12} /> {showAddCharForm ? '收起' : '新增角色'}
                </button>
              </div>
            </div>

            <div className="role-filter-row">
              {(
                [
                  { id: 'all', label: '全部角色' },
                  { id: 'protagonist', label: '★ 主角' },
                  { id: 'major', label: '重要配角' },
                  { id: 'supporting', label: '配角' }
                ] as const
              ).map((rf) => (
                <button
                  key={rf.id}
                  className={`role-filter-pill ${roleFilter === rf.id ? 'active' : ''}`}
                  onClick={() => setRoleFilter(rf.id)}
                >
                  {rf.label}
                </button>
              ))}
            </div>

            {showAddCharForm && (
              <div className="char-create-box">
                <div className="char-edit-grid">
                  <input
                    type="text"
                    autoFocus
                    placeholder={ui.charNamePlaceholder}
                    value={newCharName}
                    onChange={(e) => setNewCharName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddCharacter()}
                  />
                  <select
                    className="char-role-select"
                    value={newCharRole}
                    onChange={(e) => setNewCharRole(e.target.value as CharacterRole)}
                  >
                    <option value="protagonist">定位：★ 主角</option>
                    <option value="major">定位：重要配角</option>
                    <option value="supporting">定位：配角 / 路人</option>
                  </select>
                  <input
                    type="text"
                    placeholder={
                      newCharRole === 'protagonist'
                        ? '本书主角（可留空）'
                        : '与主角关系（如：师父 / 死敌 / 青梅竹马）'
                    }
                    disabled={newCharRole === 'protagonist'}
                    value={newCharRole === 'protagonist' ? '' : newCharRelation}
                    onChange={(e) => setNewCharRelation(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddCharacter()}
                  />
                  <input
                    type="text"
                    placeholder="同音误写别名（如：林远, 临渊）"
                    value={newCharAliases}
                    onChange={(e) => setNewCharAliases(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddCharacter()}
                  />
                  <input
                    type="text"
                    placeholder="性格标签（如：冷静、护短、毒舌）"
                    value={newCharTraits}
                    onChange={(e) => setNewCharTraits(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddCharacter()}
                  />
                  <input
                    type="text"
                    placeholder={ui.charNotesPlaceholder}
                    value={newCharNotes}
                    onChange={(e) => setNewCharNotes(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddCharacter()}
                  />
                </div>
                <div className="char-create-actions">
                  <button
                    className="btn btn-xs btn-ghost"
                    onClick={() => setShowAddCharForm(false)}
                  >
                    取消
                  </button>
                  <button
                    className="btn btn-xs btn-primary"
                    disabled={!newCharName.trim()}
                    onClick={handleAddCharacter}
                  >
                    <Check size={12} /> 确认添加并加入本章
                  </button>
                </div>
              </div>
            )}

            {storyBible.characters.length === 0 ? (
              <div className="story-empty">
                暂无角色档案，点击右上角「+ 新增角色」或用「AI 整理本章」自动沉淀角色。
              </div>
            ) : (
              <div className="char-profile-list">
                {[...storyBible.characters]
                  .sort((a, b) => {
                    const tier = (r?: CharacterRole) =>
                      r === 'protagonist' ? 0 : r === 'major' ? 1 : 2;
                    return tier(a.role) - tier(b.role);
                  })
                  .filter((ch) => {
                    const chRole = ch.role || 'supporting';
                    if (roleFilter !== 'all' && chRole !== roleFilter) return false;
                    const q = charSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      ch.name.toLowerCase().includes(q) ||
                      (ch.relationToProtagonist || '').toLowerCase().includes(q) ||
                      (ch.traits || '').toLowerCase().includes(q) ||
                      (ch.notes || '').toLowerCase().includes(q)
                    );
                  })
                  .map((ch) => {
                    const isExpanded = expandedCharId === ch.id;
                    const inChapter = (session.chapterCharacterIds || []).includes(ch.id);
                    const logs = ch.history || [];
                    const isProtagonist = ch.role === 'protagonist';
                    const isMajor = ch.role === 'major';
                    return (
                      <div
                        key={ch.id}
                        className={`char-profile-card ${isProtagonist ? 'is-protagonist' : ''}`}
                      >
                        <div className="char-profile-head">
                          <button
                            className="char-profile-toggle"
                            onClick={() => setExpandedCharId(isExpanded ? null : ch.id)}
                          >
                            <span className={`char-avatar ${isProtagonist ? 'protagonist' : ''}`}>
                              {(ch.name || '?').trim().slice(0, 1)}
                            </span>
                            <div className="char-summary-col">
                              <div className="char-summary-top">
                                <strong>{ch.name}</strong>
                                {isProtagonist && (
                                  <span className="char-role-badge protagonist">
                                    <Star size={10} /> 主角
                                  </span>
                                )}
                                {isMajor && (
                                  <span className="char-role-badge major">重要配角</span>
                                )}
                                {!isProtagonist && ch.relationToProtagonist && (
                                  <span className="char-relation-pill">
                                    关系：{ch.relationToProtagonist}
                                  </span>
                                )}
                                {inChapter && <span className="char-in-chapter-tag">本章出场</span>}
                                {ch.traits && <span className="char-trait-pill">{ch.traits}</span>}
                              </div>
                              <div className="char-summary-sub">
                                {ch.notes ? `${ch.notes} · ` : ''}
                                {charStats[ch.name.trim()]?.chapterCount
                                  ? `全书出场 ${charStats[ch.name.trim()].chapterCount} 章（最近：${charStats[ch.name.trim()].lastChapterTitle}）· `
                                  : ''}
                                {logs.length > 0 ? `${logs.length} 条事迹履历` : '点击展开编辑或查看履历'}
                              </div>
                            </div>
                          </button>
                          <button
                            className="icon-btn-sm danger"
                            onClick={() => handleDeleteCharacter(ch.id)}
                            title="删除角色"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="char-profile-body">
                            <div className="char-edit-grid">
                              <input
                                value={ch.name}
                                onChange={(e) => handleUpdateCharacter(ch.id, { name: e.target.value })}
                                placeholder="姓名"
                              />
                              <select
                                className="char-role-select"
                                value={ch.role || 'supporting'}
                                onChange={(e) =>
                                  handleUpdateCharacter(ch.id, {
                                    role: e.target.value as CharacterRole
                                  })
                                }
                              >
                                <option value="protagonist">定位：★ 主角</option>
                                <option value="major">定位：重要配角</option>
                                <option value="supporting">定位：配角</option>
                              </select>
                              <input
                                value={ch.relationToProtagonist || ''}
                                disabled={ch.role === 'protagonist'}
                                onChange={(e) =>
                                  handleUpdateCharacter(ch.id, {
                                    relationToProtagonist: e.target.value
                                  })
                                }
                                placeholder={
                                  ch.role === 'protagonist'
                                    ? '本书主角'
                                    : '与主角关系（如：师父、死敌）'
                                }
                              />
                              <input
                                value={ch.aliases}
                                onChange={(e) =>
                                  handleUpdateCharacter(ch.id, { aliases: e.target.value })
                                }
                                placeholder="同音误写别名 (逗号分隔)"
                              />
                              <input
                                value={ch.traits || ''}
                                onChange={(e) =>
                                  handleUpdateCharacter(ch.id, { traits: e.target.value })
                                }
                                placeholder="性格标签 (如: 冷静、毒舌)"
                              />
                              <input
                                value={ch.notes}
                                onChange={(e) =>
                                  handleUpdateCharacter(ch.id, { notes: e.target.value })
                                }
                                placeholder="身份/背景简注"
                              />
                            </div>

                            <div className="char-history-box">
                              <div className="char-history-label">角色各章事迹履历</div>
                              {logs.length === 0 ? (
                                <div className="field-hint">
                                  点击顶部「AI 整理本章角色与剧情」后，这里会自动按章沉淀该角色干了什么事。
                                </div>
                              ) : (
                                <div className="char-history-list">
                                  {logs.map((log) => (
                                    <div key={log.id} className="char-history-item">
                                      <span className="char-history-ch">{log.chapterTitle}</span>
                                      <span>{log.action}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Card 2.5: World Entries (Places / Factions / Items / Systems) */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                <Globe size={14} /> 世界设定词条（地点 / 势力 / 物品 / 体系 · {(storyBible.worldEntries || []).length} 条）
              </span>
              <div className="inline-row">
                <div className="search-input-wrap">
                  <Search size={12} className="muted" />
                  <input
                    type="text"
                    className="char-search-input"
                    value={worldSearch}
                    onChange={(e) => setWorldSearch(e.target.value)}
                    placeholder="搜词条名 / 设定..."
                  />
                </div>
                <button
                  className="btn btn-xs btn-secondary"
                  onClick={() => setShowAddWorldForm((v) => !v)}
                >
                  <Plus size={12} /> {showAddWorldForm ? '收起' : '新增词条'}
                </button>
              </div>
            </div>

            <div className="role-filter-row">
              {(
                [
                  ['all', '全部词条'],
                  ['place', '地点'],
                  ['faction', '势力'],
                  ['item', '物品'],
                  ['system', '体系']
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  className={`role-filter-pill ${worldCatFilter === key ? 'active' : ''}`}
                  onClick={() => setWorldCatFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {showAddWorldForm && (
              <div className="char-create-box">
                <div className="char-edit-grid">
                  <input
                    type="text"
                    autoFocus
                    value={newWorldName}
                    onChange={(e) => setNewWorldName(e.target.value)}
                    placeholder="词条名称（如：青云宗、筑基期、玄铁剑）*"
                  />
                  <select
                    className="char-role-select"
                    value={newWorldCat}
                    onChange={(e) => setNewWorldCat(e.target.value as WorldEntryCategory)}
                  >
                    <option value="place">分类：地点 / 秘境</option>
                    <option value="faction">分类：宗门 / 势力</option>
                    <option value="item">分类：法宝 / 物品</option>
                    <option value="system">分类：境界 / 体系</option>
                  </select>
                  <input
                    type="text"
                    value={newWorldAliases}
                    onChange={(e) => setNewWorldAliases(e.target.value)}
                    placeholder="同音误写别名（逗号分隔，防语音识别出错）"
                  />
                  <input
                    type="text"
                    value={newWorldDesc}
                    onChange={(e) => setNewWorldDesc(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddWorldEntry()}
                    placeholder="设定简注（防后期吃书）"
                  />
                </div>
                <div className="char-create-actions">
                  <button
                    className="btn btn-xs btn-ghost"
                    onClick={() => setShowAddWorldForm(false)}
                  >
                    取消
                  </button>
                  <button
                    className="btn btn-xs btn-primary"
                    disabled={!newWorldName.trim()}
                    onClick={handleAddWorldEntry}
                  >
                    <Check size={12} /> 添加并加入本章防错
                  </button>
                </div>
              </div>
            )}

            {(storyBible.worldEntries || []).length === 0 ? (
              <div className="story-empty">
                百万字长篇可以把宗门、境界、法宝、秘境记在这里，勾选即可注入本章语音防错。
              </div>
            ) : (
              <div className="world-entry-list">
                {(storyBible.worldEntries || [])
                  .filter((w) => {
                    if (worldCatFilter !== 'all' && w.category !== worldCatFilter) return false;
                    const q = worldSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      w.name.toLowerCase().includes(q) ||
                      (w.aliases || '').toLowerCase().includes(q) ||
                      w.description.toLowerCase().includes(q)
                    );
                  })
                  .map((w) => {
                    const inChapter = (session.chapterWorldEntryIds || []).includes(w.id);
                    const catLabel =
                      w.category === 'place'
                        ? '地点'
                        : w.category === 'faction'
                          ? '势力'
                          : w.category === 'item'
                            ? '物品'
                            : '体系';
                    return (
                      <div key={w.id} className={`world-entry-row ${inChapter ? 'active' : ''}`}>
                        <button
                          className="world-entry-main"
                          onClick={() => handleToggleChapterWorldEntry(w.id)}
                          title={inChapter ? '点击移出本章语音防错' : '点击加入本章语音防错'}
                        >
                          <span className={`world-cat-badge cat-${w.category}`}>{catLabel}</span>
                          <strong>{w.name}</strong>
                          {w.aliases && <span className="muted" style={{ fontSize: 11 }}>({w.aliases})</span>}
                          {w.description && <span className="world-entry-desc">{w.description}</span>}
                          {inChapter && <span className="char-in-chapter-tag">本章防错</span>}
                        </button>
                        <button
                          className="icon-btn-sm danger"
                          onClick={() => handleDeleteWorldEntry(w.id)}
                          title="删除词条"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Card 3: Plot Timeline */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                {ui.plotSectionTitle}（{storyBible.plotEvents.length} 条）
              </span>
              <div className="inline-row">
                <div className="search-input-wrap">
                  <Search size={12} className="muted" />
                  <input
                    type="text"
                    className="char-search-input"
                    value={plotSearch}
                    onChange={(e) => setPlotSearch(e.target.value)}
                    placeholder="按关键词 / 角色名筛选剧情..."
                  />
                </div>
                {storyBible.characters.length > 0 && (
                  <select
                    className="char-role-select"
                    style={{ height: 28, width: 112 }}
                    value={
                      storyBible.characters.some((c) => c.name === plotSearch) ? plotSearch : ''
                    }
                    onChange={(e) => setPlotSearch(e.target.value)}
                  >
                    <option value="">按角色筛选</option>
                    {storyBible.characters.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            {storyBible.plotEvents.length === 0 ? (
              <div className="story-empty">
                需要沉淀本章剧情时，点击顶部「AI 整理本章角色与剧情」即可按章记录。
              </div>
            ) : (
              <div className="plot-list">
                {storyBible.plotEvents
                  .filter((ev) => {
                    const q = plotSearch.trim().toLowerCase();
                    return !q || ev.summary.toLowerCase().includes(q);
                  })
                  .map((ev, idx) => (
                    <div key={ev.id} className="plot-item">
                      <span className="plot-num">{idx + 1}</span>
                      <span className="plot-text">{ev.summary}</span>
                      <button
                        className="icon-btn-sm danger"
                        onClick={() => handleDeletePlotEvent(ev.id)}
                        title="删除"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Card 4: AI Creative Naming */}
          <div className="story-card">
            <div className="story-card-head">
              <span className="story-section-title">
                <Wand2 size={14} /> AI 灵感起名助手
              </span>
            </div>
            <div className="naming-controls-row">
              <select
                value={nameCategory}
                onChange={(e) =>
                  setNameCategory(
                    e.target.value as 'male' | 'female' | 'faction' | 'place' | 'item' | 'book'
                  )
                }
              >
                <option value="male">男性角色名</option>
                <option value="female">女性角色名</option>
                <option value="faction">宗门 / 势力名</option>
                <option value="place">地名 / 秘境名</option>
                <option value="item">武器 / 功法名</option>
                <option value="book">小说书名</option>
              </select>
              <input
                type="text"
                value={nameStyle}
                onChange={(e) => setNameStyle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleClickGenerateNames()}
                placeholder="风格关键词（如：清冷仙侠、古风世家、都市悬疑）"
              />
              <button
                className="btn btn-xs btn-primary"
                disabled={!ollamaReady || generatingNames}
                onClick={() => void handleClickGenerateNames()}
              >
                {generatingNames ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                <span>{generatingNames ? '生成中...' : '生成名字'}</span>
              </button>
            </div>
            {nameCandidates.length > 0 && (
              <div className="name-chips-wrap">
                {nameCandidates.map((n, idx) => (
                  <button
                    key={idx}
                    className="candidate-chip"
                    onClick={() => handleAdoptGeneratedName(n)}
                  >
                    + {n}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : viewMode === 'minutes' ? (
        <div className="minutes-panel">
          <div className="story-banner">
            <div className="story-banner-text">
              <strong>结构化会议纪要</strong>
              <span>基于当前会议记录自动分段提炼并汇总，支持万字长会议不爆上下文。</span>
            </div>
            <button
              className="btn btn-xs btn-primary"
              disabled={!ollamaReady || generatingMinutes || !session.fullText.trim()}
              onClick={onGenerateMinutes}
            >
              {generatingMinutes ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
              <span>{generatingMinutes ? '正在生成纪要...' : '一键生成会议纪要'}</span>
            </button>
          </div>
          <div className="doc-editor-wrap">
            <div className="paper-sheet">
              <textarea
                className={`doc-textarea font-${editorFont} size-${editorSize}`}
                value={session.meetingMinutes || ''}
                onChange={(e) => onMeetingMinutesChange(e.target.value)}
                placeholder="点击上方「一键生成会议纪要」，本地 AI 会自动整理出会议主题、核心结论与待办事项..."
                spellCheck={false}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="doc-editor-stage">
          <div className="doc-editor-wrap">
            <div className="paper-sheet">
              {/* Integrated Notion/Ulysses-Style Title Inside Paper Sheet */}
              <div className="sheet-header">
                <div className="title-line-row">
                  <input
                    className={`sheet-title-input font-${editorFont}`}
                    value={session.title}
                    onChange={(e) => onTitleChange(e.target.value)}
                    placeholder="无标题文稿..."
                  />
                  <button
                    className="btn btn-xs btn-ghost ai-title-btn"
                    disabled={!ollamaReady || generatingTitles || !session.fullText.trim()}
                    onClick={() => void handleClickAiTitles()}
                    title="根据正文 AI 拟 3 个标题"
                  >
                    {generatingTitles ? (
                      <Loader2 size={12} className="spin" />
                    ) : (
                      <Wand2 size={12} />
                    )}
                    <span>AI 起标题</span>
                  </button>
                </div>

                {titleCandidates.length > 0 && (
                  <div className="title-candidates-row">
                    <span className="muted">点选采用：</span>
                    {titleCandidates.map((t, idx) => (
                      <button
                        key={idx}
                        className="candidate-chip"
                        onClick={() => handleApplyCandidateTitle(t)}
                      >
                        {t}
                      </button>
                    ))}
                    <button
                      className="candidate-close"
                      onClick={() => setTitleCandidates([])}
                      title="收起"
                    >
                      ×
                    </button>
                  </div>
                )}

                <div className="sheet-submeta">
                  <span className="book-tag-pill">
                    {scenarioId === 'novel' ? `《${activeBookName}》` : activeBookName}
                  </span>
                  <span className="dot-sep">·</span>
                  <span className="cursor-pill">
                    <MapPin size={11} />
                    {cursorPosition !== null && cursorPosition < session.fullText.length
                      ? `插入点: 第 ${cursorPosition} 字`
                      : '插入点: 末尾'}
                  </span>
                  {cursorPosition !== null && cursorPosition < session.fullText.length && (
                    <button
                      className="cursor-reset-btn"
                      onClick={() => onCursorPositionChange(null)}
                    >
                      <ArrowDownToLine size={10} /> 回末尾
                    </button>
                  )}
                  <span className="dot-sep">·</span>
                  <span className="save-indicator">
                    {lastSavedAt ? `已自动保存 ${formatClock(lastSavedAt)}` : '自动保存就绪'}
                  </span>
                </div>
              </div>

              {viewMode === 'polished' && prevChapterTail && (
                <div className="prev-tail-bar">
                  <button
                    className="prev-tail-toggle"
                    onClick={() => setShowPrevTail((v) => !v)}
                  >
                    <span>
                      承接上一章《{prevChapterTail.title}》末尾
                    </span>
                    <ChevronDown
                      size={12}
                      style={{
                        transform: showPrevTail ? 'rotate(180deg)' : undefined,
                        transition: 'transform 0.15s'
                      }}
                    />
                  </button>
                  {showPrevTail && (
                    <div className="prev-tail-body">
                      {prevChapterTail.tail}
                    </div>
                  )}
                </div>
              )}

              <ParagraphEditor
                value={displayText}
                readOnly={viewMode === 'raw'}
                className={`doc-textarea font-${editorFont} size-${editorSize} lh-${editorLineHeight} gap-${paraGap}`}
                placeholder={ui.editorPlaceholder}
                onChange={(nextText) => {
                  if (viewMode === 'polished') {
                    onFullTextChange(nextText);
                    setSelectionRange(null);
                  }
                }}
                onSelectionChange={(start, end) => {
                  if (viewMode === 'polished') {
                    onCursorPositionChange(start);
                    setSelectionRange(end > start ? { start, end } : null);
                  }
                }}
              />
            </div>
          </div>

          {zenMode && (
            <div className="zen-voice-dock">
              <div className={`zen-voice-capsule ${isRecording ? 'live' : 'idle'}`}>
                {!isRecording ? (
                  <>
                    <button
                      className={`zen-mic-fab ${!canRecord ? 'needs-setup' : ''}`}
                      onClick={onStartRecording}
                      title="开始 / 停止语音边录边写 (Alt+R)"
                    >
                      <Mic size={18} />
                    </button>
                    <span className="zen-mic-hint">{canRecord ? '语音 Alt+R' : '需模型'}</span>
                  </>
                ) : (
                  <>
                    <span className={`live-pulse ${isPaused ? 'paused' : ''}`} />
                    <span className="zen-voice-label">
                      {isPaused ? '暂停' : isSpeaking ? '识别中' : '监听中'}
                    </span>
                    <span className="live-timer">{formatTimer(recordingSeconds)}</span>
                    <div className="live-meter">
                      {Array.from({ length: 10 }).map((_, idx) => {
                        const lit = !isPaused && idx < Math.round(audioLevel * 10);
                        return (
                          <span
                            key={idx}
                            className={`live-meter-bar ${lit ? (idx > 7 ? 'hot' : 'lit') : ''}`}
                          />
                        );
                      })}
                    </div>
                    <button
                      className="btn btn-xs btn-secondary"
                      onClick={onForceCut}
                      title="立即切出当前语音 (Alt+S)"
                    >
                      <Scissors size={12} /> 出字
                    </button>
                    <button className="btn btn-xs btn-secondary" onClick={onTogglePause}>
                      {isPaused ? <Play size={12} /> : <Pause size={12} />}
                      <span>{isPaused ? '继续' : '暂停'}</span>
                    </button>
                    <button className="btn btn-xs btn-danger" onClick={onStopRecording}>
                      <Square size={11} /> 停止
                    </button>
                  </>
                )}
                {pendingCount > 0 && (
                  <span className="zen-pending">
                    <Loader2 size={11} className="spin" /> {pendingCount}
                  </span>
                )}
              </div>
            </div>
          )}

          {ttsState.speaking && (
            <div className="tts-live-bar">
              <div className="tts-live-left">
                <Volume2 size={14} className="tts-icon" />
                <span>
                  {ttsState.paused ? '朗读已暂停' : '正在语音朗读'} · 第 {ttsState.currentChunk} /{' '}
                  {ttsState.totalChunks} 句 ({ttsRate}x)
                </span>
              </div>
              <div className="inline-row">
                <button
                  className="btn btn-xs btn-secondary"
                  onClick={() =>
                    ttsState.paused
                      ? ttsPlayerRef.current?.resume()
                      : ttsPlayerRef.current?.pause()
                  }
                >
                  {ttsState.paused ? <Play size={12} /> : <Pause size={12} />}
                  <span>{ttsState.paused ? '继续' : '暂停'}</span>
                </button>
                <button
                  className="btn btn-xs btn-danger"
                  onClick={() => ttsPlayerRef.current?.stop()}
                >
                  <Square size={11} /> 停止
                </button>
              </div>
            </div>
          )}

          {sprintSummary && (
            <div className="sprint-summary-bar">
              <span>🎉 {sprintSummary}</span>
              <button
                className="icon-btn-sm"
                onClick={() => setSprintSummary(null)}
                title="关闭战报"
              >
                <X size={13} />
              </button>
            </div>
          )}

          <div className="editor-statusbar">
            <span>
              {charCount.toLocaleString()} 字 · 约 {Math.max(1, Math.ceil(charCount / 400))} 分钟阅读
            </span>
            <div className="statusbar-right-group">
              {/* Writing Sprint / Pomodoro Timer */}
              <div className="sprint-anchor">
                {sprintRemainSec > 0 ? (
                  <div className="sprint-live-pill">
                    <Timer size={11} />
                    <span>
                      {String(Math.floor(sprintRemainSec / 60)).padStart(2, '0')}:
                      {String(sprintRemainSec % 60).padStart(2, '0')} · +
                      {Math.max(0, todayWords - sprintStartWords).toLocaleString()}字
                    </span>
                    <button
                      className="sprint-stop-btn"
                      onClick={stopSprintEarly}
                      title="提前结束并结算时速"
                    >
                      结束
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      className="sprint-trigger-btn"
                      onClick={() => setSprintMenuOpen((v) => !v)}
                      title="开启码字冲刺倒计时（统计净增字数与时速）"
                    >
                      <Timer size={11} /> 码字冲刺
                    </button>
                    {sprintMenuOpen && (
                      <div className="sprint-dropup">
                        <button onClick={() => startSprint(15)}>15 分钟短冲</button>
                        <button onClick={() => startSprint(25)}>25 分钟番茄</button>
                        <button onClick={() => startSprint(45)}>45 分钟深度</button>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="daily-goal-wrap">
              {editingGoal ? (
                <div className="inline-row">
                  <span>日更目标:</span>
                  <input
                    type="number"
                    className="goal-inline-input"
                    autoFocus
                    min={100}
                    step={500}
                    value={goalDraft}
                    onChange={(e) => setGoalDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const n = Math.max(100, Number(goalDraft) || 3000);
                        onDailyGoalChange(n);
                        setEditingGoal(false);
                      }
                      if (e.key === 'Escape') setEditingGoal(false);
                    }}
                    onBlur={() => {
                      const n = Math.max(100, Number(goalDraft) || 3000);
                      onDailyGoalChange(n);
                      setEditingGoal(false);
                    }}
                  />
                </div>
              ) : (
                <button
                  className="daily-goal-btn"
                  onClick={onOpenCalendar}
                  title="点击查看码字日历热力图、连续日更与目标设置"
                >
                  <span>
                    今日 {todayWords.toLocaleString()} / {dailyGoal.toLocaleString()} 字 ({goalPercent}%)
                  </span>
                  <span className="daily-goal-track">
                    <span
                      className="daily-goal-fill"
                      style={{ width: `${goalPercent}%` }}
                    />
                  </span>
                </button>
              )}
              </div>
            </div>
          </div>
        </div>
      )}
        </div>

        {!zenMode && rightRail && (
          <>
            <div
              className={`resize-handle ${draggingMiddle ? 'active' : ''}`}
              onMouseDown={onStartDragMiddle}
              onDoubleClick={onResetMiddleRatio}
              title="拖动调整正文与右侧语音面板比例（双击恢复 70/30）"
            />
            <div className="studio-voice-col">{rightRail}</div>
          </>
        )}
      </div>

      <ForeshadowModal
        open={foreshadowOpen}
        bookName={activeBookName}
        notes={foreshadowNotes}
        onClose={() => setForeshadowOpen(false)}
        onChange={(nextNotes) =>
          onStoryBibleChange({
            ...storyBible,
            foreshadows: nextNotes
          })
        }
      />

      <SnapshotsModal
        open={snapshotsOpen}
        chapterTitle={session.title}
        currentText={session.fullText}
        snapshots={session.snapshots || []}
        onClose={() => setSnapshotsOpen(false)}
        onCreateSnapshot={onCreateSnapshot}
        onRestoreSnapshot={onRestoreSnapshot}
        onDeleteSnapshot={onDeleteSnapshot}
      />

      <CheckupModal
        open={checkupOpen}
        fullText={session.fullText}
        onClose={() => setCheckupOpen(false)}
        onSearchWord={(word) => {
          setFindQuery(word);
          setFindBarOpen(true);
        }}
      />
    </section>
  );
};
