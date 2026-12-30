import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  downloadBuiltinLlmModel,
  getBuiltinLlmStatus,
  getLlmModelsDir,
  listBuiltinLlmModels,
  stopBuiltinLlmServer
} from './services/builtinLlmService';
import {
  extractStoryUpdatesWithOllama,
  generateChapterTitlesWithAi,
  generateCreativeNamesWithAi,
  generateMeetingMinutesWithOllama,
  generateWakeWordAliasesWithAi,
  listOllamaModels,
  parseVoiceCommandWithAi,
  polishTextWithOllama
} from './services/ollamaService';
import {
  deleteBook,
  deleteSession,
  exportBookBackupToFile,
  exportFullTextToFile,
  exportWholeBookToFile,
  getBookCharacterStats,
  getExistingSessionFilePath,
  getStoragePaths,
  importBookBackupFromFile,
  listBooks,
  listSessions,
  loadSession,
  loadSettings,
  pickAutoBackupDirectory,
  pickCustomDataDirectory,
  renumberBookChapters,
  replaceTextAcrossBook,
  resetCustomDataDirectory,
  runDailyAutoBackup,
  saveBook,
  saveSession,
  saveSettings,
  searchTextAcrossBook,
  updateSessionMeta
} from './services/storageService';
import {
  downloadWhisperModel,
  getModelsDir,
  getWhisperStatus,
  listWhisperModels,
  transcribeAudioFile,
  transcribeWavBuffer
} from './services/whisperService';
import {
  getLanSyncStatus,
  regenerateLanSyncPin,
  setLanSyncDataChangedHandler,
  startLanSyncServer,
  stopLanSyncServer
} from './services/lanSyncService';
import type { AiProvider, AppSettings, BookProject, LanguageCode, SessionDocument } from './types';

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  const iconPath = join(__dirname, '../build/icon.png');
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#110e1f',
    icon: existsSync(iconPath) ? iconPath : undefined,
    title: '灵笔 — 本地离线语音写作与 AI 校对工作室',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: '#514a6e',
      height: 40
    },
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (!app.isPackaged && !existsSync(join(__dirname, '../dist/index.html'))) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle('window:setTitleBarTheme', (_e, isDark: boolean) => {
    if (mainWindow && typeof mainWindow.setTitleBarOverlay === 'function') {
      mainWindow.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: isDark ? '#e6e1f5' : '#4a4563',
        height: 40
      });
    }
    return true;
  });

  ipcMain.handle('settings:load', () => loadSettings());
  ipcMain.handle('settings:save', (_e, settings: AppSettings) => saveSettings(settings));

  ipcMain.handle('whisper:status', () => getWhisperStatus());
  ipcMain.handle('whisper:listModels', () => listWhisperModels());
  ipcMain.handle('whisper:openModelsDir', () => shell.openPath(getModelsDir()));

  ipcMain.handle('whisper:pickModelFile', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择本地 Whisper GGML 模型文件 (.bin)',
      filters: [{ name: 'GGML Whisper Model', extensions: ['bin'] }],
      properties: ['openFile']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

  ipcMain.handle(
    'whisper:downloadModel',
    async (_e, params: { modelId: string; mirror: 'hf-mirror' | 'huggingface' }) => {
      return downloadWhisperModel(params.modelId, params.mirror, (ev) => {
        mainWindow?.webContents.send('whisper:downloadProgress', ev);
      });
    }
  );

  ipcMain.handle(
    'whisper:transcribe',
    async (
      _e,
      params: {
        wavBytes: Uint8Array;
        modelPath: string;
        language: LanguageCode;
        threads: number;
        initialPrompt?: string;
      }
    ) => {
      return transcribeWavBuffer(params);
    }
  );

  ipcMain.handle('whisper:pickAudioFiles', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择本地录音或视频文件 (支持 wav / mp3 / m4a / mp4 / flac / ogg / aac / webm)',
      filters: [
        {
          name: 'Audio & Video Files',
          extensions: ['wav', 'mp3', 'm4a', 'mp4', 'flac', 'ogg', 'aac', 'webm']
        }
      ],
      properties: ['openFile', 'multiSelections']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return [];
    }
    return result.filePaths;
  });

  ipcMain.handle('whisper:readFileBytes', (_e, filePath: string) => {
    return new Uint8Array(readFileSync(filePath));
  });

  ipcMain.handle(
    'whisper:transcribeFile',
    async (
      _e,
      params: {
        filePath: string;
        modelPath: string;
        language: LanguageCode;
        threads: number;
        initialPrompt?: string;
      }
    ) => {
      return transcribeAudioFile(params);
    }
  );

  ipcMain.handle('text:pickTextFile', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择本地录音文本文件 (.txt / .md / .srt)',
      filters: [{ name: 'Text Files', extensions: ['txt', 'md', 'srt', 'log'] }],
      properties: ['openFile']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    const filePath = result.filePaths[0];
    return {
      fileName: basename(filePath),
      content: readFileSync(filePath, 'utf8')
    };
  });

  ipcMain.handle('llm:status', () => getBuiltinLlmStatus());
  ipcMain.handle('llm:listModels', () => listBuiltinLlmModels());
  ipcMain.handle('llm:openModelsDir', () => shell.openPath(getLlmModelsDir()));
  ipcMain.handle('llm:pickModelFile', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择本地 GGUF 大模型文件 (.gguf)',
      filters: [{ name: 'GGUF Model', extensions: ['gguf'] }],
      properties: ['openFile']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });
  ipcMain.handle(
    'llm:downloadModel',
    async (_e, params: { modelId: string; mirror: 'hf-mirror' | 'huggingface' }) => {
      return downloadBuiltinLlmModel(params.modelId, params.mirror, (ev) => {
        mainWindow?.webContents.send('llm:downloadProgress', ev);
      });
    }
  );

  ipcMain.handle('ollama:listModels', async (_e, baseUrl: string) => {
    return listOllamaModels(baseUrl);
  });

  ipcMain.handle(
    'ollama:polish',
    async (
      _e,
      params: {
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
      }
    ) => {
      return polishTextWithOllama(params);
    }
  );

  ipcMain.handle(
    'ollama:extractStory',
    async (
      _e,
      params: {
        provider?: AiProvider;
        builtinModelPath?: string;
        threads?: number;
        enableThinking?: boolean;
        baseUrl: string;
        model: string;
        text: string;
        existingCharacters: string[];
        existingTerms: string[];
      }
    ) => {
      return extractStoryUpdatesWithOllama(params);
    }
  );

  ipcMain.handle(
    'ollama:meetingMinutes',
    async (
      _e,
      params: {
        provider?: AiProvider;
        builtinModelPath?: string;
        threads?: number;
        enableThinking?: boolean;
        baseUrl: string;
        model: string;
        fullText: string;
      }
    ) => {
      return generateMeetingMinutesWithOllama(params);
    }
  );

  ipcMain.handle(
    'ollama:chapterTitles',
    async (
      _e,
      params: {
        provider?: AiProvider;
        builtinModelPath?: string;
        threads?: number;
        enableThinking?: boolean;
        baseUrl: string;
        model: string;
        content: string;
        scenarioId?: string;
      }
    ) => {
      return generateChapterTitlesWithAi(params);
    }
  );

  ipcMain.handle(
    'ollama:creativeNames',
    async (
      _e,
      params: {
        provider?: AiProvider;
        builtinModelPath?: string;
        threads?: number;
        enableThinking?: boolean;
        baseUrl: string;
        model: string;
        category: 'male' | 'female' | 'faction' | 'place' | 'item' | 'book';
        styleHint: string;
      }
    ) => {
      return generateCreativeNamesWithAi(params);
    }
  );

  ipcMain.handle(
    'ollama:parseVoiceCommand',
    async (
      _e,
      params: {
        provider?: AiProvider;
        builtinModelPath?: string;
        threads?: number;
        baseUrl: string;
        model: string;
        utterance: string;
      }
    ) => {
      return parseVoiceCommandWithAi(params);
    }
  );

  ipcMain.handle(
    'ollama:wakeWordAliases',
    async (
      _e,
      params: {
        provider?: AiProvider;
        builtinModelPath?: string;
        threads?: number;
        baseUrl: string;
        model: string;
        wakeWord: string;
      }
    ) => {
      return generateWakeWordAliasesWithAi(params);
    }
  );

  ipcMain.handle('books:list', () => listBooks());
  ipcMain.handle('books:save', (_e, book: BookProject) => saveBook(book));
  ipcMain.handle('books:delete', (_e, id: string) => deleteBook(id));
  ipcMain.handle(
    'books:exportWhole',
    (_e, params: { bookId: string; format: 'txt' | 'md' | 'doc'; includeStoryBible?: boolean }) =>
      exportWholeBookToFile(params)
  );
  ipcMain.handle(
    'books:replaceAcross',
    (_e, params: { bookId: string; search: string; replace: string }) =>
      replaceTextAcrossBook(params)
  );
  ipcMain.handle(
    'books:searchText',
    (_e, params: { bookId: string; query: string }) => searchTextAcrossBook(params)
  );
  ipcMain.handle(
    'books:characterStats',
    (_e, params: { bookId: string; names: string[] }) => getBookCharacterStats(params)
  );
  ipcMain.handle(
    'books:renumberChapters',
    (_e, params: { bookId: string; volumeId?: string }) => renumberBookChapters(params)
  );
  ipcMain.handle('books:exportBackup', (_e, bookId: string) => exportBookBackupToFile(bookId));
  ipcMain.handle('books:importBackup', () => importBookBackupFromFile());
  ipcMain.handle('books:runAutoBackup', () => runDailyAutoBackup());
  ipcMain.handle('books:pickAutoBackupDir', () => pickAutoBackupDirectory());

  ipcMain.handle('sessions:list', () => listSessions());
  ipcMain.handle('sessions:load', (_e, id: string) => loadSession(id));
  ipcMain.handle('sessions:save', (_e, doc: SessionDocument) => saveSession(doc));
  ipcMain.handle(
    'sessions:updateMeta',
    (
      _e,
      params: {
        id: string;
        patch: Partial<Pick<SessionDocument, 'title' | 'volumeId' | 'chapterStatus' | 'order'>>;
      }
    ) => updateSessionMeta(params)
  );
  ipcMain.handle('sessions:delete', (_e, id: string) => {
    deleteSession(id);
    return true;
  });

  ipcMain.handle(
    'sessions:export',
    async (_e, params: { title: string; content: string; format: 'txt' | 'md' | 'doc' }) => {
      return exportFullTextToFile(params);
    }
  );

  ipcMain.handle('app:openDataDir', () => shell.openPath(app.getPath('userData')));
  ipcMain.handle('app:getPaths', () => ({
    ...getStoragePaths(),
    modelsDir: getModelsDir()
  }));
  ipcMain.handle('app:pickCustomDataDir', () => pickCustomDataDirectory());
  ipcMain.handle('app:resetCustomDataDir', () => resetCustomDataDirectory());
  ipcMain.handle('app:openPath', (_e, targetPath: string) => shell.openPath(targetPath));
  ipcMain.handle('sessions:revealFile', (_e, id: string) => {
    const filePath = getExistingSessionFilePath(id);
    if (filePath) {
      shell.showItemInFolder(filePath);
      return filePath;
    }
    const { sessionsDir } = getStoragePaths();
    void shell.openPath(sessionsDir);
    return sessionsDir;
  });

  // LingDu <-> LingBi LAN / Tailscale direct two-way sync
  setLanSyncDataChangedHandler(() => {
    mainWindow?.webContents.send('lingsync:dataChanged');
  });
  ipcMain.handle('lingsync:status', () => getLanSyncStatus());
  ipcMain.handle('lingsync:start', (_e, port?: number) => startLanSyncServer(port));
  ipcMain.handle('lingsync:stop', () => stopLanSyncServer());
  ipcMain.handle('lingsync:regeneratePin', () => regenerateLanSyncPin());
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  try {
    runDailyAutoBackup();
  } catch {
    // ignore backup failure on quit
  }
  stopBuiltinLlmServer();
  stopLanSyncServer();
});

app.on('window-all-closed', () => {
  stopBuiltinLlmServer();
  stopLanSyncServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
