import { contextBridge, ipcRenderer } from 'electron';
import type {
  AiProvider,
  AppSettings,
  BookProject,
  BookSearchMatch,
  BuiltinLlmModelInfo,
  BuiltinLlmStatus,
  DownloadProgressEvent,
  LanguageCode,
  OllamaModelInfo,
  PolishResult,
  SessionDocument,
  SessionSummary,
  StoryExtractionResult,
  TranscribeResult,
  VoiceCommandIntent,
  WhisperEngineStatus,
  WhisperModelInfo
} from './types';

const voiceAPI = {
  setTitleBarTheme: (isDark: boolean): Promise<boolean> =>
    ipcRenderer.invoke('window:setTitleBarTheme', isDark),
  loadSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings: AppSettings): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:save', settings),

  getWhisperStatus: (): Promise<WhisperEngineStatus> => ipcRenderer.invoke('whisper:status'),
  listWhisperModels: (): Promise<WhisperModelInfo[]> => ipcRenderer.invoke('whisper:listModels'),
  openModelsDir: (): Promise<string> => ipcRenderer.invoke('whisper:openModelsDir'),
  pickWhisperModelFile: (): Promise<string | null> => ipcRenderer.invoke('whisper:pickModelFile'),
  downloadWhisperModel: (params: {
    modelId: string;
    mirror: 'hf-mirror' | 'huggingface';
  }): Promise<string> => ipcRenderer.invoke('whisper:downloadModel', params),
  onWhisperDownloadProgress: (cb: (ev: DownloadProgressEvent) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: DownloadProgressEvent) => cb(ev);
    ipcRenderer.on('whisper:downloadProgress', handler);
    return () => ipcRenderer.removeListener('whisper:downloadProgress', handler);
  },

  transcribeChunk: (params: {
    wavBytes: Uint8Array;
    modelPath: string;
    language: LanguageCode;
    threads: number;
    initialPrompt?: string;
  }): Promise<TranscribeResult> => ipcRenderer.invoke('whisper:transcribe', params),
  pickAudioFiles: (): Promise<string[]> => ipcRenderer.invoke('whisper:pickAudioFiles'),
  readFileBytes: (filePath: string): Promise<Uint8Array> =>
    ipcRenderer.invoke('whisper:readFileBytes', filePath),
  transcribeAudioFile: (params: {
    filePath: string;
    modelPath: string;
    language: LanguageCode;
    threads: number;
    initialPrompt?: string;
  }): Promise<TranscribeResult> => ipcRenderer.invoke('whisper:transcribeFile', params),
  pickTextFile: (): Promise<{ fileName: string; content: string } | null> =>
    ipcRenderer.invoke('text:pickTextFile'),

  getBuiltinLlmStatus: (): Promise<BuiltinLlmStatus> => ipcRenderer.invoke('llm:status'),
  listBuiltinLlmModels: (): Promise<BuiltinLlmModelInfo[]> => ipcRenderer.invoke('llm:listModels'),
  openLlmModelsDir: (): Promise<string> => ipcRenderer.invoke('llm:openModelsDir'),
  pickLlmModelFile: (): Promise<string | null> => ipcRenderer.invoke('llm:pickModelFile'),
  downloadBuiltinLlmModel: (params: {
    modelId: string;
    mirror: 'hf-mirror' | 'huggingface';
  }): Promise<string> => ipcRenderer.invoke('llm:downloadModel', params),
  onLlmDownloadProgress: (cb: (ev: DownloadProgressEvent) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: DownloadProgressEvent) => cb(ev);
    ipcRenderer.on('llm:downloadProgress', handler);
    return () => ipcRenderer.removeListener('llm:downloadProgress', handler);
  },

  listOllamaModels: (
    baseUrl: string
  ): Promise<{ connected: boolean; models: OllamaModelInfo[]; error?: string }> =>
    ipcRenderer.invoke('ollama:listModels', baseUrl),
  polishText: (params: {
    provider?: AiProvider;
    builtinModelPath?: string;
    threads?: number;
    enableThinking?: boolean;
    baseUrl: string;
    model: string;
    text: string;
    systemPrompt?: string;
    glossaryContext?: string;
    temperature?: number;
  }): Promise<PolishResult> => ipcRenderer.invoke('ollama:polish', params),
  extractStoryUpdates: (params: {
    provider?: AiProvider;
    builtinModelPath?: string;
    threads?: number;
    enableThinking?: boolean;
    baseUrl: string;
    model: string;
    text: string;
    existingCharacters: string[];
    existingTerms: string[];
  }): Promise<StoryExtractionResult> => ipcRenderer.invoke('ollama:extractStory', params),
  generateMeetingMinutes: (params: {
    provider?: AiProvider;
    builtinModelPath?: string;
    threads?: number;
    enableThinking?: boolean;
    baseUrl: string;
    model: string;
    fullText: string;
  }): Promise<{ minutes: string; elapsedMs: number }> =>
    ipcRenderer.invoke('ollama:meetingMinutes', params),
  generateChapterTitles: (params: {
    provider?: AiProvider;
    builtinModelPath?: string;
    threads?: number;
    enableThinking?: boolean;
    baseUrl: string;
    model: string;
    content: string;
    scenarioId?: string;
  }): Promise<string[]> => ipcRenderer.invoke('ollama:chapterTitles', params),
  generateCreativeNames: (params: {
    provider?: AiProvider;
    builtinModelPath?: string;
    threads?: number;
    enableThinking?: boolean;
    baseUrl: string;
    model: string;
    category: 'male' | 'female' | 'faction' | 'place' | 'item' | 'book';
    styleHint: string;
  }): Promise<string[]> => ipcRenderer.invoke('ollama:creativeNames', params),
  parseVoiceCommandWithAi: (params: {
    provider?: AiProvider;
    builtinModelPath?: string;
    threads?: number;
    baseUrl: string;
    model: string;
    utterance: string;
  }): Promise<VoiceCommandIntent | null> => ipcRenderer.invoke('ollama:parseVoiceCommand', params),
  generateWakeWordAliases: (params: {
    provider?: AiProvider;
    builtinModelPath?: string;
    threads?: number;
    baseUrl: string;
    model: string;
    wakeWord: string;
  }): Promise<string[]> => ipcRenderer.invoke('ollama:wakeWordAliases', params),

  listBooks: (): Promise<BookProject[]> => ipcRenderer.invoke('books:list'),
  saveBook: (book: BookProject): Promise<BookProject[]> => ipcRenderer.invoke('books:save', book),
  deleteBook: (id: string): Promise<BookProject[]> => ipcRenderer.invoke('books:delete', id),
  exportWholeBook: (params: {
    bookId: string;
    format: 'txt' | 'md' | 'doc';
    includeStoryBible?: boolean;
  }): Promise<{ canceled: boolean; filePath?: string; chapterCount?: number }> =>
    ipcRenderer.invoke('books:exportWhole', params),
  replaceAcrossBook: (params: {
    bookId: string;
    search: string;
    replace: string;
  }): Promise<{ chaptersUpdated: number; replacements: number }> =>
    ipcRenderer.invoke('books:replaceAcross', params),
  searchBookText: (params: { bookId: string; query: string }): Promise<BookSearchMatch[]> =>
    ipcRenderer.invoke('books:searchText', params),
  getBookCharacterStats: (params: {
    bookId: string;
    names: string[];
  }): Promise<Record<string, { chapterCount: number; lastChapterTitle: string }>> =>
    ipcRenderer.invoke('books:characterStats', params),
  renumberBookChapters: (params: {
    bookId: string;
    volumeId?: string;
  }): Promise<{ updatedCount: number }> => ipcRenderer.invoke('books:renumberChapters', params),
  exportBookBackup: (
    bookId: string
  ): Promise<{ canceled: boolean; filePath?: string; chapterCount?: number }> =>
    ipcRenderer.invoke('books:exportBackup', bookId),
  importBookBackup: (): Promise<{
    canceled: boolean;
    book?: BookProject;
    chapterCount?: number;
  }> => ipcRenderer.invoke('books:importBackup'),
  runDailyAutoBackup: (): Promise<{ backupDir: string; bookCount: number }> =>
    ipcRenderer.invoke('books:runAutoBackup'),
  pickAutoBackupDir: (): Promise<{ canceled: boolean; dir?: string }> =>
    ipcRenderer.invoke('books:pickAutoBackupDir'),

  listSessions: (): Promise<SessionSummary[]> => ipcRenderer.invoke('sessions:list'),
  loadSession: (id: string): Promise<SessionDocument | null> =>
    ipcRenderer.invoke('sessions:load', id),
  saveSession: (doc: SessionDocument): Promise<SessionDocument> =>
    ipcRenderer.invoke('sessions:save', doc),
  updateSessionMeta: (params: {
    id: string;
    patch: Partial<Pick<SessionDocument, 'title' | 'volumeId' | 'chapterStatus' | 'order'>>;
  }): Promise<SessionDocument | null> => ipcRenderer.invoke('sessions:updateMeta', params),
  deleteSession: (id: string): Promise<boolean> => ipcRenderer.invoke('sessions:delete', id),
  exportFullText: (params: {
    title: string;
    content: string;
    format: 'txt' | 'md' | 'doc';
  }): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('sessions:export', params),

  openDataDir: (): Promise<string> => ipcRenderer.invoke('app:openDataDir'),
  getAppPaths: (): Promise<{
    dataDir: string;
    sessionsDir: string;
    booksFile: string;
    modelsDir: string;
    isCustomDir: boolean;
  }> => ipcRenderer.invoke('app:getPaths'),
  pickCustomDataDir: (): Promise<{ canceled: boolean; dataDir?: string }> =>
    ipcRenderer.invoke('app:pickCustomDataDir'),
  resetCustomDataDir: (): Promise<string> => ipcRenderer.invoke('app:resetCustomDataDir'),
  openPath: (targetPath: string): Promise<string> => ipcRenderer.invoke('app:openPath', targetPath),
  revealSessionFile: (id: string): Promise<string> => ipcRenderer.invoke('sessions:revealFile', id),

  getLanSyncStatus: (): Promise<{
    running: boolean;
    port: number;
    pin: string;
    deviceName: string;
    urls: Array<{ url: string; label: string }>;
    logs: Array<{ time: number; message: string }>;
  }> => ipcRenderer.invoke('lingsync:status'),
  startLanSync: (port?: number) => ipcRenderer.invoke('lingsync:start', port),
  stopLanSync: () => ipcRenderer.invoke('lingsync:stop'),
  regenerateLanSyncPin: () => ipcRenderer.invoke('lingsync:regeneratePin'),
  onLanSyncDataChanged: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('lingsync:dataChanged', handler);
    return () => ipcRenderer.removeListener('lingsync:dataChanged', handler);
  }
};

contextBridge.exposeInMainWorld('voiceAPI', voiceAPI);

export type VoiceAPI = typeof voiceAPI;
