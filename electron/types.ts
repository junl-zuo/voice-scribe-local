export type LanguageCode = 'auto' | 'zh' | 'en' | 'ja' | 'ko' | 'fr' | 'de' | 'es';

export type AiProvider = 'builtin' | 'ollama';

export type ScenarioId =
  | 'novel'
  | 'meeting'
  | 'general'
  | 'interview'
  | 'study'
  | 'todo'
  | 'custom';

export interface ScenarioPreset {
  id: ScenarioId;
  name: string;
  shortDesc: string;
  prompt: string;
  temperature: number;
}

export interface CharacterLogEntry {
  id: string;
  chapterId?: string;
  chapterTitle: string;
  createdAt: number;
  action: string;
}

export type CharacterRole = 'protagonist' | 'major' | 'supporting';

export interface StoryCharacter {
  id: string;
  name: string;
  /** Role tier: protagonist / major / supporting */
  role?: CharacterRole;
  /** Relationship to the protagonist, e.g. "师父" / "青梅竹马" / "死敌" */
  relationToProtagonist?: string;
  /** Comma-separated common ASR misrecognitions, e.g. "林远, 临渊" */
  aliases: string;
  /** Personality traits, e.g. "冷静、护短、毒舌" */
  traits?: string;
  notes: string;
  /** Chronological log of what this character did across chapters */
  history?: CharacterLogEntry[];
}

export interface PlotEvent {
  id: string;
  createdAt: number;
  segmentIndex?: number;
  summary: string;
}

export interface ForeshadowNote {
  id: string;
  createdAt: number;
  text: string;
  resolved: boolean;
}

export type WorldEntryCategory = 'place' | 'faction' | 'item' | 'system';

export interface WorldEntry {
  id: string;
  name: string;
  category: WorldEntryCategory;
  /** Comma-separated common ASR misrecognitions */
  aliases?: string;
  description: string;
}

export type ChapterStatus = 'draft' | 'revising' | 'final';

export interface BookSearchMatch {
  sessionId: string;
  title: string;
  volumeId?: string;
  matchCount: number;
  snippets: Array<{
    before: string;
    match: string;
    after: string;
  }>;
}

export interface StoryBible {
  /** Worldbuilding terms, locations, skills, factions (one per line or comma separated) */
  glossary: string;
  /** High-level novel outline / framework */
  outline: string;
  characters: StoryCharacter[];
  /** Categorized worldbuilding entries (places, factions, items, power systems) */
  worldEntries?: WorldEntry[];
  plotEvents: PlotEvent[];
  foreshadows?: ForeshadowNote[];
  autoExtract: boolean;
}

export interface BookVolume {
  id: string;
  name: string;
  createdAt: number;
}

export interface BookProject {
  id: string;
  scenarioId: ScenarioId;
  name: string;
  createdAt: number;
  updatedAt: number;
  volumes: BookVolume[];
  storyBible: StoryBible;
}

export type SegmentStatus =
  | 'transcribing'
  | 'buffering'
  | 'polishing'
  | 'done'
  | 'raw-only'
  | 'error';

export interface TranscriptSegment {
  id: string;
  index: number;
  createdAt: number;
  durationMs: number;
  rawText: string;
  polishedText: string;
  status: SegmentStatus;
  error?: string;
  transcribeMs?: number;
  polishMs?: number;
  /** Local audio file path saved on PC when synced from LingDu (never sent back to phone) */
  audioFilePath?: string;
}

export interface ChapterSnapshot {
  id: string;
  createdAt: number;
  label: string;
  charCount: number;
  fullText: string;
}

export interface SessionDocument {
  id: string;
  bookId?: string;
  volumeId?: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  language: LanguageCode;
  scenarioId?: ScenarioId;
  segments: TranscriptSegment[];
  /** Full editable text shown in the right-hand panel */
  fullText: string;
  /** Whether the user has manually edited fullText away from pure segment concatenation */
  isManuallyEdited: boolean;
  /** Optional story bible (characters, glossary, outline, timeline) for writing mode */
  storyBible?: StoryBible;
  /** Optional generated meeting minutes */
  meetingMinutes?: string;
  /** Saved version snapshots for time-machine rollback */
  snapshots?: ChapterSnapshot[];
  /** Character IDs active in this specific chapter for focused ASR/AI hotwords */
  chapterCharacterIds?: string[];
  /** World entry IDs active in this specific chapter for focused ASR/AI hotwords */
  chapterWorldEntryIds?: string[];
  /** Chapter-specific locations / terms for focused ASR/AI hotwords */
  chapterPlaces?: string;
  /** Writing progress status for long-form management */
  chapterStatus?: ChapterStatus;
  /** Explicit display ordering within a volume */
  order?: number;
}

export interface SessionSummary {
  id: string;
  bookId?: string;
  volumeId?: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  segmentCount: number;
  charCount: number;
  chapterStatus?: ChapterStatus;
  order?: number;
}

export interface WhisperModelInfo {
  id: string;
  name: string;
  fileName: string;
  sizeLabel: string;
  description: string;
  installed: boolean;
  filePath?: string;
  sizeBytes?: number;
}

export interface OllamaModelInfo {
  name: string;
  size: number;
  parameterSize?: string;
  quantizationLevel?: string;
}

export interface BuiltinLlmModelInfo {
  id: string;
  name: string;
  repo: string;
  fileName: string;
  sizeLabel: string;
  description: string;
  installed: boolean;
  filePath?: string;
  sizeBytes?: number;
}

export interface BuiltinLlmStatus {
  engineReady: boolean;
  binaryPath: string | null;
  modelsDir: string;
  serverRunning: boolean;
  loadedModelPath: string | null;
}

export interface AppSettings {
  language: LanguageCode;
  scenarioId: ScenarioId;
  activeBookId: string;
  activeBookByScenario?: Partial<Record<ScenarioId, string>>;
  whisperModelPath: string;
  whisperThreads: number;
  ollamaEnabled: boolean;
  aiProvider: AiProvider;
  enableThinking: boolean;
  builtinLlmModelPath: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  ollamaPrompt: string;
  /** Silence duration (ms) before cutting a speech chunk */
  vadSilenceMs: number;
  /** Max chunk length (ms) before forcing a cut during continuous speech */
  maxChunkMs: number;
  /** RMS threshold (0.005 - 0.1) for voice activity detection */
  vadThreshold: number;
  /** Mirror source for downloading whisper models */
  modelDownloadMirror: 'hf-mirror' | 'huggingface';
  /** If true, buffer transcribed speech while recording and polish as one whole passage on pause/stop */
  batchPolishOnStop?: boolean;
  /** Optional directory for daily automatic backups (e.g. OneDrive / sync folder) */
  autoBackupDir?: string;
  /** Enable XiaoBi / XiaoLing wake-word voice control commands */
  voiceCommandsEnabled?: boolean;
  /** Custom wake word (>= 4 chars) for voice control, defaults to "魔法小灵" */
  wakeWord?: string;
  /** AI auto-generated ASR homophone aliases for the custom wake word */
  wakeWordAliases?: string[];
  /** User-customizable global keyboard shortcuts */
  shortcuts?: {
    toggleRecord?: string;
    togglePause?: string;
    forceCut?: string;
    bookSearch?: string;
    toggleZen?: string;
    saveNow?: string;
  };
}

export interface WhisperEngineStatus {
  ready: boolean;
  binaryPath: string | null;
  modelsDir: string;
}

export interface DownloadProgressEvent {
  modelId: string;
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  status: 'downloading' | 'done' | 'error';
  error?: string;
}

export interface TranscribeResult {
  text: string;
  elapsedMs: number;
}

export interface PolishResult {
  text: string;
  elapsedMs: number;
}

export interface StoryExtractionResult {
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
}

export type VoiceCommandIntent =
  | { type: 'start_recording'; label: string }
  | { type: 'resume_recording'; label: string }
  | { type: 'pause_recording'; label: string }
  | { type: 'stop_recording'; label: string }
  | { type: 'disable_voice_control'; label: string }
  | { type: 'undo_last_segment'; label: string }
  | { type: 'merge_last_two'; label: string }
  | { type: 'insert_newline'; label: string }
  | { type: 'one_click_format'; label: string }
  | { type: 'new_chapter'; label: string }
  | { type: 'enter_zen'; label: string }
  | { type: 'exit_zen'; label: string }
  | { type: 'save_now'; label: string }
  | { type: 'add_foreshadow'; label: string; content: string }
  | {
      type: 'start_tts';
      label: string;
      mode: 'full' | 'from_paragraph' | 'from_last_paragraph' | 'last_chars';
      value?: number;
    }
  | { type: 'stop_tts'; label: string }
  | {
      type: 'set_theme';
      label: string;
      theme:
        | 'lingbi-light'
        | 'lingbi-dark'
        | 'cloud'
        | 'sage'
        | 'rose'
        | 'obsidian'
        | 'forest'
        | 'amber';
    }
  | { type: 'set_ambient'; label: string; kind: 'off' | 'rain' | 'wind' | 'stream' }
  | { type: 'start_sprint'; label: string; minutes: number }
  | { type: 'create_snapshot'; label: string; note: string }
  | { type: 'set_chapter_status'; label: string; status: ChapterStatus }
  | { type: 'search_book'; label: string; query: string }
  | { type: 'add_chapter_place'; label: string; place: string }
  | { type: 'extract_story'; label: string }
  | { type: 'toggle_thinking'; label: string; enabled: boolean }
  | { type: 'toggle_batch_polish'; label: string; enabled: boolean }
  | { type: 'pause_tts'; label: string }
  | { type: 'resume_tts'; label: string }
  | { type: 'tts_rate'; label: string; action: 'faster' | 'slower' | 'normal' }
  | { type: 'prev_chapter'; label: string }
  | { type: 'next_chapter'; label: string }
  | { type: 'jump_chapter'; label: string; query: string; chapterNo?: number }
  | { type: 'rename_chapter'; label: string; title: string }
  | { type: 'switch_view'; label: string; view: 'polished' | 'raw' | 'story' | 'minutes' }
  | { type: 'open_tool'; label: string; tool: 'foreshadow' | 'checkup' | 'snapshots' | 'calendar' }
  | { type: 'toggle_prev_tail'; label: string }
  | { type: 'toggle_sidebar'; label: string; collapsed: boolean }
  | { type: 'editor_font'; label: string; font: 'serif' | 'sans' }
  | { type: 'editor_size'; label: string; action: 'larger' | 'smaller' | 'normal' }
  | { type: 'report_words'; label: string }
  | { type: 'backup_now'; label: string }
  | { type: 'switch_scenario'; label: string; scenario: ScenarioId };
